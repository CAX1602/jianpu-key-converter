'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Core = require('../src/core.js');
const { parseXml } = require('./mini_xml.js');

(async () => {
  const dir = path.join(__dirname, 'fixtures');
  const rawXml = fs.readFileSync(path.join(dir, 'test_bangdi.musicxml'), 'utf8');
  const results = [];
  for (const f of ['test_bangdi.musicxml', 'test_deflated.mxl', 'test_stored.mxl']) {
    const bytes = fs.readFileSync(path.join(dir, f));
    const text = await Core.readScoreTextFromBytes(new Uint8Array(bytes));
    assert(text.includes('<score-partwise'), f + ' decoded not score-partwise');
    assert(text.includes('梆笛'), f + ' utf8 chinese preserved');
    const doc = parseXml(text);
    assert.strictEqual(Core.listParts(doc).length, 2);
    const vm = Core.parseMusicXML(doc, { dstKey: 'C' });
    results.push(JSON.stringify({
      warns: vm.warnings, mRange: vm.measureRange, sysLabels: vm.systems.map(s => s.label),
      evCount: vm.systems.reduce((a, s) => a + s.measures.reduce((b, m) => b + m.ev.length, 0), 0),
      ties: vm.ties.length, slurs: vm.slurs.length, tempo: vm.tempo,
    }));
  }
  assert.strictEqual(results[0], results[1]);
  assert.strictEqual(results[0], results[2]);
  const info = JSON.parse(results[0]);
  console.log('parsed info:', info);
  assert.deepStrictEqual(info.sysLabels, [61, 66], 'two systems via print new-system, labels 61 and 66');
  assert.strictEqual(info.tempo, 192);
  assert.strictEqual(info.ties, 1);
  assert.strictEqual(info.slurs, 1);
  assert(info.warns.length === 0, 'expected no warnings, got ' + info.warns.join('; '));
  console.log('ZIP/MXL tests PASSED');
})().catch(e => { console.error(e); process.exit(1); });
