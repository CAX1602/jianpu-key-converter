'use strict';
// 随机 MusicXML 压力测试：转换 + 导出文本 + 重新导入后，按延音线合并段反推（音高、时值）必须与原始一致
const assert = require('assert');
const Core = require('../src/core.js');
const { parseXml } = require('./mini_xml.js');

let seed = 20261226;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }

const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const STEPS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const NAT = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// divisions = 12：可用整数时值（div）：64分不适用；单位四分=12
// 常规时值块（div）：32分1.5不行，故最小 16分 = 3 div；再含复附点：四分复附点 21 div 等
const DUR_DIVS = [1.5, 3, 4.5, 6, 9, 12, 18, 24, 36, 48]; // 16分(3) 及 32分(1.5) 用 12 divisions 时 32分=1.5 非整数，故用 24 divisions 更清晰
const UNITS = [3, 6, 9, 12, 18, 24, 36, 48]; // divisions=24：16分=6，32分=3，四分=24；含复附点
const DUR24 = [3, 6, 9, 12, 18, 21, 24, 36, 42, 48]; // 32分3, 16分6, 附点16分9, 八分12, 附点八分18, 复附点八分21? 21=八分12+四分6? 21div=7/8四分 ✓ 拆标准块

function genScore(meter) {
  const [beats, unit] = meter.split('/').map(Number);
  const expectedDiv = beats * (96 / unit); // divisions=24 -> 四分=24 -> 1 分母拍 = 96/unit div
  const ms = [];
  const truth = []; // {kind:'n'|'r', midi?, div} 拍值存 div
  for (let m = 0; m < 3; m++) {
    let rem = expectedDiv;
    let evXml = '';
    let guard = 0;
    while (rem > 0 && guard++ < 50) {
      const cand = DUR24.filter(d => d <= rem);
      const d = cand.length ? pick(cand) : rem;
      if (d > rem) { evXml += `<note><rest/><duration>${rem}</duration></note>`; truth.push({ kind: 'r', div: rem }); rem = 0; break; }
      const lastWasRest = truth.length && truth[truth.length - 1].kind === 'r';
      if (!lastWasRest && rnd() < 0.18) {
        evXml += `<note><rest/><duration>${d}</duration></note>`;
        truth.push({ kind: 'r', div: d });
      } else {
        const st = pick(STEPS);
        // 偶尔产生 Cb / B# 等跨音级拼写（alter -1 或 +1）
        const alt = pick([-1, -1, 0, 0, 0, 1, 1]);
        const oct = 3 + Math.floor(rnd() * 4); // octave 3..6
        const midi = 12 * (oct + 1) + NAT[st] + alt;
        const alterTag = alt ? `<alter>${alt}</alter>` : '';
        evXml += `<note><pitch><step>${st}</step>${alterTag}<octave>${oct}</octave></pitch><duration>${d}</duration></note>`;
        truth.push({ kind: 'n', midi, div: d });
      }
      rem -= d;
    }
    ms.push(`<measure number="${m + 1}">${m === 0 ? `<attributes><divisions>24</divisions><key><fifths>0</fifths></key><time><beats>${beats}</beats><beat-type>${unit}</beat-type></time></attributes>` : ''}${evXml}</measure>`);
  }
  return { xml: '<score-partwise><part-list><score-part id="P1"><part-name>T</part-name></score-part></part-list><part id="P1">' + ms.join('') + '</part></score-partwise>', truth };
}

// 把文本往返后的音符合并延音链（ties 里 from->to 相邻同音），休止保持独立
function collapseEvents(events, ties) {
  const hasOut = new Set(ties.map(t => t.from));
  const groups = [];
  for (const e of events) {
    if (e.k !== 'n' && e.k !== 'r') continue;
    const g = { kind: e.k, B: e.B, midis: new Set() };
    if (e.k === 'n') {
      for (const k of ['lo', 'hi']) {
        if (e[k]) {
          // spec -> midi 由外层 key 反推（此处用统一闭包替换）
          g.midis.add(JSON.stringify(e[k]));
        }
      }
    }
    groups.push({ e, g, isTieTarget: false });
  }
  return { groups, hasOut };
}

let totalNotesChecked = 0;
let splitMergedGroups = 0;

const ITERS = Number(process.env.STRESS_N || 1000);
for (let iter = 0; iter < ITERS; iter++) {
  const meter = pick(['4/4', '2/4', '3/4', '6/8', '2/2', '3/8']);
  const from = pick(KEYS), to = pick(KEYS);
  const { xml, truth } = genScore(meter);
  const vm = Core.parseMusicXML(parseXml(xml), { dstKey: to });
  const ser = Core.serializeText(vm);
  // 用目标调作为重新导入的原调（同调往返应保持拼写数字一致）
  const vm2 = Core.parseJianpuText(ser, Core.keyFromName(to), Core.keyFromName(to));
  const dstKeyObj = Core.keyFromName(to);

  // 提取 vm2 的音符/休止并按 ties 链合并
  const allEv = [];
  for (const s of vm2.systems) for (const m of s.measures) for (const e of m.ev) if (e.k === 'n' || e.k === 'r') allEv.push(e);
  const nextIdx = new Map(allEv.map((e, i) => [e, i]));
  const outTieTo = new Map();
  for (const t of vm2.ties) {
    if (nextIdx.get(t.to) === nextIdx.get(t.from) + 1) outTieTo.set(t.from, t.to);
  }
  const groups = [];
  for (let i = 0; i < allEv.length; i++) {
    const e = allEv[i];
    if (e.k === 'r') {
      if (groups.length && groups[groups.length - 1].kind === 'r') groups[groups.length - 1].B += e.B;
      else groups.push({ kind: 'r', B: e.B });
      continue;
    }
    let B = e.B;
    const sp = e.hi || e.lo;
    const midi = Core.specToMidi(sp, dstKeyObj);
    let cur = e;
    while (outTieTo.has(cur)) {
      cur = outTieTo.get(cur);
      B += cur.B;
      i++; // 跳过已并入前组的延音链后段
    }
    groups.push({ kind: 'n', midi, B });
  }

  // 原始 truth 直接以 div 转四分拍数（/24）比较（分组对齐：若原始相邻同音高也可能被合并歧义，但转换器只在非标准时值内部加 tie，不会把原本独立的两个音加 tie！）
  // 因此逐组对照原始数组长度与内容（转换器绝不会合并两个独立音符，只会一对多拆分后由 tie 重新合回）
  assert.strictEqual(groups.length, truth.length, `iter ${iter} group count mismatch: got ${groups.length} want ${truth.length}\nser=${ser}`);
  for (let k = 0; k < truth.length; k++) {
    const want = truth[k], got = groups[k];
    assert.strictEqual(got.kind, want.kind, `iter ${iter} idx ${k} kind mismatch (${from}->${to}, ${meter})\nser=${ser}`);
    const wantB = want.div / 24;
    assert(Math.abs(got.B - wantB) < 1e-3, `iter ${iter} idx ${k} B mismatch got ${got.B} want ${wantB}\nser=${ser}`);
    if (want.kind === 'n') {
      totalNotesChecked++;
      assert.strictEqual(got.midi, want.midi, `iter ${iter} idx ${k} MIDI mismatch got ${got.midi} want ${want.midi} (${from}->${to})\nser=${ser}`);
    }
  }
}

console.log(`STRESS PASS: ${ITERS} random MusicXML scores, ${totalNotesChecked} notes pitch+duration exact after text round-trip`);
