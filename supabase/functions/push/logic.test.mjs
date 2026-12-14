// run: node supabase/functions/push/logic.test.mjs
import assert from 'node:assert';
import { due, localNow } from './logic.js';
// 2026-12-14 is a Monday. Jakarta = UTC+7.
const at = (hm) => new Date('2026-12-14T' + hm + ':00+07:00');
assert.deepStrictEqual(localNow('Asia/Jakarta', at('07:20')), { day: '2026-12-14', now: 440, wd: 0 });
const pat = { id: 'p', name: 'Budi', lang: 'id', tz: 'Asia/Jakarta', notify_after: 30, meals: { b: ['07:00', '08:00'], l: ['12:00', '13:00'], d: ['18:00', '19:00'] } };
const rel = { id: 'r', name: 'Rina', lang: 'en', tz: 'Asia/Jakarta', meals: null };
const meds = [{ id: 'm1', user_id: 'p', name: 'Metformin', strength: '500 mg', days: [0,1,2,3,4,5,6], meals: ['b'], timing: 'after', start_date: '2026-12-01', stopped_at: null },
              { id: 'm2', user_id: 'p', name: 'Amlo', strength: '', days: [1], meals: ['b'], timing: 'after', start_date: '2026-12-01', stopped_at: null }];
const links = [{ patient_id: 'p', relative_id: 'r' }];
const run = (hm, doses = [], sent = new Set()) => due({ profiles: [pat, rel], meds, doses, links, sent, at: at(hm) });
assert.strictEqual(run('07:19').length, 0, 'before reminder');
let m = run('07:20'); assert.strictEqual(m.length, 1); assert.strictEqual(m[0].to, 'p');
assert.strictEqual(m[0].title, 'Waktunya minum obat · Sarapan 07:20'); assert.strictEqual(m[0].body, 'Metformin 500 mg', 'Amlo not on Monday');
assert.strictEqual(run('07:20', [], new Set(['p|' + m[0].key])).length, 0, 'sent once');
assert.strictEqual(run('07:24').length, 1, 'late cron still sends'); assert.strictEqual(run('07:25').length, 0);
assert.strictEqual(run('07:35')[0].key, '2026-12-14|b|07:20|r15');
assert.strictEqual(run('09:05').filter(x=>x.to==='p')[0].key, '2026-12-14|b|07:20|r105', 'last repeat');
assert.strictEqual(run('09:20').length, 0, 'stops after 2 hours');
const reps=[];for(let n=440;n<600;n++){const h=String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');run(h,[],new Set(reps)).filter(x=>x.to==='p').forEach(x=>reps.push('p|'+x.key))}
assert.strictEqual(reps.length, 8, '8 pop-ups when never taken');
assert.strictEqual(run('07:35', [{ medicine_id: 'm1', day: '2026-12-14', meal: 'b' }]).length, 0, 'taken: no repeat');
m = run('07:50').filter(x=>x.to==='r'); assert.strictEqual(m.length, 1); assert.strictEqual(m[0].to, 'r'); assert.strictEqual(m[0].owner, 'p');
assert.strictEqual(m[0].title, 'Budi · missed a dose'); assert.strictEqual(m[0].body, 'Metformin 500 mg · Breakfast 07:20');
assert.deepStrictEqual(run('08:20',[],new Set(['p|2026-12-14|b|m1|miss'])).filter(x=>x.to==='r').map(x=>x.key), ['2026-12-14|b|m1|miss30'], 'repeat at +30');
m=run('08:00',[],new Set(['p|2026-12-14|b|m1|miss'])).filter(x=>x.to==='r'); assert.strictEqual(m.length,1); assert.strictEqual(m[0].key,'2026-12-14|b|m1|miss10'); assert.ok(m[0].title.startsWith('⚠️'));
assert.notStrictEqual(m[0].tag, 'm|2026-12-14|b|m1|miss', 'stacks');
const fam=[];for(let n=440;n<600;n++){const h=String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');run(h,[],new Set(fam)).filter(x=>x.to==='r').forEach(x=>fam.push('p|'+x.key))}
assert.strictEqual(fam.length, 9, 'family: 07:50 then every 10 min until 09:20');
assert.strictEqual(run('08:00',[{ medicine_id: 'm1', day: '2026-12-14', meal: 'b' }],new Set(['p|2026-12-14|b|m1|miss'])).filter(x=>x.key.includes('miss')).length,0,'taken stops family repeats');
const tk=[{ medicine_id: 'm1', day: '2026-12-14', meal: 'b', at: '2026-12-14T01:05:00Z' }];
m=run('08:06', tk, new Set(['p|2026-12-14|b|m1|miss'])); assert.strictEqual(m.length,1); assert.strictEqual(m[0].to,'r'); assert.strictEqual(m[0].title,'✓ Budi took it · 08:05');
assert.strictEqual(run('08:07', tk, new Set(['p|2026-12-14|b|m1|miss','p|2026-12-14|b|m1|took'])).length, 0, 'taken note once');
m=run('07:30',[{ medicine_id: 'm1', day: '2026-12-14', meal: 'b', at: '2026-12-14T00:25:00Z' }]); assert.strictEqual(m.length,1,'taken on time: family told'); assert.strictEqual(m[0].title,'✓ Budi took it · 07:25');
assert.strictEqual(run('09:30',[{ medicine_id: 'm1', day: '2026-12-14', meal: 'b', at: '2026-12-14T00:25:00Z' }]).length,0,'old dose not announced');
assert.strictEqual(due({ profiles: [pat], meds: [{ ...meds[0], stopped_at: '2026-12-10' }], doses: [], links, sent: new Set(), at: at('07:20') }).length, 0, 'stopped med');
console.log('logic tests pass');
