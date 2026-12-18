# Preview site (เว็บทดลอง) — short design, 18 Dec 2026

## Intent
The owner wants to look at and click through every change (a renamed menu, a new app, a new form) before teachers see it, and say "ใช้จริง" only when it is what they wanted. Today every change goes live the moment it is pushed.

## Approaches (owner picked 1)
1. **Preview site with fake data** — picked. A copy of the candidate version at a separate address, running on made-up students and a fake database. Free, safe, works on a phone.
2. Preview site on the real database — rejected: real accounts, but any save writes real data.
3. Supabase branch (separate database copy) — rejected: paid per hour, more setup.

## Design
- **Address:** https://student69-debug.github.io/Student-Affairs---Thk/preview/ (folder `preview/` in the same repo; `noindex`). Live site files are not touched by a preview push.
- **What it runs:** a copy of the candidate site files (index.html, js, css, img, sample data from tests/seed.js) built by `tools/preview/build.sh`. Its index.html loads `preview/fake.js` instead of the supabase-js CDN script: a fake client with **no network at all** (no real sign-in, no real data, cannot write anything real even when the owner is signed in to the live site in the same browser).
- **Entry:** a role picker in place of the sign-in page: ผู้ดูแลระบบ · ครูที่ปรึกษา · หัวหน้าระดับ · นักเรียน / ผู้ปกครอง. The made-up account gets the rooms / grades that role needs. "ออกจากระบบ" returns to the picker (never clears the live site's sign-in).
- **Banner** at the top of every page: "โหมดทดลอง · ข้อมูลสมมติ · กดบันทึกแล้วไม่บันทึกจริง · เวอร์ชัน <stamp>".
- **Saves:** every write (insert / update / delete / any RPC that changes data) answers with the message "โหมดทดลอง: ไม่ได้บันทึกจริง", so forms, buttons and dialogs can be tried up to the save, and the data on screen stays.
- **Workflow change (CLAUDE.md "After every change"):** for every change users would notice: build → test (tests, crawl 375 / 768 / 1280) → push only `preview/` → send the owner the preview link + what to look at → wait for "ใช้จริง" → then the usual live steps (root files, migrations, help bank, CLAUDE.md). Database migrations wait too, so page and database go live together. Changes users would not notice (internal fixes, urgent bug fixes the owner asks for "แก้ด่วน") skip the preview.
- The candidate stays uncommitted (or on a local branch) until approved; only `preview/` is committed before approval.

## Non-goals (round 1)
- Saves that persist in the preview, testing database rules (RLS / RPCs) in the preview — those are still checked by rolled-back runs against the real database.
- Several previews at once (one preview = the newest candidate).

## Left to the builder
- Exact sample data per role (reuse tests/seed.js + the layout-crawl rows).
- How the student page gets its fake bundle (reuse the crawl's parent-page shots stubs).

## Limits / risks
- Same origin as the live site: small preferences in localStorage (page size, hint shown) are shared; session keys are not touched.
- The preview is public (fake data only).
- Things that depend on real database behaviour (who may see what) look "open" in the preview; the role picker only approximates them.
