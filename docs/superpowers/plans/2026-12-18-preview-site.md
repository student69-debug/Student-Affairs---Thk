# Preview site Implementation Plan

> **For agentic workers:** executed inline by the session (owner approved the design, 18 Dec 2026).

**Goal:** a fake-data copy of the candidate site at `/preview/` the owner can click through before a change goes live.
**Architecture:** `tools/preview/build.sh` copies the working-tree site into `student-affairs-web/preview/`, swaps the supabase-js CDN script for `fake.js` (no network) and appends `preview.js` (role picker + sample data, same approach as tools/layout-crawl/crawl.html).
**Tech Stack:** plain JS, sh, GitHub Pages.
**Spec:** docs/superpowers/specs/2026-12-18-preview-site-design.md

## Global Constraints
- No network call to Supabase from the preview; no real data; writes answer "โหมดทดลอง: ไม่ได้บันทึกจริง".
- Never clear the live site's sign-in (same origin): Store.signOut → back to the picker.
- `noindex`; banner "โหมดทดลอง · ข้อมูลสมมติ".

## Review Focus
- Owner signed in to the live site in the same browser → preview still shows the picker, live sign-in survives.
- A save button → error toast with the preview message, data on screen unchanged.
- Each role (admin / teacher / grade head / student) opens without a script error at 375 and 1280 px.

### Task 1: fake client + role picker
**Files:** Create `D:/Ai/claude/tools/preview/fake.js`, `D:/Ai/claude/tools/preview/preview.js`, `D:/Ai/claude/tools/preview/build.sh`.
- fake.js: `window.supabase = { createClient() }` → client with `auth` (getSession → no session, onAuthStateChange → unsubscribe stub, others → error), `from(t)` / `rpc(fn)` chain proxy (write methods or write-like RPC names → error; reads → `window.PREVIEW_READ(name, single)` or `[]`), `storage.from(b)` (upload/remove → error, createSignedUrls → []), `channel` / `removeChannel` / `realtime.setAuth` stubs, `functions.invoke` → error.
- preview.js: wait for `#gate`, draw the picker; pick → profile + rooms/grades per role, `Store.load()`, sample data from `seed.js`, show shell, render; student → `Parent.render` with stubbed `parent_bundle`; banner; `Store.signOut` → reload.
- build.sh: copy index.html, js, css, img, hub-menu.json, tests/seed.js → preview/; sed the CDN line → `fake.js`, add `preview.js` after main.js, noindex, title prefix.
- Check: `node tools/layout-crawl/d3.mjs`-style headless run is not wired to /preview/; verify with headless Chrome screenshots of `/preview/` per role at 375 / 1280 and a console-error check.

### Task 2: workflow + docs
- CLAUDE.md "After every change": preview step + wait for "ใช้จริง"; What exists entry; help_faq answer.
- Commit tools/preview in D:\Ai\claude; commit `preview/` only in the site repo and push.
