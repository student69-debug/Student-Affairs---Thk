/* แอป "กิจกรรมหน้าเสาธง" (user, 11 Dec 2026) — เช็คชื่อครูเข้าร่วมกิจกรรมหน้าเสาธง
   หัวหน้าระดับ / รองหัวหน้าระดับ (และผู้ดูแล): เลือกวัน + ระดับ → มา / ไม่มา / ไปราชการ / ลา + หมายเหตุ, "ทุกคนมา", บันทึกทั้งรายการครั้งเดียว
   ครูที่ปรึกษา: ปฏิทินสีสถานะของตัวเอง รายวัน / สัปดาห์ / เดือน, กดวัน = รายชื่อทั้งระดับ (user เลือก ก)
   ทุกสิทธิ์ตรวจในฐานข้อมูล: flag_save / flag_roster (เฉพาะหัวหน้าระดับของระดับนั้น), RLS อ่านได้เฉพาะครูของระดับ
   ครูแต่ละคนได้แจ้งเตือนสถานะของตัวเองทันทีที่บันทึก (private.flag_tell, 24 Dec 2026) คนที่ไม่มายื่นคำร้องพร้อมหลักฐานได้
   สรุปทั้งระดับส่งถึงหัวหน้าระดับวันละครั้ง (private.flag_notify): หลังบันทึก หรือตามเวลาที่ผู้ดูแลตั้ง (app_settings.flag_notify) */
