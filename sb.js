// Supabase connection. The publishable key is meant to be public; the database is protected by row-level security (schema.sql).
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
export const sb = createClient('https://gcotcwdiysnabxtvdsze.supabase.co', 'sb_publishable_WodRirqs2Rad6KW0zcB3XQ_NKtaYeWN');

// every phone gets its own account without typing an email (anonymous sign-in)
export async function session() {
  const { data } = await sb.auth.getSession();
  if (data.session) return data.session;
  const r = await sb.auth.signInAnonymously();
  if (r.error) throw r.error;
  return r.data.session;
}
