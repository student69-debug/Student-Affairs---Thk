/* แอป "คำร้องขอภาพวงจรปิด" (user, 29 Nov 2026) — ครูที่ลืมสแกนหน้าเข้า-ออกโรงเรียนขอภาพจากกล้อง
   ครูทุกคน: ระบุวันที่ เวลาโดยประมาณ (± ไม่เกิน 30 นาที) จุดกล้อง และจุดสังเกตคร่าว ๆ → ส่งคำร้อง
   ผู้ตรวจภาพวงจรปิด (ผู้ดูแลเลือกรายคนที่ ทะเบียนครู → แอปที่ใช้ได้ เป็นบทบาทใดก็ได้) หรือผู้ดูแลระบบ: แนบภาพ → อนุมัติ หรือแจ้งไม่พบภาพ
   ผลส่งกลับถึงผู้ขอทางกระดิ่งแจ้งเตือน (และการแจ้งเตือนบนเครื่อง) · ทุกขั้นตรวจสิทธิ์ในฐานข้อมูล (cctv_save / cctv_action)
   ภาพเก็บในที่เก็บไฟล์ส่วนตัว cctv-photos และสำเนาเข้า Google Drive "คำร้องขอภาพวงจรปิด/<ปี>/<ปี-เดือน>/" */
