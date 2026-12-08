/* แอป "ของหายได้คืน" (user, 4 Dec 2026) — นักเรียนเก็บของได้แจ้งจากเครื่องตัวเอง (หน้านักเรียน) แล้วนำของมาส่งห้องปกครอง
   ครูห้องปกครอง (ผู้ดูแล สารวัตร หรือผู้ที่ผู้ดูแลเปิดสวิตช์ "เจ้าหน้าที่ของหาย"): กด "รับของแล้ว" → ของขึ้นหน้ารวมรูป
   เจ้าของกด "ขอรับคืน" ที่หน้านักเรียน (หรือเดินมาเอง ครูพิมพ์รหัส) → ครูถ่ายรูปตอนส่งของ บันทึกการคืน → นักเรียนกด "ได้รับของคืนแล้ว" จึงเสร็จ
   ทุกขั้นตรวจสิทธิ์ในฐานข้อมูล (lost_found_save / lost_action) · รูปเก็บใน lost-photos และสำเนาเข้า Google Drive "ของหายได้คืน/<ปี>/<ห้อง>/" */
(function () {
  const { esc, fmtDate, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const CATS = { cash: 'เงินสด', wallet: 'กระเป๋าเงิน', earphones: 'หูฟัง', phone: 'โทรศัพท์มือถือ', tablet: 'ไอแพด / แท็บเล็ต', keys: 'กุญแจรถ / บ้าน', necklace: 'สร้อย',
    glasses: 'แว่นตา', shoes: 'รองเท้า', schoolbag: 'กระเป๋านักเรียน', fan: 'พัดลมมือถือ', powerbank: 'แบตเตอรี่สำรอง', shirt: 'เสื้อ', watch: 'นาฬิกา', folder: 'แฟ้มเอกสาร', belt: 'เข็มขัด', other: 'อื่น ๆ' };
  const STATUS = { submitted: ['รอครูรับของ', 'b-warning'], stored: ['อยู่ที่ห้องปกครอง · รอเจ้าของ', 'b-info'], claimed: ['มีผู้ขอรับคืน', 'b-danger'],
    handed: ['ส่งคืนแล้ว · รอนักเรียนยืนยัน', 'b-navy'], returned: ['คืนเจ้าของแล้ว', 'b-success'], cancelled: ['ยกเลิก', 'b-neutral'] };
  let list = [], loaded = false, loading = null, waiting = null; // waiting = [{id, status}] from the light check
  // buttons only; the database decides (private.lost_staff)
  const staff = () => Store.isAdmin() || (Store.profile && (['inspector', 'grade_head'].includes(Store.profile.role) || (Store.profile.apps && Store.profile.apps.lost_staff === true)));
  const hm = (t) => (t ? String(t).slice(0, 5) + ' น.' : '');
  const badge = (s) => { const [l, c] = STATUS[s] || STATUS.submitted; return `<span class="badge ${c}">${esc(l)}</span>`; };
  const catOpts = (cur, all) => (all ? `<option value="">ทุกหมวด</option>` : '') + Object.entries(CATS).map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try { list = check(await Store.sb.from('lost_items').select('*').order('at', { ascending: false }).limit(500)) || []; loaded = true; waiting = null; }
      finally { loading = null; }
      return list;
    })();
    return loading;
  }
  const by = (st) => list.filter((x) => x.status === st);
  // the bell: items handed in waiting for the teacher, and owners waiting to collect
  const isWaiting = (x) => x.status === 'submitted' || x.status === 'claimed';
  const forMe = () => (staff() ? (waiting || list.filter(isWaiting)) : []);
  // the every-minute check away from the app page (perf, 4 Dec 2026): only the waiting items' id + status, not the whole list
  async function loadWaiting() {
    waiting = check(await Store.sb.from('lost_items').select('id,status').in('status', ['submitted', 'claimed']).limit(500)) || [];
    loaded = false; // the full list may be old now: opening the app page reads it again
    return waiting;
  }

  // one item as a picture tile; tap = details + the next step
  const tile = (x) => `<button type="button" class="lf-tile" data-lf="${esc(x.id)}">
      ${UI.picImg('lost-photos', x.photo, `alt="${esc(CATS[x.category] || '')}" loading="lazy"`)}
      <span class="lf-cap"><b>${esc(CATS[x.category] || '')}</b><span>${fmtDate(x.found_date)}${x.found_time ? ' · ' + esc(hm(x.found_time)) : ''}</span>
      <span class="lf-place">${icon('map-pin', 'i16')}${esc(x.place)}</span>${badge(x.status)}</span></button>`;
  const grid = (l, msg) => (l.length ? `<div class="lf-grid">${l.map(tile).join('')}</div>` : empty(msg, 'package-search'));

  function filterBar(q) {
    return `<div class="toolbar lf-filter no-print" data-stat-sync>
      <div class="field"><label>หมวดสิ่งของ</label><select class="select" id="lf-cat">${catOpts(q.cat || '', true)}</select></div>
      <div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" id="lf-from" value="${esc(q.from || '')}"></div>
      <div class="field"><label>ถึงวันที่</label><input class="input" type="date" id="lf-to" value="${esc(q.to || '')}"></div>
      <div class="field grow"><label>สถานที่</label><input class="input" id="lf-place" maxlength="100" placeholder="เช่น โรงอาหาร" value="${esc(q.place || '')}"></div></div>`;
  }
  const match = (x, f) => (!f.cat || x.category === f.cat) && (!f.from || x.found_date >= f.from) && (!f.to || x.found_date <= f.to)
    && (!f.place || String(x.place || '').toLowerCase().includes(f.place.toLowerCase()));
  function bindFilter(root, src, msg) {
    const box = root.querySelector('#lf-list'), bar = root.querySelector('.lf-filter');
    if (!box || !bar) return;
    const draw = () => {
      const f = { cat: bar.querySelector('#lf-cat').value, from: bar.querySelector('#lf-from').value, to: bar.querySelector('#lf-to').value, place: bar.querySelector('#lf-place').value.trim() };
      box.innerHTML = grid(src.filter((x) => match(x, f)), msg); UI.refreshIcons(); UI.hydratePhotos(box); bindTiles(box);
    };
    bar.addEventListener('input', draw); bar.addEventListener('change', draw);
  }
  function bindTiles(root) { root.querySelectorAll('[data-lf]').forEach((b) => b.addEventListener('click', () => openItem(b.dataset.lf))); }

  /* ---------- details + the teacher's steps ---------- */
  const logTh = { found: 'นักเรียนแจ้งเก็บของได้', receive: 'ครูรับของ', reject: 'ครูไม่ได้รับของ', cancel: 'นักเรียนยกเลิก', claim: 'นักเรียนขอรับคืน', unclaim: 'นักเรียนยกเลิกคำขอรับคืน',
    hand: 'ครูบันทึกการคืนของ', close: 'ครูปิดงาน (นักเรียนยืนยันเองไม่ได้)', confirm: 'นักเรียนยืนยันได้รับของคืน' };
  function details(x) {
    const row = (l, v) => (v ? `<div class="lf-row"><span class="muted">${esc(l)}</span><span>${v}</span></div>` : '');
    return `<div class="lf-detail">${UI.picImg('lost-photos', x.photo, 'class="lf-big" alt="รูปสิ่งของที่เก็บได้"')}
      <div>${badge(x.status)}
      ${row('หมวด', esc(CATS[x.category] || ''))}${row('รายละเอียด', esc(x.detail || ''))}${row('วันที่ / เวลาที่พบ', `${fmtDate(x.found_date)} ${esc(hm(x.found_time))}`)}${row('สถานที่ที่พบ', esc(x.place))}
      ${row('ผู้เก็บได้', `${esc(x.finder_name || '')} <span class="muted">${esc(x.finder_class || '')} · ${esc(x.finder_id)}</span>`)}
      ${row('ครูผู้รับของ', x.received_name ? `${esc(x.received_name)} · ${fmtDate(x.received_at, true)}` : '')}
      ${row('ผู้ขอรับคืน', x.claim_name ? `${esc(x.claim_name)} <span class="muted">${esc(x.claim_class || '')} · ${esc(x.claim_student || '')}</span>${x.claim_note ? `<div class="small">"${esc(x.claim_note)}"</div>` : ''}` : '')}
      ${row('ครูผู้คืนของ', x.return_name ? `${esc(x.return_name)} · ${fmtDate(x.return_at, true)}${x.return_note ? ` · ${esc(x.return_note)}` : ''}` : '')}
      ${row('นักเรียนยืนยันรับของ', x.returned_at ? fmtDate(x.returned_at, true) : '')}
      ${row('เหตุผลที่ยกเลิก', esc(x.cancel_note || ''))}</div></div>
      ${x.return_photo ? `<div class="lf-ret"><b>รูปตอนส่งของคืน</b>${UI.picImg('lost-photos', x.return_photo, 'class="lf-big" alt="รูปตอนส่งของคืน"')}</div>` : ''}
      <details class="small"><summary>ประวัติการดำเนินการ</summary><ul>${(x.log || []).map((l) => `<li>${fmtDate(l.at, true)} · ${esc(logTh[l.action] || l.action)}${l.by ? ' · ' + esc(l.by) : ''}${l.note ? ' · ' + esc(l.note) : ''}</li>`).join('')}</ul></details>`;
  }
  const act = async (id, action, p) => { check(await Store.sb.rpc('lost_action', { p_id: id, p_action: action, p: p || {} })); await load(); if (window.Bell) Bell.update(); App.render(); };

  function openItem(id) {
    const x = list.find((y) => y.id === id);
    if (!x) return;
    const st = staff();
    const foot = [`<button type="button" class="btn ghost" data-close>ปิด</button>`];
    if (st && x.status === 'submitted') foot.push(`<button type="button" class="btn ghost" data-lfa="reject">ไม่ได้รับของ</button>`, `<button type="button" class="btn accent" data-lfa="receive">${icon('package-check', 'i16')}รับของแล้ว</button>`);
    if (st && (x.status === 'stored' || x.status === 'claimed')) foot.push(`<button type="button" class="btn accent" data-lfa="hand">${icon('hand-helping', 'i16')}บันทึกการรับคืน</button>`);
    if (st) foot.unshift(`<button type="button" class="icon-btn" title="ลบ" aria-label="ลบรายการ" data-action="lost-delete" data-id="${esc(x.id)}" style="margin-right:auto">${icon('trash-2', 'i16')}</button>`);
    const d = dialog({ title: `${CATS[x.category] || 'สิ่งของ'} · ${x.place}`, size: 'lg', body: details(x), footer: foot.join('') });
    const root = d.form.closest('.dialog') || d.form;
    UI.hydratePhotos(root);
    root.querySelectorAll('[data-lfa]').forEach((b) => b.addEventListener('click', async () => {
      const a = b.dataset.lfa;
      if (a === 'receive') {
        if (await UI.confirm(`รับ "${CATS[x.category]}" จาก ${x.finder_name || 'นักเรียน'} แล้ว?`, { title: 'ยืนยันรับของ', ok: 'รับของแล้ว', tone: 'info',
          run: () => act(x.id, 'receive') })) { d.close(); toast('รับของแล้ว · ของขึ้นหน้ารวมรูป แจ้งนักเรียนแล้ว'); }
      } else if (a === 'reject') {
        d.close();
        dialog({ title: 'ไม่ได้รับของ', size: 'sm', submitLabel: 'ยืนยัน · แจ้งนักเรียน', submitClass: 'accent',
          body: `<div class="field"><label>เหตุผล <span class="req">*</span></label><textarea class="textarea" name="note" maxlength="300" required minlength="3" placeholder="เช่น นักเรียนไม่ได้นำของมาส่งภายในวันนี้ / แจ้งซ้ำ"></textarea></div>`,
          onSubmit: async (v) => { if ((v.note || '').trim().length < 3) { toast('พิมพ์เหตุผล'); return false; } await act(x.id, 'reject', { note: v.note.trim() }); toast('บันทึกแล้ว · แจ้งนักเรียนแล้ว'); } });
      } else if (a === 'hand') { d.close(); handBack(x); }
    }));
  }

  // the hand-back: the student id of who takes it (filled when the owner asked online), their details, a photo, then save
  function handBack(x) {
    let who = null;
    const dlg = dialog({ title: 'บันทึกการรับสิ่งของคืน', submitLabel: 'บันทึกการคืนของ', submitClass: 'accent',
      body: `<div class="lf-mini">${UI.picImg('lost-photos', x.photo, 'alt=""')}<div><b>${esc(CATS[x.category] || '')}</b><div class="muted small">${fmtDate(x.found_date)} · ${esc(x.place)}</div></div></div>
        <div class="field"><label>เลขประจำตัวนักเรียนที่รับคืน <span class="req">*</span></label><input class="input" name="sid" required ${UI.numAttrs('sid')} value="${esc(x.claim_student || '')}"></div>
        <div id="lf-who" class="lf-who muted small">พิมพ์เลขประจำตัว 5 หลัก</div>
        <div class="field"><label>ถ่ายรูปตอนส่งของคืน <span class="req">*</span></label><input type="file" name="photo" accept="image/*" capture="environment" required></div>
        <img id="lf-prev" alt="รูปตอนส่งของคืน" hidden class="lf-big">
        <label class="chip-check" style="margin-top:8px"><input type="checkbox" name="close"> นักเรียนไม่มีมือถือ / ยืนยันเองไม่ได้ — ปิดงานเลย</label>
        <div class="field" id="lf-why" hidden><label>เหตุผล <span class="req">*</span></label><input class="input" name="note" maxlength="300" placeholder="เช่น นักเรียนไม่มีมือถือ ครูส่งของให้ต่อหน้า"></div>
        <div class="notice">${icon('info', 'i16')}<span>บันทึกแล้วนักเรียนได้รับแจ้งเตือน และต้องกด "ได้รับของคืนแล้ว" ที่หน้านักเรียน งานจึงเสร็จ</span></div>`,
      onSubmit: async (v, form) => {
        const f = form.querySelector('[name=photo]').files[0];
        if (!who) { toast('ไม่พบเลขประจำตัวนักเรียนนี้'); return false; }
        if (!f) { toast('ถ่ายรูปตอนส่งของคืนก่อน'); return false; }
        const close = !!v.close;
        if (close && (v.note || '').trim().length < 3) { toast('พิมพ์เหตุผลที่ปิดงานแทนนักเรียน'); return false; }
        const path = x.id + `/return-${Date.now().toString(36)}.jpg`;
        check(await Store.sb.storage.from('lost-photos').upload(path, await UI.shrinkImage(f, 1280, 0.85), { contentType: 'image/jpeg' }));
        await act(x.id, 'hand', { student_id: who.id, photo: path, close, note: (v.note || '').trim() });
        Store.driveSync('lost-photos', path); // Drive copy, like every picture
        toast(close ? 'คืนของเรียบร้อย · ปิดงานแล้ว' : 'บันทึกการคืนแล้ว · รอนักเรียนกดยืนยันได้รับของ');
      } });
    const form = dlg.form, box = form.querySelector('#lf-who'), sid = form.querySelector('[name=sid]');
    UI.hydratePhotos(form);
    const look = async () => {
      who = null;
      const v = sid.value.trim();
      if (!/^[0-9]{5}$/.test(v)) { box.innerHTML = 'พิมพ์เลขประจำตัว 5 หลัก'; return; }
      box.innerHTML = 'กำลังค้นหา…';
      try {
        const s = check(await Store.sb.rpc('lost_student', { p_sid: v }));
        if (sid.value.trim() !== v) return;
        if (!s) { box.innerHTML = '<span class="badge b-danger">ไม่พบเลขประจำตัวนี้</span>'; return; }
        who = s;
        box.innerHTML = `<div class="lf-mini">${s.photo ? UI.picImg('student-photos', s.photo, 'alt=""') : ''}<div><b>${esc(s.name)}</b><div>ม.${esc(s.grade)}/${esc(s.room)} เลขที่ ${esc(s.no ?? '')} · ${esc(s.id)}</div>
          <div>${s.phone ? UI.telLinks(s.phone) : '<span class="muted">ไม่มีเบอร์โทรในทะเบียน</span>'}</div>${x.claim_student && x.claim_student !== s.id ? '<div class="badge b-warning">ไม่ใช่คนที่ขอรับคืนในระบบ</div>' : ''}</div></div>`;
        UI.hydratePhotos(box);
      } catch (e) { box.textContent = e.message; }
    };
    sid.addEventListener('input', look); look();
    const fl = form.querySelector('[name=photo]'), im = form.querySelector('#lf-prev');
    fl.addEventListener('change', () => { if (im.src) URL.revokeObjectURL(im.src); const f = fl.files[0]; im.hidden = !f; if (f) im.src = URL.createObjectURL(f); });
    const cl = form.querySelector('[name=close]'), why = form.querySelector('#lf-why');
    cl.addEventListener('change', () => { why.hidden = !cl.checked; });
  }

  const app = {
    id: 'lost', name: 'ของหายได้คืน', short: 'ของหาย', icon: 'package-search', rule: '', staffOnly: true,
    show: () => staff(), // only the ห้องปกครอง side sees the app; students use their own page
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report(kind, id) {
      const x = list.find((y) => y.id === id);
      if (!x) return null;
      return { title: `ของหายได้คืน · ${CATS[x.category] || ''}`, studentId: x.claim_student || x.finder_id, by: x.return_name || x.received_name,
        rows: [['หมวด', esc(CATS[x.category] || '')], ['รายละเอียด', esc(x.detail)], ['วันที่ / เวลาที่พบ', `${fmtDate(x.found_date)} ${esc(hm(x.found_time))}`], ['สถานที่ที่พบ', esc(x.place)],
          ['ผู้เก็บได้', `${esc(x.finder_name)} ${esc(x.finder_class)}`], ['ครูผู้รับของ', esc(x.received_name)], ['ผู้รับคืน', `${esc(x.claim_name || '')} ${esc(x.claim_class || '')}`],
          ['ครูผู้คืนของ', esc(x.return_name)], ['สถานะ', esc((STATUS[x.status] || STATUS.submitted)[0])]],
        extra: `${UI.picImg('lost-photos', x.photo, 'style="max-width:48%;max-height:300px" alt="รูปสิ่งของ"')} ${UI.picImg('lost-photos', x.return_photo, 'style="max-width:48%;max-height:300px" alt="รูปตอนคืน"')}`,
        signs: [[x.claim_name || '', 'ผู้รับของคืน'], [x.return_name || '', 'ครูผู้คืนของ'], ['', 'ผู้รับรอง']] };
    },
    page(q) {
      if (!staff()) return { title: this.name, html: `<div class="card">${empty('แอปนี้สำหรับครูห้องปกครอง (ผู้ดูแล สารวัตร หัวหน้าระดับ หรือเจ้าหน้าที่ของหาย) · นักเรียนแจ้งเก็บของได้ / ขอรับคืนที่หน้านักเรียน', 'lock')}</div>` };
      if (!loaded) {
        return { title: this.name, html: `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`,
          after: () => load().then(() => App.render()).catch((e) => { document.getElementById('content').innerHTML = `<div class="card card-body">${esc(e.message)}</div>`; }) };
      }
      const base = '#/apps/lost';
      const sub = by('submitted'), clm = by('claimed'), gal = list.filter((x) => x.status === 'stored' || x.status === 'claimed');
      const tab = q.tab || (sub.length ? 'receive' : 'gallery');
      const cards = `<div class="grid g5">
        ${Apps.stat('inbox', 'รอครูรับของ', sub.length, 'ชิ้น', 'amber', 'นักเรียนแจ้งแล้ว', `${base}?tab=receive`)}
        ${Apps.stat('package', 'อยู่ที่ห้องปกครอง', by('stored').length, 'ชิ้น', '', 'รอเจ้าของ', `${base}?tab=gallery&st=stored`)}
        ${Apps.stat('hand', 'มีผู้ขอรับคืน', clm.length, 'ชิ้น', 'red', 'รอมารับ', `${base}?tab=claims`)}
        ${Apps.stat('hourglass', 'รอนักเรียนยืนยัน', by('handed').length, 'ชิ้น', '', '', `${base}?tab=history&st=handed`)}
        ${Apps.stat('package-check', 'คืนเจ้าของแล้ว', by('returned').length, 'ชิ้น', 'green', '', `${base}?tab=history&st=returned`)}</div>`;
      const tabs = Apps.tabsBar([['gallery', 'หน้ารวมสิ่งของ'], ['receive', `รอรับของ (${sub.length})`], ['claims', `ขอรับคืน (${clm.length})`], ['history', 'ประวัติ']], tab, base);
      let html, src = [], msg = '';
      if (tab === 'trash') html = Apps.trashView('lost', 'ของหายได้คืน');
      else if (tab === 'receive') {
        html = `<div class="notice">${icon('info', 'i16')}<span>นักเรียนแจ้งเก็บของได้จากเครื่องตัวเองแล้ว เมื่อนักเรียนยื่นของให้ กดที่รูป → <b>รับของแล้ว</b></span></div><div id="lf-list">${grid(sub, 'ไม่มีของรอรับ')}</div>`;
      } else if (tab === 'claims') {
        html = `<div class="notice">${icon('info', 'i16')}<span>นักเรียนกด "ขอรับคืน" แล้ว เมื่อมารับ กดที่รูป → <b>บันทึกการรับคืน</b> (ตรวจชื่อ ถ่ายรูปตอนส่งของ)</span></div><div id="lf-list">${grid(clm, 'ไม่มีคำขอรับคืน')}</div>`;
      } else if (tab === 'history') {
        src = list.filter((x) => (q.st ? x.status === q.st : ['handed', 'returned', 'cancelled'].includes(x.status))); msg = 'ยังไม่มีประวัติ';
        html = filterBar(q) + `<div id="lf-list">${grid(src.filter((x) => match(x, q)), msg)}</div>`;
      } else {
        src = q.st ? gal.filter((x) => x.status === q.st) : gal; msg = 'ไม่มีสิ่งของที่รอเจ้าของ';
        html = `<p class="muted">สิ่งของที่อยู่ที่ห้องปกครอง (นักเรียนเห็นหน้ารวมนี้ที่หน้านักเรียน โดยไม่เห็นชื่อคนเก็บได้) · นักเรียนเดินมารับเอง กดที่รูป → บันทึกการรับคืน</p>`
          + filterBar(q) + `<div id="lf-list">${grid(src.filter((x) => match(x, q)), msg)}</div>`;
      }
      return { title: this.name, html: cards + tabs + html,
        after: () => {
          const root = document.getElementById('content');
          UI.hydratePhotos(root); bindTiles(root);
          if (src.length || msg) bindFilter(root, src, msg);
        } };
    },
  };
  window.LostApp = { CATS, STATUS, load, loadWaiting, forMe, staff, loaded: () => loaded, _test: { tile, details, match, set: (l) => { list = l; loaded = true; waiting = null; }, setWaiting: (w) => { waiting = w; } } };
  Apps.all.push(app);
})();
