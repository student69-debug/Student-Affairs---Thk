/* แอป "ขออนุญาตออกนอกโรงเรียน" — ขอออกก่อนเวลาเลิกเรียน
   ขั้นตอน: ยื่นคำขอ → ครูที่ปรึกษา / หัวหน้าระดับ อนุมัติ → ฝ่ายปกครอง (สารวัตร / ผู้ดูแล) อนุมัติ → บันทึกเวลาออกที่ประตู → (ถ้ากลับมา) บันทึกเวลากลับ
   · ทุกขั้นตอนตรวจสิทธิ์ในฐานข้อมูล (leave_save / leave_action) · รูปถ่ายเก็บใน bucket ส่วนตัว leave-photos และสำเนาลง Google Drive
     โฟลเดอร์ "ขออนุญาตออกนอกโรงเรียน" / ปีการศึกษา / ห้อง */
(function () {
  const { esc, fmtDate, icon, fullName, klass, empty, dialog, toast } = UI;
  const PHONE_FIELDS = [['guardianPhone', 'ผู้ปกครอง'], ['motherPhone', 'มารดา'], ['fatherPhone', 'บิดา'], ['studentPhone', 'นักเรียน']];
  const fmtPhone = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? d.replace(/(...)(...)(....)/, '$1-$2-$3') : String(p || ''); };
  // copying a phone into the registry: admins, and grade heads / deputies of the student's own grade (row level security on students says the same)
  // 4 Dec 2026: the homeroom teacher of the room too (database: leave_phone_to_registry checks again)
  const canPhone = (s) => !!s && (Store.isAdmin() || Store.homeroomOf(s) || (Store.headRole() && Store.myGrades().includes(Number(s.grade))));
  const D = () => Store.data;
  const all = () => D().leave || [];
  const picked = new Set(); // ticked requests (admin: delete many at once, 2 Dec 2026)
  const REASONS = { sick: 'ป่วย / ไม่สบาย', doctor: 'ไปพบแพทย์ / ทำฟัน', family: 'ธุระครอบครัว', parent: 'ผู้ปกครองขอรับกลับ', activity: 'กิจกรรม / ภารกิจของโรงเรียน', other: 'อื่น ๆ' };
  const PICKUP = { parent: 'ผู้ปกครองมารับ', self: 'กลับเอง (ผู้ปกครองยินยอมแล้ว)', teacher: 'ไปกับครู', other: 'อื่น ๆ' };
  const STATUS = { pending: ['รอครูที่ปรึกษา', 'b-warning'], advisor_ok: ['รอหัวหน้าระดับ', 'b-info'], approved: ['อนุญาตแล้ว รอออก', 'b-success'], out: ['ออกไปแล้ว', 'b-navy'],
    returned: ['กลับมาแล้ว', 'b-neutral'], rejected: ['ไม่อนุญาต', 'b-danger'], cancelled: ['ยกเลิก', 'b-neutral'] };
  const ACT = { request: 'ยื่นคำขอ', approve1: 'ครูที่ปรึกษา เห็นควรอนุญาต', approve2: 'หัวหน้าระดับ อนุญาต', reject: 'ไม่อนุญาต', out: 'ออกจากโรงเรียน', back: 'กลับเข้าโรงเรียน', cancel: 'ยกเลิก' };
  const badge = (k) => { const [l, c] = STATUS[k] || STATUS.pending; return `<span class="badge ${c}">${esc(l)}</span>`; };
  const byDate = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  const time = (iso) => (iso ? new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.' : '');
  const hhmm = (t) => (t ? String(t).slice(0, 5) + ' น.' : '');
  const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  // mirrors the database (private.leave_step1 / leave_head / leave_step2); buttons only — the database decides
  // step 1 = homeroom teacher; the grade head / deputy of the grade may stand in (with a reason when the room has its own
  // homeroom teachers signed up); admins do not give step 1 (user, 27 Nov 2026).
  // step 2 = a grade head / deputy of ANY grade (they may be teaching) or the head of student affairs, never the person who gave step 1;
  // the gate = ฝ่ายปกครอง or any grade head / deputy (user, 27 Nov 2026)
  const role = () => Store.user().role;
  const gradeOf = (x) => { const s = x && Store.student(x.studentId); return s ? Number(s.grade) : null; };
  // + the fine-rights switches of 17 Dec 2026 (leave_step1 / leave_step2 / leave_gate, per grade; the database checks the same)
  const headOf = (x) => Store.isAdmin() || ['grade_head', 'inspector'].includes(role()) || (gradeOf(x) != null && Store.dutyOk('leave_step2', gradeOf(x))); // + สารวัตรนักเรียน standing in for any grade (27 Nov 2026)
  const ownHead = (s) => !!s && Store.headRole() && Store.myGrades().includes(Number(s.grade));
  // any grade head / deputy may stand in for the homeroom teacher (user, 9 Dec 2026); another grade's head always gives a reason
  const step1 = (x) => { const s = Store.student(x.studentId); return !!s && (Store.homeroomOf(s) || role() === 'grade_head' || Store.dutyOk('leave_step1', s.grade)); };
  const standIn = (x) => { const s = Store.student(x.studentId); return !!s && !Store.homeroomOf(s) && (role() === 'grade_head' || Store.dutyOk('leave_step1', s.grade)); };
  const head2 = (x) => headOf(x) && x.advisorBy !== Store.user().id;
  const step2 = (x) => Store.isAdmin() || ['inspector', 'grade_head'].includes(role()) || (gradeOf(x) != null && Store.dutyOk('leave_gate', gradeOf(x)));
  // who is waited on (for the reminder): the homeroom teacher (or the grade head when the room has one listed advisor),
  // then the grade head / head of student affairs, then the gate for approved passes
  const advisorsOf = (s) => new Set(String((s && s.advisor) || '').split(/\s*[,/]\s*/).map((t) => t.trim()).filter(Boolean)).size;
  function waitsOnMe(x) {
    const s = Store.student(x.studentId);
    if (x.status === 'pending') return !!s && (Store.homeroomOf(s) || (ownHead(s) && advisorsOf(s) <= 1) || Store.dutyOk('leave_step1', s.grade));
    // any grade head may give step 2, but the reminder goes to the heads of the student's own grade (and admins)
    if (x.status === 'advisor_ok') return head2(x) && (ownHead(s) || Store.isAdmin() || (!!s && Store.dutyOk('leave_step2', s.grade)));
    if (x.status === 'approved' || (x.status === 'out' && x.returns !== false)) return role() === 'inspector' || (!!s && Store.dutyOk('leave_gate', s.grade));
    return false;
  }
  const OPEN = ['pending', 'advisor_ok', 'approved', 'out'];
  // still in progress; left school for home, returned, rejected, cancelled = finished (own tab, user 27 Nov 2026)
  const active = (x) => OPEN.includes(x.status) && !(x.status === 'out' && x.returns === false);
  // the hand signatures of both steps under the status (user, 27 Nov 2026); "แทน" when a grade head stood in
  const standInDone = (x) => (x.log || []).some((l) => l.action === 'approve1' && /^แทนครูที่ปรึกษา/.test(l.note || ''));
  function signsHtml(x) {
    const sub = standInDone(x);
    const one = (path, name, who) => (path ? `<div class="lv-sign" title="${esc(who + ' · ' + (name || ''))}"><img data-lv-sign="${esc(path)}" alt="ลายมือชื่อ ${esc(name || '')}"><span>${esc(who)}</span></div>` : '');
    const a2 = (x.log || []).find((l) => l.action === 'approve2'), ins = !!a2 && a2.role === 'inspector', sub2 = !!a2 && !!a2.role && !['inspector', 'grade_head', 'admin'].includes(a2.role);
    const h = one(x.parentSign, x.pickupName, 'ผู้ปกครอง') + one(x.advisorSign, x.advisorName, sub ? 'แทนครูที่ปรึกษา' : 'ครูที่ปรึกษา') + one(x.approveSign, x.approveName, ins ? 'สารวัตร (แทนหัวหน้าระดับ)' : sub2 ? 'แทนหัวหน้าระดับ' : 'หัวหน้าระดับ');
    return h ? `<div class="lv-signs">${h}</div>` : '';
  }
  // the photo of who picks up, taken by the student when filing (user, 4 Dec 2026)
  const pickupPicHtml = (x) => (x.pickupPhoto ? `<div class="field full"><label>รูปผู้ปกครองที่มารับ (นักเรียนถ่ายตอนยื่นคำขอ) · ตรวจว่าเป็นผู้ปกครองจริง</label>${UI.picImg('leave-photos', x.pickupPhoto, 'alt="รูปผู้ปกครองที่มารับ" style="max-width:100%;max-height:320px;object-fit:contain;border-radius:8px"')}<div><button type="button" class="btn amber" data-lv-retake="${esc(x.id)}" style="margin-top:6px;min-height:44px">${icon('camera', 'i16')}ไม่ใช่ผู้ปกครอง · ขอรูปใหม่</button></div></div>`
    : '<div class="muted small">คำขอนี้ไม่มีรูปผู้มารับ (ยื่นก่อนวันที่ 4 ธ.ค. 2569)</div>');
  /* signature pad (finger, stylus or mouse): white JPEG so it prints and fits the photo bucket */
  function signPad(root) {
    const c = root.querySelector('canvas.sign-pad'), g = c.getContext('2d');
    let drawn = false, last = null;
    const fit = () => { const r = c.getBoundingClientRect(), k = window.devicePixelRatio || 1; c.width = Math.round(r.width * k); c.height = Math.round(r.height * k);
      g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#fff'; g.fillRect(0, 0, r.width, r.height); g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#0b1d6b'; drawn = false; };
    const pt = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!drawn) fit(); c.setPointerCapture(e.pointerId); last = pt(e); g.beginPath(); g.arc(last[0], last[1], 1.1, 0, 7); g.fillStyle = '#0b1d6b'; g.fill(); drawn = true; });
    c.addEventListener('pointermove', (e) => { if (!last) return; const p = pt(e); g.beginPath(); g.moveTo(last[0], last[1]); g.lineTo(p[0], p[1]); g.stroke(); last = p; });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => c.addEventListener(t, () => { last = null; }));
    root.querySelector('[data-sign-clear]').addEventListener('click', fit);
    // size the drawing to the box once the dialog is laid out (and again on rotation while still blank)
    new ResizeObserver(() => { if (!drawn) fit(); }).observe(c);
    return { empty: () => !drawn, blob: () => new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9)) };
  }
  const signField = (who) => `<div class="field full sign-box"><label>ลายมือชื่อ${esc(who)} <span class="req">*</span></label><canvas class="sign-pad" aria-label="ช่องลงลายมือชื่อ"></canvas>
    <div class="actions" style="justify-content:space-between"><span class="help">เซ็นด้วยนิ้ว ปากกา หรือเมาส์ในกรอบด้านบน</span><button type="button" class="btn ghost sm" data-sign-clear>ล้าง เซ็นใหม่</button></div></div>`;
  async function upSign(x, pad, step) { return Store.leavePhotoUpload(x.id, await pad.blob(), 'sign' + step); }
  function actions(x) {
    const b = (a, l, cls = 'secondary', ic = 'check') => `<button class="btn ${cls} sm" data-action="leave-act" data-act="${a}" data-id="${esc(x.id)}">${icon(ic, 'i16')}${l}</button>`;
    const out = [];
    if (x.status === 'pending' && step1(x)) out.push(b('approve1', standIn(x) ? 'เห็นควรอนุญาต (แทนครูที่ปรึกษา)' : 'เห็นควรอนุญาต', 'primary'));
    if (x.status === 'advisor_ok' && head2(x)) out.push(b('approve2', role() === 'inspector' || (role() !== 'grade_head' && !Store.isAdmin()) ? 'อนุญาต (แทนหัวหน้าระดับ)' : 'อนุญาต (หัวหน้าระดับ)', 'primary'));
    if ((x.status === 'pending' && step1(x)) || (x.status === 'advisor_ok' && head2(x))) out.push(b('reject', 'ไม่อนุญาต', 'ghost', 'x'));
    if (x.status === 'approved' && step2(x)) out.push(b('out', 'บันทึกออก', 'accent', 'log-out'));
    if (x.status === 'out' && step2(x) && x.returns !== false) out.push(b('back', 'บันทึกกลับ', 'secondary', 'log-in'));
    if (['pending', 'advisor_ok', 'approved'].includes(x.status) && (x.byUser === Store.user().id || Store.isAdmin())) out.push(b('cancel', 'ยกเลิก', 'ghost', 'ban'));
    return out.join('');
  }

  // vehicle plate of whoever picks the student up, optional (user, 3 Dec 2026): หมวด + เลข + จังหวัด, stored as one text "1กก 1234 ปทุมธานี"
  const PROVINCES = 'กรุงเทพมหานคร กระบี่ กาญจนบุรี กาฬสินธุ์ กำแพงเพชร ขอนแก่น จันทบุรี ฉะเชิงเทรา ชลบุรี ชัยนาท ชัยภูมิ ชุมพร เชียงราย เชียงใหม่ ตรัง ตราด ตาก นครนายก นครปฐม นครพนม นครราชสีมา นครศรีธรรมราช นครสวรรค์ นนทบุรี นราธิวาส น่าน บึงกาฬ บุรีรัมย์ ปทุมธานี ประจวบคีรีขันธ์ ปราจีนบุรี ปัตตานี พระนครศรีอยุธยา พะเยา พังงา พัทลุง พิจิตร พิษณุโลก เพชรบุรี เพชรบูรณ์ แพร่ ภูเก็ต มหาสารคาม มุกดาหาร แม่ฮ่องสอน ยโสธร ยะลา ร้อยเอ็ด ระนอง ระยอง ราชบุรี ลพบุรี ลำปาง ลำพูน เลย ศรีสะเกษ สกลนคร สงขลา สตูล สมุทรปราการ สมุทรสงคราม สมุทรสาคร สระแก้ว สระบุรี สิงห์บุรี สุโขทัย สุพรรณบุรี สุราษฎร์ธานี สุรินทร์ หนองคาย หนองบัวลำภู อ่างทอง อำนาจเจริญ อุดรธานี อุตรดิตถ์ อุทัยธานี อุบลราชธานี'.split(' ');
  const plateField = () => `<div class="field full"><label>ทะเบียนรถผู้มารับ (ถ้ามี)</label><div class="form-grid" style="gap:8px;grid-template-columns:1fr 1fr">
      <div class="field"><input class="input" name="plateCat" maxlength="4" placeholder="หมวดทะเบียน" autocomplete="off"><div class="muted small">ตัวอย่าง: 1กก</div></div>
      <div class="field"><input class="input" name="plateNo" ${UI.numAttrs('plate')}><div class="muted small">ตัวอย่าง: 1234</div></div>
      <div class="field full"><select class="select" name="plateProv"><option value="">จังหวัด</option>${PROVINCES.map((p) => `<option>${p}</option>`).join('')}</select></div></div></div>`;
  // '' = no plate; null = filled only partly (the form says so)
  const plateValue = (v) => {
    const c = String(v.plateCat || '').replace(/\s+/g, ''), n = String(v.plateNo || '').replace(/\D/g, ''), p = v.plateProv || '';
    if (!c && !n && !p) return '';
    return c && n && p ? `${c} ${n} ${p}` : null;
  };
  // the teacher asked for a new pickup photo (user, 9 Dec 2026)
  const retakeHtml = (x) => (x.photoRetake ? `<div class="small" style="color:var(--amber-700,#8a5a00)">${icon('camera', 'i16')} รอนักเรียนถ่ายรูปผู้มารับใหม่: ${esc(x.photoRetake)}</div>` : '');
  const plateHtml = (x) => (x.pickupPlate ? `<div class="muted small">${icon('car', 'i16')} ทะเบียนรถ ${esc(x.pickupPlate)}</div>` : '') + retakeHtml(x);
  const RETURNS_OPTS = '<option value="false">กลับบ้าน (ไม่กลับมาเรียนต่อ)</option><option value="true">กลับมาเรียนต่อในวันนี้</option><option value="other">อื่น ๆ (ระบุในรายละเอียด)</option>';
  const app = {
    REASONS, STATUS, RETURNS_OPTS, plateField, plateValue, plateHtml,
    forMe() { return all().filter(waitsOnMe).sort(byDate); },
    homeNotice() {
      const l = this.forMe();
      if (!l.length) return '';
      const p = l.filter((x) => x.status === 'pending').length, h = l.filter((x) => x.status === 'advisor_ok').length, g = l.length - p - h;
      return `<a class="notice warn lv-remind" href="#/apps/leave?tab=list&who=me">${icon('bell-ring', 'i16')}<span><b>ขออนุญาตออกนอกโรงเรียน รอคุณ ${l.length} รายการ</b><br>${[p && `รอความเห็นครูที่ปรึกษา ${p}`, h && `รออนุญาตจากหัวหน้าระดับ ${h}`, g && `รอบันทึกออก-กลับ ${g}`].filter(Boolean).join(' · ')} — กดเพื่อดู</span></a>`;
    },
    id: 'leave', name: 'ขออนุญาตออกนอกโรงเรียน', short: 'ขอออกนอกโรงเรียน', icon: 'door-open', rule: 'rule',
    list(sid) { return all().filter((x) => !sid || x.studentId === sid).sort(byDate); },
    summary(sid) {
      const l = this.list(sid).filter((x) => x.term === Store.termKey()), o = l.find(active);
      return { big: `${l.filter((x) => ['out', 'returned'].includes(x.status)).length}<small> ครั้ง</small>`, label: 'ออกนอกโรงเรียน ภาคเรียนนี้', badge: o ? badge(o.status) : '',
        rows: [['ล่าสุด', l[0] ? fmtDate(l[0].leaveDate) + ' · ' + esc(REASONS[l[0].reason] || '') : '—']] };
    },
    events(sid) {
      return this.list(sid).filter((x) => x.outAt).map((x) => ({ app: 'leave', at: x.outAt, studentId: x.studentId, by: x.approveName || x.by, dot: 'care', ic: 'door-open',
        title: `ออกนอกโรงเรียน · ${esc(REASONS[x.reason] || x.reason)} ${badge(x.status)}`, note: [x.detail, x.backAt && 'กลับ ' + time(x.backAt)].filter(Boolean).join(' · ') }));
    },
    studentTab(sid) {
      return this.table(this.list(sid), false);
    },
    /* the phone given in a leave request vs the registry (teachers' request via the user, 29 Nov 2026): known number or new one;
       a grade head of the student's grade (or an admin) may copy a new one into the registry. Students outside the
       person's scope arrive without numbers (students_list masks them), so nothing is compared for them. */
    phoneCheck(x) {
      const s = Store.student(x.studentId), d = String(x.pickupPhone || '').replace(/\D/g, '');
      if (!s || !s.mine || d.length < 9) return null;
      const key = (t) => t.replace(/\D/g, '').slice(-9);
      for (const [f, who] of PHONE_FIELDS) if (String(s[f] || '').split(/[,/;]/).some((t) => key(t) && key(t) === d.slice(-9))) return { known: true, who };
      return { known: false };
    },
    phoneHtml(x, withButton) {
      if (!x.pickupPhone) return plateHtml(x);
      const c = this.phoneCheck(x), s = Store.student(x.studentId);
      const tag = !c ? '' : c.known ? `<span class="badge b-success" title="ตรงกับเบอร์ในทะเบียน">${icon('check', 'i16')}มีในทะเบียน (${esc(c.who)})</span>`
        : `<span class="badge b-warning" title="ยังไม่มีเบอร์นี้ในทะเบียนนักเรียน">${icon('circle-alert', 'i16')}เบอร์ใหม่ ยังไม่มีในทะเบียน</span>`;
      const btn = withButton && c && !c.known && canPhone(s) ? ` <button type="button" class="btn ghost sm" data-action="leave-phone" data-id="${esc(x.id)}">${icon('user-pen', 'i16')}อัปเดตทะเบียน</button>` : '';
      return `<div class="lv-phone">${UI.telLinks(fmtPhone(x.pickupPhone))} ${tag}${btn}</div>${plateHtml(x)}`;
    },
    updatePhone(id) {
      const x = all().find((y) => y.id === id), s = x && Store.student(x.studentId);
      if (!x || !s || !canPhone(s)) return;
      const ph = fmtPhone(x.pickupPhone), rel = x.pickupRelation || '';
      const guess = /แม่|มารดา/.test(rel) ? 'motherPhone' : /พ่อ|บิดา/.test(rel) ? 'fatherPhone' : 'guardianPhone';
      const cur = (f) => esc(s[f] || 'ยังไม่มี');
      dialog({ title: 'อัปเดตเบอร์โทรในทะเบียนนักเรียน', submitLabel: 'บันทึกลงทะเบียน', submitClass: 'primary',
        body: `<div>${esc(fullName(s) + ' ' + klass(s))}</div>
          <div class="notice">${icon('phone', 'i16')}<span>เบอร์จากคำขอออกนอกโรงเรียน${x.docNo ? ' ที่ ' + esc(x.docNo + '/' + x.docYear) : ''}: <b>${esc(ph)}</b> · ${esc(x.pickupName || '')}${rel ? ' (' + esc(rel) + ')' : ''}</span></div>
          <div class="field"><label>บันทึกเป็นเบอร์ของ</label><select class="select" name="field">${PHONE_FIELDS.filter(([f]) => f !== 'studentPhone').map(([f, who]) => `<option value="${f}" ${f === guess ? 'selected' : ''}>${esc(who)} · ตอนนี้: ${cur(f)}</option>`).join('')}</select></div>
          <div class="field"><label>วิธีบันทึก</label><select class="select" name="mode"><option value="add">เพิ่มต่อจากเบอร์เดิม (เก็บเบอร์เดิมไว้)</option><option value="replace">แทนเบอร์เดิม</option></select></div>
          <label class="check"><input type="checkbox" name="name" value="1"> ตั้งชื่อ${esc('ผู้ปกครอง / บิดา / มารดา')}ในทะเบียนเป็น <b>${esc(x.pickupName || '—')}</b> ด้วย</label>
          <div class="muted small">บันทึกลงทะเบียนนักเรียนและประวัติการแก้ไข · ครูที่ปรึกษาแก้ได้เฉพาะห้องที่ปรึกษา หัวหน้าระดับเฉพาะระดับชั้นที่ดูแล (ฐานข้อมูลตรวจซ้ำ)</div>`,
        onSubmit: async (v) => {
          const old = String(s[v.field] || '').trim();
          const val = v.mode === 'add' && old ? old + ', ' + ph : ph;
          const nameField = { guardianPhone: 'guardian', fatherPhone: 'father', motherPhone: 'mother' }[v.field];
          const patch = { [v.field]: val };
          if (v.name && nameField && x.pickupName) patch[nameField] = x.pickupName + (nameField === 'guardian' && rel ? ` (${rel})` : '');
          // the database takes the number / name from the request itself and writes the history line
          patch[v.field] = await Store.leavePhoneToRegistry(x.id, nameField, v.mode, !!v.name);
          Object.assign(s, patch);
          toast('บันทึกเบอร์ลงทะเบียนแล้ว'); App.render();
        } });
    },
    table(list, withStudent = true, pick = false) {
      if (!list.length) return empty('ยังไม่มีคำขอ', 'door-open');
      const rows = list.slice(0, 300);
      return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${pick ? `<th class="no-print"><input type="checkbox" id="lv-all" aria-label="เลือกทั้งหมดในรายการนี้" ${rows.every((x) => picked.has(x.id)) ? 'checked' : ''}></th>` : ''}<th>วันที่</th>${withStudent ? '<th>นักเรียน</th>' : ''}<th>เหตุผล</th><th>การรับกลับ</th><th>สถานะ</th><th>ออก / กลับ</th><th class="no-print"></th></tr></thead><tbody>
        ${rows.map((x) => `<tr>${pick ? `<td class="no-print"><input type="checkbox" class="lv-pick" data-id="${esc(x.id)}" aria-label="เลือกรายการนี้" ${picked.has(x.id) ? 'checked' : ''}></td>` : ''}<td>${fmtDate(x.leaveDate)}${x.outPlan ? `<div class="muted small">ขอออก ${hhmm(x.outPlan)}</div>` : ''}</td>${withStudent ? `<td>${Apps.sLink(x.studentId)}</td>` : ''}
          <td>${esc(REASONS[x.reason] || x.reason)}${x.detail ? `<div class="muted small">${esc(x.detail)}</div>` : ''}</td>
          <td class="small">${esc(PICKUP[x.pickup] || '')}${x.pickupName ? `<div class="muted">${esc(x.pickupName)}${x.pickupRelation ? ' (' + esc(x.pickupRelation) + ')' : ''}</div>` : ''}${this.phoneHtml(x, true)}</td>
          <td>${badge(x.status)}${(x.photos || []).length ? ` <span class="muted small">${icon('camera', 'i16')}${x.photos.length}</span>` : ''}${signsHtml(x)}</td>
          <td class="small">${x.outAt ? 'ออก ' + time(x.outAt) : '—'}${x.backAt ? '<br>กลับ ' + time(x.backAt) : x.status === 'out' && x.returns === false ? '<br><span class="muted">กลับบ้าน</span>' : ''}</td>
          <td class="no-print" style="text-align:right;white-space:nowrap"><div class="actions" style="justify-content:flex-end">${actions(x)}<button class="icon-btn" title="ดูรายละเอียด / รูปถ่าย" data-action="leave-view" data-id="${esc(x.id)}">${icon('eye', 'i16')}</button>${Apps.reportBtn('leave', 'pass', x.id)}${window.Docs && ['approved', 'out', 'returned'].includes(x.status) && (step2(x) || Store.isAdmin()) ? Docs.button('leave', x.id) : ''}${(Store.isAdmin() || x.byUser === Store.user().id) ? `<button class="icon-btn" title="ลบ (เก็บไว้ 30 วัน)" data-action="leave-del" data-id="${esc(x.id)}">${icon('trash-2', 'i16')}</button>` : ''}</div></td></tr>`).join('')}
        </tbody></table></div>`;
    },
    // แบบ ปค.22: two identical halves (for the gate guard / for the parent), filled from the request and its approvals
    pk22(x, student) {
      const s = student || Store.student(x.studentId) || { id: x.studentId, first: '', last: '', prefix: '' };
      const d = new Date(x.leaveDate + 'T12:00:00+07:00');
      const part = (o) => new Intl.DateTimeFormat('th-TH', o).format(d);
      const u = (v, w = '') => `<span class="u ${w}">${esc(v || '')}&nbsp;</span>`;
      const rej = (step) => (x.log || []).find((l) => l.action === 'reject' && Number(l.step) === step);
      const box = (on) => `<b>${on ? '☑' : '☐'}</b>`;
      const ok1 = !!(x.advisorName && !rej(1)), no1 = rej(1), ok2 = ['approved', 'out', 'returned'].includes(x.status) || (x.approveName && !rej(2)), no2 = rej(2);
      const sig = (path, name) => (path ? `<span class="u w"><img class="pk-sign" alt="ลายมือชื่อ" data-lv="${esc(path)}"></span>` : u(name, 'w'));
      const sys = (name, at) => (name ? `<div class="st">อนุญาตในระบบ ${esc(fmtDate(at, true))}</div>` : '');
      const half = (label) => `<div>
        <div class="pk-top"><span>${label}</span><span>ปค. 22</span></div>
        <div class="pk-head"><img src="img/logo.png" alt=""><div><b>แบบขออนุญาตออกนอกบริเวณโรงเรียน</b><div>กลุ่มบริหารกิจการนักเรียน โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</div></div></div>
        <p class="r">ที่ ${u(x.docNo ? `${x.docNo}/${x.docYear}` : '')} วันที่ ${u(part({ day: 'numeric' }))} เดือน ${u(part({ month: 'long' }))} พ.ศ. ${u(part({ year: 'numeric' }).replace(/\D/g, ''))}</p>
        <p class="i">ด้วยข้าพเจ้า ${u(fullName(s), 'w')} ชั้น ม. ${u(s.grade)} / ${u(s.room)}</p>
        <p>มีเหตุจำเป็นต้องขออนุญาตออกนอกบริเวณโรงเรียน ช่วงเวลา ${u(x.outPlan ? String(x.outPlan).slice(0, 5) : '')} น. ถึง ${u(x.backPlan ? String(x.backPlan).slice(0, 5) : '')} น.</p>
        <p>โดยมีกิจธุระสำคัญ คือ ${u((REASONS[x.reason] || '') + (x.detail ? ' · ' + x.detail : ''), 'w')}</p>
        <p class="i">โดยมีผู้ปกครองชื่อ ${u(x.pickupName, 'w')}</p>
        <p>เบอร์โทรศัพท์ผู้ปกครอง ${u(x.pickupPhone)} เกี่ยวข้องเป็น ${u(x.pickupRelation)}${x.pickupPlate ? ` ทะเบียนรถ ${u(x.pickupPlate)}` : ''}</p>
        <p>เป็นผู้ดูแลในการนำข้าพเจ้าออกนอกบริเวณโรงเรียน</p>
        <p class="i">จึงเรียนมาเพื่อโปรดทราบและพิจารณาอนุญาต</p>
        <div class="sg">ลงชื่อ ${u(fullName(s), 'w')} นักเรียน<br>( ${u(fullName(s), 'w')} )</div>
        <div class="sg">ลงชื่อ ${sig(x.parentSign, '')} ผู้ปกครอง<br>( ${u(x.pickupName, 'w')} )</div>
        <p><b>ความเห็นของครูที่ปรึกษา</b></p>
        <p class="ck">${box(ok1)} เห็นควรอนุญาต</p>
        <p class="ck">${box(no1)} ไม่ควรอนุญาต เนื่องจาก ${u(no1 ? no1.note : '', 'w')}</p>
        <div class="sg">ลงชื่อ ${sig(ok1 && x.advisorSign, ok1 || no1 ? x.advisorName : '')} ${ok1 && standInDone(x) ? '(แทนครูที่ปรึกษา)' : 'ครูที่ปรึกษา'}<br>( ${u(x.advisorName, 'w')} )${sys(x.advisorName, x.advisorAt)}</div>
        <p><b>ความเห็นของหัวหน้าระดับ/รองหัวหน้าระดับ/หัวหน้ากลุ่มบริหารกิจการนักเรียน</b></p>
        <p class="ck">${box(ok2)} อนุญาต</p>
        <p class="ck">${box(no2)} ไม่อนุญาต เนื่องจาก ${u(no2 ? no2.note : '', 'w')}</p>
        <div class="sg">ลงชื่อ ${sig(ok2 && x.approveSign, ok2 || no2 ? x.approveName : '')}<br>( ${u(x.approveName, 'w')} )${sys(x.approveName, x.approveAt)}</div>
        ${x.outAt ? `<div class="st">ออกจากโรงเรียน ${esc(fmtDate(x.outAt, true))}${x.backAt ? ' · กลับ ' + esc(fmtDate(x.backAt, true)) : ''}</div>` : ''}</div>`;
      return `<div class="pk22">${half('ส่วนที่ 1 สำหรับส่งให้เจ้าหน้าที่รักษาความปลอดภัย')}${half('ส่วนที่ 2 สำหรับผู้ปกครองเก็บไว้เป็นหลักฐาน')}</div>`;
    },
    report(kind, id) {
      const x = all().find((y) => y.id === id);
      if (!x) return null;
      if (kind === 'pass') return { title: `แบบขออนุญาตออกนอกบริเวณโรงเรียน (ปค.22)${x.docNo ? ' ที่ ' + x.docNo + '/' + x.docYear : ''}`, studentId: x.studentId, html: this.pk22(x),
        after: async (root) => { const p = [x.parentSign, x.advisorSign, x.approveSign].filter(Boolean); if (!p.length) return; const m = await Store.leaveUrls(p);
          root.querySelectorAll('img[data-lv]').forEach((img) => { const v = m.get(img.dataset.lv); if (v) img.src = v; }); } };
      const log = (x.log || []).map((l) => `<tr><td>${fmtDate(l.at, true)}</td><td>${esc(ACT[l.action] || l.action)}${l.note ? ' · ' + esc(l.note) : ''}</td><td>${esc(l.by)}</td></tr>`).join('');
      return { title: 'ใบขออนุญาตออกนอกโรงเรียน', studentId: x.studentId, by: x.by,
        rows: [['ที่', x.docNo ? `${x.docNo}/${x.docYear}` : ''], ['วันที่', fmtDate(x.leaveDate)], ['เวลาที่ขอออก', hhmm(x.outPlan)], ['หลังออกจากโรงเรียน', x.returns ? 'กลับมาเรียนต่อ' + (x.backPlan ? ' ประมาณ ' + hhmm(x.backPlan) : '') : x.returns === false ? 'กลับบ้าน ไม่กลับมาเรียนต่อ' : 'อื่น ๆ (ดูรายละเอียด)'],
          ['เหตุผล', esc(REASONS[x.reason] || x.reason) + (x.detail ? ' · ' + esc(x.detail) : '')], ['การรับกลับ', esc(PICKUP[x.pickup] || '')],
          ['ผู้มารับ', [x.pickupName, x.pickupRelation && '(' + x.pickupRelation + ')', x.pickupPhone, x.pickupPlate && 'ทะเบียนรถ ' + x.pickupPlate].filter(Boolean).map(esc).join(' ')], ['ติดต่อผู้ปกครองแล้ว', x.parentContacted ? 'ติดต่อแล้ว' : 'ยังไม่ได้ติดต่อ'],
          ['สถานะ', esc((STATUS[x.status] || STATUS.pending)[0])], ['เวลาออกจริง', x.outAt ? fmtDate(x.outAt, true) : ''], ['เวลากลับจริง', x.backAt ? fmtDate(x.backAt, true) : ''],
          ['รูปถ่าย', (x.photos || []).length ? x.photos.length + ' รูป (ดูในระบบ)' + (x.pickupPhoto ? ' · มีรูปผู้มารับ' : '') : ''], ['ผู้ยื่นคำขอ', esc(x.by)]],
        extra: log ? `<h3>ลำดับการอนุมัติ</h3><table class="rp-kv rp-grid"><thead><tr><th>เวลา</th><th>ขั้นตอน</th><th>โดย</th></tr></thead><tbody>${log}</tbody></table>` : '',
        signs: [[x.by, 'ผู้ยื่นคำขอ'], [x.advisorName, 'ครูที่ปรึกษา'], [x.approveName, 'หัวหน้าระดับ / หัวหน้ากลุ่มบริหารกิจการนักเรียน']] };
    },

    async act(id, a) {
      const x = all().find((y) => y.id === id);
      if (!x) return;
      const go = async (note) => { await Store.leaveAction(id, a, note); toast(ACT[a] + ' แล้ว'); App.render(); };
      // step 2: signature (the pickup photo comes from the student since 4 Dec 2026)
      if ((a === 'approve1' || a === 'approve2') && x.photoRetake) { toast('รอนักเรียนถ่ายรูปผู้มารับใหม่ก่อน (ขอรูปใหม่ไว้แล้ว)'); return; }
      if (a === 'approve2') { this.approveWithPhoto(x); return; }
      if (a === 'approve1') { this.approveWithSign(x); return; }
      if (a === 'reject' || a === 'cancel') {
        dialog({ title: a === 'reject' ? 'ไม่อนุญาตให้ออก' : 'ยกเลิกคำขอ', size: 'sm', submitLabel: a === 'reject' ? 'ไม่อนุญาต' : 'ยกเลิกคำขอ', submitClass: 'accent',
          body: `<div>${Apps.sLink(x.studentId)}</div><div class="field"><label>เหตุผล ${a === 'reject' ? '<span class="req">*</span>' : ''}</label><textarea class="textarea" name="note" maxlength="500" ${a === 'reject' ? 'required' : ''}></textarea></div>`,
          onSubmit: (v) => go(v.note.trim()) });
        return;
      }
      const s = Store.student(x.studentId);
      UI.confirmDialog(ACT[a], `${esc(s ? fullName(s) + ' ' + klass(s) : x.studentId)} · ${esc(REASONS[x.reason] || '')}<br>${a === 'out' ? 'บันทึกเวลาออกจากโรงเรียนเป็นตอนนี้' : a === 'back' ? 'บันทึกเวลากลับเข้าโรงเรียนเป็นตอนนี้' : 'ยืนยันการอนุมัติ'}`, ACT[a], () => go(''));
    },
    // ask the student for a new pickup photo (user, 9 Dec 2026); the approval waits until it comes (the database refuses meanwhile)
    bindRetake(d, x) {
      const b = d.form.querySelector('[data-lv-retake]');
      if (b) b.addEventListener('click', () => { d.close(); this.retake(x); });
    },
    retake(x) {
      const s = Store.student(x.studentId);
      dialog({ title: 'ขอรูปผู้มารับใหม่', size: 'sm', submitLabel: 'ส่งให้นักเรียนถ่ายรูปใหม่', submitClass: 'amber',
        body: `<div>${esc(s ? fullName(s) + ' ' + klass(s) : x.studentId)}</div><div class="muted small">นักเรียนจะได้แจ้งเตือนและปุ่ม "ถ่ายรูปผู้มารับใหม่" ในหน้านักเรียน · อนุญาตได้เมื่อได้รูปใหม่แล้ว</div>
          <div class="field"><label>เหตุผล <span class="req">*</span></label><textarea class="textarea" name="note" maxlength="300" required placeholder="เช่น ไม่ใช่ผู้ปกครอง / รูปไม่ชัด เห็นหน้าไม่ชัด"></textarea></div>`,
        onSubmit: async (v) => { await Store.leaveRetake(x.id, v.note.trim()); toast('ส่งคำขอรูปใหม่ให้นักเรียนแล้ว'); App.render(); } });
    },
    approveWithSign(x) {
      const s = Store.student(x.studentId);
      let pad;
      const sub = standIn(x), many = sub && (!ownHead(s) || advisorsOf(s) >= 2);
      const d = dialog({ title: sub ? 'เห็นควรอนุญาต แทนครูที่ปรึกษา' : 'ความเห็นครูที่ปรึกษา · เห็นควรอนุญาต', submitLabel: 'เห็นควรอนุญาต', submitClass: 'primary',
        body: `<div>${esc(s ? fullName(s) + ' ' + klass(s) : x.studentId)} · ${esc(REASONS[x.reason] || '')}${x.detail ? ' · ' + esc(x.detail) : ''}</div>${UI.ttNow(s)}
          ${x.pickupName ? `<div class="muted small">ผู้มารับ ${esc(x.pickupName)}${x.pickupRelation ? ' (' + esc(x.pickupRelation) + ')' : ''}</div>` : ''}${this.phoneHtml(x, false)}${pickupPicHtml(x)}${signsHtml(x)}
          ${sub ? `<div class="field full"><label>เหตุผลที่อนุญาตแทน ${many ? '<span class="req">*</span>' : ''}</label><input class="input" name="why" maxlength="200" ${many ? 'required' : ''} placeholder="เช่น ครูที่ปรึกษาลาป่วย / ไปราชการ"></div>` : ''}${signField(sub ? 'ผู้อนุญาตแทนครูที่ปรึกษา' : 'ครูที่ปรึกษา')}`,
        onSubmit: async (v) => {
          if (pad.empty()) { toast('ลงลายมือชื่อก่อน'); return false; }
          await Store.leaveAction(x.id, 'approve1', sub ? 'แทนครูที่ปรึกษา' + (v.why && v.why.trim() ? ': ' + v.why.trim() : '') : '', null, await upSign(x, pad, 1));
          toast('เห็นควรอนุญาตแล้ว · ส่งต่อหัวหน้าระดับ'); App.render();
        } });
      pad = signPad(d.form); UI.hydratePhotos(d.form); this.bindRetake(d, x); // the parent's signature
    },
    approveWithPhoto(x) { // step 2: signature only since 4 Dec 2026 (the student takes the pickup photo when filing)
      const s = Store.student(x.studentId);
      let pad;
      const d = dialog({ title: 'อนุญาต (หัวหน้าระดับ) · ลงลายมือชื่อ', submitLabel: 'อนุญาต', submitClass: 'primary',
        body: `<div>${esc(s ? fullName(s) + ' ' + klass(s) : x.studentId)} · ${esc(REASONS[x.reason] || '')}${x.pickupName ? ` · ผู้มารับ ${esc(x.pickupName)}${x.pickupRelation ? ' (' + esc(x.pickupRelation) + ')' : ''}` : ''}</div>${UI.ttNow(s)}
${this.phoneHtml(x, false)}${pickupPicHtml(x)}
          ${x.advisorName ? `<div class="muted small">ขั้นที่ 1 โดย ${esc(x.advisorName)} · ขั้นที่ 2 ต้องเป็นคนละคน</div>` : ''}
          ${signField('หัวหน้าระดับ / ผู้อนุญาต')}`,
        onSubmit: async () => {
          if (pad.empty()) { toast('ลงลายมือชื่อก่อน'); return false; }
          await Store.leaveAction(x.id, 'approve2', '', null, await upSign(x, pad, 2));
          toast(x.parentSign ? 'อนุญาตแล้ว · ลงลายมือชื่อครบ 3 คน บันทึกออกให้อัตโนมัติ' : 'อนุญาตแล้ว'); App.render();
          if (window.Docs) Docs.archive('leave', x.id, { quiet: true }); // ปค.22 as PDF into Google Drive (background)
        } });
      pad = signPad(d.form); UI.hydratePhotos(d.form); this.bindRetake(d, x);
    },
    async view(id) {
      const x = all().find((y) => y.id === id);
      if (!x) return;
      const r = this.report('detail', id);
      const d = dialog({ title: 'คำขอออกนอกโรงเรียน', size: 'lg', footer: `<button type="button" class="btn ghost" data-close>ปิด</button>`,
        body: `${Apps.reportSheet(r)}${(x.photos || []).length ? `<h3 style="margin:12px 0 6px">รูปถ่าย</h3><div class="ph-view">${x.photos.map((p) => `<a target="_blank" rel="noopener" data-lv-link="${esc(p)}"><img alt="รูปประกอบ" data-lv="${esc(p)}"></a>`).join('')}</div><div class="muted small">ลิงก์ใช้ได้ 1 ชั่วโมง · ห้ามส่งต่อ</div>` : ''}
          ${OPEN.includes(x.status) && (x.byUser === Store.user().id || step1(x) || step2(x)) && (x.photos || []).length < 5 ? `<div class="field"><label>เพิ่มรูปถ่าย</label><input class="input" type="file" id="lv-add" accept="image/*" multiple style="padding-top:6px"></div>` : ''}` });
      if ((x.photos || []).length) {
        const urls = await Store.leaveUrls(x.photos);
        d.form.querySelectorAll('[data-lv]').forEach((img) => { const u = urls.get(img.dataset.lv); if (u) { img.src = u; img.parentElement.href = u; } });
      }
      const add = d.form.querySelector('#lv-add');
      if (add) add.addEventListener('change', async () => {
        try { await Store.leavePhotos(id, await Promise.all([...add.files].slice(0, 5 - x.photos.length).map((f) => UI.shrinkImage(f, 1280, 0.82)))); toast('แนบรูปแล้ว'); d.close(); this.view(id); }
        catch (e) { toast('แนบรูปไม่สำเร็จ: ' + e.message, 'error'); }
      });
    },

    page(q) {
      const tab = q.tab || 'list', base = '#/apps/leave';
      const t = Store.termKey(), cur = all().filter((x) => x.term === t), open = all().filter(active).sort(byDate);
      const mine = open.filter(waitsOnMe);
      const cards = `<div class="grid g4">
        ${Apps.stat('inbox', 'รอฉันดำเนินการ', mine.length, 'รายการ', 'amber', role() === 'inspector' ? 'บันทึกออก-กลับ' : 'รอความเห็น / การอนุญาตจากคุณ', base + '?tab=list&who=me')}
        ${Apps.stat('hourglass', 'ยังไม่จบ', open.length, 'รายการ', '', 'รออนุมัติ / รอออก / รอกลับ', base + '?tab=list&status=open')}
        ${Apps.stat('door-open', 'ออกวันนี้', all().filter((x) => x.outAt && x.outAt.slice(0, 10) === new Date().toISOString().slice(0, 10)).length, 'คน', 'green', '', base + '?tab=done&day=today')}
        ${Apps.stat('calendar', 'ภาคเรียนนี้', cur.filter((x) => ['out', 'returned'].includes(x.status)).length, 'ครั้ง', '', `ภาคเรียน ${t}`, base + '?tab=done&status=done')}</div>`;
      // homeroom teachers only act on their own rooms' requests; the search card is noise for them (user, 2 Dec 2026)
      const search = Apps.searchCard({ id: 'leave', title: 'ค้นหาคำขอออกนอกโรงเรียน', typeLabel: 'เหตุผล', typeHtml: '<option value="">ทุกเหตุผล</option>' + Apps.optList(Object.entries(REASONS), q.type), q });
      const bindS = () => Apps.bindSearch('leave', (v) => Apps.hashOf(base, { tab: 'list', grade: v.grade, type: v.type, from: v.from, to: v.to }));
      const tabs = Apps.tabsBar([['list', 'รายการคำขอ'], ['done', 'เสร็จสิ้นแล้ว'], ['overview', 'ภาพรวม'], ['guide', 'ขั้นตอน']], tab, base);
      // the gate TV (opens in its own tab; the TV itself signs in with a security account)
      const tv = ['admin', 'inspector', 'executive'].includes(Store.user().role) ? `<a class="btn green" href="#/gate" target="_blank" rel="noopener">${icon('tv', 'i16')}จอทีวีป้อมยาม</a>` : '';
      const out = (html, after) => ({ title: this.name, actions: tv, html: cards + search + tabs + html, after: () => { bindS(); if (after) after(); } });
      if (tab === 'trash') return out(Apps.trashView('leave', 'คำขอออกนอกโรงเรียน'));
      if (tab === 'guide') return out(`<div class="card"><div class="card-body"><ol style="margin:0;padding-left:20px;line-height:2">
        <li><b>ยื่นคำขอ</b> — นักเรียน / ผู้ปกครองยื่นจากหน้าผู้ปกครองเท่านั้น พร้อมถ่ายรูปผู้ปกครองที่มารับและลายมือชื่อผู้ปกครอง · ครูไม่ต้องยื่น รอแจ้งเตือนเพื่ออนุมัติ</li>
        <li><b>ความเห็นของครูที่ปรึกษา</b> — ครูที่ปรึกษาเข้าระบบแล้วกด "เห็นควรอนุญาต" หรือ "ไม่อนุญาต" · ครูที่ปรึกษาลา / ป่วย หรือไม่อยู่ หัวหน้าระดับ / รองหัวหน้าระดับของระดับนั้นให้ความเห็นแทนได้ (ใส่เหตุผล) · ดูรูปผู้มารับว่าเป็นผู้ปกครองจริง · ต้องลงลายมือชื่อบนจอก่อนอนุญาต</li>
        <li><b>ความเห็นของหัวหน้าระดับ / รองหัวหน้าระดับ (ระดับใดก็ได้) / สารวัตรนักเรียน (แทนได้ทุกระดับ) / หัวหน้ากลุ่มบริหารกิจการนักเรียน</b> — ต้องเป็นคนละคนกับขั้นที่ 1 · ลงลายมือชื่อบนจอก่อนอนุญาต</li>
        <li><b>ประตู (ฝ่ายปกครอง หรือหัวหน้าระดับ / รองหัวหน้าระดับระดับใดก็ได้): บันทึกออก</b> แล้ว <b>บันทึกกลับ</b> ถ้านักเรียนกลับมาเรียนต่อ</li>
        <li>พิมพ์ใบตามแบบ <b>ปค.22</b> (A4 แนวนอน 2 ส่วน: ให้เจ้าหน้าที่รักษาความปลอดภัย / ให้ผู้ปกครอง) จากปุ่มเครื่องพิมพ์</li></ol>
        <p class="muted small" style="margin:12px 0 0">ไม่อนุญาตต้องใส่เหตุผล · ทุกขั้นตอนเก็บชื่อผู้ทำและเวลา · พิมพ์ใบขออนุญาตได้จากปุ่มเครื่องพิมพ์ · รูปถ่ายเก็บสำเนาใน Google Drive โฟลเดอร์ "ขออนุญาตออกนอกโรงเรียน" แยกปีการศึกษาและห้อง</p></div></div>`);
      if (tab === 'list' || tab === 'done') {
        const inDate = (d) => (!q.from || d >= q.from) && (!q.to || d <= q.to);
        const tday = new Date().toISOString().slice(0, 10);
        const found = (q.who === 'me' ? mine : all()).filter((x) => (!q.status || (q.status === 'open' ? active(x) : q.status === 'done' ? ['out', 'returned'].includes(x.status) && x.term === t : x.status === q.status))
          && (q.day !== 'today' || (x.outAt && x.outAt.slice(0, 10) === tday)) && (!q.type || x.reason === q.type) && inDate(x.leaveDate)
          && (!q.grade || String((Store.student(x.studentId) || {}).grade) === String(q.grade)) && (!q.grade || !q.room || String((Store.student(x.studentId) || {}).room) === String(q.room))).sort((a, b) => (waitsOnMe(b) - waitsOnMe(a)) || byDate(a, b));
        const done = tab === 'done', list = found.filter((x) => active(x) !== done), other = found.length - list.length;
        const hint = other ? `<div class="card-body" style="padding-top:0"><a class="small" href="${Apps.hashOf(base, { ...q, tab: done ? 'list' : 'done' })}">${done ? 'ยังไม่เสร็จ' : 'เสร็จสิ้นแล้ว'}อีก ${other} รายการ ดูในแท็บ "${done ? 'รายการคำขอ' : 'เสร็จสิ้นแล้ว'}"</a></div>` : '';
        // admin: tick boxes + one delete for many (leave_delete_many: admin only, one password, 30-day bin)
        const pick = Store.isAdmin();
        if (pick) { const shown = new Set(list.map((x) => x.id)); [...picked].forEach((id) => { if (!shown.has(id)) picked.delete(id); }); }
        const bulk = pick ? `<div class="bulk-bar" id="lv-bulk" ${picked.size ? '' : 'hidden'}><b id="lv-n">เลือก ${picked.size} รายการ</b>
          <button type="button" class="btn accent sm" data-action="leave-bulk-del">${icon('trash-2', 'i16')}ลบที่เลือก</button>
          <button type="button" class="btn ghost sm" id="lv-clear">ล้างที่เลือก</button></div>` : '';
        const bindPick = () => {
          const card = document.getElementById('lv-list');
          if (!pick || !card) return;
          const bar = () => { document.getElementById('lv-bulk').hidden = !picked.size; document.getElementById('lv-n').textContent = `เลือก ${picked.size} รายการ`; };
          card.addEventListener('change', (e) => {
            const t = e.target;
            if (t.id === 'lv-all') card.querySelectorAll('.lv-pick').forEach((c) => { c.checked = t.checked; if (t.checked) picked.add(c.dataset.id); else picked.delete(c.dataset.id); });
            else if (t.classList.contains('lv-pick')) { if (t.checked) picked.add(t.dataset.id); else picked.delete(t.dataset.id); }
            else return;
            bar();
          });
          document.getElementById('lv-clear').addEventListener('click', () => { picked.clear(); card.querySelectorAll('.lv-pick, #lv-all').forEach((c) => { c.checked = false; }); bar(); });
        };
        return out(`<div class="card" id="lv-list"><div class="card-head"><h3>${done ? 'เสร็จสิ้นแล้ว' : 'รายการคำขอที่ยังไม่เสร็จ'}</h3><span class="muted small">${list.length} รายการ${done ? ' · ออกไปแล้วไม่กลับ / กลับแล้ว / ไม่อนุญาต / ยกเลิก' : ''}${pick && list.length ? ' · ติ๊กเพื่อลบหลายรายการ' : ''}</span></div>${bulk}${this.table(list, true, pick)}${hint}</div>`, bindPick);
      }
      return out(`<div class="card"><div class="card-head"><h3>รอดำเนินการ</h3><span class="muted small">${mine.length ? 'รายการที่คุณอนุมัติหรือบันทึกได้' : 'ไม่มีรายการที่รอคุณ'}</span></div>${this.table(mine.length ? mine : open.slice(0, 20))}</div>
        <div class="notice">${icon('shield-check', 'i16')}<span>ขั้นที่ 1 ครูที่ปรึกษา · ขั้นที่ 2 หัวหน้าระดับ / หัวหน้ากลุ่มบริหารกิจการนักเรียน (คนละคน) · ฝ่ายปกครองบันทึกออก-กลับ · ตรวจสิทธิ์ในฐานข้อมูลทุกขั้นตอน</span></div>`);
    },
  };
  Apps.all.push(app);
  /* live camera only (user, 4 Dec 2026: "ใช้กล้องสดเท่านั้น" — no picture from the gallery): getUserMedia inside the page, snapshot → JPEG ≤1280 px
     with the date / time drawn on it. A file input with capture= still offers the gallery on some phones, so it is not used here.
     shortcut: the database cannot tell a live shot from an uploaded file; this is enforced in the page only. */
  const liveCamField = (label) => `<div class="field full live-cam"><label>${esc(label)} <span class="req">*</span></label>
    <div class="lc-box"><video playsinline muted hidden></video><img alt="รูปที่ถ่าย" hidden><div class="lc-msg muted small">กด "เปิดกล้อง" แล้วถ่ายภาพจากกล้องสด (เลือกรูปจากคลังภาพไม่ได้)</div></div>
    <div class="lc-btns"><button type="button" class="btn secondary sm" data-lc="open">${icon('camera', 'i16')}เปิดกล้อง</button>
      <button type="button" class="btn primary sm" data-lc="shot" hidden>${icon('aperture', 'i16')}ถ่ายภาพ</button>
      <button type="button" class="btn ghost sm" data-lc="flip" hidden>${icon('switch-camera', 'i16')}สลับกล้อง</button>
      <button type="button" class="btn ghost sm" data-lc="again" hidden>${icon('rotate-ccw', 'i16')}ถ่ายใหม่</button></div></div>`;
  function liveCam(root) {
    const box = root.querySelector('.live-cam'), v = box.querySelector('video'), img = box.querySelector('img'), msg = box.querySelector('.lc-msg');
    const btn = (k) => box.querySelector(`[data-lc="${k}"]`), show = (...ks) => ['open', 'shot', 'flip', 'again'].forEach((k) => { btn(k).hidden = !ks.includes(k); });
    const framed = window.top !== window.self, direct = location.origin + location.pathname;
    let stream = null, facing = 'environment', blob = null;
    // the school address (studentaffairs.thkschool2.com) shows this site inside a <frame>, where browsers refuse the camera:
    // one tap opens the same page outside the frame (the browser keeps framed storage apart, so a new sign-in may be needed). Fixed for good by the CNAME / an iframe with allow="camera".
    const outside = () => {
      const url = direct + ((window.App && App.hash()) || '#/');
      try { window.top.location.href = url; } catch (e) { window.open(url, '_blank', 'noopener'); }
    };
    const framedMsg = () => {
      msg.innerHTML = `ลิงก์โรงเรียนเปิดกล้องไม่ได้ (หน้าเว็บอยู่ในกรอบ) · กดปุ่มด้านล่างเพื่อเปิดหน้านี้โดยตรง แล้วยื่นขออนุญาตออกอีกครั้ง (อาจต้องเข้าระบบใหม่ 1 ครั้ง)
        <div style="margin-top:8px"><button type="button" class="btn primary" data-lc="top">${icon('external-link', 'i16')}เปิดหน้านี้โดยตรง (ใช้กล้องได้)</button></div>`;
      msg.querySelector('[data-lc="top"]').addEventListener('click', outside);
      if (window.lucide) lucide.createIcons();
    };
    if (framed) setTimeout(framedMsg); // say it before anything is filled in
    const stop = () => { if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; v.hidden = true; };
    async function open() {
      stop();
      if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { if (framed) framedMsg(); else msg.textContent = 'เบราว์เซอร์นี้เปิดกล้องไม่ได้ ใช้ Chrome หรือ Safari'; return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1280 } }, audio: false });
        v.srcObject = stream; v.hidden = false; img.hidden = true; blob = null; msg.textContent = '';
        await v.play().catch(() => {});
        show('shot', 'flip');
      } catch (e) {
        if (framed && e.name !== 'NotFoundError') framedMsg();
        else msg.textContent = e.name === 'NotAllowedError' ? 'ยังไม่อนุญาตให้ใช้กล้อง: อนุญาตกล้องในการตั้งค่าเบราว์เซอร์ แล้วกด "เปิดกล้อง" อีกครั้ง'
          : e.name === 'NotFoundError' ? 'ไม่พบกล้องในเครื่องนี้ ใช้มือถือยื่นคำขอ' : 'เปิดกล้องไม่สำเร็จ: ' + e.message;
        show('open');
      }
    }
    function shot() {
      const w = v.videoWidth, h = v.videoHeight;
      if (!w) return;
      const k = Math.min(1, 1280 / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      const g = c.getContext('2d'), fs = Math.max(14, Math.round(c.width / 32)), when = 'ถ่ายเมื่อ ' + new Date().toLocaleString('th-TH');
      g.drawImage(v, 0, 0, c.width, c.height);
      g.font = `${fs}px sans-serif`; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, c.height - fs * 1.8, g.measureText(when).width + fs, fs * 1.8);
      g.fillStyle = '#fff'; g.fillText(when, fs / 2, c.height - fs * 0.55);
      c.toBlob((b) => { blob = b; img.src = URL.createObjectURL(b); img.hidden = false; stop(); show('again'); }, 'image/jpeg', 0.82);
    }
    btn('open').addEventListener('click', open); btn('again').addEventListener('click', open); btn('shot').addEventListener('click', shot);
    btn('flip').addEventListener('click', () => { facing = facing === 'environment' ? 'user' : 'environment'; open(); });
    // the camera light goes off when the dialog closes
    const mo = new MutationObserver(() => { if (!box.isConnected) { stop(); mo.disconnect(); } });
    mo.observe(document.body, { childList: true, subtree: true });
    return { empty: () => !blob, blob: () => blob, stop };
  }
  app.liveCam = liveCam; app.liveCamField = liveCamField;
  app.signPad = signPad; app.signField = signField; // reused by the nurse acknowledgement
  app.picked = picked;
  window.LeaveApp = app;
})();
