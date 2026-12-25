// The calendar's own Previous / Next arrows (not the small calendar's month arrows).
const out = {};
await tab('Calendar'); await until(() => $('.cal-toolbar-title'));
const title = () => $('.cal-toolbar-title').textContent;
for (const name of ['Day', 'Week', 'Month']) {
  $$('.cal-view-btn').find((b) => b.textContent.trim() === name).click(); await sleep(500);
  const start = title();
  $('.cal-nav [title=Next]').click(); await sleep(500);
  const next = title();
  $('.cal-nav [title=Previous]').click(); await sleep(500);
  out[name] = next !== start && title() === start;
}
return out;
