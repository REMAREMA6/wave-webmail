// The test replies landed in Junk (probably after the Spam button test): mark them Not Spam. Also test "Show more".
const out = { moved: 0 };
await tab('Mail');
await folder('Junk'); await sleep(3000);
for (let i = 0; i < 6; i++) {
  const r = $$('.msg-row').find((x) => x.querySelector('.s')?.textContent.includes('Button test '));
  if (!r) break;
  const before = $$('.msg-row').length;
  r.click(); await sleep(1500);
  await until(() => titled('This is not junk') && !titled('This is not junk').disabled);
  titled('This is not junk').click();
  await until(() => $$('.msg-row').length < before);
  out.moved++; await sleep(1500);
}
await folder('Inbox');
await tab('Contacts'); await until(() => $$('.contact-row').length);
$$('.sidebar .folder').find((b) => b.textContent.trim() === 'Emailed Contacts').click(); await sleep(800);
const before = $$('.contact-row').length;
button('Show more')?.click(); await sleep(800);
out.showMore = [before, $$('.contact-row').length];
await tab('Mail');
return out;
