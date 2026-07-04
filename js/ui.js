// Tiny DOM helpers.
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const child of children.flat(Infinity)) {
    if (child == null || child === false) continue;
    el.append(child.nodeType ? child : document.createTextNode(child));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function sample(arr, n) {
  return shuffle(arr).slice(0, n);
}

// Render a grammar note object ({title, points:[{p|table|list|h}]}) into a DOM node.
export function renderGrammar(grammar) {
  const box = h('div', { class: 'grammar-note' });
  box.append(h('h3', {}, grammar.title));
  for (const pt of grammar.points) {
    if (pt.h) box.append(h('h4', {}, pt.h));
    if (pt.p) box.append(h('p', {}, pt.p));
    if (pt.list) box.append(h('ul', {}, pt.list.map((li) => h('li', {}, li))));
    if (pt.table) {
      const t = h('table', { class: 'gtable' });
      t.append(h('thead', {}, h('tr', {}, pt.table.head.map((c) => h('th', {}, c)))));
      t.append(h('tbody', {}, pt.table.rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c))))));
      box.append(h('div', { class: 'table-scroll' }, t));
    }
  }
  return box;
}
