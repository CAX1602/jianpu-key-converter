'use strict';
// 测试用最小 XML DOM（实现 core.js 用到的 localName/childNodes/nodeType/getAttribute/textContent）
function decode(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, d) => String.fromCharCode(parseInt(d, 10)))
    .replace(/&amp;/g, '&');
}

function parseXml(str) {
  let s = str.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/<![^>]*>/g, '');
  const root = { nodeType: 1, nodeName: '#root', localName: '#root', childNodes: [], attributes: {}, _text: '', getAttribute(k) { return this.attributes[k] !== undefined ? this.attributes[k] : null; } };
  Object.defineProperty(root, 'textContent', { get() { return collect(this); } });
  const stack = [root];
  const tagRe = /<\/?[A-Za-z_:][^>]*>|[^<]+/g;
  let m;
  while ((m = tagRe.exec(s))) {
    const t = m[0];
    if (t[0] !== '<') {
      const tn = { nodeType: 3, _text: decode(t), childNodes: [] };
      stack[stack.length - 1].childNodes.push(tn);
      continue;
    }
    if (t.startsWith('</')) {
      stack.pop();
      continue;
    }
    const selfClose = t.endsWith('/>');
    const inner = t.slice(1, selfClose ? -2 : -1);
    const nm = inner.match(/^([^\s/]+)/)[1];
    const attrs = {};
    const are = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
    let am;
    while ((am = are.exec(inner))) attrs[am[1]] = decode(am[3] !== undefined ? am[3] : am[4]);
    const ln = nm.includes(':') ? nm.split(':').pop() : nm;
    const el = {
      nodeType: 1, nodeName: nm, localName: ln, childNodes: [], attributes: attrs,
      getAttribute(k) { return this.attributes[k] !== undefined ? this.attributes[k] : null; },
    };
    Object.defineProperty(el, 'textContent', { get() { return collect(this); } });
    stack[stack.length - 1].childNodes.push(el);
    if (!selfClose) stack.push(el);
  }
  const docEl = root.childNodes.find(c => c.nodeType === 1);
  return { documentElement: docEl, nodeType: 9, childNodes: root.childNodes };
}

function collect(n) {
  let out = '';
  for (const c of n.childNodes) {
    if (c.nodeType === 3) out += c._text;
    else out += collect(c);
  }
  return out;
}

module.exports = { parseXml };
