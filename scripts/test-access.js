'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const { Reflector } = require('@nestjs/core');
const { AuthTokenGuard } = require('../dist/modules/auth/auth-token.guard');
const { UserService } = require('../dist/modules/user/user.service');
const { UserController } = require('../dist/modules/user/user.controller');
const { EvalController } = require('../dist/modules/eval/eval.controller');
const { ProductController } = require('../dist/modules/product/product.controller');
const { ResumeService } = require('../dist/modules/resume/resume.service');
const { ResumeAnalyzeController, ProjResumeController } = require('../dist/modules/resume/resume.controller');

function isolate(t) {
  const cwd = process.cwd();
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'resume-test-'));
  t.after(() => { process.chdir(cwd); fs.rmSync(temp, { recursive: true, force: true }); });
  process.chdir(temp);
  fs.mkdirSync('data/resumes/.owners', { recursive: true });
}

const alice = { userId: 'alice' };
const bob = { userId: 'bob', body: alice, headers: alice, query: alice };
const file = { originalname: 'sample.pdf', buffer: Buffer.from('sample'), size: 6 };
const ownerPath = id => path.join('data/resumes/.owners', id + '.json');

test('both resume controllers authorize before reading, analysing, scoring or removing', async t => {
  isolate(t);
  const id = randomUUID();
  const owner = ownerPath(id);
  const calls = [];
  const service = new Proxy({}, { get: (_, key) => (...args) => { calls.push(key); return { id: args[0] }; } });
  const api = new ResumeAnalyzeController(service);
  const proj = new ProjResumeController(service);
  const callsFor = (value, user) => [
    api.get(value, user), proj.get(value, user), api.getAnalyzeStatus(value, user),
    api.startAnalyze(value, user), api.recomputeMatch(value, { userId: 'alice' }, user),
    proj.remove({ id: value, userId: 'alice' }, user)
  ];
  async function refused(value, user) {
    const rows = await Promise.all(callsFor(value, user));
    assert.deepEqual(calls, []);
    assert.ok(rows.every(row => !row.success && row.message === '简历不可用'));
  }
  await refused(id, alice);
  for (const data of ['{', '{}', JSON.stringify({ resumeId: randomUUID(), userId: 'alice' })]) {
    fs.writeFileSync(owner, data);
    await refused(id, alice);
  }
  fs.writeFileSync(owner, JSON.stringify({ resumeId: id, userId: 'alice' }));
  for (const user of [bob, {}, { userId: ' alice' }, { userId: ['alice'] }]) await refused(id, user);
  for (const bad of [id.toUpperCase(), [id], { id }, '../x', id + ' ']) await refused(bad, alice);
  const ok = await Promise.all(callsFor(id, alice));
  assert.ok(ok.every(row => row.success));
  assert.equal(calls.length, 6);
  calls.length = 0;
  fs.renameSync(owner, 'original');
  fs.symlinkSync(path.resolve('original'), owner);
  await refused(id, alice);
});

test('ordinary uploads require an owner, retain it for the row lifetime and undo failed inserts', async t => {
  isolate(t);
  const rows = new Map();
  let fail = false;
  const db = () => ({
    insert(row) { if (fail) throw Error('private-db-error'); rows.set(row.id, row); },
    where({ id }) { return { first: () => rows.get(id), delete: () => Number(rows.delete(id)) }; }
  });
  const service = new ResumeService({ db }, {});
  await assert.rejects(service.upload(file), /登录/);
  assert.equal(rows.size, 0);
  const { id } = await service.upload(file, alice.userId);
  assert.deepEqual(JSON.parse(fs.readFileSync(ownerPath(id))), { userId: 'alice', resumeId: id });
  await service.deleteResume(id);
  assert.equal(fs.existsSync(ownerPath(id)), false);
  fail = true;
  await assert.rejects(service.upload(file, alice.userId), /上传失败/);
  assert.deepEqual(fs.readdirSync('data/resumes'), ['.owners']);
  assert.deepEqual(fs.readdirSync('data/resumes/.owners'), []);
});

test('user management selects public fields only, even for administrators', async () => {
  const fields = [];
  const db = () => ({
    select(...cols) { fields.push(cols.flat()); return this; }, where() { return this; },
    limit() { return this; }, offset() { return []; }
  });
  const service = new UserService({ db }, { NORMAL: 1 });
  await service.get('alice');
  await service.getList({ page: 1, size: 1 });
  for (const cols of fields) {
    assert.ok(cols.includes('user_id') && !cols.includes('*') && !cols.includes('password'));
  }
  assert.equal(fields.length, 2);
  assert.equal(JSON.stringify(require('../model/people/model')).includes('"password"'), false);
});

const key = randomBytes(32).toString('hex');
async function guardFor(type, method, options = {}) {
  const settings = { jwtSecreKey: key, demoAdminIds: options.admins };
  const guard = new AuthTokenGuard(new Reflector(), { get: name => settings[name] },
    { isActive: async id => !options.inactive && id === 'alice' });
  const req = { url: '/api/test', path: '/api/test', headers: { cookie: 'token=' + jwt.sign({ userId: 'alice' }, key) },
    body: { admin: true }, query: { admin: true } };
  return guard.canActivate({
    getClass: () => type, getHandler: () => type.prototype[method],
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => ({ cookie() {} }) })
  });
}

test('inactive accounts lose access even with an existing signed session', async () => {
  await assert.rejects(guardFor(ResumeAnalyzeController, 'get', { inactive: true }),
    err => err.getResponse().code === 50000);
});

test('sensitive operations require a server-side grant and shared reads remain available', async () => {
  for (const [type, methods] of [[UserController, ['get', 'getList', 'create', 'update', 'delete']],
    [ProductController, ['create', 'update', 'remove']], [EvalController, ['getReport', 'ingest']]]) {
    for (const method of methods) {
      assert.equal(typeof type.prototype[method], 'function', method);
      for (const admins of [undefined, 'alice', ['bob']]) {
        await assert.rejects(guardFor(type, method, { admins }), err => err.getResponse().code === 40301);
      }
      assert.equal(await guardFor(type, method, { admins: ['alice'] }), true);
    }
  }
  assert.equal(await guardFor(ProductController, 'getList'), true);
});

test('the editor build resolves the patched sanitizer instead of its bundled copy', () => {
  const { resolve, optimizeDeps } = require('../vite.config.js');
  const file = resolve.alias['./dompurify/dompurify.js'];
  assert.ok(file.endsWith('/dompurify/dist/purify.es.mjs') && fs.existsSync(file));
  assert.ok(optimizeDeps.exclude.includes('monaco-editor'));
  assert.equal(require('../node_modules/dompurify/package.json').version, '3.5.1');
});
