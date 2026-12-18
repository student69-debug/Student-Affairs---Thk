/* ปุ่มลอย "เสนอแนะ" มุมขวาล่าง: บุคลากรพิมพ์สิ่งที่อยากได้ / อยากให้ปรับปรุง / แจ้งปัญหา แล้วส่งเก็บในตาราง feedback
   ส่งผ่าน feedback_send() (เฉพาะบุคลากรที่อนุมัติแล้ว วันละไม่เกิน 20) · ผู้ส่งเห็นของตัวเอง · ผู้ดูแลระบบดูทั้งหมดที่ ตั้งค่า → ข้อเสนอแนะ
   และเปลี่ยนสถานะด้วย feedback_set() */
(function () {
  const { esc, fmtDate, icon, empty, toast } = UI;
  // 'ask' is not stored as feedback: it goes to the help bank (js/help.js, 27 Nov 2026)
  const ASK = ['ถามวิธีใช้', 'circle-help'];
  const KINDS = { want: ['อยากได้เพิ่ม', 'sparkles'], improve: ['อยากให้ปรับปรุง', 'wrench'], bug: ['แจ้งปัญหา', 'bug'], other: ['อื่น ๆ', 'message-circle'] };
  const STATUS = { new: ['ใหม่', 'b-warning'], planned: ['กำลังพัฒนา', 'b-info'], done: ['ทำแล้ว', 'b-success'], declined: ['ยังไม่ทำ', 'b-neutral'] };
  const sb = () => Store.sb;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const kindBadge = (k) => `<span class="badge b-navy">${icon((KINDS[k] || KINDS.other)[1], 'i16')}${esc((KINDS[k] || KINDS.other)[0])}</span>`;
  const statusBadge = (s) => `<span class="badge ${(STATUS[s] || STATUS.new)[1]}">${esc((STATUS[s] || STATUS.new)[0])}</span>`;
  // the page the message was sent from, without query text or student ids
  const pageNow = () => ((window.App && App.hash) ? App.hash() : (location.hash || '#/')).split('?')[0].replace(/\d{4,}/g, '…').slice(0, 120);
  const PAGES = [[/^#\/?$/, 'หน้าแรก'], [/^#\/search/, 'ค้นหานักเรียน'], [/^#\/student/, 'หน้านักเรียน'], [/^#\/registry/, 'ทะเบียนนักเรียน'], [/^#\/teachers/, 'ทะเบียนครู'],
    [/^#\/apps\/behavior/, 'พฤติกรรม'], [/^#\/apps\/care/, 'ดูแลช่วยเหลือ'], [/^#\/apps\/counsel/, 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน'], [/^#\/apps\/drugs/, 'บุหรี่ / สารเสพติด'], [/^#\/apps\/nurse/, 'ห้องพยาบาล'],
    [/^#\/apps/, 'แอป'], [/^#\/reports/, 'รายงาน'], [/^#\/settings/, 'ตั้งค่า']];
  const pageName = (p) => { const m = PAGES.find(([re]) => re.test(p || '')); return m ? m[1] : (p || '-'); };

  let openBox = () => {};
  let mine = null; // my recent messages (loaded when the box opens)
  let kind = 'ask';
  const isStaff = () => { const r = Store.profile && Store.profile.role; return ['teacher', 'inspector', 'grade_head', 'counselor', 'admin'].includes(r); };

  /* ---------- floating button + box ---------- */
  function mount() {
    if (document.getElementById('fb-fab') || !isStaff()) return;
    const wrap = document.createElement('div');
    wrap.className = 'fb no-print';
    wrap.innerHTML = `
      <div class="fb-panel card" id="fb-panel" role="dialog" aria-modal="false" aria-labelledby="fb-title" hidden>
        <div class="fb-head"><div><b id="fb-title">ถามวิธีใช้ หรือบอกสิ่งที่อยากได้</b><span class="muted small">คำถามที่เคยตอบแล้ว ตอบทันที · คำถามใหม่ส่งถึงแอดมิน · ข้อเสนอแนะเก็บไว้พัฒนาระบบ</span></div>
          <button class="icon-btn" type="button" data-fb="close" aria-label="ปิด">${icon('x', 'i16')}</button></div>
        <form id="fb-form" class="fb-body">
          <div class="chips fb-kinds" role="radiogroup" aria-label="ประเภท">${[['ask', ASK]].concat(Object.entries(KINDS)).map(([k, [l, ic]]) => `<button type="button" role="radio" class="chip${k === kind ? ' on' : ''}" aria-checked="${k === kind}" data-fb-kind="${k}">${icon(ic, 'i16')}${l}</button>`).join('')}</div>
          <textarea class="input" id="fb-msg" rows="4" maxlength="5000" required placeholder="เช่น ครูที่ปรึกษาลาป่วย ใครอนุญาตออกนอกโรงเรียนแทน" aria-label="ข้อความ"></textarea>
          <div class="fb-meta muted small"><span id="fb-page"></span><span id="fb-count">0/5,000</span></div>
          <div class="muted small">${icon('shield', 'i16')} ไม่ต้องใส่ชื่อหรือเลขประจำตัวนักเรียน</div>
          <button class="btn primary" type="submit" id="fb-send">${icon('send', 'i16')}<span>ถาม</span></button>
        </form>
        <div class="fb-mine" id="fb-mine"></div>
      </div>
      <div class="fb-hint" id="fb-hint" hidden>มีอะไรอยากได้เพิ่ม บอกเราได้นะ<button type="button" class="icon-btn" data-fb="hint-x" aria-label="ปิดคำแนะนำ">${icon('x', 'i16')}</button></div>
      <button type="button" class="fb-fab" id="fb-fab" aria-expanded="false" aria-controls="fb-panel" title="เสนอแนะ / แจ้งปัญหา" aria-label="เสนอแนะ หรือแจ้งปัญหา">${MASCOT}</button>`;
    document.body.appendChild(wrap);
    UI.refreshIcons();
    const panel = wrap.querySelector('#fb-panel');
    const fab = wrap.querySelector('#fb-fab');
    const msg = wrap.querySelector('#fb-msg');
    const hint = wrap.querySelector('#fb-hint');
    const seen = () => { try { return localStorage.getItem('fb-hint') === '1'; } catch (e) { return true; } };
    const markSeen = () => { try { localStorage.setItem('fb-hint', '1'); } catch (e) { /* ignore */ } hint.hidden = true; };
    if (!seen()) setTimeout(() => { if (panel.hidden) hint.hidden = false; }, 1500);

    const open = (on) => {
      panel.hidden = !on;
      fab.setAttribute('aria-expanded', String(on));
      wrap.classList.toggle('open', on);
      if (on) {
        markSeen();
        wrap.querySelector('#fb-page').textContent = 'จากหน้า: ' + pageName(pageNow());
        setTimeout(() => msg.focus(), 30);
        loadMine();
      }
    };
    openBox = () => open(true);
    fab.addEventListener('click', () => open(panel.hidden));
    wrap.addEventListener('click', (e) => {
      const b = e.target.closest('[data-fb]');
      if (b && b.dataset.fb === 'close') { open(false); fab.focus(); }
      if (b && b.dataset.fb === 'hint-x') markSeen();
      const k = e.target.closest('[data-fb-kind]');
      if (k) {
        kind = k.dataset.fbKind;
        msg.placeholder = kind === 'ask' ? 'เช่น ครูที่ปรึกษาลาป่วย ใครอนุญาตออกนอกโรงเรียนแทน' : 'เช่น อยากให้มีปุ่มพิมพ์ใบเตือนผู้ปกครองในหน้าพฤติกรรม';
        wrap.querySelector('#fb-send span').textContent = kind === 'ask' ? 'ถาม' : 'ส่งข้อความ';
        loadMine();
        wrap.querySelectorAll('[data-fb-kind]').forEach((x) => { const on = x === k; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
      }
    });
    // answers in the help box: "ตรงแล้ว" or send the question to the admin after all
    wrap.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-help]');
      if (!b) return;
      if (b.dataset.help === 'ok') { msg.value = ''; toast('ยินดีครับ/ค่ะ'); loadMine(); return; }
      try { const r = await Help.ask(b.dataset.q, true); wrap.querySelector('#fb-mine').innerHTML = Help.answerHtml(r, b.dataset.q); msg.value = ''; UI.refreshIcons(); }
      catch (err) { toast('ส่งไม่สำเร็จ: ' + err.message); }
    });
    hint.addEventListener('click', (e) => { if (!e.target.closest('[data-fb]')) { markSeen(); open(true); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.hidden) { open(false); fab.focus(); } });
    document.addEventListener('pointerdown', (e) => { if (!panel.hidden && !wrap.contains(e.target) && !e.target.closest('.dialog-backdrop,.toasts')) open(false); });
    window.addEventListener('hashchange', () => { if (!panel.hidden) wrap.querySelector('#fb-page').textContent = 'จากหน้า: ' + pageName(pageNow()); });
    msg.addEventListener('input', () => { wrap.querySelector('#fb-count').textContent = msg.value.length + '/5,000'; });
    wrap.querySelector('#fb-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = msg.value.trim();
      if (!text) { msg.focus(); return; }
      const btn = wrap.querySelector('#fb-send');
      btn.disabled = true;
      if (kind === 'ask' && window.Help) {
        try { const r = await Help.ask(text); wrap.querySelector('#fb-mine').innerHTML = Help.answerHtml(r, text); if (r.queued) msg.value = ''; UI.refreshIcons(); }
        catch (err) { toast('ถามไม่สำเร็จ: ' + err.message); } finally { btn.disabled = false; }
        return;
      }
      try {
        await send(kind, text, pageNow());
        msg.value = '';
        wrap.querySelector('#fb-count').textContent = '0/5,000';
        toast('ส่งข้อความแล้ว ขอบคุณครับ/ค่ะ ทีมพัฒนาจะนำไปปรับปรุงระบบ');
        open(false);
      } catch (err) { toast('ส่งไม่สำเร็จ: ' + err.message); } finally { btn.disabled = false; }
    });
  }

  async function send(k, text, page) {
    if (Store.demo) { (Store.data.feedback = Store.data.feedback || []).unshift({ id: Date.now(), at: new Date().toISOString(), by_user: Store.profile.id, by_name: Store.profile.name, by_role: Store.profile.role, kind: k, message: text, page, status: 'new' }); mine = null; return; }
    check(await sb().rpc('feedback_send', { p_kind: k, p_message: text, p_page: page }));
    mine = null;
  }

  async function loadMine() {
    const box = document.getElementById('fb-mine');
    if (!box) return;
    if (kind === 'ask' && window.Help) {
      try { box.innerHTML = Help.mineHtml(await Help.mine()); UI.refreshIcons(); } catch (e) { box.innerHTML = ''; }
      return;
    }
    try {
      if (!mine) mine = Store.demo ? (Store.data.feedback || []).filter((f) => f.by_user === Store.profile.id).slice(0, 3)
        : check(await sb().from('feedback').select('id,at,kind,message,status,admin_note').eq('by_user', Store.profile.id).order('at', { ascending: false }).limit(3)) || [];
      box.innerHTML = mine.length ? `<div class="fb-mine-h muted small">ที่คุณส่งล่าสุด</div>${mine.map((f) => `<div class="fb-mine-row"><div class="fb-mine-top">${statusBadge(f.status)}<span class="muted small">${esc(fmtDate(f.at))}</span></div><div class="fb-mine-msg">${esc(f.message)}</div>${f.admin_note ? `<div class="muted small">ตอบกลับ: ${esc(f.admin_note)}</div>` : ''}</div>`).join('')}` : '';
      UI.refreshIcons();
    } catch (e) { box.innerHTML = ''; }
  }

  // an original helper owl (user, 4 Dec 2026): purple, gold glasses, headset, pointing wing, red "!" badge;
  // the parts move by CSS in styles.css (.fb-owlhead tilts, .fb-eyes blink, .fb-look looks around, .fb-wing waves, .fb-spark pops)
  const MASCOT = `<svg viewBox="0 0 64 64" width="56" height="56" aria-hidden="true">
    <ellipse cx="25" cy="58.8" rx="3.3" ry="1.9" fill="#F2A93B"/><ellipse cx="35" cy="58.8" rx="3.3" ry="1.9" fill="#F2A93B"/>
    <path d="M30 30c9 0 15.5 6.6 15.5 14.8S39 59 30 59 14.5 53 14.5 44.8 21 30 30 30z" fill="#6A3FC1"/>
    <path d="M30 37c5.6 0 9.6 4.6 9.6 10.2S35.6 57.6 30 57.6s-9.6-4.8-9.6-10.4S24.4 37 30 37z" fill="#B9A3EF"/>
    <path d="M25.5 45.2q1.5 1.4 3 0M31.5 45.2q1.5 1.4 3 0M28.5 49.6q1.5 1.4 3 0M25.5 53.6q1.5 1.2 3 0M31.5 53.6q1.5 1.2 3 0" stroke="#8F73DE" stroke-width="1.1" fill="none" stroke-linecap="round"/>
    <path d="M17.5 38.5c-4.2 3.2-5.6 9.5-3.8 15.2.4 1.3 2 1.8 3 .9 2.4-2.4 3.4-6.6 3.1-11.1-.1-2.3-.8-4.1-2.3-5z" fill="#4B2A93"/>
    <g class="fb-owlhead">
      <path d="M15 17.5L11.2 4.8c-.2-.8.7-1.4 1.3-.9l9.3 7.6z" fill="#6A3FC1"/><path d="M12.6 7.4l2.8 6.8 3.6-3z" fill="#F4C542"/>
      <path d="M45 17.5l3.8-12.7c.2-.8-.7-1.4-1.3-.9l-9.3 7.6z" fill="#6A3FC1"/><path d="M47.4 7.4l-2.8 6.8-3.6-3z" fill="#F4C542"/>
      <path d="M30 8.5c11.6 0 20 7.3 20 17.2C50 35 41.2 41 30 41S10 35 10 25.7C10 15.8 18.4 8.5 30 8.5z" fill="#6A3FC1"/>
      <path d="M30 16.2c-2.8-2.6-7.3-3.6-10.8-2.2-5.2 2.1-6.6 9.4-3 14.2 3 4 9 5.2 13.8 2.3 4.8 2.9 10.8 1.7 13.8-2.3 3.6-4.8 2.2-12.1-3-14.2-3.5-1.4-8-.4-10.8 2.2z" fill="#8E69E3"/>
      <path d="M14.6 16.2c2.6-2.9 7.2-3.9 10.6-2.3M45.4 16.2c-2.6-2.9-7.2-3.9-10.6-2.3" stroke="#F4C542" stroke-width="2" fill="none" stroke-linecap="round"/>
      <g class="fb-eyes">
        <circle cx="22.2" cy="24.8" r="6.2" fill="#fff"/><circle cx="37.8" cy="24.8" r="6.2" fill="#fff"/>
        <g class="fb-look">
          <circle cx="23" cy="25.3" r="4" fill="#6C3CE0"/><circle cx="38.6" cy="25.3" r="4" fill="#6C3CE0"/>
          <circle cx="23.3" cy="25.5" r="2.1" fill="#1B1035"/><circle cx="38.9" cy="25.5" r="2.1" fill="#1B1035"/>
          <circle cx="21.8" cy="23.7" r="1.25" fill="#fff"/><circle cx="37.4" cy="23.7" r="1.25" fill="#fff"/>
        </g>
      </g>
      <g fill="none" stroke="#E8B53A" stroke-width="1.7"><circle cx="22.2" cy="24.8" r="7.2"/><circle cx="37.8" cy="24.8" r="7.2"/><path d="M29.4 23.8q.6-.6 1.2 0"/></g>
      <path d="M27.8 31.2h4.4c.6 0 .9.6.6 1.1L30.6 36c-.3.5-1 .5-1.2 0l-2.2-3.7c-.3-.5 0-1.1.6-1.1z" fill="#F59E0B"/>
      <path d="M11.4 24.5C11.6 13.4 19.6 6.6 30 6.6s18.4 6.8 18.6 17.9" fill="none" stroke="#231D3D" stroke-width="2.6" stroke-linecap="round"/>
      <rect x="7" y="20.5" width="7" height="10.5" rx="3.2" fill="#2E2752"/><rect x="8.3" y="22.2" width="2.1" height="7" rx="1.05" fill="#5A4F96"/>
      <rect x="46" y="20.5" width="7" height="10.5" rx="3.2" fill="#2E2752"/><rect x="49.6" y="22.2" width="2.1" height="7" rx="1.05" fill="#5A4F96"/>
      <path d="M10.5 30.6c.4 4.6 4.2 7.4 10 7.2" fill="none" stroke="#231D3D" stroke-width="1.7" stroke-linecap="round"/><rect x="19.8" y="36.1" width="4.2" height="3.2" rx="1.6" fill="#231D3D"/>
    </g>
    <g class="fb-wing">
      <path d="M41.6 48.4C39.6 44.2 41.4 39.6 45.6 37.4L55.6 29.2C56.6 28.6 57.6 29.6 57 30.6L48.8 41.8C46.8 44.6 44.4 46.8 41.6 48.4z" fill="#4B2A93"/>
      <path d="M44.2 44.4L52.8 34.2" stroke="#6A3FC1" stroke-width="1.2" stroke-linecap="round"/>
    </g>
    <g class="fb-spark"><circle cx="56" cy="8.5" r="6.2" fill="#C70E14" stroke="#fff" stroke-width="1.8"/><path d="M56 5.4v3.7M56 11.4v.2" stroke="#fff" stroke-width="2" stroke-linecap="round"/></g>
  </svg>`;

  /* ---------- Settings → ข้อเสนอแนะ (admin) ---------- */
  let list = null;
  let filter = 'open';
  const html = (q = {}) => { if (q.status && (q.status in STATUS || q.status === 'open' || q.status === 'all')) filter = q.status; return `<div class="card" id="fb-admin"><div class="card-head"><h3>ข้อเสนอแนะจากผู้ใช้</h3><span class="muted small">ผู้ใช้ส่งจากปุ่มรูปกล่องข้อความมุมขวาล่างของทุกหน้า</span></div><div class="card-body">${icon('loader', 'i16')} กำลังโหลด…</div></div>`; };

  async function after() {
    try {
      list = Store.demo ? (Store.data.feedback || []) : check(await sb().from('feedback').select('*').order('at', { ascending: false }).limit(1000)) || [];
    } catch (e) { const el = document.getElementById('fb-admin'); if (el) el.querySelector('.card-body').innerHTML = `<div class="notice warn">${esc(e.message)}</div>`; return; }
    draw();
  }

  function draw() {
    const el = document.getElementById('fb-admin');
    if (!el) return;
    const n = (s) => list.filter((f) => f.status === s).length;
    const F = { open: ['ยังไม่เสร็จ', (f) => f.status === 'new' || f.status === 'planned', n('new') + n('planned')], new: ['ใหม่', (f) => f.status === 'new', n('new')], planned: ['กำลังพัฒนา', (f) => f.status === 'planned', n('planned')], done: ['ทำแล้ว', (f) => f.status === 'done', n('done')], declined: ['ยังไม่ทำ', (f) => f.status === 'declined', n('declined')], all: ['ทั้งหมด', () => true, list.length] };
    const rows = list.filter(F[filter][1]);
    el.innerHTML = `<div class="card-head"><h3>ข้อเสนอแนะจากผู้ใช้</h3><span class="muted small">ผู้ใช้ส่งจากปุ่มรูปกล่องข้อความมุมขวาล่างของทุกหน้า</span></div>
      <div class="card-body" style="border-bottom:1px solid var(--ink-200)"><div class="chips fb-kinds">${Object.entries(F).map(([k, [l, , c]]) => `<button type="button" class="chip${k === filter ? ' on' : ''}" data-fb-filter="${k}">${l} <b>${c}</b></button>`).join('')}</div></div>
      ${rows.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่</th><th>จาก</th><th>ประเภท</th><th style="min-width:260px">ข้อความ</th><th>หน้า</th><th>สถานะ</th><th><span class="sr-only">ตอบกลับ</span></th></tr></thead><tbody>
        ${rows.map((f) => `<tr><td class="small" style="white-space:nowrap">${esc(fmtDate(f.at))}<div class="muted">${esc(new Date(f.at).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }))} น.</div></td><td style="white-space:nowrap"><b>${esc(f.by_name || '-')}</b><div class="muted small">${esc((Pages.ROLES || {})[f.by_role] || f.by_role || '')}</div></td><td>${kindBadge(f.kind)}</td>
          <td class="fb-msg-cell">${esc(f.message)}${f.admin_note ? `<div class="muted small" style="margin-top:4px">ตอบกลับ: ${esc(f.admin_note)}</div>` : ''}</td><td class="small" style="white-space:nowrap">${esc(pageName(f.page))}</td>
          <td><select class="select" style="height:32px;width:auto" data-fb-status="${f.id}" aria-label="สถานะ">${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}" ${k === f.status ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
          <td><button class="btn secondary sm" type="button" data-fb-note="${f.id}">${icon('message-square-reply', 'i16')}ตอบกลับ</button></td></tr>`).join('')}
      </tbody></table></div>` : `<div class="card-body">${empty('ยังไม่มีข้อความในกลุ่มนี้', 'inbox')}</div>`}`;
    UI.refreshIcons();
    el.querySelectorAll('[data-fb-filter]').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.fbFilter; App.setRoute('#/settings?tab=feedback&status=' + filter); draw(); }));
    el.querySelectorAll('[data-fb-status]').forEach((s) => s.addEventListener('change', async () => {
      const f = list.find((x) => String(x.id) === s.dataset.fbStatus);
      try { await setStatus(f, s.value, f.admin_note); toast('เปลี่ยนสถานะแล้ว'); draw(); } catch (e) { toast('บันทึกไม่สำเร็จ: ' + e.message); s.value = f.status; }
    }));
    el.querySelectorAll('[data-fb-note]').forEach((b) => b.addEventListener('click', () => {
      const f = list.find((x) => String(x.id) === b.dataset.fbNote);
      UI.dialog({ title: 'ตอบกลับผู้ส่ง', size: 'sm', submitLabel: 'บันทึก',
        body: `<div class="field"><label>ข้อความเดิม</label><div class="notice" style="white-space:pre-wrap">${esc(f.message)}</div></div>
          <div class="field"><label for="fb-note">คำตอบ (ผู้ส่งเห็นในกล่องเสนอแนะของตัวเอง)</label><textarea class="input" id="fb-note" name="note" rows="3" maxlength="1000">${esc(f.admin_note || '')}</textarea></div>`,
        onSubmit: async (d) => { await setStatus(f, f.status, d.note); draw(); } });
    }));
  }

  async function setStatus(f, status, note) {
    if (!Store.demo) check(await sb().rpc('feedback_set', { p_id: f.id, p_status: status, p_note: note || null }));
    f.status = status; f.admin_note = (note || '').trim() || null;
  }

  /* ---------- home page number card (top row): admins count new messages, staff count their own ---------- */
  const statCard = () => !isStaff() ? '' : Store.isAdmin()
    ? Apps.stat('lightbulb', 'ข้อเสนอแนะใหม่', '–', 'ข้อ', 'blue', 'กำลังโหลด…', '#/settings?tab=feedback&status=new').replace('class="card stat', 'id="fb-stat" class="card stat')
    : Apps.stat('lightbulb', 'ข้อเสนอแนะของฉัน', '–', 'ข้อ', 'blue', 'กดตัวการ์ตูนมุมขวาล่างเพื่อส่ง', '#/?fb=mine&go=fb-home').replace('class="card stat', 'id="fb-stat" class="card stat');
  function fillStat(rows, admin) {
    const el = document.getElementById('fb-stat');
    if (!el) return;
    const n = (s) => rows.filter((f) => f.status === s).length;
    const val = el.querySelector('.val');
    const tn = [...val.childNodes].find((x) => x.nodeType === 3);
    if (tn) tn.nodeValue = String(admin ? n('new') : rows.length);
    const hint = el.querySelector('.hint');
    if (hint) hint.textContent = admin ? `กำลังพัฒนา ${n('planned')} · ทำแล้ว ${n('done')}` : (rows.length ? `ทำแล้ว ${n('done')} · กำลังพัฒนา ${n('planned')}` : 'กดตัวการ์ตูนมุมขวาล่างเพื่อส่ง');
  }

  /* ---------- home page card: admins see the latest open messages from everyone, staff see their own ---------- */
  const homeCard = () => isStaff() ? `<div class="card" id="fb-home"><div class="card-head"><h3>${Store.isAdmin() ? 'ข้อเสนอแนะจากผู้ใช้' : 'ข้อเสนอแนะของฉัน'}</h3></div><div class="card-body muted small">${icon('loader', 'i16')} กำลังโหลด…</div></div>` : '';
  async function homeAfter() {
    const el = document.getElementById('fb-home');
    if (!el) return;
    const admin = Store.isAdmin();
    let rows;
    try {
      rows = Store.demo ? (Store.data.feedback || []).filter((f) => admin || f.by_user === Store.profile.id)
        : check(await (admin ? sb().from('feedback').select('id,at,by_name,by_role,kind,message,page,status,admin_note').order('at', { ascending: false }).limit(1000)
          : sb().from('feedback').select('id,at,kind,message,status,admin_note').eq('by_user', Store.profile.id).order('at', { ascending: false }).limit(50))) || [];
    } catch (e) { el.querySelector('.card-body').textContent = 'โหลดไม่สำเร็จ: ' + e.message; return; }
    if (!document.body.contains(el)) return;
    fillStat(rows, admin);
    const n = (s) => rows.filter((f) => f.status === s).length;
    const link = (s) => admin ? `#/settings?tab=feedback&status=${s}` : '';
    const chip = (s, l, cls) => admin ? `<a class="chip" href="${link(s)}"><span class="badge ${cls}">${n(s)}</span>${l}</a>` : `<span class="chip" style="cursor:default"><span class="badge ${cls}">${n(s)}</span>${l}</span>`;
    const shown = admin ? rows.filter((f) => f.status === 'new' || f.status === 'planned').slice(0, 5) : rows.slice(0, 4);
    const send = `<button class="btn secondary sm" type="button" data-fb-open>${icon('message-square-plus', 'i16')}ส่งข้อเสนอแนะ</button>`;
    el.innerHTML = `<div class="card-head"><h3>${admin ? 'ข้อเสนอแนะจากผู้ใช้' : 'ข้อเสนอแนะของฉัน'}</h3>${admin ? `<a class="small" href="#/settings?tab=feedback&status=all">ดูทั้งหมด ${rows.length} รายการ</a>` : send}</div>
      <div class="card-body" style="border-bottom:1px solid var(--ink-200)"><div class="chips">${chip('new', 'ใหม่', 'b-warning')}${chip('planned', 'กำลังพัฒนา', 'b-info')}${chip('done', 'ทำแล้ว', 'b-success')}${admin ? '' : chip('declined', 'ยังไม่ทำ', 'b-neutral')}</div></div>
      ${shown.length ? `<div class="list">${shown.map((f) => `<${admin ? `a href="${link(f.status)}"` : 'div'} class="list-row fb-home-row"><span class="ic-kind">${icon((KINDS[f.kind] || KINDS.other)[1], 'i16')}</span><div class="grow"><div class="t fb-home-msg">${esc(f.message)}</div>
          <div class="s">${admin ? esc(f.by_name || '-') + ' · ' : ''}${esc((KINDS[f.kind] || KINDS.other)[0])} · ${esc(pageName(f.page))} · ${esc(fmtDate(f.at))}${f.admin_note ? ' · ตอบกลับ: ' + esc(f.admin_note) : ''}</div></div>${statusBadge(f.status)}</${admin ? 'a' : 'div'}>`).join('')}</div>`
        : `<div class="card-body">${empty(admin ? 'ไม่มีข้อเสนอแนะที่ค้างอยู่' : 'ยังไม่ได้ส่งข้อเสนอแนะ — กดตัวการ์ตูนมุมขวาล่าง หรือปุ่ม "ส่งข้อเสนอแนะ"', 'inbox')}</div>`}`;
    UI.refreshIcons();
    const b = el.querySelector('[data-fb-open]');
    if (b) b.addEventListener('click', () => openBox());
  }

  window.Feedback = { mount, html, after, homeCard, homeAfter, statCard, KINDS, STATUS };
})();
