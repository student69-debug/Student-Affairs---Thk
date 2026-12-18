/* แอป "ตรวจระเบียบวินัย" (3 Dec 2026, teachers' request via the user)
   · ครูที่ปรึกษาตรวจห้องของตัวเอง แต่ละหัวข้อ "ผ่าน / ไม่ผ่าน" เลือกเดือน → วันที่ตรวจ → ตาราง 1 ห้องต่อ 1 วัน (discipline_save)
   · ส่งแล้วหัวหน้าระดับ / รองหัวหน้าระดับของระดับนั้นเลือก ตักเตือน / ตัดคะแนน ให้คนที่ไม่ผ่าน (discipline_review)
   · ไม่มีการหักคะแนนพฤติกรรม ("ตัดคะแนน" เป็นผลที่บันทึกไว้เท่านั้น)
   · ครูแก้ได้ภายใน 60 วัน แม้หัวหน้าระดับยืนยันแล้ว (ส่งกลับไปให้ตรวจสอบใหม่, 3 Dec 2026)
   · โหลดเฉพาะเดือนที่เลือก: ตอนเข้าระบบมีเดือนนี้ + ที่รอหัวหน้าระดับ เดือนอื่น / ช่วงวันที่ / นักเรียนรายคน โหลดเมื่อเปิด (Store.ensureDiscipline) */
