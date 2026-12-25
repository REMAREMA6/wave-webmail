// A copy of everything kept in the database, taken before the other tests change anything.
const data = {};
for (const key of ['contacts', 'events', 'tasks', 'prefs']) {
  const res = await fetch('/api/data/' + key, { headers: { 'x-send-password': localStorage.getItem('send-password') } });
  data[key] = (await res.json()).value;
}
return data;
