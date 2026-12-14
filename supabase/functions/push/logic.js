// Which push messages are due right now. Pure function: same rules as the app (index.html itemsFor / isMissed).
// Reminder at meal start ("before") or 20 min after ("after"); repeats at +10 and +20 min while not taken;
// family alert once the dose is notify_after minutes late.

const W = { r: 5, miss: 30 }; // send windows in minutes, so a late cron run still sends once
const TXT = {
  en: { b: 'Breakfast', l: 'Lunch', d: 'Dinner', title: 'Time for your medicine', missed: 'missed a dose' },
  id: { b: 'Sarapan', l: 'Makan siang', d: 'Makan malam', title: 'Waktunya minum obat', missed: 'melewatkan obat' },
};
const tmin = v => { const [h, m] = v.split(':').map(Number); return h * 60 + m; };
const pad = n => String(n).padStart(2, '0');
const tstr = n => pad(Math.floor(n / 60) % 24) + ':' + pad(n % 60);
const tx = lang => TXT[lang === 'id' ? 'id' : 'en'];
const medName = m => m.name + (m.strength ? ' ' + m.strength : '');

// local date (YYYY-MM-DD), minutes since midnight and weekday (0 = Monday) in a time zone
export function localNow(tz, at = new Date()) {
  let p;
  try { p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at); }
  catch { return localNow('Asia/Jakarta', at); }
  const g = t => p.find(x => x.type === t).value;
  const day = g('year') + '-' + g('month') + '-' + g('day');
  return { day, now: +g('hour') * 60 + +g('minute'), wd: (new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7 };
}

export function itemsFor(meds, meals, day, wd) {
  const out = [];
  meds.filter(m => m.start_date <= day && (!m.stopped_at || day < m.stopped_at) && m.days.includes(wd))
    .forEach(m => m.meals.forEach(k => { const s = meals[k][0]; out.push({ m, k, time: m.timing === 'after' ? tstr(tmin(s) + 20) : s }); }));
  return out;
}

// profiles: patients and relatives; links: {patient_id, relative_id}; returns [{to, key, owner, title, body, tag}]
export function due({ profiles, meds, doses, links, sent, at = new Date() }) {
  const out = [], P = new Map(profiles.map(p => [p.id, p]));
  for (const p of profiles) {
    if (!p.meals) continue;
    const { day, now, wd } = localNow(p.tz || 'Asia/Jakarta', at);
    const taken = it => doses.some(d => d.medicine_id === it.m.id && d.day === day && d.meal === it.k);
    const open = itemsFor(meds.filter(m => m.user_id === p.id), p.meals, day, wd).filter(it => !taken(it));
    const groups = {};
    open.forEach(it => (groups[it.k + '|' + it.time] = groups[it.k + '|' + it.time] || []).push(it));
    for (const [g, list] of Object.entries(groups)) {
      const [k, time] = g.split('|'), t = tmin(time), T = tx(p.lang);
      for (const i of [0, 10, 20]) {
        const key = day + '|' + g + '|r' + i;
        if (now >= t + i && now < t + i + W.r && !sent.has(p.id + '|' + key))
          out.push({ to: p.id, owner: p.id, key, tag: 'r|' + day + '|' + g, title: T.title + ' · ' + T[k] + ' ' + time, body: list.map(it => medName(it.m)).join(', ') });
      }
      const late = t + (p.notify_after ?? 30);
      if (now >= late && now < late + W.miss)
        for (const it of list) {
          const key = day + '|' + k + '|' + it.m.id + '|miss';
          if (sent.has(p.id + '|' + key)) continue;
          for (const l of links.filter(l => l.patient_id === p.id)) {
            const R = tx((P.get(l.relative_id) || {}).lang);
            out.push({ to: l.relative_id, owner: p.id, key, tag: 'm|' + p.id + '|' + day + '|' + k, title: p.name + ' · ' + R.missed, body: medName(it.m) + ' · ' + R[k] + ' ' + time });
          }
        }
    }
  }
  return out;
}
