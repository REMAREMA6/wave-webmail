// Reply, Reply to All, Forward, Spam, Not Spam, Delete and Restore, all on the test message.
const out = {};
await folder('Inbox');
const test = await until(() => $$('.msg-row').find((r) => r.querySelector('.s')?.textContent.startsWith('Button test ')));
if (!test) return { error: 'no test message in Inbox' };
const subject = test.querySelector('.s').textContent;
const pick = async () => { const r = await until(() => row(subject)); if (!r) return false; r.click(); await sleep(800); return !!(await until(() => titled('Reply to the sender') && !titled('Reply to the sender').disabled)); };
for (const [name, start] of [['reply', 'Reply to the sender'], ['replyAll', 'Reply to all'], ['forward', 'Forward the selected']]) {
  if (!(await pick())) { out[name] = 'could not select'; continue; }
  titled(start).click();
  await until(() => $('.compose-tab select') && $('.compose-tab [name=to]'));
  if (name === 'forward') {
    // Forward to the other connected account only.
    const from = $('.compose-tab select');
    const other = [...from.options].find((o) => o.value && o.value !== from.value);
    set($('.compose-tab [name=to]'), other.textContent);
  }
  const to = $('.compose-tab [name=to]').value;
  const own = [...$('.compose-tab select').options].map((o) => o.textContent);
  if (!own.some((a) => to.includes(a))) { out[name] = 'stopped: recipient is not one of the accounts'; $('.compose-tab__header button').click(); continue; }
  $('.compose-tab button[type=submit]').click();
  out[name] = !!(await until(() => !$('.compose-tab'), 60000)) && meta();
  if ($('.compose-tab')) { out[name] = $('.compose-tab [role=alert]')?.textContent; $('.compose-tab__header button').click(); }
  await sleep(2000);
}
if (await pick()) {
  titled('Move to Junk').click();
  out.spam = !!(await until(() => !row(subject)));
  await folder('Junk');
  if (await pick()) { titled('This is not junk').click(); out.notSpam = !!(await until(() => !row(subject))); }
  await folder('Inbox');
}
if (await pick()) {
  titled('Delete the selected').click();
  out.delete = !!(await until(() => !row(subject)));
  await folder('Trash');
  if (await pick()) {
    titled('Delete the selected').click();
    await sleep(1500);
    out.deleteInTrash = meta();
    button('Restore').click();
    out.restore = !!(await until(() => !row(subject)));
  }
  await folder('Inbox');
  out.backInInbox = !!(await until(() => row(subject)));
}
out.dialogs = seen;
return out;
