'use strict';
(function () {
  const Core = window.JianpuCore;
  const Render = window.JianpuRender;

  const KEY_OPTIONS = [
    ['C', 'C'], ['Db', 'Db（降D）'], ['D', 'D'], ['Eb', 'Eb（降E）'], ['E', 'E'], ['F', 'F'],
    ['F#', 'F#（升F）'], ['G', 'G'], ['Ab', 'Ab（降A）'], ['A', 'A'], ['Bb', 'Bb（降B）'], ['B', 'B'],
  ];

  const SAMPLE_TEXT = [
    '1=C',
    '5 3 2 1 | 5--- | 0 b7_ 1\'_ 5 3 |',
    '5 3 2 5 ~ | 5--- |',
    '2/4 ( 1\'_. 2\'__ ) 5_ 1\'_ | 3/4 2\' 2\' 2\' |',
    'r4 |',
    '4/4 6:2\'_ 5:1\'_ 6:2\'_ 5:1\'_ ; 2\'_ 1\'_ 6\'_ 5_ |',
  ].join('\n');

  const SAMPLE_XML = (function () {
    function n(s, o, d, t, alter, extra, dots) {
      const a = alter ? '<alter>' + alter + '</alter>' : '';
      const dt = dots ? '<dot/>' : '';
      return '<note><pitch><step>' + s + '</step>' + a + '<octave>' + o + '</octave></pitch><duration>' + d + '</duration><type>' + t + '</type>' + dt + (extra || '') + '</note>';
    }
    const m1 = n('D', 5, 8, 'half') + n('G', 4, 8, 'half');
    const m2 = '<note><pitch><step>G</step><octave>4</octave></pitch><duration>16</duration><type>whole</type>' +
      '<tie type="start"/><notations><tied type="start"/></notations></note>' +
      '<note><chord/><pitch><step>B</step><octave>4</octave></pitch><duration>16</duration><type>whole</type></note>';
    const m3 = n('D', 5, 3, 'eighth', null, '<beam number="1">begin</beam>', 1) + n('C', 5, 1, '16th', null, '<beam number="1">end</beam>') +
      '<note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>eighth</type><beam number="1">begin</beam></note>' +
      '<note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>eighth</type><beam number="1">end</beam></note>' +
      n('G', 4, 4, 'quarter') + n('A', 4, 4, 'quarter');
    const m4 = n('B', 4, 4, 'quarter', null, '<notations><articulations><accent/></articulations></notations>') +
      n('B', 4, 4, 'quarter', -1) + n('B', 4, 4, 'quarter');
    const m5 = '<note><grace/><pitch><step>G</step><octave>4</octave></pitch><type>eighth</type></note>' +
      n('A', 4, 4, 'quarter') + n('E', 5, 4, 'quarter');
    return '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">' +
      '<work><work-title>内置示例（D大调片段）</work-title></work>' +
      '<part-list><score-part id="P1"><part-name>梆笛</part-name></score-part></part-list><part id="P1">' +
      '<measure number="1"><attributes><divisions>4</divisions><key><fifths>2</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time></attributes>' +
      '<direction><direction-type><dynamics><p/></dynamics></direction-type></direction>' + m1 + '</measure>' +
      '<measure number="2">' + m2 + '</measure>' +
      '<measure number="3">' + m3 + '</measure>' +
      '<measure number="4"><attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>' +
      '<direction><direction-type><dynamics><f/></dynamics></direction-type></direction>' + m4 + '</measure>' +
      '<measure number="5"><attributes><time><beats>2</beats><beat-type>4</beat-type></time></attributes>' + m5 + '</measure>' +
      '</part></score-partwise>';
  })();

  const $ = id => document.getElementById(id);

  function fillKeySelect(sel, current) {
    sel.innerHTML = '';
    for (const [val, label] of KEY_OPTIONS) {
      const o = document.createElement('option');
      o.value = val;
      o.textContent = '1=' + label;
      sel.appendChild(o);
    }
    sel.value = current;
  }

  const LS_KEYS = { text: 'jianpuConv.text', src: 'jianpuConv.srcKey', dst: 'jianpuConv.dstKey' };
  function lsGet(k) { try { return window.localStorage ? localStorage.getItem(k) : null; } catch (e) { return null; } }
  function lsSet(k, v) { try { if (window.localStorage) localStorage.setItem(k, v); } catch (e) { /* file:// 或隐私模式可能禁用 */ } }
  function hasKeyOption(sel, val) { return Array.from(sel.options).some(o => o.value === val); }

  fillKeySelect($('srcKeySel'), 'C');
  fillKeySelect($('dstKeySel'), 'C');
  const savedText = lsGet(LS_KEYS.text), savedSrc = lsGet(LS_KEYS.src), savedDst = lsGet(LS_KEYS.dst);
  $('textInput').value = savedText !== null ? savedText : SAMPLE_TEXT;
  if (savedSrc && hasKeyOption($('srcKeySel'), savedSrc)) $('srcKeySel').value = savedSrc;
  if (savedDst && hasKeyOption($('dstKeySel'), savedDst)) $('dstKeySel').value = savedDst;
  function savePrefs() {
    lsSet(LS_KEYS.text, $('textInput').value);
    lsSet(LS_KEYS.src, $('srcKeySel').value);
    lsSet(LS_KEYS.dst, $('dstKeySel').value);
  }

  const state = {
    mode: 'text',
    xmlDoc: null, xmlFileName: '', parts: [],
    vm: null, timer: null, dirty: false,
  };

  function setTab(mode) {
    state.mode = mode;
    $('tabText').classList.toggle('active', mode === 'text');
    $('tabXml').classList.toggle('active', mode === 'xml');
    $('panelText').style.display = mode === 'text' ? '' : 'none';
    $('panelXml').style.display = mode === 'xml' ? '' : 'none';
    $('srcKeyRow').style.display = mode === 'text' ? '' : 'none';
    runConvert();
  }

  function showError(msg) {
    const el = $('errBox');
    el.textContent = msg || '';
    el.style.display = msg ? 'block' : 'none';
  }

  function renderWarnings(warnings) {
    const box = $('warnBox');
    if (!warnings || !warnings.length) {
      box.className = 'note ok';
      box.textContent = '✓ 未发现问题：小节拍数与原谱结构核对通过。';
      return;
    }
    box.className = 'note warn';
    const head = '有 ' + warnings.length + ' 条提示（不影响出图，建议核对）：';
    const list = warnings.slice(0, 40).map(w => '• ' + w).join('\n');
    box.textContent = head + '\n' + list + (warnings.length > 40 ? '\n…其余省略' : '');
  }

  function runConvert() {
    clearTimeout(state.timer);
    try {
      let vm;
      const dstKey = Core.keyFromName($('dstKeySel').value);
      if (state.mode === 'text') {
        const srcKey = Core.keyFromName($('srcKeySel').value);
        vm = Core.parseJianpuText($('textInput').value, srcKey, dstKey);
      } else {
        if (!state.xmlDoc) {
          $('statusLine').textContent = '请先选择一个 MusicXML / MXL 文件，或点击「载入内置示例」。';
          return;
        }
        vm = Core.parseMusicXML(state.xmlDoc, {
          dstKey: dstKey.name,
          partId: $('partSel').value || undefined,
          staff: $('staffSel').value,
          octShift: $('octShiftSel').value,
          pitchMode: $('pitchModeSel') ? $('pitchModeSel').value : 'written',
        });
      }
      if (vm.sourceType === 'xml') {
        $('staffRow').style.display = vm.staves > 1 ? '' : 'none';
        if (vm.staves <= 1) $('staffSel').value = 'all';
      }
      if (!vm.systems.length || !vm.measureRange) {
        showError('没有解析到音符。请检查输入格式（简谱里每个音之间用空格分开）。');
        return;
      }
      showError('');
      state.vm = vm;
      const canvas = $('scoreCanvas');
      const info = Render.renderToCanvas(canvas, vm, { cssWidth: Math.min(canvas.style.width ? parseInt(canvas.style.width, 10) : 1350, 1400) });
      // 预览自适应容器宽度，导出仍是 2 倍高清像素
      canvas.style.width = '100%';
      canvas.style.height = 'auto';
      savePrefs();

      const range = vm.measureRange;
      $('statusLine').textContent =
        '已转换：共 ' + range[0] + '–' + range[1] + ' 小节（' + (range[1] - range[0] + 1) + ' 小节），' +
        vm.systems.length + ' 行；目标调 1=' + vm.dstKey.name + '。' +
        (vm.sourceType === 'xml' && vm.partName ? '声部：' + vm.partName + '。' : '') +
        (info ? '' : '');
      renderWarnings(vm.warnings);
      const txt = Core.serializeText(vm);
      $('outText').value = txt;
      $('imgDims').textContent = '图片尺寸：' + canvas.width + ' × ' + canvas.height + ' 像素' +
        (info && info.pixelRatio >= 1.99 ? '（PNG 高清，可直接保存打印）' : '（长谱已自动降低分辨率；高清打印请用「下载 A4 分页打印图」）');
    } catch (err) {
      showError('处理出错：' + (err && err.message ? err.message : String(err)));
    }
  }

  function scheduleConvert() {
    clearTimeout(state.timer);
    state.timer = setTimeout(runConvert, 250);
  }

  async function loadXmlFile(file) {
    showError('');
    try {
      const buf = new Uint8Array(await file.arrayBuffer());
      const text = await Core.readScoreTextFromBytes(buf);
      const doc = new DOMParser().parseFromString(text, 'application/xml');
      if (!doc.documentElement || (doc.documentElement.localName || doc.documentElement.nodeName) === 'parsererror') {
        throw new Error('XML 语法有误，无法用浏览器内置解析器读取');
      }
      const parts = Core.listParts(doc);
      if (!parts.length) throw new Error('文件里没有找到声部（score-part），请确认导出的是 MusicXML 乐谱');
      state.xmlDoc = doc;
      state.xmlFileName = file.name;
      state.parts = parts;

      const ps = $('partSel');
      ps.innerHTML = '';
      for (const p of parts) {
        const o = document.createElement('option');
        o.value = p.id;
        o.textContent = p.name + '（' + p.id + '）';
        ps.appendChild(o);
      }
      $('partRow').style.display = parts.length > 1 ? '' : 'none';
      $('fileNameText').textContent = '已载入：' + file.name + '（声部数 ' + parts.length + '）';

      const vmTmp = Core.parseMusicXML(doc, { dstKey: $('dstKeySel').value, partId: parts[0].id });
      const stRow = $('staffRow');
      if (vmTmp.staves > 1) {
        stRow.style.display = '';
      } else {
        stRow.style.display = 'none';
        $('staffSel').value = 'all';
      }
      const fr = vmTmp.srcKey ? vmTmp.srcKey.fifths : null;
      const sigDesc = fr === null || fr === undefined ? '原谱调号未知' : ('原谱调号升降号数 ' + fr + '（对应大调 1=' + vmTmp.srcKey.name + '，仅供参考）');
      $('srcKeyInfo').textContent = sigDesc + '。五线谱按谱面音高转成目标调简谱，不需要另选原调。';
      setTab('xml');
    } catch (err) {
      showError('文件读取失败：' + (err && err.message ? err.message : String(err)));
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
  }

  $('tabText').addEventListener('click', () => setTab('text'));
  $('tabXml').addEventListener('click', () => setTab('xml'));
  $('dstKeySel').addEventListener('change', runConvert);
  $('srcKeySel').addEventListener('change', runConvert);
  $('partSel').addEventListener('change', () => { $('staffSel').value = 'all'; runConvert(); });
  $('staffSel').addEventListener('change', runConvert);
  $('octShiftSel').addEventListener('change', runConvert);
  $('textInput').addEventListener('input', scheduleConvert);
  if ($('pitchModeSel')) $('pitchModeSel').addEventListener('change', runConvert);
  $('convertBtn').addEventListener('click', runConvert);

  $('fillSampleBtn').addEventListener('click', () => {
    $('textInput').value = SAMPLE_TEXT;
    lsSet(LS_KEYS.text, SAMPLE_TEXT);
    setTab('text');
  });

  $('loadBuiltinXmlBtn').addEventListener('click', () => {
    const doc = new DOMParser().parseFromString(SAMPLE_XML, 'application/xml');
    state.xmlDoc = doc;
    state.parts = Core.listParts(doc);
    $('partRow').style.display = 'none';
    $('staffRow').style.display = 'none';
    $('staffSel').value = 'all';
    $('fileNameText').textContent = '已载入内置示例（调号 2 个升号）';
    $('srcKeyInfo').textContent = '原谱调号 2 个升号（D 大调 / b 小调，仅供参考）。五线谱按谱面音高转成目标调简谱。';
    setTab('xml');
  });

  const fileInput = $('xmlFile');
  fileInput.addEventListener('change', () => {
    if (fileInput.files && fileInput.files[0]) loadXmlFile(fileInput.files[0]);
    fileInput.value = '';
  });
  const drop = $('dropZone');
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
  drop.addEventListener('drop', e => {
    e.preventDefault();
    drop.classList.remove('drag');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) loadXmlFile(e.dataTransfer.files[0]);
  });
  drop.addEventListener('click', () => fileInput.click());

  function ensureDstKeyOption(name) {
    const dstSel = $('dstKeySel');
    if (!hasKeyOption(dstSel, name)) {
      const o = document.createElement('option');
      o.value = name;
      o.textContent = '1=' + name;
      dstSel.appendChild(o);
    }
    dstSel.value = name;
  }

  if ($('applyDiziPresetBtn')) {
    $('applyDiziPresetBtn').addEventListener('click', () => {
      // G调笛筒音作5 -> 1=G：筒音音高 = 笛调下方纯五度（pc + 7）
      const DIZI_PC = { G: 7, C: 0, D: 2, E: 4, F: 5, A: 9, Bb: 10 };
      const MAJ = [0, 2, 4, 5, 7, 9, 11];
      const dk = $('diziKeySel').value;
      const tong = parseInt($('diziTongSel').value, 10);
      const pcTong = ((DIZI_PC[dk] + 7) % 12 + 12) % 12;
      const pcDo = ((pcTong - MAJ[tong - 1]) % 12 + 12) % 12;
      let name = null;
      for (const [val] of KEY_OPTIONS) {
        if (Core.keyFromName(val).tonicPc === pcDo) { name = val; break; }
      }
      if (!name) name = Core.keyFromFifths(0).name; // 理论不会到这，12 候选覆盖全部半音
      ensureDstKeyOption(name);
      runConvert();
      $('diziHint').textContent = '→ 目标调已设为 1=' + name + '（' + dk + ' 调笛筒音作 ' + tong + '）';
    });
  }

  if ($('downloadA4Btn')) {
    $('downloadA4Btn').addEventListener('click', async () => {
      if (!state.vm) return;
      const btn = $('downloadA4Btn');
      btn.disabled = true;
      const oldText = btn.textContent;
      btn.textContent = '正在生成 A4 分页…';
      try {
        await new Promise(r => setTimeout(r, 30));
        const res = await Render.renderA4Pages(state.vm);
        const mime = res.mode === 'zip' ? 'application/zip' : 'image/png';
        downloadBlob(new Blob([res.data], { type: mime }), res.filename);
        btn.textContent = '已导出 ' + res.pages + ' 页 ✓';
        setTimeout(() => { btn.textContent = oldText; btn.disabled = false; }, 1800);
      } catch (err) {
        btn.textContent = oldText;
        btn.disabled = false;
        showError('A4 分页导出失败：' + (err && err.message ? err.message : String(err)));
      }
    });
  }

  $('downloadPngBtn').addEventListener('click', () => {
    const canvas = $('scoreCanvas');
    canvas.toBlob(blob => {
      if (!blob) { showError('导出图片失败，请重试'); return; }
      const name = '简谱_1=' + $('dstKeySel').value + '.png';
      downloadBlob(blob, name);
    }, 'image/png');
  });

  $('downloadTxtBtn').addEventListener('click', () => {
    const blob = new Blob([$('outText').value], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, '简谱_1=' + $('dstKeySel').value + '.txt');
  });

  $('copyTextBtn').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('outText').value);
      $('copyTextBtn').textContent = '已复制 ✓';
      setTimeout(() => { $('copyTextBtn').textContent = '复制文本简谱'; }, 1500);
    } catch (e) {
      $('outText').select();
      document.execCommand('copy');
    }
  });

  // 供自动化测试调用的接口
  window.__converter = {
    SAMPLE_TEXT, SAMPLE_XML,
    getVm() { return state.vm; },
    loadXmlString(str, name) {
      const doc = new DOMParser().parseFromString(str, 'application/xml');
      state.xmlDoc = doc;
      state.parts = Core.listParts(doc);
      const ps = $('partSel');
      ps.innerHTML = '';
      for (const p of state.parts) {
        const o = document.createElement('option');
        o.value = p.id; o.textContent = p.name;
        ps.appendChild(o);
      }
      $('partRow').style.display = state.parts.length > 1 ? '' : 'none';
      $('fileNameText').textContent = '已载入：' + (name || 'memory');
      setTab('xml');
      return state.vm;
    },
    runConvert,
  };

  // 初次打开默认展示简谱文本示例，立即可见效果
  runConvert();
})();
