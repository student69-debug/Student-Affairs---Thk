/* กิจการพิเศษและกิจกรรมนักเรียน (owner, 18 Dec 2026). Sub-menu นำส่งของขวัญปีใหม่/วันเด็ก:
   every staff member files the gifts they bring (items + quantity, 1–2 photos); receivers (app_access.gift_staff, set by the admin
   in the สิทธิ์การเข้าถึง tab) press รับของ; receivers / admins / executives see the picture gallery, the summary per กลุ่มสาระ and an Excel file.
   Rights are in the database (gift_sends RLS, gift_save / gift_action, bucket gift-photos); กลุ่มสาระ is stamped by the database. */
(function () {
  const { esc, fmtDate, icon, empty, dialog, toast } = UI;
  const D = () => Store.data;
  const BUCKET = 'gift-photos', BASE = '#/apps/gift', MIN_ROWS = 5;
  const STATUS = { submitted: ['รอรับของ', 'b-warning'], received: ['รับของแล้ว', 'b-success'], cancelled: ['ลบแล้ว', 'b-neutral'] };
  let list = [], me = null, cats = [], loaded = false, loading = null;
  // categories (18 Dec 2026): gift_cats, every row must have one; an item saved before categories existed = 'ไม่ระบุหมวด'
  const catName = (id) => { const c = cats.find((x) => x.id === id); return c ? c.name : 'ไม่ระบุหมวด'; };
  const catOpts = (cur) => `<option value="">— เลือกหมวด —</option>${cats.filter((c) => c.active || c.id === cur).map((c) => `<option value="${esc(c.id)}" ${c.id === cur ? 'selected' : ''}>${esc(c.name)}${c.active ? '' : ' (ซ่อนแล้ว)'}</option>`).join('')}`;
  const check = (r) => { if (r.error) throw r.error; return r.data; };
  const uid = () => (Store.profile || {}).id;
  const staff = () => !!(me && me.staff);
  const seesAll = () => staff() || Store.profile.role === 'executive';
  const pieces = (x) => (x.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0);
  const badge = (st) => `<span class="badge ${(STATUS[st] || STATUS.submitted)[1]}">${esc((STATUS[st] || STATUS.submitted)[0])}</span>`;

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try {
        const [l, m, c] = await Promise.all([Store.sb.from('gift_sends').select('*').order('created_at', { ascending: false }).limit(3000), Store.sb.rpc('gift_me'),
          Store.sb.from('gift_cats').select('id,name,sort,active').order('sort').order('name')]);
        list = check(l) || []; me = check(m) || {}; cats = check(c) || []; loaded = true;
      } finally { loading = null; }
    })();
    return loading;
  }
  let editBack = ''; // where แก้ไข was pressed (e.g. the summary tab), to go back after saving
  const mine = () => list.filter((x) => x.by_user === uid());
  const live = () => list.filter((x) => x.status !== 'cancelled');

  const tile = (x) => `<button type="button" class="lf-tile" data-gf="${esc(x.id)}">
      ${UI.picImg(BUCKET, (x.photos || [])[0], `alt="ของขวัญจาก ${esc(x.by_name)}" loading="lazy"`)}
      <span class="lf-cap"><b>${esc(x.by_name)}</b><span>${esc(x.dept)}</span><span>${fmtDate(x.day)} · ${(x.items || []).length} รายการ · ${pieces(x)} ชิ้น</span>${badge(x.status)}</span></button>`;
  const grid = (l, msg) => (l.length ? `<div class="lf-grid">${l.map(tile).join('')}</div>` : empty(msg, 'gift'));

  const giftRow = (k, cat, name, qty) => `<div class="gf-row"><span class="muted gf-n">${k + 1}</span><select class="select" name="c${k}" aria-label="หมวดรายการที่ ${k + 1}">${catOpts(cat)}</select><input class="input" name="n${k}" maxlength="120" value="${esc(name)}" placeholder="เช่น ขนม ตุ๊กตา ของใช้" aria-label="รายการที่ ${k + 1}">
    <input class="input" name="q${k}" inputmode="numeric" maxlength="4" value="${esc(qty)}" placeholder="จำนวน" aria-label="จำนวนรายการที่ ${k + 1}"></div>`;
  /* ---- send form (own filing; ?edit=<id> loads one that is still waiting) ---- */
  function formHtml(x) {
    const rows = (x ? x.items : []).concat(Array.from({ length: Math.max(0, MIN_ROWS - (x ? x.items.length : 0)) }, () => ({ name: '', qty: '' })));
    const row = (i, k) => giftRow(k, i.cat || '', i.name, i.qty);
    return `<div class="card"><div class="card-head"><h3>${x ? 'แก้ไขรายการนำส่ง' : 'นำส่งของขวัญปีใหม่ / วันเด็ก'}</h3>${x ? badge(x.status) : ''}</div><div class="card-body">
      <div class="grid g3" style="margin-bottom:12px">
        <div><div class="muted small">ครูผู้นำส่ง</div><b>${esc(x ? x.by_name : (Store.profile || {}).name || '')}</b></div>
        <div><div class="muted small">กลุ่มสาระ</div><b>${esc(x ? x.dept : (me && me.dept) || '')}</b></div>
        <div><div class="muted small">วันที่นำส่ง</div><b>${fmtDate(x ? x.day : (me && me.day) || new Date().toISOString().slice(0, 10))}</b></div></div>
      <form id="gf-form" data-id="${x ? esc(x.id) : ''}">
        <div class="gf-row gf-head muted small"><span>#</span><span>หมวด <span class="req">*</span></span><span>รายการของขวัญ</span><span>จำนวน</span></div><div id="gf-rows">${rows.map(row).join('')}</div>
        <button type="button" class="btn ghost sm" id="gf-more" style="margin-top:8px">${icon('plus')}เพิ่มรายการ</button>
        <div class="field" style="margin-top:14px"><label>รูปของขวัญที่นำมาส่ง (ถ่ายรวม 1–2 รูป) ${x ? '' : '<span class="req">*</span>'}</label>
          <input class="input lf-file" type="file" id="gf-photos" accept="image/*" multiple>
          <div class="muted small">${x ? 'ไม่เลือกรูปใหม่ = ใช้รูปเดิม' : 'เลือกได้ไม่เกิน 2 รูป'}</div><div id="gf-prev" class="chips" style="margin-top:8px"></div></div>
        <div class="actions" style="margin-top:14px"><button class="btn primary" type="submit">${icon('send')}${x ? 'บันทึกการแก้ไข' : 'บันทึกส่งของ'}</button>
          ${x ? `<button type="button" class="btn ghost" data-action="go" data-href="${esc(editBack || BASE)}">ยกเลิกการแก้ไข</button>` : ''}</div>
      </form></div></div>`;
  }
  function bindForm() {
    const f = document.getElementById('gf-form'); if (!f) return;
    const body = f.querySelector('#gf-rows');
    f.querySelector('#gf-more').addEventListener('click', () => {
      const k = body.children.length; if (k >= 50) return toast('ได้ไม่เกิน 50 รายการ');
      body.insertAdjacentHTML('beforeend', giftRow(k, '', '', ''));
    });
    body.addEventListener('input', (e) => { if (/^q\d+$/.test(e.target.name)) e.target.value = e.target.value.replace(/\D/g, ''); });
    const pick = f.querySelector('#gf-photos'), prev = f.querySelector('#gf-prev');
    pick.addEventListener('change', () => {
      if (pick.files.length > 2) { toast('เลือกรูปได้ไม่เกิน 2 รูป'); pick.value = ''; }
      prev.innerHTML = [...pick.files].map((x) => `<span class="chip">${icon('image', 'i14')}${esc(x.name)}</span>`).join(''); UI.refreshIcons();
    });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = f.querySelector('[type=submit]'); if (btn.disabled) return;
      const items = [...body.querySelectorAll('.gf-row')].map((tr, k) => ({ cat: f.elements['c' + k].value, name: (f.elements['n' + k].value || '').trim(), qty: (f.elements['q' + k].value || '').trim(), k }))
        .filter((i) => i.name || i.qty);
      const bad = items.find((i) => !i.name || !(Number(i.qty) >= 1)), noCat = items.find((i) => !i.cat);
      if (!items.length) return toast('ใส่รายการของขวัญอย่างน้อย 1 รายการ', 'error');
      if (bad) return toast(`ใส่ทั้งชื่อและจำนวน (1 ขึ้นไป) ให้ครบ: ${bad.name || 'แถวที่ไม่มีชื่อ'}`, 'error');
      if (noCat) { f.elements['c' + noCat.k].focus(); return toast(`เลือกหมวดของ "${noCat.name}"`, 'error'); }
      const old = f.dataset.id ? list.find((x) => x.id === f.dataset.id) : null;
      const files = [...pick.files].slice(0, 2);
      if (!old && !files.length) return toast('แนบรูปของขวัญ 1–2 รูป', 'error');
      btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
      try {
        const id = old ? old.id : crypto.randomUUID(), up = [];
        for (const [i, fl] of files.entries()) {
          const path = `${id}/gift-${Date.now()}-${i}.jpg`;
          check(await Store.sb.storage.from(BUCKET).upload(path, await UI.shrinkImage(fl, 1600, 0.85), { contentType: 'image/jpeg' }));
          up.push(path);
        }
        check(await Store.sb.rpc('gift_save', { p: { id, items: items.map((i) => ({ cat: i.cat, name: i.name, qty: Number(i.qty) })), photos: up.length ? up : old.photos } }));
        up.forEach((p) => Store.driveSync(BUCKET, p)); // Drive copy, like every picture
        await load(); toast(old ? 'บันทึกการแก้ไขแล้ว' : 'บันทึกส่งของแล้ว · รอกิจการพิเศษกดรับของ');
        App.setRoute(old ? editBack || BASE : BASE); editBack = ''; App.render();
      } catch (err) { toast(err.message || 'บันทึกไม่สำเร็จ', 'error'); btn.disabled = false; btn.textContent = old ? 'บันทึกการแก้ไข' : 'บันทึกส่งของ'; }
    });
  }

  /* ---- one filing: photos, items, who / when, the next step ---- */
  function view(id) {
    const x = list.find((y) => y.id === id); if (!x) return;
    // edit / delete: the sender while waiting; receivers (gift_staff) and admins any filing not deleted (owner, 18 Dec 2026). The database checks the same.
    const own = !Store.readOnly() && x.status !== 'cancelled' && (staff() || (x.by_user === uid() && x.status === 'submitted')), canBack = staff() && !Store.readOnly() && x.status === 'cancelled', canRecv = staff() && x.status === 'submitted' && !Store.readOnly();
    const d = dialog({ title: 'ของขวัญจาก ' + x.by_name, size: 'lg', cancelLabel: 'ปิด',
      body: `<div class="chips" style="margin-bottom:10px">${badge(x.status)}<span class="badge b-info">${esc(x.dept)}</span><span class="badge b-neutral">${fmtDate(x.day)}</span></div>
        <div class="grid g2">${(x.photos || []).map((p) => `<div>${UI.picImg(BUCKET, p, 'style="width:100%;max-height:360px;object-fit:contain;background:#f1f3f7;border-radius:10px" alt="รูปของขวัญ"')}</div>`).join('')}</div>
        <div class="tbl-wrap" style="margin-top:12px"><table class="tbl" data-no-page><thead><tr><th>#</th><th>หมวด</th><th>รายการ</th><th>จำนวน</th></tr></thead>
          <tbody>${(x.items || []).map((i, k) => `<tr><td>${k + 1}</td><td>${esc(catName(i.cat))}</td><td>${esc(i.name)}</td><td>${Number(i.qty) || 0}</td></tr>`).join('')}
          <tr><td></td><td></td><td><b>รวม</b></td><td><b>${pieces(x)}</b></td></tr></tbody></table></div>
        ${x.received_name ? `<p class="small" style="margin-top:10px">${icon('check', 'i14')} รับของโดย ${esc(x.received_name)} · ${fmtDate(x.received_at, true)}</p>` : ''}
        ${x.status === 'received' && x.by_user === uid() ? `<div class="gf-thanks" style="margin-top:10px">${icon('heart-handshake')}<b>${THANKS_HTML}</b></div>` : ''}
        <div class="actions" style="margin-top:12px">
          ${canBack ? `<button type="button" class="btn green" data-gv="restore">${icon('rotate-ccw')}กู้คืน</button>` : ''}
          ${canRecv ? `<button type="button" class="btn green" data-gv="receive">${icon('package-check')}รับของ</button>` : ''}
          ${own ? `<button type="button" class="btn blue" data-gv="edit">${icon('pencil')}แก้ไข</button><button type="button" class="btn accent" data-gv="delete">${icon('trash-2')}ลบรายการ</button>` : ''}</div>` });
    UI.hydratePhotos(d.form || document.body); UI.refreshIcons();
    (d.form || document).querySelectorAll('[data-gv]').forEach((b) => b.addEventListener('click', async () => {
      const a = b.dataset.gv;
      if (a === 'edit') { editBack = App.hash(); d.close(); App.setRoute(BASE + '?edit=' + x.id); App.render(); window.scrollTo(0, 0); return; }
      const other = x.by_user !== uid();
      const T = { receive: ['รับของ', 'info'], restore: ['กู้คืน', 'info'], delete: ['ลบรายการ', 'danger'] }[a];
      const msg = a === 'receive' ? `รับของขวัญจาก ${x.by_name} (${pieces(x)} ชิ้น)?` : a === 'restore' ? `กู้คืนรายการของขวัญจาก ${x.by_name} (${pieces(x)} ชิ้น)?${other ? ' ระบบจะแจ้งครูผู้นำส่ง' : ''}` : `ลบรายการของขวัญจาก ${x.by_name} (${pieces(x)} ชิ้น)?${other ? ' ระบบจะแจ้งครูผู้นำส่ง' : ''}`;
      if (!(await UI.confirm(msg, { title: T[0], ok: T[0], tone: T[1] }))) return;
      try { check(await Store.sb.rpc('gift_action', { p_id: x.id, p_action: a })); await load(); d.close(); toast({ receive: 'รับของแล้ว · แจ้งครูผู้ส่งแล้ว', restore: 'กู้คืนรายการแล้ว', delete: 'ลบรายการแล้ว · ดูได้ที่ "รายการที่ลบแล้ว"' }[a]); App.render(); }
      catch (err) { toast(err.message || 'ไม่สำเร็จ', 'error'); }
    }));
  }

  /* ---- summary: whole school or one กลุ่มสาระ; Excel ---- */
  function depts() { return [...new Set(live().map((x) => x.dept))].sort((a, b) => a.localeCompare(b, 'th')); }
  function summaryHtml(q) {
    const dp = q.dept || '', l = live().filter((x) => !dp || x.dept === dp);
    const per = depts().map((d) => { const r = live().filter((x) => x.dept === d); return { d, n: new Set(r.map((x) => x.by_user)).size, items: r.reduce((s, x) => s + (x.items || []).length, 0), pcs: r.reduce((s, x) => s + pieces(x), 0), recv: r.filter((x) => x.status === 'received').length, all: r.length }; });
    return `<div class="toolbar" style="flex-wrap:wrap;gap:8px"><select class="select" id="gf-dept" style="width:auto"><option value="">ทั้งโรงเรียน</option>${depts().map((d) => `<option value="${esc(d)}" ${d === dp ? 'selected' : ''}>${esc(d)}</option>`).join('')}</select>
        <button class="btn green" id="gf-xlsx">${icon('file-spreadsheet')}ส่งออก Excel</button></div>
      <div class="grid g4" style="margin:12px 0">${Apps.stat('users', 'ครูที่นำส่ง', new Set(l.map((x) => x.by_user)).size, 'คน', 'blue')}${Apps.stat('list', 'รายการ', l.reduce((s, x) => s + (x.items || []).length, 0), 'รายการ', '')}
        ${Apps.stat('gift', 'จำนวนของขวัญ', l.reduce((s, x) => s + pieces(x), 0), 'ชิ้น', 'green')}${Apps.stat('package-check', 'รับของแล้ว', l.filter((x) => x.status === 'received').length, 'ครั้ง', 'amber', 'จาก ' + l.length + ' ครั้งที่นำส่ง')}</div>
      ${dp ? '' : `<div class="card"><div class="card-head"><h3>สรุปรายกลุ่มสาระ</h3></div><div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>กลุ่มสาระ</th><th>ครูที่นำส่ง</th><th>รายการ</th><th>ชิ้น</th><th>รับแล้ว / นำส่ง</th></tr></thead>
        <tbody>${per.map((r) => `<tr><td><a href="${BASE}?tab=summary&dept=${encodeURIComponent(r.d)}">${esc(r.d)}</a></td><td>${r.n}</td><td>${r.items}</td><td>${r.pcs}</td><td>${r.recv} / ${r.all}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">ยังไม่มีการนำส่ง</td></tr>'}</tbody></table></div></div>`}
      ${catTable(l)}
      <h3 style="margin:16px 0 8px">ภาพของขวัญ${dp ? ' · ' + esc(dp) : ' · ทั้งโรงเรียน'} (${l.length})</h3>${grid(l, 'ยังไม่มีการนำส่ง')}${staff() ? deletedHtml(dp) : ''}`;
  }
  // thank-you on the sender's own page once a receiver pressed รับของ (owner, 18 Dec 2026; same words as the notice)
  const THANKS = 'ขอบคุณที่ร่วมเป็นส่วนหนึ่งในการส่งมอบรอยยิ้มให้นักเรียน';
  // two lines as the owner wants them (18 Dec 2026); each line wraps on its own on a very narrow screen
  const THANKS_HTML = '<span style="display:inline-block">ขอบคุณที่ร่วมเป็นส่วนหนึ่ง</span><br><span style="display:inline-block">ในการส่งมอบรอยยิ้มให้นักเรียน</span>';
  function thanksHtml() {
    const got = mine().filter((x) => x.status === 'received').sort((a, b) => String(b.received_at).localeCompare(String(a.received_at)));
    if (!got.length) return '';
    const last = got[0];
    return `<div class="gf-thanks" role="status">${icon('heart-handshake')}<div><b>${THANKS_HTML}</b>
      <div class="small">กิจการพิเศษรับของขวัญของคุณแล้ว ${got.length} ครั้ง · ${got.reduce((s, x) => s + pieces(x), 0)} ชิ้น · ล่าสุด ${fmtDate(last.received_at, true)}${last.received_name ? ' โดย ' + esc(last.received_name) : ''}</div></div></div>`;
  }
  // pop-up in the middle of the screen the first time the sender opens the app after a รับของ (owner, 18 Dec 2026);
  // shown once per received filing on every device: gift_sends.thanked_at set by gift_thanks_seen when closed (localStorage gift-thanks:<user> = fallback when that call fails)
  let popping = false;
  function thanksPopup() {
    if (popping || document.querySelector('.cf-scrim') || document.body.classList.contains('modal-open')) return;
    const key = 'gift-thanks:' + uid(); let seen = [];
    try { seen = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { seen = []; }
    const fresh = mine().filter((x) => x.status === 'received' && !x.thanked_at && !seen.includes(x.id));
    if (!fresh.length) return;
    popping = true;
    const box = document.createElement('div'); box.className = 'cf-scrim';
    box.innerHTML = `<div class="cf info gf-pop" role="alertdialog" aria-modal="true" aria-labelledby="gf-pop-t">
      <div class="cf-ic">${icon('heart-handshake')}</div><h3 id="gf-pop-t">${THANKS_HTML}</h3>
      <div class="cf-msg">กิจการพิเศษรับของขวัญของคุณแล้ว ${fresh.length > 1 ? fresh.length + ' รายการ · ' : ''}${fresh.reduce((n, x) => n + pieces(x), 0)} ชิ้น</div>
      <div class="cf-foot"><button type="button" class="btn primary" data-yes>ปิด</button></div></div>`;
    document.body.appendChild(box); document.body.classList.add('modal-open');
    const done = () => {
      document.removeEventListener('keydown', onKey, true); box.remove(); popping = false;
      if (!document.querySelector('#dialog-root .scrim')) document.body.classList.remove('modal-open');
      try { localStorage.setItem(key, JSON.stringify([...seen, ...fresh.map((x) => x.id)].slice(-200))); } catch (e) { /* private mode */ }
      const at = new Date().toISOString(); fresh.forEach((x) => { x.thanked_at = at; });
      Store.sb.rpc('gift_thanks_seen', { p_ids: fresh.map((x) => x.id) }).then((r) => { if (r.error) console.warn('gift_thanks_seen', r.error.message); });
    };
    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(); } else if (e.key === 'Tab') e.preventDefault(); };
    document.addEventListener('keydown', onKey, true);
    box.querySelector('[data-yes]').addEventListener('click', done);
    UI.refreshIcons(); setTimeout(() => box.querySelector('[data-yes]').focus(), 30);
  }
  // items / pieces per category of the filings shown (whole school or one กลุ่มสาระ)
  function perCat(l) {
    const m = new Map();
    l.forEach((x) => (x.items || []).forEach((i) => { const k = catName(i.cat), r = m.get(k) || { k, n: 0, pcs: 0, by: new Set() }; r.n++; r.pcs += Number(i.qty) || 0; r.by.add(x.by_user); m.set(k, r); }));
    const order = (k) => { const i = cats.findIndex((c) => c.name === k); return i < 0 ? 1e9 : i; };
    return [...m.values()].sort((a, b) => order(a.k) - order(b.k));
  }
  function catTable(l) {
    const r = perCat(l), tot = r.reduce((s, x) => s + x.pcs, 0);
    return `<div class="card" style="margin-top:16px" id="gf-cat"><div class="card-head"><h3>สรุปตามหมวดหมู่</h3></div><div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>หมวด</th><th>รายการ</th><th>ชิ้น</th><th>ครูที่นำส่ง</th></tr></thead>
      <tbody>${r.map((x) => `<tr><td>${esc(x.k)}</td><td>${x.n}</td><td>${x.pcs}${tot ? ` <span class="muted small">(${Math.round((x.pcs * 100) / tot)}%)</span>` : ''}</td><td>${x.by.size}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">ยังไม่มีการนำส่ง</td></tr>'}</tbody></table></div></div>`;
  }
  // deleted filings (status cancelled) for receivers / admins, to restore one (18 Dec 2026)
  function deletedHtml(dp) {
    const del = list.filter((x) => x.status === 'cancelled' && (!dp || x.dept === dp));
    return `<details class="card" id="gf-del" style="margin-top:16px"><summary class="card-head" style="cursor:pointer"><h3>${icon('trash-2', 'i16')} รายการที่ลบแล้ว (${del.length})</h3></summary>
      <div class="card-body"><p class="muted small" style="margin-top:0">แตะรูปแล้วกด "กู้คืน" รายการจะกลับไปเป็นสถานะเดิม (รับของแล้ว หรือ รอรับของ)</p>${grid(del, 'ไม่มีรายการที่ลบ')}</div></details>`;
  }
  async function exportXlsx(dp) {
    const X = await UI.loadXlsx(), wb = X.utils.book_new(), l = live().filter((x) => !dp || x.dept === dp);
    const rows = [['วันที่นำส่ง', 'ครูผู้นำส่ง', 'กลุ่มสาระ', 'หมวด', 'รายการของขวัญ', 'จำนวน', 'สถานะ', 'ผู้รับของ', 'เวลารับ']];
    l.forEach((x) => (x.items || []).forEach((i) => rows.push([x.day, x.by_name, x.dept, catName(i.cat), i.name, Number(i.qty) || 0, STATUS[x.status][0], x.received_name || '', x.received_at ? fmtDate(x.received_at, true) : ''])));
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), 'รายการ');
    const sum = [['กลุ่มสาระ', 'ครูที่นำส่ง', 'รายการ', 'ชิ้น', 'รับแล้ว', 'นำส่ง']];
    [...new Set(l.map((x) => x.dept))].sort((a, b) => a.localeCompare(b, 'th')).forEach((d) => { const r = l.filter((x) => x.dept === d);
      sum.push([d, new Set(r.map((x) => x.by_user)).size, r.reduce((s, x) => s + (x.items || []).length, 0), r.reduce((s, x) => s + pieces(x), 0), r.filter((x) => x.status === 'received').length, r.length]); });
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(sum), 'สรุปกลุ่มสาระ');
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['หมวด', 'รายการ', 'ชิ้น', 'ครูที่นำส่ง'], ...perCat(l).map((x) => [x.k, x.n, x.pcs, x.by.size])]), 'สรุปหมวดหมู่');
    X.writeFile(wb, `ของขวัญปีใหม่-วันเด็ก${dp ? '-' + dp : ''}.xlsx`);
  }

  /* ---- หมวดหมู่ (receivers / admin): add, rename, reorder, hide — never delete (old rows keep their category) ---- */
  function catsHtml() {
    const used = (id) => list.reduce((s, x) => s + (x.items || []).filter((i) => i.cat === id).length, 0);
    return `<div class="card"><div class="card-head"><h3>หมวดหมู่ของขวัญ (${cats.length})</h3><button class="btn blue sm" data-gc-add>${icon('plus')}เพิ่มหมวด</button></div>
      <div class="card-body"><div class="notice">${icon('info', 'i16')}<span>ครูผู้นำส่งต้องเลือกหมวดทุกรายการ · เปลี่ยนชื่อแล้วรายการเก่าเปลี่ยนตาม · ซ่อนแล้วไม่ขึ้นให้เลือก แต่รายการเก่ายังเห็นชื่อหมวด · ลำดับเลขน้อยขึ้นก่อน</span></div></div>
      <div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>ลำดับ</th><th>ชื่อหมวด</th><th>ใช้แล้ว</th><th>แสดงให้เลือก</th><th></th></tr></thead>
      <tbody>${cats.map((c) => `<tr><td>${Number(c.sort) || 0}</td><td>${esc(c.name)}</td><td>${used(c.id)} รายการ</td>
        <td><label class="switch" style="display:inline-block"><input type="checkbox" data-gc-on="${esc(c.id)}" ${c.active ? 'checked' : ''} aria-label="แสดงหมวด ${esc(c.name)}"><span></span></label></td>
        <td><button class="btn ghost sm" data-gc-edit="${esc(c.id)}" aria-label="แก้หมวด ${esc(c.name)}">${icon('pencil')}แก้</button></td></tr>`).join('')}</tbody></table></div></div>`;
  }
  function bindCats() {
    const root = document.getElementById('content'); if (!root) return;
    const save = async (p, msg) => { check(await Store.sb.rpc('gift_cat_save', { p })); await reloadCats(); toast(msg); App.render(); };
    const edit = (c) => dialog({ title: c ? 'แก้หมวด' : 'เพิ่มหมวด', size: 'sm', submitLabel: 'บันทึก',
      body: `<div class="field"><label>ชื่อหมวด <span class="req">*</span></label><input class="input" name="name" maxlength="60" required value="${esc(c ? c.name : '')}"></div>
        <div class="field"><label>ลำดับ (เลขน้อยขึ้นก่อน)</label><input class="input" name="sort" inputmode="numeric" maxlength="4" value="${c ? Number(c.sort) || 0 : Math.max(0, ...cats.filter((x) => x.sort < 999).map((x) => x.sort)) + 10}"></div>`,
      onSubmit: async (v) => save({ id: c ? c.id : null, name: v.name, sort: Number(String(v.sort).replace(/\D/g, '')) || 0 }, c ? 'แก้หมวดแล้ว' : 'เพิ่มหมวดแล้ว') });
    const add = root.querySelector('[data-gc-add]'); if (add) add.addEventListener('click', () => edit(null));
    root.querySelectorAll('[data-gc-edit]').forEach((b) => b.addEventListener('click', () => edit(cats.find((c) => c.id === b.dataset.gcEdit))));
    root.querySelectorAll('[data-gc-on]').forEach((b) => b.addEventListener('change', async () => {
      const c = cats.find((x) => x.id === b.dataset.gcOn); if (!c) return;
      try { await save({ id: c.id, name: c.name, sort: c.sort, active: b.checked }, b.checked ? 'แสดงหมวดแล้ว' : 'ซ่อนหมวดแล้ว'); } catch (e) { b.checked = !b.checked; toast(e.message || 'บันทึกไม่สำเร็จ', 'error'); }
    }));
  }
  async function reloadCats() { cats = check(await Store.sb.from('gift_cats').select('id,name,sort,active').order('sort').order('name')) || []; }

  /* ---- สิทธิ์การเข้าถึง (admin): app switch + receivers (gift_staff, any staff role) ---- */
  const people = () => (D().users || []).filter((u) => !['parent', 'pending', 'security', 'intern'].includes(u.role) && (u.status || 'active') === 'active');
  function accessHtml() {
    const on = people().filter((u) => u.apps && u.apps.gift_staff === true && u.apps.gift !== false), appOn = D().settings.apps.gift !== false;
    return `<div class="card"><div class="card-head"><h3>เปิดใช้งานแอปนี้</h3></div><div class="card-body">
        <label class="list-row" style="cursor:pointer"><div class="grow"><div class="t">กิจการพิเศษและกิจกรรมนักเรียน (ทั้งโรงเรียน)</div><div class="s">ปิดแล้วทุกคนเข้าเมนูนี้ไม่ได้ทันที (สวิตช์เดียวกับ ตั้งค่า → จัดการแอป)</div></div>
        <span class="switch"><input type="checkbox" data-app-toggle="gift" ${appOn ? 'checked' : ''}><span></span></span></label></div></div>
      <div class="card" style="margin-top:16px"><div class="card-head"><h3>ผู้รับของขวัญ (ครูกิจการพิเศษ)</h3><button class="btn blue sm" data-gs-add>${icon('user-plus')}เพิ่มผู้รับ</button></div>
        <div class="card-body"><div class="notice">${icon('info', 'i16')}<span>ผู้รับของกด "รับของ" ได้ และดูสรุปภาพรวมทั้งโรงเรียน / รายกลุ่มสาระ พร้อมส่งออก Excel · ครูคนอื่นเห็นเฉพาะรายการของตัวเอง · ผู้ดูแลระบบรับของได้เสมอ</span></div>
        <div class="chips" style="margin-top:10px">${on.map((u) => `<span class="chip" style="gap:6px">${esc(u.name || u.email)}<button class="btn ghost sm" style="min-height:28px;padding:0 6px" data-gs-del="${esc(u.id)}" title="เอาออก" aria-label="เอา ${esc(u.name || u.email)} ออกจากผู้รับของ">${icon('x', 'i14')}</button></span>`).join('') || '<span class="muted small">ยังไม่มีผู้รับของ (ตอนนี้แจ้งเตือนไปที่ผู้ดูแลระบบ)</span>'}</div></div></div>`;
  }
  function bindAccess() {
    const root = document.getElementById('content'); if (!root) return;
    const save = async (u, apps, msg) => { try { await Store.update('users', u.id, { apps }); u.apps = apps; toast(msg); App.render(); } catch (e) { toast(e.message || 'บันทึกไม่สำเร็จ', 'error'); } };
    root.querySelectorAll('[data-gs-del]').forEach((b) => b.addEventListener('click', async () => {
      const u = people().find((x) => x.id === b.dataset.gsDel); if (!u) return;
      if (!(await UI.confirm(`เอา ${u.name || u.email} ออกจากผู้รับของขวัญ?`, { title: 'เอาออก', ok: 'เอาออก', tone: 'warn' }))) return;
      const a = { ...(u.apps || {}) }; delete a.gift_staff; save(u, a, 'บันทึกแล้ว');
    }));
    const add = root.querySelector('[data-gs-add]'); if (!add) return;
    add.addEventListener('click', () => {
      const cand = people().filter((u) => !(u.apps && u.apps.gift_staff === true && u.apps.gift !== false));
      dialog({ title: 'เพิ่มผู้รับของขวัญ', size: 'sm', submitLabel: 'เพิ่ม',
        body: `<div class="field"><label>ครู (พิมพ์ชื่อหรืออีเมล) <span class="req">*</span></label><input class="input" name="who" list="dl-gs" required autocomplete="off">
          <datalist id="dl-gs">${cand.map((u) => `<option value="${esc((u.name || '') + ' · ' + (u.email || ''))}"></option>`).join('')}</datalist></div>`,
        onSubmit: async (v) => {
          const u = cand.find((x) => (x.name || '') + ' · ' + (x.email || '') === v.who); if (!u) throw new Error('เลือกครูจากรายการ');
          const a = { ...(u.apps || {}) }; delete a.gift; a.gift_staff = true;
          await Store.update('users', u.id, { apps: a }); u.apps = a; toast(`เพิ่ม ${u.name || u.email} เป็นผู้รับของแล้ว`); App.render();
        } });
    });
  }

  const app = {
    id: 'gift', name: 'กิจการพิเศษและกิจกรรมนักเรียน', short: 'กิจการพิเศษฯ', icon: 'gift', rule: '', staffOnly: true,
    show: () => true,
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report: () => null,
    forMe: () => (staff() ? list.filter((x) => x.status === 'submitted') : []),
    page(q) {
      if (!loaded) return { title: this.name, html: `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`,
        after: () => load().then(() => App.render()).catch((e) => { document.getElementById('content').innerHTML = `<div class="card card-body">${esc(e.message)}</div>`; }) };
      const sees = seesAll(), wait = list.filter((x) => x.status === 'submitted');
      const tab = q.tab || (staff() && wait.length ? 'receive' : 'send');
      const sub = `<div class="chips" style="margin-bottom:12px"><span class="muted small" style="align-self:center">เมนูย่อย:</span><a class="chip on" href="${BASE}" style="background:var(--navy-700,#111770);color:#fff">${icon('gift', 'i14')}นำส่งของขวัญปีใหม่/วันเด็ก</a></div>`;
      const my = mine().filter((x) => x.status !== 'cancelled');
      const cards = `<div class="grid g4">${Apps.stat('send', 'ของฉันที่นำส่ง', my.length, 'ครั้ง', 'blue', `${my.reduce((s, x) => s + pieces(x), 0)} ชิ้น`, `${BASE}?tab=send&go=gf-mine`)}
        ${Apps.stat('clock', 'ของฉันที่รอรับ', my.filter((x) => x.status === 'submitted').length, 'ครั้ง', 'amber', '', `${BASE}?tab=send&go=gf-mine`)}
        ${sees ? Apps.stat('inbox', 'รอกดรับของ', wait.length, 'ครั้ง', 'red', 'ทั้งโรงเรียน', `${BASE}?tab=receive`) : ''}
        ${sees ? Apps.stat('gift', 'ของขวัญทั้งโรงเรียน', live().reduce((s, x) => s + pieces(x), 0), 'ชิ้น', 'green', `จาก ${new Set(live().map((x) => x.by_user)).size} คน`, `${BASE}?tab=summary`) : ''}</div>`;
      const tabs = tabsBar([['send', 'นำส่งของขวัญ'], ...(staff() ? [['receive', `รอรับของ (${wait.length})`]] : []), ...(sees ? [['summary', 'สรุป / ภาพรวม']] : []), ...(staff() && !Store.readOnly() ? [['cats', 'หมวดหมู่']] : []), ...(Store.isAdmin() ? [['access', 'สิทธิ์การเข้าถึง']] : [])], tab, BASE);
      const out = (html, after) => ({ title: this.name, html: sub + cards + tabs + html, after: () => { bindTiles(); if (after) after(); setTimeout(thanksPopup, 300); } });
      if (tab === 'receive' && staff()) return out(grid(wait, 'ไม่มีรายการรอรับของ'));
      if (tab === 'summary' && sees) return out(summaryHtml(q), () => {
        const s = document.getElementById('gf-dept'); if (s) s.addEventListener('change', () => { location.hash = Apps.hashOf(BASE, { tab: 'summary', dept: s.value }); });
        const x = document.getElementById('gf-xlsx'); if (x) x.addEventListener('click', () => exportXlsx(q.dept || '').catch((e) => toast(e.message, 'error')));
      });
      if (tab === 'access' && Store.isAdmin()) return out(accessHtml(), bindAccess);
      if (tab === 'cats' && staff() && !Store.readOnly()) return out(catsHtml(), bindCats);
      const edit = q.edit && list.find((x) => x.id === q.edit && x.status !== 'cancelled' && (staff() || (x.by_user === uid() && x.status === 'submitted')));
      const form = Store.readOnly() ? '' : formHtml(edit || null);
      return out(`${edit ? '' : thanksHtml()}${form}<div class="card" id="gf-mine" style="margin-top:16px"><div class="card-head"><h3>รายการที่ฉันนำส่ง</h3></div><div class="card-body">${grid(mine(), 'ยังไม่ได้นำส่งของขวัญ')}</div></div>`, bindForm);
    },
  };
  // own tab bar: Apps.tabsBar adds a bin tab, and this app has none (a filing is cancelled, not deleted)
  const tabsBar = (tabs, cur, base) => `<div class="tabs no-print">${tabs.map(([k, l]) => `<button data-action="go" data-href="${base}?tab=${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  function bindTiles() {
    const root = document.getElementById('content'); if (!root) return;
    root.querySelectorAll('[data-gf]').forEach((b) => b.addEventListener('click', () => view(b.dataset.gf)));
  }
  Apps.all.push(app);
  window.GiftApp = app;
})();
