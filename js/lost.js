/* แอป "ของหายได้คืน" (user, 4 Dec 2026) — นักเรียนเก็บของได้แจ้งจากเครื่องตัวเอง (หน้านักเรียน) แล้วนำของมาส่งห้องปกครอง
   ครูห้องปกครอง (ผู้ดูแล สารวัตร หรือผู้ที่ผู้ดูแลเปิดสวิตช์ "เจ้าหน้าที่ของหาย"): กด "รับของแล้ว" → ของขึ้นหน้ารวมรูป
   เจ้าของกด "ขอรับคืน" ที่หน้านักเรียน (หรือเดินมาเอง ครูพิมพ์รหัส) → ครูถ่ายรูปตอนส่งของ บันทึกการคืน → นักเรียนกด "ได้รับของคืนแล้ว" จึงเสร็จ
   ทุกขั้นตรวจสิทธิ์ในฐานข้อมูล (lost_found_save / lost_action) · รูปเก็บใน lost-photos และสำเนาเข้า Google Drive "ของหายได้คืน/<ปี>/<ห้อง>/" */
(function () {
  const { esc, fmtDate, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const CATS = { cash: 'เงินสด', wallet: 'กระเป๋าเงิน', earphones: 'หูฟัง', phone: 'โทรศัพท์มือถือ', tablet: 'ไอแพด / แท็บเล็ต', keys: 'กุญแจรถ / บ้าน', necklace: 'สร้อย',
    glasses: 'แว่นตา', shoes: 'รองเท้า', schoolbag: 'กระเป๋านักเรียน', fan: 'พัดลมมือถือ', powerbank: 'แบตเตอรี่สำรอง', shirt: 'เสื้อ', watch: 'นาฬิกา', folder: 'แฟ้มเอกสาร', belt: 'เข็มขัด', cosmetics: 'เครื่องสำอาง', other: 'อื่น ๆ' };
  const STATUS = { submitted: ['รอครูรับของ', 'b-warning'], stored: ['อยู่ที่ห้องปกครอง · รอเจ้าของ', 'b-info'], claimed: ['มีผู้ขอรับคืน', 'b-danger'],
    handed: ['ส่งคืนแล้ว · รอนักเรียนยืนยัน', 'b-navy'], returned: ['คืนเจ้าของแล้ว', 'b-success'], cancelled: ['ยกเลิก', 'b-neutral'] };
  let list = [], gallery = [], loaded = false, loading = null, waiting = null; // waiting = [{id, status}] from the light check
  // buttons only; the database decides (private.lost_staff)
  const staff = () => Store.isAdmin() || (Store.profile && (['inspector', 'grade_head'].includes(Store.profile.role) || (Store.profile.apps && Store.profile.apps.lost_staff === true)));
  const hm = (t) => (t ? String(t).slice(0, 5) + ' น.' : '');
  const badge = (s) => { const [l, c] = STATUS[s] || STATUS.submitted; return `<span class="badge ${c}">${esc(l)}</span>`; };
  const catOpts = (cur, all) => (all ? `<option value="">ทุกหมวด</option>` : '') + Object.entries(CATS).map(([k, l]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try {
        // other teachers: own filed rows (RLS) + the gallery the way students see it (no finder, no place, cash without photo; 10 Dec 2026)
        const [l, g] = await Promise.all([Store.sb.from('lost_items').select('*').order('at', { ascending: false }).limit(500),
          staff() ? Promise.resolve({ data: [] }) : Store.sb.rpc('lost_gallery')]);
        list = check(l) || []; gallery = check(g) || []; loaded = true; waiting = null;
      }
      finally { loading = null; }
      return list;
    })();
    return loading;
  }
  const by = (st) => list.filter((x) => x.status === st);
  // the bell: items handed in waiting for the teacher, and owners waiting to collect
  const isWaiting = (x) => x.status === 'submitted'; // 8 Dec 2026: students no longer claim online; teachers record the return
  const forMe = () => (staff() ? (waiting || list.filter(isWaiting)) : []);
  // the every-minute check away from the app page (perf, 4 Dec 2026): only the waiting items' id + status, not the whole list
  async function loadWaiting() {
    waiting = check(await Store.sb.from('lost_items').select('id,status').in('status', ['submitted']).limit(500)) || [];
    loaded = false; // the full list may be old now: opening the app page reads it again
    return waiting;
  }

  // running number per category per academic year, given by the database when ห้องปกครอง receives it (18 Dec 2026): หูฟัง 2/2569
  const numOf = (x) => (x.cat_no ? ` ${x.cat_no}/${x.cat_year}` : '');
  const nameOf = (x) => (CATS[x.category] || '') + numOf(x);
  // one item as a picture tile; tap = details + the next step
  const tile = (x) => `<button type="button" class="lf-tile" data-lf="${esc(x.id)}">
      ${UI.thumbImg('lost-photos', x.photo, `alt="${esc(CATS[x.category] || '')}" loading="lazy"`)}
      <span class="lf-cap"><b>${esc(nameOf(x))}</b><span>${fmtDate(x.found_date)}${x.found_time ? ' · ' + esc(hm(x.found_time)) : ''}</span>
      <span class="lf-place">${icon('map-pin', 'i16')}${esc(x.place)}</span>${badge(x.status)}</span></button>`;
  const grid = (l, msg) => (l.length ? `<div class="lf-grid">${l.map(tile).join('')}</div>` : empty(msg, 'package-search'));

  function filterBar(q) {
    return `<div class="toolbar lf-filter no-print" data-stat-sync>
      <div class="field"><label>หมวดสิ่งของ</label><select class="select" id="lf-cat">${catOpts(q.cat || '', true)}</select></div>
      <div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" id="lf-from" value="${esc(q.from || '')}"></div>
      <div class="field"><label>ถึงวันที่</label><input class="input" type="date" id="lf-to" value="${esc(q.to || '')}"></div>
      <div class="field grow"><label>สถานที่ / เลขที่</label><input class="input" id="lf-place" maxlength="100" placeholder="เช่น โรงอาหาร หรือ หูฟัง 2" value="${esc(q.place || '')}"></div></div>`;
  }
  const match = (x, f) => (!f.cat || x.category === f.cat) && (!f.from || x.found_date >= f.from) && (!f.to || x.found_date <= f.to)
    && (!f.place || `${x.place || ''} ${nameOf(x)}`.toLowerCase().includes(f.place.toLowerCase()));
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
  // the gallery for teachers outside ห้องปกครอง = the student view (no place, cash hidden)
  const gLabel = (x) => (x.category === 'cash' ? 'มีผู้เก็บเงินได้' + (x.cat_no ? ' · ' + nameOf(x) : '') : nameOf(x));
  const gGrid = (l) => (l.length ? `<div class="lf-grid">${l.map((x) => `<button type="button" class="lf-tile" data-lg="${esc(x.id)}">${x.category === 'cash'
    ? `<span class="lf-cash">${icon('banknote', 'i28')}<span>มีผู้เก็บเงินได้</span></span>` : UI.thumbImg('lost-photos', x.photo, 'alt="" loading="lazy"')}
    <span class="lf-cap"><b>${esc(gLabel(x))}</b><span>${fmtDate(x.found_date)}${x.found_time ? ' · ' + esc(hm(x.found_time)) : ''}</span></span></button>`).join('')}</div>`
    : empty('ยังไม่มีของที่รอเจ้าของ', 'package-search'));
  function bindGallery(root) {
    root.querySelectorAll('[data-lg]').forEach((b) => b.addEventListener('click', () => {
      const x = gallery.find((y) => y.id === b.dataset.lg);
      if (!x) return;
      const d = dialog({ title: gLabel(x), size: 'sm', cancelLabel: 'ปิด',
        body: `${x.category === 'cash' ? '' : UI.picImg('lost-photos', x.photo, 'class="lf-big" alt="รูปสิ่งของ"')}<p><b>${esc(gLabel(x))}</b> · ${fmtDate(x.found_date)}${x.found_time ? ' ' + esc(hm(x.found_time)) : ''}${x.detail ? `<br><span class="muted">${esc(x.detail)}</span>` : ''}</p>
          <div class="notice">${icon('info', 'i16')}<span>ถ้าเป็นของนักเรียนในที่ปรึกษา ให้นักเรียนไปรับที่<b>ห้องปกครอง</b> หรือหัวหน้าระดับ (นำบัตรนักเรียนไปด้วย)</span></div>` });
      UI.hydratePhotos(d.form);
    }));
  }

  const baht = (n) => Number(n).toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 }) + ' บาท';
  // amount of found cash (18 Dec 2026): ห้องปกครอง staff only; students never see it; used for certificates of honest students
  function amountDialog(x) {
    dialog({ title: `จำนวนเงิน · ${nameOf(x)}`, size: 'sm', submitLabel: 'บันทึกจำนวนเงิน',
      body: `<p class="muted small">ใช้ทำเกียรติบัตรให้นักเรียนที่นำเงินมาส่ง · นักเรียนไม่เห็นจำนวนนี้</p>
        <div class="field"><label>จำนวนเงิน (บาท) <span class="req">*</span></label><input class="input" type="number" name="amount" min="0" max="10000000" step="0.01" inputmode="decimal" required value="${x.amount != null ? esc(String(x.amount)) : ''}"></div>`,
      onSubmit: async (v) => {
        const n = Number(v.amount);
        if (!(v.amount !== '' && n >= 0 && n <= 10000000)) { toast('ใส่จำนวนเงินเป็นตัวเลข', 'error'); return false; }
        check(await Store.sb.rpc('lost_set_amount', { p_id: x.id, p_amount: n })); await load(); App.render(); toast('บันทึกจำนวนเงินแล้ว');
      } });
  }
  // นักเรียนทำความดี (18 Dec 2026): students who handed in found things, for certificates. Counts items ห้องปกครอง received
  // (not rejected / cancelled); teachers' own filings have no student and are left out. Data = the list staff already read.
  const GOOD = ['stored', 'claimed', 'handed', 'returned'];
  function goodRows(src, f) {
    const m = new Map();
    src.forEach((x) => {
      if (!x.finder_id || !GOOD.includes(x.status) || (f.from && x.found_date < f.from) || (f.to && x.found_date > f.to)) return;
      const r = m.get(x.finder_id) || { id: x.finder_id, name: x.finder_name || '', cls: x.finder_class || '', n: 0, cash: 0, cashN: 0, back: 0, last: '' };
      r.n++; if (x.category === 'cash') { r.cashN++; r.cash += Number(x.amount) || 0; }
      if (x.status === 'returned') r.back++;
      if (x.found_date > r.last) r.last = x.found_date;
      m.set(x.finder_id, r);
    });
    const out = [...m.values()].filter((r) => !f.grade || String(r.cls).startsWith('ม.' + f.grade + '/'));
    return out.sort((a, b) => (f.sort === 'cash' ? b.cash - a.cash || b.n - a.n : b.n - a.n || b.cash - a.cash) || a.name.localeCompare(b.name, 'th'));
  }
  const goodTable = (rows) => (rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th class="num">ที่</th><th>นักเรียน</th><th>ชั้น</th><th class="num">ของที่นำมาส่ง (ชิ้น)</th><th class="num">ส่งเงินสด (ครั้ง)</th><th class="num">รวมเงินที่นำมาส่ง</th><th class="num">คืนเจ้าของแล้ว (ชิ้น)</th><th>ล่าสุด</th></tr></thead><tbody>
    ${rows.map((r, i) => `<tr><td class="num">${i + 1}</td><td>${esc(r.name)} <span class="muted small">${esc(r.id)}</span></td><td>${esc(r.cls)}</td><td class="num"><b>${r.n}</b></td><td class="num">${r.cashN || '-'}</td><td class="num">${r.cashN ? esc(baht(r.cash)) : '-'}</td><td class="num">${r.back || '-'}</td><td>${fmtDate(r.last)}</td></tr>`).join('')}</tbody></table></div>`
    : empty('ยังไม่มีนักเรียนที่นำของมาส่งในช่วงนี้', 'award'));
  function goodBar(q) {
    const g = q.grade || '', so = q.sort || 'items';
    return `<div class="toolbar no-print" data-keep>
      <div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" id="lg-from" value="${esc(q.from || '')}"></div>
      <div class="field"><label>ถึงวันที่</label><input class="input" type="date" id="lg-to" value="${esc(q.to || '')}"></div>
      <div class="field"><label>ระดับชั้น</label><select class="select" id="lg-grade"><option value="">ทุกระดับ</option>${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}"${String(n) === g ? ' selected' : ''}>ม.${n}</option>`).join('')}</select></div>
      <div class="field"><label>เรียงตาม</label><select class="select" id="lg-sort"><option value="items"${so === 'items' ? ' selected' : ''}>จำนวนของที่นำมาส่ง</option><option value="cash"${so === 'cash' ? ' selected' : ''}>จำนวนเงินที่นำมาส่ง</option></select></div>
      <div class="field" style="align-self:flex-end"><button type="button" class="btn green" id="lg-xlsx">${icon('file-spreadsheet', 'i16')}ส่งออก Excel</button></div></div>`;
  }
  function bindGood(root) {
    const v = (id) => (root.querySelector('#' + id) || {}).value || '';
    const f = () => ({ from: v('lg-from'), to: v('lg-to'), grade: v('lg-grade'), sort: v('lg-sort') });
    const box = root.querySelector('#lg-list');
    const draw = () => { box.innerHTML = goodTable(goodRows(list, f())); UI.refreshIcons(); };
    root.querySelectorAll('#lg-from,#lg-to,#lg-grade,#lg-sort').forEach((el) => el.addEventListener('change', draw));
    const xb = root.querySelector('#lg-xlsx');
    if (xb) xb.addEventListener('click', async () => {
      const X = await UI.loadXlsx(), rows = goodRows(list, f()), wb = X.utils.book_new();
      X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['ที่', 'รหัสนักเรียน', 'ชื่อ - สกุล', 'ชั้น', 'ของที่นำมาส่ง (ชิ้น)', 'ส่งเงินสด (ครั้ง)', 'รวมเงินที่นำมาส่ง (บาท)', 'คืนเจ้าของแล้ว (ชิ้น)', 'ล่าสุด']]
        .concat(rows.map((r, i) => [i + 1, r.id, r.name, r.cls, r.n, r.cashN, r.cash, r.back, r.last]))), 'นักเรียนทำความดี');
      X.writeFile(wb, `นักเรียนทำความดี-ของหายได้คืน${f().from ? '-' + f().from : ''}${f().to ? '-' + f().to : ''}.xlsx`);
    });
  }
  /* ---------- details + the teacher's steps ---------- */
  const logTh = { found: 'นักเรียนแจ้งเก็บของได้', found_staff: 'ครูบันทึกของที่เก็บได้', receive: 'ครูรับของ', reject: 'ครูไม่ได้รับของ', cancel: 'นักเรียนยกเลิก', claim: 'นักเรียนขอรับคืน', unclaim: 'นักเรียนยกเลิกคำขอรับคืน',
    hand: 'ครูบันทึกการคืนของ · เสร็จสิ้น', category: 'ครูแก้หมวด', amount: 'ครูบันทึกจำนวนเงิน', close: 'ครูปิดงาน (นักเรียนยืนยันเองไม่ได้)', confirm: 'นักเรียนยืนยันได้รับของคืน' };
  function details(x) {
    const row = (l, v) => (v ? `<div class="lf-row"><span class="muted">${esc(l)}</span><span>${v}</span></div>` : '');
    return `<div class="lf-detail">${UI.picImg('lost-photos', x.photo, 'class="lf-big" alt="รูปสิ่งของที่เก็บได้"')}
      <div>${badge(x.status)}
      ${row('หมวด', esc(nameOf(x)))}${x.category === 'cash' ? row('จำนวนเงิน', x.amount != null ? esc(baht(x.amount)) : '<span class="muted">ยังไม่ได้ใส่</span>') : ''}${row('รายละเอียด', esc(x.detail || ''))}${row('วันที่ / เวลาที่พบ', `${fmtDate(x.found_date)} ${esc(hm(x.found_time))}`)}${row('สถานที่ที่พบ', esc(x.place))}
      ${row('ผู้เก็บได้', `${esc(x.finder_name || '')} <span class="muted">${esc(x.finder_class || '')}${x.finder_id ? ' · ' + esc(x.finder_id) : ''}</span>`)}
      ${x.finder_kind === 'outsider' && x.finder_phone ? row('ติดต่อผู้เก็บได้', UI.telLinks(x.finder_phone)) : ''}
      ${x.finder_kind && x.finder_kind !== 'staff' && x.by_name ? row('ครูผู้บันทึก', esc(x.by_name)) : ''}
      ${row('ครูผู้รับของ', x.received_name ? `${esc(x.received_name)} · ${fmtDate(x.received_at, true)}` : '')}
      ${row('ผู้ขอรับคืน', x.claim_name ? `${esc(x.claim_name)} <span class="muted">${esc(x.claim_class || '')}${x.claim_student ? ' · ' + esc(x.claim_student) : ''}</span>${x.claim_note ? `<div class="small">"${esc(x.claim_note)}"</div>` : ''}` : '')}
      ${x.claim_kind === 'outsider' ? row('ติดต่อผู้รับคืน', `${UI.telLinks(x.claim_phone || '')} ${x.claim_idcheck ? '<span class="badge b-success">ตรวจบัตรประชาชนแล้ว</span>' : ''}`) : ''}
      ${row('ผู้รับบอกลักษณะของว่า', x.claim_desc ? esc(x.claim_desc) : '')}
      ${row('ครูผู้คืนของ', x.return_name ? `${esc(x.return_name)} · ${fmtDate(x.return_at, true)}${x.return_note ? ` · ${esc(x.return_note)}` : ''}` : '')}
      ${row('นักเรียนยืนยันรับของ', x.returned_at ? fmtDate(x.returned_at, true) : '')}
      ${row('เหตุผลที่ยกเลิก', esc(x.cancel_note || ''))}</div></div>
      ${x.return_photo ? `<div class="lf-ret"><b>รูปตอนส่งของคืน</b>${UI.picImg('lost-photos', x.return_photo, 'class="lf-big" alt="รูปตอนส่งของคืน"')}</div>` : ''}
      <details class="small"><summary>ประวัติการดำเนินการ</summary><ul>${(x.log || []).map((l) => `<li>${fmtDate(l.at, true)} · ${esc(logTh[l.action] || l.action)}${l.by ? ' · ' + esc(l.by) : ''}${l.note ? ' · ' + esc(l.action === 'category' ? l.note.split(' → ').map((k) => CATS[k] || k).join(' → ') : l.note) : ''}</li>`).join('')}</ul></details>`;
  }
  const act = async (id, action, p) => { check(await Store.sb.rpc('lost_action', { p_id: id, p_action: action, p: p || {} })); await load(); if (window.Bell) Bell.update(); App.render(); };

  function openItem(id) {
    const x = list.find((y) => y.id === id);
    if (!x) return;
    const st = staff();
    const foot = [`<button type="button" class="btn ghost" data-close>ปิด</button>`];
    if (st && x.status === 'submitted') foot.push(`<button type="button" class="btn ghost" data-lfa="reject">ไม่ได้รับของ</button>`, `<button type="button" class="btn accent" data-lfa="receive">${icon('package-check', 'i16')}รับของแล้ว</button>`);
    if (st && (x.status === 'stored' || x.status === 'claimed' || x.status === 'handed')) foot.push(`<button type="button" class="btn accent" data-lfa="hand">${icon('hand-helping', 'i16')}บันทึกการรับคืน</button>`);
    // a teacher's own filing still waiting for ห้องปกครอง: cancel (the database checks it is theirs)
    if (!st && x.status === 'submitted' && x.by_user === (Store.profile && Store.profile.id)) foot.push(`<button type="button" class="btn ghost" data-lfa="cancel">ยกเลิกรายการ</button>`);
    if (st && x.category === 'cash' && x.status !== 'cancelled' && x.status !== 'submitted' && !Store.readOnly()) foot.push(`<button type="button" class="btn green" data-lfa="amount">${icon('banknote', 'i16')}${x.amount != null ? 'แก้จำนวนเงิน' : 'ใส่จำนวนเงิน'}</button>`);
    if (st && x.status !== 'cancelled' && !Store.readOnly()) foot.push(`<button type="button" class="btn blue" data-lfa="category">${icon('tag', 'i16')}แก้หมวด</button>`);
    if (st) foot.unshift(`<button type="button" class="icon-btn" title="ลบ" aria-label="ลบรายการ" data-action="lost-delete" data-id="${esc(x.id)}" style="margin-right:auto">${icon('trash-2', 'i16')}</button>`);
    const d = dialog({ title: `${nameOf(x) || 'สิ่งของ'} · ${x.place}`, size: 'lg', body: details(x), footer: foot.join('') });
    const root = d.form.closest('.dialog') || d.form;
    UI.hydratePhotos(root);
    root.querySelectorAll('[data-lfa]').forEach((b) => b.addEventListener('click', async () => {
      const a = b.dataset.lfa;
      if (a === 'receive') {
        if (await UI.confirm(`รับ "${CATS[x.category]}" จาก ${x.finder_name || 'นักเรียน'} แล้ว?`, { title: 'ยืนยันรับของ', ok: 'รับของแล้ว', tone: 'info',
          run: () => act(x.id, 'receive') })) { d.close(); toast('รับของแล้ว · ของขึ้นหน้ารวมรูป แจ้งนักเรียนแล้ว'); if (x.category === 'cash') { const y = list.find((z) => z.id === x.id); if (y) amountDialog(y); } }
      } else if (a === 'reject') {
        d.close();
        dialog({ title: 'ไม่ได้รับของ', size: 'sm', submitLabel: 'ยืนยัน · แจ้งนักเรียน', submitClass: 'accent',
          body: `<div class="field"><label>เหตุผล <span class="req">*</span></label><textarea class="textarea" name="note" maxlength="300" required minlength="3" placeholder="เช่น นักเรียนไม่ได้นำของมาส่งภายในวันนี้ / แจ้งซ้ำ"></textarea></div>`,
          onSubmit: async (v) => { if ((v.note || '').trim().length < 3) { toast('พิมพ์เหตุผล'); return false; } await act(x.id, 'reject', { note: v.note.trim() }); toast('บันทึกแล้ว · แจ้งนักเรียนแล้ว'); } });
      } else if (a === 'category') {
        d.close();
        dialog({ title: 'แก้หมวดสิ่งของ', size: 'sm', submitLabel: 'บันทึกหมวด',
          body: `<p class="muted small">หมวดเดิม: ${esc(CATS[x.category] || '')}${x.category === 'cash' ? '' : ' · ถ้าเปลี่ยนเป็นเงินสด นักเรียนจะไม่เห็นรูปและรายละเอียด'}</p>
            <div class="field"><label>หมวดที่ถูกต้อง <span class="req">*</span></label><select class="select" name="category" required>${catOpts(x.category, false)}</select></div>`,
          onSubmit: async (v) => { if (v.category === x.category) { toast('หมวดเหมือนเดิม'); return false; } check(await Store.sb.rpc('lost_set_category', { p_id: x.id, p_category: v.category })); await load(); App.render(); toast('แก้หมวดแล้ว'); } });
      } else if (a === 'hand') { d.close(); handBack(x); }
      else if (a === 'amount') { d.close(); amountDialog(x); }
      else if (a === 'cancel') {
        if (await UI.confirm('ยกเลิกรายการที่แจ้งเก็บของได้นี้?', { title: 'ยกเลิกรายการ', ok: 'ยกเลิกรายการ', tone: 'warn', run: () => act(x.id, 'cancel') })) { d.close(); toast('ยกเลิกแล้ว'); }
      }
    }));
  }

  // a teacher / staff member who found something (user, 8 Dec 2026): same form as the student page, finder = the teacher.
  // ห้องปกครอง staff filing → stored at once (lost_staff_found decides); others → waits for รับของ.
  function openFound() {
    const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10), min = new Date(Date.now() + 7 * 36e5 - 30 * 864e5).toISOString().slice(0, 10);
    const d = new Date(), now = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const keep = staff();
    const dlg = dialog({ title: 'เก็บของได้ (บันทึกโดยครู)', submitLabel: keep ? 'บันทึก · ขึ้นหน้ารวมรูป' : 'บันทึก · แจ้งห้องปกครอง', submitClass: 'accent',
      body: `<div class="field"><label>ผู้เก็บได้ <span class="req">*</span></label><div class="lf-kinds" role="radiogroup">${FKINDS.map(([k, t, ic], i) => `<label class="lf-kind"><input type="radio" name="fkind" value="${k}"${i ? '' : ' checked'}>${icon(ic, 'i16')}<span>${t}</span></label>`).join('')}</div></div>
        <div data-fk="student" hidden>
          <div class="field"><label>เลขประจำตัวนักเรียนที่เก็บได้ <span class="req">*</span></label><input class="input" name="fsid" ${UI.numAttrs('sid')}></div>
          <div id="lf-fwho" class="lf-who muted small">พิมพ์เลขประจำตัว 5 หลัก · นับเข้าแท็บ "นักเรียนทำความดี"</div>
        </div>
        <div data-fk="outsider" hidden><div class="form-grid">
          <div class="field"><label>ชื่อ-นามสกุลผู้เก็บได้ <span class="req">*</span></label><input class="input" name="fname" maxlength="120"></div>
          <div class="field"><label>เบอร์โทร</label><input class="input" name="fphone" ${UI.numAttrs('phone')} placeholder="ไม่บังคับ"></div>
          <div class="field full"><label>เกี่ยวข้องกับโรงเรียนเป็น <span class="req">*</span></label><input class="input" name="frel" list="lf-frel-dl" maxlength="80" placeholder="เช่น ผู้ปกครอง"><datalist id="lf-frel-dl">${RELATIONS.map((r) => `<option value="${r}">`).join('')}</datalist></div>
        </div><div class="muted small">ชื่อและเบอร์ผู้เก็บได้เห็นเฉพาะครู</div></div>
        <div class="form-grid">
        <div class="field"><label>วันที่เก็บได้ <span class="req">*</span></label><input class="input" type="date" name="found_date" value="${today}" min="${min}" max="${today}" required></div>
        <div class="field"><label>เวลา</label><input class="input" type="time" name="found_time" value="${now}"></div>
        <div class="field"><label>สิ่งของที่เก็บได้ <span class="req">*</span></label><select class="select" name="category" required><option value="" selected disabled>— เลือกหมวดที่เก็บได้ —</option>${catOpts('', false)}</select></div>
        <div class="field"><label>รายละเอียด (สี ยี่ห้อ)</label><input class="input" name="detail" maxlength="300" placeholder="เช่น สีดำ เคสลายการ์ตูน"></div>
        <div class="field full"><label>สถานที่ที่พบของ <span class="req">*</span></label><input class="input" name="place" maxlength="200" required placeholder="เช่น ห้อง 2305 ใต้โต๊ะ"></div>
        <div class="field full"><label>รูปสิ่งของที่เก็บได้ <span class="req">*</span></label><input class="input lf-file" type="file" name="photo" accept="image/*" required><div class="muted small">ถ่ายรูปใหม่ หรือเลือกจากคลังรูปภาพก็ได้</div>
          <img id="lf-prev" class="lf-big" alt="รูปสิ่งของ" hidden></div></div>
        <div class="notice">${icon('info', 'i16')}<span>${keep ? 'คุณเป็นครูห้องปกครอง ของจะขึ้นหน้ารวมรูปทันที และแจ้งนักเรียนทุกคน' : 'บันทึกแล้วนำของไปส่งที่<b>ห้องปกครอง</b> ครูห้องปกครองกด "รับของแล้ว" ของจึงขึ้นให้นักเรียนเห็น'}</span></div>`,
      onSubmit: async (v, form) => {
        const f = form.querySelector('[name=photo]').files[0];
        if (!f) { toast('แนบรูปสิ่งของที่เก็บได้ก่อน'); return false; }
        if (!(v.place || '').trim()) { toast('ระบุสถานที่ที่พบของ'); return false; }
        const kind = v.fkind || 'staff', who = { kind };
        if (kind === 'student') {
          who.student_id = (v.fsid || '').trim();
          if (!/^[0-9]{5}$/.test(who.student_id)) { toast('กรอกเลขประจำตัวนักเรียน 5 หลัก'); form.querySelector('[name=fsid]').focus(); return false; }
        } else if (kind === 'outsider') {
          Object.assign(who, { finder_name: (v.fname || '').trim(), phone: UI.numValue('phone', v.fphone || ''), relation: (v.frel || '').trim() });
          if (who.finder_name.length < 3) { toast('กรอกชื่อ-นามสกุลผู้เก็บได้'); form.querySelector('[name=fname]').focus(); return false; }
          if (who.phone && !/^0[0-9]{9}$/.test(who.phone)) { toast('เบอร์โทร 10 หลัก ขึ้นต้นด้วย 0'); return false; }
          if (!who.relation) { toast('ระบุว่าเกี่ยวข้องกับโรงเรียนอย่างไร'); form.querySelector('[name=frel]').focus(); return false; }
        }
        const id = crypto.randomUUID(), path = `${id}/found-${Date.now().toString(36)}.jpg`;
        check(await Store.sb.storage.from('lost-photos').upload(path, await UI.shrinkImage(f, 1280, 0.85), { contentType: 'image/jpeg' }));
        await Store.sb.storage.from('lost-photos').upload(UI.thumbPath(path), await UI.shrinkImage(f, 400, 0.8), { contentType: 'image/jpeg' }); // small copy for the tiles; a failure keeps the full photo
        check(await Store.sb.rpc('lost_staff_found', { p: { ...who, id, photo: path, found_date: v.found_date, found_time: v.found_time, category: v.category, place: v.place.trim(), detail: (v.detail || '').trim() } }));
        Store.driveSync('lost-photos', path); // Drive copy, like every picture
        await load(); if (window.Bell) Bell.update(); App.render();
        toast(keep ? 'บันทึกแล้ว · ของขึ้นหน้ารวมรูป แจ้งนักเรียนแล้ว' : 'บันทึกแล้ว · นำของไปส่งที่ห้องปกครอง');
      } });
    const fl = dlg.form.querySelector('[name=photo]'), im = dlg.form.querySelector('#lf-prev');
    fl.addEventListener('change', () => { if (im.src) URL.revokeObjectURL(im.src); const f = fl.files[0]; im.hidden = !f; if (f) im.src = URL.createObjectURL(f); });
    const form = dlg.form, fbox = form.querySelector('#lf-fwho'), fsid = form.querySelector('[name=fsid]');
    form.querySelectorAll('[name=fkind]').forEach((r) => r.addEventListener('change', () => {
      const k = form.querySelector('[name=fkind]:checked').value;
      form.querySelectorAll('[data-fk]').forEach((el) => { el.hidden = el.dataset.fk !== k; });
    }));
    // ห้องปกครอง staff see the student card; other teachers get the check on save (lost_student answers null for them)
    fsid.addEventListener('input', async () => {
      const v = fsid.value.trim();
      if (!/^[0-9]{5}$/.test(v)) { fbox.textContent = 'พิมพ์เลขประจำตัว 5 หลัก · นับเข้าแท็บ "นักเรียนทำความดี"'; return; }
      if (!keep) { fbox.textContent = 'ระบบตรวจรหัสตอนบันทึก'; return; }
      const { data: s } = await Store.sb.rpc('lost_student', { p_sid: v });
      if (fsid.value.trim() !== v) return;
      fbox.innerHTML = s ? `<b>${esc(s.name)}</b> · ม.${esc(s.grade)}/${esc(s.room)} เลขที่ ${esc(s.no ?? '')}` : '<span class="badge b-danger">ไม่พบเลขประจำตัวนี้</span>';
    });
  }

  // the hand-back (8 Dec 2026: only teachers; 19 Dec 2026: student | staff | outsider + what the person said the item looks like)
  const KINDS = [['student', 'นักเรียน', 'graduation-cap'], ['staff', 'ครู / บุคลากร', 'id-card'], ['outsider', 'บุคคลภายนอก', 'user']];
  const FKINDS = [['staff', 'ครู / บุคลากร (ฉันเอง)', 'id-card'], ['student', 'นักเรียน', 'graduation-cap'], ['outsider', 'บุคคลภายนอก', 'user']];
  const RELATIONS = ['ผู้ปกครอง', 'ศิษย์เก่า', 'ร้านค้า / แม่ค้าในโรงเรียน', 'ผู้มาติดต่อ'];
  let staffNames = null; // [{id, name}] once per page load
  function handBack(x) {
    let who = null;
    const dlg = dialog({ title: 'บันทึกการรับสิ่งของคืน', submitLabel: 'ยืนยันการรับของคืน', submitClass: 'accent',
      body: `<div class="lf-mini">${UI.thumbImg('lost-photos', x.photo, 'alt=""')}<div><b>${esc(nameOf(x))}</b><div class="muted small">${fmtDate(x.found_date)} · ${esc(x.place)}</div></div></div>
        <div class="field"><label>ผู้รับคืนเป็น <span class="req">*</span></label><div class="lf-kinds" role="radiogroup">${KINDS.map(([k, t, ic], i) => `<label class="lf-kind"><input type="radio" name="kind" value="${k}"${i ? '' : ' checked'}>${icon(ic, 'i16')}<span>${t}</span></label>`).join('')}</div></div>
        <div data-k="student">
          <div class="field"><label>เลขประจำตัวนักเรียนที่รับคืน <span class="req">*</span></label><input class="input" name="sid" required ${UI.numAttrs('sid')} value="${esc(x.claim_student || '')}"></div>
          <div id="lf-who" class="lf-who muted small">พิมพ์เลขประจำตัว 5 หลัก</div>
        </div>
        <div data-k="staff" hidden>
          <div class="field"><label>ชื่อครู / บุคลากรที่รับคืน <span class="req">*</span></label><input class="input" name="staff" list="lf-staff-dl" autocomplete="off" placeholder="พิมพ์ชื่อแล้วเลือกจากรายชื่อ"><datalist id="lf-staff-dl"></datalist></div>
          <div id="lf-staff-who" class="muted small"></div>
        </div>
        <div data-k="outsider" hidden>
          <div class="form-grid">
            <div class="field"><label>ชื่อ-นามสกุลผู้รับคืน <span class="req">*</span></label><input class="input" name="oname" maxlength="120"></div>
            <div class="field"><label>เบอร์โทร <span class="req">*</span></label><input class="input" name="ophone" ${UI.numAttrs('phone')}></div>
          </div>
          <div class="field"><label>เกี่ยวข้องกับโรงเรียนเป็น <span class="req">*</span></label><input class="input" name="orel" list="lf-rel-dl" maxlength="80" placeholder="เช่น ผู้ปกครอง"><datalist id="lf-rel-dl">${RELATIONS.map((r) => `<option value="${r}">`).join('')}</datalist></div>
          <label class="check"><input type="checkbox" name="oid"> ตรวจบัตรประชาชนแล้ว (ไม่ต้องจดเลขบัตร) <span class="req">*</span></label>
        </div>
        <div class="field"><label>ผู้รับบอกลักษณะของว่า <span class="req" data-desc-req hidden>*</span></label><textarea class="input" name="desc" rows="3" maxlength="500" placeholder="เช่น เคสสีดำ มีสติกเกอร์รูปแมว · ในกระเป๋ามีบัตรนักเรียน"></textarea><div class="muted small">ให้ผู้รับบอกก่อนเห็นของ แล้วเทียบกับของจริง</div></div>
        <div class="field"><label>ถ่ายรูปตอนส่งของคืน <span class="req">*</span></label><input class="input lf-file" type="file" name="photo" accept="image/*" required><div class="muted small">ถ่ายรูปใหม่ หรือเลือกจากคลังรูปภาพก็ได้</div></div>
        <img id="lf-prev" alt="รูปตอนส่งของคืน" hidden class="lf-big">
        <div class="field"><label>หมายเหตุ</label><input class="input" name="note" maxlength="300" placeholder="ไม่บังคับ"></div>
        <div class="notice">${icon('info', 'i16')}<span>ตรวจตัวตนผู้รับให้ตรง แล้วกด <b>ยืนยันการรับของคืน</b> = เสร็จสิ้น</span></div>`,
      onSubmit: async (v, form) => {
        const f = form.querySelector('[name=photo]').files[0], kind = v.kind || 'student', desc = (v.desc || '').trim();
        const p = { kind, desc, note: (v.note || '').trim() };
        if (kind === 'student') {
          if (!who) { toast('ไม่พบเลขประจำตัวนักเรียนนี้'); return false; }
          p.student_id = who.id;
        } else if (kind === 'staff') {
          const s = (staffNames || []).find((y) => y.name === (v.staff || '').trim());
          if (!s) { toast('เลือกชื่อครู / บุคลากรจากรายชื่อ'); form.querySelector('[name=staff]').focus(); return false; }
          p.staff_id = s.id;
        } else {
          Object.assign(p, { name: (v.oname || '').trim(), phone: UI.numValue('phone', v.ophone || ''), relation: (v.orel || '').trim(), idcheck: !!v.oid });
          if (p.name.length < 3) { toast('กรอกชื่อ-นามสกุลผู้รับคืน'); return false; }
          if (!/^0[0-9]{9}$/.test(p.phone)) { toast('กรอกเบอร์โทร 10 หลัก'); return false; }
          if (!p.relation) { toast('ระบุว่าเกี่ยวข้องกับโรงเรียนอย่างไร'); return false; }
          if (!p.idcheck) { toast('ตรวจบัตรประชาชนแล้วติ๊กก่อน'); return false; }
          if (desc.length < 3) { toast('จดลักษณะของที่ผู้รับบอกก่อน'); form.querySelector('[name=desc]').focus(); return false; }
        }
        if (!f) { toast('ถ่ายรูปตอนส่งของคืนก่อน'); return false; }
        p.photo = x.id + `/return-${Date.now().toString(36)}.jpg`;
        check(await Store.sb.storage.from('lost-photos').upload(p.photo, await UI.shrinkImage(f, 1280, 0.85), { contentType: 'image/jpeg' }));
        await act(x.id, 'hand', p);
        Store.driveSync('lost-photos', p.photo); // Drive copy, like every picture
        toast('คืนของเรียบร้อย · เสร็จสิ้น');
      } });
    const form = dlg.form, box = form.querySelector('#lf-who'), sid = form.querySelector('[name=sid]');
    UI.hydratePhotos(form);
    const setKind = () => {
      const k = form.querySelector('[name=kind]:checked').value;
      form.querySelectorAll('[data-k]').forEach((el) => { el.hidden = el.dataset.k !== k; });
      sid.required = k === 'student';
      form.querySelector('[data-desc-req]').hidden = k !== 'outsider';
      if (k === 'staff' && !staffNames) {
        const dl = form.querySelector('#lf-staff-dl'), note = form.querySelector('#lf-staff-who');
        note.textContent = 'กำลังโหลดรายชื่อ…';
        Store.sb.rpc('lost_staff_names').then(({ data, error }) => {
          if (error) { note.textContent = error.message; return; }
          staffNames = data || []; fillStaff(dl); note.textContent = '';
        });
      } else if (k === 'staff') fillStaff(form.querySelector('#lf-staff-dl'));
    };
    const fillStaff = (dl) => { dl.innerHTML = (staffNames || []).map((y) => `<option value="${esc(y.name)}">`).join(''); };
    form.querySelectorAll('[name=kind]').forEach((r) => r.addEventListener('change', setKind));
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
  }

  const app = {
    id: 'lost', name: 'ของหายได้คืน', short: 'ของหาย', icon: 'package-search', rule: '', staffOnly: true,
    show: () => true, // every staff member: ห้องปกครอง works the app, other teachers file what they found + see their own filings
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report(kind, id) {
      const x = list.find((y) => y.id === id);
      if (!x) return null;
      return { title: `ของหายได้คืน · ${nameOf(x)}`, studentId: x.claim_student || x.finder_id, by: x.return_name || x.received_name,
        rows: [['หมวด', esc(nameOf(x))], ['รายละเอียด', esc(x.detail)], ['วันที่ / เวลาที่พบ', `${fmtDate(x.found_date)} ${esc(hm(x.found_time))}`], ['สถานที่ที่พบ', esc(x.place)],
          ['ผู้เก็บได้', `${esc(x.finder_name)} ${esc(x.finder_class)}`], ['ครูผู้รับของ', esc(x.received_name)], ['ผู้รับคืน', `${esc(x.claim_name || '')} ${esc(x.claim_class || '')}`], ['เบอร์ผู้รับคืน', esc(x.claim_phone || '')], ['ผู้รับบอกลักษณะของว่า', esc(x.claim_desc || '')],
          ['ครูผู้คืนของ', esc(x.return_name)], ['สถานะ', esc((STATUS[x.status] || STATUS.submitted)[0])]],
        extra: `${UI.picImg('lost-photos', x.photo, 'style="max-width:48%;max-height:300px" alt="รูปสิ่งของ"')} ${UI.picImg('lost-photos', x.return_photo, 'style="max-width:48%;max-height:300px" alt="รูปตอนคืน"')}`,
        signs: [[x.claim_name || '', 'ผู้รับของคืน'], [x.return_name || '', 'ครูผู้คืนของ'], ['', 'ผู้รับรอง']] };
    },
    page(q) {
      const actions = Store.readOnly() ? '' : `<button class="btn accent" type="button" id="lf-new">${icon('package-plus')}เก็บของได้</button>`;
      const bindNew = () => { const b = document.getElementById('lf-new'); if (b) b.addEventListener('click', openFound); };
      if (!loaded) {
        return { title: this.name, html: `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`,
          after: () => load().then(() => App.render()).catch((e) => { document.getElementById('content').innerHTML = `<div class="card card-body">${esc(e.message)}</div>`; }) };
      }
      if (!staff()) {
        const mine = list; // RLS: only rows this teacher filed
        return { title: this.name, actions,
          html: `<div class="notice">${icon('info', 'i16')}<span>ครูเก็บของได้ กด <b>เก็บของได้</b> ถ่ายรูป แล้วนำของไปส่ง<b>ห้องปกครอง</b> · เมื่อห้องปกครองรับของ ของจะขึ้นหน้ารวมรูปให้นักเรียนเห็น และแจ้งคุณกลับ</span></div>
            <h2 class="h3" style="margin:16px 0 8px">ของที่มีคนเก็บได้ รอเจ้าของมารับ (${gallery.length})</h2><div id="lf-gallery">${gGrid(gallery)}</div>
            <h2 class="h3" style="margin:16px 0 8px">ของที่ฉันแจ้งเก็บได้</h2><div id="lf-list">${grid(mine, 'ยังไม่มีรายการ')}</div>`,
          after: () => { const root = document.getElementById('content'); UI.hydratePhotos(root); bindTiles(root); bindGallery(root); bindNew(); } };
      }
      const base = '#/apps/lost';
      const sub = by('submitted'), gal = list.filter((x) => x.status === 'stored' || x.status === 'claimed');
      const tab = q.tab || (sub.length ? 'receive' : 'gallery');
      const cards = `<div class="grid g3">
        ${Apps.stat('inbox', 'รอครูรับของ', sub.length, 'ชิ้น', 'amber', 'นักเรียนแจ้งแล้ว', `${base}?tab=receive`)}
        ${Apps.stat('package', 'อยู่ที่ห้องปกครอง', by('stored').length, 'ชิ้น', '', 'รอเจ้าของ', `${base}?tab=gallery&st=stored`)}
        ${Apps.stat('package-check', 'คืนเจ้าของแล้ว', by('returned').length, 'ชิ้น', 'green', '', `${base}?tab=history&st=returned`)}</div>`;
      const tabs = Apps.tabsBar([['gallery', 'หน้ารวมสิ่งของ'], ['receive', `รอรับของ (${sub.length})`], ['history', 'ประวัติ'], ['honor', 'นักเรียนทำความดี']], tab, base);
      let html, src = [], msg = '';
      if (tab === 'trash') html = Apps.trashView('lost', 'ของหายได้คืน');
      else if (tab === 'honor') {
        html = `<div class="notice">${icon('award', 'i16')}<span>นักเรียนที่นำของที่เก็บได้มาส่ง (นับเฉพาะของที่ห้องปกครองรับแล้ว) เรียงตามจำนวนชิ้นหรือจำนวนเงิน · ใช้ทำเกียรติบัตร · จำนวนเงินมาจากที่ครูบันทึกในรายการเงินสด (กดที่รูป → ใส่จำนวนเงิน)</span></div>`
          + goodBar(q) + `<div id="lg-list">${goodTable(goodRows(list, { from: q.from, to: q.to, grade: q.grade, sort: q.sort }))}</div>`;
      }
      else if (tab === 'receive') {
        html = `<div class="notice">${icon('info', 'i16')}<span>นักเรียนแจ้งเก็บของได้จากเครื่องตัวเองแล้ว เมื่อนักเรียนยื่นของให้ กดที่รูป → <b>รับของแล้ว</b></span></div><div id="lf-list">${grid(sub, 'ไม่มีของรอรับ')}</div>`;
      } else if (tab === 'history') {
        src = list.filter((x) => (q.st ? x.status === q.st : ['handed', 'returned', 'cancelled'].includes(x.status))); msg = 'ยังไม่มีประวัติ';
        html = filterBar(q) + `<div id="lf-list">${grid(src.filter((x) => match(x, q)), msg)}</div>`;
      } else {
        src = q.st ? gal.filter((x) => x.status === q.st) : gal; msg = 'ไม่มีสิ่งของที่รอเจ้าของ';
        html = `<p class="muted">สิ่งของที่อยู่ที่ห้องปกครอง (นักเรียนเห็นหน้ารวมนี้ที่หน้านักเรียน โดยไม่เห็นชื่อคนเก็บได้) · เจ้าของมารับ: กดที่รูป → บันทึกการรับคืน → ใส่เลขประจำตัว ถ่ายรูป → ยืนยันการรับของคืน</p>`
          + filterBar(q) + `<div id="lf-list">${grid(src.filter((x) => match(x, q)), msg)}</div>`;
      }
      return { title: this.name, actions, html: cards + tabs + html,
        after: () => {
          bindNew();
          const root = document.getElementById('content');
          UI.hydratePhotos(root); bindTiles(root);
          if (src.length || msg) bindFilter(root, src, msg);
          if (tab === 'honor') bindGood(root);
        } };
    },
  };
  window.LostApp = { CATS, STATUS, load, loadWaiting, forMe, staff, loaded: () => loaded, _test: { tile, details, match, goodRows, set: (l, g) => { list = l; gallery = g || []; loaded = true; waiting = null; }, setWaiting: (w) => { waiting = w; } } };
  Apps.all.push(app);
})();
