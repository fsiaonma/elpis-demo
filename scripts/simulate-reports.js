'use strict';

/**
 * 模拟报告：不调模型，用 scripts/sim-personas.js 里的虚构简历拼出和真实分析同样结构的报告。
 *
 * 编的只有「模型和外部服务会给出的东西」：读出来的简历、六个维度的判级、每条岗位要求命中与否。
 * 其余都走线上那套代码或同样的规则：
 *   - 画像的分数、优势劣势、技能墙：dist/skills/profile-assemble.skill.js
 *   - 岗位排行、差距清单：dist/skills/match-rank.skill.js
 *   - 单个岗位的综合分和硬门槛：按 mcp-servers/jd-store-java 里 ScoringEngine 的规则重算
 *   - 岗位和岗位要求：数据库里的 t_job、t_job_requirement
 *   - 评分标准原文：data/knowledge/rubric/
 *
 * 同一份输入每次生成的结果相同（随机数由人物的 key 决定）。
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const PERSONAS = require('./sim-personas.js');

const DIMENSIONS = ['技术深度', '工程能力', '业务理解', '项目影响力', '协作沟通', '成长性'];

/** 库里的岗位要求一共 12 种写法，这里给每一种一个短名，人物的 verdicts 用短名来写。 */
const REQUIREMENT_KEYS = {
  '3年以上前端开发经验': 'y3',
  '5年以上前端开发经验': 'y5',
  '精通 Vue 或 React 之一': 'vue',
  '熟悉 TypeScript 开发': 'ts',
  '具备 Node.js 服务端开发经验': 'node',
  '本科及以上学历': 'degree',
  '熟悉前端工程化与性能优化实践': 'eng',
  '具备良好的跨团队沟通协作能力': 'collab',
  '对业务场景有深入理解并能推动落地': 'biz',
  '有复杂项目交付与影响力建设经验': 'impact',
  '能够进行技术方案评审与架构设计': 'arch',
  '持续学习新技术并分享给团队': 'learn',
};

const RECALL_SIZE = 5;
const LIST_SIZE = 15;
const OBSERVE_TEXT_LIMIT = 180;

function hash(text) {
  return crypto.createHash('sha1').update(text).digest('hex');
}

