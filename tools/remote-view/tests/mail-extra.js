// Flag, tag, Move menu, Actions menu, Save Draft, and downloading an attachment.
const out = {};
await folder('Inbox');
const test = await until(() => $$('.msg-row').find((r) => r.querySelector('.s')?.textContent.startsWith('Button test ')));
if (test) {
  test.click();
  await until(() => !titled('Tag the selected').disabled);
  titled('Tag the selected').click();
  await sleep(500);
  out.tagChoices = $$('[role=menuitem]').length;
  $$('[role=menuitem]')[0].click();
  await sleep(4000);
  out.tag = meta();
}
const withFile = $$('.side button, aside button, aside a').find((b) => b.textContent.trim().startsWith('With attachments'));
withFile?.click();
await sleep(4000);
out.messagesWithFiles = $$('.msg-row').length;
if (out.messagesWithFiles) {
  $$('.msg-row')[0].click();
  const file = await until(() => $('.msg-file'));
  if (file) {
    let saved = null;
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) saved = this.download; else click.call(this); };
    file.click();
    out.download = !!(await until(() => saved));
    HTMLAnchorElement.prototype.click = click;
  }
}
await folder('Inbox');
button('New Message').click();
await until(() => $('.compose-tab [name=subject]'));
const draft = 'Draft test ' + new Date().toISOString().slice(11, 19);
set($('.compose-tab [name=to]'), [...$('.compose-tab select').options].find((o) => o.value).textContent);
set($('.compose-tab [name=subject]'), draft);
set($('.compose-tab [name=body]'), 'Draft.');
button('Save Draft').click();
out.draftSaved = !!(await until(() => !$('.compose-tab'), 60000));
await folder('Drafts');
const saved = await until(() => row(draft));
out.draftListed = !!saved;
if (saved) {
  saved.click();
  await until(() => button('Edit') && !button('Edit').disabled);
  titled('Delete the selected').click();
  out.draftDeleted = !!(await until(() => !row(draft)));
}
await folder('Inbox');
out.dialogs = seen;
return out;
