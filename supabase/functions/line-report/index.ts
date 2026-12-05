// Daily usage report → the admins' LINE group (pg_cron 18:00 Bangkok → private.line_report_kick → here).
// verify_jwt off: the caller must send x-report-secret (= private.push_config.secret, checked by line_report_take).
import { createClient } from 'npm:@supabase/supabase-js@2';

const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const TOKEN = Deno.env.get('LINE_CHANNEL_ACCESS_TOKEN') ?? '';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  const secret = req.headers.get('x-report-secret') ?? '';
  const { data, error } = await sb.rpc('line_report_take', { p_secret: secret });
  if (error) { console.error('take failed', error.message); return new Response('error', { status: 500 }); }
  if (!data) return new Response('nothing', { status: 403 }); // wrong secret, or no group / switched off
  let ok = false, err = '';
  if (!TOKEN) err = 'LINE_CHANNEL_ACCESS_TOKEN missing';
  else {
    const r = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify({ to: data.to, messages: [{ type: 'text', text: String(data.text).slice(0, 4900) }] }),
    });
    ok = r.ok;
    if (!ok) err = `LINE ${r.status} ${(await r.text()).slice(0, 200)}`;
  }
  if (!ok) console.error('push failed', err); // never log the message text
  await sb.rpc('line_report_result', { p_secret: secret, p_ok: ok, p_error: ok ? null : err });
  return new Response(ok ? 'sent' : 'failed', { status: ok ? 200 : 502 });
});
