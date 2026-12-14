// Which push messages are due right now. Pure function: same rules as the app (index.html itemsFor / isMissed).
// Reminder at meal start ("before") or 20 min after ("after"); repeats every 15 min for 2 hours while not taken
// (same 2 hours the in-app alarm offers the dose); family alert once the dose is notify_after minutes late,
// and a "taken" note to the family whenever a dose is taken.

const W = { r: 5, miss: 30 }; // send windows in minutes, so a late cron run still sends once
const TXT = {
  en: { b: 'Breakfast', l: 'Lunch', d: 'Dinner', title: 'Time for your medicine', missed: 'missed a dose', took: 'took it' },
  id: { b: 'Sarapan', l: 'Makan siang', d: 'Makan malam', title: 'Waktunya minum obat', missed: 'melewatkan obat', took: 'sudah minum' },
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

const REPEATS = [0, 15, 30, 45, 60, 75, 90, 105];
const hm = (iso, tz) => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso)); } catch { return ''; } };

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
    const doseFor = it => doses.find(d => d.medicine_id === it.m.id && d.day === day && d.meal === it.k);
    const all = itemsFor(meds.filter(m => m.user_id === p.id), p.meals, day, wd), open = all.filter(it => !doseFor(it));
    const rels = links.filter(l => l.patient_id === p.id);
    // taken: tell the family (only recent doses, so old ones are not announced after a restart)
    for (const it of all) {
      const d = doseFor(it), key = day + '|' + it.k + '|' + it.m.id;
      if (!d || sent.has(p.id + '|' + key + '|took')) continue;
      if (!sent.has(p.id + '|' + key + '|miss') && !(d.at && at - new Date(d.at) < 30 * 60000)) continue;
      for (const l of rels) {
        const R = tx((P.get(l.relative_id) || {}).lang);
        out.push({ to: l.relative_id, owner: p.id, key: key + '|took', tag: 'took|' + key, title: '✓ ' + p.name + ' ' + R.took + (d.at ? ' · ' + hm(d.at, p.tz || 'Asia/Jakarta') : ''), body: medName(it.m) + ' · ' + R[it.k] });
      }
    }
    const groups = {};
    open.forEach(it => (groups[it.k + '|' + it.time] = groups[it.k + '|' + it.time] || []).push(it));
    for (const [g, list] of Object.entries(groups)) {
      const [k, time] = g.split('|'), t = tmin(time), T = tx(p.lang);
      for (const i of REPEATS) {
        const key = day + '|' + g + '|r' + i;
        if (now >= t + i && now < t + i + W.r && !sent.has(p.id + '|' + key))
          out.push({ to: p.id, owner: p.id, key, tag: 'r|' + day + '|' + g, title: T.title + ' · ' + T[k] + ' ' + time, body: list.map(it => medName(it.m)).join(', ') });
      }
      // family: first alert when late, then every 10 min while still not taken, until the 2-hour alarm window ends
      const late = t + (p.notify_after ?? 30);
      for (let j = 0; late + j * 10 < t + 120; j++) {
        const at = late + j * 10;
        if (now < at || now >= at + (j ? W.r : W.miss)) continue;
        for (const it of list) {
          const key = day + '|' + k + '|' + it.m.id + '|miss' + (j ? j * 10 : '');
          if (sent.has(p.id + '|' + key)) continue;
          for (const l of rels) {
            const R = tx((P.get(l.relative_id) || {}).lang);
            // own tag per alert, so they stack in the notification list instead of replacing each other
            out.push({ to: l.relative_id, owner: p.id, key, tag: 'm|' + key, title: (j ? '⚠️ ' : '') + p.name + ' · ' + R.missed, body: medName(it.m) + ' · ' + R[k] + ' ' + time + (j ? ' · +' + (now - t) + ' min' : '') });
          }
        }
      }
    }
  }
  return out;
}
