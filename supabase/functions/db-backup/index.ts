// Daily encrypted database backup → school Google Drive (pg_cron db-backup 03:10 Bangkok → private.db_backup_kick → here).
// verify_jwt off: the caller must send x-backup-secret (= private.push_config.secret, checked by db_backup_take).
// File format (.sabk): "SABK1" (5 bytes) + 12-byte IV + AES-256-GCM(gzip(JSON)). Key = BACKUP_KEY (base64, 32 bytes),
// kept only here and in the admin's offline copy. Restore: node tools/db-backup/decrypt.mjs <file> <keyfile>.
import { createClient } from "npm:@supabase/supabase-js@2";
import { encodeBase64, decodeBase64 } from "jsr:@std/encoding@1/base64";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("method", { status: 405 });
  const secret = req.headers.get("x-backup-secret") ?? "";
  const note = (ok: boolean, bytes: number | null, tables: number | null, error: string | null) =>
    sb.rpc("db_backup_note", { p_secret: secret, p_ok: ok, p_bytes: bytes, p_tables: tables, p_error: error });
  try {
    const { data, error } = await sb.rpc("db_backup_take", { p_secret: secret });
    if (error) { await note(false, null, null, "take: " + error.message); return new Response("error", { status: 500 }); }
    if (!data) return new Response("forbidden", { status: 403 });
    const keyB64 = Deno.env.get("BACKUP_KEY") ?? "";
    if (!keyB64) { await note(false, null, null, "BACKUP_KEY missing"); return new Response("no key", { status: 503 }); }

    const json = new TextEncoder().encode(JSON.stringify(data));
    const gz = new Uint8Array(await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
    const key = await crypto.subtle.importKey("raw", decodeBase64(keyB64.trim()), "AES-GCM", false, ["encrypt"]);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, gz));
    const file = new Uint8Array(5 + 12 + ct.length);
    file.set(new TextEncoder().encode("SABK1"), 0); file.set(iv, 5); file.set(ct, 17);
    const b64 = encodeBase64(file);

    const { data: cfg } = await sb.rpc("drive_sync_config");
    const c = Array.isArray(cfg) ? cfg[0] : null;
    if (!c?.script_url) { await note(false, null, null, "drive not configured"); return new Response("no drive", { status: 503 }); }
    const now = new Date(Date.now() + 7 * 3600e3); // Bangkok date
    const day = now.toISOString().slice(8, 10), month = now.toISOString().slice(0, 7);
    const send = async (folders: string[], name: string) => {
      const r = await fetch(c.script_url, {
        method: "POST", headers: { "Content-Type": "application/json" }, redirect: "follow",
        body: JSON.stringify({ secret: c.secret, folders, name, replace: true, mime: "application/octet-stream", data: b64 }),
      });
      const t = await r.text();
      let o: { ok?: boolean; error?: string } = {};
      try { o = JSON.parse(t); } catch { throw new Error(`drive: apps script replied ${r.status}`); }
      if (!o.ok) throw new Error("drive: " + String(o.error ?? "unknown").slice(0, 200));
    };
    await send(["สำรองฐานข้อมูล", "รายวัน"], `day-${day}.sabk`);   // 31-day rolling
    await send(["สำรองฐานข้อมูล", "รายเดือน"], `${month}.sabk`);   // last backup of each month, kept
    const tables = Object.keys((data as { tables: object }).tables).length;
    await note(true, file.length, tables, null);
    return new Response(JSON.stringify({ ok: true, bytes: file.length, raw: json.length, tables }), { status: 200 });
  } catch (e) {
    await note(false, null, null, String(e));
    return new Response("failed", { status: 502 });
  }
});
