# รายงานสารสนเทศ (printable information report) — short design

User, 3 Dec 2026: "อยากหน้า สรุปข้อมูลสารสนเทศ รายงานการ ออกนอก สาเหตุ การออก หรือรายงานพฤติกรรมนักเรียนผิดบ่อย แบบไม่ใช่กราฟ เป็นรูปแบบเอกสารเหมือนการกดพิมพ์รูปแบบรายงาน โดยสามารถเลือกหัวข้อที่จะข้อรายงานได้ อาจจะมีกราฟเป็นรูปประกอบในเอกสารนั้นๆ". Proposal approved with access option ข.

## Intent
A document (A4, print / PDF), not a dashboard: the person picks period, scope and topics; the page shows the finished document (school header, numbered sections with a short summary sentence, tables, small bar charts as figures, signature lines) and prints it.

## Approaches considered
1. **Build the document in the browser from data already loaded (chosen).** No new database objects; the document holds only what the person may already see (RLS decides). Cheap, instant, prints with the existing #print-sheet mechanism.
2. A database RPC returning aggregated numbers. Would allow counting rows the person cannot read — rejected (scope must stay RLS), and adds a migration for no gain at this size (< 1,000 rows per app).
3. Generate a PDF file and store it in Drive. Not asked; printing to PDF from the browser covers it.

## Decisions
- Page: `#/reports?tab=info` ("รายงานสารสนเทศ"); the old per-room table stays as tab "สรุปตามห้อง" (admin only).
- Access (user: ข): admin, executive = whole school; grade_head = own teacher_grades only (none → notice); inspector = whole school, behaviour + leave topics only. Other roles: lock as before. Menu link "รายงานสารสนเทศ" for those roles.
- Controls (no-print): from / to (default = current term dates from app_settings.terms, presets ภาคเรียนนี้ / เดือนนี้), ระดับชั้น, ห้อง, topic ticks; state in the address (from, to, grade, room, t=comma list).
- Topics: leave by reason (+ by grade, decision); students who leave most (top 20); behaviour rules most deducted; students with most deductions (top 20, current score + level); behaviour score by room (current term); nurse visits by symptom + outcome; discipline topics failed most (+ by grade).
- Documents that list students carry "เอกสารลับ" + PDPA line.
- Charts = existing Charts.hbars with print-color-adjust so bars print.
- Discipline outside this month: loaded with Store.ensureDiscipline('r:from:to') before drawing.

## Left to the builder
Wording of summary sentences, table columns, CSS of the document.

## Not in scope
Saving reports, Drive copies, Excel export of the document.