(function () {
  const { esc, fmtDate, icon, fullName, empty, dialog, toast } = UI;
  const D = () => Store.data;
  const all = () => (D().discipline || []).filter((c) => c.status); // rows of the new kind only
  const TOPICS = [['hair', 'ทรงผม/สีผม'], ['uniform', 'เครื่องแบบนักเรียน'], ['lanyard', 'สายคล้องบัตร'], ['card', 'บัตรนักเรียน'], ['bow', 'โบว์นักเรียน'], ['nails', 'เล็บ'], ['jewelry', 'เครื่องประดับ'], ['bag', 'กระเป๋านักเรียน']];
  const TL = Object.fromEntries(TOPICS);
  // โบว์นักเรียน is for girls only (user, 11 Dec 2026): no cell for boys (title ด.ช. / นาย), so "ผ่านทั้งหมด" never marks it either
  const noBow = (s, k) => k === 'bow' && window.Pages && Pages.sexOf(s) === 'm';
  const label = (k) => TL[k] || k;
  const RES = { pass: ['ผ่าน', 'b-success'], fail: ['ไม่ผ่าน', 'b-danger'] };
  const DEC = { warn: ['ตักเตือน', 'b-warning'], deduct: ['ตัดคะแนน', 'b-danger'] };
  const STATUS = { draft: ['กำลังตรวจ (ยังไม่ส่ง)', 'b-info'], submitted: ['รอหัวหน้าระดับ', 'b-warning'], reviewed: ['ตรวจสอบแล้ว', 'b-success'] };
  const badge = ([l, c]) => `<span class="badge ${c}">${esc(l)}</span>`;
  const room = (x) => `ม.${x.grade}/${x.room}`;
  const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
  const thisMonth = () => today().slice(0, 7);
  const monthEnd = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
  // user, 16 Dec 2026: the chosen month is remembered in this tab (other tabs / after an action / reload); the side menu, sign-out or closing the app forget it
  const MKEY = 'sa-dc-month', okM = (m) => /^\d{4}-\d{2}$/.test(m || '');
  const monthOf = (q) => {
    if (okM(q.month)) { try { sessionStorage.setItem(MKEY, q.month); } catch (e) { /* */ } return q.month; }
    let m = null; try { m = sessionStorage.getItem(MKEY); } catch (e) { /* */ }
    return okM(m) && m <= thisMonth() ? m : thisMonth();
  };
  const mName = (m) => new Date(m + '-15').toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
  const lastMonths = () => { const [y, m] = thisMonth().split('-').map(Number); return Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(y, m - 1 - i, 1)); return d.toISOString().slice(0, 7); }); };
  // the days a list shows: the search's from / to, else the chosen month
  const rangeOf = (q) => (q.from || q.to ? [q.from || '2000-01-01', q.to || today()] : [monthOf(q) + '-01', monthEnd(monthOf(q))]);
  const byDay = (a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0);
  // one student's row: nothing marked = not checked, any fail = failed, else passed
  const stateOf = (r) => { const v = Object.values((r && r.r) || {}); return !v.length ? '' : v.includes('fail') ? 'fail' : 'pass'; };
  const decOf = (c, sid) => ((c.decisions || []).find((d) => d.student_id === sid) || {}).decision || '';
  const failed = (c) => (c.status === 'draft' ? [] : c.results || []).filter((r) => stateOf(r) === 'fail').map((r) => ({ studentId: r.student_id, topics: Object.keys(r.r).filter((k) => r.r[k] === 'fail'), note: r.note || '', decision: decOf(c, r.student_id), check: c, day: c.day, at: c.at, term: c.term }));
  const roomStudents = (c) => {
    const st = Store.discStudents().filter((s) => s.grade === Number(c.grade) && s.room === Number(c.room));
    (c.results || []).forEach((r) => { const s = Store.student(r.student_id); if (s && !st.includes(s)) st.push(s); }); // left the room since
    return st.sort((a, b) => a.no - b.no);
  };
  function counts(c, st = roomStudents(c)) {
    const m = new Map((c.results || []).map((r) => [r.student_id, stateOf(r)]));
    const n = { pass: 0, fail: 0, none: 0, total: st.length };
    st.forEach((s) => { n[m.get(s.id) || 'none']++; });
    return n;
  }
  // students the teacher left unmarked = not at school that day (user, 3 Dec 2026); the grade head is told who
  const absentOf = (c, st = roomStudents(c)) => { const m = new Map((c.results || []).map((r) => [r.student_id, r])); return st.filter((s) => !stateOf(m.get(s.id))).map((s) => ({ s, note: (m.get(s.id) || {}).note || '' })); };
  const sumHtml = (n) => `ผ่าน <b>${n.pass}</b> คน · ไม่ผ่าน <b>${n.fail}</b> คน · ไม่มาเรียน / ขาดเรียน <b>${n.none}</b> คน · รวม <b>${n.total}</b> คน`;
  // the database lets whoever may check the room save it again within 60 days, also after the head confirmed (discipline_save)
  const editable = (grade, rm, day) => rooms().some(([g, r]) => g === Number(grade) && r === Number(rm)) && day >= new Date(Date.parse(today()) - 60 * 864e5).toISOString().slice(0, 10) && day <= today();
  const canDel = (x) => Store.isAdmin() || x.byUser === Store.user().id;
  // grade heads / deputies of the check's grade and admins decide (discipline_review checks the same)
  const canReview = (x) => !!x.status && x.status !== 'draft' && (Store.isAdmin() || (Store.headRole() && Store.myGrades().includes(Number(x.grade))) || Store.discOk('disc_review', x.grade));
  // rooms this person may inspect: homeroom teachers their own rooms, everyone else every room
  function rooms() {
    const own = Store.myRooms().map((t) => [Number(t.grade), Number(t.room)]);
    const set = new Map();
    own.forEach(([g, r]) => set.set(g * 100 + r, [g, r]));
    if (Store.user().role === 'teacher') { // + rooms of the grades the admin opened with the ผู้ตรวจระเบียบ switch
      if (!Store.discOk('disc_check')) return own;
      Store.discStudents().forEach((s) => { if (Store.discOk('disc_check', s.grade)) set.set(s.grade * 100 + s.room, [s.grade, s.room]); });
      return [...set.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    }
    Store.activeStudents().forEach((s) => set.set(s.grade * 100 + s.room, [s.grade, s.room]));
    return [...set.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  }
  const topicsText = (l) => l.map(label).join(', ');

  const app = {
    id: 'discipline', name: 'ตรวจระเบียบวินัย', short: 'ตรวจระเบียบ', icon: 'shirt', rule: 'rule-red',
    TOPICS, stateOf, counts, absentOf, noBow,
    // data the page needs that is not loaded yet (main.js render waits for it); null = draw now
    need(q) {
      if (q.sid) return Store.ensureDiscipline('s:' + q.sid, null, null, q.sid);
      if (q.tab === 'review' || q.tab === 'trash') return null;
      const [from, to] = rangeOf(q);
      if (!q.from && !q.to && monthOf(q) === thisMonth()) return null; // at sign-in
      return Store.ensureDiscipline(q.from || q.to ? `r:${from}:${to}` : 'm:' + monthOf(q), from, to);
    },
    list(sid) { return all().flatMap(failed).filter((f) => f.studentId === sid).sort(byDay); },
    forMe() { return all().filter((c) => c.status === 'submitted' && canReview(c)); },
    summary(sid) {
      const l = this.list(sid).filter((f) => f.term === Store.termKey());
      return { big: `${l.length}<small> ครั้ง</small>`, label: 'ไม่ผ่านตรวจระเบียบ ภาคเรียนนี้', badge: '',
        rows: [['ตักเตือน / ตัดคะแนน', `${l.filter((f) => f.decision === 'warn').length} / ${l.filter((f) => f.decision === 'deduct').length}`], ['ล่าสุด', l[0] ? fmtDate(l[0].day) : '—']] };
    },
    events(sid) {
      return this.list(sid).map((f) => ({ app: 'discipline', at: f.at, studentId: f.studentId, by: f.check.by, dot: 'behavior', ic: 'shirt',
        title: `ไม่ผ่านตรวจระเบียบ · ${esc(topicsText(f.topics))}`, note: `${room(f.check)}${f.decision ? ' · หัวหน้าระดับ: ' + DEC[f.decision][0] : ' · รอหัวหน้าระดับ'}` }));
    },
    studentTab(sid) {
      const l = this.list(sid);
      return l.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่ตรวจ</th><th>ไม่ผ่าน</th><th>หมายเหตุ</th><th>หัวหน้าระดับ/รอง</th><th>ผู้ตรวจ</th><th class="no-print"></th></tr></thead><tbody>
        ${l.map((f) => `<tr><td>${fmtDate(f.day)}</td><td>${esc(topicsText(f.topics))}</td><td>${esc(f.note)}</td><td>${f.decision ? badge(DEC[f.decision]) : badge(STATUS.submitted)}</td><td>${esc(f.check.by)}</td><td class="no-print">${Apps.reportBtn('discipline', 'check', f.check.id)}</td></tr>`).join('')}</tbody></table></div>`
        : empty('ไม่พบการไม่ผ่านตรวจระเบียบ', 'shirt');
    },
    report(kind, id) {
      const c = all().find((x) => x.id === id);
      if (!c) return null;
      const st = roomStudents(c), m = new Map((c.results || []).map((r) => [r.student_id, r])), its = c.items || [], n = counts(c, st);
      const extra = `<div class="dc-rp-sec"><h3>ผลการตรวจ</h3><div class="dc-rp-wrap"><table class="rp-kv rp-grid dc-rp"><colgroup><col style="width:5%"><col style="width:21%">${its.map(() => '<col>').join('')}<col style="width:9%"><col style="width:9%"></colgroup><thead><tr><th>เลขที่</th><th>นักเรียน</th>${its.map((k) => `<th>${esc(label(k))}</th>`).join('')}<th>หมายเหตุ</th><th>หัวหน้าระดับ/รอง</th></tr></thead><tbody>
        ${st.map((s) => { const r = m.get(s.id) || {}, d = decOf(c, s.id);
          return `<tr><td>${esc(s.no)}</td><td>${esc(fullName(s))}</td>${its.map((k) => `<td>${r.r && r.r[k] ? esc(RES[r.r[k]][0]) : '—'}</td>`).join('')}<td>${esc(r.note || '')}</td><td>${d ? esc(DEC[d][0]) : ''}</td></tr>`; }).join('')}</tbody></table></div></div>`;
      const head = st[0];
      return { title: `รายงานผลการตรวจระเบียบวินัย ${room(c)}`, studentId: head ? head.id : '', by: c.by, extra,
        rows: [['วันที่ตรวจ', fmtDate(c.day)], ['ห้อง', room(c)], ['ภาคเรียน', esc(c.term)], ['หัวข้อที่ตรวจ', esc(topicsText(its))], ['สรุป', sumHtml(n)],
          ['สถานะ', esc(STATUS[c.status][0])], ['หมายเหตุ', esc(c.note)], ['ผู้ตรวจ', esc(c.by)], ['ผู้ตรวจสอบ', c.reviewedName ? `${esc(c.reviewedName)} ${fmtDate(c.reviewedAt, true)}` : '']],
        signs: [[c.by, 'ครูที่ปรึกษา / ผู้ตรวจ'], [c.reviewedName || '', 'หัวหน้าระดับ / รองหัวหน้าระดับ']] };
    },

    // the check of one room on one day: new, or the saved one (read-only once the grade head confirmed)
    openCheck(grade, rm, day = today()) {
      grade = Number(grade); rm = Number(rm);
      if (!grade) { const r = rooms()[0]; if (!r) { toast('บัญชีของคุณยังไม่มีห้องที่ปรึกษา — ตรวจได้เฉพาะห้องที่ปรึกษา'); return; } [grade, rm] = r; }
      if (!rooms().some(([g, r]) => g === grade && r === rm) && !all().some((x) => x.grade === grade && x.room === rm && x.day === day)) { toast('ตรวจได้เฉพาะห้องที่ปรึกษาของคุณ'); return; }
      const c = all().find((x) => x.grade === grade && x.room === rm && x.day === day) || null;
      const ro = !editable(grade, rm, day);
      const again = !ro && c && c.status === 'reviewed'; // edit after the head confirmed → back to the head
      // two homeroom teachers check together (user, 4 Dec 2026): until it is sent, every tap is saved at once and the other screen follows live
      const live = !ro && (!c || c.status === 'draft');
      const base = c || { grade, room: rm, day, items: TOPICS.map((t) => t[0]), results: [], decisions: [] };
      const old = new Map((base.results || []).map((r) => [r.student_id, r]));
      const st = roomStudents(base);
      const d = dialog({ title: `ตรวจระเบียบวินัย ${room(base)} · ${fmtDate(day)}`, size: 'lg', accent: true, undo: false, // own per-cell undo
        submitLabel: again ? 'บันทึกและส่งให้หัวหน้าระดับตรวจสอบใหม่' : c && !live ? 'บันทึกและส่งให้หัวหน้าระดับ' : 'ส่งให้หัวหน้าระดับ', submitClass: 'accent', cancelLabel: ro ? 'ปิด' : 'ยกเลิก',
        body: `<div class="form-grid">
          ${c ? `<div class="field full"><div class="notice">${icon('info', 'i16')}<span>${badge(STATUS[c.status])} ตรวจโดย ${esc(c.by)}${c.editedAt ? ` · แก้ไขล่าสุด ${esc(c.editedName)} ${fmtDate(c.editedAt, true)}` : ''}${c.reviewedName ? ` · หัวหน้าระดับ ${esc(c.reviewedName)} ${fmtDate(c.reviewedAt, true)}` : ''}${again ? '<br>แก้ไขได้ — บันทึกแล้วผลจะกลับไปให้หัวหน้าระดับตรวจสอบใหม่ (คนที่ยังไม่ผ่านคงผลเดิมไว้)' : ''}${ro ? '<br>ดูอย่างเดียว (แก้ได้เฉพาะห้องที่ดูแล ภายใน 60 วัน)' : ''}</span></div></div>` : ''}
          ${live ? `<div class="field full"><div class="notice success" id="dc-live">${icon('radio', 'i16')}<span>ตรวจพร้อมกันได้ — ทุกช่องที่กดบันทึกทันที ครูที่ปรึกษาอีกคนที่เปิดห้องนี้วันเดียวกันจะเห็นทันที เมื่อตรวจครบกด "ส่งให้หัวหน้าระดับ" <b class="dc-live-st">กำลังเชื่อมต่อ…</b></span></div></div>` : ''}
          <div class="field full"><label>หัวข้อการตรวจระเบียบ</label><div class="checks dc-topics">${TOPICS.map(([k, l]) => `<label><input type="checkbox" name="it" value="${k}" ${(base.items || []).includes(k) ? 'checked' : ''} ${ro ? 'disabled' : ''}> ${esc(l)}</label>`).join('')}</div></div>
          <div class="field full"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:space-between"><label style="margin:0">ผลการตรวจ <span class="muted small">กดช่อง: — → ผ่าน → ไม่ผ่าน</span></label>${ro ? '' : `<span style="display:flex;gap:6px;flex-wrap:wrap"><button type="button" class="btn sm" id="dc-allpass">${icon('check-check', 'i16')}ผ่านทั้งหมด</button><button type="button" class="btn sm ghost" id="dc-undo" disabled aria-live="polite">${icon('undo-2', 'i16')}ย้อนกลับ <span class="dc-undo-n">(0)</span></button><button type="button" class="btn sm ghost" id="dc-clear">${icon('rotate-ccw', 'i16')}ยกเลิกทั้งหมด</button></span>`}</div>
            <div id="dc-grid" class="tbl-wrap"></div><div class="notice" id="dc-sum" style="margin-top:8px"></div></div>
          <div class="field full"><label>หมายเหตุ (ทั้งห้อง)</label><textarea class="textarea" name="note" maxlength="2000" style="min-height:48px" ${ro ? 'disabled' : ''}>${esc(base.note || '')}</textarea></div></div>`,
        onSubmit: ro ? undefined : async (v, form) => {
          const it = TOPICS.map((t) => t[0]).filter((k) => form.querySelector(`[name=it][value=${k}]`).checked);
          if (!it.length) { toast('เลือกหัวข้อการตรวจอย่างน้อย 1 หัวข้อ'); return false; }
          const res = collect(form, it);
          const n = counts({ ...base, results: res }, st);
          if (!n.pass && !n.fail) { toast('ยังไม่ได้ตรวจนักเรียนเลย'); return false; }
          const ab = absentOf({ ...base, results: res }, st);
          const abText = ab.length ? `\n\nนักเรียนที่ไม่ได้ตรวจ ${ab.length} คน จะแจ้งหัวหน้าระดับว่า "ไม่มาเรียน / ขาดเรียน":\n${ab.slice(0, 12).map((a) => `${a.s.no}. ${fullName(a.s)}`).join('\n')}${ab.length > 12 ? `\nและอีก ${ab.length - 12} คน` : ''}` : '';
          if (!(await UI.confirm(sumHtml(n).replace(/<\/?b>/g, '') + abText, { title: again ? `แก้ผลตรวจ ${room(base)} และส่งให้หัวหน้าระดับตรวจสอบใหม่?` : `ส่งผลตรวจ ${room(base)} ให้หัวหน้าระดับ?`, ok: 'ส่งผลตรวจ', tone: ab.length ? 'warn' : 'info' }))) return false;
          await Store.saveDiscipline({ grade, room: rm, day, items: it, results: res, note: v.note.trim(), seen: c && !live ? c.updatedAt : undefined });
          toast(`ส่งผลตรวจ ${room(base)} แล้ว · รอหัวหน้าระดับตรวจสอบ`);
          App.render();
        } });
      const form = d.form;
      // results from the grid: only students with a mark or a note; marks only for ticked topics
      function collect(f, it) {
        return st.map((s) => {
          const r = {};
          f.querySelectorAll(`.dc-cell[data-f="${CSS.escape(s.id)}"]`).forEach((b) => { if (b.dataset.v && it.includes(b.dataset.t)) r[b.dataset.t] = b.dataset.v; });
          const note = ((f.querySelector(`.dc-note[data-f="${CSS.escape(s.id)}"]`) || {}).value || '').trim();
          return { student_id: s.id, r, note };
        }).filter((x) => Object.keys(x.r).length || x.note);
      }
      // undo, one step per tap / ผ่านทั้งหมด / ยกเลิกทั้งหมด (user, 15 Dec 2026). Steps hold plain {s, t, from, to} strings, not
      // buttons (draw() rebuilds them), capped at UNDO_MAX, and die with the dialog.
      const UNDO_MAX = 20, hist = [];
      let locked = false;
      const undoUi = () => { const u = form.querySelector('#dc-undo'); if (!u) return; u.disabled = locked || !hist.length; u.querySelector('.dc-undo-n').textContent = `(${hist.length})`; u.title = hist.length ? `ย้อนกลับได้อีก ${hist.length} ครั้ง` : 'ไม่มีขั้นให้ย้อนกลับ'; };
      const remember = (bs, from) => { if (!bs.length) return; hist.push(bs.map((b, i) => ({ s: b.dataset.f, t: b.dataset.t, from: from[i], to: b.dataset.v || '' }))); if (hist.length > UNDO_MAX) hist.shift(); undoUi(); };
      const undo = () => {
        const step = hist.pop(); if (!step) return;
        const back = [];
        let skip = 0;
        step.forEach((x) => {
          const b = form.querySelector(`.dc-cell[data-f="${CSS.escape(x.s)}"][data-t="${CSS.escape(x.t)}"]`);
          if (!b) return; // topic unticked since: nothing on screen to restore
          if ((b.dataset.v || '') !== x.to) { skip++; return; } // changed since (the other teacher): never overwrite it
          setCell(b, x.from); back.push(b);
        });
        sum(); undoUi();
        if (live) sendCells(back);
        if (skip) toast(back.length ? `ย้อนกลับแล้ว ${back.length} ช่อง · ข้าม ${skip} ช่องที่ครูอีกคนเปลี่ยนภายหลัง` : 'ไม่ย้อน: ช่องนี้ครูอีกคนเปลี่ยนภายหลังแล้ว', 'info');
      };
      const setCell = (b, v) => { b.dataset.v = v; b.className = 'dc-cell' + (v ? ' ' + v : ''); b.textContent = v ? RES[v][0] : '—'; };
      const ticked = () => TOPICS.map((t) => t[0]).filter((k) => form.querySelector(`[name=it][value=${k}]`).checked);
      const sum = () => { form.querySelector('#dc-sum').innerHTML = `${icon('list-checks', 'i16')}<span>${sumHtml(counts({ ...base, results: collect(form, ticked()) }, st))}</span>`; };
      const draw = () => {
        const keep = form.querySelector('.dc-grid') ? collect(form, TOPICS.map((t) => t[0])) : null; // marks made before a topic was (un)ticked
        const now = keep ? new Map(keep.map((r) => [r.student_id, r])) : old;
        const it = ticked();
        form.querySelector('#dc-grid').innerHTML = st.length ? `<table class="tbl dc-grid" data-no-page><thead><tr><th>เลขที่</th><th>ชื่อ</th>${it.map((k) => `<th>${esc(label(k))}</th>`).join('')}<th>หมายเหตุ</th><th>หัวหน้าระดับ/รอง</th></tr></thead><tbody>
          ${st.map((s) => { const dd = decOf(base, s.id);
            return `<tr><td class="num">${esc(s.no)}</td><td><span class="dc-no">${esc(s.no)}.</span> ${esc(fullName(s))}</td>${it.map((k) => noBow(s, k) ? '<td class="dc-na" aria-label="ไม่ต้องตรวจ"><span class="muted">·</span></td>' : `<td data-l="${esc(label(k))}"><button type="button" class="dc-cell" data-f="${esc(s.id)}" data-t="${k}" aria-label="${esc(fullName(s))} ${esc(label(k))}" ${ro ? 'disabled' : ''}>—</button></td>`).join('')}
              <td class="dc-notec"><input class="input dc-note" placeholder="หมายเหตุ" data-f="${esc(s.id)}" maxlength="300" ${ro ? 'disabled' : ''}></td><td>${dd ? badge(DEC[dd]) : ''}</td></tr>`; }).join('')}</tbody></table>`
          : empty('ไม่พบนักเรียนในห้องนี้', 'users');
        st.forEach((s) => {
          const r = now.get(s.id); if (!r) return;
          form.querySelectorAll(`.dc-cell[data-f="${CSS.escape(s.id)}"]`).forEach((b) => { const v = (r.r || {})[b.dataset.t]; if (v) setCell(b, v); });
          const ni = form.querySelector(`.dc-note[data-f="${CSS.escape(s.id)}"]`); if (ni) ni.value = r.note || '';
        });
        sum();
      };
      form.addEventListener('click', (e) => {
        const b = e.target.closest('.dc-cell');
        if (b && !ro) { const o = ['', 'pass', 'fail'], was = b.dataset.v || ''; setCell(b, o[(o.indexOf(was) + 1) % 3]); remember([b], [was]); sum(); if (live) sendCells([b]); return; }
        if (e.target.closest('#dc-undo')) { undo(); return; }
        // undo: every cell back to — (notes stay), user 3 Dec 2026
        if (e.target.closest('#dc-clear')) {
          const clear = () => { const had = [...form.querySelectorAll('.dc-cell')].filter((x) => x.dataset.v), was = had.map((x) => x.dataset.v); had.forEach((x) => setCell(x, '')); remember(had, was); sum(); if (live) sendCells(had); };
          if (![...form.querySelectorAll('.dc-cell')].some((x) => x.dataset.v)) return;
          UI.confirm('ทุกช่องจะกลับเป็น — (ไม่ได้ตรวจ = ไม่มาเรียน)\nหมายเหตุที่พิมพ์ไว้ไม่หาย', { title: 'ยกเลิกผลตรวจทั้งหมด?', ok: 'ยกเลิกทั้งหมด', cancel: 'ไม่ใช่', tone: 'warn' }).then((y) => { if (y) clear(); });
          return;
        }
        if (e.target.closest('#dc-allpass')) { const ch = [...form.querySelectorAll('.dc-cell')].filter((x) => !x.dataset.v); ch.forEach((x) => setCell(x, 'pass')); remember(ch, ch.map(() => '')); sum(); if (live) sendCells(ch); }
      });
      form.querySelectorAll('[name=it]').forEach((x) => x.addEventListener('change', () => { draw(); if (live && ticked().length) send({ items: ticked() }, []); }));
      draw();
      if (!live) return;
      /* ---- live: save each tap, follow the other teacher (Supabase Realtime, only while this dialog is open) ---- */
      const pend = new Map(), timers = new Map();
      let seq = 0, chan = null, lastId = c ? c.id : null;
      const kOf = (sid, t) => sid + '|' + t;
      const liveSt = (t) => { const x = form.querySelector('.dc-live-st'); if (x) x.textContent = t; };
      // perf (18 Dec 2026): PT409 = the check is no longer a draft (sent from another device). Lock the dialog and send nothing more:
      // the same request can never succeed (15–17 Dec 2026 one such request, retried by the server, held the CPU at 100% for 2 days)
      let stopped = false;
      const stopLive = (msg) => {
        if (stopped) return; stopped = true; locked = true;
        form.querySelectorAll('.dc-cell, .dc-note, [name=it], [name=note], #dc-allpass, #dc-clear, #dc-undo, .dialog-foot [type=submit]').forEach((x) => { x.disabled = true; });
        liveSt('· ' + msg); toast(msg, 'info');
      };
      function send(p, keys) {
        if (stopped) return;
        const my = ++seq; keys.forEach((k) => pend.set(k, my));
        Store.markDiscipline({ grade, room: rm, day, ...p })
          .then((row) => { lastId = row.id; keys.forEach((k) => { if (pend.get(k) === my) pend.delete(k); }); apply(row, false); })
          .catch((e) => { keys.forEach((k) => { if (pend.get(k) === my) pend.delete(k); }); if (e.code === 'PT409') { stopLive(e.message); return; } toast('บันทึกไม่สำเร็จ: ' + e.message, 'error'); });
      }
      function sendCells(bs) {
        if (!bs.length) return;
        for (let i = 0; i < bs.length; i += 400) { const part = bs.slice(i, i + 400); send({ cells: part.map((x) => ({ s: x.dataset.f, t: x.dataset.t, v: x.dataset.v || '' })) }, part.map((x) => kOf(x.dataset.f, x.dataset.t))); }
      }
      // the server's copy (own answer or the other teacher's change) onto the grid; cells / notes still being saved here are left alone
      function apply(row, remote) {
        if (!form.isConnected || !row) return;
        if (remote && row.status && row.status !== 'draft') {
          locked = true;
          form.querySelectorAll('.dc-cell, .dc-note, [name=it], [name=note], #dc-allpass, #dc-clear, #dc-undo, .dialog-foot [type=submit]').forEach((x) => { x.disabled = true; });
          liveSt('· ส่งให้หัวหน้าระดับแล้วจากอีกเครื่อง (ปิดหน้าต่างนี้ได้)'); toast(`ผลตรวจ ${room(base)} ถูกส่งให้หัวหน้าระดับแล้ว`, 'info'); return;
        }
        const its = Array.isArray(row.items) ? row.items : null;
        if (its && !pend.size && its.join() !== ticked().join()) { form.querySelectorAll('[name=it]').forEach((x) => { x.checked = its.includes(x.value); }); draw(); }
        const res = new Map((row.results || []).map((r) => [r.student_id, r]));
        form.querySelectorAll('.dc-cell').forEach((b) => {
          if (pend.has(kOf(b.dataset.f, b.dataset.t))) return;
          const r = res.get(b.dataset.f) || {}, v = (r.r || {})[b.dataset.t] || '', by = (r.m || {})[b.dataset.t];
          if ((b.dataset.v || '') !== v) setCell(b, v);
          b.title = by ? 'กดล่าสุดโดย ' + by : '';
        });
        form.querySelectorAll('.dc-note').forEach((i) => { if (document.activeElement === i || pend.has('n|' + i.dataset.f)) return; i.value = (res.get(i.dataset.f) || {}).note || ''; });
        const rn = form.querySelector('[name=note]');
        if (rn && document.activeElement !== rn && typeof row.note === 'string') rn.value = row.note;
        sum();
        if (remote) liveSt('· อัปเดตจากอีกเครื่อง ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
      }
      form.addEventListener('input', (e) => {
        const i = e.target.closest('.dc-note'); if (!i) return;
        const sid = i.dataset.f, k = 'n|' + sid; pend.set(k, -1);
        clearTimeout(timers.get(sid));
        timers.set(sid, setTimeout(() => send({ notes: [{ s: sid, n: i.value.trim() }] }, [k]), 700));
      });
      const rn = form.querySelector('[name=note]');
      if (rn) rn.addEventListener('change', () => send({ room_note: rn.value.trim() }, []));
      if (c) apply(c, false); // who tapped each cell (tooltips) for a draft opened again
      Store.sb.auth.getSession().then(({ data }) => {
        if (!form.isConnected) return;
        if (data && data.session) Store.sb.realtime.setAuth(data.session.access_token);
        // perf (18 Dec 2026): a private Broadcast topic per room + day instead of postgres_changes (that one kept the database
        // reading every change of the table for every listener). The ping carries only {id, status, by}; the row itself is read
        // with this teacher's own rights (RLS), at most once per 300 ms.
        let pingT = null;
        const fetchRow = (id) => { clearTimeout(pingT); pingT = setTimeout(() => Store.disciplineRow(id).then((n) => { if (n && Number(n.grade) === grade && Number(n.room) === rm) apply(n, true); }).catch(() => {}), 300); };
        chan = Store.sb.channel(`dc:${grade}:${rm}:${day}`, { config: { private: true } })
          .on('broadcast', { event: 'change' }, ({ payload: m }) => {
            if (!m || !m.id) return;
            lastId = m.id;
            if (m.status && m.status !== 'draft') { apply({ status: m.status }, true); return; }
            if (m.by && Store.profile && m.by === Store.profile.id) return; // own tap: its answer is already on the grid
            fetchRow(m.id);
          })
          .subscribe((st) => liveSt(st === 'SUBSCRIBED' ? '· เชื่อมต่อแบบสดแล้ว' : st === 'CLOSED' ? '' : '· เชื่อมต่อแบบสดไม่ได้ ยังบันทึกได้ (ปิดแล้วเปิดใหม่เพื่อดูของครูอีกคน)'));
      });
      // closing the dialog ends the live link; the list shows the draft
      const mo = new MutationObserver(() => {
        if (form.isConnected) return;
        mo.disconnect(); timers.forEach((t) => clearTimeout(t));
        if (chan) Store.sb.removeChannel(chan);
        if (lastId) Store.pull('discipline', lastId).then(() => App.render()).catch(() => {});
      });
      mo.observe(document.getElementById('dialog-root'), { childList: true });
    },

    // the grade head chooses warn / deduct for every student who failed (no points are taken)
    openReview(id) {
      const c = all().find((x) => x.id === id);
      if (!c || !canReview(c)) { toast('ตรวจสอบได้เฉพาะหัวหน้าระดับ / รองหัวหน้าระดับของระดับนี้ ผู้ตรวจสอบผลที่ผู้ดูแลตั้ง หรือผู้ดูแล'); return; }
      const fs = failed(c), n = counts(c), ab = absentOf(c);
      const rf = dialog({ title: `ตรวจสอบผลตรวจระเบียบ ${room(c)} · ${fmtDate(c.day)}`, size: 'lg', accent: true, undo: false, submitLabel: 'ยืนยันผลตรวจสอบ', submitClass: 'accent',
        body: `<div class="form-grid">
          <div class="field full"><div class="notice">${icon('info', 'i16')}<span>ตรวจโดย ${esc(c.by)} · หัวข้อ ${esc(topicsText(c.items || []))} · ${sumHtml(n)}${c.note ? `<br>หมายเหตุ: ${esc(c.note)}` : ''}<br>ไม่มีการหักคะแนนพฤติกรรม ผลที่เลือกบันทึกไว้ในแอปนี้</span></div></div>
          ${ab.length ? `<div class="field full"><label>${icon('user-x', 'i16')} ไม่มาเรียน / ขาดเรียน <span class="badge b-danger">${ab.length} คน</span> <span class="muted small">ครูที่ปรึกษาไม่ได้ตรวจ</span></label>
            <div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>เลขที่</th><th>นักเรียน</th><th>หมายเหตุจากครู</th></tr></thead><tbody>
            ${ab.map((a) => `<tr><td class="num">${esc(a.s.no)}</td><td>${Apps.sLink(a.s.id)}</td><td>${esc(a.note)}</td></tr>`).join('')}</tbody></table></div></div>` : ''}
          ${fs.length ? `<div class="field full"><label>ไม่ผ่านระเบียบ <span class="badge b-warning">${fs.length} คน</span></label><div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end"><button type="button" class="btn sm" data-all="warn">ตักเตือนทั้งหมด</button><button type="button" class="btn sm" data-all="deduct">ตัดคะแนนทั้งหมด</button><button type="button" class="btn sm ghost" data-all="clear">${icon('rotate-ccw', 'i16')}ล้างที่เลือก</button><button type="button" class="btn sm ghost" data-rv-undo disabled title="ไม่มีขั้นให้ย้อนกลับ">${icon('undo-2', 'i16')}ย้อนกลับ <span class="rv-undo-n">(0)</span></button></div>
            <div class="muted small" style="text-align:right;margin-top:4px">กดตัวเลือกที่ติ๊กไว้ซ้ำเพื่อยกเลิก</div>
            <div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>เลขที่</th><th>นักเรียน</th><th>ไม่ผ่าน</th><th>หมายเหตุ</th><th>หัวหน้าระดับ/รอง</th></tr></thead><tbody>
            ${fs.map((f) => { const s = Store.student(f.studentId);
              return `<tr><td class="num">${s ? esc(s.no) : ''}</td><td>${s ? esc(fullName(s)) : esc(f.studentId)}</td><td>${esc(topicsText(f.topics))}</td><td>${esc(f.note)}</td>
                <td style="white-space:nowrap">${Object.entries(DEC).map(([k, [l]]) => `<label style="margin-right:10px"><input type="radio" name="d-${esc(f.studentId)}" value="${k}" data-s="${esc(f.studentId)}" ${f.decision === k ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</td></tr>`; }).join('')}
            </tbody></table></div></div>` : `<div class="field full">${empty('ทุกคนผ่าน — กดยืนยันได้เลย', 'circle-check')}</div>`}</div>`,
        onSubmit: async (v, form) => {
          const dec = fs.map((f) => { const x = form.querySelector(`input[data-s="${CSS.escape(f.studentId)}"]:checked`); return x ? { student_id: f.studentId, decision: x.value } : null; });
          if (dec.includes(null)) { toast('เลือกตักเตือนหรือตัดคะแนนให้นักเรียนที่ไม่ผ่านทุกคน'); return false; }
          await Store.reviewDiscipline(c.id, { decisions: dec, seen: c.updatedAt });
          toast(`ยืนยันผลตรวจ ${room(c)} แล้ว`);
          App.render();
        } }).form;
      // tap a ticked choice again to untick it (user, 3 Dec 2026); data-was = ticked before this tap
      const radios = () => rf.querySelectorAll('input[type=radio][data-s]');
      const mark = () => radios().forEach((x) => { x.dataset.was = x.checked ? '1' : ''; });
      // undo (user, 15 Dec 2026): a step = { student: choice } before a tap / ทั้งหมด / ล้าง (read from data-was, the state before this
      // click), only when something changed; max 20; nothing is saved until ยืนยัน, so undo only changes the form
      const UNDO_MAX = 20, hist = [];
      const pick = (attr) => { const o = {}; radios().forEach((x) => { if (attr ? x.dataset.was === '1' : x.checked) o[x.dataset.s] = x.value; }); return JSON.stringify(o); };
      const undoUi = () => { const u = rf.querySelector('[data-rv-undo]'); if (!u) return; u.disabled = !hist.length; u.title = hist.length ? `ย้อนกลับได้อีก ${hist.length} ครั้ง` : 'ไม่มีขั้นให้ย้อนกลับ'; u.querySelector('.rv-undo-n').textContent = `(${hist.length})`; };
      const step = (change) => { const before = pick(true); change(); if (pick(false) !== before) { hist.push(before); if (hist.length > UNDO_MAX) hist.shift(); } mark(); undoUi(); };
      mark();
      rf.addEventListener('click', (e) => {
        const r = e.target.closest('input[type=radio][data-s]');
        if (r) { step(() => { if (r.dataset.was === '1') r.checked = false; }); return; }
        if (e.target.closest('[data-rv-undo]')) {
          const o = JSON.parse(hist.pop() || 'null'); if (!o) return;
          radios().forEach((x) => { x.checked = o[x.dataset.s] === x.value; }); mark(); undoUi(); return;
        }
        const b = e.target.closest('[data-all]');
        if (b) step(() => radios().forEach((x) => { x.checked = b.dataset.all !== 'clear' && x.value === b.dataset.all; }));
      });
    },

    checksTable(list, withRoom = true) {
      if (!list.length) return empty('ยังไม่มีผลการตรวจ', 'shirt');
      return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่ตรวจ</th>${withRoom ? '<th>ห้อง</th>' : ''}<th>หัวข้อ</th><th class="num">ผ่าน</th><th class="num">ไม่ผ่าน</th><th class="num">ขาดเรียน</th><th>สถานะ</th><th>ผู้ตรวจ</th><th class="no-print"></th></tr></thead><tbody>
        ${list.slice(0, 300).map((c) => { const n = counts(c);
          return `<tr><td>${fmtDate(c.day)}</td>${withRoom ? `<td>${room(c)}</td>` : ''}<td class="small">${esc(topicsText(c.items || []))}</td><td class="num">${n.pass}</td><td class="num">${n.fail}</td><td class="num">${n.none ? `<b style="color:var(--red-700)">${n.none}</b>` : 0}</td>
            <td>${badge(STATUS[c.status])}${c.edits && c.status === 'submitted' ? `<div class="muted small">แก้ไขโดย ${esc(c.editedName)}</div>` : ''}${c.reviewedName ? `<div class="muted small">${esc(c.reviewedName)}</div>` : ''}</td><td>${esc(c.by)}</td>
            <td style="text-align:right;white-space:nowrap" class="no-print">${editable(c.grade, c.room, c.day) ? `<button class="icon-btn" title="แก้ไขผลตรวจ" data-action="discipline-check" data-grade="${esc(c.grade)}" data-room="${esc(c.room)}" data-day="${esc(c.day)}">${icon('pencil', 'i16')}</button>` : `<button class="icon-btn" title="เปิดผลตรวจ" data-action="discipline-check" data-grade="${esc(c.grade)}" data-room="${esc(c.room)}" data-day="${esc(c.day)}">${icon('eye', 'i16')}</button>`}${canReview(c) ? `<button class="btn sm ${c.status === 'submitted' ? 'accent' : ''}" data-action="discipline-review" data-id="${esc(c.id)}">${c.status === 'submitted' ? 'ตรวจสอบ' : 'แก้ผลตรวจสอบ'}</button>` : ''}${Apps.reportBtn('discipline', 'check', c.id)}${canDel(c) ? `<button class="icon-btn" title="ลบ (เก็บไว้ 30 วัน)" data-action="discipline-del" data-id="${esc(c.id)}">${icon('trash-2', 'i16')}</button>` : ''}</td></tr>`; }).join('')}
        </tbody></table></div>${list.length > 300 ? `<div class="card-body muted small">แสดง 300 จาก ${list.length.toLocaleString()} รายการ — ใช้ตัวกรอง</div>` : ''}`;
    },
    peopleTable(list) {
      if (!list.length) return empty('ไม่พบรายการตามเงื่อนไข', 'search-x');
      return `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่ตรวจ</th><th>นักเรียน</th><th>ไม่ผ่าน</th><th>หมายเหตุ</th><th>หัวหน้าระดับ/รอง</th><th>ผู้ตรวจ</th></tr></thead><tbody>
        ${list.slice(0, 300).map((f) => `<tr><td>${fmtDate(f.day)}</td><td>${Apps.sLink(f.studentId)}</td><td>${esc(topicsText(f.topics))}</td><td>${esc(f.note)}</td><td>${f.decision ? badge(DEC[f.decision]) : badge(STATUS.submitted)}</td><td>${esc(f.check.by)}</td></tr>`).join('')}
        </tbody></table></div>`;
    },
    filter(q) {
      const [from, to] = rangeOf(q);
      const inDate = (d) => d >= from && d <= to;
      const checks = all().filter((c) => (!q.grade || String(c.grade) === String(q.grade)) && (!q.grade || !q.room || String(c.room) === String(q.room)) && inDate(c.day)).sort(byDay);
      const fs = checks.flatMap(failed).filter((f) => (!q.type || f.topics.includes(q.type)) && (!q.dec || (q.dec === 'wait' ? !f.decision : f.decision === q.dec)));
      return { checks: q.type ? checks.filter((c) => (c.items || []).includes(q.type)) : checks, fs };
    },
    page(q) {
      const base = '#/apps/discipline';
      const reviewer = Store.isAdmin() || Store.user().role === 'grade_head' || Store.discOk('disc_review');
      const tab = q.tab || (reviewer ? 'review' : 'room'); // grade heads / admins open on รอตรวจสอบ (user, 3 Dec 2026)
      const month = monthOf(q), mq = q.from || q.to ? { from: q.from, to: q.to } : { month };
      const cur = this.filter(mq), f = cur.fs, wait = this.forMe();
      const when = q.from || q.to ? 'ช่วงที่ค้นหา' : mName(month);
      const cards = `<div class="grid g4">
        ${Apps.stat('clipboard-check', 'ตรวจ ' + when, cur.checks.length, 'ครั้ง', '', `${new Set(cur.checks.map((c) => room(c))).size} ห้อง`, Apps.hashOf(base, { tab: 'room', month }))}
        ${Apps.stat('users', 'ไม่ผ่าน ' + when, new Set(f.map((x) => x.studentId)).size, 'คน', 'amber', `${f.length} รายการ`, Apps.hashOf(base, { tab: 'people', month, from: q.from, to: q.to }))}
        ${reviewer ? Apps.stat('hourglass', 'รอคุณตรวจสอบ', wait.length, 'ห้อง', 'red', 'เลือกตักเตือน / ตัดคะแนน', base + '?tab=review') : Apps.stat('hourglass', 'รอหัวหน้าระดับ', all().filter((c) => c.status === 'submitted').length, 'ครั้ง', 'amber', '', Apps.hashOf(base, { tab: 'room', month }))}
        ${Apps.stat('message-circle-warning', 'ตักเตือน / ตัดคะแนน', `${f.filter((x) => x.decision === 'warn').length} / ${f.filter((x) => x.decision === 'deduct').length}`, 'คน', '', 'ไม่หักคะแนนพฤติกรรม', Apps.hashOf(base, { tab: 'people', dec: 'deduct', month, from: q.from, to: q.to }))}</div>`;
      const search = Apps.searchCard({ id: 'discipline', title: 'ค้นหาผลตรวจระเบียบวินัย', typeLabel: 'หัวข้อ', typeHtml: '<option value="">ทุกหัวข้อ</option>' + Apps.optList(TOPICS, q.type), q });
      const bindS = () => Apps.bindSearch('discipline', (v) => Apps.hashOf(base, { tab: 'people', grade: v.grade, type: v.type, from: v.from, to: v.to }));
      const reviewTab = ['review', `รอตรวจสอบ${wait.length ? ` (${wait.length})` : ''}`];
      const tabs = Apps.tabsBar([...(reviewer ? [reviewTab] : []), ['room', 'ตรวจห้อง'], ['people', 'นักเรียนที่ไม่ผ่าน']], tab, base);
      const out = (html, after) => ({ title: this.name, html: cards + search + tabs + html, after: () => { bindS(); if (after) after(); } });
      if (tab === 'trash') return out(Apps.trashView('discipline', 'ผลตรวจระเบียบวินัย'));
      const scope = `<div class="notice">${icon('shield-check', 'i16')}<span>${Store.user().role !== 'teacher' ? 'คุณตรวจได้ทุกห้อง' : Store.discOk('disc_check') ? 'คุณตรวจได้ห้องที่ปรึกษา และทุกห้องของระดับที่ผู้ดูแลเปิดให้' : 'คุณตรวจและเห็นผลได้เฉพาะห้องที่ปรึกษา'} · ห้องละ 1 ครั้งต่อวัน · ส่งแล้วหัวหน้าระดับ / รองหัวหน้าระดับเลือกตักเตือนหรือตัดคะแนน (ไม่หักคะแนนพฤติกรรม) · แก้ไขได้ภายใน 60 วัน (กดรูปดินสอ) ถ้าหัวหน้าระดับยืนยันแล้ว ผลจะกลับไปให้ตรวจสอบใหม่</span></div>`;
      if (tab === 'review') {
        const done = all().filter((c) => c.status === 'reviewed' && canReview(c)).sort(byDay).slice(0, 50);
        return out(`<div class="card" id="dc-review"><div class="card-head"><h3>รอคุณตรวจสอบ</h3><span class="muted small">${wait.length} ห้อง</span></div>${this.checksTable(wait.sort(byDay))}</div>
          <div class="card"><div class="card-head"><h3>ตรวจสอบแล้วล่าสุด</h3></div>${this.checksTable(done)}</div>`);
      }
      const monthSel = `<select class="select" id="dc-month" aria-label="เดือน">${[...new Set([month, ...lastMonths()])].sort().reverse().map((m) => `<option value="${m}" ${m === month ? 'selected' : ''}>${esc(mName(m))}</option>`).join('')}</select>`;
      if (tab === 'people') {
        const r = this.filter(q);
        return out(`<div class="card" id="dc-people"><div class="card-body">${q.from || q.to ? `<span class="badge">${esc(fmtDate(rangeOf(q)[0]))} – ${esc(fmtDate(rangeOf(q)[1]))}</span> <a href="${Apps.hashOf(base, { tab: 'people' })}">ดูรายเดือน</a>` : monthSel}</div><div class="card-head"><h3>นักเรียนที่ไม่ผ่าน</h3><span class="muted small">${r.fs.length} รายการ · ${new Set(r.fs.map((x) => x.studentId)).size} คน${q.dec ? ' · ' + (DEC[q.dec] || ['รอหัวหน้าระดับ'])[0] : ''}${q.type ? ' · ' + esc(label(q.type)) : ''}</span></div>${this.peopleTable(r.fs.sort(byDay))}</div>`, () => {
          const m = document.getElementById('dc-month');
          if (m) m.addEventListener('change', () => { location.hash = Apps.hashOf(base, { tab: 'people', month: m.value, type: q.type, dec: q.dec, grade: q.grade, room: q.room }); });
        });
      }
      // ตรวจห้อง: month + room → the room's checks of that month by date
      const rs = rooms();
      const pick = rs.find(([g, r]) => `${g}-${r}` === q.rm) || rs[0];
      const list = pick ? all().filter((c) => c.grade === pick[0] && c.room === pick[1] && String(c.day).slice(0, 7) === month).sort(byDay) : [];
      const hasToday = pick && all().some((c) => c.grade === pick[0] && c.room === pick[1] && c.day === today());
      const html = `<div class="card" id="dc-room"><div class="card-head"><h3>ตรวจห้อง</h3>${pick ? `<button class="btn accent" data-action="discipline-check" data-grade="${pick[0]}" data-room="${pick[1]}" data-day="${today()}">${icon('clipboard-check')}${hasToday ? 'เปิดผลตรวจวันนี้' : 'ตรวจวันนี้'}</button>` : ''}</div>
        <div class="card-body"><div class="toolbar" style="flex-wrap:wrap;gap:8px">
          ${monthSel}
          ${rs.length > 1 ? `<select class="select" id="dc-rm" aria-label="ห้อง">${rs.map(([g, r]) => `<option value="${g}-${r}" ${pick && pick[0] === g && pick[1] === r ? 'selected' : ''}>ม.${g}/${r}</option>`).join('')}</select>` : pick ? `<span class="badge">ม.${pick[0]}/${pick[1]}</span>` : ''}
        </div></div>
        ${!pick ? empty('บัญชีของคุณยังไม่มีห้องที่ปรึกษา', 'users') : this.checksTable(list, false)}</div>${scope}`;
      return out(html, () => {
        const go = () => { location.hash = Apps.hashOf(base, { tab: 'room', month: document.getElementById('dc-month').value, rm: (document.getElementById('dc-rm') || {}).value || q.rm }); };
        document.getElementById('dc-month').addEventListener('change', go);
        const r = document.getElementById('dc-rm'); if (r) r.addEventListener('change', go);
      });
    },
  };
  Apps.all.push(app);
  window.DisciplineApp = app;
})();
