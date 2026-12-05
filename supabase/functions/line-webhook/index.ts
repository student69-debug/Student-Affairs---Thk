// LINE Official Account webhook (27 Nov 2026): answers "how do I use the system" questions from the help bank.
// Called by LINE only: every request must carry LINE's HMAC signature (channel secret, set in Supabase secrets).
// 1:1 chat = every text message. Group / room: "ถาม…" / "?…" / "บอท…" / a mention = like 1:1 (new questions go to the admin);
// any other message is answered only when it clearly matches the bank (help_line_match), otherwise ignored (user, 27 Nov 2026).
// The bot never answers about a student: help_line_ask() refuses ids / phones and the bank holds only how-to answers.
import { createClient } from 'npm:@supabase/supabase-js@2';

const SECRET = Deno.env.get('LINE_CHANNEL_SECRET') ?? '';
const TOKEN = Deno.env.get('LINE_CHANNEL_ACCESS_TOKEN') ?? '';
const SITE = 'https://student69-debug.github.io/Student-Affairs---Thk/';
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

async function validSignature(body: string, sig: string | null): Promise<boolean> {
  if (!sig) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body)));
  const want = btoa(String.fromCharCode(...mac));
  if (want.length !== sig.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff === 0;
}

async function reply(token: string, text: string) {
  const r = await fetch('https://api.line.me/v2/bot/message/reply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({ replyToken: token, messages: [{ type: 'text', text: text.slice(0, 4900) }] }),
  });
  // LINE's own error text only (no message content, no user ids) so a silent bot can be diagnosed in the function logs
  if (!r.ok) console.log('reply failed', r.status, (await r.text()).slice(0, 300));
}

const HELLO = 'สวัสดีครับ บอทช่วยตอบวิธีใช้ระบบกิจการนักเรียน\nพิมพ์คำถามได้เลย เช่น "ครูที่ปรึกษาลาป่วย ใครอนุญาตแทน"\nในกลุ่ม บอทตอบเมื่อคำถามตรงกับคลังคำตอบ ถ้าจะส่งคำถามใหม่ถึงแอดมิน พิมพ์ "ถาม" นำหน้าหรือแท็กบอท\n(บอทไม่ตอบข้อมูลของนักเรียนรายคน)';

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('ok');
  if (!SECRET || !TOKEN) return new Response('LINE secrets are not set', { status: 503 });
  const body = await req.text();
  if (body.length > 200000) return new Response('too large', { status: 413 });
  if (!(await validSignature(body, req.headers.get('x-line-signature')))) return new Response('bad signature', { status: 401 });
  let data: { events?: any[] };
  try { data = JSON.parse(body); } catch { return new Response('bad json', { status: 400 }); }

  for (const ev of data.events ?? []) {
    try {
      if ((ev.type === 'follow' || ev.type === 'join') && ev.replyToken) { await reply(ev.replyToken, HELLO); continue; }
      if (ev.type !== 'message' || ev.message?.type !== 'text' || !ev.replyToken) continue;
      const src: string = ev.source?.type ?? 'user';
      // a group member who never added the account may come without userId: fall back to the group / room id
      const user: string | undefined = ev.source?.userId ?? ev.source?.groupId ?? ev.source?.roomId;
      let text: string = String(ev.message.text ?? '');
      if (src !== 'user') {
        // "รายงานระบบ <code>": link this group to the daily usage report (code made by an admin in the site, 15 min, once)
        // the code typed alone also works, but then a wrong code stays quiet (ordinary 6-letter chat must not get a reply)
        const pair = text.match(/^\s*(รายงานระบบ)?\s*([A-Za-z0-9]{6})\s*$/);
        if (pair) {
          const group = ev.source?.groupId ?? ev.source?.roomId;
          const { data: okp, error: pe } = await sb.rpc('line_report_pair', { p_code: pair[2], p_group: group ?? '' });
          console.log('report pair', pe ? 'error ' + pe.message : okp ? 'linked' : 'refused');
          if (okp) { await reply(ev.replyToken, 'เชื่อมกลุ่มนี้กับรายงานการใช้งานระบบประจำวันแล้ว ส่งทุกวันเวลา 18:00 น.'); continue; }
          if (pair[1]) { await reply(ev.replyToken, 'รหัสไม่ถูกต้องหรือหมดอายุ ให้ผู้ดูแลสร้างรหัสใหม่ในเว็บ (ตั้งค่า → ถาม-ตอบ / LINE)'); continue; }
        }
        // in a group the bot speaks only when asked
        const mentions: any[] = ev.message.mention?.mentionees ?? [];
        const self = mentions.filter((m) => m.isSelf);
        for (const m of [...self].sort((a, b) => b.index - a.index)) text = text.slice(0, m.index) + text.slice(m.index + m.length);
        const asked = /^\s*(ถาม|\?|？|บอท)/.test(text);
        if (!self.length && !asked) {
          // no ถาม / mention: answer only a clear match from the bank, never queue, so ordinary group chat gets no reply
          const { data: hit } = await sb.rpc('help_line_match', { p_text: text.trim().slice(0, 1000) });
          console.log('group message', hit && hit.answer ? 'matched' : 'no clear match, quiet');
          if (hit && hit.answer) await reply(ev.replyToken, `${hit.answer}\n\n— ตอบอัตโนมัติจากระบบกิจการนักเรียน · คำถามอื่นพิมพ์ "ถาม" นำหน้า`);
          continue;
        }
        text = text.replace(/^\s*(ถาม|\?|？|บอท)\s*[:：]?/, '');
      }
      text = text.trim();
      if (!user || text.length < 2) { console.log('skipped', src, user ? 'short text' : 'no user id'); continue; }
      const { data: r, error } = await sb.rpc('help_line_ask', { p_user: user, p_source: src, p_text: text.slice(0, 1000) });
      console.log('asked', src, error ? 'error ' + error.message : r ? Object.keys(r).join(',') : 'empty');
      if (error || !r) { await reply(ev.replyToken, 'ขออภัย ระบบตอบคำถามขัดข้องชั่วคราว ลองใหม่อีกครั้งภายหลัง'); continue; }
      if (r.answer) await reply(ev.replyToken, `${r.answer}\n\n— ตอบอัตโนมัติจากระบบกิจการนักเรียน · ถ้าไม่ตรง พิมพ์คำถามให้ละเอียดขึ้น`);
      else if (r.queued) await reply(ev.replyToken, 'รับคำถามแล้ว ยังไม่มีคำตอบในระบบ แอดมินจะตอบกลับทางแชทนี้ (ต้องเพิ่มบัญชีนี้เป็นเพื่อนไว้)');
      else if (r.personal) await reply(ev.replyToken, `บอทตอบเฉพาะวิธีใช้ระบบ ไม่ตอบข้อมูลของนักเรียนรายคน (รหัส เบอร์โทร คะแนน เคส) กรุณาดูในระบบ: ${SITE}`);
      else if (r.limit) await reply(ev.replyToken, 'วันนี้ถามครบ 30 คำถามแล้ว ถามต่อได้พรุ่งนี้ หรือถามในเว็บ');
      else await reply(ev.replyToken, 'ขออภัย อ่านคำถามไม่สำเร็จ ลองพิมพ์ใหม่อีกครั้ง');
    } catch (e) { console.log('event failed', String(e).slice(0, 200)); /* one bad event must not stop the others */ }
  }
  return new Response('ok');
});
