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
const folder = async (name) => { const el = $$('.sidebar .folder').find((b) => b.textContent.trim().startsWith(name)); el?.click(); await sleep(2500); return !!el; };
const tab = async (name) => { $$('.apptab').find((b) => b.textContent.trim() === name).click(); await sleep(3000); };
const item = (label) => $$('[role=menuitem], .menu__item').find((b) => b.textContent.trim() === label);
const save = async () => { button('Save', $('.modal')).click(); await sleep(1500); return !$('.modal'); };
const downloads = [];
const anchorClick = HTMLAnchorElement.prototype.click;
if (!window.__anchor) { window.__anchor = anchorClick; }
HTMLAnchorElement.prototype.click = function () { if (this.download) downloads.push({ name: this.download, href: this.href }); else window.__anchor.call(this); };
window.prompt = () => 'Test tag';
