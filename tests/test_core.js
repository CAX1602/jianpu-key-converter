'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Core = require('../src/core.js');
const Render = require('../src/render.js');
const { parseXml } = require('./mini_xml.js');

let passed = 0;
function ok(cond, msg) {
  assert(cond, msg);
  passed++;
  console.log('PASS', msg);
}

function specStr(s) { return s ? Core.specLabel(s) : null; }

// 1. 调名与五度圈
{
  const expect = { '0': 'C', '1': 'G', '2': 'D', '-1': 'F', '-2': 'Bb', '3': 'A', '6': 'F#', '-5': 'Db', '5': 'B' };
  for (const [f, n] of Object.entries(expect)) {
    const k = Core.keyFromFifths(Number(f));
    assert.strictEqual(k.name, n, 'fifths ' + f + ' -> ' + k.name + ' expect ' + n);
  }
  ok(true, 'fifths -> key name all match');
}

// 2. 1=C 基准音点
{
  const C = Core.keyFromName('C');
  const s = (midi, L) => specStr(Core.pitchToSpec(midi, L, C));
  assert.strictEqual(s(60, 'C'), '1');
  assert.strictEqual(s(67, 'G'), '5');
  assert.strictEqual(s(71, 'B'), '7');
  assert.strictEqual(s(72, 'C'), "1'");
  assert.strictEqual(s(74, 'D'), "2'");
  assert.strictEqual(s(70, 'B'), 'b7');
  assert.strictEqual(s(66, 'F'), '#4');
  assert.strictEqual(s(59, 'B'), '7,'); // B3 = 低音 7
  assert.strictEqual(s(55, 'G'), '5,'); // G3 = 低音 5
  ok(true, '1=C anchors including low octave dots');
}

// 3. 移调保持唱名
{
  const C = Core.keyFromName('C'), G = Core.keyFromName('G'), F = Core.keyFromName('F');
  // 1=C 的 5 = G4，移到 1=G 应唱作 1（同音高 G4）
  const g4 = { midi: 67, letter: Core.LETTER_NAMES.indexOf('G') };
  assert.strictEqual(specStr(Core.transposePitch(g4, C, G)), '1');
  assert.strictEqual(specStr(Core.transposePitch({ midi: 60, letter: 0 }, C, G)), '4,');
  // 1=C 的 b7 = Bb4，移到 1=D 应为 b7
  const D = Core.keyFromName('D');
  const bb4 = { midi: 70, letter: Core.LETTER_NAMES.indexOf('B') };
  assert.strictEqual(specStr(Core.transposePitch(bb4, C, D)), 'b6');
  // 1=F 的 4 是 bB? 1=F 时 4 = Bb4
  const bb4inF = Core.pitchToSpec(70, Core.LETTER_NAMES.indexOf('B'), F);
  assert.strictEqual(specStr(bb4inF), '4');
  ok(true, 'transpose keeps solfege degree, key signature alter respected');
}

// 4. 时值参数
{
  assert.deepStrictEqual(Core.durationParams(3), { ulv: 0, dot: false, dash: 2, B: 3 });
  assert.deepStrictEqual(Core.durationParams(2), { ulv: 0, dot: false, dash: 1, B: 2 });
  assert.strictEqual(Core.durationParams(0.75).ulv, 1);
  assert.strictEqual(Core.durationParams(0.75).dot, true);
  assert.strictEqual(Core.durationParams(0.25).ulv, 2);
  ok(true, 'duration params: long notes use dashes not dots, dotted eighth keeps dot');
}

// 5. 文本简谱解析 + 移调 + 序列化往返
{
  const src = [
    '1=C',
    '5 3 2 1 | 5-- - | b7_ 1_\' 2__ 3__ | 6, 5, |',
    '2/4 ( 5 3 ) | 1 5 ~ | 5 1 | r21 |',
    '6:2\'_ 5:1\'_ ; 6:2\'_ 5:1\'_ |',
  ].join('\n');
  const dst = Core.keyFromName('G'); // 转到 1=G
  const vm = Core.parseJianpuText(src, Core.keyFromName('C'), dst);
  assert.strictEqual(vm.warnings.filter(w => w.startsWith('忽略')).length, 0, 'unexpected warnings: ' + vm.warnings.join(';'));
  assert.strictEqual(vm.ties.length, 1, 'text tie count');
  assert.strictEqual(vm.slurs.length, 1, 'text slur count');
  // M1 第一个音 5 (G4) 转到 1=G 应为 1
  assert.strictEqual(specStr(vm.systems[0].measures[0].ev[0].hi), '1');
  // M2 是 5-- - = 4 拍（增时线 3 条，无附点）
  const m2e0 = vm.systems[0].measures[1].ev[0];
  assert.strictEqual(m2e0.B, 4);
  assert.strictEqual(m2e0.dash, 3);
  assert.strictEqual(m2e0.dot, false);
  // 多休止 21 后小节号前进 21
  const allMs = [];
  for (const s of vm.systems) for (const m of s.measures) allMs.push(m);
  const mrIdx = allMs.findIndex(m => m.ev[0] && m.ev[0].k === 'mr');
  assert.strictEqual(allMs[mrIdx].span, 21);
  assert.strictEqual(allMs[mrIdx + 1].number, allMs[mrIdx].number + 21);

  // 序列化 → 再解析（同目标调再转回 C 验证往返不变）
  const txt = Core.serializeText(vm);
  const vm2 = Core.parseJianpuText(txt, Core.keyFromName('G'), Core.keyFromName('C'));
  const origC = Core.parseJianpuText(src, Core.keyFromName('C'), Core.keyFromName('C'));
  const flatNotes = v => {
    const out = [];
    for (const s of v.systems) for (const m of s.measures) for (const e of m.ev) if (e.k === 'n') out.push(Core.specLabel(e.hi) + (e.lo ? ':' + Core.specLabel(e.lo) : '') + '@' + e.B);
    return out;
  };
  assert.deepStrictEqual(flatNotes(vm2), flatNotes(origC), 'round trip pitch mismatch');
  ok(true, 'text parse, transpose to 1=G, serialize round-trip identical');
}

