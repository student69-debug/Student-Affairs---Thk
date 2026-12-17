/* แอป "กิจกรรมหน้าเสาธง" (user, 11 Dec 2026) — เช็คชื่อครูเข้าร่วมกิจกรรมหน้าเสาธง
   หัวหน้าระดับ / รองหัวหน้าระดับ (และผู้ดูแล): เลือกวัน + ระดับ → มา / ไม่มา / ไปราชการ / ลา + หมายเหตุ, "ทุกคนมา", บันทึกทั้งรายการครั้งเดียว
   ครูที่ปรึกษา: ปฏิทินสีสถานะของตัวเอง รายวัน / สัปดาห์ / เดือน, กดวัน = รายชื่อทั้งระดับ (user เลือก ก)
   ทุกสิทธิ์ตรวจในฐานข้อมูล: flag_save / flag_roster (เฉพาะหัวหน้าระดับของระดับนั้น), RLS อ่านได้เฉพาะครูของระดับ
   แจ้งเตือนทั้งระดับวันละครั้ง (private.flag_notify): หลังบันทึก หรือตามเวลาที่ผู้ดูแลตั้ง (app_settings.flag_notify) */
(function () {
  const { esc, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const base = '#/apps/flag';
  const ST = { present: ['มา', 'green'], absent: ['ไม่มา', 'red'], leave: ['ลา', 'amber'], official: ['ไปราชการ', 'blue'] };
  const ORDER = ['present', 'absent', 'official', 'leave'];
  const RANK = { absent: 0, leave: 1, official: 2, present: 3 }; // day list: people not present first
  const DOW = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.'];
  const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // Bangkok
  const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const dow = (d) => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = Monday
  const thDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const thMonth = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const me = () => (Store.user() || {}).id;
  // check window (user, 11 Dec 2026): saving only today 08:00–08:55 Bangkok; a weekday no grade checked in it = school holiday
  const hm = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(11, 16);
  const winOpen = () => dow(today()) < 5 && hm() >= '08:00' && hm() <= '08:55';
  const closed = (d) => d < today() || (d === today() && hm() > '08:55');
  const openDays = new Set(); // days any grade checked (rpc flag_days: dates only)
  // user, 16 Dec 2026: on a grade's calendar a closed weekday that GRADE did not check = holiday (g given); without g = no grade checked
  const holiday = (d, g) => dow(d) < 5 && closed(d) && (g ? !checks.some((c) => c.day === d && String(c.grade) === String(g)) : !openDays.has(d) && !checks.some((c) => c.day === d));

  let checks = [];            // rows the person may read (RLS), of the loaded months
  const loadedMonths = new Set();
  const rosters = new Map();  // grade → [{u, n, head}]
  let busy = null;

  const writer = () => Store.isAdmin() || (Store.user().role === 'grade_head' && Store.myGrades().length > 0);
  const writeGrades = () => (Store.isAdmin() ? [1, 2, 3, 4, 5, 6] : Store.myGrades().map(Number));
  const viewGrades = () => (Store.readsAll() ? [1, 2, 3, 4, 5, 6] : [...new Set([...Store.myGrades().map(Number), ...Store.myRooms().map((t) => Number(t.grade))])].sort());
  const show = () => Store.isAdmin() || viewGrades().length > 0;
  // the bell (user, 11 Dec 2026: "กระดิ่งเตือนหัวหน้าระดับว่ายังไม่ได้เช็คชื่อ"): own grades not checked today, Mon–Fri, grade heads only
  // (admins are not reminded for six grades). Gone after 08:55 (no saving after; the day may be a holiday)
  let doneToday = null; // grades with a check today (null = not loaded)
  async function loadToday() {
    if (Store.user().role !== 'grade_head' || !Store.myGrades().length) return;
    const rows = check(await Store.sb.from('flag_checks').select('grade').eq('day', today())) || [];
    doneToday = { day: today(), grades: new Set(rows.map((x) => Number(x.grade))) };
  }
  const forMe = () => {
    if (!doneToday || doneToday.day !== today() || dow(today()) > 4 || hm() > '08:55' || Store.user().role !== 'grade_head') return [];
    return Store.myGrades().map(Number).filter((g) => !doneToday.grades.has(g));
  };

  // heads / deputies = what ทะเบียนครู says now (role grade_head + the grade), read live (user, 17 Dec 2026);
  // null (not loaded / failed) = the mark flag_save stamped on the day
  let heads = null;
  const isHead = (e, g) => (heads ? !!e.u && (heads[g] || heads[String(g)] || []).includes(e.u) : !!e.h);
  // one month of checks (the calendar and the check form read from here); a save reloads its month
  async function loadMonth(m, force) {
    if (!force && loadedMonths.has(m)) return;
    const from = m + '-01', to = addDays(addDays(from, 32).slice(0, 7) + '-01', -1);
    const [rows, days] = await Promise.all([
      Store.sb.from('flag_checks').select('id,day,grade,entries,by_name,updated_at,notified_at').gte('day', from).lte('day', to).then(check),
      Store.sb.rpc('flag_days', { p_from: from, p_to: to }).then(check),
      heads ? null : Store.sb.rpc('flag_heads').then((r) => { if (!r.error && r.data) heads = r.data; })]); // once per page load
    (days || []).forEach((d) => openDays.add(String(d).slice(0, 10)));
    checks = checks.filter((c) => c.day.slice(0, 7) !== m).concat(rows || []);
    loadedMonths.add(m);
  }
  const need = (months) => {
    const todo = [...new Set(months)].filter((m) => !loadedMonths.has(m));
    if (!todo.length) return null;
    busy = busy || Promise.all(todo.map((m) => loadMonth(m))).finally(() => { busy = null; });
    return busy;
  };
  const find = (day, grade) => checks.find((c) => c.day === day && Number(c.grade) === Number(grade));
  const counts = (entries) => { const n = { present: 0, absent: 0, leave: 0, official: 0, none: 0 }; (entries || []).forEach((e) => { n[e.s in n ? e.s : 'none']++; }); return n; };
  const pct = (n) => { const t = n.present + n.absent + n.leave + n.official; return t ? Math.round((n.present * 100) / t) : 0; };
  const badge = (s) => (ST[s] ? `<span class="badge fg-${s}">${ST[s][0]}</span>` : '<span class="badge b-neutral">ยังไม่เลือก</span>');
  const sumBar = (n, id) => `<div class="fg-sum" ${id ? `id="${id}"` : ''}>${ORDER.map((k) => `<span class="fg-chip fg-${k}">${ST[k][0]} <b>${n[k]}</b></span>`).join('')}
    ${n.none ? `<span class="fg-chip">ยังไม่เลือก <b>${n.none}</b></span>` : ''}<span class="fg-chip fg-pct">มา <b>${pct(n)}%</b></span></div>`;

  // ---- grade head: check one grade on one day ----
  let form = null; // { day, grade, rows: [{u, n, s, note, head}], seen }
  async function openForm(day, grade) {
    if (!rosters.has(grade)) rosters.set(grade, check(await Store.sb.rpc('flag_roster', { p_grade: grade })) || []);
    await loadMonth(day.slice(0, 7));
    const old = find(day, grade), roster = rosters.get(grade);
    let rows;
    if (old) {
      rows = old.entries.map((e) => ({ u: e.u || null, n: e.n, s: e.s, note: e.note || '' }));
      roster.forEach((p) => { if (!rows.some((r) => r.u === p.u)) rows.push({ u: p.u, n: p.n, s: '', note: '' }); }); // joined the grade since
    } else {
      // names typed by the head carry on from the grade's latest check
      const last = check(await Store.sb.from('flag_checks').select('entries').eq('grade', grade).lt('day', day).order('day', { ascending: false }).limit(1)) || [];
      rows = roster.map((p) => ({ u: p.u, n: p.n, s: '', note: '' }))
        .concat(((last[0] || {}).entries || []).filter((e) => !e.u).map((e) => ({ u: null, n: e.n, s: '', note: '' })));
    }
    // homeroom (ม.x/y) from the roster (the head cannot read other teachers' rooms), else what the saved check stamped
    rows.forEach((r) => { const p = roster.find((x) => x.u && x.u === r.u) || {}; r.head = !!p.head; r.room = p.r || ((old && old.entries.find((e) => e.u && e.u === r.u)) || {}).r || ''; });
    form = { day, grade, rows, seen: old ? old.updated_at : null, old: !!old, by: old ? old.by_name : '', hist: [], part: 'teach' }; // hist: undo steps, gone with the form (new day / grade / after a save)
  }
  // undo (user, 15 Dec 2026): a step = copy of the rows (plain fields) before a tap / ทุกคนมา / ยกเลิกทั้งหมด / add / remove a name; max 20
  const UNDO_MAX = 20;
  const undoBtn = () => { const n = form.hist.length; return `<button type="button" class="btn ghost" data-fg-undo ${n ? '' : 'disabled'} title="${n ? `ย้อนกลับได้อีก ${n} ครั้ง` : 'ไม่มีขั้นให้ย้อนกลับ'}">${icon('undo-2', 'i16')}ย้อนกลับ <span class="fg-undo-n">(${n})</span></button>`; };
  const undoUi = (card) => { const b = card.querySelector('[data-fg-undo]'), n = form.hist.length; if (!b) return; b.disabled = !n; b.title = n ? `ย้อนกลับได้อีก ${n} ครั้ง` : 'ไม่มีขั้นให้ย้อนกลับ'; b.querySelector('.fg-undo-n').textContent = `(${n})`; };
  const remember = () => { form.hist.push(form.rows.map((r) => ({ ...r }))); if (form.hist.length > UNDO_MAX) form.hist.shift(); };
  const keyOf = (r) => (r.u ? 'u:' + r.u : 'n:' + r.n);
  function undo() {
    const prev = form.hist.pop(); if (!prev) return;
    const notes = new Map(form.rows.map((r) => [keyOf(r), r.note])); // notes typed after the step stay
    form.rows = prev.map((r) => (notes.has(keyOf(r)) ? { ...r, note: notes.get(keyOf(r)) } : r));
  }
  // two tabs (user, 17 Dec 2026): homeroom teachers (+ names typed by hand) / grade heads and deputies; one check, saved together
  const PARTS = [['teach', 'ครูที่ปรึกษา'], ['head', 'หัวหน้าระดับ / รองหัวหน้าระดับ']];
  const inPart = (r, p) => (p === 'head' ? !!r.head : !r.head);
  const partIdx = () => form.rows.map((r, i) => i).filter((i) => inPart(form.rows[i], form.part));
  function partsHtml() {
    return `<div class="tabs fg-parts" role="tablist">${PARTS.map(([k, l]) => { const rs = form.rows.filter((r) => inPart(r, k)), done = rs.filter((r) => r.s).length;
      return `<button type="button" role="tab" class="${form.part === k ? 'on' : ''}" aria-selected="${form.part === k}" data-fg-part="${k}">${l} <span class="badge ${rs.length && done === rs.length ? 'b-success' : 'b-neutral'}">${done}/${rs.length}</span></button>`; }).join('')}</div>`;
  }
  function formHtml() {
    // heads / admins add or edit any day back to 60 days (user, 11 Dec 2026); the usual time is today 08:00–08:55
    const f = form, now = f.day === today() && winOpen(), ro = Store.readOnly() || f.day < addDays(today(), -60) || f.day > today();
    const n = counts(f.rows.map((r) => ({ s: r.s || 'none' })));
    return `<div class="card fg-form"><div class="card-head"><h3>${icon('flag', 'i16')} ม.${f.grade} · ${esc(thDate(f.day))}</h3>
      <div>${f.old ? `<span class="badge b-success">บันทึกแล้ว</span> <span class="muted small">โดย ${esc(f.by || '')}</span>` : '<span class="badge b-warning">ยังไม่บันทึก</span>'}</div></div>
      <div class="card-body">${now || ro ? '' : `<div class="notice info">${icon('pencil', 'i16')} ${f.old ? 'แก้ไขย้อนหลัง · ครูในระดับไม่ได้รับแจ้งเตือนซ้ำ' : `เพิ่มเช็คชื่อย้อนหลัง${holiday(f.day, f.grade) ? ' · ตอนนี้วันนั้นนับเป็นวันหยุด (ระดับนี้ไม่ได้เช็คชื่อ) บันทึกแล้วจะไม่เป็นวันหยุด' : ''} · ครูในระดับได้รับแจ้งเตือนสรุป 1 ครั้ง`} · เวลาปกติคือ 08:00–08:55 น. ของวันนั้น</div>`}
      ${sumBar(n, 'fg-live')}
      ${partsHtml()}
      ${ro ? '' : `<div class="fg-tools"><button type="button" class="btn green" data-fg-all>${icon('check-check', 'i16')}ทุกคนมา</button><button type="button" class="btn ghost" data-fg-clear>${icon('eraser', 'i16')}ยกเลิกทั้งหมด</button>${undoBtn()}
        <span class="muted small">แล้วค่อยแก้เฉพาะคนที่ไม่มา / ลา / ไปราชการ · กดปุ่มที่เลือกไว้ซ้ำเพื่อยกเลิก</span></div>`}
      ${partIdx().length ? `<div class="fg-list">${partIdx().map((i) => f.rows[i]).map((r, k, a, i = partIdx()[k]) => `<div class="fg-row" data-i="${i}">
        <div class="fg-name">${esc(r.n)}${r.head ? ' <span class="badge b-info">หัวหน้า/รองระดับ</span>' : ''}${!r.u ? ' <span class="badge b-neutral">เพิ่มเอง</span>' : ''}${r.room ? `<div class="fg-room">${icon('door-open', 'i16')}ที่ปรึกษา ${esc(r.room)}</div>` : r.u ? '<div class="fg-room muted">ไม่มีห้องที่ปรึกษา</div>' : ''}</div>
        <div class="fg-seg" role="radiogroup" aria-label="สถานะของ ${esc(r.n)}">${ORDER.map((k) => `<button type="button" class="fg-b fg-${k}${r.s === k ? ' on' : ''}" data-s="${k}" aria-pressed="${r.s === k}" ${ro ? 'disabled' : ''}>${ST[k][0]}</button>`).join('')}</div>
        <input class="input fg-note" maxlength="200" placeholder="หมายเหตุ" value="${esc(r.note)}" aria-label="หมายเหตุของ ${esc(r.n)}" ${ro ? 'disabled' : ''}>
        ${!r.u && !ro ? `<button type="button" class="btn ghost sm fg-del" title="เอาชื่อนี้ออก" aria-label="เอาชื่อ ${esc(r.n)} ออก">${icon('x', 'i16')}</button>` : ''}</div>`).join('')}</div>`
        : empty(f.part === 'head' ? 'ยังไม่มีหัวหน้าระดับ / รองหัวหน้าระดับของระดับนี้ในระบบ' : 'ยังไม่มีรายชื่อครูที่ปรึกษาของระดับนี้ · เพิ่มชื่อเองได้ด้านล่าง', 'users')}
      ${ro ? '' : `${f.part === 'teach' ? `<div class="fg-add"><input class="input" id="fg-new" maxlength="120" placeholder="เพิ่มชื่อครูที่ยังไม่มีในระบบ"><button type="button" class="btn blue" data-fg-add>${icon('user-plus', 'i16')}เพิ่มชื่อ</button></div>` : ''}
        <div class="form-actions"><button type="button" class="btn primary" data-fg-save>${icon('save', 'i16')}บันทึก</button></div>`}</div></div>`;
  }
  function bindForm(root) {
    const card = root.querySelector('.fg-form'); if (!card) return;
    const live = () => { const n = counts(form.rows.map((r) => ({ s: r.s || 'none' }))); card.querySelector('#fg-live').outerHTML = sumBar(n, 'fg-live'); const pt = card.querySelector('.fg-parts'); if (pt) pt.outerHTML = partsHtml(); };
    card.addEventListener('click', (e) => {
      const b = e.target.closest('.fg-b');
      if (b) {
        const row = b.closest('.fg-row'), r = form.rows[Number(row.dataset.i)];
        remember(); undoUi(card); // in place: a replaced button would lose its icon
        r.s = r.s === b.dataset.s ? '' : b.dataset.s; // tap the chosen one again = cancel (user, 11 Dec 2026: "จะกดยกเลิกได้ยังไง")
        row.querySelectorAll('.fg-b').forEach((x) => { const on = x.dataset.s === r.s; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
        live(); return;
      }
      const pb = e.target.closest('[data-fg-part]'); if (pb) { form.part = pb.dataset.fgPart; App.render(); return; }
      if (e.target.closest('[data-fg-undo]')) { undo(); App.render(); return; }
      if (e.target.closest('.fg-del')) { remember(); form.rows.splice(Number(e.target.closest('.fg-row').dataset.i), 1); App.render(); return; }
      // ทุกคนมา / ยกเลิกทั้งหมด act on the open tab only (17 Dec 2026)
      if (e.target.closest('[data-fg-all]')) { remember(); partIdx().forEach((i) => { form.rows[i].s = 'present'; }); App.render(); return; }
      if (e.target.closest('[data-fg-clear]')) { remember(); partIdx().forEach((i) => { form.rows[i].s = ''; }); App.render(); return; } // notes kept
      if (e.target.closest('[data-fg-add]')) {
        const inp = card.querySelector('#fg-new'), v = inp.value.trim();
        if (!v) { inp.focus(); return; }
        if (form.rows.some((r) => r.n === v)) { toast('มีชื่อนี้ในรายการแล้ว', 'error'); return; }
        remember(); form.rows.push({ u: null, n: v.slice(0, 120), s: '', note: '' }); App.render(); return;
      }
      if (e.target.closest('[data-fg-save]')) save(e.target.closest('[data-fg-save]'));
    });
    card.addEventListener('input', (e) => { if (e.target.classList.contains('fg-note')) form.rows[Number(e.target.closest('.fg-row').dataset.i)].note = e.target.value; });
  }
  async function save(btn) {
    const left = form.rows.filter((r) => !r.s);
    if (!form.rows.length) { toast('ยังไม่มีรายชื่อ', 'error'); return; }
    if (left.length) {
      const other = !left.some((r) => inPart(r, form.part)); // everyone on this tab is done: open the tab still waiting
      if (other) { form.part = form.part === 'head' ? 'teach' : 'head'; App.render(); }
      toast(`ยังไม่ได้เลือกสถานะ ${left.length} คน${other ? ' ในแท็บ ' + PARTS.find(([k]) => k === form.part)[1] : ''}: ${left.slice(0, 3).map((r) => r.n).join(', ')}${left.length > 3 ? ' …' : ''}`, 'error'); return;
    }
    const n = counts(form.rows);
    const ok = await UI.confirm(`บันทึกเช็คชื่อ ม.${form.grade} วันที่ ${thDate(form.day)}?`, {
      title: 'ยืนยันการบันทึก', ok: 'บันทึก', tone: 'info',
      html: `<p>มา ${n.present} · ไม่มา ${n.absent} · ไปราชการ ${n.official} · ลา ${n.leave} (มา ${pct(n)}%)</p><p class="muted small">ครูในระดับจะได้รับแจ้งเตือนสรุปวันละ 1 ครั้ง</p>` });
    if (!ok) return;
    btn.disabled = true;
    try {
      check(await Store.sb.rpc('flag_save', { p: { day: form.day, grade: form.grade, seen: form.seen,
        entries: form.rows.map((r) => ({ u: r.u, n: r.n, s: r.s, note: r.note.trim() })) } }));
      await loadMonth(form.day.slice(0, 7), true);
      if (doneToday && form.day === doneToday.day) doneToday.grades.add(form.grade);
      if (window.Bell) Bell.update();
      await openForm(form.day, form.grade);
      toast(`บันทึกเช็คชื่อ ม.${form.grade} แล้ว`, 'success');
      App.render();
    } catch (e) { toast(e.message, 'error'); btn.disabled = false; }
  }
  function settingsHtml() {
    if (!Store.isAdmin()) return '';
    const c = Store.s.flagNotify || { mode: 'save', time: '08:30' }, rm = c.remind === undefined ? '08:30' : c.remind;
    return `<details class="card fg-set"><summary class="card-head"><h3>${icon('bell', 'i16')} การแจ้งเตือนรายวัน (ผู้ดูแล)</h3></summary><div class="card-body">
      <label class="pl-choice"><input type="radio" name="fg-mode" value="save" ${c.mode !== 'time' ? 'checked' : ''}> <span>ส่งทันทีหลังหัวหน้าระดับบันทึกครั้งแรกของวัน</span></label>
      <label class="pl-choice"><input type="radio" name="fg-mode" value="time" ${c.mode === 'time' ? 'checked' : ''}> <span>ส่งตามเวลา (วันจันทร์–ศุกร์) เวลา <input class="input fg-time" type="time" id="fg-time" value="${esc(c.time || '08:30')}"> น. (บันทึกหลังเวลานี้ ส่งทันที)</span></label>
      <hr><label class="pl-choice"><input type="checkbox" id="fg-rm-on" ${rm ? 'checked' : ''}> <span>เตือนหัวหน้าระดับ / รองตอนเช้า (เด้งบนมือถือ) ถ้าระดับยังไม่ได้เช็คชื่อ เวลา <input class="input fg-time" type="time" id="fg-rm" min="08:00" max="08:50" value="${esc(rm || '08:30')}"> น. (จันทร์–ศุกร์ วันละครั้ง ไม่เกิน 08:55 น. เพราะหลังจากนั้นบันทึกไม่ได้)</span></label>
      <div class="form-actions"><button type="button" class="btn blue" data-fg-set>${icon('save', 'i16')}บันทึกการตั้งค่า</button></div>
      <p class="muted small">ส่งถึงครูที่ปรึกษาและหัวหน้าระดับของระดับนั้น: วันที่ จำนวนแต่ละสถานะ รายชื่อคนที่ไม่มา / ลา / ไปราชการ · แก้ไขภายหลังไม่ส่งซ้ำ</p></div></details>`;
  }
  function bindSettings(root) {
    const b = root.querySelector('[data-fg-set]'); if (!b) return;
    b.addEventListener('click', async () => {
      const mode = (root.querySelector('[name=fg-mode]:checked') || {}).value || 'save', time = root.querySelector('#fg-time').value || '08:30';
      const remind = root.querySelector('#fg-rm-on').checked ? root.querySelector('#fg-rm').value || '08:30' : '';
      b.disabled = true;
      try { await Store.saveSettings({ flagNotify: { mode, time, remind } }); toast('บันทึกการตั้งค่าการแจ้งเตือนแล้ว', 'success'); } catch (e) { toast(e.message, 'error'); }
      b.disabled = false;
    });
  }

  // ---- summary: own status per day (user's choice ก), tap a day = whole grade ----
  const GRP = [['teach', 'ครูที่ปรึกษา', (e, g) => !isHead(e, g)], ['head', 'หัวหน้าระดับ / รองหัวหน้าระดับ', (e, g) => isHead(e, g)]];
  const entryRow = (e) => `<tr${e.u && e.u === me() ? ' class="fg-me"' : ''}><td>${esc(e.n)}${e.r ? `<div class="fg-room">ที่ปรึกษา ${esc(e.r)}</div>` : ''}</td><td>${badge(e.s)}</td><td>${esc(e.note || '')}</td></tr>`;
  function entryTables(list, g) {
    return GRP.map(([, l, f]) => { const es = list.filter((e) => f(e, g)); if (!es.length) return '';
      return `<h4 class="fg-grp">${l} <span class="muted small">${es.length} คน · มา ${pct(counts(es))}%</span></h4>
        <div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>ครู</th><th>สถานะ</th><th>หมายเหตุ</th></tr></thead><tbody>${es.map(entryRow).join('')}</tbody></table></div>`; }).join('');
  }
  function myStatus(c) { if (!c) return 'none'; const e = c.entries.find((x) => x.u && x.u === me()); return e ? e.s : 'notme'; }
  function dayDialog(day, grade) {
    const c = find(day, grade);
    const body = !c ? empty(holiday(day, grade) ? 'วันหยุด (ระดับนี้ไม่ได้เช็คชื่อ)' : 'วันนี้ยังไม่มีการบันทึก', 'calendar-x') : `${sumBar(counts(c.entries))}
      ${entryTables(c.entries.slice().sort((a, b) => RANK[a.s] - RANK[b.s]), grade)}
      <p class="muted small">บันทึกโดย ${esc(c.by_name || '')} · ${esc(new Date(c.updated_at).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }))}</p>`;
    dialog({ title: `หน้าเสาธง ม.${grade} · ${thDate(day)}`, size: 'lg', body, footer: '<button type="button" class="btn ghost" data-close>ปิด</button>' });
  }
  const cell = (d, g, big) => {
    const c = find(d, g), s = myStatus(c), wk = dow(d) > 4, fut = d > today();
    const hol = s === 'none' && holiday(d, g);
    const cls = s === 'none' ? (wk ? 'fg-wk' : hol ? 'fg-hol' : 'fg-none') : s === 'notme' ? 'fg-rec' : 'fg-' + s;
    const lbl = s === 'none' ? (fut || wk ? '' : hol ? 'วันหยุด' : closed(d) ? 'ไม่ได้บันทึก' : 'ยังไม่บันทึก') : s === 'notme' ? 'บันทึกแล้ว' : ST[s][0];
    return `<button type="button" class="fg-day ${cls}${d === today() ? ' fg-today' : ''}" data-fg-day="${d}" ${fut ? 'disabled' : ''} aria-label="${esc(thDate(d))} ${lbl}">
      <span class="fg-dn">${Number(d.slice(8))}</span>${big || lbl ? `<span class="fg-dl">${lbl}</span>` : ''}</button>`;
  };
  function summaryHtml(q, g) {
    const view = ['d', 'w', 'm'].includes(q.v) ? q.v : q.d && !q.v ? 'd' : 'm';
    const at = /^\d{4}-\d{2}-\d{2}$/.test(q.d || '') ? q.d : today();
    let from, to, step, title;
    if (view === 'm') {
      from = at.slice(0, 7) + '-01'; to = addDays(addDays(from, 32).slice(0, 7) + '-01', -1); title = thMonth(from);
      step = (n) => { const t = new Date(from + 'T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() + n); return t.toISOString().slice(0, 10); };
    }
    else if (view === 'w') { from = addDays(at, -dow(at)); to = addDays(from, 6); step = (n) => addDays(from, 7 * n); title = `${thDate(from)} – ${thDate(to)}`; }
    else { from = to = at; step = (n) => addDays(at, n); title = thDate(at); }
    const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    const href = (o) => Apps.hashOf(base, { tab: 'summary', g, v: view, d: at, ...o });
    lastRange = { from, to, g };
    // totals of the range: own status counts + weekdays with no check
    const tot = { present: 0, absent: 0, leave: 0, official: 0 }; let none = 0;
    days.forEach((d) => { const s = myStatus(find(d, g)); if (s in tot) tot[s]++; else if (s === 'none' && dow(d) < 5 && d <= today() && !holiday(d, g)) none++; });
    const legend = `<div class="fg-legend">${ORDER.map((k) => `<span><i class="fg-sw fg-${k}"></i>${ST[k][0]}</span>`).join('')}<span><i class="fg-sw fg-hol"></i>วันหยุด (ระดับนี้ไม่ได้เช็คชื่อ)</span><span><i class="fg-sw fg-rec"></i>บันทึกแล้ว (ไม่มีชื่อคุณ)</span></div>`;
    // "วันทำการที่ยังไม่บันทึก" only for heads / admins (user, 11 Dec 2026: not on the homeroom teacher's page)
    const stats = `<div class="grid ${writer() ? 'g5' : 'g4'}">${ORDER.map((k) => Apps.stat(k === 'present' ? 'check' : k === 'absent' ? 'x' : k === 'leave' ? 'calendar-off' : 'briefcase', ST[k][0], tot[k], 'วัน', ST[k][1] === 'blue' ? '' : ST[k][1], 'ของคุณในช่วงนี้')).join('')}
      ${writer() ? Apps.stat('calendar-x', 'วันทำการที่ยังไม่บันทึก', none, 'วัน', '', 'ระดับนี้ในช่วงนี้') : ''}</div>`;
    let body;
    if (view === 'd') {
      const c = find(at, g);
      body = !c ? `<div class="card">${empty(holiday(at, g) ? 'วันหยุด (ระดับนี้ไม่ได้เช็คชื่อ)' : 'ยังไม่มีการบันทึกของ ม.' + g, 'calendar-x')}</div>`
        : `<div class="card"><div class="card-body">${sumBar(counts(c.entries))}${entryTables(c.entries, g)}
          <p class="muted small">บันทึกโดย ${esc(c.by_name || '')}</p></div></div>`;
    } else if (view === 'w') {
      body = `<div class="card"><div class="card-body"><div class="fg-week">${days.map((d) => `<div><div class="fg-dow">${DOW[dow(d)]}</div>${cell(d, g, true)}</div>`).join('')}</div></div></div>`;
    } else {
      const pad = dow(from);
      body = `<div class="card"><div class="card-body"><div class="fg-cal">${DOW.map((x) => `<div class="fg-dow">${x}</div>`).join('')}${'<div></div>'.repeat(pad)}${days.map((d) => cell(d, g)).join('')}</div></div></div>`;
    }
    return `<div class="toolbar fg-bar no-print">
        ${viewGrades().length > 1 ? `<select class="input" id="fg-g" aria-label="ระดับชั้น">${viewGrades().map((x) => `<option value="${x}" ${x === g ? 'selected' : ''}>ม.${x}</option>`).join('')}</select>` : `<b>ม.${g}</b>`}
        <div class="fg-views">${[['d', 'รายวัน'], ['w', 'รายสัปดาห์'], ['m', 'รายเดือน']].map(([k, l]) => `<a class="btn ${k === view ? 'primary' : 'ghost'} sm" href="${href({ v: k })}">${l}</a>`).join('')}</div>
        <div class="fg-nav"><a class="btn ghost sm" href="${href({ d: step(-1) })}" aria-label="ก่อนหน้า">${icon('chevron-left', 'i16')}</a><span class="fg-title">${esc(title)}</span><a class="btn ghost sm" href="${href({ d: step(1) })}" aria-label="ถัดไป">${icon('chevron-right', 'i16')}</a>
        <a class="btn ghost sm" href="${href({ d: today() })}">วันนี้</a></div>
        ${canReport() ? `<div class="fg-rep"><button type="button" class="btn primary sm" data-fg-print>${icon('printer', 'i16')}พิมพ์รายงาน</button><button type="button" class="btn green sm" data-fg-xlsx>${icon('file-spreadsheet', 'i16')}ส่งออก Excel</button></div>` : ''}</div>
      ${stats}${legend}${body}`;
  }
  // ---- report (user, 11 Dec 2026: "ทำส่งออก / พิมพ์รายงานเช็คชื่อหน้าเสาธง"): the summary's range + grade, heads / admins / summary roles
  const canReport = () => writer() || Store.readsAll();
  let lastRange = null;
  // several grades (whole school) and any range (term) since 11 Dec 2026: "ทำรายงานทั้งโรงเรียนและเลือกช่วงทั้งภาคเรียนด้วย"
  function reportData(from, to, gs) {
    const days = []; for (let d = from; d <= to && d <= today(); d = addDays(d, 1)) if (dow(d) < 5) days.push(d);
    const people = new Map(); // grade + (u or typed name) → totals
    const grades = gs.map((g) => {
      const rows = days.map((d) => ({ d, c: find(d, g) }));
      rows.forEach(({ c }) => (c ? c.entries : []).forEach((e) => {
        const k = g + ':' + (e.u || 'n:' + e.n);
        if (!people.has(k)) people.set(k, { g, n: e.n, r: e.r || '', h: isHead(e, g), present: 0, absent: 0, leave: 0, official: 0 });
        const p = people.get(k); p.n = e.n; if (e.r) p.r = e.r; if (e.s in ST) p[e.s]++;
      }));
      const done = rows.filter((x) => x.c);
      return { g, rows, done, hol: rows.filter((x) => !x.c && holiday(x.d, g)), miss: rows.filter((x) => !x.c && !holiday(x.d, g) && closed(x.d)), all: counts(done.flatMap((x) => x.c.entries)) };
    });
    const all = counts(grades.flatMap((x) => x.done.flatMap((y) => y.c.entries)));
    const hol = days.filter((d) => holiday(d));
    const ents = grades.flatMap((x) => x.done.flatMap((y) => y.c.entries.map((e) => ({ ...e, h: isHead(e, x.g) }))));
    return { days, grades, hol, all, teach: counts(ents.filter((e) => !e.h)), head: counts(ents.filter((e) => e.h)),
      people: [...people.values()].sort((a, b) => a.g - b.g || a.n.localeCompare(b.n, 'th')) };
  }
  // back-compat for one grade (tests)
  const reportOne = (from, to, g) => { const R = reportData(from, to, [g]), x = R.grades[0]; return { ...x, days: R.days, people: R.people }; };
  const pctOf = (p) => pct({ present: p.present, absent: p.absent, leave: p.leave, official: p.official });
  const gLabel = (gs) => (gs.length === 6 ? 'ทั้งโรงเรียน (ม.1–ม.6)' : gs.length > 1 ? 'ระดับชั้น ' + gs.map((g) => 'ม.' + g).join(', ') : 'ระดับชั้น ม.' + gs[0]);
  function reportHtml(from, to, gs) {
    if (!Array.isArray(gs)) gs = [gs];
    const R = reportData(from, to, gs), td = (v) => `<td class="num">${v}</td>`, many = gs.length > 1;
    const who = (c, k) => c.entries.filter((e) => e.s === k).map((e) => esc(e.n) + (isHead(e, c.grade) ? ' (หัวหน้าระดับ)' : '')).join(', ');
    const dayCell = (x) => (holiday(x.d, gs[0]) ? 'วันหยุด' : closed(x.d) ? 'ไม่ได้บันทึก' : 'ยังไม่บันทึก');
    let sec = 1;
    const overview = `<section class="rp-sec"><h3>${sec++}. สรุปภาพรวม</h3>
      <p>วันจันทร์–ศุกร์ในช่วงนี้ ${R.days.length} วัน · วันหยุด (ไม่มีระดับใดเช็คชื่อ) ${R.hol.length} วัน ·
      รวมการมา ${R.all.present} ครั้ง ไม่มา ${R.all.absent} ลา ${R.all.leave} ไปราชการ ${R.all.official} (มา ${pct(R.all)}%)<br>
      ครูที่ปรึกษา มา ${pct(R.teach)}% · หัวหน้าระดับ / รองหัวหน้าระดับ มา ${pct(R.head)}%</p>
      <table class="rp-tbl"><thead><tr><th>ระดับชั้น</th><th class="num">เช็คชื่อแล้ว (วัน)</th><th class="num">ไม่ได้บันทึก (วัน)</th><th class="num">มา</th><th class="num">ไม่มา</th><th class="num">ลา</th><th class="num">ไปราชการ</th><th class="num">% มา</th></tr></thead><tbody>
      ${R.grades.map((x) => `<tr><td>ม.${x.g}</td>${td(x.done.length)}${td(x.miss.length)}${td(x.all.present)}${td(x.all.absent)}${td(x.all.leave)}${td(x.all.official)}${td(pct(x.all) + '%')}</tr>`).join('')}
      ${many ? `<tr class="rp-sum"><td>รวม</td>${td(R.grades.reduce((n, x) => n + x.done.length, 0))}${td(R.grades.reduce((n, x) => n + x.miss.length, 0))}${td(R.all.present)}${td(R.all.absent)}${td(R.all.leave)}${td(R.all.official)}${td(pct(R.all) + '%')}</tr>` : ''}</tbody></table></section>`;
    // homeroom teachers and heads apart (17 Dec 2026)
    const personTable = (ps) => `<table class="rp-tbl"><thead><tr><th>ที่</th>${many ? '<th>ระดับ</th>' : ''}<th>ชื่อ - สกุล</th><th>ห้องที่ปรึกษา</th><th class="num">มา</th><th class="num">ไม่มา</th><th class="num">ลา</th><th class="num">ไปราชการ</th><th class="num">% มา</th></tr></thead><tbody>
      ${ps.map((p, i) => `<tr><td class="num">${i + 1}</td>${many ? `<td>ม.${p.g}</td>` : ''}<td>${esc(p.n)}</td><td>${esc(p.r)}</td>${td(p.present)}${td(p.absent)}${td(p.leave)}${td(p.official)}${td(pctOf(p) + '%')}</tr>`).join('')}</tbody></table>`;
    const pn = sec++;
    const persons = `<section class="rp-sec"><h3>${pn}. สรุปรายบุคคล</h3>
      ${R.people.length ? GRP.map(([k, l], j) => { const ps = R.people.filter((p) => (k === 'head') === p.h); return `<h4>${pn}.${j + 1} ${l} (${ps.length} คน)</h4>${ps.length ? personTable(ps) : '<p class="muted">ไม่มีรายชื่อ</p>'}`; }).join('') : '<p class="muted">ยังไม่มีการบันทึกในช่วงนี้</p>'}</section>`;
    // per day: one grade = counts + names; several grades = % มา per grade (names would run for pages)
    const daily = `<section class="rp-sec"><h3>${sec++}. รายวัน</h3>${!many ? `<table class="rp-tbl"><thead><tr><th>วันที่</th><th class="num">มา</th><th class="num">ไม่มา</th><th class="num">ลา</th><th class="num">ไปราชการ</th><th>ไม่มา / ลา / ไปราชการ</th></tr></thead><tbody>
      ${R.grades[0].rows.map((x) => { if (!x.c) return `<tr><td>${esc(thDate(x.d))}</td><td colspan="5">${dayCell(x)}</td></tr>`;
        const n = counts(x.c.entries), parts = [['absent', 'ไม่มา'], ['leave', 'ลา'], ['official', 'ไปราชการ']].map(([k, l]) => (n[k] ? `${l}: ${who(x.c, k)}` : '')).filter(Boolean);
        return `<tr><td>${esc(thDate(x.d))}</td>${td(n.present)}${td(n.absent)}${td(n.leave)}${td(n.official)}<td>${parts.join(' · ') || '-'}</td></tr>`; }).join('')}</tbody></table>`
      : `<p>ตัวเลขคือ % ครูที่มา ของแต่ละระดับ · รายชื่อคนที่ไม่มาดูในไฟล์ Excel แผ่น "รายวัน"</p><table class="rp-tbl"><thead><tr><th>วันที่</th>${gs.map((g) => `<th class="num">ม.${g}</th>`).join('')}</tr></thead><tbody>
      ${R.days.map((d, i) => (R.hol.includes(d) ? `<tr><td>${esc(thDate(d))}</td><td colspan="${gs.length}">วันหยุด</td></tr>`
        : `<tr><td>${esc(thDate(d))}</td>${R.grades.map((x) => { const r = x.rows[i]; return r.c ? td(pct(counts(r.c.entries)) + '%') : `<td class="num">${closed(d) ? '—' : ''}</td>`; }).join('')}</tr>`)).join('')}</tbody></table>
      <p class="muted">— = ระดับนั้นไม่ได้บันทึก</p>`}</section>`;
    return `<div class="rp ir">
      <div class="rp-head"><img src="img/logo.png" alt=""><div><b>โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</b><div>กลุ่มบริหารกิจการนักเรียน</div></div></div>
      <h2>รายงานการเข้าร่วมกิจกรรมหน้าเสาธงของครู</h2>
      <p class="ir-sub">${esc(gLabel(gs))} · ระหว่างวันที่ ${esc(thDate(from))} ถึง ${esc(thDate(to))}</p>
      ${overview}${persons}${daily}
      <div class="rp-sign">${[[Store.user().name, 'ผู้รายงาน'], ['', 'หัวหน้ากลุ่มบริหารกิจการนักเรียน'], ['', 'ผู้อำนวยการโรงเรียน']].map(([nm, r]) => `<div>ลงชื่อ ..........................................<br>( ${nm ? esc(nm) : '..........................................'} )<br>${esc(r)}</div>`).join('')}</div>
      <p class="rp-foot">พิมพ์เมื่อ ${esc(new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }))} โดย ${esc(Store.user().name)} · ข้อมูลจากระบบ Student Life</p></div>`;
  }
  async function exportXlsx(from, to, gs) {
    const R = reportData(from, to, gs), X = await UI.loadXlsx(), wb = X.utils.book_new(), add = (rows, name) => X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), name);
    add([['ระดับชั้น', 'เช็คชื่อแล้ว (วัน)', 'ไม่ได้บันทึก (วัน)', 'มา', 'ไม่มา', 'ลา', 'ไปราชการ', '% มา']].concat(R.grades.map((x) => ['ม.' + x.g, x.done.length, x.miss.length, x.all.present, x.all.absent, x.all.leave, x.all.official, pct(x.all)])), 'สรุประดับ');
    const grpOf = (h) => (h ? 'หัวหน้าระดับ / รองหัวหน้าระดับ' : 'ครูที่ปรึกษา');
    add([['ระดับชั้น', 'กลุ่ม', 'ชื่อ - สกุล', 'ห้องที่ปรึกษา', 'มา', 'ไม่มา', 'ลา', 'ไปราชการ', '% มา']].concat(R.people.slice().sort((a, b) => a.g - b.g || a.h - b.h || a.n.localeCompare(b.n, 'th')).map((p) => ['ม.' + p.g, grpOf(p.h), p.n, p.r, p.present, p.absent, p.leave, p.official, pctOf(p)])), 'สรุปรายคน');
    const day = [['วันที่', 'ระดับชั้น', 'กลุ่ม', 'ชื่อ - สกุล', 'ห้องที่ปรึกษา', 'สถานะ', 'หมายเหตุ', 'ผู้บันทึก']];
    R.days.forEach((d, i) => R.grades.forEach((x) => { const c = x.rows[i].c;
      if (!c) day.push([d, 'ม.' + x.g, '', '', '', holiday(d, x.g) ? 'วันหยุด' : closed(d) ? 'ไม่ได้บันทึก' : 'ยังไม่บันทึก', '', '']);
      else c.entries.forEach((e) => day.push([d, 'ม.' + x.g, grpOf(isHead(e, x.g)), e.n, e.r || '', ST[e.s] ? ST[e.s][0] : '', e.note || '', c.by_name || ''])); }));
    add(day, 'รายวัน');
    X.writeFile(wb, `หน้าเสาธง-${gs.length > 1 ? 'ทั้งโรงเรียน' : 'ม' + gs[0]}-${from}-${to}.xlsx`);
  }
  // months between two dates (load each before building the report)
  const monthsIn = (from, to) => { const out = []; for (let m = from.slice(0, 7); m <= to.slice(0, 7); m = addDays(m + '-28', 5).slice(0, 7)) out.push(m); return out; };
  function termRange() { const t = (Store.s.terms || {})[Store.termKey()]; return t && t.start && t.end ? [t.start, t.end] : null; }
  function reportDialog(kind) {
    const r = lastRange, gs = viewGrades(), tr = termRange(), m0 = today().slice(0, 7) + '-01';
    const quick = [['ช่วงที่ดูอยู่', r.from, r.to], ['เดือนนี้', m0, today()], ...(tr ? [['ภาคเรียนนี้ (' + Store.termKey() + ')', tr[0], tr[1]]] : [])];
    const d = dialog({ title: kind === 'xlsx' ? 'ส่งออก Excel · หน้าเสาธง' : 'พิมพ์รายงาน · หน้าเสาธง', submitLabel: kind === 'xlsx' ? 'ส่งออก Excel' : 'ดูตัวอย่างรายงาน', cancelLabel: 'ยกเลิก',
      body: `<div class="field"><label>ระดับชั้น</label><select class="input" name="g">${gs.length > 1 ? `<option value="all">${gs.length === 6 ? 'ทั้งโรงเรียน (ม.1–ม.6)' : 'ทุกระดับที่ดูแล'}</option>` : ''}${gs.map((g) => `<option value="${g}" ${g === r.g ? 'selected' : ''}>ม.${g}</option>`).join('')}</select></div>
        <div class="field"><label>ช่วงด่วน</label><div class="fg-rep">${quick.map(([l, f, t]) => `<button type="button" class="btn ghost sm" data-q="${f}|${t}">${esc(l)}</button>`).join('')}</div></div>
        <div class="form-grid"><div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" name="from" value="${r.from}" max="${today()}"></div>
        <div class="field"><label>ถึงวันที่</label><input class="input" type="date" name="to" value="${r.to > today() ? today() : r.to}" max="${today()}"></div></div>
        <p class="muted small">ช่วงยาวสุด 1 ปี · วันหยุด = วันจันทร์–ศุกร์ที่ไม่มีระดับใดเช็คชื่อ</p>`,
      onSubmit: async (v) => {
        const from = v.from, to = v.to > today() ? today() : v.to;
        if (!from || !to || from > to) { toast('เลือกช่วงวันที่ให้ถูกต้อง', 'error'); return false; }
        if (addDays(from, 366) < to) { toast('ช่วงยาวเกิน 1 ปี', 'error'); return false; }
        const sel = v.g === 'all' ? gs : [Number(v.g)];
        await Promise.all(monthsIn(from, to).map((m) => loadMonth(m)));
        if (kind === 'xlsx') { await exportXlsx(from, to, sel); d.close(); toast('ส่งออก Excel แล้ว', 'success'); return false; }
        d.close(); Apps.showReport({ title: 'หน้าเสาธง ' + gLabel(sel), html: reportHtml(from, to, sel) });
        return false; // closed by hand: no "…เรียบร้อยแล้ว" toast
      } });
    d.form.querySelectorAll('[data-q]').forEach((b) => b.addEventListener('click', () => { const [f, t] = b.dataset.q.split('|'); d.form.elements.from.value = f; d.form.elements.to.value = t > today() ? today() : t; }));
  }
  const monthsOf = (q) => {
    const at = /^\d{4}-\d{2}-\d{2}$/.test(q.d || '') ? q.d : today();
    const w0 = addDays(at, -dow(at));
    return [at.slice(0, 7), w0.slice(0, 7), addDays(w0, 6).slice(0, 7)];
  };

  const tabsBar = (tabs, cur) => `<div class="tabs no-print">${tabs.map(([k, l]) => `<button data-action="go" data-href="${base}?tab=${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const app = {
    id: 'flag', name: 'กิจกรรมหน้าเสาธง', short: 'หน้าเสาธง', icon: 'flag', rule: '', staffOnly: true, show,
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report: () => null,
    page(q) {
      if (!show()) return { title: this.name, html: `<div class="card">${empty('เมนูนี้สำหรับหัวหน้าระดับ / รองหัวหน้าระดับ และครูที่ปรึกษา', 'lock')}</div>` };
      const tabs = [...(writer() ? [['check', 'เช็คชื่อครู']] : []), ['summary', 'สรุปผลกิจกรรมหน้าเสาธง']];
      const tab = tabs.some(([k]) => k === q.tab) ? q.tab : writer() && !q.d ? 'check' : 'summary';
      const loading = (p) => ({ title: this.name, html: tabsBar(tabs, tab) + `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`, after: () => p.then(() => App.render()).catch((e) => toast(e.message, 'error')) });
      if (tab === 'check') {
        const gs = writeGrades(), g = gs.includes(Number(q.g)) ? Number(q.g) : gs[0];
        const d = /^\d{4}-\d{2}-\d{2}$/.test(q.d || '') && q.d <= today() && q.d >= addDays(today(), -60) ? q.d : today();
        if (!form || form.day !== d || form.grade !== g) return loading(openForm(d, g));
        const head = `<div class="toolbar fg-bar no-print"><label class="field-inline">วันที่ <input class="input" type="date" id="fg-d" value="${d}" max="${today()}" min="${addDays(today(), -60)}"></label>
          ${gs.length > 1 ? `<label class="field-inline">ระดับชั้น <select class="input" id="fg-cg">${gs.map((x) => `<option value="${x}" ${x === g ? 'selected' : ''}>ม.${x}</option>`).join('')}</select></label>` : `<b>ม.${g}</b>`}</div>`;
        return { title: this.name, html: tabsBar(tabs, tab) + head + settingsHtml() + formHtml(),
          after: () => {
            const root = document.getElementById('content');
            bindForm(root); bindSettings(root);
            const go = () => { location.hash = Apps.hashOf(base, { tab: 'check', d: root.querySelector('#fg-d').value, g: (root.querySelector('#fg-cg') || {}).value || g }); };
            root.querySelector('#fg-d').addEventListener('change', go);
            const cg = root.querySelector('#fg-cg'); if (cg) cg.addEventListener('change', go);
          } };
      }
      const gs = viewGrades(), g = gs.includes(Number(q.g)) ? Number(q.g) : gs[0] || 1;
      const p = need(monthsOf(q)); if (p) return loading(p);
      return { title: this.name, html: tabsBar(tabs, tab) + summaryHtml(q, g),
        after: () => {
          const root = document.getElementById('content');
          const sel = root.querySelector('#fg-g'); if (sel) sel.addEventListener('change', () => { location.hash = Apps.hashOf(base, { ...q, tab: 'summary', g: sel.value }); });
          root.querySelectorAll('[data-fg-day]').forEach((b) => b.addEventListener('click', () => dayDialog(b.dataset.fgDay, g)));
          const pr = root.querySelector('[data-fg-print]'), xl = root.querySelector('[data-fg-xlsx]');
          if (pr) pr.addEventListener('click', () => reportDialog('print'));
          if (xl) xl.addEventListener('click', () => reportDialog('xlsx'));
        } };
    },
  };
  window.FlagApp = { show, forMe, loadToday, _test: { setHeads: (h) => { heads = h; }, counts, pct, myStatus, holiday, reportData: reportOne, reportAll: reportData, reportHtml, monthsIn, winOpen, openDays, today: (day, gs) => { doneToday = { day, grades: new Set(gs) }; }, set: (c) => { checks = c; c.forEach((x) => loadedMonths.add(x.day.slice(0, 7))); }, summaryHtml, dow } };
  Apps.all.push(app);
})();
