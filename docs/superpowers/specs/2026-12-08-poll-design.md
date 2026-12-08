# เมนู "สำรวจ" (poll) — design

8 Dec 2026. User: "จัดทำหน้าสำรวจ เพื่อการตอบกลับ แสดงผลสรุปตามรายการ … ส่งออกข้อมูลเป็น Excel … เมนูที่เปิดใช้งานชั่วคราวเฉพาะกิจกรรมเป็นคราวไป … ตั้งชื่อเมนูว่าสำรวจ … กิจกรรมภายในสามารถปรับเพิ่มเติมได้"; chose option 1 ("เอาแบบที่ 1 ทำเลย") = admin-built surveys.
First survey: "สำรวจการจัดกิจกรรมห้องเรียน Child Day & TK Music : เทศกาลดนตรี ปีใหม่ วันเด็ก", 8 มกราคม **2570** (the pasted text said 2569 — already past; Claude used 2570 and said so).

## Intent
Plan a school event: each homeroom says what its room will do, the organisers see the counts per choice / grade and which rooms have not answered, and export to Excel for preparing the day. Reusable for later events without code changes.

## Decided by the user
- Menu name "สำรวจ", shown only while a survey runs (temporary per event); admin can make new surveys later.
- Respondent = the homeroom teacher; name + room filled automatically.
- One choice only; a list of rules the teacher must read and tick "รับทราบ" before sending; an "ประกาศสำคัญ" notice on top.
- Summary by item + Excel export.

## Claude's calls (proposed in chat, accepted with "ทำเลย")
- One answer per room (a room with two advisors: either sends, may change it until the survey closes; the row shows who answered last).
- Summary for admin, every grade head, executive (reads_all roles; counselors too, harmless). A homeroom teacher sees only own rooms' answers.
- Excel: sheet "คำตอบ" one row per room (ระดับ, ห้อง, ตัวเลือก, ครูที่ตอบ, เวลา, รับทราบข้อกำหนด) incl. rooms not answered; sheet "สรุป" counts per choice × grade.
- Opening a survey pushes "มีแบบสำรวจใหม่" to every homeroom account; the bell keeps a line while own rooms are unanswered.
- Surveys are never deleted, only closed (history kept) — so no bin (same as care_visit_rooms). Admin edits text / choices while no answer exists; after the first answer choices are locked (title, notice, rules, close date still editable).
- Separate from the care app's student "แบบประเมินออนไลน์" (survey_* tables): new tables polls / poll_answers.

## Data
- `public.polls`: id uuid, title (1–200), notice (≤2000), choices jsonb [{id, label}] 2–10, rules jsonb [text] 0–20, event_date, closes_at (nullable), status draft|open|closed, by_user / by_name, created_at, updated_at, opened_at.
  Read: is_staff (draft only for admin). Writes only `poll_save(p)` (admin): create / edit / status; first change to open → push to homeroom accounts.
- `public.poll_answers`: poll_id → polls cascade, grade, room, choice (must be one of the poll's ids), ack bool, by_user / by_name, at; PK (poll_id, grade, room).
  Read: reads_all, or (grade, room) in the caller's teacher_rooms. Writes only `poll_answer(poll_id, grade, room, choice, ack)`: caller has that room in teacher_rooms, poll open and not past closes_at, ack true when the poll has rules.
- Both: RLS, select only for authenticated, nothing for anon, zz_readonly_guard. app_settings.apps.poll = true.

## Site (js/poll.js, app id `poll`, menu "สำรวจ", staffOnly)
- show(): admin always; others when a survey is open (or, for reads_all roles, closed within 30 days).
- Tabs: ตอบแบบสำรวจ (homeroom: per own room a card with notice, choices as radio, rules + tick, ส่ง / แก้คำตอบ) · ผลสรุป (cards per choice, grade × choice table, rooms not answered list, Excel) · จัดการ (admin: list, new / edit form, เปิด / ปิด).
- Loaded by its own select when the app opens and once at start for the menu / bell (few rows).
