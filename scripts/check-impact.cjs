const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const cli = fs.realpathSync('node_modules/.bin/elpis');
const [definition] = require('../elpis.capabilities.json');
const { id, implementation, entries, analysis, rules, verify } = definition;

function query(cwd, expected, ...args) {
  const result = spawnSync(process.execPath, [cli, 'capability', ...args], { cwd, encoding: 'utf8' });
  assert.equal(result.status, expected, result.stderr || result.stdout);
  return JSON.parse(result.stdout);
}

const current = query('.', 0, 'impact', id, '--strict');
assert.equal(current.coverage.rescan, 'completed');
assert.equal(current.impact.state, 'matched');
assert.ok(current.impact.imports.some(site => entries.includes(site.from)));
assert.equal(query('.', 0, 'snapshot', '--check').state, 'matched');

// Work on a throwaway copy. Never write probes into a developer's source tree.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'impact-check-'));
try {
  for (const name of ['elpis.capabilities.json', 'elpis.impact.json', rules, verify, ...analysis.sources]) {
    fs.cpSync(name, path.join(tmp, name), { recursive: true });
  }
  const source = implementation.split('#')[0];
  const probe = path.join(tmp, path.dirname(source), 'new-caller.ts');
  fs.writeFileSync(probe, "import './" + path.basename(source) + "';\n", { flag: 'wx' });
  assert.equal(query(tmp, 0, 'impact', id).impact.state, 'matched');
  const changed = query(tmp, 3, 'impact', id, '--strict');
  assert.equal(changed.impact.state, 'stale');
  assert.equal(changed.coverage.scan.imports, current.coverage.scan.imports + 1);
  fs.unlinkSync(probe);
  assert.equal(query(tmp, 0, 'impact', id, '--strict').impact.state, 'matched');
  console.log(id, current.coverage.scan.imports, 'imports, matched -> stale -> matched');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
