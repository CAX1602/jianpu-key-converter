'use strict';
(function (root) {
  const FONT_SANS = '"Microsoft YaHei","PingFang SC","HarmonyOS Sans","Noto Sans CJK SC",sans-serif';
  const FONT_IT = '"Times New Roman","Microsoft YaHei",serif';

  const C = {
    DH: 58, GN: 24, GG: 30, GB: 28, X0: 120, RIGHT: 60,
    PITCH: 370, OY0: 205, WMIN: 2700, LEFT_LABEL: 66,
  };

  function makeFonts() {
    return {
      note: '58px ' + FONT_SANS,
      grace: '34px ' + FONT_SANS,
      head: '32px ' + FONT_SANS,
      title: '36px ' + FONT_SANS,
      meter: '34px ' + FONT_SANS,
      acc: '30px ' + FONT_SANS,
      mr: '44px ' + FONT_SANS,
      dyn: 'italic 34px ' + FONT_IT,
    };
  }

  function rows(oy, v) {
    const hi = oy + 10, lo = oy + 115, mid = oy + 50;
    return {
      hi, lo, mid, s: mid,
      ul_hi: hi + C.DH + 10, ul_lo: lo + C.DH + 14, ul_s: mid + C.DH + 10,
    };
  }

  function line(ctx, x1, y1, x2, y2, w) {
    ctx.strokeStyle = 'black';
    ctx.lineWidth = w || 4;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  function arcBox(ctx, x0, y0, x1, y1, start, end, w) {
    const rx = Math.abs(x1 - x0) / 2, ry = Math.abs(y1 - y0) / 2;
    if (rx < 1 || ry < 1) return;
    ctx.strokeStyle = 'black';
    ctx.lineWidth = w || 3;
    ctx.beginPath();
    ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, rx, ry, 0, start, end);
    ctx.stroke();
  }

  function drawDigit(ctx, fnt, d, n, x, y, o, small) {
    ctx.font = fnt.grace && small ? fnt.grace : fnt.note;
    ctx.fillStyle = 'black';
    ctx.textBaseline = 'top';
    const str = String(n);
    const w = ctx.measureText(str).width;
    ctx.fillText(str, x, y);
    const cx = x + w / 2;
    const dots = Math.abs(o || 0);
    for (let k = 0; k < dots; k++) {
      let cy;
      if (o > 0) cy = small ? y - 5 - 10 * k : y - 5 - 10 * k;
      else cy = small ? y + 44 + 10 * k : y + 56 + 10 * k;
      ctx.beginPath();
      const r = small ? 3 : 4;
      ctx.ellipse(cx, cy, r, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return w;
  }

  function drawAcc(ctx, fnt, a, x, y, small) {
    if (!a) return 0;
    ctx.font = fnt.grace;
    ctx.fillStyle = 'black';
    ctx.textBaseline = 'top';
    const ch = a > 0 ? '#' : 'b';
    const n = Math.min(Math.abs(a), 3);
    let cx = x;
    for (let i = 0; i < n; i++) {
      ctx.fillText(ch, cx, y + (small ? 4 : 10));
      cx += small ? 16 : 20;
    }
    return n * (small ? 16 : 20);
  }

  function dashes(ctx, cx, y, n) {
    for (let i = 0; i < n; i++) {
      line(ctx, cx, y, cx + 30, y, 5);
      cx += 44;
    }
    return cx;
  }

  function drawEvent(ctx, fnt, ev, x, R, v) {
    const k = ev.k;
    if (k === 'mr') {
      const c = ev.count;
      const half = 40 + 14 * c;
      const width = 2 * half + 40;
      ctx.font = fnt.mr;
      ctx.fillStyle = 'black';
      ctx.textBaseline = 'top';
      const tw = ctx.measureText(String(c)).width;
      const cx = x + width / 2;
      ctx.fillText(String(c), cx - tw / 2, R.mid - 20);
      line(ctx, cx - half, R.mid + 50, cx + half, R.mid + 50, 8);
      line(ctx, cx - half, R.mid + 42, cx - half, R.mid + 58, 3);
      line(ctx, cx + half, R.mid + 42, cx + half, R.mid + 58, 3);
      return width;
    }
    if (k === 'r') {
      const row = v === 'd' ? R.mid : R.s;
      const w = drawDigit(ctx, fnt, null, 0, x, row, 0, false);
      const uly = row + C.DH + 10;
      for (let l = 0; l < (ev.ulv || 0); l++) line(ctx, x - 2, uly + 10 * l, x + w + 2, uly + 10 * l, 4);
      let rx = x + w;
      if (ev.dot) {
        ctx.beginPath();
        ctx.ellipse(rx + 11, row + C.DH / 2, 4, 4, 0, 0, Math.PI * 2);
        ctx.fill();
        rx += 15;
      }
      if (ev.dash) {
        dashes(ctx, rx + 12, row + C.DH / 2, ev.dash);
        rx += 12 + 44 * ev.dash;
      }
      return rx - x;
    }

    // 音符
    let gx = x;
    const graceList = ev.grace || [];
    if (graceList.length) {
      for (const grp of graceList) {
        if (!grp || !grp.length) continue;
        const startX = gx;
        let maxW = 0;
        const ulRows = [];
        const sorted = grp.slice().sort((a, b) => (a.o - b.o) || (a.d - b.d));
        const items = [];
        if (v === 'd' && sorted.length >= 2) {
          items.push({ spec: sorted[0], key: 'lo' }, { spec: sorted[sorted.length - 1], key: 'hi' });
        } else {
          items.push({ spec: sorted[0], key: 'hi' });
        }
        for (const it of items) {
          const row = v === 'd' ? (it.key === 'lo' ? R.lo : R.hi) : R.s;
          const fw = drawAcc(ctx, fnt, it.spec.a, gx, row + 12, true);
          const w = drawDigit(ctx, fnt, null, it.spec.d, gx + fw, row + 12, it.spec.o, true);
          maxW = Math.max(maxW, fw + w);
          if (ulRows.indexOf(row) < 0) ulRows.push(row);
        }
        for (const rr of ulRows) {
          line(ctx, startX - 2, rr + 52, startX + maxW + 2, rr + 52, 3);
          line(ctx, startX - 2, rr + 62, startX + maxW + 2, rr + 62, 3);
        }
        gx += maxW + 10;
      }
    }
    const graceEndX = gx;

    gx += graceList.length ? 10 : 0;
    const rowSpecs = [];
    if (v === 'd') {
      if (ev.lo) rowSpecs.push({ row: R.lo, ul: R.ul_lo, spec: ev.lo, key: 'lo' });
      if (ev.hi) rowSpecs.push({ row: R.hi, ul: R.ul_hi, spec: ev.hi, key: 'hi' });
      if (!rowSpecs.length) rowSpecs.push({ row: R.mid, ul: R.mid + C.DH + 10, spec: { d: 0, a: 0, o: 0 }, key: 'mid' });
    } else {
      const sp = ev.hi || ev.lo || { d: 0, a: 0, o: 0 };
      rowSpecs.push({ row: R.s, ul: R.ul_s, spec: sp, key: 's' });
    }

    const widths = [];
    for (const rs of rowSpecs) {
      const nx = gx;
      const fw = drawAcc(ctx, fnt, rs.spec.a, nx, rs.row, false);
      const w = drawDigit(ctx, fnt, null, rs.spec.d, nx + fw, rs.row, rs.spec.o, false);
      let endW = fw + w;
      if (ev.dot) {
        ctx.beginPath();
        ctx.ellipse(nx + endW + 11, rs.row + C.DH / 2, 4, 4, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'black';
        ctx.fill();
        endW += 15;
      }
      if (ev.accent && (v !== 'd' || rs.key === 'hi')) {
        ctx.font = fnt.acc;
        ctx.fillStyle = 'black';
        ctx.textBaseline = 'top';
        ctx.fillText('>', nx + w / 2 - 9, rs.row - 34);
      }
      widths.push(endW);
      if (ev.ulv) {
        for (let l = 0; l < ev.ulv; l++) line(ctx, gx - 2, rs.ul + 10 * l, gx + endW + 2, rs.ul + 10 * l, 4);
      }
    }
    const w = Math.max.apply(null, widths);
    let cx = gx + w + 12;
    if (ev.dash) {
      for (const rs of rowSpecs) dashes(ctx, cx, rs.row + C.DH / 2, ev.dash);
      cx += 44 * ev.dash;
    }
    if (graceList.length) {
      const top = v === 'd' ? R.hi : R.s;
      arcBox(ctx, x, top - 30, graceEndX + w - 8, top - 2, Math.PI, Math.PI * 2, 2);
    }
    return cx - x;
  }

  function beam(ctx, ws, run, evs, R, v) {
    const x1 = ws[run[0]][0] - 2;
    const x2 = ws[run[run.length - 1]][0] + ws[run[run.length - 1]][1] + 2;
    const ys = [];
    for (const i of run) {
      if (v === 'd') {
        if (evs[i].hi && ys.indexOf(R.ul_hi) < 0) ys.push(R.ul_hi);
        if (evs[i].lo && ys.indexOf(R.ul_lo) < 0) ys.push(R.ul_lo);
      } else if (ys.indexOf(R.ul_s) < 0) ys.push(R.ul_s);
    }
    for (const y of ys) line(ctx, x1, y, x2, y, 4);
    let maxLv = 1;
    for (const i of run) maxLv = Math.max(maxLv, evs[i].ulv || 1);
    for (let lv = 2; lv <= maxLv; lv++) {
      let sub = [];
      for (const i of run) {
        if ((evs[i].ulv || 0) >= lv) sub.push(i);
        else {
          if (sub.length) { for (const y of ys) line(ctx, ws[sub[0]][0] - 2, y + 10 * (lv - 1), ws[sub[sub.length - 1]][0] + ws[sub[sub.length - 1]][1] + 2, y + 10 * (lv - 1), 4); sub = []; }
        }
      }
      if (sub.length) for (const y of ys) line(ctx, ws[sub[0]][0] - 2, y + 10 * (lv - 1), ws[sub[sub.length - 1]][0] + ws[sub[sub.length - 1]][1] + 2, y + 10 * (lv - 1), 4);
    }
  }

  function drawSystem(ctx, fnt, vm, si, oy, gn, gg, gb, posMap, mstartList) {
    const S = vm.systems[si];
    let x = C.X0;
    ctx.font = fnt.head;
    ctx.fillStyle = 'black';
    ctx.textBaseline = 'top';
    ctx.fillText(String(S.label), C.LEFT_LABEL, oy - 6);
    const pos = [];
    const mstarts = [];
    for (let mi = 0; mi < S.measures.length; mi++) {
      const M = S.measures[mi];
      const v = M.ev.some(e => e.k === 'n' && e.lo) ? 'd' : 's';
      const R = rows(oy, v);
      let gx = x;
      mstarts.push(x);
      const mStartX = x;
      if (M.m) {
        ctx.font = fnt.meter;
        ctx.fillStyle = 'black';
        ctx.textBaseline = 'top';
        ctx.fillText(String(M.m[0]), gx, oy + 30);
        ctx.fillText(String(M.m[1]), gx, oy + 62);
        gx += (M.ev[0] && M.ev[0].grace && M.ev[0].grace.length) ? 78 : 56;
      }
      const ws = [];
      for (const ev of M.ev) {
        const w = drawEvent(ctx, fnt, ev, gx, R, v);
        ws.push([gx, w]);
        if (posMap) posMap.set(ev, { x: gx, w, R, v, oy });
        gx += w + gn;
      }
      gx = gx - gn + gg;
      const run = [];
      let runGid = null;
      const flushRun = () => { if (run.length) { beam(ctx, ws, run, M.ev, R, v); run.length = 0; } runGid = null; };
      for (let i = 0; i < M.ev.length; i++) {
        const ev = M.ev[i];
        if (ev.k === 'n' && ev.ulv) {
          const gid = ev.tupletGroupId || null;
          if (run.length && (ev.nb || gid !== runGid)) flushRun();
          run.push(i);
          runGid = gid;
          if (ev._endBeam) flushRun();
        } else if (run.length) flushRun();
      }
      if (run.length) beam(ctx, ws, run, M.ev, R, v);

      // 连音括线（三连音等）：连续同 tupletGroupId 的段落上方画「── 3 ──」
      let ti = 0;
      while (ti < M.ev.length) {
        const gid = M.ev[ti].tupletGroupId;
        if (!gid) { ti++; continue; }
        let tj = ti;
        while (tj + 1 < M.ev.length && M.ev[tj + 1].tupletGroupId === gid) tj++;
        const x1 = ws[ti][0] - 2, x2 = ws[tj][0] + ws[tj][1] + 2;
        const mid = (x1 + x2) / 2;
        const label = M.ev[ti].tupletLabel || '3';
        const yLine = (v === 'd' ? R.hi : R.s) - 44;
        ctx.font = '28px ' + FONT_SANS;
        const lw = ctx.measureText(label).width;
        const gap = Math.max(16, lw / 2 + 10);
        line(ctx, x1, yLine, mid - gap, yLine, 3);
        if (x2 - x1 > 2 * gap + 6) line(ctx, mid + gap, yLine, x2, yLine, 3);
        line(ctx, x1, yLine, x1, yLine + 8, 2);
        line(ctx, x2, yLine, x2, yLine + 8, 2);
        ctx.fillStyle = 'black';
        ctx.textBaseline = 'top';
        ctx.fillText(label, mid - lw / 2, yLine - 28);
        ti = tj + 1;
      }

      const dynRow = oy + 210;
      if (M.dyn && M.dyn.length) {
        ctx.font = fnt.dyn;
        ctx.fillStyle = 'black';
        ctx.textBaseline = 'top';
        ctx.fillText(M.dyn.join(''), mStartX + 4, dynRow);
      }
      if (M.hairpin) {
        const hx1 = mStartX + 50, hx2 = gx - 8;
        if (M.hairpin === 'cresc') {
          line(ctx, hx1, oy + 222, hx2, oy + 212, 2);
          line(ctx, hx1, oy + 222, hx2, oy + 232, 2);
        } else {
          line(ctx, hx1, oy + 212, hx2, oy + 222, 2);
          line(ctx, hx1, oy + 232, hx2, oy + 222, 2);
        }
      }
      pos.push(ws);
      x = gx + gb;
      line(ctx, x, oy - 34, x, oy + 205, 3);
      x += gb;
    }
    if (mstartList) mstartList.push(mstarts);
    return { endX: x, mstarts, pos };
  }

  function rowTopOf(R, v, key) {
    if (key === 'lo') return v === 'd' ? R.lo : R.s;
    if (key === 'hi') return v === 'd' ? R.hi : R.s;
    return R.s;
  }

  function specToMidiIn(sp, key) {
    const MAJ = [0, 2, 4, 5, 7, 9, 11];
    return 60 + key.tonicPc + 12 * sp.o + MAJ[sp.d - 1] + sp.a;
  }

  function keyForMidi(ev, midi, v, dstKey) {
    if (midi !== null && midi !== undefined && dstKey) {
      if (v === 'd' && ev.lo && specToMidiIn(ev.lo, dstKey) === midi) return 'lo';
      if (ev.hi && specToMidiIn(ev.hi, dstKey) === midi) return v === 'd' ? 'hi' : 's';
      if (v === 'd' && ev.lo && specToMidiIn(ev.lo, dstKey) === midi) return 'lo';
    }
    return v === 'd' ? (ev.hi ? 'hi' : (ev.lo ? 'lo' : 's')) : 's';
  }

  function drawArcY(ctx, a, b, yA, yB, side, W, isCrossSystem) {
    const bottom = side === 'b';
    const s = bottom ? 0 : Math.PI, e = bottom ? Math.PI : Math.PI * 2;
    if (!isCrossSystem && b.x + 4 >= a.x + a.w - 4) {
      arcBox(ctx, a.x + a.w - 4, yA - 26, b.x + 4, yB + 6, s, e, 3);
    } else {
      const w = W || C.WMIN;
      arcBox(ctx, a.x + a.w - 4, yA - 26, w - C.RIGHT, yA + 6, s, e, 3);
      arcBox(ctx, 92, yB - 26, b.x + 4, yB + 6, s, e, 3);
    }
  }

  function drawTieArc(ctx, A, B, yA, yB, bottom, W, crossSys) {
    if (bottom) {
      if (!crossSys && B.x + 4 >= A.x + A.w - 4) {
        arcBox(ctx, A.x + A.w - 4, yA + C.DH - 6, B.x + 4, yB + C.DH + 26, 0, Math.PI, 3);
      } else {
        const w = W || C.WMIN;
        arcBox(ctx, A.x + A.w - 4, yA + C.DH - 6, w - C.RIGHT, yA + C.DH + 26, 0, Math.PI, 3);
        arcBox(ctx, 92, yB + C.DH - 6, B.x + 4, yB + C.DH + 26, 0, Math.PI, 3);
      }
    } else {
      drawArcY(ctx, A, B, yA, yB, 't', W, crossSys);
    }
  }

  function isDoubleMeasure(M) {
    return M.ev.some(e => e.k === 'n' && e.lo && e.hi);
  }

  // 干跑测量上下文：拦截所有绘制调用，只保留 measureText，避免分配超大临时位图
  function makeDryCtx(baseCtx) {
    return {
      font: '', fillStyle: '', strokeStyle: '', lineWidth: 1, textBaseline: 'top',
      measureText(t) { return baseCtx.measureText(t); },
      setTransform() {}, fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {},
      stroke() {}, fill() {}, ellipse() {}, fillText() {},
    };
  }

  function sysHeightsOf(vm) {
    return vm.systems.map(S => {
      let h = 0;
      for (const M of S.measures) {
        const dbl = M.ev.some(e => e.k === 'n' && e.lo);
        h = Math.max(h, dbl ? 245 : 235);
      }
      return Math.max(330, h + 110);
    });
  }

  function drawHeaderBlock(ctx, fnt, vm, full) {
    ctx.fillStyle = 'black';
    ctx.textBaseline = 'top';
    ctx.font = fnt.title;
    const titleText = vm.title
      ? (vm.title + '  小节 ' + (vm.measureRange ? vm.measureRange[0] + '-' + vm.measureRange[1] : ''))
      : ('调号转换结果' + (vm.measureRange ? '  小节 ' + vm.measureRange[0] + '-' + vm.measureRange[1] : ''));
    ctx.fillText(full ? titleText : ('1=' + vm.dstKey.name + (vm.title ? '  ' + vm.title.split('\n')[0] : '')), 70, full ? 42 : 48);
    if (full) {
      ctx.font = fnt.head;
      ctx.fillText('1=' + vm.dstKey.name, 70, 100);
      if (vm.tempo) {
        const tx = 70 + 130;
        ctx.beginPath();
        ctx.ellipse(tx + 8, 122, 8, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        line(ctx, tx + 15, 118, tx + 15, 94, 3);
        ctx.fillText('=' + vm.tempo, tx + 24, 100);
      }
    }
  }

  function drawTiesAndSlurs(ctx, vm, posMap, measureOf, W) {
    for (const t of (vm.ties || [])) {
      const A = posMap.get(t.from), B = posMap.get(t.to);
      if (!A || !B || A === B) continue;
      const midis = t.midis && t.midis.length ? t.midis : [null];
      const mA = measureOf.get(t.from), mB = measureOf.get(t.to);
      const crossSys = !!(mA && mB && mA.si !== mB.si);
      const drawn = new Set();
      for (const m of midis) {
        const kA = keyForMidi(t.from, m, A.v, vm.dstKey);
        const kB = keyForMidi(t.to, m, B.v, vm.dstKey);
        const isLoA = kA === 'lo' && A.v === 'd';
        const isLoB = kB === 'lo' && B.v === 'd';
        if (isLoA || isLoB) {
          if (drawn.has('b')) continue;
          drawn.add('b');
          drawTieArc(ctx, A, B, rowTopOf(A.R, A.v, 'lo'), rowTopOf(B.R, B.v, 'lo'), true, W, crossSys);
        } else {
          const dk = A.v === 'd' ? kA : 's';
          if (drawn.has('t:' + dk)) continue;
          drawn.add('t:' + dk);
          drawTieArc(ctx, A, B, rowTopOf(A.R, A.v, kA), rowTopOf(B.R, B.v, kB), false, W, crossSys);
        }
      }
    }
    for (const sl of (vm.slurs || [])) {
      const A = posMap.get(sl.from), B = posMap.get(sl.to);
      if (!A || !B || A === B) continue;
      const mA = measureOf.get(sl.from), mB = measureOf.get(sl.to);
      if (mA && mB && mA.si === mB.si && mA.M === mB.M) {
        const top = A.v === 'd' && !sl.from.hi ? A.R.lo : (A.v === 'd' ? A.R.hi : A.R.s);
        arcBox(ctx, A.x, top - 40, B.x + B.w, top - 4, Math.PI, Math.PI * 2, 3);
      } else {
        const yA = A.v === 'd' ? (sl.from.hi ? A.R.hi : A.R.lo) : A.R.s;
        const yB = B.v === 'd' ? (sl.to.hi ? B.R.hi : B.R.lo) : B.R.s;
        drawArcY(ctx, A, B, yA, yB, 't', W, !!(mA && mB && mA.si !== mB.si));
      }
    }
  }

  function makeMeasureOf(vm) {
    const m = new Map();
    vm.systems.forEach((S, si) => S.measures.forEach(M => M.ev.forEach(e => m.set(e, { si, M }))));
    return m;
  }

  // Safari 等浏览器画布超限时不报错而是画空白：用探针画 1x1 像素并读回 alpha 实测（结果按尺寸缓存）
  const fitCache = new Map();
  function canvasFits(canvas, w, h) {
    if (w * h <= 4096 * 2048) return true;
    if (!canvas.ownerDocument) return true; // Node stub 测试环境无 DOM
    const key = w + 'x' + h;
    if (!fitCache.has(key)) {
      let ok = false;
      const probe = canvas.ownerDocument.createElement('canvas');
      try {
        probe.width = w;
        probe.height = h;
        const pctx = probe.getContext('2d');
        pctx.fillRect(0, 0, 1, 1);
        ok = pctx.getImageData(0, 0, 1, 1).data[3] === 255;
      } catch (e) { ok = false; }
      probe.width = probe.height = 0;
      fitCache.set(key, ok);
    }
    return fitCache.get(key);
  }

  // 自适应高度的单张长图：先按像素预算定上限，再用探针逐级实测可用像素比，双保险
  function renderToCanvas(canvas, vm, opts) {
    opts = opts || {};
    const fnt = makeFonts();
    const scratchCanvas = opts.scratchCanvas || (canvas.ownerDocument ? canvas.ownerDocument.createElement('canvas') : canvas);
    const sctx = makeDryCtx(scratchCanvas.getContext('2d'));

    const sysH = sysHeightsOf(vm);
    const ys = [];
    let acc = C.OY0;
    for (let i = 0; i < sysH.length; i++) { ys.push(acc); acc += sysH[i]; }
    const logicalH = Math.ceil(acc + 60);

    const natEnd = [];
    for (let si = 0; si < vm.systems.length; si++) {
      natEnd.push(drawSystem(sctx, fnt, vm, si, ys[si], C.GN, C.GG, C.GB, null, null).endX);
    }
    const contentRight = C.WMIN - C.RIGHT;
    const scales = [];
    for (let si = 0; si < vm.systems.length; si++) {
      const S = vm.systems[si];
      let fl = 0;
      for (const M of S.measures) fl += (M.ev.length ? (M.ev.length - 1) * C.GN : 0) + C.GG + 2 * C.GB;
      const fx = natEnd[si] - C.X0 - fl;
      scales.push(Math.min(1.6, Math.max(0.85, (contentRight - C.X0 - fx) / fl)));
    }
    let maxEnd = 0;
    for (let si = 0; si < vm.systems.length; si++) {
      const s = scales[si];
      const r = drawSystem(sctx, fnt, vm, si, ys[si], C.GN * s, C.GG * s, C.GB * s, null, null);
      maxEnd = Math.max(maxEnd, r.endX - C.GB * s);
    }
    const W = Math.max(C.WMIN, Math.ceil(maxEnd + C.RIGHT));

    const maxPx = opts.maxPixels || 14000000;
    const maxSide = 8192;
    let prCap = Math.min(2, maxSide / W, maxSide / logicalH, Math.sqrt(maxPx / (W * logicalH)));
    const rawCand = [prCap, 2, 1.5, 1, 0.75, 0.5, 0.35, 0.25, 0.18, 0.12, 0.08];
    const cand = rawCand.filter((v, i) => v <= prCap + 1e-6 && rawCand.indexOf(v) === i).sort((a, b) => b - a);
    let pixelRatio = cand.find(x => canvasFits(canvas, Math.max(1, Math.floor(W * x)), Math.max(1, Math.floor(logicalH * x))));
    if (!pixelRatio) throw new Error('乐谱太长，超过当前浏览器画布上限，请分段转换或使用 A4 分页导出');
    const PR = pixelRatio;
    canvas.width = Math.max(1, Math.floor(W * PR));
    canvas.height = Math.max(1, Math.floor(logicalH * PR));
    if (canvas.style) {
      canvas.style.width = '100%';
      canvas.style.height = 'auto';
    }

    const ctx = canvas.getContext('2d');
    ctx.setTransform(PR, 0, 0, PR, 0, 0);
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, W, logicalH);
    drawHeaderBlock(ctx, fnt, vm, true);

    const posMap = new Map();
    for (let si = 0; si < vm.systems.length; si++) {
      const s = scales[si];
      drawSystem(ctx, fnt, vm, si, ys[si], C.GN * s, C.GG * s, C.GB * s, posMap, null);
    }
    drawTiesAndSlurs(ctx, vm, posMap, makeMeasureOf(vm), W);
    return { W, H: logicalH, PR, pixelRatio: PR, scales };
  }

  function canvasToPngBytes(cv) {
    return new Promise((resolve, reject) => {
      cv.toBlob(b => {
        if (!b) { reject(new Error('页面转 PNG 失败')); return; }
        b.arrayBuffer().then(ab => resolve(new Uint8Array(ab)), reject);
      }, 'image/png');
    });
  }

  // A4 300dpi 分页导出（2480×3508/页），单页直接返回 PNG，多页打包为无压缩 ZIP 节省内存与时间
  async function renderA4Pages(vm, opts) {
    opts = opts || {};
    const fnt = makeFonts();
    const doc = opts.document || (typeof document !== 'undefined' ? document : null);
    const pageCanvas = opts.canvas || doc.createElement('canvas');
    const W_A4 = 2480, H_A4 = 3508, OY_A4 = 210;
    pageCanvas.width = W_A4;
    pageCanvas.height = H_A4;
    const scratchCanvas = opts.scratchCanvas || pageCanvas;
    const sctx = makeDryCtx(scratchCanvas.getContext('2d'));

    // 按页高度贪心分组
    const S = vm.systems;
    const sH = sysHeightsOf(vm);
    const availH = H_A4 - OY_A4 - 130;
    const groups = [];
    let cur = [], hAcc = 0;
    for (let i = 0; i < S.length; i++) {
      if (cur.length && hAcc + sH[i] > availH) { groups.push(cur); cur = []; hAcc = 0; }
      cur.push(i);
      hAcc += sH[i];
    }
    if (cur.length) groups.push(cur);

    const totalPages = groups.length;
    const outBytes = [];
    const contentRight = W_A4 - 80;
    const measureOf = makeMeasureOf(vm);

    for (let pi = 0; pi < totalPages; pi++) {
      const idxList = groups[pi];
      const ys = [];
      let acc = OY_A4;
      for (const i of idxList) { ys.push(acc); acc += sH[i]; }

      // 用临时视图子集索引绘制（drawSystem 接收 si 对应 vm.systems，因此临时包装 vm）
      const subVm = Object.assign({}, vm, { systems: idxList.map(i => S[i]) });
      const natEnd = [];
      for (let k = 0; k < subVm.systems.length; k++) {
        natEnd.push(drawSystem(sctx, fnt, subVm, k, ys[k], C.GN, C.GG, C.GB, null, null).endX);
      }
      const scales = [];
      for (let k = 0; k < subVm.systems.length; k++) {
        let fl = 0;
        for (const M of subVm.systems[k].measures) fl += (M.ev.length ? (M.ev.length - 1) * C.GN : 0) + C.GG + 2 * C.GB;
        const fx = natEnd[k] - C.X0 - fl;
        scales.push(Math.min(1.6, Math.max(0.62, (contentRight - C.X0 - fx) / fl)));
      }

      const ctx = pageCanvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, W_A4, H_A4);
      drawHeaderBlock(ctx, fnt, vm, pi === 0);

      const posMap = new Map();
      for (let k = 0; k < subVm.systems.length; k++) {
        const s = scales[k];
        drawSystem(ctx, fnt, subVm, k, ys[k], C.GN * s, C.GG * s, C.GB * s, posMap, null);
      }
      drawTiesAndSlurs(ctx, subVm, posMap, measureOf, W_A4);

      ctx.font = fnt.head;
      ctx.fillStyle = 'black';
      ctx.textBaseline = 'top';
      const pgText = '第 ' + (pi + 1) + ' / ' + totalPages + ' 页';
      const pw = ctx.measureText(pgText).width;
      ctx.fillText(pgText, (W_A4 - pw) / 2, H_A4 - 82);

      outBytes.push(await canvasToPngBytes(pageCanvas));
    }

    if (outBytes.length === 1) {
      return { mode: 'png', data: outBytes[0], filename: '简谱_1=' + vm.dstKey.name + '.png', pages: 1 };
    }
    const core = root.JianpuCore || (typeof require !== 'undefined' ? require('./core.js') : null);
    const entries = outBytes.map((data, i) => ({ name: '第' + (i + 1) + '页.png', data }));
    const zipData = core.createZipStore(entries);
    return { mode: 'zip', data: zipData, filename: '简谱_1=' + vm.dstKey.name + '_A4分页.zip', pages: outBytes.length };
  }

  const API = { renderToCanvas, makeFonts, renderA4Pages, createZipStore: null };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else root.JianpuRender = API;
})(typeof window !== 'undefined' ? window : globalThis);
