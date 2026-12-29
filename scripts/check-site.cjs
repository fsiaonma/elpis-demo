const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const [capability] = require('../elpis.capabilities.json');
const site = process.argv[2] || 'docs';
const read = file => fs.readFileSync(path.join(site, file), 'utf8');
assert.ok(read('index.html').includes('href="site/business.html"'));
const page = read('site/business.html');
for (const text of [capability.id, capability.implementation.split('#')[0], '3.0.0',
  'verify:business', 'verify:impact', 'lang="en"', 'lang="zh-CN"', 'sdd/elpis-3/business.md']) {
  assert.ok(page.includes(text), text);
}
assert.doesNotMatch(page, /<script|runId|local-review/);
for (const file of ['README.md', 'README.zh-CN.md']) {
  const doc = fs.readFileSync(file, 'utf8');
  assert.ok(doc.includes(capability.id) && doc.includes('verify:business') && doc.includes('@fsiaonma/elpis@3.0.0'));
}
console.log(site, capability.id, 'site and bilingual guides OK');
