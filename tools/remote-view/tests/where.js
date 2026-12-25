// Where did the restored test message end up?
const out = {};
for (const name of ['Inbox', 'Trash', 'Junk', 'Archive', 'Sent']) {
  await folder(name);
  await sleep(3000);
  out[name] = $$('.msg-row .s').map((s) => s.textContent).filter((t) => t.startsWith('Button test ')).length;
}
await folder('Inbox');
return out;
