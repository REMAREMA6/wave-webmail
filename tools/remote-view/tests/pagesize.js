// Set 10 messages per page, count the list, then put the old value back.
const out = {};
await tab('Preferences'); await until(() => $('.prefs__pane select'));
const sel = () => $('.prefs__pane select');
const old = sel().value;
set(sel(), '10'); await sleep(300); button('Save').click(); await sleep(3000);
await tab('Mail'); await folder('Sent'); await sleep(5000);
out.rows = $$('.msg-row').length;
await tab('Preferences'); await until(() => sel());
set(sel(), old); await sleep(300); button('Save').click(); await sleep(3000);
out.restoredTo = sel().value;
await tab('Mail');
return out;
