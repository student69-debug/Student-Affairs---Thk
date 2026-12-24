/* แอป "คำร้องขอใบรับรองความประพฤติ (ปค.13)" (user, 15 Dec 2026; round 2 the same day: every line signed on screen, the student brings a real photo)
   นักเรียนยื่นและเซ็น → หัวหน้าระดับ / ห้องปกครอง รับรูปจริง กดรับคำร้อง → หัวหน้าระดับของระดับนั้นเซ็นความเห็นครูผู้ดำเนินการ (นับคะแนนในฐานข้อมูล)
   → หัวหน้ากลุ่มบริหารกิจการนักเรียน (คนใดก็ได้) เซ็น → รองผู้อำนวยการเซ็น อนุญาต / ไม่อนุญาต → พิมพ์เสนอ ผอ. → เสร็จสิ้น → จบงาน
   (ข้อความเดิมรอบแรก:)
   นักเรียนยื่นคำร้องพร้อมรูปถ่ายจากหน้านักเรียน → เจ้าหน้าที่ใบรับรอง (สวิตช์ที่ทะเบียนครู หรือผู้ดูแล) กด "รับคำร้อง" = ส่งคำร้องสำเร็จ (รอดำเนินการ)
   → "สร้างหนังสือรับรองจากคำร้อง" (คะแนนพฤติกรรมนับในฐานข้อมูล) → พิมพ์ ปค.13 + หนังสือรับรอง เสนอ ผอ. → ลงนามแล้วกด "เสร็จสิ้น" (รอมารับ)
   → นักเรียนมารับ กด "จบงาน" · ทุกขั้นตรวจสิทธิ์ในฐานข้อมูล (parent_cert_save / cert_action) · รูปเก็บใน cert-photos + สำเนา Google Drive */