// 6. MusicXML 解析（多声部要素：调号、拍号变化、和弦双音、附点、十六分、跨小节延音、连线、倚音、多休止、升降还原）
{
  const xml = `<?xml version="1.0"?>
<score-partwise version="4.0">
  <work><work-title>Test Dizi</work-title></work>
  <part-list><score-part id="P1"><part-name>Bangdi</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>4</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <direction><direction-type><dynamics><p/></dynamics></direction-type></direction>
      <note><pitch><step>F</step><alter>1</alter><octave>5</octave></pitch><duration>8</duration><type>half</type></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>8</duration><type>half</type></note>
    </measure>
    <measure number="2">
      <note><pitch><step>G</step><octave>5</octave></pitch><duration>8</duration><type>half</type><tie type="start"/><notations><tied type="start"/></notations></note>
      <note><pitch><step>A</step><octave>5</octave></pitch><duration>3</duration><type>eighth</type><dot/><beam number="1">begin</beam></note>
      <note><pitch><step>B</step><octave>5</octave></pitch><duration>1</duration><type>16th</type><beam number="1">end</beam><beam number="2">begin</beam></note>
      <note><chord/><pitch><step>D</step><octave>6</octave></pitch><duration>1</duration></note>
      <note><pitch><step>C</step><octave>6</octave></pitch><duration>4</duration><type>quarter</type></note>
    </measure>
    <measure number="3">
      <note><pitch><step>G</step><octave>5</octave></pitch><duration>16</duration><type>whole</type></note>
      <notations-test/>
    </measure>
    <measure number="4">
      <attributes><measure-style><multiple-rest>21</multiple-rest></measure-style></attributes>
      <note><rest measure="yes"/><duration>64</duration></note>
    </measure>
    <measure number="25">
      <attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
      <direction><direction-type><dynamics><f/></dynamics></direction-type></direction>
      <note><grace/><pitch><step>G</step><octave>4</octave></pitch><type>eighth</type></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>6</duration><type>quarter</type><dot/><notations><slur type="start" number="1"/></notations></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>6</duration><type>quarter</type><dot/><notations><slur type="stop" number="1"/><articulations><accent/></articulations></notations></note>
    </measure>
  </part>
</score-partwise>`;
  const doc = parseXml(xml);
  assert.strictEqual(Core.listParts(doc).length, 1);
  const vm = Core.parseMusicXML(doc, { dstKey: 'C' });
  assert.strictEqual(vm.warnings.length, 0, 'xml warnings: ' + vm.warnings.join(' | '));
  const M = [];
  for (const s of vm.systems) for (const m of s.measures) M.push(m);
  // M1: F#5 (in 1=G, F# is 7) -> 转 1=C 后 F#5 是 #4̇
  assert.strictEqual(specStr(M[0].ev[0].hi), '#4\'', 'F#5 in C target = #4 high');
  assert.strictEqual(M[0].ev[0].dash, 1, 'half note = 1 dash');
  assert.strictEqual(M[0].ev[0].dot, false);
  assert.strictEqual(M[0].dyn.join(''), 'p');
  // M2 slot2 chord A5 + D6 -> lo=A? 排序后 lo 低 hi 高
  const m2ev = M[1].ev;
  assert.strictEqual(m2ev[0].dash, 1, 'half note has 1 dash');
  assert.strictEqual(m2ev[0].dot, false);
  assert.strictEqual(m2ev[1].ulv, 1);
  assert.strictEqual(m2ev[1].dot, true);
  assert.strictEqual(m2ev[2].ulv, 2, '16th has 2 underlines');
  assert.strictEqual(m2ev[2].hi && m2ev[2].lo !== null, true, 'chord double stop');
  assert.strictEqual(m2ev[3].ulv, 0, 'last quarter');
  // 延音线 tie from M2 n0 to M3 whole (G5): M3 whole is G5 -> G4? 1=C 下 G5 = 5̇
  assert.strictEqual(vm.ties.length, 1, 'one tie across barline');
  assert.strictEqual(vm.ties[0].from, m2ev[0]);
  assert.strictEqual(vm.ties[0].to, M[2].ev[0]);
  // 多休止 21 后小节号 25
  assert.strictEqual(M[3].span, 21);
  assert.strictEqual(M[4].number, 25);
  assert.deepStrictEqual(M[4].meter, [3, 4]);
  assert.strictEqual(M[4].ev[0].grace.length, 1, 'grace attached');
  assert.strictEqual(M[4].ev[1].accent, true, 'accent on second slur note');
  assert.strictEqual(vm.slurs.length, 1);
  assert.strictEqual(vm.slurs[0].from, M[4].ev[0]);
  assert.strictEqual(vm.slurs[0].to, M[4].ev[1]);

  // 换目标调到 1=G：M1 F#5 应变回 7̇（在 1=G 里 F#5 是 7 带高音点? do=G4=67，F#5=78 -> floor(11/12)=0 -> 7 无点）
  Core.retargetXmlVm(vm, null, Core.keyFromName('G'));
  assert.strictEqual(specStr(vm.systems[0].measures[0].ev[0].hi), '7');
  ok(true, 'MusicXML parse & retarget: key sig, chord, dots, ties, slurs, grace, multi-rest, meter, accent');

  // 渲染 stub 测试（两套 vm 都画一遍）
  const mkCtx = () => {
    const calls = { line: 0, ellipse: 0, fillText: 0, nan: 0 };
    return {
      calls, canvas: null, font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textBaseline: 'top',
      setTransform() {}, fillRect() {},
      beginPath() {}, moveTo(x, y) { if (!isFinite(x) || !isFinite(y)) calls.nan++; },
      lineTo(x, y) { if (!isFinite(x) || !isFinite(y)) calls.nan++; calls.line++; },
      stroke() {}, fill() {},
      ellipse(cx, cy, rx, ry) { if (![cx, cy, rx, ry].every(isFinite) || rx <= 0 || ry <= 0) calls.nan++; calls.ellipse++; },
      fillText(t, x, y) { if (!isFinite(x) || !isFinite(y)) calls.nan++; calls.fillText++; },
      measureText(t) { return { width: String(t).length * (String(this.font).includes('34') ? 20 : 32) }; },
    };
  };
  const mainStub = { width: 0, height: 0, style: {}, _ctx: mkCtx() };
  mainStub.getContext = () => mainStub._ctx;
  const scratchStub = { getContext: () => mkCtx() };
  const info = Render.renderToCanvas(mainStub, vm, { scratchCanvas: scratchStub });
  assert(info && info.W >= 2700 && info.H >= 500, 'render returns dimensions: ' + JSON.stringify(info));
  assert.strictEqual(mainStub._ctx.calls.nan, 0, 'render produced NaN or invalid ellipse coords');
  assert(mainStub._ctx.calls.ellipse >= 3 && mainStub._ctx.calls.fillText > 10, 'dots and labels drawn: ' + JSON.stringify(mainStub._ctx.calls));
  ok(true, 'render on stub canvas: no NaN, valid ellipses, output size ' + info.W + 'x' + info.H);
}