(function () {
  const { esc, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const base = '#/apps/flag';
  const ST = { present: ['มา', 'green'], absent: ['ไม่มา', 'red'], leave: ['ลา', 'amber'], official: ['ไปราชการ', 'blue'] };
  const ORDER = ['present', 'absent', 'official', 'leave'];
  const RANK = { absent: 0, leave: 1, official: 2, present: 3 }; // day list: people not present first
  const DOW = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']; // calendar columns Sunday first (user, 21 Dec 2026)
  const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // Bangkok
  const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const dow = (d) => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = Monday (weekday rules: < 5 = Mon–Fri)
  const col = (d) => new Date(d + 'T00:00:00Z').getUTCDay(); // 0 = Sunday (calendar layout)
  const thDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const thMonth = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('th-TH', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const me = () => (Store.user() || {}).id;
  // check window (user, 11 Dec 2026): saving only today 08:00–08:55 Bangkok; a weekday no grade checked in it = school holiday
  const hm = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(11, 16);
  const winOpen = () => dow(today()) < 5 && hm() >= '08:00' && hm() <= '08:55';
  const closed = (d) => d < today() || (d === today() && hm() > '08:55');
  const openDays = new Set(); // days any grade checked (rpc flag_days: dates only)
  // user, 22 Dec 2026 (back to the 11 Dec rule): a closed weekday NO grade checked = school holiday; any grade checked = working day
  // (a grade that did not check that day shows ไม่ได้บันทึก). g is ignored on purpose; callers still pass it.
  const holiday = (d) => dow(d) < 5 && closed(d) && !openDays.has(d) && !checks.some((c) => c.day === d);

  let checks = [];            // rows the person may read (RLS), of the loaded months
  const loadedMonths = new Set();
  const rosters = new Map();  // grade → [{u, n, head}]
  let busy = null;

  const writer = () => Store.isAdmin() || (Store.headRole() && Store.myGrades().length > 0);
  const writeGrades = () => (Store.isAdmin() ? [1, 2, 3, 4, 5, 6] : Store.myGrades().map(Number));
  const viewGrades = () => (Store.readsAll() ? [1, 2, 3, 4, 5, 6] : [...new Set([...Store.myGrades().map(Number), ...Store.myRooms().map((t) => Number(t.grade))])].sort());
  const show = () => Store.isAdmin() || viewGrades().length > 0 || judge();
  // the bell (user, 11 Dec 2026: "กระดิ่งเตือนหัวหน้าระดับว่ายังไม่ได้เช็คชื่อ"): own grades not checked today, Mon–Fri, grade heads only
  // (admins are not reminded for six grades). Gone after 08:55 (no saving after; the day may be a holiday)
  let doneToday = null; // grades with a check today (null = not loaded)
  async function loadToday() {
    if (judge()) { const r = await Store.sb.from('flag_appeals').select('id', { count: 'exact', head: true }).eq('status', 'pending').neq('user_id', me()); check(r); waiting = r.count || 0; }
    if (!Store.headRole() || !Store.myGrades().length) return;
    const rows = check(await Store.sb.from('flag_checks').select('grade').eq('day', today())) || [];
    doneToday = { day: today(), grades: new Set(rows.map((x) => Number(x.grade))) };
  }
  const forMe = () => {
    if (!doneToday || doneToday.day !== today() || dow(today()) > 4 || hm() > '08:55' || !Store.headRole() || !Store.myGrades().length) return [];
    return Store.myGrades().map(Number).filter((g) => !doneToday.grades.has(g));
  };

  // heads / deputies = accounts whose ทะเบียนครู role is grade_head, ONE group for the whole school (user, 17 Dec 2026),
  // checked once a day in the flag_checks row of grade 0; flag_heads() = the current list (null = use the saved mark)
  const HG = 0;
  let heads = null;
  const isHead = (e) => (heads ? !!e.u && (heads.all || []).includes(e.u) : !!e.h);
  // one month of checks (the calendar and the check form read from here); a save reloads its month
  async function loadMonth(m, force) {
    if (!force && loadedMonths.has(m)) return;
    const from = m + '-01', to = addDays(addDays(from, 32).slice(0, 7) + '-01', -1);
    const [rows, days] = await Promise.all([
      Store.sb.from('flag_checks').select('id,day,grade,entries,by_name,updated_at,saved_at,notified_at').gte('day', from).lte('day', to).then(check),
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
  // "บันทึกไปแล้วเมื่อ … โดย …" (user, 24 Dec 2026): saved_at = the last press of บันทึก (an approved คำร้อง does not move it)
  const thTime = (iso) => { const t = new Date(new Date(iso).getTime() + 7 * 36e5).toISOString(); return `${new Date(t.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })} เวลา ${t.slice(11, 16)} น.`; };
  const savedBy = (by, at) => `${at ? `บันทึกไปแล้วเมื่อ ${esc(thTime(at))} ` : 'บันทึกแล้ว '}โดย ${esc(by || '')}`;
  const find = (day, grade) => checks.find((c) => c.day === day && Number(c.grade) === Number(grade));
  const teachOf = (c) => (c ? c.entries.filter((e) => !isHead(e)).map((e) => ({ ...e, h: false })) : []);
  // heads of a day: their own row; days saved before 17 Dec 2026 kept them inside the grade rows (one each)
  function headsOf(d, gs) {
    const h0 = find(d, HG); if (h0) return h0.entries.map((e) => ({ ...e, h: true }));
    const seen = new Set(), out = [];
    gs.forEach((g) => { const c = find(d, g); (c ? c.entries : []).filter(isHead).forEach((e) => { const k = e.u || 'n:' + e.n; if (!seen.has(k)) { seen.add(k); out.push({ ...e, h: true }); } }); });
    return out;
  }
  const dayEntries = (d, g) => [...teachOf(find(d, g)), ...headsOf(d, [g])];
  const counts = (entries) => { const n = { present: 0, absent: 0, leave: 0, official: 0, none: 0 }; (entries || []).forEach((e) => { n[e.s in n ? e.s : 'none']++; }); return n; };
  const pct = (n) => { const t = n.present + n.absent + n.leave + n.official; return t ? Math.round((n.present * 100) / t) : 0; };
  const badge = (s) => (ST[s] ? `<span class="badge fg-${s}">${ST[s][0]}</span>` : '<span class="badge b-neutral">ยังไม่เลือก</span>');
  const sumBar = (n, id) => `<div class="fg-sum" ${id ? `id="${id}"` : ''}>${ORDER.map((k) => `<span class="fg-chip fg-${k}">${ST[k][0]} <b>${n[k]}</b></span>`).join('')}
    ${n.none ? `<span class="fg-chip">ยังไม่เลือก <b>${n.none}</b></span>` : ''}<span class="fg-chip fg-pct">มา <b>${pct(n)}%</b></span></div>`;

  // ---- grade head: check one grade on one day ----
  let form = null; // { day, grade, rows: [{u, n, s, note, head}], seen }
  const redraw = () => App.render();
  // who saves the heads' table (31 Dec 2026): the deputy director / an admin, or on delegated days the affairs heads the deputy picked; flag_save checks the same
  let partAsked = false;
  let dg = null; // { can, people: [{id, n}], list: [{id, u, n, f, t, why, by}] }
  async function loadDg() { dg = check(await Store.sb.rpc('flag_delegations')) || { can: false, people: [], list: [] }; }
  const dgOn = (day) => (dg ? dg.list.filter((x) => x.f <= day && day <= x.t) : []);
  const canHead = (day) => !!dg && (dg.can || dgOn(day).some((x) => x.u === me()));
  const WHY = { leave: 'ลา', official: 'ไปราชการ' };
  const dgDays = (x) => (x.f === x.t ? thDate(x.f) : `${thDate(x.f)} – ${thDate(x.t)}`);
  function dgHtml(day) {
    const on = dgOn(day), mine = on.find((x) => x.u === me()), live = dg && dg.can ? dg.list.filter((x) => x.t >= today()) : [];
    return `<div class="notice small"><div>${dg && !dg.can && mine ? `<b>คุณได้รับมอบสิทธิ์ให้บันทึกแทน</b> · ${esc(dgDays(mine))}` : `บันทึกโดยรองผู้อำนวยการกลุ่มบริหารกิจการนักเรียน${on.length ? ` · มอบสิทธิ์ให้ <b>${on.map((x) => `${esc(x.n)}</b> (${esc(dgDays(x))})`).join(', <b>')}` : dg && !dg.can ? ' · คุณดูได้อย่างเดียว' : ''}`}</div></div>
      ${dg && dg.can && !Store.readOnly() ? `<div class="fg-tools"><button type="button" class="btn amber" data-dg-new>${icon('user-check', 'i16')}มอบสิทธิ์บันทึกแทน</button><span class="muted small">ใช้วันที่รองผู้อำนวยการลาหรือไปราชการ</span></div>
      ${live.map((x) => `<div class="fg-tools"><span><b>${esc(x.n)}</b> · ${esc(dgDays(x))} · ${WHY[x.why] || ''}</span><button type="button" class="btn ghost" data-dg-x="${esc(x.id)}">${icon('x', 'i16')}ยกเลิกการมอบสิทธิ์</button></div>`).join('')}` : ''}`;
  }
  function dgDialog(day) {
    if (!dg.people.length) { toast('ยังไม่มีผู้รับมอบ · เปิดสวิตช์ หัวหน้ากลุ่มบริหารกิจการนักเรียน ที่ ทะเบียนครู → แอปที่ใช้ได้', 'error'); return; }
    dialog({ title: 'มอบสิทธิ์บันทึกเช็คชื่อหัวหน้าระดับ', submitLabel: 'มอบสิทธิ์',
      body: `<div class="form-grid"><div class="field full" role="radiogroup" aria-label="มอบให้"><span>มอบให้</span><div class="pl-choices">${dg.people.map((x, i) => `<label class="pl-choice"><input type="radio" name="user" value="${esc(x.id)}" required ${dg.people.length === 1 && !i ? 'checked' : ''}> <span>${esc(x.n)}</span></label>`).join('')}</div></div>
        <div class="field full" role="radiogroup" aria-label="เหตุผล"><span>เหตุผล</span><div class="pl-choices">${Object.entries(WHY).map(([k, l]) => `<label class="pl-choice"><input type="radio" name="reason" value="${k}" required> <span>${l}</span></label>`).join('')}</div></div>
        <label class="field"><span>ตั้งแต่วันที่</span><input class="input" type="date" name="from" required value="${esc(day)}" min="${addDays(today(), -60)}" max="${addDays(today(), 180)}"></label>
        <label class="field"><span>ถึงวันที่</span><input class="input" type="date" name="to" required value="${esc(day)}" min="${addDays(today(), -60)}" max="${addDays(today(), 180)}"></label></div>
        <p class="muted small">ผู้รับมอบได้รับแจ้งเตือนทันที และบันทึกได้เฉพาะวันที่เลือก · ยกเลิกได้ทุกเมื่อ</p>`,
      onSubmit: async (v) => {
        if (v.to < v.from) throw new Error('วันสิ้นสุดต้องไม่ก่อนวันเริ่ม');
        check(await Store.sb.rpc('flag_delegate', { p: { user: v.user, reason: v.reason, from: v.from, to: v.to } }));
        await loadDg(); toast('มอบสิทธิ์แล้ว ระบบแจ้งเตือนผู้รับมอบให้แล้ว', 'success'); App.render();
      } });
  }
  async function dgCancel(id) {
    const x = dg.list.find((y) => y.id === id); if (!x) return;
    if (!(await UI.confirm(`ยกเลิกการมอบสิทธิ์ให้ ${x.n}?`, { title: 'ยกเลิกการมอบสิทธิ์', ok: 'ยกเลิกการมอบสิทธิ์', cancel: 'กลับ', tone: 'warn', html: `<p>${esc(dgDays(x))}</p><p class="muted small">ข้อมูลที่บันทึกไปแล้วยังอยู่</p>` }))) return;
    try { check(await Store.sb.rpc('flag_delegate_cancel', { p_id: id })); await loadDg(); toast('ยกเลิกการมอบสิทธิ์แล้ว', 'success'); App.render(); } catch (e) { toast(e.message, 'error'); }
  }
  async function openForm(day, grade, part = 'teach') { form = await build(day, grade, part); }
  async function build(day, grade, part = 'teach') {
    for (const g of [grade, HG]) if (!rosters.has(g)) rosters.set(g, check(await Store.sb.rpc('flag_roster', { p_grade: g })) || []);
    await loadMonth(day.slice(0, 7)); if (!dg) await loadDg();
    const old = find(day, grade), oldH = find(day, HG), roster = rosters.get(grade), rosterH = rosters.get(HG);
    let rows;
    if (old) {
      rows = teachOf(old).map((e) => ({ u: e.u || null, n: e.n, s: e.s, note: e.note || '' }));
      roster.forEach((p) => { if (!rows.some((r) => r.u === p.u)) rows.push({ u: p.u, n: p.n, s: '', note: '' }); }); // joined the grade since
    } else {
      // names typed by the head carry on from the grade's latest check
      const last = check(await Store.sb.from('flag_checks').select('entries').eq('grade', grade).lt('day', day).order('day', { ascending: false }).limit(1)) || [];
      rows = roster.map((p) => ({ u: p.u, n: p.n, s: '', note: '' }))
        .concat(((last[0] || {}).entries || []).filter((e) => !e.u).map((e) => ({ u: null, n: e.n, s: '', note: '' })));
    }
    // homeroom (ม.x/y) from the roster (the head cannot read other teachers' rooms), else what the saved check stamped
    rows.forEach((r) => { const p = roster.find((x) => x.u && x.u === r.u) || {}; r.head = false; r.room = p.r || ((old && old.entries.find((e) => e.u && e.u === r.u)) || {}).r || ''; });
    // heads: the school-wide row; an older day without it starts from the heads found in this grade's row
    const hs = oldH ? oldH.entries : headsOf(day, [grade]);
    const hrows = hs.map((e) => ({ u: e.u || null, n: e.n, s: e.s, note: e.note || '' }));
    rosterH.forEach((p) => { if (!hrows.some((r) => r.u === p.u)) hrows.push({ u: p.u, n: p.n, s: '', note: '' }); });
    hrows.forEach((r) => { const p = rosterH.find((x) => x.u && x.u === r.u) || {}; r.head = true; r.room = p.r || ''; });
    return { day, grade, rows: rows.concat(hrows), seen: { teach: old ? old.updated_at : null, head: oldH ? oldH.updated_at : null },
      old: { teach: !!old, head: !!oldH }, by: { teach: old ? old.by_name : '', head: oldH ? oldH.by_name : '' }, at: { teach: old ? old.saved_at : null, head: oldH ? oldH.saved_at : null }, hist: [], part }; // hist: undo steps, gone with the form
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
  // two tabs (user, 17 Dec 2026): this grade's homeroom teachers (+ names typed by hand) / every head of the school; each tab saves its own check
  const PARTS = [['teach', 'ครูที่ปรึกษา'], ['head', 'หัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ)']];
  const inPart = (r, p) => (p === 'head' ? !!r.head : !r.head);
  const partIdx = () => form.rows.map((r, i) => i).filter((i) => inPart(form.rows[i], form.part));
  function partsHtml() {
    return `<div class="tabs fg-parts" role="tablist">${PARTS.map(([k, l]) => { const rs = form.rows.filter((r) => inPart(r, k)), done = rs.filter((r) => r.s).length;
      return `<button type="button" role="tab" class="${form.part === k ? 'on' : ''}" aria-selected="${form.part === k}" data-fg-part="${k}">${l} <span class="badge ${rs.length && done === rs.length ? 'b-success' : 'b-neutral'}">${done}/${rs.length}</span></button>`; }).join('')}</div>`;
  }
  function formHtml() {
    // heads / admins add or edit any day back to 60 days (user, 11 Dec 2026); the usual time is today 08:00–08:55
    const f = form, hp = f.part === 'head', now = f.day === today() && winOpen(), ro = Store.readOnly() || f.day < addDays(today(), -60) || f.day > today() || (hp && !canHead(f.day));
    const saved = f.old[f.part];
    const n = counts(f.rows.filter((r) => inPart(r, f.part)).map((r) => ({ s: r.s || 'none' })));
    return `<div class="card fg-form"><div class="card-head"><h3>${icon('flag', 'i16')} ${hp ? 'หัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ)' : 'ม.' + f.grade} · ${esc(thDate(f.day))}</h3>
      <div>${saved ? '<span class="badge b-success">บันทึกแล้ว</span>' : '<span class="badge b-warning">ยังไม่บันทึก</span>'}</div></div>
      <div class="card-body">${saved ? `<div class="notice success fg-saved">${icon('circle-check', 'i16')} <b>${savedBy(f.by[f.part], f.at[f.part])}</b></div>` : ''}${now || ro ? '' : `<div class="notice info">${icon('pencil', 'i16')} ${saved ? 'แก้ไขย้อนหลัง · แจ้งเตือนเฉพาะคนที่สถานะเปลี่ยน' : `เพิ่มเช็คชื่อย้อนหลัง${!hp && holiday(f.day, f.grade) ? ' · ตอนนี้วันนั้นนับเป็นวันหยุด (ไม่มีระดับใดเช็คชื่อ) บันทึกแล้วจะไม่เป็นวันหยุด' : ''} · ครูทุกคนในรายการได้รับแจ้งเตือนสถานะของตัวเอง`} · เวลาปกติคือ 08:00–08:55 น. ของวันนั้น</div>`}
      ${hp ? '<div class="notice small">รายชื่อจากทะเบียนครู (บทบาทหัวหน้า / รองหัวหน้าระดับ) · เช็คครั้งเดียวต่อวัน ใช้ร่วมกันทุกระดับชั้น</div>' + dgHtml(f.day) : ''}
      ${sumBar(n, 'fg-live')}
      ${partsHtml()}
      ${ro ? '' : `<div class="fg-tools"><button type="button" class="btn green" data-fg-all>${icon('check-check', 'i16')}ทุกคนมา</button><button type="button" class="btn ghost" data-fg-clear>${icon('eraser', 'i16')}ยกเลิกทั้งหมด</button>${undoBtn()}
        <span class="muted small">แล้วค่อยแก้เฉพาะคนที่ไม่มา / ลา / ไปราชการ · กดปุ่มที่เลือกไว้ซ้ำเพื่อยกเลิก</span></div>`}
      ${partIdx().length ? `<div class="fg-list">${partIdx().map((i) => f.rows[i]).map((r, k, a, i = partIdx()[k]) => `<div class="fg-row" data-i="${i}">
        <div class="fg-name">${esc(r.n)}${!r.u ? ' <span class="badge b-neutral">เพิ่มเอง</span>' : ''}${r.room ? `<div class="fg-room">${icon('door-open', 'i16')}ที่ปรึกษา ${esc(r.room)}</div>` : r.u && !r.head ? '<div class="fg-room muted">ไม่มีห้องที่ปรึกษา</div>' : ''}</div>
        <div class="fg-seg" role="radiogroup" aria-label="สถานะของ ${esc(r.n)}">${ORDER.map((k) => `<button type="button" class="fg-b fg-${k}${r.s === k ? ' on' : ''}" data-s="${k}" aria-pressed="${r.s === k}" ${ro ? 'disabled' : ''}>${ST[k][0]}</button>`).join('')}</div>
        <input class="input fg-note" maxlength="200" placeholder="หมายเหตุ" value="${esc(r.note)}" aria-label="หมายเหตุของ ${esc(r.n)}" ${ro ? 'disabled' : ''}>
        ${!r.u && !ro ? `<button type="button" class="btn ghost sm fg-del" title="เอาชื่อนี้ออก" aria-label="เอาชื่อ ${esc(r.n)} ออก">${icon('x', 'i16')}</button>` : ''}</div>`).join('')}</div>`
        : empty(hp ? 'ยังไม่มีบัญชีบทบาทหัวหน้า / รองหัวหน้าระดับในทะเบียนครู' : 'ยังไม่มีรายชื่อครูที่ปรึกษาของระดับนี้ · เพิ่มชื่อเองได้ด้านล่าง', 'users')}
      ${ro ? '' : `${f.part === 'teach' ? `<div class="fg-add"><input class="input" id="fg-new" maxlength="120" placeholder="เพิ่มชื่อครูที่ยังไม่มีในระบบ"><button type="button" class="btn blue" data-fg-add>${icon('user-plus', 'i16')}เพิ่มชื่อ</button></div>` : ''}
        <div class="form-actions"><button type="button" class="btn primary" data-fg-save>${icon('save', 'i16')}บันทึก${hp ? ' (หัวหน้าระดับทั้งหมด)' : ' (ครูที่ปรึกษา ม.' + f.grade + ')'}</button></div>`}</div></div>`;
  }
  function bindForm(root) {
    const card = root.querySelector('.fg-form'); if (!card) return;
    const live = () => { const n = counts(form.rows.filter((r) => inPart(r, form.part)).map((r) => ({ s: r.s || 'none' }))); card.querySelector('#fg-live').outerHTML = sumBar(n, 'fg-live'); const pt = card.querySelector('.fg-parts'); if (pt) pt.outerHTML = partsHtml(); };
    card.addEventListener('click', (e) => {
      const b = e.target.closest('.fg-b');
      if (b) {
        const row = b.closest('.fg-row'), r = form.rows[Number(row.dataset.i)];
        remember(); undoUi(card); // in place: a replaced button would lose its icon
        r.s = r.s === b.dataset.s ? '' : b.dataset.s; // tap the chosen one again = cancel (user, 11 Dec 2026: "จะกดยกเลิกได้ยังไง")
        row.querySelectorAll('.fg-b').forEach((x) => { const on = x.dataset.s === r.s; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
        live(); return;
      }
      const pb = e.target.closest('[data-fg-part]'); if (pb) { form.part = pb.dataset.fgPart; redraw(); return; }
      if (e.target.closest('[data-dg-new]')) { dgDialog(form.day); return; }
      const dx = e.target.closest('[data-dg-x]'); if (dx) { dgCancel(dx.dataset.dgX); return; }
      if (e.target.closest('[data-fg-undo]')) { undo(); redraw(); return; }
      if (e.target.closest('.fg-del')) { remember(); form.rows.splice(Number(e.target.closest('.fg-row').dataset.i), 1); redraw(); return; }
      // ทุกคนมา / ยกเลิกทั้งหมด act on the open tab only (17 Dec 2026)
      if (e.target.closest('[data-fg-all]')) { remember(); partIdx().forEach((i) => { form.rows[i].s = 'present'; }); redraw(); return; }
      if (e.target.closest('[data-fg-clear]')) { remember(); partIdx().forEach((i) => { form.rows[i].s = ''; }); redraw(); return; } // notes kept
      if (e.target.closest('[data-fg-add]')) { // typed names = homeroom tab
        const inp = card.querySelector('#fg-new'), v = inp.value.trim();
        if (!v) { inp.focus(); return; }
        if (form.rows.some((r) => r.n === v)) { toast('มีชื่อนี้ในรายการแล้ว', 'error'); return; }
        remember(); form.rows.push({ u: null, n: v.slice(0, 120), s: '', note: '', head: false }); redraw(); return;
      }
      if (e.target.closest('[data-fg-save]')) save(e.target.closest('[data-fg-save]'));
    });
    card.addEventListener('input', (e) => { if (e.target.classList.contains('fg-note')) form.rows[Number(e.target.closest('.fg-row').dataset.i)].note = e.target.value; });
  }
  async function save(btn) {
    const part = form.part, hp = part === 'head', rows = form.rows.filter((r) => inPart(r, part)), left = rows.filter((r) => !r.s);
    if (!rows.length) { toast('ยังไม่มีรายชื่อ', 'error'); return; }
    if (left.length) { toast(`ยังไม่ได้เลือกสถานะ ${left.length} คน: ${left.slice(0, 3).map((r) => r.n).join(', ')}${left.length > 3 ? ' …' : ''}`, 'error'); return; }
    const n = counts(rows), what = hp ? 'หัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ)' : 'ครูที่ปรึกษา ม.' + form.grade;
    const ok = await UI.confirm(`บันทึกเช็คชื่อ ${what} วันที่ ${thDate(form.day)}?`, {
      title: 'ยืนยันการบันทึก', ok: 'บันทึก', tone: 'info',
      html: `<p>มา ${n.present} · ไม่มา ${n.absent} · ไปราชการ ${n.official} · ลา ${n.leave} (มา ${pct(n)}%)</p><p class="muted small">ครูแต่ละคนได้รับแจ้งเตือนสถานะของตัวเองทันที${n.absent ? ' · คนที่ไม่มายื่นคำร้องได้' : ''}</p>` });
    if (!ok) return;
    btn.disabled = true;
    try {
      check(await Store.sb.rpc('flag_save', { p: { day: form.day, grade: hp ? HG : form.grade, seen: form.seen[part],
        entries: rows.map((r) => ({ u: r.u, n: r.n, s: r.s, note: r.note.trim() })) } }));
      await loadMonth(form.day.slice(0, 7), true);
      if (!hp && doneToday && form.day === doneToday.day) doneToday.grades.add(form.grade);
      if (window.Bell) Bell.update();
      await openForm(form.day, form.grade, part);
      { const c = find(form.day, hp ? HG : form.grade); toast(`บันทึกเช็คชื่อ ${what} แล้ว${c && c.saved_at ? ` · ${thTime(c.saved_at)} โดย ${c.by_name}` : ''}`, 'success'); }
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
      <p class="muted small">เวลานี้ใช้กับสรุปของระดับ ส่งถึงหัวหน้า / รองหัวหน้าระดับของระดับนั้น: จำนวนแต่ละสถานะ รายชื่อคนที่ไม่มา / ลา / ไปราชการ ไม่ส่งซ้ำเมื่อแก้ไข · ครูแต่ละคนได้รับแจ้งเตือนสถานะของตัวเองทันทีที่บันทึกเสมอ</p></div></details>`;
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
  const GRP = [['teach', 'ครูที่ปรึกษา', (e) => !e.h], ['head', 'หัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ)', (e) => !!e.h]];
  const entryRow = (e) => `<tr${e.u && e.u === me() ? ' class="fg-me"' : ''}><td>${esc(e.n)}${e.r ? `<div class="fg-room">ที่ปรึกษา ${esc(e.r)}</div>` : ''}</td><td>${badge(e.s)}</td><td>${esc(e.note || '')}</td></tr>`;
  function entryTables(list) {
    return GRP.map(([, l, f]) => { const es = list.filter(f); if (!es.length) return '';
      return `<h4 class="fg-grp">${l} <span class="muted small">${es.length} คน · มา ${pct(counts(es))}%</span></h4>
        <div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>ครู</th><th>สถานะ</th><th>หมายเหตุ</th></tr></thead><tbody>${es.map(entryRow).join('')}</tbody></table></div>`; }).join('');
  }
  // own status of a day: in this grade's row or the heads' row
  function myStatus(d, g) { const e = dayEntries(d, g).find((x) => x.u && x.u === me()); return e ? e.s : find(d, g) ? 'notme' : 'none'; }
  // central calendar (user, 22 Dec 2026: no grade picker on the summary): own status in any grade row / the heads row,
  // else 'notme' when any grade checked that day (= working day), else 'none'
  function myStatusAll(d) {
    for (const g of viewGrades()) { const s = myStatus(d, g); if (s !== 'none' && s !== 'notme') return s; }
    return openDays.has(d) || checks.some((c) => c.day === d) ? 'notme' : 'none';
  }
  const byLine = (d, g) => [find(d, g), find(d, HG)].filter(Boolean).map((c) => `${Number(c.grade) === HG ? 'หัวหน้าระดับ' : 'ม.' + c.grade} ${savedBy(c.by_name, c.saved_at)}`);
  // one day, every grade the person sees: heads once, then each grade that checked; edit buttons per grade (admin / heads, 60 days)
  function dayBody(day, edit) {
    const gs = viewGrades(), heads = headsOf(day, gs);
    const canEdit = edit && !Store.readOnly() && day <= today() && day >= addDays(today(), -60);
    const eb = canEdit ? writeGrades().filter((g) => gs.includes(g)).map((g) => `<button type="button" class="btn ${find(day, g) ? 'blue' : 'ghost'}" data-fg-edit="${g}">${icon('pencil', 'i16')}${find(day, g) ? 'แก้ไข' : 'เพิ่มเช็คชื่อ'} ม.${g}</button>`).join('') : '';
    const parts = gs.filter((g) => find(day, g)).map((g) => { const es = teachOf(find(day, g));
      return `<h3 class="fg-gh">ม.${g} <span class="muted small">${es.length} คน · มา ${pct(counts(es))}%</span></h3>${entryTables(es.slice().sort((a, b) => RANK[a.s] - RANK[b.s]))}<p class="muted small">${byLine(day, g)[0] || ''}</p>`; }).join('');
    const hp = heads.length ? `${entryTables(heads.slice().sort((a, b) => RANK[a.s] - RANK[b.s]))}${find(day, HG) ? `<p class="muted small">หัวหน้าระดับ ${savedBy(find(day, HG).by_name, find(day, HG).saved_at)}</p>` : ''}` : '';
    const all = [...heads, ...gs.flatMap((g) => teachOf(find(day, g)))];
    const missing = gs.filter((g) => !find(day, g));
    return `${eb ? `<div class="fg-rep no-print">${eb}</div>` : ''}${!all.length ? empty(holiday(day) ? 'วันหยุด (ไม่มีระดับใดเช็คชื่อ)' : 'วันนี้ยังไม่มีการบันทึก', 'calendar-x')
      : `${sumBar(counts(all))}${hp}${parts}${missing.length && !holiday(day) && closed(day) ? `<p class="muted small">ไม่ได้บันทึก: ${missing.map((g) => 'ม.' + g).join(' ')}</p>` : ''}`}`;
  }
  // day view on the page: the edit buttons open the day window, every table editable there (22 Dec 2026, no jump to the check tab)
  const bindEdit = (root, day) => root.querySelectorAll('[data-fg-edit]').forEach((b) => b.addEventListener('click', () => dayDialog(day)));
  // the day window edits in place (user, 22 Dec 2026: "ทุกแท็บเมื่อกดแล้วก็สามารถแก้ในหน้านี้ได้เลย"): heads + every grade the person
  // may write, status buttons + note on each row, one save per table (flag_save needs every row of a table to have a status)
  async function editSecs(day) {
    const gs = writeGrades().filter((g) => viewGrades().includes(g)), built = [];
    for (const g of gs) built.push(await build(day, g));
    if (!built.length) return [];
    const sec = (key, f, head) => ({ key, grade: head ? HG : f.grade, rows: f.rows.filter((r) => !!r.head === head).map((r) => ({ ...r })),
      seen: f.seen[head ? 'head' : 'teach'], old: f.old[head ? 'head' : 'teach'], by: f.by[head ? 'head' : 'teach'], at: f.at[head ? 'head' : 'teach'], dirty: false });
    return [...(canHead(day) ? [sec('head', built[0], true)] : []), ...built.map((f) => sec(String(f.grade), f, false))];
  }
  const secTitle = (s) => (s.key === 'head' ? 'หัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ)' : 'ม.' + s.grade);
  const secState = (s) => { const n = counts(s.rows.map((r) => ({ s: r.s || 'none' })));
    return `${s.dirty ? '<span class="badge b-warning">ยังไม่บันทึกการแก้ไข</span>' : s.old ? `<span class="badge b-success">${savedBy(s.by, s.at)}</span>` : '<span class="badge b-neutral">ยังไม่ได้เช็ค</span>'}
      <span class="muted small">${s.rows.length} คน · มา ${n.present} · ไม่มา ${n.absent} · ไปราชการ ${n.official} · ลา ${n.leave}${n.none ? ` · ยังไม่เลือก ${n.none}` : ''}</span>`; };
  function secHtml(s, k) {
    return `<details class="fg-sec" data-k="${k}" ${s.open ? 'open' : ''}><summary><b>${secTitle(s)}</b> <span class="fg-sst">${secState(s)}</span></summary>
      ${s.rows.length ? `<div class="fg-tools"><button type="button" class="btn green" data-ea>${icon('check-check', 'i16')}ทุกคนมา</button>
        <button type="button" class="btn primary" data-es>${icon('save', 'i16')}บันทึกตารางนี้</button>
        <span class="muted small">กดสถานะที่เลือกไว้ซ้ำเพื่อยกเลิก</span></div>
      <div class="fg-list">${s.rows.map((r, i) => `<div class="fg-row" data-i="${i}">
        <div class="fg-name">${esc(r.n)}${!r.u ? ' <span class="badge b-neutral">เพิ่มเอง</span>' : ''}${r.room ? `<div class="fg-room">${icon('door-open', 'i16')}ที่ปรึกษา ${esc(r.room)}</div>` : ''}</div>
        <div class="fg-seg" role="radiogroup" aria-label="สถานะของ ${esc(r.n)}">${ORDER.map((x) => `<button type="button" class="fg-b fg-${x}${r.s === x ? ' on' : ''}" data-s="${x}" aria-pressed="${r.s === x}">${ST[x][0]}</button>`).join('')}</div>
        <input class="input fg-note" maxlength="200" placeholder="หมายเหตุ" value="${esc(r.note)}" aria-label="หมายเหตุของ ${esc(r.n)}"></div>`).join('')}</div>`
        : empty('ยังไม่มีรายชื่อ · เพิ่มชื่อครูเองได้ที่แท็บ เช็คชื่อครู', 'users')}</details>`;
  }
  async function saveSec(day, s, btn) {
    const left = s.rows.filter((r) => !r.s);
    if (left.length) { toast(`ยังไม่ได้เลือกสถานะ ${left.length} คน: ${left.slice(0, 3).map((r) => r.n).join(', ')}${left.length > 3 ? ' …' : ''}`, 'error'); return false; }
    const n = counts(s.rows);
    const ok = await UI.confirm(`บันทึกเช็คชื่อ ${secTitle(s)} วันที่ ${thDate(day)}?`, { title: 'ยืนยันการบันทึก', ok: 'บันทึก', tone: 'info',
      html: `<p>มา ${n.present} · ไม่มา ${n.absent} · ไปราชการ ${n.official} · ลา ${n.leave} (มา ${pct(n)}%)</p>${n.absent ? '<p class="muted small">ครูที่สถานะเปลี่ยนได้รับแจ้งเตือนทันที · คนที่ไม่มายื่นคำร้องได้</p>' : ''}` });
    if (!ok) return false;
    btn.disabled = true;
    try {
      check(await Store.sb.rpc('flag_save', { p: { day, grade: s.grade, seen: s.seen, entries: s.rows.map((r) => ({ u: r.u, n: r.n, s: r.s, note: (r.note || '').trim() })) } }));
      await loadMonth(day.slice(0, 7), true);
      if (s.grade !== HG && doneToday && day === doneToday.day) doneToday.grades.add(s.grade);
      if (window.Bell) Bell.update();
      { const c = find(day, s.grade); toast(`บันทึกเช็คชื่อ ${secTitle(s)} แล้ว${c && c.saved_at ? ` · ${thTime(c.saved_at)} โดย ${c.by_name}` : ''}`, 'success'); }
      App.render(); return true;
    } catch (e) { toast(e.message, 'error'); btn.disabled = false; return false; }
  }
  function dayDialog(day) {
    // <div> wrapper: a table scroll box directly in the flex dialog body shrinks to nothing
    dialog({ title: `หน้าเสาธง · ${thDate(day)}`, size: 'lg', body: '<div class="fg-dlg"></div>', footer: `${myStatusAll(day) === 'absent' && !Store.readOnly() && day >= addDays(today(), -60) ? `<button type="button" class="btn primary" data-ap-go>${icon('file-pen-line', 'i16')}ยื่นคำร้อง</button>` : ''}<button type="button" class="btn ghost" data-close>ปิด</button>` });
    const go = document.querySelector('#dialog-root [data-ap-go]'); if (go) go.addEventListener('click', () => { asked = ''; document.querySelector('#dialog-root [data-close]').click(); location.hash = Apps.hashOf(base, { tab: 'appeal', d: day }); });
    const box = document.querySelector('#dialog-root .fg-dlg');
    const canEdit = writer() && !Store.readOnly() && day <= today() && day >= addDays(today(), -60);
    if (!canEdit) { box.innerHTML = dayBody(day, false); UI.refreshIcons(); return; }
    // the dialog is a <form>: Enter in a note box would submit = close it
    box.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });
    let secs = [];
    const draw = () => {
      const hs = headsOf(day, viewGrades()); // read-only here unless this person may save the heads' table
      const all = secs.flatMap((x) => x.rows).concat(canHead(day) ? [] : hs), miss = secs.filter((x) => x.key !== 'head' && !x.old).map((x) => 'ม.' + x.grade);
      box.innerHTML = `${sumBar(counts(all.map((r) => ({ s: r.s || 'none' }))))}
        <p class="muted small">แตะชื่อตารางเพื่อเปิด / ปิด · แก้สถานะได้ในหน้านี้ แล้วกดบันทึกของแต่ละตาราง${holiday(day) ? ' · ตอนนี้วันนี้นับเป็นวันหยุด (ไม่มีระดับใดเช็คชื่อ)' : ''}${miss.length && closed(day) && !holiday(day) ? ` · ไม่ได้บันทึก: ${miss.join(' ')}` : ''}</p>
        ${canHead(day) || !hs.length ? '' : `<h3 class="fg-gh">หัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ)</h3>${entryTables(hs)}`}
        ${secs.map(secHtml).join('')}`;
      UI.refreshIcons();
    };
    const load = async () => {
      box.innerHTML = `<p class="muted">${icon('loader', 'i16')} กำลังโหลด…</p>`; UI.refreshIcons();
      try { secs = await editSecs(day); } catch (e) { toast(e.message, 'error'); box.innerHTML = dayBody(day, false); UI.refreshIcons(); return; }
      if (!box.isConnected) return;
      secs.forEach((x) => { x.open = x.old || x.key === 'head' && !secs.some((y) => y.key !== 'head' && y.old); });
      draw();
    };
    const secOf = (el) => { const d = el.closest('.fg-sec'); return d ? [secs[Number(d.dataset.k)], d] : [null, null]; };
    const head = (s, d) => { d.querySelector('.fg-sst').innerHTML = secState(s); };
    box.addEventListener('toggle', (e) => { const [s, d] = secOf(e.target); if (s && d === e.target) s.open = d.open; }, true);
    box.addEventListener('click', async (e) => {
      const [s, d] = secOf(e.target); if (!s) return;
      const b = e.target.closest('.fg-b');
      if (b) {
        const row = b.closest('.fg-row'), r = s.rows[Number(row.dataset.i)];
        r.s = r.s === b.dataset.s ? '' : b.dataset.s; s.dirty = true;
        row.querySelectorAll('.fg-b').forEach((x) => { const on = x.dataset.s === r.s; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
        head(s, d); return;
      }
      if (e.target.closest('[data-ea]')) { s.rows.forEach((r) => { r.s = 'present'; }); s.dirty = true; s.open = true; draw(); return; }
      const sb = e.target.closest('[data-es]'); if (sb && await saveSec(day, s, sb)) await load();
    });
    box.addEventListener('input', (e) => { if (!e.target.classList.contains('fg-note')) return; const [s, d] = secOf(e.target); s.rows[Number(e.target.closest('.fg-row').dataset.i)].note = e.target.value; if (!s.dirty) { s.dirty = true; head(s, d); } });
    load();
  }
  const cell = (d, big) => {
    const s = myStatusAll(d), wk = dow(d) > 4, fut = d > today();
    const hol = s === 'none' && holiday(d);
    const cls = s === 'none' ? (wk ? 'fg-wk' : hol ? 'fg-hol' : 'fg-none') : s === 'notme' ? 'fg-rec' : 'fg-' + s;
    const lbl = s === 'none' ? (fut || wk ? '' : hol ? 'วันหยุด' : closed(d) ? 'ไม่ได้บันทึก' : 'ยังไม่บันทึก') : s === 'notme' ? 'บันทึกแล้ว' : ST[s][0];
    return `<button type="button" class="fg-day ${cls}${d === today() ? ' fg-today' : ''}" data-fg-day="${d}" ${fut ? 'disabled' : ''} aria-label="${esc(thDate(d))} ${lbl}">
      <span class="fg-dn">${Number(d.slice(8))}</span>${big || lbl ? `<span class="fg-dl">${lbl}</span>` : ''}</button>`;
  };
  function summaryHtml(q) {
    const view = ['d', 'w', 'm'].includes(q.v) ? q.v : q.d && !q.v ? 'd' : 'm';
    const at = /^\d{4}-\d{2}-\d{2}$/.test(q.d || '') ? q.d : today();
    let from, to, step, title;
    if (view === 'm') {
      from = at.slice(0, 7) + '-01'; to = addDays(addDays(from, 32).slice(0, 7) + '-01', -1); title = thMonth(from);
      step = (n) => { const t = new Date(from + 'T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() + n); return t.toISOString().slice(0, 10); };
    }
    else if (view === 'w') { from = addDays(at, -col(at)); to = addDays(from, 6); step = (n) => addDays(from, 7 * n); title = `${thDate(from)} – ${thDate(to)}`; }
    else { from = to = at; step = (n) => addDays(at, n); title = thDate(at); }
    const days = []; for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
    const href = (o) => Apps.hashOf(base, { tab: 'summary', v: view, d: at, ...o });
    lastRange = { from, to, g: 'all' };
    // totals of the range: own status counts + weekdays with no check
    const tot = { present: 0, absent: 0, leave: 0, official: 0 }; let none = 0;
    // writers: working days in the range where one of their grades did not check
    days.forEach((d) => { const s = myStatusAll(d); if (s in tot) tot[s]++;
      if (dow(d) < 5 && closed(d) && !holiday(d) && writeGrades().some((x) => !find(d, x))) none++; });
    const legend = `<div class="fg-legend">${ORDER.map((k) => `<span><i class="fg-sw fg-${k}"></i>${ST[k][0]}</span>`).join('')}<span><i class="fg-sw fg-hol"></i>วันหยุด (ไม่มีระดับใดเช็คชื่อ)</span><span><i class="fg-sw fg-rec"></i>บันทึกแล้ว (ไม่มีชื่อคุณ)</span></div>`;
    // "วันทำการที่ยังไม่บันทึก" only for heads / admins (user, 11 Dec 2026: not on the homeroom teacher's page)
    const stats = `<div class="grid ${writer() ? 'g5' : 'g4'}">${ORDER.map((k) => Apps.stat(k === 'present' ? 'check' : k === 'absent' ? 'x' : k === 'leave' ? 'calendar-off' : 'briefcase', ST[k][0], tot[k], 'วัน', ST[k][1] === 'blue' ? '' : ST[k][1], 'ของคุณในช่วงนี้')).join('')}
      ${writer() ? Apps.stat('calendar-x', 'วันทำการที่ยังไม่บันทึก', none, 'วัน', '', 'ระดับที่ดูแล (บางระดับยังไม่บันทึก)') : ''}</div>`;
    let body;
    if (view === 'd') {
      body = `<div class="card"><div class="card-body">${dayBody(at, true)}</div></div>`;
    } else if (view === 'w') {
      body = `<div class="card"><div class="card-body"><div class="fg-week">${days.map((d) => `<div><div class="fg-dow">${DOW[col(d)]}</div>${cell(d, true)}</div>`).join('')}</div></div></div>`;
    } else {
      const pad = col(from);
      body = `<div class="card"><div class="card-body"><div class="fg-cal">${DOW.map((x) => `<div class="fg-dow">${x}</div>`).join('')}${'<div></div>'.repeat(pad)}${days.map((d) => cell(d)).join('')}</div></div></div>`;
    }
    return `<div class="toolbar fg-bar no-print">
        <b>${viewGrades().length === 6 ? 'ทั้งโรงเรียน' : viewGrades().map((x) => 'ม.' + x).join(' ')}</b>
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
    const people = new Map(); // grade + (u or typed name) → totals; heads once for the school (key H:)
    const add = (k, g, e, h) => {
      if (!people.has(k)) people.set(k, { g, n: e.n, r: e.r || '', h, present: 0, absent: 0, leave: 0, official: 0 });
      const p = people.get(k); p.n = e.n; if (e.r) p.r = e.r; if (e.s in ST) p[e.s]++;
    };
    const grades = gs.map((g) => {
      const rows = days.map((d) => ({ d, c: find(d, g) }));
      rows.forEach(({ c }) => teachOf(c).forEach((e) => add(g + ':' + (e.u || 'n:' + e.n), g, e, false)));
      const done = rows.filter((x) => x.c);
      return { g, rows, done, hol: rows.filter((x) => !x.c && holiday(x.d, g)), miss: rows.filter((x) => !x.c && !holiday(x.d, g) && closed(x.d)), all: counts(done.flatMap((x) => teachOf(x.c))) };
    });
    const hrows = days.map((d) => ({ d, es: headsOf(d, gs) }));
    hrows.forEach(({ es }) => es.forEach((e) => add('H:' + (e.u || 'n:' + e.n), 0, e, true)));
    const hdone = hrows.filter((x) => x.es.length), head = counts(hdone.flatMap((x) => x.es));
    const teach = counts(grades.flatMap((x) => x.done.flatMap((y) => teachOf(y.c))));
    const all = counts([...grades.flatMap((x) => x.done.flatMap((y) => teachOf(y.c))), ...hdone.flatMap((x) => x.es)]);
    const hol = days.filter((d) => holiday(d));
    return { days, grades, heads: { rows: hrows, done: hdone, all: head }, hol, all, teach, head,
      people: [...people.values()].sort((a, b) => a.h - b.h || a.g - b.g || a.n.localeCompare(b.n, 'th')) };
  }
  // back-compat for one grade (tests)
  const reportOne = (from, to, g) => { const R = reportData(from, to, [g]), x = R.grades[0]; return { ...x, days: R.days, people: R.people }; };
  const pctOf = (p) => pct({ present: p.present, absent: p.absent, leave: p.leave, official: p.official });
  const gLabel = (gs) => (gs.length === 6 ? 'ทั้งโรงเรียน (ม.1–ม.6)' : gs.length > 1 ? 'ระดับชั้น ' + gs.map((g) => 'ม.' + g).join(', ') : 'ระดับชั้น ม.' + gs[0]);
  function reportHtml(from, to, gs) {
    if (!Array.isArray(gs)) gs = [gs];
    const R = reportData(from, to, gs), td = (v) => `<td class="num">${v}</td>`, many = gs.length > 1;
    const who = (es, k) => es.filter((e) => e.s === k).map((e) => esc(e.n) + (e.h ? ' (หัวหน้าระดับ)' : '')).join(', ');
    const dayCell = (x) => (holiday(x.d, gs[0]) ? 'วันหยุด' : closed(x.d) ? 'ไม่ได้บันทึก' : 'ยังไม่บันทึก');
    let sec = 1;
    const overview = `<section class="rp-sec"><h3>${sec++}. สรุปภาพรวม</h3>
      <p>วันจันทร์–ศุกร์ในช่วงนี้ ${R.days.length} วัน · วันหยุด (ไม่มีระดับใดเช็คชื่อ) ${R.hol.length} วัน ·
      รวมการมา ${R.all.present} ครั้ง ไม่มา ${R.all.absent} ลา ${R.all.leave} ไปราชการ ${R.all.official} (มา ${pct(R.all)}%)<br>
      ครูที่ปรึกษา มา ${pct(R.teach)}% · หัวหน้าระดับ / รองหัวหน้าระดับ มา ${pct(R.head)}%</p>
      <table class="rp-tbl"><thead><tr><th class="sh">ระดับชั้น</th><th class="num">เช็คชื่อแล้ว (วัน)</th><th class="num">ไม่ได้บันทึก (วัน)</th><th class="num">มา</th><th class="num">ไม่มา</th><th class="num">ลา</th><th class="num">ไปราชการ</th><th class="num">% มา</th></tr></thead><tbody>
      ${R.grades.map((x) => `<tr><td>ม.${x.g}</td>${td(x.done.length)}${td(x.miss.length)}${td(x.all.present)}${td(x.all.absent)}${td(x.all.leave)}${td(x.all.official)}${td(pct(x.all) + '%')}</tr>`).join('')}
      <tr><td>หัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ)</td>${td(R.heads.done.length)}<td class="num">-</td>${td(R.head.present)}${td(R.head.absent)}${td(R.head.leave)}${td(R.head.official)}${td(pct(R.head) + '%')}</tr>
      <tr class="rp-sum"><td>รวม</td>${td(R.grades.reduce((n, x) => n + x.done.length, 0))}${td(R.grades.reduce((n, x) => n + x.miss.length, 0))}${td(R.all.present)}${td(R.all.absent)}${td(R.all.leave)}${td(R.all.official)}${td(pct(R.all) + '%')}</tr></tbody></table></section>`;
    // homeroom teachers and heads apart (17 Dec 2026)
    const personTable = (ps, gcol) => `<table class="rp-tbl"><thead><tr><th class="sh">ที่</th>${gcol ? '<th>ระดับ</th>' : ''}<th>ชื่อ - สกุล</th><th>ห้องที่ปรึกษา</th><th class="num">มา</th><th class="num">ไม่มา</th><th class="num">ลา</th><th class="num">ไปราชการ</th><th class="num">% มา</th></tr></thead><tbody>
      ${ps.map((p, i) => `<tr><td class="num">${i + 1}</td>${gcol ? `<td>ม.${p.g}</td>` : ''}<td>${esc(p.n)}</td><td>${esc(p.r)}</td>${td(p.present)}${td(p.absent)}${td(p.leave)}${td(p.official)}${td(pctOf(p) + '%')}</tr>`).join('')}</tbody></table>`;
    const pn = sec++;
    const persons = `<section class="rp-sec"><h3>${pn}. สรุปรายบุคคล</h3>
      ${R.people.length ? GRP.map(([k, l], j) => { const ps = R.people.filter((p) => (k === 'head') === p.h); return `<h4>${pn}.${j + 1} ${l} (${ps.length} คน)</h4>${ps.length ? personTable(ps, many && k !== 'head') : '<p class="muted">ไม่มีรายชื่อ</p>'}`; }).join('') : '<p class="muted">ยังไม่มีการบันทึกในช่วงนี้</p>'}</section>`;
    // per day: one grade = counts + names; several grades = % มา per grade (names would run for pages)
    const daily = `<section class="rp-sec"><h3>${sec++}. รายวัน</h3>${!many ? `<p class="muted">ตัวเลข = ครูที่ปรึกษา ม.${gs[0]} และหัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ) ของวันนั้น</p><table class="rp-tbl"><thead><tr><th>วันที่</th><th class="num">มา</th><th class="num">ไม่มา</th><th class="num">ลา</th><th class="num">ไปราชการ</th><th>ไม่มา / ลา / ไปราชการ</th></tr></thead><tbody>
      ${R.grades[0].rows.map((x, i) => { const es = [...teachOf(x.c), ...R.heads.rows[i].es]; if (!es.length) return `<tr><td>${esc(thDate(x.d))}</td><td colspan="5">${dayCell(x)}</td></tr>`;
        const n = counts(es), parts = [['absent', 'ไม่มา'], ['leave', 'ลา'], ['official', 'ไปราชการ']].map(([k, l]) => (n[k] ? `${l}: ${who(es, k)}` : '')).filter(Boolean);
        return `<tr><td>${esc(thDate(x.d))}</td>${td(n.present)}${td(n.absent)}${td(n.leave)}${td(n.official)}<td>${parts.join(' · ') || '-'}</td></tr>`; }).join('')}</tbody></table>`
      : `<p>ตัวเลขคือ % ครูที่มา ของแต่ละระดับ · รายชื่อคนที่ไม่มาดูในไฟล์ Excel แผ่น "รายวัน"</p><table class="rp-tbl"><thead><tr><th>วันที่</th>${gs.map((g) => `<th class="num">ม.${g}</th>`).join('')}<th class="num">หัวหน้าระดับ</th></tr></thead><tbody>
      ${R.days.map((d, i) => (R.hol.includes(d) ? `<tr><td>${esc(thDate(d))}</td><td colspan="${gs.length + 1}">วันหยุด</td></tr>`
        : `<tr><td>${esc(thDate(d))}</td>${R.grades.map((x) => { const r = x.rows[i]; return r.c ? td(pct(counts(teachOf(r.c))) + '%') : `<td class="num">${closed(d) ? '—' : ''}</td>`; }).join('')}${R.heads.rows[i].es.length ? td(pct(counts(R.heads.rows[i].es)) + '%') : `<td class="num">${closed(d) ? '—' : ''}</td>`}</tr>`)).join('')}</tbody></table>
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
    add([['ระดับชั้น', 'เช็คชื่อแล้ว (วัน)', 'ไม่ได้บันทึก (วัน)', 'มา', 'ไม่มา', 'ลา', 'ไปราชการ', '% มา']].concat(R.grades.map((x) => ['ม.' + x.g, x.done.length, x.miss.length, x.all.present, x.all.absent, x.all.leave, x.all.official, pct(x.all)]),
      [['หัวหน้าระดับ / รองหัวหน้าระดับ (ทุกระดับ)', R.heads.done.length, '', R.head.present, R.head.absent, R.head.leave, R.head.official, pct(R.head)]]), 'สรุประดับ');
    const grpOf = (h) => (h ? 'หัวหน้าระดับ / รองหัวหน้าระดับ' : 'ครูที่ปรึกษา');
    add([['ระดับชั้น', 'กลุ่ม', 'ชื่อ - สกุล', 'ห้องที่ปรึกษา', 'มา', 'ไม่มา', 'ลา', 'ไปราชการ', '% มา']].concat(R.people.map((p) => [p.h ? 'ทุกระดับ' : 'ม.' + p.g, grpOf(p.h), p.n, p.r, p.present, p.absent, p.leave, p.official, pctOf(p)])), 'สรุปรายคน');
    const day = [['วันที่', 'ระดับชั้น', 'กลุ่ม', 'ชื่อ - สกุล', 'ห้องที่ปรึกษา', 'สถานะ', 'หมายเหตุ', 'ผู้บันทึก']];
    R.days.forEach((d, i) => R.grades.forEach((x) => { const c = x.rows[i].c;
      if (!c) day.push([d, 'ม.' + x.g, '', '', '', holiday(d, x.g) ? 'วันหยุด' : closed(d) ? 'ไม่ได้บันทึก' : 'ยังไม่บันทึก', '', '']);
      else teachOf(c).forEach((e) => day.push([d, 'ม.' + x.g, grpOf(false), e.n, e.r || '', ST[e.s] ? ST[e.s][0] : '', e.note || '', c.by_name || ''])); }));
    R.heads.rows.forEach(({ d, es }) => es.forEach((e) => day.push([d, 'ทุกระดับ', grpOf(true), e.n, e.r || '', ST[e.s] ? ST[e.s][0] : '', e.note || '', (find(d, HG) || {}).by_name || ''])));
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
    const w0 = addDays(at, -col(at));
    return [at.slice(0, 7), w0.slice(0, 7), addDays(w0, 6).slice(0, 7)];
  };

  // ---- คำร้อง (user, 23–24 Dec 2026): a teacher marked ไม่มา files a reason + required evidence (pictures / PDF); only admins, the deputy
  // director or accounts given the switch flag_judge decide; approved = the check says มา, refused = stays ไม่มา (flag_appeal_* RPCs)
  const BUCKET = 'flag-files';
  const judge = () => !Store.readOnly() && Store.appOk('flag') && (Store.isAdmin() || ['deputy_director', 'flag_judge'].some((k) => ((Store.user() || {}).apps || {})[k] === true));
  const isPdf = (p) => /\.pdf$/i.test(p);
  const AST = { pending: ['รอพิจารณา', 'b-warning'], approved: ['อนุมัติแล้ว', 'b-success'], rejected: ['ไม่อนุมัติ', 'b-danger'], cancelled: ['ยกเลิกแล้ว', 'b-neutral'] };
  let myDays = []; // [{d, s}] own statuses of the last 60 days (rpc flag_my_days: works with the app switched off for the person, 25 Dec 2026)
  let appeals = null, waiting = 0, asked = ''; // waiting: bell count for judges; asked: day whose window already opened by itself
  async function loadAppeals() {
    const [rows, days] = await Promise.all([Store.sb.from('flag_appeals').select('id,user_id,by_name,room,day,want,reason,photos,status,review_name,review_at,review_note,at').order('at', { ascending: false }).limit(300).then(check), Store.sb.rpc('flag_my_days').then(check)]);
    myDays = (days || []).map((x) => ({ d: String(x.d).slice(0, 10), s: x.s })); appeals = rows || [];
    if (judge()) waiting = toJudge().length;
  }
  const toJudge = () => (appeals || []).filter((a) => a.status === 'pending' && a.user_id !== me());
  const appealOf = (day) => (appeals || []).find((a) => a.user_id === me() && a.day === day && a.status !== 'cancelled'); // newest first
  const absentDays = () => [...new Set([...myDays.filter((x) => x.s === 'absent').map((x) => x.d), ...checks.filter((c) => c.day >= addDays(today(), -60) && c.entries.some((e) => e.u && e.u === me() && e.s === 'absent')).map((c) => c.day)])].sort().reverse();
  const canFile = (day) => { const a = appealOf(day); return !Store.readOnly() && (!a || a.status !== 'pending') && absentDays().includes(day); };
  const resultLine = (a) => (a.review_name ? `<p class="muted small">${a.status === 'approved' ? 'อนุมัติ' : 'ไม่อนุมัติ'}โดย ${esc(a.review_name)}${a.review_at ? ' · ' + esc(thTime(a.review_at)) : ''}${a.review_note ? ' · ' + esc(a.review_note) : ''}</p>` : '');
  // own request while waiting = the status only (user, 24 Dec 2026)
  const appealInfo = (a, own) => `<div class="fg-ap" data-ap="${esc(a.id)}"><div class="fg-ap-h"><b>${own ? '' : esc(a.by_name) + ' · '}${esc(thDate(a.day))}</b> <span class="badge ${AST[a.status][1]}">${AST[a.status][0]}</span></div>
      ${own && a.status === 'pending' ? '' : `${!own && a.room ? `<div class="muted small">ที่ปรึกษา ${esc(a.room)}</div>` : ''}
      <p class="fg-ap-r">${esc(a.reason)}</p>
      <div class="fg-ap-p">${(a.photos || []).map((p, i) => `<button type="button" data-ap-pic="${esc(p)}" aria-label="เปิดหลักฐานที่ ${i + 1}">${isPdf(p) ? `<span class="fg-ap-pdf">${icon('file-text')}PDF</span>` : UI.picImg(BUCKET, p, 'alt="" loading="lazy"')}</button>`).join('')}</div>
      ${resultLine(a)}`}
      ${a.status === 'pending' && !own && !Store.readOnly() ? `<div class="fg-ap-b"><button type="button" class="btn green" data-ap-act="approve">${icon('check', 'i16')}อนุมัติ (บันทึกว่ามา)</button><button type="button" class="btn accent" data-ap-act="reject">${icon('x', 'i16')}ไม่อนุมัติ</button></div>` : ''}</div>`;
  function statusDialog(a) {
    dialog({ title: `คำร้อง · ${thDate(a.day)}`, size: 'sm', body: `<div class="fg-ap-st"><span class="badge ${AST[a.status][1]}">${AST[a.status][0]}</span>${a.status === 'pending' ? '' : `<p>สถานะในระบบ: ${badge(a.status === 'approved' ? a.want : 'absent')}</p>${resultLine(a)}`}</div>`,
      footer: '<button type="button" class="btn ghost" data-close>ปิด</button>' });
  }
  function appealHtml() {
    const days = absentDays(), mine = appeals.filter((a) => a.user_id === me()), todo = judge() ? toJudge() : [], done = judge() ? appeals.filter((a) => a.user_id !== me() && ['approved', 'rejected'].includes(a.status)).slice(0, 30) : [];
    const free = days.filter((d) => !appealOf(d) || appealOf(d).status !== 'pending');
    const card = (ic, title, body) => `<div class="card"><div class="card-head"><h3>${icon(ic, 'i16')} ${title}</h3></div><div class="card-body">${body}</div></div>`;
    return `${judge() ? card('inbox', `คำร้องรอพิจารณา (${todo.length})`, todo.length ? `<div class="fg-aps">${todo.map((a) => appealInfo(a, false)).join('')}</div>` : empty('ไม่มีคำร้องรอพิจารณา', 'check-check')) : ''}
      ${card('flag', 'วันที่ฉันถูกเช็คว่าไม่มา (60 วัน)', free.length ? free.map((d) => { const a = appealOf(d);
        return `<div class="fg-ap-d"><span><b>${esc(thDate(d))}</b> ${badge('absent')}${a ? ` <span class="badge ${AST[a.status][1]}">คำร้องเดิม: ${AST[a.status][0]}</span>` : ''}</span>${canFile(d) ? `<button type="button" class="btn primary" data-ap-new="${d}">${icon('file-pen-line', 'i16')}ยื่นคำร้อง</button>` : ''}</div>`; }).join('') : empty('ไม่มีวันที่ต้องยื่นคำร้อง', 'check-check'))}
      ${mine.length ? card('history', 'คำร้องของฉัน', `<div class="fg-aps">${mine.map((a) => appealInfo(a, true)).join('')}</div>`) : ''}
      ${done.length ? card('archive', 'พิจารณาแล้วล่าสุด', `<div class="fg-aps">${done.map((a) => appealInfo(a, false)).join('')}</div>`) : ''}`;
  }
  const myDaysHtml = () => `<div class="card"><div class="card-head"><h3>${icon('calendar-check', 'i16')} สถานะของฉันล่าสุด</h3></div><div class="card-body">${myDays.length ? myDays.slice(0, 10).map((x) => `<div class="fg-ap-d"><b>${esc(thDate(x.d))}</b>${badge(x.s)}</div>`).join('') : empty('ยังไม่มีการเช็คชื่อ', 'calendar')}</div></div>`;
  function appealDialog(day) {
    const d = dialog({ title: 'ยื่นคำร้องกรณีมีเหตุจำเป็น', submitLabel: 'ยื่นคำร้อง',
      body: `<div class="notice info">${icon('flag', 'i16')} <span>${esc(thDate(day))} ไม่มาปฏิบัติหน้าที่กิจกรรมหน้าเสาธง · รองผู้อำนวยการกลุ่มบริหารกิจการนักเรียนเป็นผู้พิจารณา ถ้าอนุมัติจะบันทึกว่ามา</span></div>
        <div class="field"><label>เหตุผลความจำเป็น <span class="req">*</span></label><textarea class="textarea" name="reason" rows="4" minlength="5" maxlength="1000" required placeholder="เช่น คุมนักเรียนที่ประตูหน้าโรงเรียนตั้งแต่ 07:30 น."></textarea></div>
        <div class="field"><label>รูปภาพหรือเอกสารประกอบ <span class="req">*</span></label><input class="input lf-file" type="file" id="ap-photos" accept="image/*,application/pdf,.pdf" multiple required><div class="muted small" id="ap-n">ต้องแนบ 1–3 ไฟล์ (รูปภาพ หรือ PDF ไม่เกิน 10 MB)</div></div>`,
      onSubmit: async (v) => {
        const files = [...d.form.querySelector('#ap-photos').files], pdf = (f) => f.type === 'application/pdf' || isPdf(f.name);
        const bad = !files.length ? 'ต้องแนบรูปภาพหรือเอกสารประกอบอย่างน้อย 1 ไฟล์' : files.length > 3 ? 'แนบได้ไม่เกิน 3 ไฟล์' : files.some((f) => !pdf(f) && !/^image\//.test(f.type)) ? 'แนบได้เฉพาะรูปภาพหรือไฟล์ PDF'
          : files.some((f) => pdf(f) && f.size > 10485760) ? 'ไฟล์ PDF ใหญ่เกิน 10 MB' : v.reason.trim().length < 5 ? 'ใส่เหตุผลอย่างน้อย 5 ตัวอักษร' : '';
        if (bad) { toast(bad, 'error'); return false; }
        try {
          const id = crypto.randomUUID(), photos = [];
          for (const [i, f] of files.entries()) { const doc = pdf(f), path = `${id}/proof-${Date.now()}-${i}.${doc ? 'pdf' : 'jpg'}`; check(await Store.sb.storage.from(BUCKET).upload(path, doc ? new Blob([f], { type: 'application/pdf' }) : await UI.shrinkImage(f, 1600, 0.85), { contentType: doc ? 'application/pdf' : 'image/jpeg' })); photos.push(path); }
          check(await Store.sb.rpc('flag_appeal_save', { p: { id, day, reason: v.reason.trim(), photos } }));
          (async () => { for (const p of photos) await Store.driveSync(BUCKET, p); })(); // Drive copy in the background, one by one (its lock times out on parallel calls)
        } catch (e) { toast(e.message, 'error'); return false; }
        toast('ยื่นคำร้องแล้ว', 'success');
        d.close(); appeals = null; asked = day; App.render(); statusDialog({ day, status: 'pending' }); return false;
      } });
    d.form.querySelector('#ap-photos').addEventListener('change', (e) => { const n = e.target.files.length; d.form.querySelector('#ap-n').textContent = n ? `เลือกแล้ว ${n} ไฟล์${n > 3 ? ' · เกิน 3 ไฟล์' : ''}` : 'ต้องแนบ 1–3 ไฟล์ (รูปภาพ หรือ PDF ไม่เกิน 10 MB)'; });
  }
  async function appealAct(a, act) {
    const run = async (note) => { check(await Store.sb.rpc('flag_appeal_action', { p_id: a.id, p_action: act, p_note: note || '' }));
      if (act === 'approve') { loadedMonths.delete(a.day.slice(0, 7)); if (form && form.day === a.day) form = null; } }; // the check changed
    const after = (msg) => { appeals = null; toast(msg, 'success'); App.render(); };
    const fail = (e) => { toast(e.message, 'error'); appeals = null; App.render(); };
    if (act === 'reject') {
      const d = dialog({ title: 'ไม่อนุมัติคำร้อง', size: 'sm', submitLabel: 'ไม่อนุมัติ', submitClass: 'accent', undo: false,
        body: `<p>${esc(a.by_name)} · ${esc(thDate(a.day))} · สถานะจะคงไว้ว่าไม่มา</p><div class="field"><label>เหตุผล (ครูจะเห็นข้อความนี้) <span class="req">*</span></label><textarea class="textarea" name="note" rows="3" maxlength="500" required></textarea></div>`,
        onSubmit: async (v) => { if (!v.note.trim()) { toast('ใส่เหตุผล', 'error'); return false; } try { await run(v.note.trim()); d.close(); after('ไม่อนุมัติคำร้องแล้ว'); } catch (e) { d.close(); fail(e); } return false; } });
      return;
    }
    if (!await UI.confirm(`อนุมัติคำร้องของ ${a.by_name} วันที่ ${thDate(a.day)}? ระบบจะบันทึกว่า "มา"`, { title: 'อนุมัติคำร้อง', ok: 'อนุมัติ', cancel: 'กลับ', tone: 'info' })) return;
    try { await run(); after('อนุมัติแล้ว · บันทึกว่ามาเรียบร้อย'); } catch (e) { fail(e); }
  }
  function bindAppeals(root, q) {
    root.querySelectorAll('[data-ap-new]').forEach((b) => b.addEventListener('click', () => appealDialog(b.dataset.apNew)));
    root.querySelectorAll('[data-ap-act]').forEach((b) => b.addEventListener('click', () => { const a = appeals.find((x) => x.id === b.closest('[data-ap]').dataset.ap); if (a) appealAct(a, b.dataset.apAct); }));
    root.querySelectorAll('[data-ap-pic]').forEach((b) => b.addEventListener('click', async () => {
      if (isPdf(b.dataset.apPic)) { // the tab opens inside the tap (a later window.open would be blocked)
        const w = window.open('', '_blank'), url = (await Store.signedUrls(BUCKET, [b.dataset.apPic]).catch(() => new Map())).get(b.dataset.apPic);
        if (url && w) { w.opener = null; w.location.href = url; } else { if (w) w.close(); toast('เปิดเอกสารไม่สำเร็จ ลองอีกครั้ง', 'error'); }
        return;
      }
      dialog({ title: 'หลักฐาน', body: `<div>${UI.picImg(BUCKET, b.dataset.apPic, 'class="photo-full" alt="รูปหลักฐาน"')}</div>`, footer: '<button type="button" class="btn ghost" data-close>ปิด</button>' });
      UI.hydratePhotos(document.getElementById('dialog-root'));
    }));
    // opened from the notice: the window comes up by itself, once
    if (q.d && asked !== q.d) { const a = appealOf(q.d); if (a) { asked = q.d; statusDialog(a); } else if (canFile(q.d)) { asked = q.d; appealDialog(q.d); } }
    if (window.Bell) Bell.update();
  }

  const tabsBar = (tabs, cur) => `<div class="tabs no-print">${tabs.map(([k, l]) => `<button data-action="go" data-href="${base}?tab=${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const app = {
    id: 'flag', name: 'กิจกรรมหน้าเสาธง', short: 'หน้าเสาธง', icon: 'flag', rule: '', staffOnly: true, show, own: true,
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report: () => null,
    page(q) {
      const own = !show() || !Store.appOk('flag'); // no app: only the own statuses and คำร้อง (every teacher gets the notice)
      const tabs = own ? [['appeal', 'คำร้อง']] : [...(writer() ? [['check', 'เช็คชื่อครู']] : []), ['summary', 'สรุปผลกิจกรรมหน้าเสาธง'], ['appeal', 'คำร้อง' + (judge() && waiting ? ` (${waiting})` : '')]];
      const tab = own ? 'appeal' : tabs.some(([k]) => k === q.tab) ? q.tab : writer() && !q.d ? 'check' : 'summary';
      const loading = (p) => ({ title: this.name, html: tabsBar(tabs, tab) + `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`, after: () => p.then(() => App.render()).catch((e) => toast(e.message, 'error')) });
      if (tab === 'check') {
        const gs = writeGrades(), g = gs.includes(Number(q.g)) ? Number(q.g) : gs[0];
        const d = /^\d{4}-\d{2}-\d{2}$/.test(q.d || '') && q.d <= today() && q.d >= addDays(today(), -60) ? q.d : today();
        if (!form || form.day !== d || form.grade !== g) return loading(openForm(d, g));
        if (!dg) return loading(loadDg()); // a notice came: read the rights again, keep the ticks
        if (q.part === 'head' && !partAsked) form.part = 'head'; // opened from the delegation notice: once
        partAsked = q.part === 'head';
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
      if (tab === 'appeal') {
        if (!appeals) return loading(loadAppeals());
        return { title: this.name, html: tabsBar(tabs, tab) + appealHtml() + (own ? myDaysHtml() : ''), after: () => bindAppeals(document.getElementById('content'), q) };
      }
      const p = need(monthsOf(q)); if (p) return loading(p);
      return { title: this.name, html: tabsBar(tabs, tab) + summaryHtml(q),
        after: () => {
          const root = document.getElementById('content');
          root.querySelectorAll('[data-fg-day]').forEach((b) => b.addEventListener('click', () => dayDialog(b.dataset.fgDay)));
          bindEdit(root, /^\d{4}-\d{2}-\d{2}$/.test(q.d || '') ? q.d : today());
          const pr = root.querySelector('[data-fg-print]'), xl = root.querySelector('[data-fg-xlsx]');
          if (pr) pr.addEventListener('click', () => reportDialog('print'));
          if (xl) xl.addEventListener('click', () => reportDialog('xlsx'));
        } };
    },
  };
  window.FlagApp = { show, forMe, loadToday, toJudge: () => (judge() ? waiting : 0), stale: () => { appeals = null; dg = null; loadedMonths.clear(); }, _test: { app, setDg: (x) => { dg = x; }, canHead, dgHtml, setMyDays: (l) => { myDays = l; }, appealHtml, absentDays, canFile, judge, setAppeals: (a) => { appeals = a; }, setHeads: (h) => { heads = h; }, counts, pct, myStatus, holiday, reportData: reportOne, reportAll: reportData, reportHtml, monthsIn, winOpen, openDays, today: (day, gs) => { doneToday = { day, grades: new Set(gs) }; }, set: (c) => { checks = c; c.forEach((x) => loadedMonths.add(x.day.slice(0, 7))); }, summaryHtml, dow, col, myStatusAll, dayBody } };
  Apps.all.push(app);
})();
