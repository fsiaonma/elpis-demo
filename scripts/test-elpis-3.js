'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

test('3.0.0 is installed from the locked public package', require('./verify-elpis.cjs').installed);

test('project chat takes the account from the login guard and limits HTTP actions', () => {
  const { access } = require('../config/config.default').ai;
  assert.equal(typeof access, 'function');
  for (const userId of [undefined, '', '  ', 1]) {
    assert.equal(access({ userId, body: { userId: 'guest' } }), null);
  }
  const first = access({ userId: 'alice', body: { scope: 'other' } });
  assert.equal(first.scope, access({ userId: 'alice' }).scope);
  assert.notEqual(first.scope, access({ userId: 'bob' }).scope);
  const agent = 'project-assistant';
  for (const action of [{ type: 'run', agent }, { type: 'agent', agent },
    { type: 'skill', agent, name: 'project-query' }, { type: 'trace', runId: 'test' }]) {
    assert.equal(first.authorize(action), true);
  }
  for (const action of [{ type: 'run', agent: 'studio-supervisor' },
    { type: 'skill', agent: 'resume-analyst', name: 'project-query' },
    { type: 'skill', agent, name: 'parse-document' }, { type: 'delegate', agent },
    { type: 'tool', agent, name: 'write_file' }, { type: 'tool-info', name: 'retrieve' }]) {
    assert.equal(first.authorize(action), false);
  }
  assert.equal(first.present('summary', agent), 'summary');
  assert.throws(() => first.present('private', 'studio-supervisor'));
});

test('beta uses the Node 22 runtime supported by the application', () => {
  assert.match(readFileSync('publish/beta/Dockerfile', 'utf8'), /^FROM node:22-bookworm\b/im);
});

test('the chat client distinguishes a login rejection from a broken SSE stream', async t => {
  const { postAgentStream } = await import('../app/pages/widgets/agent-chat/sse-client.js');
  t.mock.method(global, 'fetch', async () => Response.json({ success: false, code: 50000, message: '请重新登录' }));
  await assert.rejects(postAgentStream({ apiBase: '/api/ai', agent: 'project-assistant', input: 'demo' }), /请重新登录/);
});

test('the application lock does not retain the sibling framework checkout', () => {
  assert.equal(Object.hasOwn(require('../package-lock.json').packages, '../elpis'), false);
});

test('the project skill uses the public ProjectService and exposes only summary fields', async () => {
  const source = readFileSync('app/skills/project-query.skill.ts','utf8');
  assert.ok(!source.includes('dist/modules/project/project.service'));
  const skill = require('../dist/skills/project-query.skill').default;
  const project = await skill.execute({projKey:'jd'}, {});
  assert.equal(project.key,'jd');
  assert.deepEqual(Object.keys(project).sort(),['desc','homePage','key','modelKey','name']);
  await assert.rejects(skill.execute({projKey:'missing-fixture'}, {}), /项目不存在/);
});
