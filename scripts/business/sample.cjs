const assert = require('node:assert/strict');
const sample = 'resume-01';

async function run(target) {
  assert.equal(target, sample);
  const { claimUpload, ownedId, ownedIds } = require('../../dist/modules/resume/resume-access');
  const fs = require('node:fs');
  const cwd = process.cwd();
  const temp = fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'owner-check-'));
  try {
    process.chdir(temp);
    const id = require('node:crypto').randomUUID();
    claimUpload(id, 'owner');
    await assert.rejects(ownedId(id, 'other'), /简历不可用/);
    await assert.rejects(ownedId(require('node:crypto').randomUUID(), 'owner'), /简历不可用/);
    assert.deepEqual(await ownedIds('other'), []);
    return { owned: await ownedId(id, 'owner') === id, visible: (await ownedIds('owner')).length };
  } finally {
    process.chdir(cwd);
    fs.rmSync(temp, { recursive: true, force: true });
  }
}

module.exports = { run, sample };
