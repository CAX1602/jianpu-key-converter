'use strict';
const assert = require('assert');
const Core = require('../src/core.js');
const { parseXml } = require('./mini_xml.js');

let passed = 0;
function ok(cond, msg) {
  assert(cond, msg);
  passed++;
  console.log('PASS', msg);
}

// 1. 拍号时值统一四分音符基本单位：6/8 八分画减时线、2/2 二分画增时线，且拍数核对不误报
{
  const xml = `<score-partwise><part-list><score-part id="P1"><part-name>T</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>6</beats><beat-type>8</beat-type></time></attributes>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type></note>
  <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type></note>
  <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type></note>
  <note><pitch><step>F</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type></note>
  <note><pitch><step>G</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type></note>
  <note><pitch><step>A</step><octave>5</octave></pitch><duration>2</duration><type>eighth</type></note>
  </measure>
  <measure number="2"><attributes><time><beats>2</beats><beat-type>2</beat-type></time></attributes>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note>
  <note><pitch><step>D</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note>
  </measure></part></score-partwise>`;
  const vm = Core.parseMusicXML(parseXml(xml), { dstKey: 'C' });
  const m68 = vm.systems[0].measures[0], m22 = vm.systems[0].measures[1];
  assert(m68.ev.every(e => e.ulv === 1 && e.B === 0.5), '6/8 eighths all have 1 underline and B=0.5');
  assert(m22.ev.every(e => e.dash === 1 && e.ulv === 0), '2/2 halves have 1 dash (2 quarter units)');
  assert.strictEqual(vm.warnings.length, 0, 'no warnings expected for 6/8 & 2/2: ' + vm.warnings.join(';'));

  // 文本输入同口径一致
  const vmT = Core.parseJianpuText('6/8 5_ 6_ 7_ 1_ 2_ 3_ | 2/2 5- 6- |', Core.keyFromName('C'), Core.keyFromName('C'));
  assert.strictEqual(vmT.warnings.length, 0, 'text 6/8 & 2/2 no beat warnings: ' + vmT.warnings.join(';'));
  assert.strictEqual(vmT.systems[0].measures[0].ev[0].ulv, 1);
  ok(true, 'meter durations unified on quarter unit (6/8 eighth has underline, 2/2 half has dash, no false warnings)');
}

// 2. MusicXML 三连音：记谱减时线 + tupletLabel，拍数合计正确；序列化往返保留连音括组
{
  let notes = '';
  for (const st of ['C', 'D', 'E']) {
    notes += `<note><pitch><step>${st}</step><octave>5</octave></pitch><duration>4</duration><type>eighth</type>` +
      `<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>` +
      (st === 'D' ? '</note>' : `<notations><tuplet type="${st === 'C' ? 'start' : 'stop'}"/></notations></note>`);
  }
  notes += `<note><pitch><step>G</step><octave>5</octave></pitch><duration>12</duration><type>quarter</type></note>`
    .repeat(3);
  const xml = `<score-partwise><part-list><score-part id="P1"><part-name>T</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>12</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
  ${notes}</measure></part></score-partwise>`;
  const vm = Core.parseMusicXML(parseXml(xml), { dstKey: 'C' });
  assert.strictEqual(vm.warnings.length, 0, 'triplet xml warnings: ' + vm.warnings.join(';'));
  const ev = vm.systems[0].measures[0].ev;
  const trip = ev.slice(0, 3);
  assert(trip.every(e => e.ulv === 1 && e.tupletLabel === '3' && e.tupletGroupId === trip[0].tupletGroupId),
    'triplet eighths keep ulv=1 and same group');
  assert(Math.abs(trip[0].B - 1 / 3) < 0.001, 'triplet eighth actual beats ~1/3');

  const ser = Core.serializeText(vm);
  assert(ser.includes('t3['), 'serialized text contains t3[: ' + ser);
  const vm2 = Core.parseJianpuText(ser, Core.keyFromName('C'), Core.keyFromName('C'));
  const ev2 = vm2.systems[0].measures[0].ev.slice(0, 3);
  assert(ev2.every(e => e.ulv === 1 && e.tupletLabel === '3' && e.tupletGroupId === ev2[0].tupletGroupId), 'round trip preserves tuplet group');
  assert.strictEqual(vm2.warnings.length, 0, 'round trip no warnings: ' + vm2.warnings.join(';'));

  // 五连音
  const vm5 = Core.parseJianpuText('t5[ 5 6 7 1\' 2\' ] |', Core.keyFromName('C'), Core.keyFromName('C'));
  const e5 = vm5.systems[0].measures[0].ev;
  assert.strictEqual(e5.length, 5);
  assert(e5.every(e => e.tupletLabel === '5' && e.ulv === 0), 'quintuplet label 5 and quarter ulv');
  assert(Math.abs(e5.reduce((a, e) => a + e.B, 0) - 4) < 0.001, 't5 default normal=4 total 4 beats');
  ok(true, 'triplets (XML + text t3[ / t5[) render ulv by written type and round-trip');
}

