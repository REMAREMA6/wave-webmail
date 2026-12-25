// A browser you can drive from your phone: Firefox runs on this machine, a small
// page shows its screen and sends your taps and typing to it. Nothing typed is logged.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const dir = path.dirname(new URL(import.meta.url).pathname);
const SITE = process.env.SITE || 'https://larkfield-mail.vercel.app/';
const FIREFOX = process.env.FIREFOX || process.env.HOME + '/app/.pixi/envs/default/bin/FirefoxApp/firefox';
const keyFile = path.join(dir, 'key');
if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, crypto.randomBytes(18).toString('base64url'), { mode: 0o600 });
const KEY = fs.readFileSync(keyFile, 'utf8').trim();
fs.mkdirSync(path.join(dir, 'profile'), { recursive: true });
fs.writeFileSync(path.join(dir, 'profile', 'user.js'), [
  'user_pref("browser.aboutwelcome.enabled", false);',
  'user_pref("browser.startup.page", 0);',
  'user_pref("signon.rememberSignons", false);',
  '',
].join('\n'));
const firefox = spawn(FIREFOX, ['--headless', '--no-remote', '--profile', path.join(dir, 'profile'), '--remote-debugging-port', '9333'], { stdio: 'ignore' });
process.on('SIGTERM', () => { firefox.kill(); process.exit(0); });

let ws, context, nextId = 0;
const waiting = new Map();
const send = (method, params) => new Promise((ok, fail) => {
  const id = ++nextId;
  waiting.set(id, { ok, fail });
  ws.send(JSON.stringify({ id, method, params }));
});

async function connect() {
  for (let i = 0; i < 60; i++) {
    try {
      ws = new WebSocket('ws://127.0.0.1:9333/session');
      await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
      break;
    } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const call = waiting.get(message.id);
    if (!call) return;
    waiting.delete(message.id);
    message.type === 'error' ? call.fail(new Error(message.message)) : call.ok(message.result);
  };
  await send('session.new', { capabilities: {} });
  // Use a fresh tab: a new profile's first tab can be an internal page that refuses automation.
  context = (await send('browsingContext.create', { type: 'tab' })).context;
  await send('browsingContext.setViewport', { context, viewport: { width: 1040, height: 900 } });
  await send('browsingContext.navigate', { context, url: SITE, wait: 'complete' });
}

const act = (actions) => send('input.performActions', { context, actions });
const keys = (list) => act([{ type: 'key', id: 'keyboard', actions: list }]);
const press = (value) => [{ type: 'keyDown', value }, { type: 'keyUp', value }];
const NAMED = { Enter: '\uE007', Tab: '\uE004', Delete: '\uE003', Escape: '\uE00C' };

const actions = {
  click: (b) => act([{ type: 'pointer', id: 'mouse', actions: [
    { type: 'pointerMove', x: Math.round(b.x), y: Math.round(b.y) },
    { type: 'pointerDown', button: 0 },
    { type: 'pointerUp', button: 0 },
  ] }]),
  type: (b) => keys([...String(b.text)].flatMap(press)),
  key: (b) => NAMED[b.name] && keys(press(NAMED[b.name])),
  clear: () => keys([{ type: 'keyDown', value: '\uE009' }, ...press('a'), { type: 'keyUp', value: '\uE009' }, ...press('\uE003')]),
  scroll: (b) => act([{ type: 'wheel', id: 'wheel', actions: [{ type: 'scroll', x: 520, y: 450, deltaX: 0, deltaY: Math.round(b.dy) }] }]),
  reload: () => send('browsingContext.navigate', { context, url: SITE, wait: 'complete' }),
};

const screenshot = async () => Buffer.from((await send('browsingContext.captureScreenshot', { context, format: { type: 'image/jpeg', quality: 0.7 } })).data, 'base64');
const readBody = (req) => new Promise((ok) => {
  let text = '';
  req.on('data', (chunk) => { text += chunk; if (text.length > 65536) req.destroy(); });
  req.on('end', () => ok(text));
});

await connect();
const phone = http.createServer(async (req, res) => {
  try {
    const url = req.url.split('?')[0];
    const prefix = `/k/${KEY}/`;
    if (!url.startsWith(prefix)) { res.writeHead(404); return res.end('not found'); }
    const route = url.slice(prefix.length);
    res.setHeader('cache-control', 'no-store');
    res.setHeader('referrer-policy', 'no-referrer');
    if (route === '') { res.setHeader('content-type', 'text/html; charset=utf-8'); return res.end(fs.readFileSync(path.join(dir, 'page.html'))); }
    if (route === 'shot') { res.setHeader('content-type', 'image/jpeg'); return res.end(await screenshot()); }
    if (req.method !== 'POST' || !Object.hasOwn(actions, route)) { res.writeHead(404); return res.end(); }
    await actions[route](JSON.parse((await readBody(req)) || '{}'));
    res.end('ok');
  } catch { res.writeHead(500); res.end('error'); }
});
phone.listen(7860, '127.0.0.1', () => console.log('ready'));

// Only reachable from this machine: lets a test script read the page and act on it.
http.createServer(async (req, res) => {
  try {
    const route = req.url.slice(1);
    const body = JSON.parse((await readBody(req)) || '{}');
    if (route === 'eval') {
      const out = await send('script.evaluate', { expression: body.js, target: { context }, awaitPromise: true });
      return res.end(JSON.stringify(out.result?.value ?? out.exceptionDetails?.text ?? null));
    }
    if (!Object.hasOwn(actions, route)) { res.writeHead(404); return res.end(); }
    await actions[route](body);
    res.end('ok');
  } catch (e) { res.writeHead(500); res.end(String(e.message)); }
}).listen(7861, '127.0.0.1');
