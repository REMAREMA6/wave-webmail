// Read-only: did the account-to-account test arrive, and is there any bounce notice?
const out = { found: {}, bounces: {} };
await tab('Mail');
for (const f of ['Inbox', 'Junk']) {
  await folder(f);
  const r = await until(() => row('Account to account test'), 30000);
  out.found[f] = r ? r.textContent.slice(0, 120) : null;
  if (r && f) { r.click(); await sleep(2000); out.file = $('.msg-file')?.textContent.trim() || out.file; }
  out.bounces[f] = [...document.querySelectorAll('*')]
    .filter((e) => !e.children.length && /Delivery Status Notification|Mail Delivery|Undeliver/i.test(e.textContent))
    .map((e) => e.textContent.slice(0, 120)).slice(0, 5);
}
await folder('Inbox');
return out;
