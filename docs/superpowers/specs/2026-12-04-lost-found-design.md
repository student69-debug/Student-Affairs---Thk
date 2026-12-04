# App "ของหายได้คืน" (lost & found) — short design (approved 4 Dec 2026)

## Why
Students bring found items to ห้องปกครอง. The school wants a record of who found what, a picture gallery
owners can browse, and a recorded hand-back. Both sides confirm every hand-over ("ส่งของ / รับของแล้วจึงเสร็จสิ้น").

## Approaches
- **Chosen:** students use the existing student / parent portal (signed in with student id + national id), so the
  finder / owner is known without typing an id and nobody's name or phone is exposed to strangers.
- Rejected: a signed-out page where the student types any student id — anyone could read classmates' names / phones.
- Rejected: only the teacher's device — the user wants students on their own phones.

## Flow (user's spec + approved proposal)
1. Found: student portal → "เก็บของได้" (name, class, no, phone shown from own record) → date, time, category
   (เงินสด กระเป๋าเงิน หูฟัง โทรศัพท์มือถือ ไอแพด กุญแจรถ/บ้าน สร้อย แว่นตา รองเท้า กระเป๋านักเรียน พัดลมมือถือ
   แบตเตอรี่สำรอง เสื้อ นาฬิกา แฟ้มเอกสาร เข็มขัด อื่น ๆ), place (free text), photo (required) → status `submitted`.
   Staff bell + push. Teacher presses "รับของแล้ว" when handed the item → `stored`; student notified.
   Teacher may reject (item never brought) with a reason → `cancelled`. The student may cancel while submitted.
2. Gallery: stored items as pictures, filters category / date / place. Students see photo, category, date, place
   (no finder name). Staff see everything.
3. Return: owner taps a picture → "ขอรับคืน" (optional note) → `claimed`; staff bell. Teacher opens it (or types a
   student id when the student just walks in), sees the claimant's name / class / no / phone, takes the hand-over
   photo (required) → "บันทึกการคืนของ" → `handed`; student notified → student presses "ได้รับของคืนแล้ว" → `returned`.
   Student without a phone: teacher closes it with the photo + a reason → `returned`.
## Who
Staff side ("เจ้าหน้าที่ของหาย"): admin, inspector, or a profile with app_access.lost_staff (admin switch, any role).
Other staff: read-only gallery. Database enforces every step (RPCs).
## Rules kept
Private bucket `lost-photos`, Drive copy `ของหายได้คืน/<year>/<ม.x/y of finder|claimant>/…`; bell + push each step;
bin 30 days (delete_item / restore_item); RLS + restrictive app access; security section; help answers; responsive.
