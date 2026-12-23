// Copy a photo that was just uploaded to the school's Google Drive folder "เก็บรูปภาพในระบบ",
// as <app>/<school year>/<room e.g. ม.1/1>/<file>. The caller must be signed in and allowed to
// read that photo (checked by downloading it with the caller's own token, so storage RLS decides).
// The Apps Script URL and its shared secret are kept in private.drive_config (never in this file).
// 28 Nov 2026: + visit-photos (ดูแลช่วยเหลือนักเรียน) and inquiry-signs (ปค.03 signatures): every picture goes to Drive.
// 29 Nov 2026: + documents (finished ปค.22 / ปค.03 as PDF; the browser deletes the bucket copy after this returns ok).
// 29 Nov 2026: + cctv-photos (คำร้องขอภาพวงจรปิด: the camera picture attached to an approved request).
// 29 Nov 2026: + staff-photos (profile photo of a staff member, ทะเบียนครู › <year> › รูปครู; replaced on change).
// 2 Dec 2026: + nurse-signs (homeroom teacher's acknowledgement signature, ห้องพยาบาล › <year> › <room>).
// 4 Dec 2026: + lost-photos (ของหายได้คืน: found item / hand-over photo, folder = the finder's or claimant's room).
// 4 Dec 2026: + behavior-tasks (ปค.04 รายงานตัว / บำเพ็ญประโยชน์ photos, พฤติกรรม / ตัดคะแนน › <year> › <room>).
// 7 Dec 2026: retry mode. pg_cron (private.drive_retry_kick, every 15 min) POSTs with header x-retry-secret; the function
// asks drive_sync_take() for ≤ 10 files that still lack a Drive copy and copies them one by one with the service role
// (the database chose the files, the caller chooses nothing). A document's bucket copy is removed after success, as the browser does.
// 23 Dec 2026: + flag-files (หน้าเสาธง คำร้อง evidence), cert-photos (ปค.13), gift-photos (ของขวัญ): copied at once.
// Buckets of the other sites (repair-files, sv-photos, …) are not listed: the retry copies them.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2.45.4";
import { encodeBase64 } from "jsr:@std/encoding@1/base64";

const BUCKETS = ["student-photos", "drug-evidence", "leave-photos", "visit-photos", "inquiry-signs", "documents", "cctv-photos", "staff-photos", "nurse-signs", "lost-photos", "behavior-tasks", "flag-files", "cert-photos", "gift-photos"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method" });

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const retrySecret = req.headers.get("x-retry-secret");
  if (retrySecret) {
    const { data: items } = await admin.rpc("drive_sync_take", { p_secret: retrySecret });
    if (!Array.isArray(items)) return reply(403, { error: "forbidden" });
    let done = 0;
    for (const it of items) { // one at a time: parallel calls made the Apps Script lock time out (25 Nov 2026)
      const { data: file } = await admin.storage.from(it.bucket).download(it.path);
      if (!file) { await admin.rpc("drive_sync_note", { p_user: it.by_user, p_bucket: it.bucket, p_path: it.path, p_drive_path: null, p_ok: false, p_error: "retry: download failed" }); continue; }
      const r = await copy(admin, it.bucket, it.path, file, it.by_user);
      if (r.ok) { done++; if (it.bucket === "documents") await admin.storage.from("documents").remove([it.path]); }
    }
    return reply(200, { ok: true, tried: items.length, done });
  }

  const auth = req.headers.get("Authorization") ?? "";
  if (!auth.startsWith("Bearer ")) return reply(401, { error: "auth" });
  let body: { bucket?: string; path?: string };
  try { body = await req.json(); } catch { return reply(400, { error: "bad_request" }); }
  const bucket = String(body.bucket ?? "");
  const path = String(body.path ?? "");
  if (!BUCKETS.includes(bucket) || !/^[\w.\-\/]{3,200}$/.test(path) || path.includes("..")) return reply(400, { error: "bad_request" });

  const user = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: who } = await user.auth.getUser();
  if (!who?.user) return reply(401, { error: "auth" });
  // the caller's own token: storage RLS refuses photos they may not see
  const { data: file, error: dlErr } = await user.storage.from(bucket).download(path);
  if (dlErr || !file) return reply(403, { error: "forbidden" });
  const r = await copy(admin, bucket, path, file, who.user.id);
  return reply(r.status, r.ok ? { ok: true, drivePath: r.drivePath } : { error: r.error });
});

// copy one stored file to Drive and log the result; never throws
async function copy(admin: ReturnType<typeof createClient>, bucket: string, path: string, file: Blob, uid: string | null) {
  const note = (ok: boolean, drivePath: string | null, error: string | null) =>
    admin.rpc("drive_sync_note", { p_user: uid, p_bucket: bucket, p_path: path, p_drive_path: drivePath, p_ok: ok, p_error: error });

  const [{ data: cfg }, { data: target }] = await Promise.all([
    admin.rpc("drive_sync_config"),
    admin.rpc("drive_sync_target", { p_bucket: bucket, p_path: path }),
  ]);
  const c = Array.isArray(cfg) ? cfg[0] : null;
  const t = Array.isArray(target) ? target[0] : null;
  if (!c?.script_url || !c?.secret) { await note(false, null, "not configured"); return { ok: false, status: 503, error: "not_configured" }; }
  if (!t) { await note(false, null, "no record for this photo"); return { ok: false, status: 404, error: "no_target" }; }

  const folders = [t.app, t.year, t.room];
  const payload = {
    secret: c.secret,
    folders,
    name: t.file_name,
    numbered: t.numbered,
    replace: !t.numbered,
    source: `${bucket}/${path}`,
    mime: file.type || "image/jpeg",
    data: encodeBase64(new Uint8Array(await file.arrayBuffer())),
  };
  try {
    const res = await fetch(c.script_url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload), redirect: "follow" });
    const text = await res.text();
    let out: { ok?: boolean; name?: string; error?: string } = {};
    try { out = JSON.parse(text); } catch { out = { ok: false, error: `apps script replied ${res.status}` }; }
    const drivePath = out.ok ? [...folders, out.name ?? t.file_name].join(" › ") : null;
    await note(!!out.ok, drivePath, out.ok ? null : (out.error ?? "unknown"));
    return out.ok ? { ok: true, status: 200, drivePath } : { ok: false, status: 502, error: "drive" };
  } catch (e) {
    await note(false, null, String(e));
    return { ok: false, status: 502, error: "drive" };
  }
}
