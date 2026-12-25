const out = {};
await tab('Preferences'); await until(() => $('.prefs-tab'));
const open = async (name) => { $$('.prefs-tab').find((b) => b.textContent === name).click(); await sleep(800); };
const sel = () => $('.prefs__pane select');
const old = sel().value;
set(sel(), old === '10' ? '25' : '10'); await sleep(300); out.saveEnabled = !button('Save').disabled;
button('Cancel').click(); await sleep(300); out.cancel = sel().value === old;
set(sel(), '10'); await sleep(300); button('Save').click(); await sleep(2500);
await tab('Mail'); await sleep(3000); out.pageSize10 = $$('.msg-row').length <= 10;
await tab('Preferences'); await until(() => sel()); out.saved = sel().value === '10';
set(sel(), old); await sleep(300); button('Save').click(); await sleep(2500);
await open('Accounts'); await sleep(2000); out.accountsListed = /@/.test($('.prefs__pane').textContent);
await open('Signature'); out.signatureBox = !!$('.prefs__pane textarea');
await open('Import / Export');
button('Export').click(); await until(() => downloads.length, 30000);
out.export = downloads.at(-1)?.name || false;
if (out.export) {
  const text = await (await fetch(downloads.at(-1).href)).text().catch(() => null);
  if (text) {
    const files = new DataTransfer(); files.items.add(new File([text], 'larkfield-backup.json', { type: 'application/json' }));
    const input = $('.prefs__pane input[type=file]'); input.files = files.files; input.dispatchEvent(new Event('change', { bubbles: true }));
    out.import = !!(await until(() => /Imported/.test($('.prefs__pane').textContent), 60000));
  } else out.import = 'could not read the export';
}
$('.topbar__logo').click(); await sleep(2000); out.homeButton = $$('.apptab').find((b) => b.textContent.trim() === 'Mail').getAttribute('aria-selected') === 'true';
out.dialogs = seen;
return out;