/** 由一段文字得到固定的编号，形状和 uuid 一样。 */
function stableId(text) {
  const hex = hash(text);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** 由种子决定的随机数（mulberry32）。 */
function createRandom(seedText) {
  let state = parseInt(hash(seedText).slice(0, 8), 16);
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

/** 评分标准：每个维度一个文件，按「## 【Lx】」分段。 */
function loadRubric(root) {
  const dir = path.join(root, 'data/knowledge/rubric');
  const rubric = {};
  for (const dimension of DIMENSIONS) {
    const source = fs.readFileSync(path.join(dir, `${dimension}.md`), 'utf8');
    const [head, ...sections] = source.split(/\n(?=## 【L\d】)/);
    const overview = head.replace(/^# .*\n+/, '').trim();
    const chunks = [{ level: 'overview', text: `${dimension} overview\n${overview}` }];
    const summary = {};
    for (const section of sections) {
      const level = section.match(/^## 【(L\d)】/)[1];
      const body = section.trim();
      chunks.push({ level, text: `${dimension} 【${level}】\n${body}` });
      // 标题下面的第一段，就是这一级的一句话标准。
      summary[level] = body.split('\n').slice(1).find((line) => line.trim()).trim();
    }
    rubric[dimension] = { chunks, summary };
  }
  return rubric;
}

function buildParsedResume(persona) {
  const linesOf = (where) => persona.lines.filter((line) => line[0] === where).map((line) => line[1]);
  const experience = persona.experience.map((item, index) => ({ ...item, highlights: linesOf(index) }));
  const projects = [{ name: persona.project.name, role: persona.project.role, highlights: linesOf('p') }];
  const email = `${persona.key.replace('-', '.')}@example.com`;
  const { education } = persona;

  const rawText = [
    `姓名：${persona.name}`,
    `邮箱：${email}`,
    `求职意向：${persona.intent}`,
    '教育背景',
    education.school,
    education.degree,
    `专业：${education.major}`,
    `${education.start}-${education.end}`,
    '工作经历',
    ...experience.flatMap((item) => [
      `${item.company} | ${item.title} | ${item.start}-${item.end}`,
      ...item.highlights.map((line) => `- ${line}`),
    ]),
    '项目经验',
    ...projects.flatMap((item) => [item.name, item.role, ...item.highlights.map((line) => `- ${line}`)]),
    '技能',
    ...persona.skills,
  ].join('\n');

  return {
    basic: { name: persona.name, email, phone: null, location: null },
    skills: persona.skills,
    projects,
    raw_text: rawText,
    education: [education],
    experience,
  };
}

/** 模型对六个维度的判级：级别、命中的行为特征、标准出处、简历里的依据。 */
function buildJudgments(persona, rubric) {
  return DIMENSIONS.map((dimension) => {
    const [level, hitCount] = persona.levels[dimension];
    const evidence = persona.lines.filter((line) => line[3].includes(dimension)).map((line) => line[1]);
    if (evidence.length < hitCount) {
      throw new Error(`${persona.key}：维度「${dimension}」要 ${hitCount} 条依据，简历里只标了 ${evidence.length} 句`);
    }
    return {
      dimension,
      level,
      hitFeatures: evidence.slice(0, hitCount),
      rubricRef: { docId: `${dimension}.md#${level}`, text: rubric[dimension].summary[level] },
      resumeRef: evidence[0],
    };
  });
}

/** 模型对一个岗位每条要求的判定。硬要求按人物写的来；软要求有小概率浮动一档，免得每个岗位一模一样。 */
function buildVerdicts(persona, requirements, random) {
  return requirements.map((requirement) => {
    const key = REQUIREMENT_KEYS[requirement.text];
    if (!key) {
      throw new Error(`库里出现了没见过的岗位要求：${requirement.text}`);
    }
    let verdict = persona.verdicts[key];
    if (requirement.kind !== 'hard' && random() < persona.noise) {
      if (verdict === 'hit') verdict = 'partial';
      else if (verdict === 'partial') verdict = random() < 0.5 ? 'hit' : 'miss';
    }
    return { requirementId: requirement.id, verdict };
  });
}

/** 和 jd-store-java 的 ScoringEngine.score 同样的规则。 */
function scoreMatch(jobId, requirements, verdicts, weights) {
  const verdictOf = new Map(verdicts.map((item) => [item.requirementId, item.verdict]));
  const hardFailures = requirements
    .filter((item) => item.kind === 'hard' && (verdictOf.get(item.id) ?? 'miss') === 'miss')
    .map((item) => item.text);

  if (hardFailures.length > 0 && weights.hardGates.disqualifyOnHardMiss) {
    return {
      jobId,
      total: null,
      items: [],
      disqualified: true,
      disqualifiedReason: [...new Set(hardFailures)].join('；'),
    };
  }

  let totalWeight = 0;
  let totalContribution = 0;
  const items = requirements.map((item) => {
    const weight = weights.dimensionWeights[item.dimension] ?? weights.defaultDimensionWeight;
    const verdict = verdictOf.get(item.id) ?? 'miss';
    const contribution = weight * (weights.verdictCoefficients[verdict] ?? weights.verdictCoefficients.miss);
    totalWeight += weight;
    totalContribution += contribution;
    return { requirementId: item.id, verdict, weight: round4(weight), contribution: round4(contribution) };
  });

  return {
    jobId,
    total: round4(totalWeight > 0 ? (totalContribution / totalWeight) * 100 : 0),
    items,
    disqualified: false,
    disqualifiedReason: null,
  };
}

/** 步骤明细的行，形状和服务端 flattenSupervisorTrace 给出的一样。 */
function createTrace() {
  const rows = [];
  const pretty = (value) => JSON.stringify(value, null, 2);
  const add = (agent, type, depth, iteration, extra = {}) => {
    rows.push({ agent, type, ...extra, iteration, detailKind: extra.detailKind ?? 'text', depth });
  };
  return {
    rows,
    plan: (agent, depth, iteration) => add(agent, 'plan', depth, iteration),
    call: (agent, type, name, depth, iteration, result) =>
      add(agent, type, depth, iteration, { name, detail: pretty(result), detailKind: 'json' }),
    delegation: (name, iteration, childRunId) =>
      add('studio-supervisor', 'delegation', 0, iteration, { name, status: 'done', childRunId }),
    final: (agent, depth, iteration, output) =>
      add(agent, 'final', depth, iteration, { detail: pretty(output), detailKind: 'json' }),
    /** 一步里只有一个结果时整段列出；有几个结果时拼成一行并截短，和线上一致。 */
    observe: (agent, depth, iteration, results) => {
      if (results.length === 1) {
        add(agent, 'observe', depth, iteration, { detail: pretty({ ok: true, result: results[0] }), detailKind: 'json' });
        return;
      }
      const text = results.map((result) => JSON.stringify({ ok: true, result })).join(' ');
      const detail = text.length > OBSERVE_TEXT_LIMIT ? `${text.slice(0, OBSERVE_TEXT_LIMIT - 1)}…` : text;
      add(agent, 'observe', depth, iteration, { detail });
    },
  };
}

function normalizeSkill(raw) {
  const normalized = raw.toLowerCase().replace(/\.js$/, '').replace(/\s+/g, '');
  return { raw, normalized, matchedBy: raw.toLowerCase().replace(/[.\s]/g, '') };
}

async function simulateOne(persona, { root, connection, rubric, weights, session, profileAssemble, assembleMatchRank }) {
  const random = createRandom(persona.key);
  const resumeId = stableId(`resume:${persona.key}`);
  const runId = stableId(`run:${persona.key}`);
  const childRun = (name) => stableId(`run:${persona.key}:${name}`);

  const parsed = buildParsedResume(persona);
  session.rememberResume(resumeId, parsed);

  // ---------- 画像 ----------
  const judgments = buildJudgments(persona, rubric);
  const profile = await profileAssemble.execute({ judgments, resume: parsed }, {});

  // ---------- 匹配 ----------
  const [jobRows] = await connection.query(
    'SELECT id, title, company FROM t_job WHERE title = ? ORDER BY id',
    [persona.jobTitle],
  );
  if (jobRows.length < RECALL_SIZE) {
    throw new Error(`${persona.key}：库里叫「${persona.jobTitle}」的岗位不足 ${RECALL_SIZE} 个`);
  }
  const listed = shuffle(jobRows, random)
    .slice(0, LIST_SIZE)
    .map((job) => ({ jobId: job.id, title: job.title, company: job.company }));
  const recalled = listed.slice(0, RECALL_SIZE);
  session.rememberTool(resumeId, 'list_jobs', listed);

  const requirementCounts = [];
  for (const job of recalled) {
    const [rows] = await connection.query(
      'SELECT id, text, kind, dimension FROM t_job_requirement WHERE job_id = ? ORDER BY id',
      [job.jobId],
    );
    const requirements = rows.map((row) => ({
      ...row,
      weight: weights.dimensionWeights[row.dimension] ?? weights.defaultDimensionWeight,
    }));
    session.rememberTool(resumeId, 'get_job_requirements', { jobId: job.jobId, title: job.title, requirements });
    session.rememberTool(
      resumeId,
      'score_match',
      scoreMatch(job.jobId, requirements, buildVerdicts(persona, requirements, random), weights),
    );
    requirementCounts.push({ jobId: job.jobId, requirementCount: requirements.length });
  }

  const match = assembleMatchRank(resumeId);
  // 证据用简历里对应的那句话（线上是模型给的）；没命中的要求没有证据。
  const evidenceOf = (text, verdict) => {
    if (verdict === 'miss') return '';
    const key = REQUIREMENT_KEYS[text];
    if (key === 'degree') {
      // 学历的依据在教育背景里，不在工作经历里。
      const { school, degree, major } = persona.education;
      return `${school} · ${degree} · ${major}`;
    }
    const line = persona.lines.find((item) => item[2].includes(key));
    if (!line) {
      throw new Error(`${persona.key}：要求「${text}」判了${verdict}，但简历里没有标出对应的句子`);
    }
    return line[1];
  };
  for (const job of match.jobs) {
    for (const item of [...job.items, ...job.gaps]) {
      item.evidence = evidenceOf(item.text, item.verdict);
    }
  }

  // ---------- 步骤明细 ----------
  const trace = createTrace();
  const SUP = 'studio-supervisor';
  const brief = {
    name: persona.name,
    degree: persona.education.degree,
    companies: persona.experience.map((item) => item.company),
    skills: persona.skills,
    evidence: persona.lines.filter((line) => line[0] !== 'p').map((line) => line[1]).slice(0, 8),
  };
  const parseResult = { resumeId, name: persona.name };
  const matchBrief = {
    jobs: match.jobs.map((job) => ({ jobId: job.jobId, title: job.title })),
    weights: match.weights,
  };
  const profileOutput = { judgments };

  trace.plan(SUP, 0, 1);
  trace.delegation('resume-analyst', 1, childRun('resume-analyst'));
  trace.plan('resume-analyst', 1, 1);
  trace.call('resume-analyst', 'tool', 'parse_resume', 1, 1, parseResult);
  trace.observe('resume-analyst', 1, 1, [parseResult]);
  trace.plan('resume-analyst', 1, 2);
  trace.final('resume-analyst', 1, 2, parseResult);
  trace.observe(SUP, 0, 1, [{ runId: childRun('resume-analyst'), output: JSON.stringify(parseResult) }]);

  trace.plan(SUP, 0, 2);
  trace.delegation('profile-analyst', 2, childRun('profile-analyst'));
  trace.plan('profile-analyst', 1, 1);
  trace.call('profile-analyst', 'skill', 'read_resume_brief', 1, 1, brief);
  const retrieved = DIMENSIONS.map((dimension) => {
    // 每个维度取回 5 段标准，带相似度；判到的那一级一定在里面。
    const [level] = persona.levels[dimension];
    const { chunks } = rubric[dimension];
    const others = shuffle(chunks.filter((chunk) => chunk.level !== level), random).slice(0, 4);
    const picked = shuffle([chunks.find((chunk) => chunk.level === level), ...others], random);
    const scores = picked.map(() => 0.66 + random() * 0.07).sort((a, b) => b - a);
    const hits = picked.map((chunk, index) => {
      const docId = `${dimension}.md#${chunk.level}`;
      const score = Number(scores[index].toFixed(8));
      return { id: docId, docId, text: chunk.text, score, meta: { dimension, level: chunk.level } };
    });
    return {
      hits,
      summary: hits.map((hit) => ({ docId: hit.docId, score: hit.score, excerpt: hit.text.slice(0, 200) })),
    };
  });
  for (const result of retrieved) {
    trace.call('profile-analyst', 'tool', 'retrieve', 1, 1, result);
  }
  trace.observe('profile-analyst', 1, 1, [
    { ...brief, skills: { count: brief.skills.length, head: brief.skills.slice(0, 5) } },
    ...retrieved.map((result) => ({ hits: result.summary })),
  ]);
  trace.plan('profile-analyst', 1, 2);
  trace.final('profile-analyst', 1, 2, profileOutput);

  trace.delegation('match-scorer', 2, childRun('match-scorer'));
  trace.plan('match-scorer', 1, 1);
  const normalized = persona.skills.map(normalizeSkill);
  trace.call('match-scorer', 'tool', 'normalize_skills', 1, 1, normalized);
  trace.call('match-scorer', 'tool', 'list_jobs', 1, 1, listed);
  trace.observe('match-scorer', 1, 1, [{ count: normalized.length, head: normalized.slice(0, 5) }, listed]);
  trace.plan('match-scorer', 1, 2);
  for (const count of requirementCounts) {
    trace.call('match-scorer', 'tool', 'get_job_requirements', 1, 2, count);
  }
  trace.observe('match-scorer', 1, 2, requirementCounts);
  trace.plan('match-scorer', 1, 3);
  const recallResult = { scanned: recalled.length, jobIds: shuffle(recalled, random).map((job) => job.jobId) };
  trace.call('match-scorer', 'tool', 'recall_jobs', 1, 3, recallResult);
  trace.observe('match-scorer', 1, 3, [recallResult]);
  trace.plan('match-scorer', 1, 4);
  const scoreResult = { ok: true, count: recalled.length };
  trace.call('match-scorer', 'tool', 'score_match', 1, 4, scoreResult);
  trace.observe('match-scorer', 1, 4, [scoreResult]);
  trace.plan('match-scorer', 1, 5);
  trace.call('match-scorer', 'skill', 'match-rank', 1, 5, match);
  trace.observe('match-scorer', 1, 5, [matchBrief]);
  trace.plan('match-scorer', 1, 6);
  trace.final('match-scorer', 1, 6, matchBrief);
  trace.observe(SUP, 0, 2, [
    { runId: childRun('profile-analyst'), output: JSON.stringify(profileOutput, null, 1) },
    { runId: childRun('match-scorer'), output: JSON.stringify(matchBrief) },
  ]);
  trace.plan(SUP, 0, 3);
  trace.final(SUP, 0, 3, { resumeId, degraded: [] });

  // ---------- 进度 ----------
  const uploadedMs = new Date(persona.uploadedAt.replace(' ', 'T') + '+08:00').getTime();
  const startedAt = uploadedMs + Math.round(20000 + random() * 70000);
  const resumeEnd = startedAt + Math.round(4500 + random() * 5000);
  const profileStart = resumeEnd + Math.round(2500 + random() * 1500);
  const profileEnd = profileStart + Math.round(18000 + random() * 12000);
  const matchEnd = profileStart + 1 + Math.round(19000 + random() * 14000);
  const steps = [
    { key: 'resume', label: '读简历', status: 'done', startedAt, endedAt: resumeEnd },
    { key: 'profile', label: '画像', status: 'done', startedAt: profileStart, endedAt: profileEnd },
    { key: 'match', label: '匹配', status: 'done', startedAt: profileStart + 1, endedAt: matchEnd },
    { key: 'assemble', label: '汇总', status: 'done', startedAt: profileStart, endedAt: Math.max(profileEnd, matchEnd) },
  ];

  const report = {
    runId,
    resumeId,
    simulated: true,
    theme: persona.theme,
    resume: { id: resumeId, fileName: persona.fileName, uploadedAt: persona.uploadedAt, status: '已解析' },
    analyze: {
      status: 'parsed',
      steps,
      trace: trace.rows,
      runId,
      profile,
      match,
      degraded: [],
      cand_name: persona.name,
      email: parsed.basic.email,
      top_degree: persona.education.degree,
      last_company: persona.experience[0].company,
      skill_count: persona.skills.length,
    },
  };

  return { run: { runId, createdAt: new Date(startedAt).toISOString() }, report };
}

/**
 * 生成全部模拟报告。
 * @returns {Promise<Array<{ run: { runId: string, createdAt: string }, report: object }>>}
 */
async function buildSimulatedReports({ root, connection }) {
  const weights = JSON.parse(
    fs.readFileSync(path.join(root, 'mcp-servers/jd-store-java/src/main/resources/rules/weights.json'), 'utf8'),
  );
  const context = {
    root,
    connection,
    weights,
    rubric: loadRubric(root),
    session: require(path.join(root, 'dist/modules/resume/analysis-session.js')),
    profileAssemble: require(path.join(root, 'dist/skills/profile-assemble.skill.js')).default,
    assembleMatchRank: require(path.join(root, 'dist/skills/match-rank.skill.js')).assembleMatchRank,
  };

  const results = [];
  for (const persona of PERSONAS) {
    results.push(await simulateOne(persona, context));
  }
  return results;
}

module.exports = { buildSimulatedReports };