(function () {
  const { esc, fmtDate, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const KIND = { out: 'ลืมสแกนออกนอกโรงเรียน (ช่วงเย็น)', in: 'ลืมสแกนเข้าโรงเรียน (ช่วงเช้า)', other: 'อื่น ๆ' };
  const STATUS = { pending: ['รออนุมัติ', 'b-danger'], approved: ['อนุมัติแล้ว · มีภาพหลักฐาน', 'b-info'], not_found: ['ไม่พบภาพ', 'b-neutral'], cancelled: ['ยกเลิกแล้ว', 'b-neutral'] };
  const PLACES = ['จุดเครื่องสแกนใบหน้า (โถงอาคาร 1)', 'ประตู 1 (หน้าโรงเรียน / ป้อมยาม)', 'ประตู 2 (ทางเข้า-ออกลานจอดรถครู)', 'ลานจอดรถครู (ฝั่งอาคาร 2 / อาคาร 3)', 'โถงชั้น 1 อาคาร 3 (หน้าห้องพักครู)', 'ทางเชื่อมอาคารเรียน / โรงอาหาร'];
  const HINTS = ['ชุดกากี', 'ชุดสุภาพ', 'เดินออกประตู 1', 'ขับรถออกประตู 2'];
  let list = [], loaded = false, loading = null;
  const me = () => (Store.user() || {}).id;
  // buttons only; the database decides (private.cctv_staff)
  const staff = () => Store.isAdmin() || !!(Store.profile && Store.profile.apps && Store.profile.apps.cctv_staff === true);
  const no = (x) => '#CCTV-' + String(x.id).slice(0, 4).toUpperCase();
  const hm = (t) => String(t || '').slice(0, 5);
  const shift = (t, m) => { const [h, mm] = hm(t).split(':').map(Number); const v = ((h * 60 + mm + m) % 1440 + 1440) % 1440; return String(Math.floor(v / 60)).padStart(2, '0') + ':' + String(v % 60).padStart(2, '0'); };
  const span = (x) => `${shift(x.req_time, -x.window_min)}–${shift(x.req_time, x.window_min)} น.`;
  const badge = (s) => { const [l, c] = STATUS[s] || STATUS.pending; return `<span class="badge ${c}">${esc(l)}</span>`; };
  // 2 Dec 2026: the requester confirms the picture (locks it) or sends the request back; until then the checker may replace it
  const xBadge = (x) => x.status === 'approved' && x.confirmed_at ? '<span class="badge b-success">ครูยืนยันแล้ว · ภาพตรง</span>'
    : x.status === 'approved' ? '<span class="badge b-info">ส่งภาพแล้ว · รอครูยืนยัน</span>'
    : x.status === 'pending' && x.returns ? `<span class="badge b-danger">ครูส่งกลับ ครั้งที่ ${esc(x.returns)} · รอตรวจใหม่</span>` : badge(x.status);
  const canAnswerBack = (x) => x.by_user === me() && ['approved', 'not_found'].includes(x.status) && !x.confirmed_at;

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try { list = check(await Store.sb.from('cctv_requests').select('*').order('at', { ascending: false }).limit(300)) || []; loaded = true; }
      finally { loading = null; }
      return list;
    })();
    return loading;
  }
  const mine = () => list.filter((x) => x.by_user === me());
  // the bell: requests waiting on the checker, and answers the requester has not opened yet
  const forMe = () => (staff() ? list.filter((x) => x.status === 'pending' && x.by_user !== me()) : []);
  const unseen = () => mine().filter((x) => ['approved', 'not_found'].includes(x.status) && !x.seen_at);
  // received pictures the requester has opened but not confirmed yet (bell line "รอคุณยืนยันภาพ")
  const toConfirm = () => mine().filter((x) => x.status === 'approved' && !x.confirmed_at && x.seen_at);

  /* ---------- one request as a card ---------- */
  function card(x, asStaff) {
    const resBox = x.status === 'approved'
      ? `<div class="cv-res ok">${UI.picImg('cctv-photos', x.result_photo, 'class="cv-thumb" alt="ภาพจากกล้องวงจรปิด" data-cv-open')}
          <div class="grow"><b>อนุมัติและแนบภาพเรียบร้อย</b><div>${esc(x.result_note || 'แนบภาพจากกล้องแล้ว')}</div>
          <div class="muted small">${esc(x.result_name || '')} · ${fmtDate(x.result_at, true)}</div>
          ${x.confirmed_at ? `<div class="small"><b>ครูผู้ขอยืนยันว่าภาพตรงแล้ว</b> · ${fmtDate(x.confirmed_at, true)}</div>` : ''}
          <div class="actions"><button type="button" class="btn primary sm" data-cv-open>${icon('image', 'i16')}เปิดดูภาพ</button>
          ${staff() && !x.confirmed_at ? `<button type="button" class="btn ghost sm" data-cv="replace" data-id="${esc(x.id)}">${icon('refresh-cw', 'i16')}เปลี่ยนภาพ</button>` : ''}</div></div></div>`
      : x.status === 'not_found'
        ? `<div class="cv-res no"><div class="grow"><b>ไม่พบภาพตามคำร้อง</b><div>${esc(x.result_note || '')}</div><div class="muted small">${esc(x.result_name || '')} · ${fmtDate(x.result_at, true)}</div></div></div>`
        : '';
    const back = canAnswerBack(x)
      ? `<div class="cv-act cv-confirm"><div class="grow small">${x.status === 'approved' ? '<b>ตรวจภาพแล้วใช่ของคุณไหม?</b> ถ้าตรงกดยืนยัน ถ้าไม่ตรง (เช่น ภาพคนอื่น / ผิดเวลา) กดส่งกลับพร้อมบอกจุดกล้องหรือเวลาใหม่'
          : '<b>ยังต้องการภาพอยู่ไหม?</b> ส่งกลับพร้อมระบุจุดกล้อง / เวลาใหม่ ให้ผู้ตรวจหาอีกครั้ง'}</div>
          <div class="actions"><button type="button" class="btn ghost sm" data-cv="return" data-id="${esc(x.id)}">${icon('undo-2', 'i16')}${x.status === 'approved' ? 'ภาพไม่ตรง · ส่งกลับ' : 'ส่งกลับ · ขอหาใหม่'}</button>
          ${x.status === 'approved' ? `<button type="button" class="btn accent sm" data-cv="confirm" data-id="${esc(x.id)}">${icon('check', 'i16')}ยืนยัน ภาพตรง</button>` : ''}</div></div>` : '';
    const retNote = x.status === 'pending' && x.return_note
      ? `<div class="notice warn">${icon('undo-2', 'i16')}<span><b>ครูส่งกลับ${x.return_at ? ' · ' + fmtDate(x.return_at, true) : ''}:</b> ${esc(x.return_note)}</span></div>` : '';
    const act = x.status !== 'pending' ? '' : asStaff
      ? `<div class="cv-act"><div class="field"><label>ภาพจากกล้อง <span class="req">*</span></label><input type="file" accept="image/*" data-cv-file></div>
          <div class="field grow"><label>หมายเหตุถึงครู</label><input class="input" maxlength="500" data-cv-note placeholder="เช่น พบภาพเวลา 16:44 น. เดินออกประตู 1"></div>
          <div class="actions"><button type="button" class="btn ghost" data-cv="not_found" data-id="${esc(x.id)}">ไม่พบภาพ</button>
          <button type="button" class="btn accent" data-cv="approve" data-id="${esc(x.id)}">${icon('send', 'i16')}อนุมัติ & ส่งภาพแจ้งเตือนครู</button></div></div>`
      : x.by_user === me() ? `<div class="muted small">* รอผู้ตรวจภาพวงจรปิดตรวจสอบกล้องและอนุมัติ (เมื่ออนุมัติแล้วจะมีแจ้งเตือนที่กระดิ่งมุมขวาบน)
          <button type="button" class="btn ghost sm" data-cv="cancel" data-id="${esc(x.id)}">ยกเลิกคำร้อง</button></div>` : '';
    const fresh = x.by_user === me() && ['approved', 'not_found'].includes(x.status) && !x.seen_at;
    return `<div class="cv-card${fresh ? ' fresh' : ''}" data-id="${esc(x.id)}">
      <div class="cv-top">${UI.staffAvatar(x.by_user, x.by_name)}<div class="grow"><b>${esc(x.by_name || '')} <span class="muted">(${esc(no(x))})</span></b><div class="muted small">${esc(KIND[x.kind] || '')}</div></div>
        ${fresh ? '<span class="badge b-danger">ใหม่</span>' : ''}${xBadge(x)}</div>
      <div class="chips"><span class="chip">วันที่: ${fmtDate(x.req_date)}</span><span class="chip">เวลาประมาณ: ${esc(hm(x.req_time))} น. (±${esc(x.window_min)} นาที → <b>${esc(span(x))}</b>)</span></div>
      <div class="chips">${(x.places || []).map((p) => `<span class="chip">${icon('map-pin', 'i16')}${esc(p)}</span>`).join('')}</div>
      ${x.detail ? `<div class="cv-note"><b>จุดสังเกตคร่าว ๆ:</b> ${esc(x.detail)}</div>` : ''}
      ${retNote}${resBox}${back}${act}
      <div class="cv-foot muted small">ยื่นเมื่อ ${fmtDate(x.at, true)}${x.by_user === me() || Store.isAdmin() ? ` · ${Apps.reportBtn('cctv', 'request', x.id)}<button type="button" class="icon-btn" title="ลบ" aria-label="ลบคำร้อง" data-action="cctv-delete" data-id="${esc(x.id)}">${icon('trash-2', 'i16')}</button>` : ''}</div></div>`;
  }

  /* ---------- the request form ---------- */
  function form() {
    const u = Store.user() || {};
    const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
    return `<form class="card" id="cv-form"><div class="card-head"><h3>แบบฟอร์มขอภาพวงจรปิด</h3><span class="badge b-navy">ลืมสแกนหน้า</span></div><div class="card-body form-grid">
      <div class="field full cv-me">${UI.staffAvatar(u.id, u.name)}<div><div class="muted small">ผู้ยื่นคำร้อง (ลิงก์บัญชีอัตโนมัติ)</div><b>${esc(u.name || '')}</b></div></div>
      <div class="field full"><label>ประเภทการลืมสแกน <span class="req">*</span></label><select class="select" name="kind">${Object.entries(KIND).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
      <div class="field"><label>วันที่ <span class="req">*</span></label><input class="input" type="date" name="req_date" required max="${today}" value="${today}"></div>
      <div class="field"><label>เวลาโดยประมาณ (± ไม่เกิน 30 นาที) <span class="req">*</span></label><div class="cv-time"><input class="input" type="time" name="req_time" required value="${new Date(Date.now() + 7 * 36e5).toISOString().slice(11, 16)}">
        <select class="select" name="window_min"><option value="30">± 30 นาที</option><option value="15">± 15 นาที</option><option value="10">± 10 นาที</option></select></div><div class="help" id="cv-span"></div></div>
      <div class="field full"><label>สถานที่ / จุดกล้องที่ผ่าน (เลือกได้มากกว่า 1 จุด) <span class="req">*</span></label>
        <div class="cv-places">${PLACES.map((p) => `<label class="chip-check"><input type="checkbox" name="pl" value="${esc(p)}"> ${esc(p)}</label>`).join('')}</div>
        <input class="input" name="pl_other" maxlength="100" placeholder="จุดอื่น ๆ (ถ้ามี)" style="margin-top:8px"></div>
      <div class="field full"><label>รายละเอียดคร่าว ๆ (สีชุด / เส้นทางเดิน / ยี่ห้อ-สีรถ) <span class="muted small">— ไม่บังคับพิมพ์ยาว</span></label>
        <div class="chips">${HINTS.map((h) => `<button type="button" class="chip" data-cv-hint="${esc(h)}">+ ${esc(h)}</button>`).join('')}</div>
        <input class="input" name="detail" maxlength="500" placeholder="เช่น เสื้อเชิ้ตสีขาว ขับรถเก๋ง Honda สีขาว ออกประตู 2" style="margin-top:8px"></div>
      <div class="field full"><button class="btn primary" type="submit">${icon('send', 'i16')}ส่งคำร้องขอภาพวงจรปิด</button></div></div></form>`;
  }
  function bindForm(root) {
    const f = root.querySelector('#cv-form');
    if (!f) return;
    const showSpan = () => { const t = f.req_time.value, m = Number(f.window_min.value); f.querySelector('#cv-span').textContent = t ? `ช่วงค้นหา: ${shift(t, -m)} – ${shift(t, m)} น.` : ''; };
    f.req_time.addEventListener('input', showSpan); f.window_min.addEventListener('change', showSpan); showSpan();
    f.querySelectorAll('[data-cv-hint]').forEach((b) => b.addEventListener('click', () => { const v = f.detail.value.trim(); f.detail.value = (v ? v + ' ' : '') + b.dataset.cvHint; }));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const places = [...f.querySelectorAll('[name=pl]:checked')].map((x) => x.value).concat(f.pl_other.value.trim() ? [f.pl_other.value.trim()] : []);
      if (!places.length) { toast('เลือกจุดกล้องอย่างน้อย 1 จุด'); return; }
      const btn = f.querySelector('[type=submit]'); btn.disabled = true;
      try {
        check(await Store.sb.rpc('cctv_save', { p: { kind: f.kind.value, req_date: f.req_date.value, req_time: f.req_time.value, window_min: Number(f.window_min.value), places, detail: f.detail.value.trim() } }));
        await load(); toast('ส่งคำร้องแล้ว · รอผู้ตรวจภาพวงจรปิดอนุมัติ'); App.render();
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
    });
  }

  /* ---------- checker actions ---------- */
  // every answer asks first (user, 29 Nov 2026: "เมื่อกดไม่พบภาพ คือส่งเลย ถ้าครูไปโดนเองนี้ไม่ดีเลย ให้ถามก่อนดีกว่า")
  function act(btn) {
    const id = btn.dataset.id, c = btn.closest('.cv-card'), a = btn.dataset.cv, x = list.find((y) => y.id === id);
    if (!x) return;
    const note = c.querySelector('[data-cv-note]') ? c.querySelector('[data-cv-note]').value.trim() : '';
    const who = `<b>${esc(x.by_name || '')}</b> · ${esc(no(x))}<br><span class="muted small">${fmtDate(x.req_date)} · ${esc(span(x))}</span>`;
    const done = async (msg) => { await load(); toast(msg); App.render(); };
    if (a === 'confirm') {
      dialog({ title: 'ยืนยันว่าภาพตรง?', size: 'sm', submitLabel: 'ยืนยัน ภาพตรง', submitClass: 'accent', cancelLabel: 'กลับไปดูก่อน',
        body: `<p style="margin:0">${who}</p><p class="muted small">ยืนยันแล้วคำร้องนี้เสร็จสิ้น ผู้ตรวจเปลี่ยนภาพไม่ได้ และส่งกลับไม่ได้อีก</p>`,
        onSubmit: async () => { check(await Store.sb.rpc('cctv_action', { p_id: id, p_action: 'confirm' })); await done('ยืนยันแล้ว · คำร้องเสร็จสิ้น'); } });
      return;
    }
    if (a === 'return') {
      const other = (x.places || []).filter((p) => !PLACES.includes(p)).join(', ');
      dialog({ title: x.status === 'approved' ? 'ภาพไม่ตรง · ส่งคำร้องกลับ' : 'ส่งคำร้องกลับให้หาใหม่', submitLabel: 'ส่งกลับให้ผู้ตรวจ', submitClass: 'accent', cancelLabel: 'ยกเลิก',
        body: `<p style="margin:0 0 10px">${who}</p>
          <div class="field"><label>ไม่ตรงอย่างไร / ให้หาที่ไหน <span class="req">*</span></label><textarea class="textarea" name="note" maxlength="500" required minlength="3" placeholder="เช่น ภาพนี้ไม่ใช่ฉัน ฉันออกประตู 2 ประมาณ 16:50 ขับรถเก๋งสีขาว"></textarea></div>
          <div class="field"><label>จุดกล้อง (แก้ได้)</label><div class="cv-places">${PLACES.map((p) => `<label class="chip-check"><input type="checkbox" name="pl" value="${esc(p)}" ${(x.places || []).includes(p) ? 'checked' : ''}> ${esc(p)}</label>`).join('')}</div>
            <input class="input" name="pl_other" maxlength="100" value="${esc(other)}" placeholder="จุดอื่น ๆ (ถ้ามี)" style="margin-top:8px"></div>
          <div class="field"><label>เวลาโดยประมาณ (แก้ได้)</label><div class="cv-time"><input class="input" type="time" name="req_time" value="${esc(hm(x.req_time))}">
            <select class="select" name="window_min">${[30, 15, 10].map((m) => `<option value="${m}" ${Number(x.window_min) === m ? 'selected' : ''}>± ${m} นาที</option>`).join('')}</select></div></div>
          <div class="field"><label>จุดสังเกต (แก้ได้)</label><input class="input" name="detail" maxlength="500" value="${esc(x.detail || '')}"></div>`,
        onSubmit: async (v, form) => {
          const n = (v.note || '').trim();
          if (n.length < 3) { toast('บอกว่าภาพไม่ตรงอย่างไร หรือให้หาที่ไหน'); return false; }
          const places = [...form.querySelectorAll('[name=pl]:checked')].map((e) => e.value).concat((v.pl_other || '').trim() ? [(v.pl_other || '').trim()] : []);
          if (!places.length) { toast('เลือกจุดกล้องอย่างน้อย 1 จุด'); return false; }
          check(await Store.sb.rpc('cctv_action', { p_id: id, p_action: 'return', p_note: n,
            p_change: { places, req_time: v.req_time || hm(x.req_time), window_min: Number(v.window_min) || x.window_min, detail: (v.detail || '').trim() } }));
          await done('ส่งกลับแล้ว · ผู้ตรวจจะได้รับแจ้งเตือน');
        } });
      return;
    }
    if (a === 'replace') {
      const d = dialog({ title: 'เปลี่ยนภาพที่ส่งให้ครู', size: 'sm', submitLabel: 'ยืนยัน · ส่งภาพใหม่', submitClass: 'accent', cancelLabel: 'ยกเลิก',
        body: `<p style="margin:0 0 10px">${who}</p>
          <div class="field"><label>ภาพใหม่จากกล้อง <span class="req">*</span></label><input type="file" accept="image/*" data-cv-newfile></div>
          <img data-cv-prev alt="ภาพใหม่" hidden style="width:100%;max-height:260px;object-fit:contain;background:#111;border-radius:8px">
          <div class="field"><label>หมายเหตุถึงครู (เว้นว่าง = ใช้ข้อความเดิม)</label><input class="input" name="note" maxlength="500" placeholder="เช่น ขออภัย ส่งภาพผิด นี่คือภาพเวลา 16:52 น."></div>
          <div class="notice warn">${icon('info', 'i16')}<span>ภาพเดิมถูกแทนที่ ครูผู้ขอได้รับแจ้งเตือนและต้องตรวจยืนยันใหม่</span></div>`,
        onSubmit: async (v, form) => {
          const fl = form.querySelector('[data-cv-newfile]').files[0];
          if (!fl) { toast('เลือกภาพใหม่ก่อน'); return false; }
          const blob = await UI.shrinkImage(fl, 1600, 0.85);
          const path = `${id}/${Date.now()}.jpg`;
          check(await Store.sb.storage.from('cctv-photos').upload(path, blob, { contentType: 'image/jpeg' }));
          check(await Store.sb.rpc('cctv_action', { p_id: id, p_action: 'replace', p_note: (v.note || '').trim(), p_photo: path }));
          Store.driveSync('cctv-photos', path); // copy to Google Drive in the background
          await done('เปลี่ยนภาพแล้ว · แจ้งครูผู้ขอแล้ว');
        } });
      const f = d.form.querySelector('[data-cv-newfile]'), im = d.form.querySelector('[data-cv-prev]');
      f.addEventListener('change', () => { if (im.src) URL.revokeObjectURL(im.src); const fl = f.files[0]; im.hidden = !fl; if (fl) im.src = URL.createObjectURL(fl); });
      return;
    }
    if (a === 'cancel') {
      dialog({ title: 'ยกเลิกคำร้อง?', size: 'sm', submitLabel: 'ยืนยันยกเลิกคำร้อง', submitClass: 'accent', cancelLabel: 'ไม่ยกเลิก',
        body: `<p style="margin:0">${who}</p><p class="muted small">ยกเลิกแล้วผู้ตรวจจะไม่เห็นคำร้องนี้ ถ้ายังต้องการภาพต้องส่งคำร้องใหม่</p>`,
        onSubmit: async () => { check(await Store.sb.rpc('cctv_action', { p_id: id, p_action: 'cancel' })); await done('ยกเลิกคำร้องแล้ว'); } });
      return;
    }
    if (a === 'not_found') {
      dialog({ title: 'แจ้งว่าไม่พบภาพ?', size: 'sm', submitLabel: 'ยืนยัน · แจ้งครูว่าไม่พบภาพ', submitClass: 'accent', cancelLabel: 'กลับไปแก้',
        body: `<p style="margin:0 0 10px">${who}</p>
          <div class="field"><label>เหตุผลที่ไม่พบภาพ <span class="req">*</span></label><textarea class="textarea" name="reason" maxlength="500" required minlength="3" placeholder="เช่น กล้องประตู 2 ปิดซ่อมช่วงเวลานั้น">${esc(note)}</textarea></div>
          <div class="notice warn">${icon('info', 'i16')}<span>ส่งแล้วแก้ไม่ได้ ครูผู้ขอจะได้รับแจ้งทันทีพร้อมเหตุผลนี้</span></div>`,
        onSubmit: async (v) => {
          const r = (v.reason || '').trim();
          if (r.length < 3) { toast('พิมพ์เหตุผลที่ไม่พบภาพ'); return false; }
          check(await Store.sb.rpc('cctv_action', { p_id: id, p_action: 'not_found', p_note: r }));
          await done('แจ้งครูผู้ขอแล้วว่าไม่พบภาพ');
        } });
      return;
    }
    const file = c.querySelector('[data-cv-file]').files[0];
    if (!file) { toast('แนบภาพจากกล้องก่อนอนุมัติ'); return; }
    const url = URL.createObjectURL(file);
    dialog({ title: 'อนุมัติและส่งภาพ?', size: 'sm', submitLabel: 'ยืนยัน · ส่งภาพให้ครู', submitClass: 'accent', cancelLabel: 'กลับไปแก้',
      body: `<p style="margin:0 0 10px">${who}</p><img src="${esc(url)}" alt="ภาพที่จะส่ง" style="width:100%;max-height:260px;object-fit:contain;background:#111;border-radius:8px">
        ${note ? `<p class="small" style="margin:8px 0 0"><b>หมายเหตุ:</b> ${esc(note)}</p>` : ''}
        <div class="notice warn" style="margin-top:10px">${icon('info', 'i16')}<span>ตรวจว่าเป็นภาพของครูคนนี้ ในวันและเวลาที่ขอ (ถ้าส่งผิด กด "เปลี่ยนภาพ" ได้จนกว่าครูจะยืนยัน)</span></div>`,
      onSubmit: async () => {
        const blob = await UI.shrinkImage(file, 1600, 0.85);
        const path = `${id}/${Date.now()}.jpg`;
        check(await Store.sb.storage.from('cctv-photos').upload(path, blob, { contentType: 'image/jpeg' }));
        check(await Store.sb.rpc('cctv_action', { p_id: id, p_action: 'approve', p_note: note, p_photo: path }));
        Store.driveSync('cctv-photos', path); // copy to Google Drive in the background
        URL.revokeObjectURL(url);
        await done('อนุมัติแล้ว · ส่งภาพแจ้งเตือนครูผู้ขอแล้ว');
      } });
  }
  function openPic(img) {
    if (!img || !img.src) { toast('กำลังโหลดภาพ ลองอีกครั้ง'); return; }
    dialog({ title: 'ภาพจากกล้องวงจรปิด', size: 'lg', footer: '<button type="button" class="btn ghost" data-close>ปิด</button>', body: `<img class="photo-full" src="${esc(img.src)}" alt="ภาพจากกล้องวงจรปิด">` });
  }

  const app = {
    id: 'cctv', name: 'คำร้องขอภาพวงจรปิด', short: 'ภาพวงจรปิด', icon: 'cctv', rule: '', staffOnly: true,
    // not about a student: nothing on the student page or the timeline
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report(kind, id) {
      const x = list.find((y) => y.id === id);
      if (!x) return null;
      return { title: `คำร้องขอภาพวงจรปิด ${no(x)}`, studentId: '', by: x.by_name,
        rows: [['ผู้ยื่นคำร้อง', esc(x.by_name)], ['ประเภท', esc(KIND[x.kind] || '')], ['วันที่', fmtDate(x.req_date)], ['เวลาโดยประมาณ', `${esc(hm(x.req_time))} น. (ช่วงค้นหา ${esc(span(x))})`],
          ['จุดกล้อง', esc((x.places || []).join(', '))], ['จุดสังเกต', esc(x.detail)], ['สถานะ', esc((STATUS[x.status] || STATUS.pending)[0])], ['ผลการตรวจ', esc(x.result_note)],
          ['ผู้ตรวจภาพ', x.result_name ? `${esc(x.result_name)} · ${fmtDate(x.result_at, true)}` : ''], ['ยื่นเมื่อ', fmtDate(x.at, true)]],
        extra: x.result_photo ? `<h3>ภาพจากกล้อง</h3>${UI.picImg('cctv-photos', x.result_photo, 'style="max-width:100%;max-height:420px" alt="ภาพจากกล้องวงจรปิด"')}` : '',
        signs: [[x.by_name, 'ผู้ยื่นคำร้อง'], [x.result_name || '', 'ผู้ตรวจภาพวงจรปิด'], ['', 'ผู้รับทราบ']] };
    },
    page(q) {
      if (!loaded) {
        return { title: this.name, html: `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`,
          after: () => load().then(() => App.render()).catch((e) => { document.getElementById('content').innerHTML = `<div class="card card-body">${esc(e.message)}</div>`; }) };
      }
      const st = staff();
      const tab = q.tab || (st && forMe().length ? 'review' : 'mine');
      const base = '#/apps/cctv';
      const my = mine(), pend = list.filter((x) => x.status === 'pending'), sent = list.filter((x) => x.status === 'approved' && !x.confirmed_at);
      const cards = `<div class="grid g4">
        ${Apps.stat('clock', 'คำร้องของฉันที่รออนุมัติ', my.filter((x) => x.status === 'pending').length, 'รายการ', 'amber', '', `${base}?tab=mine&st=pending`)}
        ${Apps.stat('image', 'ได้รับภาพแล้ว', my.filter((x) => x.status === 'approved').length, 'รายการ', 'green', '', `${base}?tab=mine&st=approved`)}
        ${Apps.stat('image-off', 'ไม่พบภาพ', my.filter((x) => x.status === 'not_found').length, 'รายการ', '', '', `${base}?tab=mine&st=not_found`)}
        ${st ? Apps.stat('cctv', 'รอฉันตรวจสอบ', pend.length, 'รายการ', 'red', 'ผู้ตรวจภาพวงจรปิด', `${base}?tab=review`) : ''}</div>`;
      const tabs = Apps.tabsBar([['mine', 'ยื่นคำร้อง / คำร้องของฉัน'], ...(st ? [['review', `ตรวจสอบคำร้อง (${pend.length})`], ['all', 'คำร้องทั้งหมด']] : [])], tab, base);
      const head = `<p class="muted">ระบุเวลาโดยประมาณ (± ไม่เกิน 30 นาที) เลือกจุดกล้อง และใส่จุดสังเกตคร่าว ๆ เพื่อให้ผู้ตรวจภาพวงจรปิดส่งภาพคืน</p>`;
      let html;
      if (tab === 'trash') html = Apps.trashView('cctv', 'คำร้องขอภาพวงจรปิด');
      else if (tab === 'review' && st) html = `<div class="notice">${icon('info', 'i16')}<span><b>ผู้ตรวจภาพวงจรปิด:</b> ตรวจสอบช่วงเวลาและจุดสังเกต แนบภาพจากกล้อง แล้วกด "อนุมัติ & ส่งภาพแจ้งเตือนครู" หรือพิมพ์เหตุผลแล้วกด "ไม่พบภาพ"</span></div>
          <div class="cv-list">${pend.length ? pend.slice().reverse().map((x) => card(x, true)).join('') : empty('ไม่มีคำร้องรอตรวจสอบ', 'check-circle')}</div>
          ${sent.length ? `<h3 style="margin:18px 0 8px">ส่งภาพแล้ว รอครูยืนยัน (${sent.length}) <span class="muted small">— ส่งผิดกด "เปลี่ยนภาพ"</span></h3><div class="cv-list">${sent.map((x) => card(x, false)).join('')}</div>` : ''}`;
      else if (tab === 'all' && st) html = `<div class="cv-list">${list.length ? list.map((x) => card(x, x.status === 'pending')).join('') : empty('ยังไม่มีคำร้อง', 'cctv')}</div>`;
      else {
        const shown = q.st ? my.filter((x) => x.status === q.st) : my;
        html = `<div class="grid g-cv">${form()}<div class="card"><div class="card-head"><h3>สถานะคำร้องขอภาพวงจรปิด</h3><span class="badge b-info">แจ้งเตือนอัตโนมัติเมื่ออนุมัติ</span></div>
          <div class="card-body cv-list">${shown.length ? shown.map((x) => card(x, false)).join('') : empty(q.st ? 'ไม่มีคำร้องในสถานะนี้' : 'ยังไม่มีคำร้อง', 'cctv')}</div></div></div>`;
      }
      return { title: this.name, html: head + cards + tabs + html,
        after: () => {
          const root = document.getElementById('content');
          bindForm(root);
          root.querySelectorAll('[data-cv]').forEach((b) => b.addEventListener('click', () => act(b)));
          root.querySelectorAll('[data-cv-open]').forEach((b) => b.addEventListener('click', () => openPic(b.closest('.cv-card').querySelector('img.cv-thumb'))));
          UI.hydratePhotos(root);
          // answers on screen now count as seen (the "ใหม่" mark stays until the next visit)
          if (tab === 'mine' && unseen().length) Store.sb.rpc('cctv_seen').then(({ error }) => { if (!error) { const t = new Date().toISOString(); unseen().forEach((x) => { x.seen_at = t; }); if (window.Bell) Bell.update(); } });
        } };
    },
  };
  window.CctvApp = { load, forMe, unseen, toConfirm, staff, loaded: () => loaded, _test: { span, shift, card, staff, xBadge, set: (l) => { list = l; loaded = true; } } };
  Apps.all.push(app);
})();
