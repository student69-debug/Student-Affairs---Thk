/* ปค.04 แบบบันทึกพฤติกรรมการกระทำความผิด + การดำเนินการเพื่อปรับเปลี่ยนพฤติกรรม (แอปพฤติกรรม, user 4 Dec 2026;
   spec docs/superpowers/specs/2026-12-04-pk04-design.md)
   หัวหน้าระดับ / สารวัตร / ผู้ดูแล กรอก ปค.04 → ตัดคะแนนตามข้อระเบียบ (pk04_save) → ใบพิมพ์มีช่องเซ็นด้วยปากกา
   นักเรียนส่งรูปรายงานตัว / บำเพ็ญประโยชน์วันละครั้ง (หน้านักเรียน, parent.js) → หัวหน้าระดับของระดับนั้นอนุมัติ = 1 วัน
   ทุกขั้นตรวจสิทธิ์ในฐานข้อมูล */
(function () {
  const { esc, fmtDate, icon, fullName, klass, empty, dialog, toast } = UI;
  const sb = () => Store.sb;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const KIND = { report: 'รายงานตัว', service: 'บำเพ็ญประโยชน์' };
  const HOUSES = ['เหลือง', 'เขียว', 'ฟ้า', 'ชมพู', 'แสด']; // คณะสี (user, 9 Dec 2026)
  const role = () => (Store.user() || {}).role;
  const me = () => (Store.user() || {}).id;
  const canFile = () => ['admin', 'grade_head', 'inspector'].includes(role()) || Store.dutyOk('beh_record');
  // mirrors pk04_task_review (buttons only)
  const canReview = (sid) => { const s = Store.student(sid); return Store.isAdmin() || (role() === 'grade_head' && !!s && Store.myGrades().includes(Number(s.grade))) || (!!s && Store.dutyOk('beh_task', s.grade)); };
  const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  let list = [], tasks = [], waiting = [], loaded = false;

  async function load() {
    const [a, b] = await Promise.all([sb().from('behavior_pk04').select('*').order('at', { ascending: false }).limit(500),
      sb().from('behavior_tasks').select('*').order('at', { ascending: true }).limit(3000)]);
    list = check(a) || []; tasks = check(b) || []; loaded = true;
    waiting = tasks.filter((t) => t.status === 'pending');
    return list;
  }
  // the bell only needs the waiting ones (one small request; full lists load on the tab)
  async function loadWaiting() {
    waiting = check(await sb().from('behavior_tasks').select('id,student_id,kind,day,status').eq('status', 'pending').limit(500)) || [];
  }
  const forMe = () => waiting.filter((t) => canReview(t.student_id));

  const nameOf = (x) => { const s = Store.student(x.student_id); return s ? fullName(s) : [x.info && x.info.prefix, x.info && x.info.first, x.info && x.info.last].filter(Boolean).join(' ') || x.student_id; };
  const done = (x, kind) => tasks.filter((t) => t.pk04_id === x.id && t.kind === kind && t.status === 'approved').length;
  const progress = (x) => ['report', 'service'].filter((k) => x[k + '_days'] > 0)
    .map((k) => { const n = done(x, k), d = x[k + '_days']; return `<span class="badge ${n >= d ? 'b-success' : 'b-info'}">${KIND[k]} ${n} / ${d} วัน</span>`; }).join(' ');
  const rule = (id) => Store.data.behavior.rules.find((r) => r.id === id);
  const textMatch = (x, q) => !q || [x.student_id, nameOf(x), x.info && `ม.${x.info.grade}/${x.info.room}`].join(' ').toLowerCase().includes(q.toLowerCase());

  /* ---------- tab "แบบบันทึกพฤติกรรม (ปค.04)" ---------- */
  const html = (tab) => `<div id="pk-box" data-tab="${esc(tab)}"><div class="card"><div class="card-body">${icon('loader', 'i16')} กำลังโหลด…</div></div></div>`;
  async function after() {
    try { await load(); } catch (e) { const el = document.getElementById('pk-box'); if (el) el.innerHTML = `<div class="notice warn">${esc(e.message)}</div>`; return; }
    draw();
  }
  let q = '';
  function draw() {
    const el = document.getElementById('pk-box');
    if (!el) return;
    el.innerHTML = el.dataset.tab === 'adjust' ? adjustHtml() : listHtml();
    UI.refreshIcons(); UI.hydratePhotos(el);
    el.onclick = onClick;
    const s = el.querySelector('#pk-q');
    if (s) s.addEventListener('input', () => { q = s.value; const pos = s.selectionStart; draw(); const n = document.getElementById('pk-q'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
  }
  const searchBox = () => `<div class="card-body" style="padding-bottom:0" data-keep><div class="field" style="max-width:420px"><label>ค้นหานักเรียน</label><input class="input" id="pk-q" value="${esc(q)}" placeholder="รหัส ชื่อ-นามสกุล หรือชั้น เช่น ม.2/5" autocomplete="off"></div></div>`;
  function listHtml() {
    const rows = list.filter((x) => textMatch(x, q));
    return `<div class="card"><div class="card-head"><div><h3>แบบบันทึกพฤติกรรมการกระทำความผิดของนักเรียน (ปค.04)</h3><div class="muted small">ตัดคะแนนในระบบทันทีที่บันทึก · ใบพิมพ์มีช่องลงลายมือชื่อด้วยปากกา</div></div>
      ${canFile() ? `<button class="btn primary sm" data-pk="new">${icon('file-plus', 'i16')}กรอกแบบ ปค.04</button>` : ''}</div>${searchBox()}
      ${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่</th><th>นักเรียน</th><th>พฤติกรรมการกระทำความผิด</th><th>การดำเนินการ</th><th></th></tr></thead><tbody>
      ${rows.map((x) => { const r = rule(x.rule_id); return `<tr><td class="small" style="white-space:nowrap">${fmtDate(x.day)}</td><td>${Apps.sLink(x.student_id)}</td>
        <td>${esc(x.offense.length > 120 ? x.offense.slice(0, 120) + '…' : x.offense)}<div class="muted small">ผู้บันทึก ${esc(x.by_name || '')}</div></td>
        <td class="small">${x.points ? `<span class="pts-neg">${x.points}</span> ${esc(r ? (r.code ? r.code + ' ' : '') + r.name : '')}<br>` : ''}${x.warn ? 'ว่ากล่าวตักเตือน<br>' : ''}${progress(x)}${x.probation ? '<br>ทำทัณฑ์บน' : ''}</td>
        <td style="white-space:nowrap;text-align:right"><button class="icon-btn" title="ดู / พิมพ์ ปค.04" data-pk="view" data-id="${esc(x.id)}">${icon('printer', 'i16')}</button>${Store.isAdmin() || x.by_user === me() ? `<button class="icon-btn" title="ลบ" data-pk="delete" data-id="${esc(x.id)}">${icon('trash-2', 'i16')}</button>` : ''}</td></tr>`; }).join('')}
      </tbody></table></div>` : empty(q ? 'ไม่พบนักเรียนที่ค้นหา' : 'ยังไม่มีแบบบันทึก ปค.04', 'file-text')}</div>`;
  }
  /* ---------- tab "การดำเนินการเพื่อปรับเปลี่ยนพฤติกรรม" ---------- */
  function adjustHtml() {
    const orders = list.filter((x) => x.report_days + x.service_days > 0 && textMatch(x, q));
    const ids = new Set(orders.map((x) => x.id));
    const pend = tasks.filter((t) => t.status === 'pending' && ids.has(t.pk04_id));
    const card = (t) => { const x = list.find((y) => y.id === t.pk04_id) || {}; const mine = canReview(t.student_id);
      return `<div class="pk-task">${UI.picImg('behavior-tasks', t.photo, 'class="pk-task-pic" alt="รูปที่นักเรียนส่ง" data-full="1"')}
        <div class="grow"><div><b>${esc(KIND[t.kind])}</b> · ${Apps.sLink(t.student_id)}</div>
        <div class="muted small">วันที่ ${fmtDate(t.day)} · ส่งเวลา ${esc(new Date(t.at).toTimeString().slice(0, 5))} น. · ${progress(x)}</div>${t.note ? `<div class="small">${esc(t.note)}</div>` : ''}
        ${mine ? `<div class="actions" style="margin-top:6px"><button class="btn primary sm" data-pk="ok" data-id="${esc(t.id)}">${icon('check', 'i16')}อนุมัติ (นับ 1 วัน)</button><button class="btn ghost sm" data-pk="no" data-id="${esc(t.id)}">${icon('x', 'i16')}ไม่อนุมัติ</button></div>` : '<div class="muted small">รอหัวหน้าระดับของระดับชั้นนี้อนุมัติ</div>'}</div></div>`; };
    return `<div class="card"><div class="card-head"><div><h3>การดำเนินการเพื่อปรับเปลี่ยนพฤติกรรม</h3><div class="muted small">นักเรียนส่งรูปรายงานตัว / บำเพ็ญประโยชน์จากหน้านักเรียน · หัวหน้าระดับอนุมัติแล้วนับเป็น 1 วัน</div></div></div>${searchBox()}
      <div class="card-body"><h4 style="margin:0 0 8px">รออนุมัติ <span class="badge ${pend.length ? 'b-warning' : 'b-neutral'}">${pend.length}</span></h4>
      ${pend.length ? `<div class="pk-tasks">${pend.map(card).join('')}</div>` : '<div class="muted small">ไม่มีรายการรออนุมัติ</div>'}</div>
      <div class="card-body" style="padding-top:0"><h4 style="margin:0 0 8px">ความคืบหน้า</h4>
      ${orders.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่สั่ง</th><th>นักเรียน</th><th>ความคืบหน้า</th><th>สถานะ</th><th></th></tr></thead><tbody>
      ${orders.map((x) => { const fin = ['report', 'service'].every((k) => done(x, k) >= x[k + '_days']);
        return `<tr><td class="small" style="white-space:nowrap">${fmtDate(x.day)}</td><td>${Apps.sLink(x.student_id)}</td><td>${progress(x)}</td>
        <td>${fin ? '<span class="badge b-success">เสร็จสิ้น</span>' : '<span class="badge b-info">กำลังดำเนินการ</span>'}</td>
        <td style="white-space:nowrap;text-align:right">${['report', 'service'].filter((k) => x[k + '_days'] > 0).map((k) => `<button class="btn ghost sm" data-pk="sheet" data-kind="${k}" data-id="${esc(x.id)}">${icon('printer', 'i16')}แบบลงชื่อ${KIND[k]}</button>`).join(' ')}</td></tr>`; }).join('')}
      </tbody></table></div>` : empty(q ? 'ไม่พบนักเรียนที่ค้นหา' : 'ยังไม่มีนักเรียนที่ต้องรายงานตัว / บำเพ็ญประโยชน์', 'calendar-check')}</div></div>`;
  }

  async function onClick(e) {
    const b = e.target.closest('[data-pk]');
    if (!b) { const im = e.target.closest('img.pk-task-pic'); if (im && im.src) UI.dialog({ title: 'รูปที่นักเรียนส่ง', footer: '<button type="button" class="btn ghost" data-close>ปิด</button>', body: `<img class="photo-full" src="${esc(im.src)}" alt="">` }); return; }
    const a = b.dataset.pk, id = b.dataset.id;
    try {
      if (a === 'new') return openNew();
      if (a === 'view') return Apps.showReport(report(list.find((x) => x.id === id)));
      if (a === 'sheet') return Apps.showReport(sheetReport(list.find((x) => x.id === id), b.dataset.kind));
      if (a === 'delete') { const x = list.find((y) => y.id === id);
        return UI.deleteDialog({ title: 'ลบแบบบันทึก ปค.04', text: `ปค.04 ของ ${esc(nameOf(x))}${x.record_id ? ' คะแนนที่ตัดจากแบบนี้' : ''} และการรายงานตัว / บำเพ็ญประโยชน์ทั้งหมด จะย้ายไปที่ลบไว้ 30 วัน`,
          run: (pw) => Store.deleteItem('pk04', id, pw), onDone: (r) => { if (r === 'ok') { toast('ลบแล้ว · กู้คืนได้ใน 30 วัน'); after(); } else toast('ลบไม่สำเร็จ: ' + r, 'error'); } }); }
      if (a === 'ok') { check(await sb().rpc('pk04_task_review', { p_id: id, p_ok: true, p_note: null })); toast('อนุมัติแล้ว · นับ 1 วัน'); return after(); }
      if (a === 'no') return dialog({ title: 'ไม่อนุมัติ', size: 'sm', submitLabel: 'ไม่อนุมัติ',
        body: '<div class="field"><label>เหตุผล (นักเรียนเห็นข้อความนี้) <span class="req">*</span></label><textarea class="textarea" name="note" maxlength="300" required placeholder="เช่น รูปไม่ชัด ไม่เห็นว่าทำกิจกรรม"></textarea></div>',
        onSubmit: async (v) => { check(await sb().rpc('pk04_task_review', { p_id: id, p_ok: false, p_note: v.note.trim() })); toast('บันทึกแล้ว · นักเรียนส่งใหม่ได้'); await after(); } });
    } catch (err) { toast(err.message, 'error'); }
  }

  /* ---------- the form (ถัดไป = save, then the printable ปค.04) ---------- */
  function openNew(sid) {
    if (!canFile()) { toast('กรอก ปค.04 ได้เฉพาะหัวหน้าระดับ สารวัตรนักเรียน และผู้ดูแลระบบ'); return; }
    const rules = Store.data.behavior.rules.filter((r) => r.active !== false && r.points < 0);
    const groups = {}; rules.forEach((r) => { (groups[r.category || 'อื่น ๆ'] = groups[r.category || 'อื่น ๆ'] || []).push(r); });
    const min = new Date(Date.now() + 7 * 36e5 - 60 * 864e5).toISOString().slice(0, 10);
    const days = (k) => `<div class="pk-days" data-k="${k}"><label class="chip-check"><input type="checkbox" name="on_${k}"> ${KIND[k]}</label>
      <span class="pk-n" hidden><input class="input mono" type="number" name="${k}_days" min="1" max="60" inputmode="numeric" placeholder="จำนวน"> วัน</span></div>`;
    const d = dialog({ title: 'แบบบันทึกพฤติกรรมการกระทำความผิดของนักเรียน (ปค.04)', size: 'lg', submitLabel: 'ถัดไป',
      body: `<div class="form-grid">${UI.studentField('student', sid, false, Store.behPick())}
        <div class="field full" id="pk-info"></div>
        <div class="field"><label>วันที่ <span class="req">*</span></label><input class="input" type="date" name="day" value="${today()}" min="${min}" max="${today()}" required></div>
        <div class="field"><label>คณะสี</label><select class="select" name="house"><option value="">— เลือกคณะสี —</option>${HOUSES.map((h) => `<option>${h}</option>`).join('')}</select></div>
        <div class="field full"><label>พฤติกรรมการกระทำความผิดที่ขัดต่อกฎ ระเบียบข้อบังคับของโรงเรียน <span class="req">*</span></label><textarea class="textarea" name="offense" maxlength="3000" rows="4" required></textarea></div></div>
        <h4 class="pk-h">การดำเนินการตัดคะแนนพฤติกรรมในระบบ</h4>
        <div class="field"><label>ข้อระเบียบที่ตัดคะแนน</label><select class="select" name="rule"><option value="">ไม่ตัดคะแนน</option>${Object.entries(groups).map(([g, l]) => `<optgroup label="${esc(g)}">${l.map((r) => `<option value="${esc(r.id)}">${esc((r.code ? r.code + ' ' : '') + r.name)} (${r.points})</option>`).join('')}</optgroup>`).join('')}</select>
          <span class="help" id="pk-pts">คะแนนตามระเบียบ ล็อกไว้ แก้ไม่ได้ · ตัดทันทีเมื่อกดถัดไป</span></div>
        <h4 class="pk-h">การดำเนินงานเพื่อปรับพฤติกรรม</h4>
        <div class="pk-acts"><label class="chip-check"><input type="checkbox" name="warn"> ว่ากล่าวตักเตือน</label>${days('report')}${days('service')}<label class="chip-check"><input type="checkbox" name="probation"> ทำทัณฑ์บน</label></div>
        <div class="field"><label>รายละเอียดกิจกรรม (ระยะเวลา, วิธีการ)</label><input class="input" name="activity" maxlength="500" placeholder="เช่น รายงานตัวที่ห้องปกครองก่อน 07:45 น. · ทำความสะอาดโรงอาหาร"></div>
        <div class="notice">${icon('info', 'i16')}<span>นักเรียนที่ต้องรายงานตัว / บำเพ็ญประโยชน์ ส่งรูปได้วันละครั้งจากหน้านักเรียน หัวหน้าระดับอนุมัติแล้วนับเป็น 1 วัน</span></div>`,
      onSubmit: async (v) => {
        const id = UI.parseStudent(v.student);
        if (!id) { toast('เลือกนักเรียนจากรายการ'); return false; }
        const n = (k) => (v['on_' + k] ? Number(v[k + '_days']) : 0);
        for (const k of ['report', 'service']) if (v['on_' + k] && !(n(k) >= 1 && n(k) <= 60)) { toast(`ระบุจำนวนวัน${KIND[k]} 1–60 วัน`); return false; }
        if (!v.rule && !v.warn && !v.probation && !n('report') && !n('service')) { toast('เลือกการดำเนินการอย่างน้อย 1 อย่าง'); return false; }
        const pid = check(await sb().rpc('pk04_save', { p: { student_id: id, day: v.day, house: v.house.trim(), offense: v.offense.trim(), rule_id: v.rule || null,
          warn: !!v.warn, probation: !!v.probation, activity: v.activity.trim(), report_days: n('report'), service_days: n('service') } }));
        if (v.rule) await Store.refresh('records');
        await load();
        toast(v.rule ? 'บันทึกแล้ว · ตัดคะแนนในระบบแล้ว' : 'บันทึกแล้ว');
        if (document.getElementById('pk-box')) draw();
        const x = list.find((y) => y.id === pid);
        if (x) setTimeout(() => Apps.showReport(report(x)), 60);
      } });
    const f = d.form, info = f.querySelector('#pk-info');
    const fill = () => { const s = Store.student(UI.parseStudent(f.student.value));
      info.innerHTML = !s ? '' : `<div class="pk-auto">${[['ครูที่ปรึกษา', s.advisor], ['ที่อยู่', s.address], ['เบอร์นักเรียน', s.studentPhone], ['ผู้ปกครอง', s.guardian], ['เบอร์ผู้ปกครอง', s.guardianPhone]]
        .map(([l, val]) => `<div><span class="muted small">${l}</span><div>${val ? esc(val) : '<span class="muted">— ไม่มีในทะเบียน</span>'}</div></div>`).join('')}</div><span class="help">ดึงจากทะเบียนนักเรียน (แก้ที่ทะเบียนนักเรียน)</span>`; };
    f.student.addEventListener('input', fill); fill();
    f.querySelectorAll('.pk-days').forEach((w) => w.querySelector('input[type=checkbox]').addEventListener('change', (e) => { const s = w.querySelector('.pk-n'); s.hidden = !e.target.checked; if (e.target.checked) s.querySelector('input').focus(); }));
    f.rule.addEventListener('change', () => { const r = rule(f.rule.value); f.querySelector('#pk-pts').textContent = r ? `ตัด ${Math.abs(r.points)} คะแนน ตามข้อ ${r.code || r.name} (ล็อกตามระเบียบ) · ตัดทันทีเมื่อกดถัดไป` : 'คะแนนตามระเบียบ ล็อกไว้ แก้ไม่ได้ · ตัดทันทีเมื่อกดถัดไป'; });
  }

  /* ---------- printed forms ---------- */
  const TH_M = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const thDate = (iso) => { const d = new Date(iso + 'T00:00'); return [d.getDate(), TH_M[d.getMonth()], d.getFullYear() + 543]; };
  const u = (v, w = '') => `<span class="pk-u ${w}">${v || v === 0 ? esc(v) : '&nbsp;'}</span>`;
  const box = (on) => `<span class="pk-box">${on ? '✓' : ''}</span>`;
  const sign = (title, name) => `<div class="pk-sg">ลงชื่อ ${u('', 'w')} ${title}<br>( ${u(name, 'w')} )</div>`;
  // "สมชาย ใจดี (มารดา)" → [name, relation]
  const splitRel = (g) => { const m = String(g || '').match(/^(.*?)\s*\(([^)]+)\)\s*$/); return m ? [m[1], m[2]] : [g || '', '']; };
  // 9 Dec 2026 (user): homeroom name from the registry snapshot, grade-head line = who filed the form (signed in), no SDC box
  function pk04(x) {
    const i = x.info || {}, r = rule(x.rule_id), [dd, mm, yy] = thDate(x.day), [gName, gRel] = splitRel(i.guardian);
    const adv = String(i.advisor || '').split(/\s*(?:,|\/|และ)\s*/).filter(Boolean);
    const plan = [x.report_days ? `รายงานตัว ${x.report_days} วัน` : '', x.service_days ? `บำเพ็ญประโยชน์ ${x.service_days} วัน` : '', x.activity || ''].filter(Boolean).join(' · ');
    return `<div class="pk03 pk04">
      <div class="pk-top"><span></span><b>ปค.04</b></div>
      <h2>แบบบันทึกพฤติกรรมการกระทำความผิดของนักเรียน</h2><div class="pk-c">กลุ่มบริหารกิจการนักเรียน โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</div>
      <div class="pk-r">วันที่ ${u(dd)} เดือน ${u(mm)} พ.ศ. ${u(yy)}</div>
      <p><b>เรื่อง</b> รายงานพฤติกรรมการกระทำความผิดของนักเรียน</p><p><b>เรียน</b> รองผู้อำนวยการ กลุ่มบริหารกิจการนักเรียน</p>
      <p style="text-indent:3em">ข้าพเจ้า ${u([i.prefix, i.first, i.last].filter(Boolean).join(' ') || nameOf(x), 'w')}</p>
      <p>เลขประจำตัวนักเรียน ${u(x.student_id)} เป็นนักเรียนระดับชั้น ม. ${u(i.grade)} / ${u(i.room)} คณะสี ${u(x.house)}</p>
      <p>ครูที่ปรึกษาชื่อ 1) ${u(adv[0], 'w')} 2) ${u(adv.slice(1).join(', '), 'w')}</p>
      <p>ที่อยู่ปัจจุบัน ${u(i.address, 'w')}</p>
      <p>เบอร์โทรศัพท์ของนักเรียนที่ติดต่อได้ ${u(i.student_phone, 'w')}</p>
      <p>ชื่อผู้ปกครอง ${u(gName, 'w')} เกี่ยวกับนักเรียนเป็น ${u(gRel)}</p>
      <p>เบอร์โทรศัพท์ผู้ปกครอง ${u(i.guardian_phone, 'w')}</p>
      <p style="text-indent:3em">โดยข้าพเจ้ามีพฤติกรรมการกระทำความผิดที่ขัดต่อกฎ ระเบียบข้อบังคับของโรงเรียน ดังนี้</p>
      <div class="pk-text">${esc(x.offense)}</div>
      <p style="text-indent:3em">ข้าพเจ้าขอรับรองว่าข้อความที่ได้บันทึกไว้ข้างต้นนี้เป็นความจริงทุกประการ</p>
      <div class="pk-r">${sign('นักเรียน', '')}</div>
      <table class="pk-grid"><tr><th>การดำเนินการของครูที่ปรึกษา</th><th>ความคิดเห็นของผู้ปกครอง (กรณีความผิดร้ายแรง)</th></tr>
        <tr><td><div class="pk-note"></div>${sign('ครูที่ปรึกษา', adv.join(' / '))}</td><td><div class="pk-note"></div>${sign('ผู้ปกครอง', '')}</td></tr>
        <tr><th colspan="2">การดำเนินการของงานระดับชั้นเรียน</th></tr>
        <tr><td colspan="2"><p>${box(x.warn)} ว่ากล่าวตักเตือน &nbsp; ${box(!!x.points)} ตัดคะแนนความประพฤติ จำนวน ${u(x.points ? Math.abs(x.points) : '')} คะแนน${r ? ` <span class="small">(ข้อ ${esc(r.code || '')} ${esc(r.name)})</span>` : ''}</p>
          <p>${box(!!plan)} ทำกิจกรรมเพื่อปรับเปลี่ยนพฤติกรรม (ระยะเวลา,วิธีการ) ${u(plan, 'w')}</p><p>${box(x.probation)} ทำทัณฑ์บน</p>
          <div class="pk-2">${sign('หัวหน้าระดับชั้น/รองหัวหน้าระดับชั้น', x.by_name || '')}${sign('หัวหน้ากลุ่มบริหารกิจการนักเรียน', 'นายเอกชัย ศรีอุดมศักดิ์')}</div>
          <div class="pk-2"><div class="pk-sg">ลงชื่อ ${u('', 'w')}<br>( นายชาญณรงค์ รุ่งแสง )<br>รองผู้อำนวยการ กลุ่มบริหารกิจการนักเรียน</div><div></div></div></td></tr></table>
    </div>`;
  }
  const report = (x) => ({ title: 'แบบบันทึกพฤติกรรมการกระทำความผิดของนักเรียน (ปค.04)', secret: true, studentId: x.student_id, html: pk04(x) });
  // แบบลงชื่อรายงานตัว / บำเพ็ญประโยชน์: every day sent, numbered when approved; empty rows up to the number of days ordered
  function sheet(x, kind, rows) {
    const i = x.info || {}, s = Store.student(x.student_id) || {}, d = x[kind + '_days'];
    const tl = rows || tasks.filter((t) => t.pk04_id === x.id && t.kind === kind);
    const hm = (at) => (at ? new Date(at).toTimeString().slice(0, 5) + ' น.' : '');
    let no = 0;
    const body = tl.map((t) => `<tr><td>${t.status === 'approved' ? ++no : ''}</td><td>${fmtDate(t.day)}</td><td>${hm(t.at)}</td><td>${esc(nameOf(x))}<div class="small">ส่งในระบบ ${hm(t.at)}</div></td>
      <td>${t.status === 'approved' ? `${esc(t.review_name || '')}<div class="small">อนุมัติ ${t.review_at ? fmtDate(t.review_at) + ' ' + hm(t.review_at) : ''}</div>` : ''}</td>
      <td class="small">${t.status === 'pending' ? 'รออนุมัติ' : t.status === 'rejected' ? 'ไม่อนุมัติ: ' + esc(t.review_note || '') : ''}</td></tr>`).join('')
      + Array.from({ length: Math.max(0, d - no - tl.filter((t) => t.status !== 'approved').length) }, (_, k) => `<tr><td>${no + k + 1}</td><td></td><td></td><td></td><td></td><td></td></tr>`).join('');
    const [term, year] = String(x.term || '').split('/');
    return `<div class="pk03 pk-sheet">
      <h2>แบบลงชื่อ${kind === 'report' ? 'รายงานตัวการมาเรียน' : 'บำเพ็ญประโยชน์'}ของนักเรียน ชั้นมัธยมศึกษาปีที่ ${u(i.grade || s.grade)}</h2>
      <div class="pk-c">ภาคเรียนที่ ${u(term)} ปีการศึกษา ${u(year)}<br>กลุ่มบริหารกิจการนักเรียน โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</div>
      <table class="pk-grid pk-info"><tr><th colspan="2">ข้อมูลนักเรียน</th></tr>
        <tr><td colspan="2">เลขประจำตัวนักเรียน ${u(x.student_id)} ชั้น ม. ${u(i.grade)} / ${u(i.room)} เลขที่ ${u(i.no)}</td></tr>
        <tr><td colspan="2">ชื่อ - สกุล ${u(nameOf(x), 'w')}</td></tr>
        <tr><td colspan="2">เบอร์โทรศัพท์นักเรียน ${u(i.student_phone)} เริ่มรายงานตัวตั้งแต่วันที่ ${u(tl[0] ? fmtDate(tl[0].day) : '')}</td></tr>
        <tr><td><b>จำนวนวันในการคุมความประพฤติ${kind === 'report' ? 'การมาเรียน' : ' (บำเพ็ญประโยชน์)'}</b></td><td><b>${d} วัน</b> (อนุมัติแล้ว ${no} วัน)</td></tr></table>
      <table class="pk-grid pk-days-tbl"><thead><tr><th>ครั้งที่</th><th>วันที่</th><th>เวลา${KIND[kind]}</th><th>ลงชื่อ${KIND[kind]}</th><th>ลงชื่อครูผู้รับ${KIND[kind]}</th><th>หมายเหตุ</th></tr></thead><tbody>${body}</tbody></table>
    </div>`;
  }
  const sheetReport = (x, kind) => ({ title: 'แบบลงชื่อ' + KIND[kind], studentId: x.student_id, html: sheet(x, kind) });

  window.Pk04 = { load, loadWaiting, html, after, forMe, openNew, canFile, report, KIND, _test: { pk04, sheet, set: (l, t) => { list = l; tasks = t; waiting = t.filter((y) => y.status === 'pending'); }, canReview } };
})();