// 7. 多声部 backup 回退（两声部各 4 拍同时进行，合并后仍应 4 拍且无拍数不符警告）
{
  const xml = `<score-partwise><part-list><score-part id="P1"><part-name>T</part-name></score-part></part-list><part id="P1">
  <measure number="1"><attributes><divisions>4</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
  <note><pitch><step>C</step><octave>5</octave></pitch><duration>16</duration><type>whole</type></note>
  <backup><duration>16</duration></backup>
  <note><pitch><step>E</step><octave>4</octave></pitch><duration>8</duration><type>half</type></note>
  <note><pitch><step>G</step><octave>4</octave></pitch><duration>8</duration><type>half</type></note>
  </measure></part></score-partwise>`;
  const vm = Core.parseMusicXML(parseXml(xml), { dstKey: 'C' });
  const m0 = vm.systems[0].measures[0];
  assert.strictEqual(m0.ev.length, 2, 'two merged events expected, got ' + m0.ev.length);
  assert.strictEqual(m0.ev[0].dash, 1, 'first slot duration capped to 2 beats (half) with 1 dash');
  assert(vm.warnings.every(w => w.indexOf('不一致') < 0), 'no beat mismatch warnings: ' + vm.warnings.join(';'));
  ok(true, 'multi-voice backup rewinds cursor, non-overlapping merge keeps 4 beats');
}

console.log('\nALL ' + passed + ' groups passed');
