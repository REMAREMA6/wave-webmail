// Usage: node drive.mjs <route> <base64 of the JSON body>. For "eval" the decoded text is the JavaScript itself.
const [route, encoded = ''] = process.argv.slice(2);
const text = Buffer.from(encoded, 'base64').toString();
const body = route === 'eval' ? JSON.stringify({ js: text }) : text;
const res = await fetch(`http://127.0.0.1:7861/${route}`, { method: 'POST', body });
console.log((await res.text()).slice(0, 6000));
