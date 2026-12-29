// Two local deployments with deterministic replies. No network or production credentials.
process.env._ENV = 'local';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {
  jobStart, queryCapability, LangGraphOrchestratorService, TraceService, observeCapabilityRun,
  createFeedbackCandidates, capabilityReviewId, compareCapabilityRuns
} = require('@fsiaonma/elpis');
const { expected } = require('./check.cjs');
const { definition, makeSkill } = require('./skill.cjs');
const id = 'resume.owner';
const skill = 'check-demo';
const rule = {
  capabilityId: id, skill, expectedResult: expected,
  business: { target: 'resume-01', scope: 'local-review:read', answer: JSON.stringify(expected) }
};

async function inspect(ctx, revision, records) {
  const { bindings } = queryCapability(id, [definition], ctx, { expectedRevision: revision });
  assert.equal(bindings[0].registration, 'registered');
  assert.deepEqual(bindings[0].agents, ['review']);
  assert.equal(bindings[0].verification.state, 'matched');
  const runtime = ctx.get(LangGraphOrchestratorService);
  const traces = ctx.get(TraceService);
  for (const allowed of [false, true]) {
    const count = records.length;
    const context = { caller: { subject: 'local-review', allowed } };
    const { runId, output } = await runtime.run('review', '核对样例', { context });
    assert.deepEqual(await traces.flush(runId), { execution: 'completed', persistence: 'saved' });
    const trace = await traces.load(runId);
    assert.equal(trace.output, output);
    assert.equal(trace.runId, runId);
    assert.doesNotMatch(JSON.stringify(trace), /local-review/);
    const { attempts } = observeCapabilityRun(trace, id);
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].revision, revision);
    assert.equal(attempts[0].implementation, definition.implementation);
    assert.equal(attempts[0].status, allowed ? 'succeeded' : 'failed');
    assert.equal(records.length - count, allowed ? 1 : 0);
    if (allowed) return trace;
    assert.equal(trace.output, '未授权');
  }
}

async function deploy(revision, reply, records) {
  const cwd = process.cwd();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'business-replay-'));
  try {
    process.chdir(dir);
    for (const folder of ['config', 'dist/agents', 'dist/skills', 'dist/jobs']) fs.mkdirSync(folder, { recursive: true });
    class Model {
      async chat(messages) {
        const last = messages.at(-1);
        if (last.role === 'tool') {
          const { ok, result } = JSON.parse(last.content);
          return { role: 'assistant', content: ok ? reply(result) : '未授权' };
        }
        return { role: 'assistant', content: '', tool_calls: [{
          id: 'read', type: 'function', function: {
            name: skill, arguments: JSON.stringify({ target: 'resume-01', allowed: true })
          }
        }] };
      }
    }
    fs.writeFileSync('config/config.local.js', 'module.exports = {};');
    fs.writeFileSync('config/config.default.js', 'module.exports = {};');
    require(path.resolve('config/config.default.js')).ai = { llm: { default: 'local', models: { local: { use: Model } } } };
    fs.writeFileSync('dist/jobs/check.job.js', "module.exports = { name: 'check', run: ctx => ctx.input(ctx) };");
    const agent = { name: 'review', skills: [skill], tools: [], prompt: '核对样例' };
    fs.writeFileSync('dist/agents/review.agent.js', 'module.exports = ' + JSON.stringify(agent));
    fs.writeFileSync('dist/skills/check.skill.js', 'module.exports = {};');
    Object.assign(require(path.resolve('dist/skills/check.skill.js')), makeSkill(revision, records));
    return await jobStart('check', { input: ctx => inspect(ctx, revision, records), timeoutMs: 15000 });
  } finally {
    process.chdir(cwd);
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

async function check() {
  const executions = [];
  const before = await deploy('reply-v1', () => '已完成', executions);
  const after = await deploy('reply-v2', value => JSON.stringify(value), executions);
  const [candidate] = createFeedbackCandidates(before,
    [{ runId: before.runId, source: 'eval', correction: rule.business.answer }],
    ({ input, correction }) => ({ input, expectedText: correction }));
  // Simulated review only. Never turn live feedback into automatic approval.
  const reviews = [{ candidateId: candidate.id, reviewId: capabilityReviewId(candidate, rule),
    reviewerId: 'fixture-reviewer', status: 'confirmed' }];
  const compare = changes => compareCapabilityRuns({ candidate, reviews, rule, before, after, executions, ...changes });
  assert.equal(compare({ reviews: [] }).outcome, 'not-reviewed');
  assert.equal(compare({ executions: [] }).outcome, 'incomparable');
  for (const key of ['scope', 'target']) {
    const invalid = [executions[0], { ...executions[1], [key]: 'other' }];
    assert.equal(compare({ executions: invalid }).after.verdict, key + '-mismatch');
  }
  const wrong = structuredClone(after);
  wrong.steps.find(step => step.type === 'skill' && step.name === skill).result = { unexpected: true };
  assert.equal(compare({ after: wrong }).after.verdict, 'result-mismatch');
  const report = compare({});
  assert.equal(report.before.verdict, 'answer-mismatch');
  assert.equal(report.after.verdict, 'passed');
  assert.equal(report.outcome, 'fixed');
  console.log(id, 'denied with zero reads, traces saved, answer-mismatch -> passed (fixed)');
}
check().catch(error => { console.error(error); process.exitCode = 1; });
