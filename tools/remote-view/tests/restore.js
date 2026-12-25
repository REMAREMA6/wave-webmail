// Delete a received test message, restore it, and check it is back in the Inbox. Then tag it.
const out = {};
await folder('Inbox');
const test = await until(() => $$('.msg-row').find((r) => r.querySelector('.s')?.textContent.includes('Button test ')));
if (!test) return { error: 'no received test message in Inbox' };
const subject = test.querySelector('.s').textContent;
const pick = async () => { const r = await until(() => row(subject)); if (!r) return false; r.click(); await sleep(800); return !!(await until(() => titled('Delete the selected') && !titled('Delete the selected').disabled)); };
if (await pick()) {
  titled('Delete the selected').click();
  out.delete = !!(await until(() => !row(subject)));
  await folder('Trash');
  if (await pick()) { button('Restore').click(); out.restore = !!(await until(() => !row(subject))); }
  await folder('Inbox');
  out.backInInbox = !!(await until(() => row(subject)));
}
if (await pick()) {
  titled('Tag the selected').click();
  await sleep(500);
  const choices = $$('[role=menuitem]');
  out.tagChoices = choices.map((c) => c.textContent);
  if (choices.length > 1) { choices[0].click(); await sleep(4000); out.tag = meta(); }
}
out.dialogs = seen;
return out;
