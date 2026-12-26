'use strict';
(function (root) {
  const NAT_PC = [0, 2, 4, 5, 7, 9, 11];
  const MAJ_SEMI = [0, 2, 4, 5, 7, 9, 11];
  const LETTER_NAMES = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

  function mod(n, m) { return ((n % m) + m) % m; }
  function uniq(arr) { return arr.filter((v, i) => arr.indexOf(v) === i); }

  function keyFromName(name) {
    const m = String(name).trim().match(/^([A-G])([#b]*)$/);
    if (!m) throw new Error('无法识别的调名：' + name);
    const base = LETTER_NAMES.indexOf(m[1]);
    let acc = 0;
    for (const ch of m[2]) acc += ch === '#' ? 1 : -1;
    const tonicPc = mod(NAT_PC[base] + acc, 12);
    let fifths = null;
    for (let f = -7; f <= 7; f++) {
      if (mod(7 * f, 12) === tonicPc && mod(4 * f, 7) === base) { fifths = f; break; }
    }
    return { name: m[1] + m[2], tonicPc, tonicLetter: base, fifths };
  }

  function keyFromFifths(fifths) {
    const pc = mod(7 * fifths, 12);
    const letter = mod(4 * fifths, 7);
    const alt = keySigAlterForLetter(letter, fifths);
    let name = LETTER_NAMES[letter];
    if (alt > 0) name += '#'.repeat(alt);
    else if (alt < 0) name += 'b'.repeat(-alt);
    return { name, tonicPc: pc, tonicLetter: letter, fifths };
  }

  function keySigAlterForLetter(L, fifths) {
    if (fifths === null || fifths === undefined) return 0;
    const sharpOrder = [3, 0, 4, 1, 5, 2, 6];
    const flatOrder = [6, 2, 5, 1, 4, 0, 3];
    if (fifths > 0) return sharpOrder.slice(0, fifths).filter(x => x === L).length;
    if (fifths < 0) return -flatOrder.slice(0, -fifths).filter(x => x === L).length;
    return 0;
  }

  function diatonicAlter(L, key) {
    const off = mod(L - key.tonicLetter, 7);
    const expectedPc = mod(key.tonicPc + MAJ_SEMI[off], 12);
    let d = mod(expectedPc - NAT_PC[L], 12);
    if (d > 6) d -= 12;
    return d;
  }

  function doMidiOf(key) { return 60 + key.tonicPc; }

  function pitchToSpec(midi, letter, key) {
    if (typeof letter === 'string') letter = LETTER_NAMES.indexOf(letter);
    const digit = mod(letter - key.tonicLetter, 7) + 1;
    const pc = mod(midi, 12);
    let diff = mod(pc - NAT_PC[letter], 12);
    if (diff > 6) diff -= 12;
    const a = diff - diatonicAlter(letter, key);
    // 八度按扣除升降号后的唱名基准算，保证 b1、#7 等反推 midi 严格相等
    const o = Math.floor((midi - a - doMidiOf(key)) / 12);
    return { d: digit, a, o };
  }

  function specLabel(s) {
    let t = '';
    if (s.a > 0) t += '#'.repeat(s.a);
    else if (s.a < 0) t += 'b'.repeat(-s.a);
    t += s.d;
    if (s.o > 0) t += "'".repeat(s.o);
    else if (s.o < 0) t += ','.repeat(-s.o);
    return t;
  }

  const DUR_TABLE = {
    '0.125': { ulv: 3, dot: false, dash: 0 },
    '0.1875': { ulv: 3, dot: true, dash: 0 },
    '0.25': { ulv: 2, dot: false, dash: 0 },
    '0.375': { ulv: 2, dot: true, dash: 0 },
    '0.5': { ulv: 1, dot: false, dash: 0 },
    '0.75': { ulv: 1, dot: true, dash: 0 },
    '1': { ulv: 0, dot: false, dash: 0 },
    '1.5': { ulv: 0, dot: true, dash: 0 },
    '0.0625': { ulv: 4, dot: false, dash: 0 },
  };

  function isStandardSingle(B) {
    B = Math.round(B * 100000) / 100000;
    return !!DUR_TABLE[B] || (Number.isInteger(B) && B >= 1);
  }

  function durationParams(B, warnings) {
    B = Math.round(B * 100000) / 100000;
    if (DUR_TABLE[B]) return Object.assign({}, DUR_TABLE[B], { B });
    if (Number.isInteger(B) && B >= 2) return { ulv: 0, dot: false, dash: B - 1, B };
    if (warnings) warnings.push('非常规时值 ' + B + ' 拍，已近似处理');
    if (B >= 1) {
      const base = Math.floor(B);
      return { ulv: 0, dot: (B - base) > 0.25 && (B - base) < 0.75, dash: Math.max(0, base - 1), B };
    }
    const lv = Math.max(1, Math.min(4, Math.round(Math.log2(1 / Math.max(B, 0.0625)))));
    return { ulv: lv, dot: false, dash: 0, B };
  }

  const STANDARD_PIECES = [4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25, 0.1875, 0.125, 0.0625];
  // 只在能精确拆尽时拆（二进制分母时值精确到 1/64）；拆不尽返回 [B] 保留原拍数，绝不丢余数
  function splitBeatsStandard(B) {
    if (isStandardSingle(B)) return [B];
    const out = [];
    let rest = B;
    let guard = 0;
    while (rest > 1e-9 && guard++ < 64) {
      let p = null;
      for (const u of STANDARD_PIECES) if (u <= rest + 1e-9) { p = u; break; }
      if (!p) break;
      out.push(p);
      rest = rest - p;
    }
    return Math.abs(rest) < 1e-9 && out.length ? out : [B];
  }

  function ulvFromType(ty) {
    if (ty === '64th') return 4;
    if (ty === '32nd') return 3;
    if (ty === '16th') return 2;
    if (ty === 'eighth') return 1;
    return 0;
  }

  function defaultNormalNotes(actual) {
    if (actual <= 2) return 1;
    let p = 1;
    while (p * 2 < actual) p *= 2;
    return p;
  }

  function durSuffix(p) {
    return '_'.repeat(p.ulv) + (p.dot ? '.' : '') + '-'.repeat(p.dash || 0);
  }

  function specToMidi(s, key) {
    return doMidiOf(key) + 12 * s.o + MAJ_SEMI[s.d - 1] + s.a;
  }

  function specToLetter(s, key) {
    return mod(key.tonicLetter + s.d - 1, 7);
  }

  // 目标调与原调相差超过 6 个五度时，换用目标调的等音调字母视角拼写，避免满谱重升 / 重降
  function respellKey(dstKey, srcKey) {
    if (!srcKey || srcKey.fifths == null || dstKey.fifths == null) return dstKey;
    const diff = dstKey.fifths - srcKey.fifths;
    if (Math.abs(diff) <= 6) return dstKey;
    const fifths = dstKey.fifths - 12 * Math.sign(diff);
    return { name: dstKey.name, tonicPc: dstKey.tonicPc, tonicLetter: mod(4 * fifths, 7), fifths };
  }

  function transposePitch(p, srcKey, dstKey) {
    return pitchToSpec(p.midi, p.letter, respellKey(dstKey, srcKey));
  }

  function transposeSpecInKey(s, srcKey, dstKey) {
    return transposePitch({ midi: specToMidi(s, srcKey), letter: specToLetter(s, srcKey) }, srcKey, dstKey);
  }

  function assignMeasureNumbers(measures) {
    let num = 1;
    for (const m of measures) {
      if (m.explicitNumber !== null && m.explicitNumber !== undefined) num = m.explicitNumber;
      m.number = num;
      num += m.span || 1;
    }
  }

  function assignDisplayMeters(measures) {
    let prev = null;
    for (const m of measures) {
      if (!m.meter) { m.m = null; continue; }
      const k = m.meter.join('/');
      if (prev !== k) { m.m = m.meter.slice(); prev = k; }
      else m.m = null;
    }
  }

  function checkBeats(measures, warnings) {
    for (let i = 0; i < measures.length; i++) {
      const m = measures[i];
      if (!m.meter || (m.span && m.span > 1)) continue;
      if (m.ev.length === 1 && m.ev[0].k === 'mr') continue;
      let sum = 0;
      for (const e of m.ev) {
        if ((e.k === 'r' || e.k === 'n') && !e._isGraceOnly) sum += e.B || 0;
      }
      const expected = m.meter[0] * 4 / m.meter[1];
      if (Math.abs(sum - expected) > 0.02 && !(i === 0 && sum < expected)) {
        warnings.push('第 ' + m.number + ' 小节拍数合计 ' + (Math.round(sum * 100) / 100) +
          ' 拍，与拍号 ' + m.meter[0] + '/' + m.meter[1] + '（' + expected + ' 拍）不一致');
      }
    }
  }

  function fillPitchesIntoEvent(e, pitchSpecs, warn) {
    if (pitchSpecs.length === 1) { e.lo = null; e.hi = pitchSpecs[0]; }
    else if (pitchSpecs.length >= 2) {
      e.lo = pitchSpecs[0];
      e.hi = pitchSpecs[pitchSpecs.length - 1];
    } else { e.lo = null; e.hi = null; }
  }

  function applyDur(e, B, keepShape) {
    e.B = B;
    if (keepShape || e.tupletLabel) return;
    const dp = durationParams(B, null);
    e.ulv = dp.ulv; e.dot = dp.dot; e.dash = dp.dash;
  }

  function warnDurations(measures, warnings) {
    let tupShown = false;
    for (const m of measures) {
      for (const e of m.ev) {
        if (e.k !== 'n' && e.k !== 'r') continue;
        const nom = e.tupletLabel ? (e._nomB || e.B) : e.B;
        if (!isStandardSingle(nom)) {
          warnings.push('第 ' + m.number + ' 小节有 ' + (Math.round(e.B * 1000) / 1000) + ' 拍的音，一个标准音符写不出，已按近似时值画，请核对');
        }
        if (e.tupletLabel && !isStandardSingle(e._nomB || 1) && !tupShown) { warnings.push('部分连音内有复附点等非标准时值，已拆段处理，请核对'); tupShown = true; }
      }
    }
  }

  function expandNonStandard(ev, ties, warnings) {
    const out = [];
    const mapLast = new Map();
    let warnShown = false;
    for (const e of ev) {
      const nomB = e.tupletLabel ? (e._nomB || e.B) : e.B;
      if ((e.k !== 'n' && e.k !== 'r') || isStandardSingle(nomB)) { out.push(e); continue; }
      const pieces = splitBeatsStandard(nomB);
      if (pieces.length <= 1) { out.push(e); continue; }
      const origTieMidis = e._tieMidis || [];
      const ratio = e.tupletLabel ? (e._tupRatio || 1) : 1;
      const subEv = [];
      const origB = e.B;
      pieces.forEach((pb, idx) => {
        const sub = idx === 0 ? e : Object.assign({}, e);
        applyDur(sub, pb * ratio, !!e.tupletLabel);
        if (e.tupletLabel) {
          const dp = durationParams(pb, null);
          sub.ulv = dp.ulv; sub.dot = dp.dot; sub.dash = dp.dash;
          sub._nomB = pb;
        }
        sub.nb = idx === 0 ? e.nb : true;
        sub._tieMidis = idx === pieces.length - 1 ? origTieMidis : [];
        if (idx > 0) {
          sub.accent = false;
          sub.grace = null;
          delete sub._graceSrc;
        }
        subEv.push(sub);
      });
      subEv[subEv.length - 1]._endBeam = true;
      mapLast.set(e, subEv[subEv.length - 1]);
      for (let k = 0; k + 1 < subEv.length; k++) {
        if (subEv[k].k === 'n') {
          ties.push({ from: subEv[k], to: subEv[k + 1], midis: (subEv[k]._srcPitches || []).map(p => p.midi), _split: true });
        }
      }
      for (const sub of subEv) out.push(sub);
      if (!warnShown && warnings) {
        warnings.push('部分记号不是单一标准时值（如复附点或同时写附点与增时线），已自动拆成 ' + pieces.join(' + ') +
          ' 拍并用延音线连接（示例原 ' + (Math.round(origB * 1000) / 1000) + ' 拍）');
        warnShown = true;
      }
    }
    return { ev: out, mapLast };
  }

  // 文本简谱解析：输出的是已按 dstKey 移调完成的 vm
  function parseJianpuText(text, initKey, dstKey) {
    let s = String(text)
      .replace(/[\uFF01-\uFF5E]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
      .replace(/[—–−]/g, '-')
      .replace(/[’‘]/g, "'").replace(/＿/g, '_').replace(/．/g, '.')
      .replace(/－/g, '-').replace(/｜/g, '|').replace(/♯/g, '#').replace(/♭/g, 'b')
      .replace(/̇/g, "'").replace(/̣/g, ',')
      .replace(/͑/g, "'").replace(/͠/g, ',');
    const warnings = [];
    const ties = [];
    const slurs = [];
    const sysLists = [];
    let curKey = initKey;
    let curMeter = [4, 4];
    const firstSrcKey = initKey;
    const slurStack = [];
    const tupStack = [];
    let tupSeq = 0;
    let lastNote = null;
    let tieFrom = null;

    for (const rawLine of s.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const spaced = line.replace(/t(\d+)\s*\[/g, ' t$1[ ').replace(/([|()~;\]])/g, ' $1 ').replace(/\s+/g, ' ').trim();
      const rawTokens = spaced ? spaced.split(' ') : [];
      const tokens = [];
      for (const t of rawTokens) {
        if (/^-{2,}$/.test(t)) { for (let k = 0; k < t.length; k++) tokens.push('-'); }
        else tokens.push(t);
      }
      const measures = [];
      let ev = [];
      let pendingNb = false;

      const flush = () => {
        if (!ev.length) return;
        const m = { ev, meter: curMeter.slice(), span: 1, number: null };
        if (ev.length === 1 && ev[0].k === 'mr') m.span = ev[0].count;
        measures.push(m);
        ev = [];
      };

      for (let ti = 0; ti < tokens.length; ti++) {
        const tk = tokens[ti];
        if (!tk) continue;
        if (tk === '|' || tk === '||') { flush(); continue; }
        // 支持 1=Bb、1=bB、1=♭B（半角化后）、前后升降号；小节中间换调不强行切小节
        const mk = (tk === '1=' ? tk + (tokens[ti + 1] || '') : tk).match(/^1=([#b]*)([A-G])([#b]*)$/);
        if (mk) {
          if (tk === '1=') ti++;
          try { curKey = keyFromName(mk[2] + mk[1] + mk[3]); } catch (err) { warnings.push(err.message); }
          continue;
        }
        if (tk === '1=') { warnings.push('忽略不完整的调号写法 1='); continue; }
        const mm = tk.match(/^(\d+)\/(\d+)$/);
        if (mm) {
          if (ev.length) flush();
          curMeter = [parseInt(mm[1], 10), parseInt(mm[2], 10)];
          continue;
        }
        if (tk === '-') {
          const prev = ev.length ? ev[ev.length - 1] : null;
          if (prev && (prev.k === 'n' || prev.k === 'r')) { applyDur(prev, (prev.B || 1) + 1); }
          else warnings.push('增时线 - 前面没有音符');
          continue;
        }
        if (tk === ';') { pendingNb = true; continue; }
        const tkm = tk.match(/^t(\d+)\[$/);
        if (tkm) {
          const n = parseInt(tkm[1], 10);
          if (n < 2) { warnings.push('连音数至少为 2：' + tk); continue; }
          tupStack.push({ actual: n, normal: defaultNormalNotes(n), label: String(n), id: 'tt-' + (++tupSeq) });
          continue;
        }
        if (tk === ']') {
          if (tupStack.length) tupStack.pop();
          else warnings.push('多余的 ] （前面没有对应的 tN[）');
          continue;
        }
        if (tk === '~') {
          if (lastNote) tieFrom = lastNote;
          else warnings.push('延音线 ~ 前面没有音符');
          continue;
        }
        if (tk === '(') { slurStack.push({ from: null }); continue; }
        if (tk === ')') {
          const top = slurStack.pop();
          if (!top || !top.from) warnings.push('连线括号 ) 没有匹配的开始');
          else if (lastNote && lastNote !== top.from) slurs.push({ from: top.from, to: lastNote });
          continue;
        }
        const mr = tk.match(/^r(\d+)$/i);
        if (mr) {
          ev.push({ k: 'mr', count: parseInt(mr[1], 10) });
          continue;
        }
        // 逐字符宽容解析：# b 数字 : ' , _ . -
        let restSrc = '', suffixSrc = '', seenSuffix = false, seenDigit = false;
        let badCh = false;
        for (const ch of tk) {
          if (ch === '_' || ch === '.' || ch === '-') { suffixSrc += ch; seenSuffix = true; continue; }
          if (ch === ':' || ch === "'" || ch === ',' || ch === '#' || ch === 'b' || (ch >= '0' && ch <= '7')) {
            if (seenSuffix && (ch === '#' || ch === 'b' || (ch >= '0' && ch <= '7') || ch === ':')) badCh = true;
            restSrc += ch;
          } else badCh = true;
        }
        if (badCh || !restSrc) { warnings.push('忽略无法识别记号：' + tk); continue; }
        const ulvN = (suffixSrc.match(/_/g) || []).length;
        const dotB = suffixSrc.indexOf('.') >= 0;
        const dashN = (suffixSrc.match(/-/g) || []).length;
        const B = (1 / Math.pow(2, ulvN)) * (dotB ? 1.5 : 1) + dashN;
        const tup = tupStack.length ? tupStack[tupStack.length - 1] : null;
        const effB = tup ? (B * tup.normal / tup.actual) : B;
        if (restSrc === '0' || (restSrc.indexOf(':') < 0 && restSrc.replace(/[#'|,]/g, '') === '0')) {
          const r = { k: 'r' };
          applyDur(r, effB, !!tup);
          if (tup) r._nomB = B, r._tupRatio = tup.normal / tup.actual;
          if (tup) { r.ulv = ulvN; r.dot = dotB; r.dash = dashN; r.tupletGroupId = tup.id; r.tupletLabel = tup.label; }
          ev.push(r);
          pendingNb = false;
          continue;
        }
        const parts = restSrc.split(':');
        if (parts.length > 2) { warnings.push('双音记号最多两音（低:高）：' + tk); continue; }
        const pitches = [];
        let ok = true;
        for (const part of parts) {
          const pm = part.match(/^([#b]*)([1-7])(['|,]*)$/);
          if (!pm) { warnings.push('忽略无法识别记号：' + tk); ok = false; break; }
          let a = 0;
          for (const ch of pm[1]) a += ch === '#' ? 1 : -1;
          let o = 0;
          for (const ch of pm[3]) o += ch === "'" ? 1 : -1;
          const d = parseInt(pm[2], 10);
          pitches.push({
            midi: doMidiOf(curKey) + 12 * o + MAJ_SEMI[d - 1] + a,
            letter: mod(curKey.tonicLetter + d - 1, 7),
          });
        }
        if (!ok) continue;
        const ne = {
          k: 'n', lo: null, hi: null, accent: false, grace: null,
          _srcPitches: pitches, _srcKey: curKey,
        };
        applyDur(ne, effB, !!tup);
        if (tup) {
          ne.ulv = ulvN; ne.dot = dotB; ne.dash = dashN; ne.tupletGroupId = tup.id; ne.tupletLabel = tup.label;
          ne._nomB = B; ne._tupRatio = tup.normal / tup.actual;
        }
        for (const open of slurStack) if (!open.from) open.from = ne;
        if (tieFrom) {
          const fromMidis = tieFrom._srcPitches.map(p => p.midi);
          const same = fromMidis.filter(m => pitches.some(p => p.midi === m));
          if (!same.length) warnings.push('延音线 ~ 两端音高不同：' + tk + '（不同音之间请用括号连线）');
          ties.push({ from: tieFrom, to: ne, midis: same.length ? same : fromMidis.slice(0, 1) });
          tieFrom = null;
        }
        if (pendingNb) { ne.nb = true; pendingNb = false; }
        ev.push(ne);
        lastNote = ne;
      }
      flush();
      if (measures.length) sysLists.push(measures);
    }
    if (tupStack.length) warnings.push('有连音标记 tN[ 未写闭合 ]，已按已输入范围画出连音括线');
    if (slurStack.length) warnings.push('有未闭合的连线括号 (');

    const allM = [];
    for (const l of sysLists) for (const m of l) allM.push(m);
    const lastMap = new Map();
    for (const m of allM) {
      const r = expandNonStandard(m.ev, ties, warnings);
      m.ev = r.ev;
      for (const [a, b] of r.mapLast) lastMap.set(a, b);
    }
    for (const t of ties) if (!t._split && lastMap.has(t.from)) t.from = lastMap.get(t.from);
    for (const sl of slurs) if (lastMap.has(sl.from)) sl.from = lastMap.get(sl.from);
    warnDurations(allM, warnings);
    assignMeasureNumbers(allM);
    assignDisplayMeters(allM);
    checkBeats(allM, warnings);

    const vm = {
      title: '', tempo: null, tempoUnit: 'quarter',
      dstKey, srcKey: firstSrcKey,
      systems: sysLists.map(list => ({ label: list[0].number, measures: list })),
      ties, slurs, warnings: uniq(warnings), sourceType: 'text',
      measureRange: allM.length ? [allM[0].number, allM[allM.length - 1].number + (allM[allM.length - 1].span || 1) - 1] : null,
    };
    retargetTextVm(vm, dstKey);
    return vm;
  }

  function retargetTextVm(vm, dstKey) {
    for (const sys of vm.systems) {
      for (const m of sys.measures) {
        for (const e of m.ev) {
          if (e.k !== 'n') continue;
          const sk = e._srcKey || vm.srcKey;
          const order = e._srcPitches.map(p => ({ p, s: transposePitch(p, sk, dstKey) }))
            .sort((a, b) => a.p.midi - b.p.midi);
          fillPitchesIntoEvent(e, order.map(x => x.s));
          applyDur(e, e.B);
        }
      }
    }
    vm.dstKey = dstKey;
  }

  // ---------- MusicXML ----------
  function lname(el) { return el.localName || el.nodeName.replace(/^.*:/, ''); }
  function children(el, name) {
    const out = [];
    if (!el) return out;
    for (let i = 0; i < el.childNodes.length; i++) {
      const c = el.childNodes[i];
      if (c.nodeType === 1 && (!name || lname(c) === name)) out.push(c);
    }
    return out;
  }
  function child(el, name) { const c = children(el, name); return c.length ? c[0] : null; }
  function deepChildren(el, name) {
    const out = [];
    const walk = n => {
      if (!n || !n.childNodes) return;
      for (let i = 0; i < n.childNodes.length; i++) {
        const c = n.childNodes[i];
        if (c.nodeType === 1) {
          if (lname(c) === name) out.push(c);
          walk(c);
        }
      }
    };
    walk(el);
    return out;
  }
  function textOf(el) { return el ? (el.textContent || '').trim() : ''; }

  function listParts(doc) {
    const out = [];
    if (!doc || !doc.documentElement) return out;
    for (const sp of deepChildren(doc.documentElement, 'score-part')) {
      out.push({ id: sp.getAttribute('id'), name: textOf(child(sp, 'part-name')) || sp.getAttribute('id') });
    }
    return out;
  }

  function firstFifthsOf(measureEls) {
    for (const me of measureEls) {
      const ks = deepChildren(me, 'fifths');
      if (ks.length) return parseInt(textOf(ks[0]), 10) || 0;
    }
    return 0;
  }

  function dedupPitches(arr) {
    const seen = new Set(), out = [];
    for (const p of arr) if (!seen.has(p.midi)) { seen.add(p.midi); out.push(p); }
    return out;
  }

  function estMeasureWidth(m) {
    let w = 0;
    if (m.m) w += 56;
    for (const e of m.ev) {
      if (e.k === 'mr') w += 2 * (40 + 14 * e.count) + 40 + 24;
      else if (e.k === 'r') w += 34 + (e.dash || 0) * 44 + 24;
      else w += 36 + (e.dash || 0) * 44 + (e.dot ? 15 : 0) + (e.grace && e.grace.length ? 80 : 0) + 24;
    }
    return w + 30 + 2 * 28;
  }

  function packSystems(allM, breakBefore) {
    if (breakBefore && breakBefore.size) {
      const lists = [];
      let cur = [];
      for (const m of allM) {
        if (breakBefore.has(m) && cur.length) { lists.push(cur); cur = []; }
        cur.push(m);
      }
      if (cur.length) lists.push(cur);
      return lists;
    }
    const lists = [];
    let cur = [], w = 0;
    const budget = 2440;
    for (const m of allM) {
      const mw = estMeasureWidth(m);
      if (cur.length && w + mw > budget) { lists.push(cur); cur = []; w = 0; }
      cur.push(m);
      w += mw;
    }
    if (cur.length) lists.push(cur);
    return lists;
  }

  function parseMusicXML(doc, opts) {
    opts = opts || {};
    const warnings = [];
    const rootEl = doc && doc.documentElement;
    if (!rootEl || lname(rootEl) !== 'score-partwise') {
      throw new Error('不是 MusicXML 文件（根节点应为 score-partwise）');
    }
    const parts = listParts(doc);
    if (!parts.length) throw new Error('MusicXML 里没有找到任何声部（score-part）');
    const partEls = children(rootEl, 'part');
    const wantId = opts.partId || parts[0].id;
    const partEl = partEls.find(p => p.getAttribute('id') === wantId) || partEls[0];
    if (!partEl) throw new Error('未找到所选声部的音符数据');
    const partInfo = parts.find(p => p.id === partEl.getAttribute('id')) || parts[0];

    const title = textOf(deepChildren(rootEl, 'work-title')[0]) ||
      textOf(deepChildren(rootEl, 'movement-title')[0]) || partInfo.name || '';
    // 表头固定画四分音符 ♩，把 ♩.=60、♪=120 等折算为每分钟四分音符数
    let tempo = null;
    const tempoUnit = 'quarter';
    const met = deepChildren(rootEl, 'metronome').find(el => child(el, 'per-minute'));
    if (met) {
      const t = parseFloat(textOf(child(met, 'per-minute')));
      const unit = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }[textOf(child(met, 'beat-unit'))] || 1;
      if (t) tempo = Math.round(t * unit * (child(met, 'beat-unit-dot') ? 1.5 : 1));
    } else {
      const snd = deepChildren(rootEl, 'sound').find(el => el.getAttribute('tempo'));
      if (snd) { const t = parseFloat(snd.getAttribute('tempo')); if (t) tempo = Math.round(t); }
    }

    let divisions = 1, fifths = firstFifthsOf(children(partEl, 'measure')), meter = [4, 4], staves = 1;
    let curKey = keyFromFifths(fifths);
    let mode = 'major';
    let sawMinor = false, multiVoiceWarned = false, nonPitchedWarned = false;
    const overrideSrcKey = opts.srcKeyObj || null;

    const measures = [], slurPairsRaw = [], breakSet = new Set();
    const slurOpen = new Map();
    const staffSel = opts.staff && opts.staff !== 'all' ? String(opts.staff) : null;
    const octShift = (parseInt(opts.octShift, 10) || 0) * 12;
    const pitchMode = opts.pitchMode === 'sounding' ? 'sounding' : 'written';
    const trans = { chromatic: 0, diatonic: 0, octave: 0 };
    let transposeWarned = false;
    const pitchInfoFromXml = (p) => {
      const L = LETTER_NAMES.indexOf(textOf(child(p, 'step')));
      const altEl = child(p, 'alter');
      const alter = altEl ? parseInt(textOf(altEl), 10) || 0 : 0;
      const oct = parseInt(textOf(child(p, 'octave')), 10);
      if (L < 0 || isNaN(oct)) return null;
      if (pitchMode === 'sounding') {
        const midi = 12 * (oct + 1) + NAT_PC[L] + alter + (trans.chromatic + 12 * trans.octave);
        let diat = trans.diatonic;
        if (!diat) {
          let best = 0, bd = 1e9;
          for (let k = -7; k <= 7; k++) {
            const q = Math.floor(k / 7), r = ((k % 7) + 7) % 7;
            const semi = 12 * q + MAJ_SEMI[r];
            const d = Math.abs(semi - trans.chromatic - 12 * trans.octave);
            if (d < bd) { bd = d; best = k; }
          }
          diat = best;
        }
        return { midi: midi + octShift, letter: ((L + diat) % 7 + 7) % 7 };
      }
      return { midi: 12 * (oct + 1) + NAT_PC[L] + alter + octShift, letter: L };
    };

    const hasBeams = deepChildren(partEl, 'beam').length > 0;
    const jumps = [['repeat', '反复'], ['ending', '跳房子'], ['segno', 'Segno'], ['coda', 'Coda']]
      .filter(([tag]) => deepChildren(partEl, tag).length).map(x => x[1]);
    if (deepChildren(partEl, 'sound').some(el => el.getAttribute('dacapo') || el.getAttribute('dalsegno'))) jumps.push('D.C./D.S.');
    if (jumps.length) warnings.push('谱中有反复或跳转记号（' + jumps.join('、') + '），本工具不输出，请对照原谱补上');
    const graceQueue = []; // 跨小节累积，归到紧接的主音所在 slot
    const measureEls = children(partEl, 'measure');
    for (let mi = 0; mi < measureEls.length; mi++) {
      const me = measureEls[mi];
      const explicitNumber = /^\d+$/.test(me.getAttribute('number') || '') ? parseInt(me.getAttribute('number'), 10) : null;
      const pr = child(me, 'print');
      if (pr && (pr.getAttribute('new-system') === 'yes' || pr.getAttribute('new-page') === 'yes') && mi > 0) {
        breakSet.add(me);
      }

      for (const at of children(me, 'attributes')) {
        const d = child(at, 'divisions');
        if (d) divisions = parseFloat(textOf(d)) || divisions;
        const k = child(at, 'key');
        if (k) {
          const f = child(k, 'fifths');
          if (f) fifths = parseInt(textOf(f), 10);
          const mo = child(k, 'mode');
          mode = mo ? textOf(mo) : 'major';
          curKey = keyFromFifths(fifths);
          if (mode === 'minor') sawMinor = true;
        }
        const tm = child(at, 'time');
        if (tm) {
          let bsum = 0;
          for (const b of children(tm, 'beats')) {
            for (const pb of textOf(b).split('+')) bsum += parseFloat(pb) || 0;
          }
          meter = [bsum || 4, parseInt(textOf(child(tm, 'beat-type')), 10) || 4];
        }
        const st = child(at, 'staves');
        if (st) staves = parseInt(textOf(st), 10) || 1;
        const trEl = child(at, 'transpose');
        if (trEl) {
          trans.chromatic = parseInt(textOf(child(trEl, 'chromatic')), 10) || 0;
          trans.octave = parseInt(textOf(child(trEl, 'octave-change')), 10) || 0;
          trans.diatonic = parseInt(textOf(child(trEl, 'diatonic')), 10) || 0;
        }
      }

      const dynHere = [];
      let hairpinHere = null;
      for (const dir of deepChildren(me, 'direction')) {
        for (const dt of children(dir, 'direction-type')) {
          const dy = child(dt, 'dynamics');
          if (dy) {
            const names = children(dy).map(c => lname(c)).join('');
            if (names) dynHere.push(names);
          }
          const wd = child(dt, 'wedge');
          if (wd) {
            const wt = wd.getAttribute('type');
            if (wt === 'crescendo') hairpinHere = 'cresc';
            else if (wt === 'diminuendo') hairpinHere = 'dim';
          }
        }
      }

      const mrEls = deepChildren(me, 'multiple-rest');
      if (mrEls.length) {
        const cnt = parseInt(textOf(mrEls[0]), 10);
        if (cnt > 0 && !deepChildren(me, 'pitch').length) {
          // MusicXML 规范：后面 cnt-1 个休止小节仍逐个写在文件里，需跳过；同时兼容省略它们的文件
          let span = 1;
          while (span < cnt) {
            const nx = measureEls[mi + 1];
            const nxNum = nx ? parseInt(nx.getAttribute('number'), 10) : NaN;
            if (span === 1 && (!nx || (explicitNumber !== null && nxNum >= explicitNumber + cnt))) { span = cnt; break; }
            if (!nx || ['pitch', 'time', 'key', 'multiple-rest'].some(t => deepChildren(nx, t).length)) break;
            mi++; span++;
          }
          const m = {
            ev: [{ k: 'mr', count: span }], meter: meter.slice(), span, number: null,
            explicitNumber, _meEl: me, dyn: uniq(dynHere),
          };
          measures.push(m);
          continue;
        }
      }

      if (children(me, 'backup').length && !multiVoiceWarned) {
        warnings.push('谱中含多声部同奏（backup），已按发声时间点合并到最多两行（被后音覆盖的延留音会截断）；复杂复调建议分声部导出');
        multiVoiceWarned = true;
      }

      if ((trans.chromatic !== 0 || trans.octave !== 0) && pitchMode === 'written' && !transposeWarned) {
        warnings.push('此声部标有乐器移调（<transpose>，相差 ' + (trans.chromatic + 12 * trans.octave) + ' 半音），当前按「记谱音高」转换；如需实际发声音高可在上方切换');
        transposeWarned = true;
      }

      const slots = new Map();
      let activeTup = null, tupCounter = 0;
      let pos = 0, maxPos = 0, lastOnset = null;
      const ensureSlot = (onset) => {
        if (!slots.has(onset)) {
          slots.set(onset, { pos: onset, pitches: [], dur: 0, rest: true, accent: false, tieMidis: [], graces: [], nomDur: 0 });
        }
        return slots.get(onset);
      };

      for (const el of children(me)) {
        const tag = lname(el);
        if (tag === 'backup') {
          const bd = child(el, 'duration');
          pos -= bd ? (parseFloat(textOf(bd)) || 0) : 0;
          continue;
        }
        if (tag === 'forward') {
          const fd = child(el, 'duration');
          pos += fd ? (parseFloat(textOf(fd)) || 0) : 0;
          maxPos = Math.max(maxPos, pos);
          continue;
        }
        if (tag !== 'note') continue;
        const nd = el;
        const staffEl = child(nd, 'staff');
        const durEl = child(nd, 'duration');
        const durDiv = durEl ? (parseFloat(textOf(durEl)) || 0) : 0;
        const isChord = !!child(nd, 'chord');
        const isGrace = !!child(nd, 'grace');

        if (staffSel && staffEl && String(textOf(staffEl)) !== staffSel) {
          if (!isChord && !isGrace) { pos += durDiv; maxPos = Math.max(maxPos, pos); }
          continue;
        }

        if (isGrace) {
          const p = child(nd, 'pitch');
          if (p) {
            const gp = pitchInfoFromXml(p);
            if (gp) graceQueue.push(gp);
          }
          continue;
        }

        const isRest = !!child(nd, 'rest');
        const on = isChord && lastOnset !== null ? lastOnset : pos;
        const slot = ensureSlot(on);

        const nt = child(nd, 'notations');
        let accent = false;
        let tieStart = children(nd, 'tie').some(t => t.getAttribute('type') === 'start');
        const slurEvents = [];
        if (nt) {
          if (deepChildren(nt, 'accent').length) accent = true;
          for (const td of deepChildren(nt, 'tied')) {
            if (td.getAttribute('type') === 'start') tieStart = true;
          }
          for (const sl of deepChildren(nt, 'slur')) {
            const t = sl.getAttribute('type');
            const num = sl.getAttribute('number') || '1';
            if (t === 'start') slurEvents.push({ kind: 'start', num });
            else if (t === 'stop') slurEvents.push({ kind: 'stop', num });
          }
        }

        if (isRest) {
          if (!slot.pitches.length) { slot.rest = true; slot.dur = Math.max(slot.dur, durDiv); slot.nomDur = Math.max(slot.nomDur, durDiv); }
        } else {
          const p = child(nd, 'pitch');
          let pitchInfo = null;
          if (p) pitchInfo = pitchInfoFromXml(p);
          if (!pitchInfo) {
            if (!nonPitchedWarned) { warnings.push('部分音符缺少标准音高（unpitched/打击乐），已跳过'); nonPitchedWarned = true; }
          } else {
            if (slot.rest) { slot.rest = false; slot.dur = 0; slot.nomDur = 0; } // 别声部同刻休止的时值不套用给音符
            slot.pitches.push(pitchInfo);
            slot.dur = Math.max(slot.dur, durDiv);
            slot.nomDur = Math.max(slot.nomDur, durDiv);
            if (graceQueue.length) slot.graces.push(...graceQueue.splice(0));
            if (tieStart) slot.tieMidis.push(pitchInfo.midi);
          }
        }
        if (accent) slot.accent = true;
        if (!slot.btype) slot.btype = textOf(child(nd, 'type'));
        if (!slot.dots) slot.dots = children(nd, 'dot').length;
        const tmod = child(nd, 'time-modification');
        if (tmod && !isChord) {
          const actual = parseInt(textOf(child(tmod, 'actual-notes')), 10) || 3;
          const normal = parseInt(textOf(child(tmod, 'normal-notes')), 10) || defaultNormalNotes(actual);
          let tupStart = false, tupStop = false;
          if (nt) {
            for (const tu of deepChildren(nt, 'tuplet')) {
              if (tu.getAttribute('type') === 'start') tupStart = true;
              if (tu.getAttribute('type') === 'stop') tupStop = true;
            }
          }
          if (!activeTup || activeTup.actual !== actual || activeTup.normal !== normal || tupStart) {
            activeTup = { id: 'mt-' + mi + '-' + (tupCounter++), actual, normal, label: String(actual), count: 0 };
          }
          if (!slot.tupGroup) slot.tupGroup = activeTup;
          activeTup.count++;
          if (tupStop || activeTup.count >= activeTup.actual) activeTup = null;
        }
        const bms = children(nd, 'beam').concat(deepChildren(nt, 'beam'));
        for (const bm of bms) {
          if ((bm.getAttribute('number') || '1') !== '1') continue;
          if (textOf(bm) === 'begin') slot.beamBegin = true;
          else if (textOf(bm) === 'continue' || textOf(bm) === 'end') slot.beamCont = true;
        }

        for (const se of slurEvents) {
          if (se.kind === 'start') slurOpen.set(se.num, slot);
          else if (se.kind === 'stop') {
            const st = slurOpen.get(se.num);
            if (st) { slurPairsRaw.push([st, slot]); slurOpen.delete(se.num); }
          }
        }

        if (!isChord) { lastOnset = on; pos += durDiv; maxPos = Math.max(maxPos, pos); }
      }

      // 另一声部还在发声时，该声部的休止不打断长音（不产生多余休止槽）
      let sounding = null;
      const ordered = Array.from(slots.values()).sort((a, b) => a.pos - b.pos).filter(s => {
        if (s.pitches.length) { sounding = s; return true; }
        return s.dur > 0 && !(sounding && s.pos < sounding.pos + sounding.dur - 1e-6);
      });
        const beatUnitQuarters = 1; // 减时线/增时线以四分音符为基本单位，与文本简谱及乐理定义一致
      const ev = [];
      const slotEventMap = new Map();
      const splitTies = [];
      let cursor = 0;

      const pushRestGap = (gapDiv) => {
        let q = gapDiv / divisions;
        const units = [4, 2, 1, 0.5, 0.25, 0.125, 0.0625];
        let guard = 0;
        while (q > 1e-6 && guard++ < 64) {
          let picked = null;
          for (const u of units) if (u <= q + 1e-6) { picked = u; break; }
          if (!picked) break;
          const r = { k: 'r' };
          applyDur(r, picked);
          ev.push(r);
          q -= picked;
        }
      };

      for (let oi = 0; oi < ordered.length; oi++) {
        const s = ordered[oi];
        if (s.pos > cursor + 1e-6) pushRestGap(s.pos - cursor);
        const nextPos = oi + 1 < ordered.length ? ordered[oi + 1].pos : Math.max(s.pos + s.dur, maxPos);
        const avail = nextPos - s.pos;
        const useDur = avail > 1e-6 ? Math.min(s.dur, avail) : s.dur;
        const b = (useDur / divisions) / beatUnitQuarters;
        let ne;
        if (s.rest && !s.pitches.length) {
          ne = { k: 'r' };
          applyDur(ne, b);
        } else {
          ne = { k: 'n', lo: null, hi: null, accent: s.accent, grace: null, _tieMidis: s.tieMidis, _srcPitches: dedupPitches(s.pitches), _srcKey: overrideSrcKey || curKey };
          applyDur(ne, b);
          if (s.tupGroup) {
            ne.ulv = ulvFromType(s.btype || 'eighth');
            ne.dot = (s.dots || 0) > 0;
            ne.dash = 0;
            ne.tupletGroupId = s.tupGroup.id;
            ne.tupletLabel = s.tupGroup.label;
            ne._nomB = b * (s.tupGroup.actual / s.tupGroup.normal); // 还原为记谱时值（去掉连音缩短比例）
            ne._tupRatio = s.tupGroup.normal / s.tupGroup.actual;
          }
          if (s.graces && s.graces.length) ne._graceSrc = s.graces.map(g => [g]);
          if (s.beamBegin || (hasBeams && !s.beamCont)) ne.nb = true;
        }
        if (!ne.tupletLabel) {
          const ex = expandNonStandard([ne], splitTies, null);
          for (const sub of ex.ev) {
            sub._slotRef = s;
            ev.push(sub);
          }
          slotEventMap.set(s, { first: ex.ev[0], last: ex.ev[ex.ev.length - 1] });
        } else {
          ev.push(ne);
          slotEventMap.set(s, { first: ne, last: ne });
        }
        cursor = Math.max(cursor, s.pos + useDur);
      }
      if (maxPos > cursor + 1e-6) pushRestGap(maxPos - cursor);

      const m = {
        ev, meter: meter.slice(), span: 1, number: null, explicitNumber, _meEl: me,
        dyn: uniq(dynHere),
      };
      if (hairpinHere) m.hairpin = hairpinHere;
      measures.push(m);
      m._slotMap = slotEventMap;
      m._splitTies = splitTies;
    }

    const slotToEv = new Map();
    for (const m of measures) if (m._slotMap) for (const [s, e] of m._slotMap) slotToEv.set(s, e);

    // 延音线：tieStart 的槽位连到后面第一个含相同音高的事件（跨小节）
    const ties = [];
    for (const m of measures) if (m._splitTies) for (const st of m._splitTies) ties.push(st);
    const allEvOrdered = [];
    for (const m of measures) for (const e of m.ev) allEvOrdered.push(e);
    for (let i = 0; i < allEvOrdered.length; i++) {
      const e = allEvOrdered[i];
      if (e.k !== 'n' || !e._tieMidis || !e._tieMidis.length) continue;
      const setM = new Set(e._tieMidis);
      for (let j = i + 1; j < allEvOrdered.length; j++) {
        const e2 = allEvOrdered[j];
        if (e2.k !== 'n') continue;
        const matched = e2._srcPitches.map(p => p.midi).filter(m => setM.has(m));
        if (matched.length) {
          ties.push({ from: e, to: e2, midis: matched });
          break;
        }
      }
    }

    const slurs = [];
    for (const [sa, sb] of slurPairsRaw) {
      const a = slotToEv.get(sa), b = slotToEv.get(sb);
      if (a && b && a.first && b.last && a.first !== b.last) slurs.push({ from: a.first, to: b.last });
    }

    assignMeasureNumbers(measures);
    assignDisplayMeters(measures);
    checkBeats(measures, warnings);
    if (ties.some(t => t._split)) warnings.push('部分复附点或非常规时值已自动拆成标准音符并用延音线连接（总拍数不变）');
    warnDurations(measures, warnings);
    if (graceQueue.length) warnings.push('曲末有 ' + graceQueue.length + ' 个倚音后面没有主音，已略去');
    if (sawMinor) warnings.push('原调号含小调（mode=minor），按关系大调 1= 记谱（主音唱作 6）');

    const breakSetM = new Set();
    for (const m of measures) if (breakSet.has(m._meEl)) breakSetM.add(m);

    const firstFifths = firstFifthsOf(measureEls);
    const srcKeyBase = overrideSrcKey || keyFromFifths(opts.srcFifths !== undefined ? opts.srcFifths : firstFifths);
    const dstKey = keyFromName(opts.dstKey || 'C');

    for (const m of measures) {
      for (const e of m.ev) {
        if (e.k !== 'n') continue;
        const sk = overrideSrcKey || e._srcKey;
        const order = (e._srcPitches || []).map(p => ({ p, s: transposePitch(p, sk, dstKey) })).sort((a, b) => a.p.midi - b.p.midi);
        fillPitchesIntoEvent(e, order.map(x => x.s));
        applyDur(e, e.B);
        if (e._graceSrc) {
          e.grace = e._graceSrc.map(g => g.map(p => transposePitch(p, sk, dstKey)));
        }
        delete e._slotMap;
      }
      delete m._slotMap;
    }

    const lists = packSystems(measures, breakSetM);
    return {
      title, tempo, tempoUnit, dstKey, srcKey: srcKeyBase,
      systems: lists.map(list => ({ label: list.length ? list[0].number : 1, measures: list })),
      ties, slurs, warnings: uniq(warnings), sourceType: 'xml',
      measureRange: measures.length ? [measures[0].number, measures[measures.length - 1].number + (measures[measures.length - 1].span || 1) - 1] : null,
      parts, partName: partInfo.name, staves,
      _xml: { measures, overrideSrcKey },
    };
  }

  // 换目标调 / 换原调基准 / 换声部之外不改结构的重算
  function retargetXmlVm(vm, srcKeyOverride, dstKey) {
    const { measures } = vm._xml;
    const remap = new Map();
    for (const m of measures) {
      const oldEv = m.ev.slice();
      m.ev = oldEv.map(e => {
        if (e.k !== 'n') return e;
        const ne = Object.assign({}, e);
        remap.set(e, ne);
        return ne;
      });
    }
    // 注意非音符事件也进入 remap 以保持引用一致（tie/slur 只引用音符）
    for (const m of measures) {
      const skFallback = srcKeyOverride || vm.srcKey;
      for (const e of m.ev) {
        if (e.k !== 'n') continue;
        const sk = srcKeyOverride || e._srcKey || skFallback;
        const order = (e._srcPitches || []).map(p => ({ p, s: transposePitch(p, sk, dstKey) })).sort((a, b) => a.p.midi - b.p.midi);
        fillPitchesIntoEvent(e, order.map(x => x.s));
        applyDur(e, e.B);
        if (e._graceSrc) e.grace = e._graceSrc.map(g => g.map(p => transposePitch(p, sk, dstKey)));
      }
    }
    const remapRef = r => {
      // 非音符对象在 map 里也有映射；音符取新对象
      return remap.get(r) || r;
    };
    vm.ties = vm.ties.map(t => Object.assign({}, t, { from: remapRef(t.from), to: remapRef(t.to) }));
    vm.slurs = vm.slurs.map(t => Object.assign({}, t, { from: remapRef(t.from), to: remapRef(t.to) }));
    vm.dstKey = dstKey;
    vm.srcKey = srcKeyOverride || vm.srcKey;
    vm._xml.srcOverride = srcKeyOverride || null;
  }

  function serializeText(vm) {
    const lines = ['1=' + vm.dstKey.name];
    const notes = [];
    for (const sys of vm.systems) for (const m of sys.measures) for (const e of m.ev) if (e.k === 'n') notes.push(e);
    const nextOf = new Map(notes.map((e, i) => [e, notes[i + 1]]));
    const tieFromSet = new Set(vm.ties.filter(t => nextOf.get(t.from) === t.to).map(t => t.from));
    const count = list => list.reduce((map, e) => map.set(e, (map.get(e) || 0) + 1), new Map());
    const slStart = count(vm.slurs.map(sl => sl.from)), slEnd = count(vm.slurs.map(sl => sl.to));
    for (const sys of vm.systems) {
      const parts = [];
      for (const m of sys.measures) {
        const dbl = m.ev.some(e => e.k === 'n' && e.lo && e.hi);
        const toks = [];
        let prevUl = false, prevTup = null;
        for (const e of m.ev) {
          const tid = e.tupletGroupId || null;
          if (tid !== prevTup) {
            if (prevTup) toks.push(']');
            if (tid) toks.push('t' + (e.tupletLabel || '3') + '[');
            prevTup = tid;
          }
          if (e.nb && !e.tupletLabel && e.k === 'n' && e.ulv && prevUl) toks.push(';');
          for (let k = slStart.get(e) || 0; k > 0; k--) toks.push('(');
          if (e.k === 'mr') toks.push('r' + e.count);
          else if (e.k === 'r') toks.push('0' + durSuffix(e));
          else if (dbl && e.lo) toks.push(specLabel(e.lo) + ':' + specLabel(e.hi) + durSuffix(e));
          else toks.push(specLabel(e.hi || e.lo) + durSuffix(e));
          for (let k = slEnd.get(e) || 0; k > 0; k--) toks.push(')');
          if (e.k === 'n' && tieFromSet.has(e)) toks.push('~');
          prevUl = e.k === 'n' && !!e.ulv;
        }
        if (prevTup) toks.push(']');
        const seg = [];
        if (m.m) seg.push(m.m[0] + '/' + m.m[1]);
        seg.push(toks.join(' '));
        parts.push(seg.join(' '));
      }
      if (parts.length) lines.push(parts.join(' | ') + ' |');
    }
    return lines.join('\n');
  }

  function findEocd(u8) {
    const minPos = Math.max(0, u8.length - 65557);
    for (let i = u8.length - 22; i >= minPos; i--) {
      if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) return i;
    }
    return -1;
  }

  function listZipEntries(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const eocd = findEocd(u8);
    if (eocd < 0) throw new Error('不是有效的 .mxl（ZIP）文件');
    const count = dv.getUint16(eocd + 10, true);
    let off = dv.getUint32(eocd + 16, true);
    const dec = new TextDecoder('utf-8');
    const entries = [];
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(off, true) !== 0x02014b50) break;
      const method = dv.getUint16(off + 10, true);
      const compSize = dv.getUint32(off + 20, true);
      const nameLen = dv.getUint16(off + 28, true);
      const extraLen = dv.getUint16(off + 30, true);
      const cmtLen = dv.getUint16(off + 32, true);
      const localOff = dv.getUint32(off + 42, true);
      const name = dec.decode(u8.subarray(off + 46, off + 46 + nameLen));
      entries.push({ name, method, compSize, localOff });
      off += 46 + nameLen + extraLen + cmtLen;
    }
    return entries;
  }

  async function inflateRaw(slice) {
    if (typeof DecompressionStream === 'undefined') throw new Error('当前浏览器不支持 .mxl 解压，请改用解压后的 .musicxml 文件');
    const ds = new DecompressionStream('deflate-raw');
    const stream = new Blob([slice]).stream().pipeThrough(ds);
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function readZipEntryBytes(u8, entry) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    const lo = entry.localOff;
    if (dv.getUint32(lo, true) !== 0x04034b50) throw new Error('.mxl 内部条目损坏');
    const nameLen = dv.getUint16(lo + 26, true);
    const extraLen = dv.getUint16(lo + 28, true);
    const start = lo + 30 + nameLen + extraLen;
    const comp = u8.subarray(start, start + entry.compSize);
    if (entry.method === 0) return comp;
    if (entry.method === 8) return inflateRaw(comp);
    throw new Error('.mxl 使用了不支持的压缩方式 ' + entry.method);
  }

  function utf16Label(u8) {
    if ((u8[0] === 0xff && u8[1] === 0xfe) || (u8[0] === 0x3c && u8[1] === 0)) return 'utf-16le';
    if ((u8[0] === 0xfe && u8[1] === 0xff) || (u8[0] === 0 && u8[1] === 0x3c)) return 'utf-16be';
    return null;
  }

  async function readScoreTextFromBytes(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const u16 = utf16Label(u8);
    if (u16) return new TextDecoder(u16).decode(u8);
    let i = 0;
    while (i < u8.length && (u8[i] === 0xef || u8[i] === 0xbb || u8[i] === 0xbf || u8[i] <= 32)) i++;
    if (u8[i] === 0x3c) return new TextDecoder('utf-8').decode(u8);
    if (u8[0] === 0x50 && u8[1] === 0x4b) {
      const entries = listZipEntries(u8);
      let targetPath = null;
      const cont = entries.find(e => e.name === 'META-INF/container.xml');
      if (cont) {
        const cText = new TextDecoder('utf-8').decode(await readZipEntryBytes(u8, cont));
        const m = cText.match(/full-path\s*=\s*["']([^"']+)["']/i);
        if (m) targetPath = m[1];
      }
      let entry = targetPath ? entries.find(e => e.name === targetPath) : null;
      if (!entry) entry = entries.find(e => /\.(musicxml|xml)$/i.test(e.name) && e.name.indexOf('META-INF/') !== 0);
      if (!entry) throw new Error('.mxl 压缩包里没有找到乐谱 XML 文件');
      const xmlBytes = await readZipEntryBytes(u8, entry);
      return new TextDecoder(utf16Label(xmlBytes) || 'utf-8').decode(xmlBytes);
    }
    throw new Error('无法识别的文件格式：请上传 .musicxml / .xml / .mxl 文件');
  }

  function parseMusicXmlString(str, opts) {
    const doc = new DOMParser().parseFromString(str, 'application/xml');
    const pe = doc.querySelector && doc.querySelector('parsererror');
    if (pe || (doc.documentElement && lname(doc.documentElement) === 'parsererror')) {
      throw new Error('XML 格式有误，无法解析');
    }
    return parseMusicXML(doc, opts);
  }

  const CRC_TABLE = (function () {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(u8) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  // 生成 store（不压缩）格式 ZIP，纯浏览器/Node 通用，UTF-8 文件名
  function createZipStore(files) {
    const enc = new TextEncoder();
    const chunks = [];
    const centrals = [];
    let offset = 0;
    const now = new Date();
    const dosTime = ((now.getHours() & 31) << 11) | ((now.getMinutes() & 63) << 5) | ((now.getSeconds() / 2) & 31);
    const dosDate = (((now.getFullYear() - 1980) & 127) << 9) | (((now.getMonth() + 1) & 15) << 5) | (now.getDate() & 31);
    for (const f of files) {
      const nameBytes = enc.encode(f.name);
      const data = f.data instanceof Uint8Array ? f.data : new Uint8Array(f.data);
      const crc = crc32(data);
      const lh = new Uint8Array(30);
      const ldv = new DataView(lh.buffer);
      ldv.setUint32(0, 0x04034b50, true);
      ldv.setUint16(4, 20, true);
      ldv.setUint16(6, 0x0800, true);
      ldv.setUint16(8, 0, true);
      ldv.setUint16(10, dosTime, true);
      ldv.setUint16(12, dosDate, true);
      ldv.setUint32(14, crc, true);
      ldv.setUint32(18, data.length, true);
      ldv.setUint32(22, data.length, true);
      ldv.setUint16(26, nameBytes.length, true);
      ldv.setUint16(28, 0, true);
      chunks.push(lh, nameBytes, data);

      const ch = new Uint8Array(46);
      const cdv = new DataView(ch.buffer);
      cdv.setUint32(0, 0x02014b50, true);
      cdv.setUint16(4, 20, true);
      cdv.setUint16(6, 20, true);
      cdv.setUint16(8, 0x0800, true);
      cdv.setUint16(10, 0, true);
      cdv.setUint16(12, dosTime, true);
      cdv.setUint16(14, dosDate, true);
      cdv.setUint32(16, crc, true);
      cdv.setUint32(20, data.length, true);
      cdv.setUint32(24, data.length, true);
      cdv.setUint16(28, nameBytes.length, true);
      cdv.setUint32(42, offset, true);
      centrals.push(ch, nameBytes);
      offset += 30 + nameBytes.length + data.length;
    }
    let cSize = 0;
    for (const c of centrals) cSize += c.length;
    const eo = new Uint8Array(22);
    const edv = new DataView(eo.buffer);
    edv.setUint32(0, 0x06054b50, true);
    edv.setUint16(8, files.length, true);
    edv.setUint16(10, files.length, true);
    edv.setUint32(12, cSize, true);
    edv.setUint32(16, offset, true);
    const all = chunks.concat(centrals, [eo]);
    let total = 0;
    for (const a of all) total += a.length;
    const out = new Uint8Array(total);
    let p = 0;
    for (const a of all) { out.set(a, p); p += a.length; }
    return out;
  }

  const API = {
    NAT_PC, MAJ_SEMI, LETTER_NAMES, keyFromName, keyFromFifths, diatonicAlter, doMidiOf,
    pitchToSpec, specLabel, durationParams, durSuffix, specToMidi, specToLetter,
    transposePitch, transposeSpecInKey, parseJianpuText, retargetTextVm, parseMusicXML,
    retargetXmlVm, listParts, serializeText, checkBeats, uniq, estMeasureWidth,
    readScoreTextFromBytes, listZipEntries, parseMusicXmlString, createZipStore, splitBeatsStandard, isStandardSingle, ulvFromType,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.JianpuCore = API;
})(typeof window !== 'undefined' ? window : globalThis);
