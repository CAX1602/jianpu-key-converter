'use strict';
// 直接测试构建产物 index.html 里的 core 部分，无第三方依赖（源自 PR #1 GMyhf，合并后连音断言适配文本连音语法）。
// 运行：node tests/test_index.js [html 路径]
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const html = fs.readFileSync(process.argv[2] || path.join(__dirname, '..', 'index.html'), 'utf8');
const coreSrc = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const mod = { exports: {} };
new Function('module', 'window', coreSrc)(mod, undefined);
const C = mod.exports;

// 只够测试用的 XML 解析器（元素、属性、文本）
function parseXml(src) {
  const mk = name => ({
    nodeType: 1, localName: name, nodeName: name, childNodes: [], attrs: {},
    getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
    get textContent() { return this.childNodes.map(c => c.textContent).join(''); },
  });
  const root = mk('#doc'), stack = [root];
  for (const m of src.matchAll(/<(\/?)([\w-]+)([^>]*?)(\/?)>|([^<]+)/g)) {
    const top = stack[stack.length - 1];
    if (m[5]) top.childNodes.push({ nodeType: 3, textContent: m[5] });
    else if (m[1]) stack.pop();
    else {
      const el = mk(m[2]);
      for (const a of m[3].matchAll(/([\w-]+)="([^"]*)"/g)) el.attrs[a[1]] = a[2];
      top.childNodes.push(el);
      if (!m[4]) stack.push(el);
    }
  }
  return { documentElement: root.childNodes.find(c => c.nodeType === 1) };
}

const note = (step, dur, extra = '') => `<note><pitch><step>${step}</step><octave>4</octave></pitch><duration>${dur}</duration>${extra}</note>`;
const grace = step => `<note><grace/><pitch><step>${step}</step><octave>4</octave></pitch></note>`;
const rest = dur => `<note><rest/><duration>${dur}</duration></note>`;
// divisions = 12：四分音符 12，八分音符 6
function score(time, ...measures) {
  const [beats, unit] = time.split('/');
  const attrs = `<attributes><divisions>12</divisions><key><fifths>0</fifths></key><time><beats>${beats}</beats><beat-type>${unit}</beat-type></time></attributes>`;
  return parseXml('<score-partwise><part-list><score-part id="P1"><part-name>x</part-name></score-part></part-list><part id="P1">' +
    measures.map((m, i) => `<measure number="${i + 1}">${i ? '' : attrs}${m}</measure>`).join('') + '</part></score-partwise>');
}
const xml = (...args) => C.parseMusicXML(score(...args), { dstKey: 'C' });
const text = (src, from = 'C', to = 'C') => C.parseJianpuText(src, C.keyFromName(from), C.keyFromName(to));
const body = vm => C.serializeText(vm).split('\n').slice(1).join('\n');
const events = vm => vm.systems.flatMap(s => s.measures).flatMap(m => m.ev);

