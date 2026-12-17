/* เมนู "สำรวจ" (user, 8 Dec 2026) — แบบสำรวจชั่วคราวเฉพาะกิจกรรม เช่น "Child Day & TK Music"
   ผู้ดูแลสร้าง / เปิด / ปิดแบบสำรวจ (ชื่อ ประกาศ ตัวเลือก 1 ข้อ ข้อกำหนดที่ต้องกดรับทราบ) และเลือกผู้ตอบ: ครูที่ปรึกษา / นักเรียน / ทั้งคู่
   ครูที่ปรึกษาตอบทุกคน (ห้องที่มีครูที่ปรึกษา 2 คน = 2 คำตอบ) · นักเรียนตอบที่หน้านักเรียน (parent.js, คนละ 1 คำตอบ)
   ผลสรุปแยกครู / นักเรียน ตามตัวเลือก ระดับ ห้อง + ส่งออก Excel · ทุกสิทธิ์ตรวจในฐานข้อมูล (poll_save / poll_answer / parent_poll_answer, RLS) */
(function () {
  const { esc, fmtDate, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const base = '#/apps/poll';
  let polls = [], answers = [], loaded = false, loading = null;
  const me = () => (Store.user() || {}).id;
  const AUD = { teacher: 'ครูที่ปรึกษา', student: 'นักเรียน', both: 'ครูที่ปรึกษาและนักเรียน' };
  const forT = (p) => (p.audience || 'teacher') !== 'student', forS = (p) => (p.audience || 'teacher') !== 'teacher';
  const isOpen = (p) => p.status === 'open' && (!p.closes_at || new Date(p.closes_at) > new Date());
  const open = () => polls.filter(isOpen);
  const recent = (p) => p.status !== 'draft' && Date.now() - new Date(p.updated_at || p.created_at).getTime() < 30 * 864e5;
  const rooms = () => Store.myRooms().map((t) => ({ grade: Number(t.grade), room: Number(t.room) }));
  const tAns = (ans, p) => ans.filter((a) => a.poll_id === p.id && !a.student_id);
  const sAns = (ans, p) => ans.filter((a) => a.poll_id === p.id && a.student_id);
  const myAns = (p, g, r) => answers.find((a) => a.poll_id === p.id && !a.student_id && a.grade === g && a.room === r && a.by_user === me());
  const label = (p, id) => ((p.choices || []).find((c) => c.id === id) || {}).label || id;
  const when = (t) => (t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const STATUS = { draft: ['ร่าง (ยังไม่เปิด)', 'b-neutral'], open: ['เปิดรับคำตอบ', 'b-success'], closed: ['ปิดแล้ว', 'b-neutral'] };
  const badge = (p) => { const [l, c] = !isOpen(p) && p.status === 'open' ? ['เลยวันปิดแล้ว', 'b-warning'] : STATUS[p.status]; return `<span class="badge ${c}">${l}</span>`; };
  const audBadge = (p) => `<span class="badge b-info">ผู้ตอบ: ${AUD[p.audience || 'teacher']}</span>`;

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try {
        polls = check(await Store.sb.from('polls').select('*').order('created_at', { ascending: false }).limit(50)) || [];
        const ids = polls.filter((p) => p.status !== 'draft').map((p) => p.id), out = [];
        // student answers can be thousands: the API gives at most 1000 rows a call
        for (let from = 0; ids.length; from += 1000) {
          const page = check(await Store.sb.from('poll_answers').select('*').in('poll_id', ids).order('id').range(from, from + 999)) || [];
          out.push(...page); if (page.length < 1000) break;
        }
        answers = out; loaded = true;
      } finally { loading = null; }
    })();
    return loading;
  }
  // the bell: own rooms where this teacher has not answered an open teacher survey
  const forMe = () => open().filter(forT).flatMap((p) => rooms().filter((t) => !myAns(p, t.grade, t.room)).map((t) => ({ poll: p, ...t })));
  // the menu: admin always; homeroom teachers while a survey is open; summary roles also 30 days after it closed
  const show = () => Store.isAdmin() || (rooms().length > 0 && open().length > 0) || (Store.readsAll() && (open().length > 0 || polls.some(recent)));

  // teacher answers: counts per choice / grade, rooms with no answer at all
  function summary(p, ans, allRooms) {
    const mine = ans.filter((a) => a.poll_id === p.id && !a.student_id);
    const byChoice = Object.fromEntries((p.choices || []).map((c) => [c.id, 0]));
    const byGrade = {};
    allRooms.forEach((t) => { byGrade[t.grade] = byGrade[t.grade] || Object.fromEntries([...Object.keys(byChoice), '_none'].map((k) => [k, 0])); });
    mine.forEach((a) => { if (a.choice in byChoice) byChoice[a.choice]++; if (byGrade[a.grade] && a.choice in byGrade[a.grade]) byGrade[a.grade][a.choice]++; });
    const missing = allRooms.filter((t) => !mine.some((x) => x.grade === t.grade && x.room === t.room));
    missing.forEach((t) => { byGrade[t.grade]._none++; });
    return { byChoice, byGrade, missing, answered: mine.length, total: allRooms.length };
  }
  // student answers: counts per choice / grade against the studying students the person may see
  function studentSummary(p, ans, studs) {
    const mine = ans.filter((a) => a.poll_id === p.id && a.student_id), byChoice = Object.fromEntries((p.choices || []).map((c) => [c.id, 0])), byGrade = {}, byRoom = {};
    studs.forEach((s) => { const g = Number(s.grade), k = g + '/' + Number(s.room);
      byGrade[g] = byGrade[g] || Object.fromEntries([...Object.keys(byChoice), '_none', '_total'].map((x) => [x, 0])); byGrade[g]._total++;
      byRoom[k] = byRoom[k] || { grade: g, room: Number(s.room), total: 0, answered: 0 }; byRoom[k].total++; });
    const ids = new Set(studs.map((s) => String(s.id)));
    mine.filter((a) => ids.has(String(a.student_id))).forEach((a) => {
      if (a.choice in byChoice) byChoice[a.choice]++;
      if (byGrade[a.grade] && a.choice in byGrade[a.grade]) byGrade[a.grade][a.choice]++;
      if (byRoom[a.grade + '/' + a.room]) byRoom[a.grade + '/' + a.room].answered++;
    });
    Object.values(byGrade).forEach((r) => { r._none = r._total - Object.keys(byChoice).reduce((x, k) => x + r[k], 0); });
    const answered = Object.values(byChoice).reduce((x, y) => x + y, 0);
    return { byChoice, byGrade, rooms: Object.values(byRoom).sort((a, b) => a.grade - b.grade || a.room - b.room), answered, total: studs.length };
  }
  // one answer per room (owner, 17 Dec 2026: "สรุปเป็นยอดนักเรียนในแต่ละห้องรวมกัน"): the room counts all its studying students under its
  // teachers' choice; two advisors who chose differently = the newer answer counts and the room is listed as "ตอบไม่ตรงกัน"
  function roomSummary(p, ans, studs) {
    const ch = (p.choices || []).map((c) => c.id), blank = () => Object.fromEntries([...ch, '_none'].flatMap((k) => [[k, 0], [k + '#', 0]]));
    const rooms = new Map();
    studs.forEach((s) => { const k = Number(s.grade) + '/' + Number(s.room); if (!rooms.has(k)) rooms.set(k, { grade: Number(s.grade), room: Number(s.room), n: 0 }); rooms.get(k).n++; });
    const byRoom = {};
    ans.filter((a) => a.poll_id === p.id && !a.student_id && ch.includes(a.choice)).forEach((a) => (byRoom[a.grade + '/' + a.room] = byRoom[a.grade + '/' + a.room] || []).push(a));
    const byChoice = blank(), byGrade = {}, differ = [];
    let roomsDone = 0, studsDone = 0;
    [...rooms.values()].sort((x, y) => x.grade - y.grade || x.room - y.room).forEach((r) => {
      const list = (byRoom[r.grade + '/' + r.room] || []).slice().sort((x, y) => String(y.at || '').localeCompare(String(x.at || '')));
      const key = list.length ? list[0].choice : '_none';
      if (new Set(list.map((x) => x.choice)).size > 1) differ.push({ ...r, list });
      const g = byGrade[r.grade] = byGrade[r.grade] || { ...blank(), rooms: 0, done: 0, studs: 0 };
      g.rooms++; g.studs += r.n; g[key] += r.n; g[key + '#']++; byChoice[key] += r.n; byChoice[key + '#']++;
      if (list.length) { g.done++; roomsDone++; studsDone += r.n; }
    });
    return { byChoice, byGrade, differ, roomsDone, studsDone, rooms: rooms.size, studs: studs.length };
  }
  const allRooms = () => {
    const m = new Map();
    Store.activeStudents().forEach((s) => { const k = s.grade + '/' + s.room; if (!m.has(k)) m.set(k, { grade: Number(s.grade), room: Number(s.room) }); });
    return [...m.values()].sort((a, b) => a.grade - b.grade || a.room - b.room);
  };
  const advisorOf = (g, r) => { const s = Store.activeStudents().find((x) => Number(x.grade) === g && Number(x.room) === r); return (s && s.advisor) || ''; };
  const userName = (id) => ((Store.data.users || []).find((u) => u.id === id) || {}).name || '';

  // one answer form (also used by the student page): choices as big radio rows, rules + tick
  function formHtml(p, a, head, attrs, ro) {
    const rules = (p.rules || []).length ? `<div class="pl-rules"><b>ข้อกำหนด (อ่านและกดรับทราบ)</b><ol>${p.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
      <label class="pl-ack"><input type="checkbox" name="ack" ${a && a.ack ? 'checked' : ''} ${ro ? 'disabled' : ''}> อ่านและรับทราบข้อกำหนดแล้ว</label></div>` : '';
    return `<form class="pl-form" ${attrs}><div class="pl-room">${head} ${a ? `<span class="badge b-success">ตอบแล้ว</span> <span class="muted small">${esc(when(a.at))}</span>` : '<span class="badge b-warning">ยังไม่ตอบ</span>'}</div>
      <div class="pl-choices"><div class="muted small">รายการสำรวจ (เลือกเพียง 1 รายการ)</div>${(p.choices || []).map((c, i) => `<label class="pl-choice"><input type="radio" name="choice" value="${esc(c.id)}" ${a && a.choice === c.id ? 'checked' : ''} ${ro ? 'disabled' : ''} required> <span>${i + 1}. ${esc(c.label)}</span></label>`).join('')}</div>
      ${rules}${ro ? '' : `<div class="form-actions"><button class="btn primary" type="submit">${icon('send', 'i16')}${a ? 'บันทึกการแก้ไข' : 'ส่งแบบสำรวจ'}</button></div>`}</form>`;
  }
  // read a form; false (with a message) when nothing chosen or the rules not ticked
  function formValue(f) {
    const ch = f.querySelector('[name=choice]:checked'), ack = f.querySelector('[name=ack]');
    if (!ch) { toast('กรุณาเลือก 1 รายการ', 'error'); return false; }
    if (ack && !ack.checked) { toast('กรุณาอ่านข้อกำหนดและกดรับทราบก่อนส่ง', 'error'); ack.focus(); return false; }
    return { choice: ch.value, ack: !!(ack && ack.checked) };
  }
  const pollHead = (p) => `<div class="card-head"><h3>${icon('clipboard-list')} ${esc(p.title)}</h3><div>${audBadge(p)} ${badge(p)}</div></div>`;
  const pollInfo = (p) => `${p.event_date ? `<p><b>วันจัดกิจกรรม:</b> ${fmtDate(p.event_date)}</p>` : ''}${p.closes_at ? `<p class="muted">ตอบได้ถึง ${esc(when(p.closes_at))}</p>` : ''}
      ${p.notice ? `<div class="notice warn">${icon('megaphone', 'i16')}<span>${esc(p.notice)}</span></div>` : ''}`;

  // ---- homeroom teacher: own answer per own room; for student surveys, how many of the room answered ----
  function answerCard(p) {
    const rs = rooms(), ro = !isOpen(p) || Store.readOnly();
    if (!rs.length) return `<div class="card">${pollHead(p)}<div class="card-body">${pollInfo(p)}${empty('แบบสำรวจนี้ให้ครูที่ปรึกษาตอบ · บัญชีนี้ยังไม่มีห้องที่ปรึกษา (ผู้ดูแลกำหนดที่ ทะเบียนครู)', 'info')}</div></div>`;
    const blocks = rs.map((t) => {
      let h = '';
      if (forT(p)) {
        const others = tAns(answers, p).filter((a) => a.grade === t.grade && a.room === t.room && a.by_user !== me());
        h += formHtml(p, myAns(p, t.grade, t.room), `<b>ห้อง ม.${t.grade}/${t.room}</b> · ผู้ตอบ: ${esc((Store.user() || {}).name || '')}`, `data-poll="${esc(p.id)}" data-g="${t.grade}" data-r="${t.room}"`, ro)
          + (others.length ? `<div class="muted small pl-co">ครูที่ปรึกษาอีกท่านของห้องนี้ตอบแล้ว: ${others.map((a) => `${esc(a.by_name || '')} (${esc(label(p, a.choice))})`).join(', ')}</div>` : '');
      }
      if (forS(p)) {
        const studs = Store.activeStudents().filter((s) => Number(s.grade) === t.grade && Number(s.room) === t.room);
        const done = sAns(answers, p).filter((a) => a.grade === t.grade && a.room === t.room);
        h += `<details class="pl-miss"><summary>นักเรียนห้อง ม.${t.grade}/${t.room} ตอบแล้ว ${done.length} จาก ${studs.length} คน (นักเรียนตอบที่หน้านักเรียน)</summary><div class="tbl-wrap"><table class="tbl"><thead><tr><th>เลขที่</th><th>ชื่อ</th><th>รายการที่เลือก</th></tr></thead><tbody>
          ${studs.sort((a, b) => (a.no || 0) - (b.no || 0)).map((s) => { const a = done.find((x) => String(x.student_id) === String(s.id)); return `<tr><td>${esc(s.no ?? '')}</td><td>${esc(UI.fullName(s))}</td><td>${a ? esc(label(p, a.choice)) : '<span class="muted">ยังไม่ตอบ</span>'}</td></tr>`; }).join('')}</tbody></table></div></details>`;
      }
      return h;
    }).join('');
    return `<div class="card">${pollHead(p)}<div class="card-body">${pollInfo(p)}${blocks}</div></div>`;
  }
  function bindAnswer(root) {
    root.querySelectorAll('form.pl-form[data-poll]').forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = formValue(f); if (!v) return;
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        check(await Store.sb.rpc('poll_answer', { p_poll: f.dataset.poll, p_grade: Number(f.dataset.g), p_room: Number(f.dataset.r), p_choice: v.choice, p_ack: v.ack }));
        toast(`ส่งแบบสำรวจห้อง ม.${f.dataset.g}/${f.dataset.r} แล้ว`);
        await load(); App.render();
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
    }));
  }

  // ---- summary (admin, grade heads, executive) ----
  const tbl = (head, rows) => `<div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
  function roomPart(p) {
    const s = roomSummary(p, answers, Store.activeStudents()), ch = p.choices || [], tones = ['', 'green', 'amber', 'red'];
    const cards = `<div class="grid g5">${Apps.stat('school', 'ห้องที่ทำสำรวจแล้ว', `${s.roomsDone} / ${s.rooms}`, 'ห้อง', 'blue', `นักเรียน ${s.studsDone} จาก ${s.studs} คน`)}
      ${ch.map((c, i) => Apps.stat('users', `${i + 1}. ${c.label}`, s.byChoice[c.id], 'คน', tones[i % 4], `${s.byChoice[c.id + '#']} ห้อง`)).join('')}
      ${Apps.stat('clock', 'ห้องที่ยังไม่ตอบ', s.byChoice._none, 'คน', 'red', `${s.byChoice['_none#']} ห้อง`)}</div>`;
    const cell = (r, k) => `<td>${r[k]}<span class="muted small"> · ${r[k + '#']} ห้อง</span></td>`;
    const grades = Object.keys(s.byGrade).sort((a, b) => a - b);
    return `<h4>${icon('school', 'i16')} สรุปตามห้อง (นับนักเรียนทั้งห้องตามที่ครูที่ปรึกษาเลือก)</h4>${cards}
      ${tbl(['ระดับชั้น', 'ทำสำรวจแล้ว', ...ch.map((c, i) => `${i + 1}. ${esc(c.label)} (คน)`), 'ยังไม่ตอบ (คน)', 'นักเรียนทั้งหมด'],
        grades.map((g) => { const r = s.byGrade[g]; return `<tr><td>ม.${g}</td><td>${r.done} / ${r.rooms} ห้อง</td>${ch.map((c) => cell(r, c.id)).join('')}${cell(r, '_none')}<td>${r.studs}</td></tr>`; })
          .concat([`<tr><th>รวม</th><th>${s.roomsDone} / ${s.rooms} ห้อง</th>${ch.map((c) => `<th>${s.byChoice[c.id]}</th>`).join('')}<th>${s.byChoice._none}</th><th>${s.studs}</th></tr>`]))}
      ${s.differ.length ? `<details class="pl-miss"><summary>ห้องที่ครูที่ปรึกษา 2 คนตอบไม่ตรงกัน ${s.differ.length} ห้อง (นับตามคำตอบล่าสุด)</summary>${tbl(['ห้อง', 'คำตอบ'], s.differ.map((r) => `<tr><td>ม.${r.grade}/${r.room}</td><td>${r.list.map((a) => `${esc(a.by_name || '')}: ${esc(label(p, a.choice))}`).join('<br>')}</td></tr>`))}</details>` : ''}`;
  }
  function teacherPart(p) {
    const ar = allRooms(), s = summary(p, answers, ar), ch = p.choices || [], rows = tAns(answers, p).sort((a, b) => a.grade - b.grade || a.room - b.room);
    const tr = Store.data.teacherRooms || [];
    const waiting = tr.filter((t) => !rows.some((a) => a.grade === Number(t.grade) && a.room === Number(t.room) && a.by_user === t.userId));
    const cards = `<div class="grid g5">${ch.map((c, i) => Apps.stat('user-check', `${i + 1}. ${c.label}`, s.byChoice[c.id], 'คน', ['', 'green', 'amber', 'red'][i % 4], '')).join('')}
      ${Apps.stat('clock', 'ห้องที่ยังไม่มีครูตอบ', s.missing.length, 'ห้อง', 'red', `ครูตอบแล้ว ${s.answered} คน`)}</div>`;
    const grades = Object.keys(s.byGrade).sort();
    return `<h4>${icon('users', 'i16')} คำตอบของครูที่ปรึกษา (ห้องที่มีครู 2 คน นับ 2 คำตอบ)</h4>${cards}
      ${tbl(['ระดับชั้น', ...ch.map((c, i) => `${i + 1}. ${esc(c.label)}`), 'ห้องที่ยังไม่มีครูตอบ'],
        grades.map((g) => `<tr><td>ม.${g}</td>${ch.map((c) => `<td>${s.byGrade[g][c.id]}</td>`).join('')}<td>${s.byGrade[g]._none}</td></tr>`)
          .concat([`<tr><th>รวม</th>${ch.map((c) => `<th>${s.byChoice[c.id]}</th>`).join('')}<th>${s.missing.length}</th></tr>`]))}
      ${s.missing.length ? `<details class="pl-miss"><summary>ห้องที่ยังไม่มีครูตอบ ${s.missing.length} ห้อง</summary>${tbl(['ห้อง', 'ครูที่ปรึกษา (ตามทะเบียน)'], s.missing.map((t) => `<tr><td>ม.${t.grade}/${t.room}</td><td>${esc(advisorOf(t.grade, t.room))}</td></tr>`))}</details>` : '<div class="notice success">ทุกห้องมีครูตอบแล้ว</div>'}
      ${Store.isAdmin() && waiting.length ? `<details class="pl-miss"><summary>บัญชีครูที่ปรึกษาที่ยังไม่ตอบ ${waiting.length} คน</summary>${tbl(['ห้อง', 'ครู'], waiting.sort((a, b) => a.grade - b.grade || a.room - b.room).map((t) => `<tr><td>ม.${esc(t.grade)}/${esc(t.room)}</td><td>${esc(userName(t.userId))}</td></tr>`))}</details>` : ''}
      <details class="pl-miss"><summary>คำตอบรายห้อง (${rows.length})</summary><div class="tbl-wrap"><table class="tbl"><thead><tr><th>ห้อง</th><th>ครูที่ตอบ</th><th>รายการที่เลือก</th><th>เวลา</th></tr></thead><tbody>
      ${rows.map((a) => `<tr><td>ม.${a.grade}/${a.room}</td><td>${esc(a.by_name || '')}</td><td>${esc(label(p, a.choice))}</td><td>${esc(when(a.at))}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">ยังไม่มีคำตอบ</td></tr>'}</tbody></table></div></details>`;
  }
  function studentPart(p) {
    const s = studentSummary(p, answers, Store.activeStudents()), ch = p.choices || [];
    const cards = `<div class="grid g5">${ch.map((c, i) => Apps.stat('user', `${i + 1}. ${c.label}`, s.byChoice[c.id], 'คน', ['', 'green', 'amber', 'red'][i % 4], '')).join('')}
      ${Apps.stat('clock', 'นักเรียนที่ยังไม่ตอบ', s.total - s.answered, 'คน', 'red', `ตอบแล้ว ${s.answered} จาก ${s.total} คน`)}</div>`;
    const grades = Object.keys(s.byGrade).sort();
    return `<h4>${icon('graduation-cap', 'i16')} คำตอบของนักเรียน (ตอบที่หน้านักเรียน)</h4>${cards}
      ${tbl(['ระดับชั้น', ...ch.map((c, i) => `${i + 1}. ${esc(c.label)}`), 'ยังไม่ตอบ', 'นักเรียนทั้งหมด'],
        grades.map((g) => { const r = s.byGrade[g]; return `<tr><td>ม.${g}</td>${ch.map((c) => `<td>${r[c.id]}</td>`).join('')}<td>${r._none}</td><td>${r._total}</td></tr>`; })
          .concat([`<tr><th>รวม</th>${ch.map((c) => `<th>${s.byChoice[c.id]}</th>`).join('')}<th>${s.total - s.answered}</th><th>${s.total}</th></tr>`]))}
      <details class="pl-miss"><summary>นักเรียนตอบแล้วรายห้อง</summary>${tbl(['ห้อง', 'ตอบแล้ว', 'นักเรียนทั้งหมด'], s.rooms.map((r) => `<tr><td>ม.${r.grade}/${r.room}</td><td>${r.answered}</td><td>${r.total}</td></tr>`))}</details>`;
  }
  function summaryHtml(p) {
    return `<div class="card">${pollHead(p)}<div class="card-body">
      ${p.event_date ? `<p>วันจัดกิจกรรม ${fmtDate(p.event_date)}</p>` : ''}
      <div class="form-actions" style="justify-content:flex-start"><button class="btn green" data-pl-xlsx="${esc(p.id)}">${icon('file-spreadsheet', 'i16')}ส่งออก Excel</button></div>
      ${forT(p) ? roomPart(p) + teacherPart(p) : ''}${forS(p) ? studentPart(p) : ''}</div></div>`;
  }
  async function exportXlsx(p) {
    const X = await UI.loadXlsx(), ch = p.choices || [], wb = X.utils.book_new(), add = (rows, name) => X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), name);
    if (forT(p)) {
      const ar = allRooms(), s = summary(p, answers, ar);
      const rows = [['ระดับชั้น', 'ห้อง', 'ครูที่ตอบ', 'รายการที่เลือก', 'เวลาที่ตอบ', 'รับทราบข้อกำหนด', 'ครูที่ปรึกษา (ตามทะเบียน)']];
      ar.forEach((t) => {
        const list = tAns(answers, p).filter((a) => a.grade === t.grade && a.room === t.room);
        if (!list.length) rows.push([`ม.${t.grade}`, `ม.${t.grade}/${t.room}`, '', 'ยังไม่ตอบ', '', '', advisorOf(t.grade, t.room)]);
        list.forEach((a) => rows.push([`ม.${t.grade}`, `ม.${t.grade}/${t.room}`, a.by_name || '', label(p, a.choice), when(a.at), a.ack ? 'รับทราบ' : '-', advisorOf(t.grade, t.room)]));
      });
      add(rows, 'ครู');
      const sum = [['ระดับชั้น', ...ch.map((c) => c.label), 'ห้องที่ยังไม่มีครูตอบ']];
      Object.keys(s.byGrade).sort().forEach((g) => sum.push([`ม.${g}`, ...ch.map((c) => s.byGrade[g][c.id]), s.byGrade[g]._none]));
      sum.push(['รวม', ...ch.map((c) => s.byChoice[c.id]), s.missing.length]);
      add(sum, 'สรุปครู');
      const rs = roomSummary(p, answers, Store.activeStudents());
      const rsum = [['ระดับชั้น', 'ห้องที่ทำสำรวจแล้ว', 'ห้องทั้งหมด', ...ch.flatMap((c) => [`${c.label} (คน)`, `${c.label} (ห้อง)`]), 'ยังไม่ตอบ (คน)', 'ยังไม่ตอบ (ห้อง)', 'นักเรียนทั้งหมด']];
      Object.keys(rs.byGrade).sort((a, b) => a - b).forEach((g) => { const r = rs.byGrade[g]; rsum.push([`ม.${g}`, r.done, r.rooms, ...ch.flatMap((c) => [r[c.id], r[c.id + '#']]), r._none, r['_none#'], r.studs]); });
      rsum.push(['รวม', rs.roomsDone, rs.rooms, ...ch.flatMap((c) => [rs.byChoice[c.id], rs.byChoice[c.id + '#']]), rs.byChoice._none, rs.byChoice['_none#'], rs.studs]);
      add(rsum, 'สรุปตามห้อง');
    }
    if (forS(p)) {
      const studs = Store.activeStudents().slice().sort((a, b) => a.grade - b.grade || a.room - b.room || (a.no || 0) - (b.no || 0)), s = studentSummary(p, answers, studs);
      const byId = new Map(sAns(answers, p).map((a) => [String(a.student_id), a]));
      add([['เลขประจำตัว', 'ชื่อ - สกุล', 'ห้อง', 'เลขที่', 'รายการที่เลือก', 'เวลาที่ตอบ', 'รับทราบข้อกำหนด']]
        .concat(studs.map((x) => { const a = byId.get(String(x.id)); return [x.id, UI.fullName(x), `ม.${x.grade}/${x.room}`, x.no ?? '', a ? label(p, a.choice) : 'ยังไม่ตอบ', a ? when(a.at) : '', a ? (a.ack ? 'รับทราบ' : '-') : '']; })), 'นักเรียน');
      const sum = [['ระดับชั้น', ...ch.map((c) => c.label), 'ยังไม่ตอบ', 'นักเรียนทั้งหมด']];
      Object.keys(s.byGrade).sort().forEach((g) => { const r = s.byGrade[g]; sum.push([`ม.${g}`, ...ch.map((c) => r[c.id]), r._none, r._total]); });
      sum.push(['รวม', ...ch.map((c) => s.byChoice[c.id]), s.total - s.answered, s.total]);
      add(sum, 'สรุปนักเรียน');
    }
    X.writeFile(wb, `สำรวจ-${(p.event_date || new Date().toISOString().slice(0, 10))}.xlsx`);
  }

  // ---- admin: create / edit / open / close ----
  function editDialog(p) {
    const locked = !!p && answers.some((a) => a.poll_id === p.id);
    const local = (t) => (t ? new Date(new Date(t).getTime() + 7 * 36e5).toISOString().slice(0, 16) : '');
    const aud = (p && p.audience) || 'teacher';
    dialog({ title: p ? 'แก้ไขแบบสำรวจ' : 'สร้างแบบสำรวจ', size: 'lg', submitLabel: 'บันทึก', body: `<div class="form-grid">
      <div class="field full"><label>ชื่อกิจกรรม / หัวข้อสำรวจ <span class="req">*</span></label><input class="input" name="title" maxlength="200" required value="${esc(p ? p.title : '')}"></div>
      <div class="field full"><label>ผู้ตอบแบบสำรวจ <span class="req">*</span></label><div class="pl-choices">${Object.entries(AUD).map(([k, l]) => `<label class="pl-choice"><input type="radio" name="audience" value="${k}" ${aud === k ? 'checked' : ''}> <span>${l}${k === 'teacher' ? ' (ครูที่ปรึกษาทุกคนตอบ ห้องละ 2 คนก็ตอบทั้ง 2 คน)' : k === 'student' ? ' (นักเรียนตอบที่หน้านักเรียน คนละ 1 คำตอบ)' : ''}</span></label>`).join('')}</div></div>
      <div class="field full"><label>ประกาศสำคัญ</label><textarea class="input" name="notice" rows="2" maxlength="2000">${esc(p ? p.notice || '' : '')}</textarea></div>
      <div class="field"><label>วันจัดกิจกรรม</label><input class="input" type="date" name="event_date" value="${esc(p ? p.event_date || '' : '')}"></div>
      <div class="field"><label>ปิดรับคำตอบ (ไม่ใส่ = ปิดเอง)</label><input class="input" type="datetime-local" name="closes_at" value="${esc(local(p && p.closes_at))}"></div>
      <div class="field full"><label>รายการให้เลือก (บรรทัดละ 1 รายการ, 2–10 รายการ) <span class="req">*</span></label><textarea class="input" name="choices" rows="4" ${locked ? 'readonly' : ''}>${esc(p ? p.choices.map((c) => c.label).join('\n') : '')}</textarea>${locked ? '<div class="muted small">มีผู้ตอบแล้ว แก้รายการไม่ได้</div>' : ''}</div>
      <div class="field full"><label>ข้อกำหนดที่ต้องกดรับทราบ (บรรทัดละ 1 ข้อ, ไม่ใส่ก็ได้)</label><textarea class="input" name="rules" rows="4">${esc(p ? (p.rules || []).join('\n') : '')}</textarea></div></div>`,
      onSubmit: async (fd) => {
        const lines = (k) => String(fd[k] || '').split('\n').map((x) => x.trim()).filter(Boolean);
        const labels = lines('choices'), used = new Set();
        const choices = locked ? p.choices : labels.map((l, i) => { let id = (p && p.choices[i] && p.choices[i].label === l && p.choices[i].id) || 'c' + (i + 1); while (used.has(id)) id += 'x'; used.add(id); return { id, label: l }; });
        if (choices.length < 2 || choices.length > 10) throw new Error('รายการให้เลือกต้องมี 2–10 รายการ');
        const ca = fd.closes_at;
        check(await Store.sb.rpc('poll_save', { p: { id: p ? p.id : null, title: fd.title, notice: fd.notice, event_date: fd.event_date, audience: fd.audience || 'teacher',
          closes_at: ca ? ca + ':00+07:00' : null, choices, rules: lines('rules'), status: p ? p.status : 'draft' } }));
        await load(); setTimeout(() => App.render(), 0);
      } });
  }
  async function setStatus(p, status) {
    const who = AUD[p.audience || 'teacher'];
    const text = status === 'open' ? (p.opened_at ? 'เปิดรับคำตอบอีกครั้ง?' : `เปิดแบบสำรวจนี้? ระบบจะแจ้งเตือน${who}ทุกคน`) : 'ปิดแบบสำรวจนี้? ส่ง / แก้คำตอบไม่ได้อีก (ผลยังดูได้)';
    if (!(await UI.confirm(text, { title: status === 'open' ? 'เปิดแบบสำรวจ' : 'ปิดแบบสำรวจ', ok: status === 'open' ? 'เปิด' : 'ปิด', tone: status === 'open' ? 'info' : 'warn' }))) return;
    try {
      check(await Store.sb.rpc('poll_save', { p: { ...p, status } }));
      toast(status === 'open' ? 'เปิดแบบสำรวจแล้ว' : 'ปิดแบบสำรวจแล้ว'); await load(); App.render();
    } catch (e) { toast(e.message, 'error'); }
  }
  function manageHtml() {
    const cnt = (p) => [forT(p) ? `ครู ${tAns(answers, p).length}` : '', forS(p) ? `นักเรียน ${sAns(answers, p).length}` : ''].filter(Boolean).join(' · ');
    return `<div class="page-head acts-only"><div class="actions"><button class="btn primary" data-pl-new>${icon('plus', 'i16')}สร้างแบบสำรวจ</button></div></div>
      <div class="card"><div class="card-body"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>แบบสำรวจ</th><th>ผู้ตอบ</th><th>วันจัดกิจกรรม</th><th>สถานะ</th><th>ตอบแล้ว</th><th></th></tr></thead><tbody>
      ${polls.map((p) => `<tr><td>${esc(p.title)}</td><td>${AUD[p.audience || 'teacher']}</td><td>${p.event_date ? fmtDate(p.event_date) : '-'}</td><td>${badge(p)}</td><td>${cnt(p)}</td>
        <td><div class="row-acts"><button class="btn blue sm" data-pl-edit="${esc(p.id)}">${icon('pencil', 'i16')}แก้ไข</button>
        ${p.status === 'open' ? `<button class="btn amber sm" data-pl-st="closed" data-id="${esc(p.id)}">${icon('lock', 'i16')}ปิด</button>` : `<button class="btn green sm" data-pl-st="open" data-id="${esc(p.id)}">${icon('play', 'i16')}เปิด</button>`}
        ${p.status !== 'draft' ? `<a class="btn ghost sm" href="${base}?tab=summary&poll=${esc(p.id)}">${icon('chart-bar', 'i16')}ผลสรุป</a>` : ''}</div></td></tr>`).join('') || '<tr><td colspan="6" class="muted">ยังไม่มีแบบสำรวจ</td></tr>'}
      </tbody></table></div><p class="muted small">แบบสำรวจไม่ลบ ปิดแล้วเก็บเป็นประวัติ · เมนู "สำรวจ" ขึ้นให้ครูเห็นเฉพาะตอนมีแบบสำรวจเปิดอยู่ · นักเรียนเห็นแบบสำรวจที่หน้านักเรียน</p></div></div>`;
  }

  const tabsBar = (tabs, cur) => `<div class="tabs no-print">${tabs.map(([k, l]) => `<button data-action="go" data-href="${base}?tab=${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const app = {
    id: 'poll', name: 'สำรวจ', short: 'สำรวจ', icon: 'clipboard-list', rule: '', staffOnly: true, show,
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report: () => null,
    page(q) {
      if (!loaded) return { title: this.name, html: `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`, after: () => load().then(() => App.render()).catch((e) => toast(e.message, 'error')) };
      const sum = Store.readsAll(), admin = Store.isAdmin();
      // user, 8 Dec 2026: จัดการแบบสำรวจ first (and the admin's default tab)
      const tabs = [...(admin ? [['manage', 'จัดการแบบสำรวจ']] : []), ['answer', `ตอบแบบสำรวจ${forMe().length ? ` (${forMe().length})` : ''}`], ...(sum ? [['summary', 'ผลสรุป']] : [])];
      const tab = tabs.some(([k]) => k === q.tab) ? q.tab : admin ? 'manage' : (rooms().length || !sum ? 'answer' : 'summary');
      let html;
      if (tab === 'answer') html = open().map(answerCard).join('') || `<div class="card">${empty('ตอนนี้ไม่มีแบบสำรวจที่เปิดอยู่', 'clipboard-list')}</div>`;
      else if (tab === 'summary') {
        const list = polls.filter((p) => p.status !== 'draft'), p = list.find((x) => x.id === q.poll) || list[0];
        html = p ? `${list.length > 1 ? `<div class="toolbar"><select class="input" id="pl-pick">${list.map((x) => `<option value="${esc(x.id)}" ${x === p ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></div>` : ''}${summaryHtml(p)}`
          : `<div class="card">${empty('ยังไม่มีแบบสำรวจที่เปิดใช้', 'chart-bar')}</div>`;
      } else html = manageHtml();
      return { title: this.name, html: tabsBar(tabs, tab) + html,
        after: () => {
          const root = document.getElementById('content');
          bindAnswer(root);
          const pick = root.querySelector('#pl-pick'); if (pick) pick.addEventListener('change', () => { location.hash = `${base}?tab=summary&poll=${pick.value}`; });
          root.querySelectorAll('[data-pl-xlsx]').forEach((b) => b.addEventListener('click', () => exportXlsx(polls.find((x) => x.id === b.dataset.plXlsx)).catch((e) => toast(e.message, 'error'))));
          const nb = root.querySelector('[data-pl-new]'); if (nb) nb.addEventListener('click', () => editDialog(null));
          root.querySelectorAll('[data-pl-edit]').forEach((b) => b.addEventListener('click', () => editDialog(polls.find((x) => x.id === b.dataset.plEdit))));
          root.querySelectorAll('[data-pl-st]').forEach((b) => b.addEventListener('click', () => setStatus(polls.find((x) => x.id === b.dataset.id), b.dataset.plSt)));
        } };
    },
  };
  window.PollApp = { load, forMe, show, formHtml, formValue, loaded: () => loaded, _test: { summary, studentSummary, roomSummary, set: (p, a) => { polls = p; answers = a; loaded = true; } } };
  Apps.all.push(app);
})();
