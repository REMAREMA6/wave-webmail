// Where did the restored test message end up?
const out = {};
for (const name of ['Inbox', 'Trash', 'Junk', 'Archive', 'Sent']) {
  await folder(name);
  await sleep(3000);
  out[name] = $$('.msg-row .s').map((s) => s.textContent).filter((t) => t.includes('Button test ')).map((t) => t.slice(0, 40));
}
await folder('Inbox');
return out;
