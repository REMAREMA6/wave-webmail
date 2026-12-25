// New Message with a blank PDF attached, sent to the address put in by the runner.
const out = {};
await tab('Mail'); await folder('Inbox');
button('New Message').click();
const from = await until(() => $('.compose-tab select'));
const input = await until(() => $('.compose-tab input[type=file]'));
out.attachControl = !!input;
const bytes = Uint8Array.from(atob('JVBERi0xLjQKMSAwIG9iago8PCAvVHlwZSAvQ2F0YWxvZyAvUGFnZXMgMiAwIFIgPj4KZW5kb2JqCjIgMCBvYmoKPDwgL1R5cGUgL1BhZ2VzIC9LaWRzIFszIDAgUl0gL0NvdW50IDEgPj4KZW5kb2JqCjMgMCBvYmoKPDwgL1R5cGUgL1BhZ2UgL1BhcmVudCAyIDAgUiAvTWVkaWFCb3ggWzAgMCA1OTUgODQyXSA+PgplbmRvYmoKeHJlZgowIDQKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDA5IDAwMDAwIG4gCjAwMDAwMDAwNTggMDAwMDAgbiAKMDAwMDAwMDExNSAwMDAwMCBuIAp0cmFpbGVyCjw8IC9TaXplIDQgL1Jvb3QgMSAwIFIgPj4Kc3RhcnR4cmVmCjE4NgolJUVPRgo='), (c) => c.charCodeAt(0));
const files = new DataTransfer(); files.items.add(new File([bytes], 'blank.pdf', { type: 'application/pdf' }));
input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
await sleep(500);
out.chip = $('.compose-chip')?.textContent;
set(from, [...from.options].find((o) => o.value).value);
set($('.compose-tab [name=to]'), window.__to);
set($('.compose-tab [name=subject]'), 'Blank PDF from Larkfield Mail');
set($('.compose-tab [name=body]'), 'A blank PDF is attached, to check that attaching works.');
$('.compose-tab button[type=submit]').click();
out.sent = !!(await until(() => /1 of 1 sent/.test($('.compose-tab')?.textContent || ''), 90000));
if (!out.sent) out.screen = $('.compose-tab')?.textContent.slice(0, 200);
button('Done')?.click(); await sleep(8000);
await folder('Sent');
const r = await until(() => row('Blank PDF from Larkfield Mail'));
if (r) {
  r.click();
  const file = await until(() => $('.msg-file'));
  out.shownInSent = file?.textContent.trim();
  if (file) {
    file.click();
    await until(() => downloads.length);
    const blob = downloads.length && await (await fetch(downloads.at(-1).href)).arrayBuffer().catch(() => null);
    out.opens = blob ? blob.byteLength === bytes.length : 'download started';
  }
}
await folder('Inbox');
out.dialogs = seen;
return out;