const KEYS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const tests = {
  '任意两调互转音高不变（含升降音）'() {
    for (const from of KEYS) for (const to of KEYS) for (let d = 1; d <= 7; d++) for (const a of [-1, 0, 1]) {
      const sk = C.keyFromName(from), dk = C.keyFromName(to), src = { d, a, o: 0 };
      const got = C.transposeSpecInKey(src, sk, dk);
      assert.strictEqual(C.specToMidi(got, dk), C.specToMidi(src, sk), `${from}→${to} ${C.specLabel(src)}→${C.specLabel(got)}`);
    }
  },
  '调内音互转不出现重升重降'() {
    for (const from of KEYS) for (const to of KEYS) for (let d = 1; d <= 7; d++) {
      const got = C.transposeSpecInKey({ d, a: 0, o: 0 }, C.keyFromName(from), C.keyFromName(to));
      assert.ok(Math.abs(got.a) <= 1, `${from}→${to} ${d}→${C.specLabel(got)}`);
    }
  },
  '6/8 和 2/2 的时值'() {
    const vm = xml('6/8', note('C', 6) + note('D', 6) + note('E', 6) + note('F', 18));
    assert.strictEqual(body(vm), '6/8 1_ 2_ 3_ 4. |');
    assert.deepStrictEqual(vm.warnings, []);
    assert.strictEqual(body(xml('2/2', note('C', 12) + note('D', 12) + note('E', 24))), '2/2 1 2 3- |');
  },
  '三连音按八分音符画，文本导出保留连音且往返拍数不变'() {
    const tm = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
    const vm = xml('2/4', note('C', 4, tm) + note('D', 4, tm) + note('E', 4, tm) + note('F', 12));
    assert.deepStrictEqual(events(vm).map(e => e.ulv), [1, 1, 1, 0]);
    assert.ok(vm.warnings.every(w => !w.includes('不一致')), 'no beat warnings: ' + vm.warnings.join(';'));
    const ser = C.serializeText(vm);
    assert.ok(ser.includes('t3['), ser);
    const re = text(ser);
    assert.strictEqual(re.ties.length, vm.ties.length);
    assert.ok(re.warnings.every(w => !w.includes('不一致')), 'reimport beat warnings: ' + re.warnings.join(';'));
  },
  '复附点拆成两个音加延音线'() {
    assert.strictEqual(body(xml('2/4', note('C', 21) + note('D', 3))), '2/4 1. ~ 1__ 2__ |');
  },
  '倚音跟着自己的主音，小节末的归下一小节'() {
    const g = vm => events(vm).map(e => (e.grace || []).length);
    assert.deepStrictEqual(g(xml('4/4', note('C', 12) + note('D', 12) + grace('G') + note('E', 24))), [0, 0, 1]);
    assert.deepStrictEqual(g(xml('4/4', note('C', 48) + grace('G'), note('D', 48))), [0, 1]);
  },
  '多小节休止不重复，也兼容省略后续小节的文件'() {
    const mr = '<attributes><measure-style><multiple-rest>3</multiple-rest></measure-style></attributes>' + rest(48);
    assert.strictEqual(body(xml('4/4', mr, rest(48), rest(48), note('D', 48))), '4/4 r3 | 2--- |');
    const doc = score('4/4', mr, note('D', 48));
    doc.documentElement.childNodes[1].childNodes[1].attrs.number = '4';
    assert.strictEqual(body(C.parseMusicXML(doc, { dstKey: 'C' })), '4/4 r3 | 2--- |');
  },
  '另一声部的休止不打断长音'() {
    assert.strictEqual(body(xml('4/4', note('C', 48) + '<backup><duration>48</duration></backup>' + rest(24) + rest(24))), '4/4 1--- |');
  },
  '不带符杠的八分音符单独成组'() {
    const beam = t => `<beam number="1">${t}</beam>`;
    assert.strictEqual(body(xml('2/4', note('C', 6, beam('begin')) + note('D', 6, beam('end')) + note('E', 6) + note('F', 6))), '2/4 1_ 2_ ; 3_ ; 4_ |');
  },
  '反复记号给出提示'() {
    const vm = xml('4/4', note('C', 48) + '<barline location="right"><repeat direction="backward"/></barline>');
    assert.ok(vm.warnings.some(w => w.includes('反复')));
  },
  '附点四分 = 60 折算成四分 = 90'() {
    const met = '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>60</per-minute></metronome></direction-type></direction>';
    assert.strictEqual(xml('6/8', met + note('C', 36)).tempo, 90);
  },
  '延音线和连线可以跨行，文本导出后仍在'() {
    const tie = text('5 3 2 5 ~\n5--- |');
    assert.strictEqual(tie.ties.length, 1);
    assert.strictEqual(text(C.serializeText(tie)).ties.length, 1);
    const slur = text('( 5 3 2 5\n5--- ) |');
    assert.strictEqual(slur.slurs.length, 1);
    assert.deepStrictEqual(slur.warnings, []);
    assert.strictEqual(text(C.serializeText(slur)).slurs.length, 1);
  },
  '全角符号、1=♭B、小节中间换调'() {
    assert.strictEqual(body(text('（ 5 3 ） 6：2＇ 5， |')), "4/4 ( 5 3 ) 6:2' 5, |");
    assert.strictEqual(body(text('1=♭B 1 1 1 1 |')), '4/4 b7 b7 b7 b7 |');
    assert.strictEqual(body(text('1 2 1=G 1 2 |')), '4/4 1 2 5 6 |');
  },
  async 'UTF-16 编码的 XML'() {
    const src = '<?xml version="1.0" encoding="UTF-16"?><a/>';
    const bytes = new Uint8Array(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(src, 'utf16le')]));
    assert.strictEqual(await C.readScoreTextFromBytes(bytes), src);
  },
};

(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(tests)) {
    try { await fn(); console.log('ok   ' + name); }
    catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.message).split('\n').join('\n     ')); }
  }
  console.log(`${Object.keys(tests).length - failed}/${Object.keys(tests).length} 通过`);
  process.exitCode = failed ? 1 : 0;
})();
