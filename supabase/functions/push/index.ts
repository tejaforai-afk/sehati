// Called every minute by pg_cron. Sends due medicine reminders and family missed-dose alerts as web push.
// No caller auth: it only sends what is due and logs each message once, so extra calls cannot spam anyone.
// shortcut: open endpoint, add a shared secret header if invocation quota abuse ever shows up.
import webpush from 'npm:web-push@3.6.7';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { due } from './logic.js';

const VAPID_PUBLIC = 'BAF10OvF9c2CQt2_bGktr3zlcP8JvAdgmcvc45IWX0MtB76ef9A4l9N_QpYxcS2m0ftYpQ7DycQhpMqUmP5bn_M';
webpush.setVapidDetails('https://tejaforai-afk.github.io/sehati/', VAPID_PUBLIC, Deno.env.get('VAPID_PRIVATE')!);
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const must = async <T>(p: PromiseLike<{ data: T | null; error: unknown }>) => {
  const r = await p; if (r.error) throw r.error; return (r.data ?? []) as T;
};

// test pop-up for the signed-in caller only, sent after 20 s so they can close the app first
async function testPush(req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer /, '');
  const { data } = await sb.auth.getUser(jwt);
  if (!data?.user) return new Response('sign in first', { status: 401 });
  const uid = data.user.id;
  // keep running after the response, so closing the app does not cancel it
  (globalThis as any).EdgeRuntime?.waitUntil(sendTest(uid)) ?? await sendTest(uid);
  return new Response('queued');
}
async function sendTest(uid: string) {
  await new Promise(ok => setTimeout(ok, 20000));
  const subs = await must<any[]>(sb.from('push_subs').select('endpoint,sub').eq('user_id', uid));
  const p = await must<any>(sb.from('profiles').select('lang').eq('id', uid).maybeSingle());
  const id = p?.lang === 'id';
  let ok = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(s.sub, JSON.stringify({ title: id ? 'Sehati · Pop-up berfungsi ✓' : 'Sehati · Pop-ups work ✓', body: id ? 'Pengingat obat akan muncul seperti ini.' : 'Medicine reminders will appear like this.', tag: 'test' }), { TTL: 600, urgency: 'high' });
      ok++;
    } catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('push_subs').delete().eq('endpoint', s.endpoint); }
  }
  console.log('test push sent', ok);
}

Deno.serve(async (req) => {
  try {
    if ((await req.json().catch(() => ({})))?.test) return await testPush(req);
    const subs = await must<any[]>(sb.from('push_subs').select('endpoint,user_id,sub'));
    if (!subs.length) return new Response('no subscribers');
    const withSub = [...new Set(subs.map(s => s.user_id))];
    const links = await must<any[]>(sb.from('family_links').select('patient_id,relative_id').in('relative_id', withSub));
    const ids = [...new Set([...withSub, ...links.map(l => l.patient_id)])];
    const since = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
    const [profiles, meds, doses, log] = await Promise.all([
      must<any[]>(sb.from('profiles').select('id,name,lang,meals,notify_after,tz').in('id', ids)),
      must<any[]>(sb.from('medicines').select('*').in('user_id', ids)),
      must<any[]>(sb.from('doses').select('medicine_id,day,meal,at').in('user_id', ids).gte('day', since)),
      must<any[]>(sb.from('push_log').select('user_id,key').in('user_id', ids)),
    ]);
    const sent = new Set(log.map(l => l.user_id + '|' + l.key));
    const msgs = due({ profiles, meds, doses, links, sent });
    if (!msgs.length) return new Response('nothing due');

    // log first, so an overlapping run cannot send the same message twice
    const rows = [...new Map(msgs.map(m => [m.owner + '|' + m.key, { user_id: m.owner, key: m.key }])).values()];
    await must(sb.from('push_log').upsert(rows, { onConflict: 'user_id,key', ignoreDuplicates: true }));

    let ok = 0;
    await Promise.all(msgs.flatMap(m => subs.filter(s => s.user_id === m.to).map(async s => {
      try {
        await webpush.sendNotification(s.sub, JSON.stringify({ title: m.title, body: m.body, tag: m.tag }), { TTL: 1800, urgency: 'high' });
        ok++;
      } catch (e: any) {
        if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('push_subs').delete().eq('endpoint', s.endpoint);
        else console.error('push failed', e?.statusCode, e?.body);
      }
    })));
    await sb.from('push_log').delete().lt('at', new Date(Date.now() - 3 * 864e5).toISOString());
    return new Response(`sent ${ok} of ${msgs.length}`);
  } catch (e) {
    console.error(e);
    return new Response('error: ' + ((e as any)?.message ?? (e as any)?.code ?? 'unknown'), { status: 500 });
  }
});