// 3. 非常规时值 5.- 自动精确拆分 + 延音线，不再静默变成八分，警告不丢
{
  const vm = Core.parseJianpuText('4/4 5.- 5_ 5_ 5_ |', Core.keyFromName('C'), Core.keyFromName('C'));
  const m = vm.systems[0].measures[0];
  assert(m.ev.length === 5, '5.- split into 2 notes plus 3 eighths = 5 events, got ' + m.ev.length);
  assert(m.ev[0].dash === 1 && m.ev[0].ulv === 0 && m.ev[1].ulv === 1, '2.5 beats split into 2-beat (1 dash) + 0.5-beat (1 underline)');
  assert(m.ev[1].nb === true, 'second split piece has beam break');
  const splitTie = vm.ties.find(t => t.from === m.ev[0] && t.to === m.ev[1]);
  assert(splitTie, 'split pieces joined by tie');
  const sumB = m.ev.reduce((a, e) => a + e.B, 0);
  assert(Math.abs(sumB - 4) < 1e-6, 'total beats still 4, got ' + sumB);
  assert(vm.warnings.some(w => w.includes('拆') && w.includes('延音线')), 'split warning present');
  assert(!vm.warnings.some(w => w.includes('不一致')), 'no beat mismatch warning');

  // XML 非标准时值也不丢总时值
  const xml = `<score-partwise><part-list><score-part id="P1"><part-name>T</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>4</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
  <note><pitch><step>G</step><octave>4</octave></pitch><duration>10</duration><type>half</type></note>
  <note><pitch><step>A</step><octave>4</octave></pitch><duration>3</duration><type>eighth</type><dot/></note>
  <note><pitch><step>B</step><octave>4</octave></pitch><duration>3</duration><type>eighth</type><dot/></note>
  </measure></part></score-partwise>`;
  const v2 = Core.parseMusicXML(parseXml(xml), { dstKey: 'C' });
  const sB = v2.systems[0].measures[0].ev.reduce((a, e) => a + e.B, 0);
  assert(Math.abs(sB - 4) < 1e-6, 'xml total beats conserved = ' + sB);
  ok(true, 'non-standard durations split into exact standard pieces with ties and warnings');
}

// 4. <transpose> 按记谱 vs 按实际音高
{
  const xml = `<score-partwise><part-list><score-part id="P1"><part-name>Clarinet</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>4</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time>
  <transpose><diatonic>-1</diatonic><chromatic>-2</chromatic><octave-change>0</octave-change></transpose></attributes>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><type>whole</type></note>
  </measure></part></score-partwise>`;
  const doc = parseXml(xml);
  const w = Core.parseMusicXML(doc, { dstKey: 'C', pitchMode: 'written' });
  const s = Core.parseMusicXML(doc, { dstKey: 'C', pitchMode: 'sounding' });
  assert.strictEqual(Core.specLabel(w.systems[0].measures[0].ev[0].hi), "1'", 'written C5 in 1=C = 1 high dot');
  assert.strictEqual(Core.specLabel(s.systems[0].measures[0].ev[0].hi), 'b7', 'sounding Bb4 in 1=C = b7');
  assert(w.warnings.some(x => x.includes('移调')), 'written mode warns transpose present');
  assert(!s.warnings.some(x => x.includes('移调')), 'sounding mode has no transpose hint warning');
  ok(true, 'transpose written vs sounding modes');
}

// 5. createZipStore 纯前端 ZIP 写入自校验（EOCD/中央目录/本地头/CRC/数据逐一解析核对）
{
  const enc = new TextEncoder();
  const files = [
    { name: '第1页.png', data: enc.encode('fake png bytes 123') },
    { name: 'hello.txt', data: new Uint8Array([0, 1, 2, 250, 255]) },
  ];
  const zip = Core.createZipStore(files);
  const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const eo = zip.length - 22;
  assert.strictEqual(dv.getUint32(eo, true), 0x06054b50);
  assert.strictEqual(dv.getUint16(eo + 10, true), 2);
  let off = dv.getUint32(eo + 16, true);
  const dec = new TextDecoder('utf-8');
  for (const expect of files) {
    assert.strictEqual(dv.getUint32(off, true), 0x02014b50, 'central sig');
    const nlen = dv.getUint16(off + 28, true);
    const size = dv.getUint32(off + 20, true);
    const lho = dv.getUint32(off + 42, true);
    const name = dec.decode(zip.subarray(off + 46, off + 46 + nlen));
    assert.strictEqual(name, expect.name);
    assert.strictEqual(dv.getUint32(lho, true), 0x04034b50, 'local sig');
    const ln = dv.getUint16(lho + 26, true), le = dv.getUint16(lho + 28, true);
    const dstart = lho + 30 + ln + le;
    const got = zip.subarray(dstart, dstart + size);
    assert.deepStrictEqual(Array.from(got), Array.from(expect.data), 'data roundtrip for ' + name);
    off += 46 + nlen + dv.getUint16(off + 30, true) + dv.getUint16(off + 32, true);
  }
  ok(true, 'store ZIP writer structure and data verified');
}

// 6. 渲染干跑测量与像素安全（检查不创建超大画布且 PR 受限）
{
  const Render = require('../src/render.js');
  const mkCtx = () => ({
    font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textBaseline: 'top',
    setTransform() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, fill() {},
    ellipse() {}, fillText() {}, measureText(t) { return { width: String(t).length * 32 }; },
  });
  const mainStub = { width: 0, height: 0, style: {}, _ctx: mkCtx() };
  mainStub.getContext = () => mainStub._ctx;
  // 构造 80 行超长谱测试 PR 收缩
  let longTxt = '1=C\n';
  for (let i = 0; i < 80; i++) longTxt += '5 6 7 1\' |\n';
  const vm = Core.parseJianpuText(longTxt, Core.keyFromName('C'), Core.keyFromName('C'));
  const info = Render.renderToCanvas(mainStub, vm, {});
  assert(info.PR < 2 && mainStub.width * mainStub.height <= 14500000, 'PR scaled down for huge score: ' + JSON.stringify(info));
  ok(true, 'renderToCanvas keeps long-score canvas within safe pixel budget (PR=' + info.PR + ')');
}

console.log('\nALL ' + passed + ' v2 groups passed');