(function () {
  const { esc, fmtDate, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const STATUS = { submitted: ['รอรับรูป / รับคำร้อง', 'b-warning'], accepted: ['รอหัวหน้าระดับลงนาม', 'b-info'], affairs: ['รอหัวหน้ากลุ่มฯ ลงนาม', 'b-info'],
    deputy: ['รอรองผู้อำนวยการลงนาม', 'b-info'], issued: ['อนุญาตแล้ว · พิมพ์เสนอ ผอ.', 'b-navy'],
    ready: ['รอมารับ', 'b-success'], done: ['รับแล้ว · จบงาน', 'b-neutral'], rejected: ['ไม่ผ่าน', 'b-danger'], cancelled: ['ยกเลิก', 'b-neutral'] };
  const STEP = { edit: 'ครูแก้ไขข้อมูลนักเรียน', submit: 'นักเรียนยื่นคำร้อง (เซ็นแล้ว)', receive: 'รับรูปแล้ว · รับคำร้อง', opinion: 'ครูผู้ดำเนินการลงนาม', affairs: 'หัวหน้ากลุ่มบริหารกิจการนักเรียนลงนาม', deputy: 'รองผู้อำนวยการลงนาม', issue: 'สร้างหนังสือรับรอง', ready: 'ผอ. ลงนามแล้ว · รอมารับ', done: 'นักเรียนมารับ · จบงาน', reject: 'ไม่ผ่าน', cancel: 'นักเรียนยกเลิก' };
  // names printed on the forms (ปค.13 + หนังสือรับรอง); deputy = the ปค.04 decision of 4 Dec 2026
  const NAMES = { head: 'นายเอกชัย ศรีอุดมศักดิ์', deputy: 'นายชาญณรงค์ รุ่งแสง', director: 'นางสาวชนัญชิดา ม่วงทอง', registrar: 'นายชาญณรงค์ รุ่งแสง' };
  /* ---------- father / mother name = title select + first + last (user, 17 Dec 2026) ---------- */
  const TITLES = { f: ['นาย', 'ว่าที่ร้อยตรี'], m: ['นาง', 'นางสาว', 'ว่าที่ร้อยตรีหญิง'] };
  const ALIAS = { f: { 'ว่าที่ ร.ต.': 'ว่าที่ร้อยตรี', 'ว่าที่ร.ต.': 'ว่าที่ร้อยตรี' }, m: { 'น.ส.': 'นางสาว', 'นส.': 'นางสาว', 'ว่าที่ ร.ต.หญิง': 'ว่าที่ร้อยตรีหญิง', 'ว่าที่ร.ต.หญิง': 'ว่าที่ร้อยตรีหญิง' } };
  // "นายดนัย ส่องประเสริฐ" / "น.ส. จีรนันท์ ส่องประเสริฐ" / "ดนัย ส่องประเสริฐ" → { t, first, last }; t '' = no title found
  function splitName(full, who) {
    let s = String(full || '').trim().replace(/\s+/g, ' '), t = '';
    const known = [...Object.keys(ALIAS[who]), ...TITLES[who]].sort((a, b) => b.length - a.length); // longest first: นางสาว before นาง
    const hit = known.find((k) => s.startsWith(k));
    if (hit) { t = ALIAS[who][hit] || hit; s = s.slice(hit.length).trim(); }
    const [first = '', ...rest] = s.split(' ');
    return { t, first, last: rest.join(' ') };
  }
  // who = 'f' | 'm'; the mother's title must be chosen (no default) unless the registry already had one
  function nameFields(who, value) {
    const n = splitName(value, who), opts = TITLES[who];
    const sel = (t) => (who === 'f' ? t || (n.first ? '' : 'นาย') : t);
    const cur = sel(n.t);
    return `<div class="field full"><label>${who === 'f' ? 'บิดา' : 'มารดา'} (คำนำหน้า · ชื่อ · นามสกุล)</label><div class="ct-name">
      <select class="select" name="${who}_t" aria-label="คำนำหน้า${who === 'f' ? 'บิดา' : 'มารดา'}">
        <option value=""${cur ? '' : ' selected'}>${who === 'm' ? '— เลือกคำนำหน้า —' : '— คำนำหน้า / ยศ —'}</option>
        ${opts.map((o) => `<option${o === cur ? ' selected' : ''}>${esc(o)}</option>`).join('')}
        <option value="-">อื่น ๆ (พิมพ์ยศ / คำนำหน้าในช่องชื่อ)</option></select>
      <input class="input" name="${who}_first" maxlength="60" placeholder="ชื่อ" value="${esc(n.first)}">
      <input class="input" name="${who}_last" maxlength="60" placeholder="นามสกุล" value="${esc(n.last)}"></div></div>`;
  }
  // form values → "นายดนัย ส่องประเสริฐ"; throws a Thai message when the mother has a name but no title
  function nameValue(v, who) {
    const first = String(v[who + '_first'] || '').trim(), last = String(v[who + '_last'] || '').trim(), t = v[who + '_t'] || '';
    if (!first && !last) return '';
    if (!first) throw new Error('กรอกชื่อ' + (who === 'f' ? 'บิดา' : 'มารดา'));
    if (who === 'm' && !t) throw new Error('เลือกคำนำหน้ามารดา (นาง / นางสาว)');
    return ((t === '-' ? '' : t) + first + (last ? ' ' + last : '')).trim();
  }
  let list = [], loaded = false, loading = null;
  const post = (k) => !!(Store.profile && Store.profile.apps && Store.profile.apps[k] === true);
  const role = () => (Store.user() || {}).role;
  // mirrors the database (buttons only; cert_action decides): handler = switch / admin, inspector (ฝ่ายปกครอง), grade head of that grade
  const certStaff = () => Store.isAdmin() || post('cert_staff');
  const ownHead = (x) => role() === 'grade_head' && Store.myGrades().includes(Number((x.info || {}).grade));
  const handler = (x) => certStaff() || role() === 'inspector' || ownHead(x);
  const canHead = (x) => Store.isAdmin() || ownHead(x);
  const staff = () => certStaff() || ['inspector', 'grade_head'].includes(role()) || post('affairs_head') || post('deputy_director');
  const badge = (s) => { const [l, c] = STATUS[s] || STATUS.submitted; return `<span class="badge ${c}">${esc(l)}</span>`; };
  const nameOf = (x) => { const i = x.info || {}; return `${i.prefix || ''}${i.first || ''} ${i.last || ''}`.trim(); };
  const klass = (x) => { const i = x.info || {}; return `ม.${i.grade || ''}/${i.room || ''}${i.no ? ' เลขที่ ' + i.no : ''}`; };

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try { list = check(await Store.sb.from('cert_requests').select('*').order('at', { ascending: false }).limit(500)) || []; loaded = true; } finally { loading = null; }
      return list;
    })();
    return loading;
  }
  const waitsOnMe = (x) => (x.status === 'submitted' && handler(x)) || (x.status === 'accepted' && canHead(x))
    || (x.status === 'affairs' && post('affairs_head')) || (x.status === 'deputy' && post('deputy_director')) || (x.status === 'issued' && handler(x));
  const forMe = () => (staff() ? list.filter(waitsOnMe) : []);

  /* ---------- the forms (A4): ปค.13 = one A4 portrait page (user, 16 Dec 2026), then the certificate (portrait) ---------- */
  const TH_DIGIT = (s) => String(s).replace(/[0-9]/g, (d) => '๐๑๒๓๔๕๖๗๘๙'[d]);
  const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const parts = (d) => { if (!d) return null; const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return { d: t.getUTCDate(), m: MONTHS[t.getUTCMonth()], y: t.getUTCFullYear() + 543 }; };
  const u = (v, w = '') => `<span class="u ${w}">${v ? esc(v) : '&nbsp;'}</span>`;
  const ck = (on) => `<b>${on ? '☑' : '☐'}</b>`;
  const sig = (path) => (path ? `<span class="u w">${UI.picImg('cert-photos', path, 'class="pk-sign" alt="ลายมือชื่อ"')}</span>` : u('', 'w'));
  function pk13Half(x) {
    const i = x.info || {}, a = parts((x.at || '').slice(0, 10)) || {}, b = parts(x.birth_date) || {}, fs = (x.father || '').split(/\s+/), ms = (x.mother || '').split(/\s+/);
    const pass = x.score_pass === true, fail = x.score_pass === false;
    return `<div><div class="pk-top"><span></span><span>ปค.13</span></div>
      <div class="pk-head"><img src="img/logo.png" alt=""><div><b>แบบคำร้องขอใบรับรองความประพฤติ</b><br>กลุ่มบริหารกิจการนักเรียน โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</div></div>
      <p class="r">วันที่ ${u(a.d)} เดือน ${u(a.m)} พ.ศ. ${u(a.y)}</p>
      <p><b>เรื่อง</b> ขอใบรับรองความประพฤติ</p><p><b>เรียน</b> รองผู้อำนวยการโรงเรียน กลุ่มบริหารกิจการนักเรียน</p>
      <p class="i">ข้าพเจ้า ${u(i.prefix)} ชื่อ ${u(i.first)} นามสกุล ${u(i.last)}</p>
      <p>เลขประจำตัวนักเรียน ${u(x.student_id)} ชั้น ม. ${u(i.grade)}/${u(i.room)} เกิดวันที่ ${u(b.d)} เดือน ${u(b.m)} พ.ศ. ${u(b.y)}</p>
      <p>บิดาชื่อ ${u(fs[0])} นามสกุล ${u(fs.slice(1).join(' '))}</p>
      <p>มารดาชื่อ ${u(ms[0])} นามสกุล ${u(ms.slice(1).join(' '))}</p>
      <p>มีความประสงค์ขอใบรับรองความประพฤตินักเรียน เพื่อ ${u(x.purpose, 'w')}</p>
      <p class="i">จึงเรียนมาเพื่อโปรดทราบและพิจารณา</p>
      <p class="sg">ลงชื่อ ${sig(x.student_sign)} นักเรียน<br>( ${u(nameOf(x), 'w')} )<br>เบอร์โทรศัพท์ ${u(x.phone, 'w')}<br>ต้องใช้ใบรับรองวันที่ ${u(x.need_date ? fmtDate(x.need_date) : '', 'w')}</p>
      <p><b>ความเห็นของครูผู้ดำเนินการ</b></p>
      <p class="ck">${ck(pass)} ตรวจสอบแล้วนักเรียนมีคะแนนพฤติกรรมผ่านเกณฑ์</p>
      <p class="ck">${ck(fail)} ตรวจสอบแล้วนักเรียนมีคะแนนพฤติกรรม<u>ไม่ผ่านเกณฑ์</u> เนื่องจาก มีคะแนนพฤติกรรมเท่ากับ ${u(fail ? x.score : '')} คะแนน</p>
      <p class="sg">ลงชื่อ ${sig(x.head_sign)}<br>( ${u(x.head_name || '', 'w')} )</p>
      <table class="pk13-t"><tr><th>ความเห็นของ<br>หัวหน้ากลุ่มบริหารกิจการนักเรียน</th><th>ความเห็นของ<br>รองผู้อำนวยการ กลุ่มบริหารกิจการนักเรียน</th></tr>
        <tr><td>${ck(x.affairs_ok === true)} เห็นควรอนุญาตให้ดำเนินการ<br>${ck(x.affairs_ok === false)} ไม่เห็นควรอนุญาตให้ดำเนินการ<br>เนื่องจาก ${u(x.affairs_ok === false ? x.affairs_note : '', 'w')}<div class="pk13-sg">ลงชื่อ ${sig(x.affairs_sign)}<br>( ${esc(x.affairs_name || NAMES.head)} )</div></td>
          <td>${ck(x.deputy_ok === true)} อนุญาตให้ดำเนินการ<br>${ck(x.deputy_ok === false)} ไม่อนุญาตให้ดำเนินการ เนื่องจาก<br>${u(x.deputy_ok === false ? x.deputy_note : '', 'w')}<div class="pk13-sg">ลงชื่อ ${sig(x.deputy_sign)}<br>( ${esc(x.deputy_name || NAMES.deputy)} )</div></td></tr></table></div>`;
  }
  function certPage(x) {
    const i = x.info || {}, b = parts(x.birth_date) || {}, d = parts(x.issue_date) || parts(x.deputy_at && new Date(Date.parse(x.deputy_at) + 7 * 36e5).toISOString()) || parts(new Date(Date.now() + 7 * 36e5).toISOString()) || {}; // = the day the deputy signed (16 Dec 2026)
    const [term, year] = String(x.issue_term || x.term || '/').split('/');
    return `<div class="ctf"><img class="ctf-garuda" src="img/garuda.png?v=20261215k" alt="" onerror="this.remove()">
      <h1>หนังสือรับรองความประพฤติ</h1>
      <p class="i">หนังสือรับรองฉบับนี้ให้ไว้เพื่อแสดงว่า <b class="nm">${esc(nameOf(x))}</b> เลขประจำตัว ${esc(TH_DIGIT(x.student_id))}
        เกิดวันที่ ${esc(TH_DIGIT(b.d || ''))} เดือน ${esc(b.m || '')} พ.ศ.${esc(TH_DIGIT(b.y || ''))} บิดาชื่อ <span class="nm">${esc(x.father || '-')}</span> มารดาชื่อ <span class="nm">${esc(x.mother || '-')}</span>
        เป็นนักเรียนชั้นมัธยมศึกษาปีที่ ${esc(TH_DIGIT(i.grade || ''))} ภาคเรียนที่ ${esc(TH_DIGIT(term))} ปีการศึกษา ${esc(TH_DIGIT(year))} โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม
        สังกัดสำนักงานคณะกรรมการการศึกษาขั้นพื้นฐาน กระทรวงศึกษาธิการ เป็นผู้มีความประพฤติ <b>เรียบร้อย</b></p>
      <p class="i">หนังสือรับรองฉบับนี้ออกให้ไว้สำหรับใช้ประกอบ ${esc(x.purpose)}</p>
      <p class="ctf-date">ออกให้ไว้ ณ วันที่ ${esc(TH_DIGIT(d.d || ''))} เดือน ${esc(d.m || '')} พ.ศ. ${esc(TH_DIGIT(d.y || ''))}</p>
      <div class="ctf-dir"><span class="ctf-dn">(${esc(NAMES.director)})<span class="ctf-dt">ผู้อำนวยการโรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</span></span></div>
      <div class="ctf-foot"><div class="ctf-photo" aria-label="ติดรูปถ่าย"></div><!-- empty frame: the real photo is glued by hand (16 Dec 2026) -->
        <div class="ctf-reg">(${esc(NAMES.registrar)})<br>นายทะเบียน</div></div>
      <p class="ctf-note">(ใบรับรองฉบับนี้มีอายุ ${TH_DIGIT(120)} วัน นับแต่วันที่ออกให้)</p></div>`;
  }
  // user, 16 Dec 2026: ปค.13 and the certificate print as two separate files
  const issued = (x) => ['issued', 'ready', 'done'].includes(x.status);
  const docs = (x) => ({ title: 'ปค.13 · ' + nameOf(x), html: `<div class="pk22 pk13">${pk13Half(x)}</div>` });
  const certDoc = (x) => (issued(x) ? { title: 'หนังสือรับรองความประพฤติ · ' + nameOf(x), html: certPage(x) } : null);

  /* ---------- one request: details + the next step ---------- */
  /* ---------- request ≠ registry: "อัปเดตทะเบียน" (user, 17 Dec 2026) ---------- */
  const digits = (v) => String(v || '').replace(/\D/g, '');
  const same = (a, b) => String(a || '').replace(/\s+/g, '') === String(b || '').replace(/\s+/g, '');
  // only people the registry lets write the student (cert_to_registry checks the same in the database), with the full (unmasked) row
  // reg = registry values fetched by cert_registry (inspectors / certificate staff read students masked; 22 Dec 2026)
  const regFetch = (x) => { const s = Store.student(x.student_id); return !Store.readOnly() && !(Store.isAdmin() || ownHead(x) || (s && s.mine)) && (role() === 'inspector' || certStaff()); };
  function regDiff(x, reg) {
    const s = reg ? { father: reg.father, mother: reg.mother, studentPhone: reg.phone } : Store.student(x.student_id);
    if (!s || !(reg || Store.isAdmin() || ownHead(x) || s.mine)) return [];
    const out = [];
    if (x.father && !same(x.father, s.father)) out.push(['father', 'ชื่อบิดา', s.father, x.father]);
    if (x.mother && !same(x.mother, s.mother)) out.push(['mother', 'ชื่อมารดา', s.mother, x.mother]);
    if (/^0\d{9}$/.test(digits(x.phone)) && digits(x.phone) !== digits(s.studentPhone)) out.push(['phone', 'เบอร์นักเรียน', s.studentPhone, x.phone]);
    return out;
  }
  function regBox(x, ro, reg) {
    const df = regDiff(x, reg); if (!df.length) return '';
    return `<div class="notice warn" style="margin-top:12px;display:block">${icon('database', 'i16')} <b>ข้อมูลในคำร้องไม่ตรงกับทะเบียนนักเรียน</b>
      <table class="tbl cert-reg" data-no-page style="margin:8px 0"><thead><tr><th></th><th>ในทะเบียน</th><th>ในคำร้อง</th></tr></thead><tbody>${df.map(([k, l, a, b]) =>
        `<tr><td>${ro ? '' : `<label class="check"><input type="checkbox" data-reg="${k}" checked> </label>`}${esc(l)}</td><td>${esc(a || '—')}</td><td><b>${esc(b)}</b></td></tr>`).join('')}</tbody></table>
      ${ro ? '' : `<button type="button" class="btn amber" data-cert-reg>${icon('refresh-cw', 'i16')}อัปเดตทะเบียน</button>`}</div>`;
  }
  async function toRegistry(x, d) {
    const fields = [...d.form.querySelectorAll('[data-reg]:checked')].map((b) => b.dataset.reg);
    if (!fields.length) return toast('ติ๊กเลือกข้อมูลที่จะอัปเดตก่อน');
    if (!(await UI.confirm('บันทึกข้อมูลจากคำร้องลงทะเบียนนักเรียน (' + fields.length + ' รายการ)?', { title: 'อัปเดตทะเบียน', ok: 'อัปเดตทะเบียน' }))) return;
    try {
      const n = check(await Store.sb.rpc('cert_to_registry', { p_id: x.id, p_fields: fields }));
      await Store.refresh('students'); toast(n ? 'อัปเดตทะเบียนแล้ว ' + n + ' รายการ' : 'ทะเบียนตรงกับคำร้องแล้ว');
      d.close(); setTimeout(() => view(x.id), 50);
    } catch (e) { toast('อัปเดตไม่สำเร็จ: ' + e.message); }
  }
  function view(id) {
    const x = list.find((y) => y.id === id); if (!x) return;
    const ro = Store.readOnly();
    const btn = (a, label, cls, ic) => `<button type="button" class="btn ${cls}" data-cert="${a}">${icon(ic, 'i16')}${label}</button>`;
    const h = handler(x), rej = h ? [btn('reject', 'ไม่ผ่าน', 'ghost', 'circle-x')] : [], pr = (l) => btn('print', l, 'ghost', 'printer');
    const acts = ro ? [] : {
      submitted: h ? [btn('receive', 'รับรูปแล้ว', 'green', 'circle-check'), btn('edit', 'แก้ไขข้อมูล', 'blue', 'pencil'), ...rej] : [],
      accepted: [...(canHead(x) ? [btn('opinion', 'ลงนามความเห็นครูผู้ดำเนินการ', 'primary', 'signature')] : []), ...(h || canHead(x) ? [btn('edit', 'แก้ไขข้อมูล', 'blue', 'pencil')] : []), pr('ดู ปค.13'), ...rej],
      affairs: [...(post('affairs_head') ? [btn('affairs', 'ลงนาม (หัวหน้ากลุ่มบริหารกิจการนักเรียน)', 'primary', 'signature')] : []), pr('ดู ปค.13'), ...rej],
      deputy: [...(post('deputy_director') ? [btn('deputy', 'ลงนาม (รองผู้อำนวยการ)', 'primary', 'signature')] : []), pr('ดู ปค.13'), ...rej],
      issued: [btn('printc', 'พิมพ์หนังสือรับรอง', 'blue', 'printer'), pr('พิมพ์ ปค.13'), ...(h ? [btn('ready', 'เสร็จสิ้น (ผอ. ลงนามแล้ว)', 'green', 'circle-check')] : []), ...rej],
      ready: [btn('printc', 'พิมพ์หนังสือรับรอง', 'ghost', 'printer'), pr('พิมพ์ ปค.13'), ...(h ? [btn('done', 'จบงาน (นักเรียนมารับแล้ว)', 'green', 'flag')] : [])],
      done: [btn('printc', 'พิมพ์หนังสือรับรอง', 'ghost', 'printer'), pr('พิมพ์ ปค.13')], rejected: [pr('ดู ปค.13')],
    }[x.status] || [];
    const log = (x.log || []).map((l) => `<div class="small">${fmtDate(l.at, true)} · ${esc(STEP[l.action] || l.action)}${l.by ? ' · ' + esc(l.by) : ''}${l.note ? ' · ' + esc(l.note) : ''}</div>`).join('');
    const d = dialog({ title: 'คำร้องขอใบรับรองความประพฤติ (ปค.13)', size: 'lg', footer: `<button type="button" class="btn ghost" data-close>ปิด</button>${(certStaff() || role() === 'inspector') && !ro ? `<button type="button" class="btn ghost" data-action="cert-delete" data-id="${esc(x.id)}">${icon('trash-2', 'i16')}ลบ</button>` : ''}`,
      body: `<div class="cert-view">${x.photo ? UI.picImg('cert-photos', x.photo, 'class="cert-photo" alt="รูปถ่ายนักเรียน"') : `<div class="cert-photo cert-nophoto muted small">${x.status === 'submitted' ? 'รอนักเรียน<br>นำรูปจริงมาให้' : 'รับรูปจริงแล้ว<br>(ติดที่หนังสือเอง)'}</div>`}
        <div class="grow"><h3 style="margin:0">${esc(nameOf(x))} ${badge(x.status)}</h3>
          <div class="muted">${esc(x.student_id)} · ${esc(klass(x))}</div>
          <dl class="kv"><dt>ยื่นเมื่อ</dt><dd>${fmtDate(x.at, true)}</dd><dt>วันเกิด</dt><dd>${fmtDate(x.birth_date)}</dd>
            <dt>บิดา</dt><dd>${esc(x.father || '-')}</dd><dt>มารดา</dt><dd>${esc(x.mother || '-')}</dd>
            <dt>ใช้เพื่อ</dt><dd>${esc(x.purpose)}</dd><dt>ต้องใช้วันที่</dt><dd>${x.need_date ? fmtDate(x.need_date) : '-'}</dd>
            <dt>เบอร์โทร</dt><dd>${UI.telLinks(x.phone)}</dd>
            ${x.score != null ? `<dt>คะแนนพฤติกรรม</dt><dd>${Number(x.score)} · ${x.score_pass ? '<span class="badge b-success">ผ่านเกณฑ์</span>' : '<span class="badge b-danger">ไม่ผ่านเกณฑ์</span>'}</dd>` : ''}
            ${x.reject_note ? `<dt>เหตุผล</dt><dd>${esc(x.reject_note)}</dd>` : ''}
            ${x.student_sign ? `<dt>ลายมือชื่อนักเรียน</dt><dd>${UI.picImg('cert-photos', x.student_sign, 'class="pk-sign" alt="ลายมือชื่อนักเรียน"')}</dd>` : ''}</dl></div></div>
        <div data-reg-box>${regFetch(x) ? '' : regBox(x, ro)}</div>
        ${acts.length ? `<div class="actions" style="margin-top:12px;flex-wrap:wrap">${acts.join('')}</div>` : ''}
        <details style="margin-top:12px"><summary class="muted small">ขั้นตอนที่ผ่านมา</summary>${log}</details>` });
    UI.hydratePhotos(d.form);
    d.form.querySelectorAll('[data-cert]').forEach((b) => b.addEventListener('click', () => step(x, b.dataset.cert)));
    const bindReg = () => { const rb = d.form.querySelector('[data-cert-reg]'); if (rb) rb.addEventListener('click', () => toRegistry(x, d)); };
    bindReg();
    if (regFetch(x)) Store.sb.rpc('cert_registry', { p_id: x.id }).then(({ data, error }) => {
      const box = d.form.querySelector('[data-reg-box]'); if (error || !data || !box || !box.isConnected) return; // no box when it cannot be read
      box.innerHTML = regBox(x, ro, data); UI.refreshIcons(); bindReg();
    });
  }
  // a file of this request (photo or a signature), copied to Drive like every picture
  async function upload(x, kind, blob) {
    const path = x.id + '/' + kind + '-' + Date.now().toString(36) + '.jpg'; // storage path, not HTML
    const up = await Store.sb.storage.from('cert-photos').upload(path, blob, { contentType: 'image/jpeg' });
    if (up.error) throw new Error('ส่งไฟล์ไม่สำเร็จ: ' + up.error.message);
    Store.driveSync('cert-photos', path);
    return path;
  }
  async function act(x, action, p = {}) {
    check(await Store.sb.rpc('cert_action', { p_id: x.id, p_action: action, p }));
    await load(); App.render();
    return list.find((y) => y.id === x.id) || x;
  }
  async function step(x, a) {
    if (a === 'print') return Apps.showReport(docs(x));
    if (a === 'printc') return certDoc(x) && Apps.showReport(certDoc(x));
    if (a === 'edit') return dialog({ title: 'แก้ไขข้อมูลที่นักเรียนกรอก', size: 'lg', submitLabel: 'บันทึกการแก้ไข',
      body: `<p style="margin-top:0"><b>${esc(nameOf(x))}</b> · ${esc(klass(x))}</p>
        <div class="notice small">${icon('info', 'i16')}<span>แก้ได้จนกว่าหัวหน้าระดับ / รองหัวหน้าระดับจะลงนามความเห็น · ชื่อ-ชั้นของนักเรียนแก้ที่ทะเบียนนักเรียน</span></div>
        <div class="form-grid"><div class="field full"><label>ขอใบรับรองเพื่อ <span class="req">*</span></label><input class="input" name="purpose" maxlength="300" required value="${esc(x.purpose || '')}"></div>
        <div class="field"><label>วันเกิดนักเรียน <span class="req">*</span></label><input class="input" type="date" name="birth_date" required value="${esc(x.birth_date || '')}"></div>
        <div class="field"><label>ต้องใช้ใบรับรองวันที่</label><input class="input" type="date" name="need_date" value="${esc(x.need_date || '')}"></div>
        ${nameFields('f', x.father)}${nameFields('m', x.mother)}
        <div class="field"><label>เบอร์โทรศัพท์ <span class="req">*</span></label><input class="input" name="phone" ${UI.numAttrs('phone')} required value="${esc(UI.numValue('phone', x.phone || ''))}"></div></div>`,
      onSubmit: async (v) => {
        const r = check(await Store.sb.rpc('cert_action', { p_id: x.id, p_action: 'edit', p: { seen: x.updated_at, purpose: v.purpose.trim(), birth_date: v.birth_date, need_date: v.need_date || null,
          father: nameValue(v, 'f'), mother: nameValue(v, 'm'), phone: UI.numValue('phone', v.phone) } }));
        if (r === 'same') { toast('ไม่มีข้อมูลที่เปลี่ยน'); return; }
        await load(); App.render(); toast('แก้ไขข้อมูลแล้ว');
        setTimeout(() => view(x.id), 400); // after this dialog closes: reopen with the new values, the registry box shows what still differs
      } });
    if (a === 'reject') return dialog({ title: 'คำร้องไม่ผ่าน', size: 'sm', submitLabel: 'บันทึกไม่ผ่าน', submitClass: 'accent',
      body: '<div class="field"><label>เหตุผล (นักเรียนเห็นข้อความนี้) <span class="req">*</span></label><textarea class="textarea" name="note" maxlength="300" required placeholder="เช่น รูปถ่ายไม่ใช่รูปนักเรียน แต่งกายไม่ถูกระเบียบ"></textarea></div>',
      onSubmit: async (v) => { await act(x, 'reject', { note: v.note.trim() }); toast('บันทึกแล้ว · นักเรียนเห็นเหตุผล'); } });
    if (a === 'receive') { // user, 22 Dec 2026: the student hands the real photo to the teacher; no upload, just confirm
      if (!(await UI.confirm(`ได้รับรูปถ่ายจริงจาก ${nameOf(x)} แล้ว?`, { title: 'รับรูปแล้ว · รับคำร้อง', ok: 'รับรูปแล้ว', tone: 'info',
        html: `<p class="muted small">${esc(klass(x))} · หัวหน้าระดับของนักเรียนจะได้แจ้งเตือนให้ลงนาม</p>` }))) return;
      await act(x, 'receive'); return toast('รับคำร้องแล้ว · แจ้งหัวหน้าระดับให้ลงนาม');
    }
    if (a === 'opinion' || a === 'affairs' || a === 'deputy') {
      const sc = a === 'opinion' ? (check(await Store.sb.rpc('cert_score', { p_id: x.id })) || {}) : null;
      const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
      const who = { opinion: 'ครูผู้ดำเนินการ (หัวหน้าระดับ / รองหัวหน้าระดับ)', affairs: 'หัวหน้ากลุ่มบริหารกิจการนักเรียน', deputy: 'รองผู้อำนวยการ กลุ่มบริหารกิจการนักเรียน' }[a];
      const yes = a === 'deputy' ? 'อนุญาตให้ดำเนินการ' : 'เห็นควรอนุญาตให้ดำเนินการ', no = a === 'deputy' ? 'ไม่อนุญาตให้ดำเนินการ' : 'ไม่เห็นควรอนุญาตให้ดำเนินการ';
      const before = [x.head_name && `ครูผู้ดำเนินการ: ${esc(x.head_name)} · คะแนน ${Number(x.score)} ${x.score_pass ? '(ผ่านเกณฑ์)' : '(<b>ไม่ผ่านเกณฑ์</b>)'}`,
        x.affairs_name && `หัวหน้ากลุ่มฯ: ${esc(x.affairs_name)} · ${x.affairs_ok ? 'เห็นควรอนุญาต' : 'ไม่เห็นควร · ' + esc(x.affairs_note || '')}`].filter(Boolean).join('<br>');
      let pad;
      const d = dialog({ title: 'ลงนาม · ' + who, submitLabel: 'ลงนาม', undo: false,
        body: `<p style="margin-top:0"><b>${esc(nameOf(x))}</b> · ${esc(klass(x))} · ใช้เพื่อ ${esc(x.purpose)}</p>
          ${sc ? `<div class="notice ${sc.pass ? 'success' : 'warn'}">${icon(sc.pass ? 'circle-check' : 'triangle-alert', 'i16')}<span>คะแนนพฤติกรรมภาคเรียน ${esc(sc.term || '')}: <b>${Number(sc.score)}</b> / ${Number(sc.base)} ·
            ${sc.pass ? 'ผ่านเกณฑ์' : `<b>ไม่ผ่านเกณฑ์</b> (ต่ำกว่า ${Number(sc.alert)})`}<br><span class="muted small">ระบบนับจากบันทึกพฤติกรรมและพิมพ์ลง ปค.13 ให้เอง</span></span></div>` : ''}
          ${before ? `<div class="notice">${icon('info', 'i16')}<span>${before}</span></div>` : ''}
          ${a !== 'opinion' ? `<div class="field full"><label>ความเห็น <span class="req">*</span></label>
            <label class="check"><input type="radio" name="ok" value="1" required> ${yes}</label><label class="check"><input type="radio" name="ok" value="0"> ${no}</label></div>
            <div class="field full"><label>เนื่องจาก (ต้องระบุเมื่อไม่อนุญาต)</label><input class="input" name="note" maxlength="300"></div>` : ''}
          ${a === 'deputy' ? `<div class="notice small">วันที่ในหนังสือรับรองความประพฤติ = วันที่ท่านลงนาม (${esc(fmtDate(today))})</div>` : ''}
          ${LeaveApp.signField(' ' + who)}`,
        onSubmit: async (v) => {
          if (pad.empty()) { toast('ลงลายมือชื่อก่อน'); return false; }
          const ok = a === 'opinion' ? null : v.ok === '1';
          if (ok === false && (v.note || '').trim().length < 3) { toast('ระบุเหตุผลที่ไม่อนุญาต'); return false; }
          const path = await upload(x, 'sign-' + (a === 'opinion' ? 'head' : a), await pad.blob());
          const y = await act(x, a, { sign: path, ok, note: (v.note || '').trim() });
          toast(a === 'opinion' ? 'ลงนามแล้ว · ส่งต่อหัวหน้ากลุ่มบริหารกิจการนักเรียน' : a === 'affairs' ? 'ลงนามแล้ว · ส่งต่อรองผู้อำนวยการ'
            : ok ? 'อนุญาตแล้ว · พิมพ์ ปค.13 + หนังสือรับรองเสนอผู้อำนวยการ' : 'ไม่อนุญาต · แจ้งนักเรียนแล้ว');
          if (a === 'deputy' && ok) setTimeout(() => certDoc(y) && Apps.showReport(certDoc(y)), 60);
        } });
      pad = LeaveApp.signPad(d.form);
      return;
    }
    if (a === 'ready') {
      if (!(await UI.confirm('ผู้อำนวยการลงนามหนังสือรับรองแล้ว?', { title: 'เสร็จสิ้น', ok: 'เสร็จสิ้น · แจ้งนักเรียนมารับ', tone: 'info' }))) return;
      await act(x, 'ready'); return toast('แจ้งนักเรียนมารับแล้ว · สถานะรอมารับ');
    }
    if (a === 'done') {
      if (!(await UI.confirm('นักเรียนมารับหนังสือรับรองแล้ว?', { title: 'จบงาน', ok: 'จบงาน', tone: 'info' }))) return;
      await act(x, 'done'); return toast('จบงานแล้ว');
    }
  }

  const rowsHtml = (l, msg) => (l.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>ยื่นเมื่อ</th><th>นักเรียน</th><th>ใช้เพื่อ</th><th>ต้องใช้วันที่</th><th>สถานะ</th><th></th></tr></thead><tbody>
    ${l.map((x) => `<tr><td>${fmtDate(x.at, true)}</td><td>${esc(nameOf(x))}<div class="muted small">${esc(x.student_id)} · ${esc(klass(x))}</div></td><td>${esc(x.purpose)}</td>
      <td>${x.need_date ? fmtDate(x.need_date) : '-'}</td><td>${badge(x.status)}</td><td>${x.status === 'submitted' && handler(x) && !Store.readOnly()
        ? `<div class="row-acts"><button type="button" class="btn green sm" data-cert-recv="${esc(x.id)}">${icon('circle-check', 'i16')}รับรูปแล้ว</button><button type="button" class="btn ghost sm" data-cert-open="${esc(x.id)}" aria-label="ดูรายละเอียด" title="ดูรายละเอียด / แก้ไข / ไม่ผ่าน">${icon('eye', 'i16')}</button></div>`
        : `<button type="button" class="btn blue sm" data-cert-open="${esc(x.id)}">${icon('eye', 'i16')}เปิด</button>`}</td></tr>`).join('')}</tbody></table></div>` : empty(msg, 'file-badge'));

  const app = {
    id: 'cert', name: 'คำร้องขอใบรับรองความประพฤติ (ปค.13)', short: 'ใบรับรอง ปค.13', icon: 'file-badge', rule: '', staffOnly: true,
    show: () => staff(),
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report(kind, id) { const x = list.find((y) => y.id === id); return x ? docs(x) : null; },
    page(q) {
      if (!staff()) return { title: this.name, html: `<div class="card">${empty('เฉพาะเจ้าหน้าที่ใบรับรองความประพฤติ (ผู้ดูแลเปิดสวิตช์ที่ทะเบียนครู)', 'lock')}</div>` };
      if (!loaded) return { title: this.name, html: `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`,
        after: () => load().then(() => App.render()).catch((e) => { document.getElementById('content').innerHTML = `<div class="card card-body">${esc(e.message)}</div>`; }) };
      const base = '#/apps/cert', by = (...s) => list.filter((x) => s.includes(x.status));
      const tab = q.tab || (by('submitted').length ? 'new' : 'work');
      const cards = `<div class="grid g4">
        ${Apps.stat('inbox', 'รอรับรูป / รับคำร้อง', by('submitted').length, 'คำร้อง', 'amber', 'นักเรียนยื่นแล้ว', `${base}?tab=new`)}
        ${Apps.stat('hourglass', 'รอลงนาม / พิมพ์', by('accepted', 'affairs', 'deputy', 'issued').length, 'คำร้อง', '', `รอคุณ ${forMe().filter((x) => x.status !== 'submitted').length}`, `${base}?tab=work`)}
        ${Apps.stat('package-check', 'รอมารับ', by('ready').length, 'ฉบับ', 'green', 'แจ้งนักเรียนแล้ว', `${base}?tab=ready`)}
        ${Apps.stat('flag', 'จบงานแล้ว', by('done').length, 'ฉบับ', '', 'ภายใน 500 คำร้องล่าสุด', `${base}?tab=done`)}</div>`;
      const tabs = Apps.tabsBar([['new', `รอรับคำร้อง (${by('submitted').length})`], ['work', 'รอลงนาม / พิมพ์'], ['ready', 'รอมารับ'], ['done', 'ประวัติ']], tab, base);
      let html;
      if (tab === 'trash') html = Apps.trashView('cert', 'คำร้องขอใบรับรองความประพฤติ');
      else if (tab === 'new') html = `<div class="notice">${icon('info', 'i16')}<span>นักเรียนยื่นและเซ็นแล้ว นำรูปถ่ายจริงมาให้ · ได้รับรูปแล้วกด <b>รับรูปแล้ว</b> (ไม่ต้องถ่ายรูป) แล้วหัวหน้าระดับของนักเรียนจะได้แจ้งเตือนให้ลงนาม · ปุ่มรูปตา = ดูรายละเอียด / แก้ไข / ไม่ผ่าน</span></div>` + rowsHtml(by('submitted'), 'ไม่มีคำร้องรอรับ');
      else if (tab === 'work') html = `<div class="notice">${icon('info', 'i16')}<span>ลงนามบนจอตามลำดับ: หัวหน้าระดับ / รอง (ครูผู้ดำเนินการ) → หัวหน้ากลุ่มบริหารกิจการนักเรียน → รองผู้อำนวยการ · อนุญาตแล้วพิมพ์ ปค.13 + หนังสือรับรองเสนอ ผอ. · ลงนามแล้วกด <b>เสร็จสิ้น</b> นักเรียนจะได้แจ้งเตือนให้มารับ</span></div>` + rowsHtml(by('accepted', 'affairs', 'deputy', 'issued'), 'ไม่มีคำร้องรอลงนาม');
      else if (tab === 'ready') html = `<div class="notice">${icon('info', 'i16')}<span>นักเรียนมารับแล้ว กด <b>จบงาน</b></span></div>` + rowsHtml(by('ready'), 'ไม่มีหนังสือรอมารับ');
      else html = rowsHtml(by('done', 'rejected', 'cancelled'), 'ยังไม่มีประวัติ');
      return { title: this.name, html: cards + tabs + html,
        after: () => { document.querySelectorAll('#content [data-cert-open]').forEach((b) => b.addEventListener('click', () => view(b.dataset.certOpen)));
          document.querySelectorAll('#content [data-cert-recv]').forEach((b) => b.addEventListener('click', () => { const x = list.find((y) => y.id === b.dataset.certRecv); if (x) step(x, 'receive').catch((e) => toast(e.message, 'error')); })); } };
    },
  };
  window.CertApp = { regDiff, nameFields, nameValue, splitName, STATUS, load, forMe, staff, view, waitsOnMe, loaded: () => loaded, _test: { pk13Half, certPage, docs, certDoc, TH_DIGIT, set: (l) => { list = l; loaded = true; } } };
  Apps.all.push(app);
})();
