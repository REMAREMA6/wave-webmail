const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 30000) => { const end = Date.now() + ms; for (;;) { const v = fn(); if (v) return v; if (Date.now() > end) return null; await sleep(500); } };
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const seen = [];
window.alert = (m) => { seen.push('alert: ' + m); };
window.confirm = (m) => { seen.push('confirm: ' + m); return true; };
window.print = () => { seen.push('print'); };
const button = (text, root = document) => [...root.querySelectorAll('button')].find((b) => b.textContent.replace('▾', '').trim() === text);
const titled = (start) => $$('button').find((b) => (b.title || '').startsWith(start));
const set = (el, value) => {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement;
  Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
};
const meta = () => $('[data-role=meta]')?.textContent || '';
const row = (subject) => $$('.msg-row').find((r) => r.querySelector('.s')?.textContent === subject);
const folder = async (name) => { const el = $$('aside button, aside a, .side button').find((b) => b.textContent.trim().startsWith(name)); el?.click(); await sleep(2500); return !!el; };
