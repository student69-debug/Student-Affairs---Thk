/* แอป "คำร้องขอใบรับรองความประพฤติ (ปค.13)" (user, 15 Dec 2026)
   นักเรียนยื่นคำร้องพร้อมรูปถ่ายจากหน้านักเรียน → เจ้าหน้าที่ใบรับรอง (สวิตช์ที่ทะเบียนครู หรือผู้ดูแล) กด "รับคำร้อง" = ส่งคำร้องสำเร็จ (รอดำเนินการ)
   → "สร้างหนังสือรับรองจากคำร้อง" (คะแนนพฤติกรรมนับในฐานข้อมูล) → พิมพ์ ปค.13 + หนังสือรับรอง เสนอ ผอ. → ลงนามแล้วกด "เสร็จสิ้น" (รอมารับ)
   → นักเรียนมารับ กด "จบงาน" · ทุกขั้นตรวจสิทธิ์ในฐานข้อมูล (parent_cert_save / cert_action) · รูปเก็บใน cert-photos + สำเนา Google Drive */
(function () {
  const { esc, fmtDate, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const STATUS = { submitted: ['รอรับคำร้อง', 'b-warning'], accepted: ['รอดำเนินการ', 'b-info'], issued: ['สร้างหนังสือแล้ว · รอ ผอ. ลงนาม', 'b-navy'],
    ready: ['รอมารับ', 'b-success'], done: ['รับแล้ว · จบงาน', 'b-neutral'], rejected: ['ไม่ผ่าน', 'b-danger'], cancelled: ['ยกเลิก', 'b-neutral'] };
  const STEP = { submit: 'นักเรียนยื่นคำร้อง', receive: 'รับคำร้อง', issue: 'สร้างหนังสือรับรอง', ready: 'ผอ. ลงนามแล้ว · รอมารับ', done: 'นักเรียนมารับ · จบงาน', reject: 'ไม่ผ่าน', cancel: 'นักเรียนยกเลิก' };
  // names printed on the forms (ปค.13 + หนังสือรับรอง); deputy = the ปค.04 decision of 4 Dec 2026
  const NAMES = { head: 'นายเอกชัย ศรีอุดมศักดิ์', deputy: 'นายชาญณรงค์ รุ่งแสง', director: 'นางสาวชนัญชิดา ม่วงทอง', registrar: 'นายชาญณรงค์ รุ่งแสง' };
  let list = [], loaded = false, loading = null;
  const staff = () => Store.isAdmin() || !!(Store.profile && Store.profile.apps && Store.profile.apps.cert_staff === true);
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
  const forMe = () => (staff() ? list.filter((x) => x.status === 'submitted' || x.status === 'accepted') : []);

  /* ---------- the forms (A4): ปค.13 = two identical halves (landscape), then the certificate (portrait) ---------- */
  const TH_DIGIT = (s) => String(s).replace(/[0-9]/g, (d) => '๐๑๒๓๔๕๖๗๘๙'[d]);
  const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const parts = (d) => { if (!d) return null; const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return { d: t.getUTCDate(), m: MONTHS[t.getUTCMonth()], y: t.getUTCFullYear() + 543 }; };
  const u = (v, w = '') => `<span class="u ${w}">${v ? esc(v) : '&nbsp;'}</span>`;
  const ck = (on) => `<b>${on ? '☑' : '☐'}</b>`;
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
      <p class="sg">ลงชื่อ ${u('', 'w')} นักเรียน<br>( ${u(nameOf(x), 'w')} )<br>เบอร์โทรศัพท์ ${u(x.phone, 'w')}<br>ต้องใช้ใบรับรองวันที่ ${u(x.need_date ? fmtDate(x.need_date) : '', 'w')}</p>
      <p><b>ความเห็นของครูผู้ดำเนินการ</b></p>
      <p class="ck">${ck(pass)} ตรวจสอบแล้วนักเรียนมีคะแนนพฤติกรรมผ่านเกณฑ์</p>
      <p class="ck">${ck(fail)} ตรวจสอบแล้วนักเรียนมีคะแนนพฤติกรรม<u>ไม่ผ่านเกณฑ์</u> เนื่องจาก มีคะแนนพฤติกรรมเท่ากับ ${u(fail ? x.score : '')} คะแนน</p>
      <p class="sg">ลงชื่อ ${u('', 'w')}<br>( ${u(x.issued_name || '', 'w')} )</p>
      <table class="pk13-t"><tr><th>ความเห็นของ<br>หัวหน้ากลุ่มบริหารกิจการนักเรียน</th><th>ความเห็นของครูปฏิบัติหน้าที่<br>รองผู้อำนวยการ กลุ่มบริหารกิจการนักเรียน</th></tr>
        <tr><td>${ck(false)} เห็นควรอนุญาตให้ดำเนินการ<br>${ck(false)} ไม่เห็นควรอนุญาตให้ดำเนินการ<br>เนื่องจาก ${u('', 'w')}<br><br>ลงชื่อ ${u('', 'w')}<br>( ${esc(NAMES.head)} )</td>
          <td>${ck(false)} อนุญาตให้ดำเนินการ<br>${ck(false)} ไม่อนุญาตให้ดำเนินการ เนื่องจาก<br>${u('', 'w')}<br><br>ลงชื่อ ${u('', 'w')}<br>( ${esc(NAMES.deputy)} )</td></tr></table></div>`;
  }
  function certPage(x) {
    const i = x.info || {}, b = parts(x.birth_date) || {}, d = parts(x.issue_date) || parts(new Date(Date.now() + 7 * 36e5).toISOString()) || {};
    const [term, year] = String(x.issue_term || x.term || '/').split('/');
    return `<div class="ctf"><img class="ctf-garuda" src="img/garuda.png?v=20261215j" alt="" onerror="this.remove()">
      <h1>หนังสือรับรองความประพฤติ</h1>
      <p class="i">หนังสือรับรองฉบับนี้ให้ไว้เพื่อแสดงว่า <b>${esc(nameOf(x))}</b> เลขประจำตัว ${esc(TH_DIGIT(x.student_id))}
        เกิดวันที่ ${esc(TH_DIGIT(b.d || ''))} เดือน ${esc(b.m || '')} พ.ศ.${esc(TH_DIGIT(b.y || ''))} บิดาชื่อ ${esc(x.father || '-')} มารดาชื่อ ${esc(x.mother || '-')}
        เป็นนักเรียนชั้นมัธยมศึกษาปีที่ ${esc(TH_DIGIT(i.grade || ''))} ภาคเรียนที่ ${esc(TH_DIGIT(term))} ปีการศึกษา ${esc(TH_DIGIT(year))} โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม
        สังกัดสำนักงานคณะกรรมการการศึกษาขั้นพื้นฐาน กระทรวงศึกษาธิการ เป็นผู้มีความประพฤติ <b>เรียบร้อย</b></p>
      <p class="i">หนังสือรับรองฉบับนี้ออกให้ไว้สำหรับใช้ประกอบ ${esc(x.purpose)}</p>
      <p class="ctf-date">ออกให้ไว้ ณ วันที่ ${esc(TH_DIGIT(d.d || ''))} เดือน ${esc(d.m || '')} พ.ศ. ${esc(TH_DIGIT(d.y || ''))}</p>
      <div class="ctf-dir">(${esc(NAMES.director)})<br>ผู้อำนวยการโรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</div>
      <div class="ctf-foot"><div class="ctf-photo">${UI.picImg('cert-photos', x.photo, 'alt="รูปถ่ายนักเรียน"')}</div>
        <div class="ctf-reg">(${esc(NAMES.registrar)})<br>นายทะเบียน</div></div>
      <p class="ctf-note">(ใบรับรองฉบับนี้มีอายุ ${TH_DIGIT(120)} วัน นับแต่วันที่ออกให้)</p></div>`;
  }
  const docs = (x) => ({ title: 'ปค.13 + หนังสือรับรองความประพฤติ · ' + nameOf(x),
    html: `<div class="pk22 pk13">${pk13Half(x)}${pk13Half(x)}</div>${x.score_pass ? certPage(x) : ''}` });

  /* ---------- one request: details + the next step ---------- */
  function view(id) {
    const x = list.find((y) => y.id === id); if (!x) return;
    const ro = Store.readOnly();
    const btn = (a, label, cls, ic) => `<button type="button" class="btn ${cls}" data-cert="${a}">${icon(ic, 'i16')}${label}</button>`;
    const acts = ro ? [] : {
      submitted: [btn('receive', 'รับคำร้อง', 'primary', 'inbox'), btn('reject', 'ไม่ผ่าน', 'ghost', 'circle-x')],
      accepted: [btn('issue', 'สร้างหนังสือรับรองจากคำร้อง', 'primary', 'file-badge'), btn('reject', 'ไม่ผ่าน', 'ghost', 'circle-x')],
      issued: [btn('print', 'พิมพ์ ปค.13 + หนังสือรับรอง', 'blue', 'printer'), ...(x.score_pass ? [btn('ready', 'เสร็จสิ้น (ผอ. ลงนามแล้ว)', 'green', 'circle-check')] : []), btn('issue', 'ตรวจคะแนนใหม่', 'ghost', 'refresh-cw'), btn('reject', 'ไม่ผ่าน', 'ghost', 'circle-x')],
      ready: [btn('print', 'พิมพ์อีกครั้ง', 'ghost', 'printer'), btn('done', 'จบงาน (นักเรียนมารับแล้ว)', 'green', 'flag')],
      done: [btn('print', 'พิมพ์อีกครั้ง', 'ghost', 'printer')],
    }[x.status] || [];
    const log = (x.log || []).map((l) => `<div class="small">${fmtDate(l.at, true)} · ${esc(STEP[l.action] || l.action)}${l.by ? ' · ' + esc(l.by) : ''}${l.note ? ' · ' + esc(l.note) : ''}</div>`).join('');
    const d = dialog({ title: 'คำร้องขอใบรับรองความประพฤติ (ปค.13)', size: 'lg', footer: `<button type="button" class="btn ghost" data-close>ปิด</button>${staff() && !ro ? `<button type="button" class="btn ghost" data-action="cert-delete" data-id="${esc(x.id)}">${icon('trash-2', 'i16')}ลบ</button>` : ''}`,
      body: `<div class="cert-view">${UI.picImg('cert-photos', x.photo, 'class="cert-photo" alt="รูปถ่ายนักเรียน"')}
        <div class="grow"><h3 style="margin:0">${esc(nameOf(x))} ${badge(x.status)}</h3>
          <div class="muted">${esc(x.student_id)} · ${esc(klass(x))}</div>
          <dl class="kv"><dt>ยื่นเมื่อ</dt><dd>${fmtDate(x.at, true)}</dd><dt>วันเกิด</dt><dd>${fmtDate(x.birth_date)}</dd>
            <dt>บิดา</dt><dd>${esc(x.father || '-')}</dd><dt>มารดา</dt><dd>${esc(x.mother || '-')}</dd>
            <dt>ใช้เพื่อ</dt><dd>${esc(x.purpose)}</dd><dt>ต้องใช้วันที่</dt><dd>${x.need_date ? fmtDate(x.need_date) : '-'}</dd>
            <dt>เบอร์โทร</dt><dd>${UI.telLinks(x.phone)}</dd>
            ${x.score != null ? `<dt>คะแนนพฤติกรรม</dt><dd>${Number(x.score)} · ${x.score_pass ? '<span class="badge b-success">ผ่านเกณฑ์</span>' : '<span class="badge b-danger">ไม่ผ่านเกณฑ์</span>'}</dd>` : ''}
            ${x.reject_note ? `<dt>เหตุผล</dt><dd>${esc(x.reject_note)}</dd>` : ''}</dl></div></div>
        ${acts.length ? `<div class="actions" style="margin-top:12px;flex-wrap:wrap">${acts.join('')}</div>` : ''}
        <details style="margin-top:12px"><summary class="muted small">ขั้นตอนที่ผ่านมา</summary>${log}</details>` });
    UI.hydratePhotos(d.form);
    d.form.querySelectorAll('[data-cert]').forEach((b) => b.addEventListener('click', () => step(x, b.dataset.cert)));
  }
  async function act(x, action, p = {}) {
    check(await Store.sb.rpc('cert_action', { p_id: x.id, p_action: action, p }));
    await load(); App.render();
    return list.find((y) => y.id === x.id) || x;
  }
  async function step(x, a) {
    if (a === 'print') return Apps.showReport(docs(x));
    if (a === 'reject') return dialog({ title: 'คำร้องไม่ผ่าน', size: 'sm', submitLabel: 'บันทึกไม่ผ่าน', submitClass: 'accent',
      body: '<div class="field"><label>เหตุผล (นักเรียนเห็นข้อความนี้) <span class="req">*</span></label><textarea class="textarea" name="note" maxlength="300" required placeholder="เช่น รูปถ่ายไม่ใช่รูปนักเรียน แต่งกายไม่ถูกระเบียบ"></textarea></div>',
      onSubmit: async (v) => { await act(x, 'reject', { note: v.note.trim() }); toast('บันทึกแล้ว · นักเรียนเห็นเหตุผล'); } });
    if (a === 'receive') {
      if (!(await UI.confirm('ตรวจรูปถ่ายและข้อมูลแล้ว รับคำร้องนี้?', { title: 'รับคำร้อง', ok: 'รับคำร้อง', tone: 'info', html: `<p>${esc(nameOf(x))} · ${esc(klass(x))}</p><p class="muted small">นักเรียนได้แจ้งเตือน "ส่งคำร้องสำเร็จ" สถานะเป็นรอดำเนินการ</p>` }))) return;
      await act(x, 'receive'); return toast('รับคำร้องแล้ว · รอดำเนินการ');
    }
    if (a === 'issue') {
      const sc = check(await Store.sb.rpc('cert_score', { p_id: x.id })) || {};
      const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
      return dialog({ title: 'สร้างหนังสือรับรองจากคำร้อง', submitLabel: 'สร้างและพิมพ์', undo: false,
        body: `<div class="notice ${sc.pass ? 'success' : 'warn'}">${icon(sc.pass ? 'circle-check' : 'triangle-alert', 'i16')}<span>คะแนนพฤติกรรมภาคเรียน ${esc(sc.term || '')}: <b>${Number(sc.score)}</b> / ${Number(sc.base)} ·
          ${sc.pass ? 'ผ่านเกณฑ์' : `<b>ไม่ผ่านเกณฑ์</b> (ต่ำกว่า ${Number(sc.alert)}) — พิมพ์ได้เฉพาะ ปค.13 เพื่อเสนอพิจารณา ไม่มีหนังสือรับรอง`}<br><span class="muted small">ระบบนับคะแนนจากบันทึกพฤติกรรมในฐานข้อมูล ไม่ต้องกรอกเอง</span></span></div>
          <div class="field"><label>วันที่ออกหนังสือ</label><input class="input" type="date" name="issue_date" value="${today}" required></div>`,
        onSubmit: async (v) => { const y = await act(x, 'issue', { issue_date: v.issue_date }); setTimeout(() => Apps.showReport(docs(y)), 60); } });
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
      <td>${x.need_date ? fmtDate(x.need_date) : '-'}</td><td>${badge(x.status)}</td><td><button type="button" class="btn blue sm" data-cert-open="${esc(x.id)}">${icon('eye', 'i16')}เปิด</button></td></tr>`).join('')}</tbody></table></div>` : empty(msg, 'file-badge'));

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
        ${Apps.stat('inbox', 'รอรับคำร้อง', by('submitted').length, 'คำร้อง', 'amber', 'นักเรียนส่งแล้ว', `${base}?tab=new`)}
        ${Apps.stat('hourglass', 'รอดำเนินการ', by('accepted', 'issued').length, 'คำร้อง', '', 'สร้างหนังสือ / รอ ผอ. ลงนาม', `${base}?tab=work`)}
        ${Apps.stat('package-check', 'รอมารับ', by('ready').length, 'ฉบับ', 'green', 'แจ้งนักเรียนแล้ว', `${base}?tab=ready`)}
        ${Apps.stat('flag', 'จบงานแล้ว', by('done').length, 'ฉบับ', '', 'ภายใน 500 คำร้องล่าสุด', `${base}?tab=done`)}</div>`;
      const tabs = Apps.tabsBar([['new', `รอรับคำร้อง (${by('submitted').length})`], ['work', 'รอดำเนินการ'], ['ready', 'รอมารับ'], ['done', 'ประวัติ']], tab, base);
      let html;
      if (tab === 'trash') html = Apps.trashView('cert', 'คำร้องขอใบรับรองความประพฤติ');
      else if (tab === 'new') html = `<div class="notice">${icon('info', 'i16')}<span>ตรวจรูปถ่ายและข้อมูลที่นักเรียนส่ง แล้วกด <b>รับคำร้อง</b> (นักเรียนได้แจ้งเตือนว่าส่งสำเร็จ) หรือ <b>ไม่ผ่าน</b> พร้อมเหตุผล</span></div>` + rowsHtml(by('submitted'), 'ไม่มีคำร้องรอรับ');
      else if (tab === 'work') html = `<div class="notice">${icon('info', 'i16')}<span>กด <b>สร้างหนังสือรับรองจากคำร้อง</b> ระบบตรวจคะแนนพฤติกรรมให้ แล้วพิมพ์ ปค.13 + หนังสือรับรองเสนอ ผอ. · ลงนามแล้วกด <b>เสร็จสิ้น</b> นักเรียนจะได้แจ้งเตือนให้มารับ</span></div>` + rowsHtml(by('accepted', 'issued'), 'ไม่มีคำร้องรอดำเนินการ');
      else if (tab === 'ready') html = `<div class="notice">${icon('info', 'i16')}<span>นักเรียนมารับแล้ว กด <b>จบงาน</b></span></div>` + rowsHtml(by('ready'), 'ไม่มีหนังสือรอมารับ');
      else html = rowsHtml(by('done', 'rejected', 'cancelled'), 'ยังไม่มีประวัติ');
      return { title: this.name, html: cards + tabs + html,
        after: () => { document.querySelectorAll('#content [data-cert-open]').forEach((b) => b.addEventListener('click', () => view(b.dataset.certOpen))); } };
    },
  };
  window.CertApp = { STATUS, load, forMe, staff, view, loaded: () => loaded, _test: { pk13Half, certPage, docs, TH_DIGIT, set: (l) => { list = l; loaded = true; } } };
  Apps.all.push(app);
})();
