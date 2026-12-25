import fs from 'node:fs';
// Usage: node drive.mjs <route> <base64 of the JSON body>. For "eval" the decoded text is the JavaScript itself.
const [route, encoded = ''] = process.argv.slice(2);
// "node drive.mjs test <name>" runs tests/<name>.js in the page, with tests/lib.js in front.
if (route === 'test') {
  const read = (name) => fs.readFileSync(new URL(`tests/${name}.js`, import.meta.url), 'utf8');
  // TO_ADDRESS sets window.__to, so that no address is written into the repository.
  const js = `(async () => {\nwindow.__to = ${JSON.stringify(process.env.TO_ADDRESS || '')};\n${read('lib')}\n${read(encoded)}\n})().then(JSON.stringify, (e) => 'ERROR ' + e.message + ' ' + e.stack)`;
  const res = await fetch('http://127.0.0.1:7861/eval', { method: 'POST', body: JSON.stringify({ js }) });
  console.log((await res.text()).slice(0, process.env.FULL ? Infinity : 6000));
  process.exit(0);
}
const text = Buffer.from(encoded, 'base64').toString();
const body = route === 'eval' ? JSON.stringify({ js: text }) : text;
const res = await fetch(`http://127.0.0.1:7861/${route}`, { method: 'POST', body });
console.log((await res.text()).slice(0, 6000));
