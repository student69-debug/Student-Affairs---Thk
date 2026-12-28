/* Shell + router + global actions + sign-in */
(function () {
  const { icon, esc } = UI;

  function navHTML(path) {
    const is = (p) => (p === '' ? path === '' : path === p || path.startsWith(p + '/'));
    const link = (href, ic, label, active, extra = '') => `<a href="#/${href}" class="${active ? 'active' : ''} ${extra}">${icon(ic)}<span>${esc(label)}</span>${extra.includes('locked') ? `<span class="lock">${icon('lock', 'i16')}</span>` : ''}</a>`;
    const admin = Store.isAdmin();
    // ทะเบียนนักเรียน: admins and grade heads (own grades) · ทะเบียนครู: admins only
    const reg = admin || ['grade_head', 'executive'].includes(Store.user().role);
    return `
      <a href="../TK-Life/" class="nav-hub">${icon('arrow-left')}<span>กลับไปหน้าเลือกฝ่าย</span></a>
      ${link('', 'layout-dashboard', 'หน้าแรก', is(''))}
      ${link('search', 'search', 'ค้นหานักเรียน', is('search') || is('student'))}
      ${reg ? link('registry', 'database', 'ทะเบียนนักเรียน', is('registry')) : ''}
      ${admin ? link('teachers', 'contact-round', 'ทะเบียนครู', is('teachers')) : ''}
      ${window.Sb && Sb.on() ? link('sb', 'file-text', 'งานสารบรรณ' + (Sb.me.waiting ? ` (${Sb.me.waiting})` : ''), is('sb')) : ''}
      <div class="nav-label">แอปพลิเคชัน</div>
      ${Apps.enabled().map((a) => link('apps/' + a.id, a.icon, a.name, is('apps/' + a.id), 'sub')).join('')}
      ${!admin && window.InfoReport && InfoReport.allowed() ? `<div class="nav-label">รายงาน</div>${link('reports', 'file-bar-chart', 'รายงานสารสนเทศ', is('reports'))}` : ''}
      ${admin ? `<div class="nav-label">ระบบ</div>
      ${link('reports', 'file-bar-chart', 'รายงาน', is('reports'))}
      ${link('settings', 'settings', 'ตั้งค่า', is('settings'))}` : ''}`;
  }

  /* ---- reminders: leave requests waiting on this person (badge on the menu, a line on the home page, a toast when a new one arrives) ---- */
  let remindSeen = null, remindTimer = null, leaveSig = '';
  // any change in the leave list (new request, status, out / back time): the open leave page redraws (user, 27 Nov 2026)
  const leaveSigNow = () => ((Store.data && Store.data.leave) || []).map((x) => [x.id, x.status, x.outAt, x.backAt, (x.photos || []).length].join(':')).join('|');
  function leaveBadge() {
    const a = document.querySelector('#nav a[href="#/apps/leave"]');
    if (!a || !window.LeaveApp) return;
    const n = Store.s.apps.leave === false || !Store.appOk('leave') ? 0 : LeaveApp.forMe().length;
    // phones: the menu is behind the ☰ button, so the button gets a red dot too
    document.querySelectorAll('.menu-btn').forEach((m) => m.classList.toggle('has-badge', n > 0));
    let b = a.querySelector('.nav-badge');
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'nav-badge'; a.appendChild(b); }
    b.textContent = n > 99 ? '99+' : String(n);
    b.setAttribute('aria-label', `รอคุณ ${n} รายการ`);
  }
  // ปค.03 inquiries waiting on this person: red count on the behaviour menu (27 Nov 2026)
  let inqSeen = null;
  const inqOn = () => window.Inquiry && Store.s.apps.behavior !== false && Store.appOk('behavior');
  // ปค.04 (4 Dec 2026): students' รายงานตัว / บำเพ็ญประโยชน์ photos waiting on a grade head / admin
  const pk04Mine = () => (window.Pk04 && ['admin', 'grade_head'].includes((Store.user() || {}).role) ? Pk04.forMe() : []);
  function inqBadge() {
    const a = document.querySelector('#nav a[href="#/apps/behavior"]');
    if (!a) return;
    const n = inqOn() ? Inquiry.forMe().length + pk04Mine().length : 0;
    let b = a.querySelector('.nav-badge');
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('span'); b.className = 'nav-badge'; a.appendChild(b); }
    b.textContent = n > 99 ? '99+' : String(n);
    b.setAttribute('aria-label', `บันทึกการสอบสวนรอคุณ ${n} รายการ`);
    document.querySelectorAll('.menu-btn').forEach((m) => m.classList.add('has-badge'));
  }
  async function checkInquiries(first) {
    if (!inqOn() || document.hidden) return;
    try { await Inquiry.load(); if (window.Pk04 && ['admin', 'grade_head'].includes((Store.user() || {}).role)) await Pk04.loadWaiting(); } catch (e) { return; }
    const ids = Inquiry.forMe().map((x) => x.id + ':' + x.status).concat(pk04Mine().map((t) => 'pk:' + t.id));
    const fresh = inqSeen && !first ? ids.filter((k) => !inqSeen.has(k)) : [];
    inqSeen = new Set(ids);
    inqBadge();
    Bell.update();
    if (fresh.length) UI.toast(`งานพฤติกรรมรอคุณ ${fresh.length} รายการใหม่ (ปค.03 / รายงานตัว ปค.04) · กดกระดิ่งมุมขวาบน`, 'info');
    const typing = document.activeElement && document.activeElement.closest('#content') && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
    if ((first || fresh.length) && !typing && !document.getElementById('dialog-root').innerHTML && /^#\/?(\?|$)/.test(curHash())) render();
  }
  /* ---- the bell in the top bar (user, 29 Nov 2026: "อยากให้มีรูปกระดิ่งแจ้งเตือนด้วย"): everything waiting on this person in one place ---- */
  const cctvOn = () => window.CctvApp && Store.s.apps.cctv !== false && Store.appOk('cctv');
  let cctvSeen = null;
  const pollOn = () => window.PollApp && Store.s.apps.poll !== false && Store.appOk('poll');
  const flagOn = () => window.FlagApp && Store.s.apps.flag !== false && Store.appOk('flag');
  const lostOn = () => window.LostApp && Store.s.apps.lost !== false && Store.appOk('lost') && LostApp.staff();
  let lostSeen = null;
  const certOn = () => window.CertApp && Store.s.apps.cert !== false && Store.appOk('cert') && CertApp.staff();
  let certSeen = null;
  function bellItems() {
    const out = [];
    if (cctvOn()) {
      const f = CctvApp.forMe().length, u = CctvApp.unseen();
      if (f) out.push(['cctv', `คำร้องขอภาพวงจรปิดรอคุณตรวจสอบ ${f} รายการ`, '#/apps/cctv?tab=review', f]);
      u.forEach((x) => out.push([x.status === 'approved' ? 'image' : 'image-off', x.status === 'approved' ? `ได้รับภาพวงจรปิดแล้ว · คำร้องวันที่ ${UI.fmtDate(x.req_date)}` : `ไม่พบภาพวงจรปิด · คำร้องวันที่ ${UI.fmtDate(x.req_date)}`, '#/apps/cctv?tab=mine', 1]));
      const c = CctvApp.toConfirm().length;
      if (c) out.push(['badge-check', `ภาพวงจรปิดรอคุณยืนยัน ${c} รายการ (ตรงไหม?)`, '#/apps/cctv?tab=mine', c]);
    }
    if (lostOn()) { // ของหายได้คืน (4 Dec 2026): items handed in waiting for the teacher, owners waiting to collect
      const s = LostApp.forMe().filter((x) => x.status === 'submitted').length, c = LostApp.forMe().filter((x) => x.status === 'claimed').length;
      if (s) out.push(['inbox', `นักเรียนนำของที่เก็บได้มาส่ง รอคุณรับของ ${s} ชิ้น`, '#/apps/lost?tab=receive', s]);
      if (c) out.push(['hand', `นักเรียนขอรับของคืน ${c} ชิ้น`, '#/apps/lost?tab=claims', c]);
    }
    if (certOn()) { // ใบรับรองความประพฤติ ปค.13 (15 Dec 2026): photos to take in, signatures waiting on me, certificates to print
      const m = CertApp.forMe(), n = (...st) => m.filter((x) => st.includes(x.status)).length;
      const s = n('submitted'), g = n('accepted', 'affairs', 'deputy'), p = n('issued');
      if (s) out.push(['file-badge', `คำร้องขอใบรับรองความประพฤติรอรับรูป / รับคำร้อง ${s} คำร้อง`, '#/apps/cert?tab=new', s]);
      if (g) out.push(['signature', `ปค.13 รอคุณลงนาม ${g} คำร้อง`, '#/apps/cert?tab=work', g]);
      if (p) out.push(['printer', `ปค.13 อนุญาตแล้ว รอพิมพ์เสนอ ผอ. ${p} คำร้อง`, '#/apps/cert?tab=work', p]);
    }
    if (window.LeaveApp && Store.s.apps.leave !== false && Store.appOk('leave')) { const n = LeaveApp.forMe().length; if (n) out.push(['door-open', `คำขอออกนอกโรงเรียนรอคุณ ${n} รายการ`, '#/apps/leave?tab=list&who=me', n]); }
    if (window.DisciplineApp && Store.s.apps.discipline !== false && Store.appOk('discipline')) { const n = DisciplineApp.forMe().length; if (n) out.push(['shirt', `ผลตรวจระเบียบวินัยรอคุณตรวจสอบ ${n} ห้อง`, '#/apps/discipline?tab=review', n]); }
    if (inqOn()) { const n = Inquiry.forMe().length; if (n) out.push(['file-pen-line', `บันทึกการสอบสวน (ปค.03) รอคุณ ${n} รายการ`, '#/apps/behavior?tab=inquiry', n]); }
    if (inqOn()) { const n = pk04Mine().length; if (n) out.push(['calendar-check', `นักเรียนส่งรายงานตัว / บำเพ็ญประโยชน์ รออนุมัติ ${n} รายการ`, '#/apps/behavior?tab=adjust', n]); }
    // every app that has something waiting on this person adds a line here (user, 29 Nov 2026: "แอปไหนที่ต้องการแจ้งเตือน ให้แจ้งเตือนทุกแอป")
    const on = (a) => Store.s.apps[a] !== false && Store.appOk(a);
    if (on('counsel') && window.CounselApp && CounselApp.apptDue) { const n = CounselApp.apptDue().length; if (n) out.push(['calendar-clock', `นัดให้คำปรึกษาวันนี้ / เลยนัด ${n} เคส`, '#/apps/counsel', n]); }
    if (on('care') && window.HomeMap) { const due = HomeMap.followDue(); if (due.length) out.push(['clipboard-check', `ติดตามผลหลังเยี่ยมบ้านถึงกำหนด ${due.length} คน`, `#/apps/care?tab=visit&vroom=${due[0].s.grade}/${due[0].s.room}`, due.length]); }
    if (on('nurse') && (Store.profile.apps || {}).nurse_staff === true) {
      const t = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
      const n = (Store.data.nurseFollow || []).filter((f) => f.status === 'scheduled' && String(f.at).slice(0, 10) <= t).length;
      if (n) out.push(['stethoscope', `นัดติดตามห้องพยาบาลถึงวันนัด ${n} คน`, '#/apps/nurse?tab=follow&fs=due', n]);
    }
    if (on('nurse') && Apps.get('nurse')) { const n = Apps.get('nurse').pendingAck().length; if (n) out.push(['signature', `ห้องพยาบาล: รอคุณรับทราบ (กลับบ้าน / ส่ง รพ.) ${n} คน`, '#/apps/nurse?tab=ack', n]); }
    if (flagOn()) { const gs = FlagApp.forMe(); if (gs.length) out.push(['flag', `ยังไม่ได้เช็คชื่อครูหน้าเสาธงวันนี้ ${gs.map((g) => 'ม.' + g).join(', ')}`, `#/apps/flag?tab=check&g=${gs[0]}`, gs.length]); const n = FlagApp.toJudge(); if (n) out.push(['file-pen-line', `คำร้องหน้าเสาธงรอพิจารณา ${n} รายการ`, '#/apps/flag?tab=appeal', n]); }
    if (window.Sb && Sb.on() && Sb.me.waiting) out.push(['file-text', `งานสารบรรณ: รอธุรการกลางดำเนินการ ${Sb.me.waiting} เรื่อง`, '#/sb/queue', Sb.me.waiting]);
    if (pollOn()) { const n = PollApp.forMe().length; if (n) out.push(['clipboard-list', `แบบสำรวจรอคุณตอบ ${n} ห้อง`, '#/apps/poll', n]); }
    if (Store.isAdmin()) { const n = (Store.data.users || []).filter((u) => u.role === 'pending').length; if (n) out.push(['user-plus', `ครูสมัครใหม่รออนุมัติ ${n} คน`, '#/teachers?role=pending', n]); }
    return out;
  }
  // inbox (user, 30 Nov 2026: a push arrived but the bell was empty): every notification this person received, 30 days
  let notices = [], noticeIds = null;
  let lostNews = false, cctvNews = false, inqNews = false, pollNews = false, flagNews = false, certNews = false;
  async function checkNotices(first) {
    if (!first && document.hidden) return;
    let l; try { l = await Store.notices(); } catch (e) { return; }
    const fresh = noticeIds && !first ? l.filter((x) => !x.read_at && !noticeIds.has(x.id)) : [];
    noticeIds = new Set(l.map((x) => x.id));
    notices = l;
    if (fresh.some((x) => x.tag === 'signup') && Store.isAdmin()) await Store.refresh('users').catch(() => {});
    if (fresh.some((x) => /^poll/.test(x.tag || ''))) pollNews = true;
    if (fresh.some((x) => /^flag-/.test(x.tag || ''))) { flagNews = true; if (window.FlagApp) FlagApp.stale(); } // a check saved / a คำร้อง sent or decided: the app reads again
    if (fresh.some((x) => x.tag === 'lost-new' || x.tag === 'lost-claim')) lostNews = true; // ของหายได้คืน: read the waiting items on the next check
    if (window.Sb && fresh.some((x) => x.tag === 'sb')) Sb.onNotice(); // งานสารบรรณ: a letter routed to this department / a number issued
    if (fresh.some((x) => /^cert-/.test(x.tag || ''))) certNews = true; // a new ปค.13 request
    if (fresh.some((x) => /^cctv/.test(x.tag || ''))) cctvNews = true; // คำร้องขอภาพวงจรปิด (new request / answer / send-back)
    if (fresh.some((x) => /^(inquiry|pk04)/.test(x.tag || ''))) inqNews = true; // ปค.03 step waiting on this person
    if (fresh.some((x) => /^nurse-(in|class)$/.test(x.tag || '')) && Store.data.nurseNow) await Store.refresh('nurseNow').catch(() => {}); // a student just came in: the resting board follows
    if (fresh.some((x) => /^discipline-/.test(x.tag)) && Store.data.discipline) await Store.refresh('discipline').catch(() => {}); // a check sent / confirmed: the bell and the list follow
    Bell.update();
    if (fresh.length) UI.toast(`${fresh[0].title}${fresh.length > 1 ? ` และอีก ${fresh.length - 1} รายการ` : ''} · กดกระดิ่งมุมขวาบน`, 'info');
    return fresh.length > 0;
  }
  const ago = (t) => { const m = Math.round((Date.now() - new Date(t)) / 6e4); return m < 1 ? 'เมื่อสักครู่' : m < 60 ? m + ' นาทีที่แล้ว' : m < 1440 ? Math.floor(m / 60) + ' ชั่วโมงที่แล้ว' : UI.fmtDate(t); };
  // opening the bell clears the red number (user, 4 Dec 2026: "กดเข้าไปดูแล้วกระดิ่งต้องหาย"): the waiting lines stay in the list,
  // but count again only when a line grows past what was seen. A line that dropped to 0 keeps its mark: new work also sends a notice
  const seenKey = () => 'bell-seen:' + ((Store.profile || {}).id || '');
  const taskTotals = (items) => items.reduce((m, x) => { m[x[0] + x[2]] = (m[x[0] + x[2]] || 0) + x[3]; return m; }, {});
  const taskSeenGet = () => { try { return JSON.parse(localStorage.getItem(seenKey())) || {}; } catch (e) { return {}; } };
  const taskSeenSet = (items) => { try { localStorage.setItem(seenKey(), JSON.stringify(taskTotals(items))); } catch (e) { /* storage blocked */ } };
  function taskCount(items) {
    const cur = taskTotals(items), seen = taskSeenGet();
    let n = 0, low = false;
    Object.keys(cur).forEach((k) => { const s = seen[k] || 0; n += Math.max(0, cur[k] - s); if (cur[k] < s) { seen[k] = cur[k]; low = true; } });
    if (low) try { localStorage.setItem(seenKey(), JSON.stringify(seen)); } catch (e) { /* storage blocked */ }
    return n;
  }
  // ล้างการแจ้งเตือน (user, 11 Dec 2026): notices_clear deletes the person's own notices on the server = every device;
  // until that function is installed the button falls back to hiding them on this device (localStorage)
  const clearKey = () => 'bell-cleared:' + ((Store.profile || {}).id || '');
  const clearedAt = () => { try { return localStorage.getItem(clearKey()) || ''; } catch (e) { return ''; } };
  const shown = () => { const c = clearedAt(); return c ? notices.filter((x) => String(x.at) > c) : notices; };
  const dropNotices = (before) => { notices = notices.filter((x) => String(x.at) > before); };
  const Bell = window.Bell = {
    load: (first) => checkNotices(first),
    update() {
      const b = document.querySelector('.topbar .bell-btn');
      if (!b) return;
      const n = taskCount(bellItems()) + shown().filter((x) => !x.read_at && !x.seen).length;
      b.hidden = !Store.data;
      b.querySelector('.bell-n').textContent = n > 99 ? '99+' : n ? String(n) : '';
      if (window.Push && Store.data) Push.badge(n); // same number on the home-screen icon
      b.setAttribute('aria-label', n ? `การแจ้งเตือน ${n} รายการ` : 'การแจ้งเตือน');
      // phones: the same number on the bottom bar, and the waiting-task total on the home hero card
      document.querySelectorAll('.tb-bell .bell-n').forEach((x) => { x.textContent = b.querySelector('.bell-n').textContent; });
      document.querySelectorAll('.tb-bell').forEach((x) => x.setAttribute('aria-label', b.getAttribute('aria-label')));
      // the hero card shows the same new count as the bell (user, 11 Dec 2026: "เข้าไปอ่านแล้วควรจะหาย"); work still open is named under it
      const wait = bellItems().reduce((a, x) => a + (Number(x[3]) || 0), 0);
      document.querySelectorAll('[data-m-tasks]').forEach((x) => { x.textContent = n.toLocaleString(); });
      document.querySelectorAll('[data-m-tasks-t]').forEach((x) => { x.textContent = n ? 'กดเพื่อดูรายการใหม่' : wait ? `อ่านแล้วทั้งหมด · งานที่ยังค้างอยู่ ${wait.toLocaleString()} รายการ` : 'ไม่มีรายการใหม่'; });
      const box = document.getElementById('bell-box');
      if (box && !box.hidden) Bell.fill();
    },
    fill() {
      const box = document.getElementById('bell-box'), items = bellItems(), notices = shown();
      const href = (u) => (/^#\//.test(u || '') ? u : '#/'); // only routes of this site
      box.innerHTML = `<div class="bell-head"><span>การแจ้งเตือน</span>${notices.length ? '<button type="button" class="btn ghost sm" data-bell-clear>ล้างการแจ้งเตือน</button>' : ''}</div><div class="bell-list">${items.length ? `<div class="bell-sub">รอคุณดำเนินการ</div>${items.map(([ic, t, h]) => `<a class="bell-item" href="${esc(h)}">${icon(ic, 'i16')}<span>${esc(t)}</span></a>`).join('')}` : ''}
        ${notices.length ? `<div class="bell-sub">ที่ได้รับล่าสุด (30 วัน)</div>${notices.map((x) => `<a class="bell-item${x.read_at ? '' : ' unread'}" href="${esc(href(x.url))}">${icon('bell', 'i16')}<span><b>${esc(x.title)}</b>${x.body ? `<br><span class="muted small">${esc(x.body)}</span>` : ''}<br><span class="muted small">${esc(ago(x.at))}</span></span></a>`).join('')}` : ''}
        ${!items.length && !notices.length ? '<div class="bell-empty muted small">ยังไม่มีการแจ้งเตือน</div>' : ''}</div>`;
      const cb = box.querySelector('[data-bell-clear]');
      if (cb) cb.onclick = async (e) => {
        e.stopPropagation();
        const before = String(notices[0].at);
        cb.disabled = true;
        let r;
        try { r = await Store.noticesClear(before); } catch (err) { cb.disabled = false; UI.toast('ล้างการแจ้งเตือนไม่สำเร็จ: ' + err.message, 'error'); return; }
        if (r === null) { try { localStorage.setItem(clearKey(), before); } catch (err) { /* storage blocked */ } }
        else dropNotices(before);
        Bell.fill(); Bell.update();
        UI.toast('ล้างการแจ้งเตือนแล้ว (งานที่ยังรอคุณยังอยู่จนกว่าจะทำเสร็จ)', 'success');
      };
      UI.refreshIcons();
    },
    toggle(force) {
      const box = document.getElementById('bell-box');
      box.hidden = force === undefined ? !box.hidden : !force;
      if (!box.hidden) {
        Bell.fill();
        // opening the bell marks them read (the bold stays until the next look)
        taskSeenSet(bellItems()); Bell.update();
        if (notices.some((x) => !x.read_at && !x.seen)) Store.noticesSeen().then(() => { notices.forEach((x) => { x.seen = true; }); Bell.update(); }).catch(() => {});
      }
    },
  };
  document.addEventListener('click', (e) => { const box = document.getElementById('bell-box'); if (box && !box.hidden && !e.target.closest('.bell-wrap, .tb-bell, [data-m-bell]')) box.hidden = true; if (e.target.closest && e.target.closest('.bell-item')) Bell.toggle(false); });
  async function checkLost(first) {
    if (!lostOn() || document.hidden) return;
    const onPage = /^#\/apps\/lost/.test(curHash());
    try { await (onPage ? LostApp.load() : LostApp.loadWaiting()); } catch (e) { return; }
    const ids = LostApp.forMe().map((x) => x.id + ':' + x.status);
    const fresh = lostSeen && !first ? ids.filter((k) => !lostSeen.has(k)) : [];
    lostSeen = new Set(ids);
    Bell.update();
    if (fresh.length) UI.toast(`ของหายได้คืน: มีรายการใหม่ ${fresh.length} รายการ · กดกระดิ่งมุมขวาบน`, 'info');
    if (fresh.length && onPage && !document.getElementById('dialog-root').innerHTML) render();
  }
  async function checkCert(first) {
    if (!certOn() || document.hidden) return;
    try { await CertApp.load(); } catch (e) { return; } // small table (one row per request): the whole list, no light version needed
    const ids = CertApp.forMe().map((x) => x.id + ':' + x.status);
    const fresh = certSeen && !first ? ids.filter((k) => !certSeen.has(k)) : [];
    certSeen = new Set(ids);
    Bell.update();
    if (fresh.length) UI.toast(`ใบรับรองความประพฤติ: มีคำร้องใหม่ ${fresh.length} รายการ · กดกระดิ่งมุมขวาบน`, 'info');
    if (fresh.length && /^#\/apps\/cert/.test(curHash()) && !document.getElementById('dialog-root').innerHTML) render();
  }
  // เมนูสำรวจ: the list decides whether the menu shows; re-read on its notice, on its page or every 15 minutes
  // กิจกรรมหน้าเสาธง: grade heads' "not checked today" line; one tiny read (grades of today) at start, on a flag notice, every 15 minutes
  async function checkFlag() {
    if (!flagOn() || document.hidden) return;
    try { await FlagApp.loadToday(); } catch (e) { return; }
    Bell.update();
  }
  async function checkPoll() {
    if (!pollOn() || document.hidden) return;
    const before = PollApp.show() + ':' + PollApp.forMe().length;
    try { await PollApp.load(); } catch (e) { return; }
    Bell.update();
    if (before !== PollApp.show() + ':' + PollApp.forMe().length && !document.getElementById('dialog-root').innerHTML) render();
  }
  async function checkCctv(first) {
    if (!cctvOn() || document.hidden) return;
    try { await CctvApp.load(); } catch (e) { return; }
    const ids = CctvApp.forMe().map((x) => x.id).concat(CctvApp.unseen().map((x) => x.id + ':' + x.status));
    const fresh = cctvSeen && !first ? ids.filter((k) => !cctvSeen.has(k)) : [];
    cctvSeen = new Set(ids);
    Bell.update();
    if (fresh.length) UI.toast(`มีการแจ้งเตือนคำร้องขอภาพวงจรปิด ${fresh.length} รายการใหม่ · กดกระดิ่งมุมขวาบน`, 'info');
  }
  // online teachers (admin card on the home page + ทะเบียนครู): fetched on those pages and refreshed every minute
  async function checkOnline(force) {
    if (!Store.isAdmin() || document.hidden) return;
    const onPage = /^#\/?(\?|$)|^#\/teachers/.test(curHash());
    if (!onPage && !force) return;
    const sig = () => (Store.online ? [...Store.online.keys()].sort().join() : '') + '|' + JSON.stringify(Store.studentsOnline);
    const before = Store.online ? sig() : null;
    try { await Store.loadOnline(); } catch (e) { return; }
    const now = sig();
    const typing = document.activeElement && document.activeElement.closest('#content') && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
    if (before !== now && onPage && !typing && !document.getElementById('dialog-root').innerHTML) render();
  }
  let tick = 0;
  async function checkReminders(force) {
    if (document.hidden) return; // perf (2 Dec 2026): a hidden tab sends nothing; visibilitychange runs a check on return
    Store.activityPing(); // once a Bangkok day: a tab left open overnight counts the next day too
    Store.presencePing();
    checkOnline(false);
    // perf (2 Dec 2026): the inbox is read every minute (1 request); the leave / ปค.03 / CCTV lists are re-read
    // only when a new notification arrived, on their own page or home, or every 5 minutes (was 3 extra requests every minute)
    const news = await checkNotices(false);
    tick++; // every minute, also when a notice arrived (the 5 / 15-minute fallbacks below count real minutes)
    const h = curHash(), due = force === true || news || tick % 5 === 0;
    // perf (4 Dec 2026): ปค.03 and CCTV lists only on their own notice, their page, a return to the tab or every 15 minutes
    // (someone else finishing a step sends no notice to this person, so the bell may lag up to 15 minutes)
    if (force === true || inqNews || tick % 15 === 0 || /^#\/apps\/behavior/.test(h)) { inqNews = false; checkInquiries(false); }
    if (force === true || cctvNews || tick % 15 === 0 || /^#\/apps\/cctv/.test(h)) { cctvNews = false; checkCctv(false); }
    // perf (4 Dec 2026): ของหายได้คืน only on its own notice (new item / claim), on its page, on return to the tab,
    // or every 15 minutes (another teacher may have handled an item: no notice for that)
    if (force === true || lostNews || tick % 15 === 0 || /^#\/apps\/lost/.test(h)) { lostNews = false; checkLost(false); }
    if (force === true || pollNews || tick % 15 === 0 || /^#\/apps\/poll/.test(h)) { pollNews = false; checkPoll(); }
    if (force === true || certNews || tick % 15 === 0 || /^#\/apps\/cert/.test(h)) { certNews = false; checkCert(false); }
    if (force === true || flagNews || tick % 15 === 0) { flagNews = false; checkFlag(); }
    if (!(due || /^#\/(apps\/leave)?(\?|$)/.test(h))) return;
    if (!window.LeaveApp || Store.s.apps.leave === false || !Store.appOk('leave')) return;
    try { await Store.refresh('leave'); } catch (e) { return; }
    const ids = LeaveApp.forMe().map((x) => x.id + ':' + x.status);
    const fresh = remindSeen ? ids.filter((k) => !remindSeen.has(k)) : [];
    remindSeen = new Set(ids);
    leaveBadge();
    const sig = leaveSigNow(), changed = sig !== leaveSig;
    leaveSig = sig;
    if (fresh.length) UI.toast(`มีคำขอออกนอกโรงเรียนรอคุณ ${fresh.length} รายการใหม่ · เปิดเมนู "ขออนุญาตออกนอกโรงเรียน"`, 'info');
    // redraw the home / leave page only when nothing is being typed (no dialog open, no field of the page in use)
    const typing = document.activeElement && document.activeElement.closest('#content') && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName);
    if ((fresh.length || changed) && !typing && !document.getElementById('dialog-root').innerHTML && /^#\/(apps\/leave)?(\?|$)/.test(curHash())) render();
  }
  function startReminders() {
    remindSeen = new Set((window.LeaveApp ? LeaveApp.forMe() : []).map((x) => x.id + ':' + x.status));
    leaveSig = leaveSigNow();
    leaveBadge();
    checkInquiries(true);
    checkCctv(true);
    checkLost(true);
    checkCert(true);
    checkPoll();
    checkFlag();
    checkNotices(true);
    clearInterval(remindTimer);
    remindTimer = setInterval(checkReminders, 60000);
    Store.activityPing();
    Store.presencePing();
    checkOnline(true);
    if (!startReminders.on) { startReminders.on = true; document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(true); }); /* back on the tab: everything once */ }
  }

  /* clean address bar (user, 29 Nov 2026: "ล็อกลิงก์ที่แสดงบนแท็บ ให้แสดงแค่ลิงก์หลัก"): links and code still navigate with #/…,
     then the page moves that route into history.state (back / forward keep working) and sessionStorage (a reload stays on
     the same page) and puts the bare main address back in the bar. App.hash() = the current route for every reader. */
  let curRoute = location.hash && location.hash !== '#' ? location.hash : (sessionStorage.getItem('sa-route') || '#/');
  const bare = () => location.pathname + location.search;
  /* a teacher's request, 25 Dec 2026: an installed app has no browser back button. Opening a student remembers the page (and scroll) it was
     opened from; ย้อนกลับ in the top bar returns there, past any tabs of the student page. */
  const isStu = (h) => /^#\/student\//.test(h);
  let backTo = null, backNow = null;
  try { backTo = JSON.parse(sessionStorage.getItem('sa-back') || 'null'); } catch (e) { /* private mode */ }
  function rememberBack(next) {
    if (!isStu(next) || isStu(curRoute)) return;
    backTo = { h: curRoute, y: window.scrollY };
    try { sessionStorage.setItem('sa-back', JSON.stringify(backTo)); } catch (e) { /* */ }
  }
  function hideHash() {
    if (!location.hash || location.hash === '#') {
      // the first page of the tab (opened without #/…) also gets its route, so coming back to it works
      if (!history.state || !history.state.route) history.replaceState({ route: curRoute }, '', bare());
      return;
    }
    if (/access_token|type=recovery|error_description/.test(location.hash)) return; // sign-in links: Supabase reads these itself
    rememberBack(location.hash);
    curRoute = location.hash;
    try { sessionStorage.setItem('sa-route', curRoute); } catch (e) { /* private mode */ }
    history.replaceState({ route: curRoute }, '', bare());
  }
  // a filter changed on the page: remember it as the route without drawing again
  /* user, 16 Dec 2026 ("ทำให้หน้าแอปอื่นจำตัวเลือกด้วย"): every list toolbar (.toolbar in #content) remembers its choices for the
     current route in this tab (sessionStorage sa-filters), so a redraw after an action or a reload keeps them; the side menu opens a page fresh,
     sign-out / closing the tab forgets them. Restored in page order with an input event each, so dependent selects (grade → room) follow. */
  const Filters = (() => {
    const KEY = 'sa-filters';
    let map; try { map = JSON.parse(sessionStorage.getItem(KEY) || '{}') || {}; } catch (e) { map = {}; }
    const put = () => { try { sessionStorage.setItem(KEY, JSON.stringify(map)); } catch (e) { /* full / private mode */ } };
    const ok = (el) => el && el.id && el.closest('#content .toolbar, #content [data-keep]') && !el.closest('.dialog') && !['file', 'password', 'checkbox', 'radio'].includes(el.type);
    return {
      save(el) { if (!ok(el)) return; const k = App.hash(); (map[k] = map[k] || {})[el.id] = el.value; put(); },
      forget(href) { if (map[href]) { delete map[href]; put(); } if (href.startsWith('#/apps/discipline')) try { sessionStorage.removeItem('sa-dc-month'); } catch (e) { /* */ } },
      clear() { map = {}; try { sessionStorage.removeItem(KEY); } catch (e) { /* */ } },
      restore(root) {
        const saved = map[App.hash()]; if (!saved) return;
        root.querySelectorAll(':is(.toolbar, [data-keep]) :is(input, select, textarea)[id]').forEach((el) => {
          if (!ok(el) || !(el.id in saved) || el.value === saved[el.id]) return;
          el.value = saved[el.id];
          if (el.value === saved[el.id]) el.dispatchEvent(new Event('input', { bubbles: true }));
        });
      },
    };
  })();
  function setRoute(h) {
    curRoute = h;
    try { sessionStorage.setItem('sa-route', curRoute); } catch (e) { /* */ }
    history.replaceState({ route: curRoute }, '', bare());
  }
  const curHash = () => location.hash || curRoute;

  function parse() {
    hideHash();
    const h = curHash().replace(/^#\/?/, '');
    const [p, qs] = h.split('?');
    return { path: p.replace(/\/$/, ''), q: Object.fromEntries(new URLSearchParams(qs || '')) };
  }

  function route(path, q) {
    const parts = path.split('/');
    if (path === '') return Pages.home(q);
    // THK-Repair notices (push / bell) carry #/repair: the repair site lives next to this one on the same origin (8 Dec 2026)
    // THK-Academic supervision notices carry #/sv/<id> (8 Dec 2026): open that check on the academic site (same origin, same sign-in)
    if (parts[0] === 'sv' || parts[0] === 'sub') { location.href = new URL('../THK-Academic/', location.href).href + '#/' + parts.map(encodeURIComponent).join('/'); return { title: 'นิเทศภายในสถานศึกษา', html: '<div class="card"><div class="card-body">กำลังไปที่ THK-Academic…</div></div>' }; }
    if (parts[0] === 'repair') { location.href = new URL('../THK-Repair/', location.href).href; return { title: 'ระบบแจ้งซ่อม', html: '<div class="card"><div class="card-body">กำลังไปที่ระบบแจ้งซ่อม THK-Repair…</div></div>' }; }
    // งานสารบรรณ = the school's central number register (shared js/saraban.js, master in THK-Repair; 27 Dec 2026): the database decides what each person sees
    if (parts[0] === 'sb') {
      if (!window.Sb || !Sb.on()) return { title: 'งานสารบรรณ', html: `<div class="card">${UI.empty('งานสารบรรณปิดให้บริการชั่วคราว', 'file-text')}</div>` };
      const rest = parts.slice(1).join('/');
      return { title: Sb.title(rest), html: '<div id="srb-root"></div>', after: () => Sb.mount(document.getElementById('srb-root'), rest, new URLSearchParams(q)) };
    }
    if (parts[0] === 'search') return Pages.search(q);
    if (parts[0] === 'student') return Pages.student(decodeURIComponent(parts[1] || ''), q);
    if (parts[0] === 'registry') return Pages.registry(q);
    if (parts[0] === 'teachers') return Pages.teachers(q);
    // the ระบบ section (reports, settings) is for admins only
    if (parts[0] === 'settings' && !Store.isAdmin()) return { title: 'ตั้งค่า', html: `<div class="card">${UI.empty('หน้านี้สำหรับผู้ดูแลระบบเท่านั้น', 'lock')}</div>` };
    // รายงาน: the per-room table is admin-only; รายงานสารสนเทศ also for executive / grade head / inspector (user, 3 Dec 2026)
    if (parts[0] === 'reports') {
      const tabs = (cur) => `<div class="tabs no-print">${[['info', 'รายงานสารสนเทศ', '#/reports'], ['room', 'สรุปตามห้อง', '#/reports?tab=room']].map(([k, l, h]) => `<button data-action="go" data-href="${h}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
      if (!Store.isAdmin() || q.tab !== 'room') { const pg = InfoReport.page(q); if (Store.isAdmin()) pg.html = tabs('info') + pg.html; return pg; }
      const pg = Pages.reports(q); pg.html = tabs('room') + pg.html; return pg;
    }
    if (parts[0] === 'settings') return Pages.settings(q);
    if (parts[0] === 'apps') {
      const a = Apps.get(parts[1]);
      if (a && Store.s.apps[a.id] !== false && (Store.appOk(a.id) || a.own)) return a.page(q); // own: the person's own part stays open when the app is off for them
      return { title: 'ไม่พบแอป', html: `<div class="card">${UI.empty('แอปนี้ไม่ได้เปิดใช้งาน', 'package-x')}</div>` };
    }
    // anything else (a first sign-in comes back with #access_token=… from Google / the confirm e-mail, or #/parent / #/tv from the
    // sign-in tabs, or an old link) → the home page, never "ไม่พบหน้า" (user's screenshot, 4 Dec 2026)
    setRoute('#/');
    return Pages.home({});
  }

  let myPhotoV = 0; // bumped after the photo changes so the top bar fetches it again
  function myPhotoDialog() {
    const u = Store.user();
    const d = UI.dialog({ title: 'รูปโปรไฟล์ของฉัน', size: 'sm', submitLabel: 'บันทึกรูป',
      body: `<div class="my-photo">${UI.staffAvatar(u.id, u.name, 'xl')}<div><b>${esc(u.name)}</b><div class="muted small">${esc(Pages.ROLES[u.role] || '')}</div></div></div>
        <div class="field"><label>เลือกรูป (ถ่ายใหม่หรือจากคลังภาพ)</label><input type="file" name="pic" accept="image/*"></div>
        <div class="help">ระบบตัดเป็นสี่เหลี่ยมจัตุรัสตรงกลางภาพ เพื่อนครูในระบบเห็นรูปนี้ (นักเรียน / ผู้ปกครองไม่เห็น) · สำเนาเก็บใน Google Drive ของโรงเรียน</div>
        <button type="button" class="btn ghost sm" data-my-photo-remove style="margin-top:8px">${icon('trash-2', 'i16')}ลบรูปของฉัน</button>`,
      onSubmit: async (v, form) => {
        const f = form.querySelector('[name=pic]').files[0];
        if (!f) { UI.toast('เลือกรูปก่อน'); return false; }
        await Store.setMyPhoto(await UI.squareImage(f));
        myPhotoV++; UI.toast('บันทึกรูปโปรไฟล์แล้ว'); render();
      } });
    UI.hydratePhotos(d.form);
    const pic = d.form.querySelector('[name=pic]'), prev = d.form.querySelector('.my-photo .avatar');
    pic.addEventListener('change', () => { const f = pic.files[0]; if (!f) return; let im = prev.querySelector('img'); if (!im) { im = document.createElement('img'); im.className = 'staff-pic'; prev.appendChild(im); } im.src = URL.createObjectURL(f); });
    d.form.querySelector('[data-my-photo-remove]').addEventListener('click', () => UI.confirmDialog('ลบรูปโปรไฟล์?', 'รูปของคุณจะหายจากระบบ (กลับไปใช้ตัวอักษรย่อ)', 'ลบรูป', async () => {
      await Store.removeMyPhoto(); myPhotoV++; UI.toast('ลบรูปโปรไฟล์แล้ว'); render();
    }, true));
  }

  let lastPath = null, lastBin = null, lastHist = null, insIn = false, actIn = false;
  function render() {
    if (!Store.data) return;
    const { path, q } = parse();
    // bins load only when their tab opens (user, 27 Nov 2026), fresh each time the tab is entered
    if (q.tab === 'trash') {
      const parts = path.split('/'), bin = parts[0] === 'registry' ? 'registry' : parts[0] === 'apps' ? parts[1] : null;
      const wait = bin && Store.ensureBin(bin, path + '?' + q.tab !== lastBin);
      lastBin = path + '?' + q.tab;
      if (wait) {
        document.getElementById('content').innerHTML = `<div class="card card-body muted">${UI.icon('loader', 'i16')} กำลังโหลดรายการที่ลบไว้…</div>`;
        UI.refreshIcons();
        wait.then(render);
        return;
      }
    } else lastBin = null;
    // change history: fetched when the history tab of ทะเบียนครู / ทะเบียนนักเรียน is entered (fresh each time it is entered)
    if (q.tab === 'history' && (path === 'teachers' || path === 'registry')) {
      const wait = Store.ensureHistory(lastHist !== path);
      lastHist = path;
      if (wait) { document.getElementById('content').innerHTML = `<div class="card card-body muted">${UI.icon('loader', 'i16')} กำลังโหลดประวัติ…</div>`; UI.refreshIcons(); wait.then(render); return; }
    } else lastHist = null;
    // app data that is not loaded at sign-in (lazy lists of one app, admin-only lists): fetched once, when its page opens
    { const wait = Store.ensurePage(path);
      if (wait) { document.getElementById('content').innerHTML = `<div class="card card-body muted">${UI.icon('loader', 'i16')} กำลังโหลด…</div>`; UI.refreshIcons(); wait.then(render); return; } }
    // ตรวจระเบียบวินัย: months other than this one, a date range, or one student's checks (student page) load when asked
    if (window.DisciplineApp && Store.loaded.has('discipline')) {
      const wait = path === 'apps/discipline' ? DisciplineApp.need(q) : path.startsWith('student/') ? DisciplineApp.need({ sid: decodeURIComponent(path.split('/')[1] || '') }) : path === 'reports' && window.InfoReport ? InfoReport.need(q) : null;
      if (wait) { document.getElementById('content').innerHTML = `<div class="card card-body muted">${UI.icon('loader', 'i16')} กำลังโหลด…</div>`; UI.refreshIcons(); wait.then(render); return; }
    }
    // home: the homeroom cards show each student's accident insurance (4 Dec 2026); loaded once, the page draws first
    if (path === '' && Store.myRooms().length) { const w = Store.ensureInsurance(false); if (w) w.then(render); }
    // home: warning signs from the database (ผู้ช่วยเฝ้าระวัง); the page draws first, then once more when they arrive
    if (path === '') { const w = Store.ensureWatch(); if (w) w.then(render); }
    // accident insurance list: fetched when the nurse app is entered (fresh each time it is entered, not on redraws)
    if (path !== 'apps/nurse') insIn = false;
    else {
      const wait = Store.ensureInsurance(!insIn);
      insIn = true;
      if (wait) { document.getElementById('content').innerHTML = `<div class="card card-body muted">${UI.icon('loader', 'i16')} กำลังโหลด…</div>`; UI.refreshIcons(); wait.then(render); return; }
    }
    // long screening notes: a student page (that student); the คัดกรอง table fills the rows of its shown page (UI 'table-page')
    { const sid = path.startsWith('student/') ? decodeURIComponent(path.split('/')[1] || '') : '';
      const wait = sid ? Store.ensureScreenNotes(sid) : null;
      if (wait) { document.getElementById('content').innerHTML = `<div class="card card-body muted">${UI.icon('loader', 'i16')} กำลังโหลด…</div>`; UI.refreshIcons(); wait.then(render); return; } }
    // days each teacher used the system: fetched each time ทะเบียนครู is entered (admin)
    if (path !== 'teachers') actIn = false;
    else {
      const wait = Store.ensureActivity(!actIn);
      actIn = true;
      if (wait) { document.getElementById('content').innerHTML = `<div class="card card-body muted">${UI.icon('loader', 'i16')} กำลังโหลด…</div>`; UI.refreshIcons(); wait.then(render); return; }
    }
    const samePage = path === lastPath;
    window.__keepScroll = samePage ? window.scrollY : 0;
    lastPath = path;
    const page = route(path, q);
    document.getElementById('nav').innerHTML = navHTML(path);
    document.querySelectorAll('.tabbar a[data-tb]').forEach((a) => { const t = a.dataset.tb, on = t === '' ? path === '' : path === t || path.startsWith('student/'); a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    leaveBadge();
    Bell.update();
    document.getElementById('page-title').textContent = page.title;
    // user, 16 Dec 2026: on ทะเบียนครู the top-bar search looks for teachers (it fills the page's own name / e-mail filter)
    { const qsEl = document.getElementById('quick-search'), tq = path === 'teachers' && Store.isAdmin();
      if (tq) { qsEl.placeholder = 'พิมพ์ชื่อครู / อีเมล'; qsEl.setAttribute('aria-label', 'ค้นหาครู'); if (document.activeElement !== qsEl) qsEl.value = q.q || ''; qsEl.dataset.mode = 'staff'; }
      else if (qsEl.dataset.mode) { qsEl.placeholder = 'พิมพ์รหัส / ชื่อนักเรียน'; qsEl.setAttribute('aria-label', 'ค้นหานักเรียน'); qsEl.value = ''; delete qsEl.dataset.mode; } }
    document.querySelector('.topbar .home-btn').hidden = path === '';
    document.querySelector('.topbar .back-btn').hidden = !path.startsWith('student/');
    document.title = page.title + ' · Student Life – Thk';
    // the app's name is already in the top bar (user, 4 Dec 2026): no big title here, the buttons take its place (title kept for screen readers)
    // user, 17 Dec 2026: every app page gives the admin "สิทธิ์ครูในแอปนี้" (search a teacher, set this app's rights there)
    { const am = /^apps\/([\w-]+)$/.exec(path);
      if (am && Store.isAdmin() && Apps.all.some((a) => a.id === am[1])) page.actions = (page.actions || '') + `<button class="btn amber" data-action="app-perms" data-app="${esc(am[1])}">${UI.icon('user-cog')} สิทธิ์ครูในแอปนี้</button>`; }
    const head = `<h2 class="sr-only">${esc(page.title)}</h2>` + (page.actions ?`<div class="page-head acts-only no-print"><div class="actions">${page.actions}</div></div>` : '');
    const contentEl = document.getElementById('content');
    contentEl.classList.toggle('anim', !samePage);  // charts animate when another page/app opens, not on refresh of the same page
    contentEl.innerHTML = head + page.html;
    if (contentEl.querySelector('[data-m-tasks]')) Bell.update();
    const u = Store.user();
    document.getElementById('user-name').innerHTML = `<b>${esc(u.name)}</b><span>${esc(Pages.ROLES[u.role] || '')}</span>`;
    const av = document.getElementById('user-avatar');
    if (av.dataset.uid !== u.id + ':' + myPhotoV) { av.dataset.uid = u.id + ':' + myPhotoV; av.innerHTML = UI.staffAvatar(u.id, u.name); UI.hydratePhotos(av); }
    document.querySelector('.shell').classList.remove('nav-open');
    UI.refreshIcons();
    // a selected tab past the right edge of a scrolling tab bar: bring it into view
    contentEl.querySelectorAll('.tabs').forEach((t) => { const b = t.querySelector('button.on'); if (!b || t.scrollWidth <= t.clientWidth) return; const tr = t.getBoundingClientRect(), br = b.getBoundingClientRect(); if (br.right > tr.right || br.left < tr.left) t.scrollLeft += br.left - tr.left - (tr.width - br.width) / 2; });
    if (window.Apps && Apps.attachRooms) Apps.attachRooms(contentEl);
    if (page.after) page.after();
    Filters.restore(contentEl);
    UI.paginate(contentEl);
    if (window.Push) Push.fillAll(document.getElementById('content'));
    if (!samePage && window.Charts) Charts.animate(contentEl);
    UI.studentCards(document.getElementById('content'));
    UI.hydratePhotos(document.getElementById('content'));
    const back = backNow && backNow.h === curHash() ? backNow : null; backNow = null;
    window.scrollTo(0, back ? back.y : window.__keepScroll);
    const target = !back && q.go && document.getElementById(q.go);
    if (target) { target.scrollIntoView({ block: 'start' }); target.classList.add('flash'); setTimeout(() => target.classList.remove('flash'), 1600); }
    if (statJump) { const j = statJump; statJump = null; statLanded(j, !target); }
  }

  // summary cards (user, 18 Dec 2026: "กดการ์ดแล้วไม่รู้ว่าเปลี่ยนหน้าหรือเปลี่ยนข้อมูลแล้ว"): the card presses in, the page moves to
  // the list the card opened (tab bar / list below the cards) and flashes it, and a short notice says what is shown now
  let statJump = null;
  const statInfo = (a) => ({ label: ((a.querySelector('.lbl') || {}).textContent || '').trim(), val: ((a.querySelector('.val') || {}).textContent || '').trim() });
  function statLanded(j, scroll) {
    const contentEl = document.getElementById('content');
    if (scroll && contentEl) {
      const grid = contentEl.querySelector('.stat') && contentEl.querySelector('.stat').closest('.grid');
      let dest = contentEl.querySelector('.tabs'); // the list sits under the tab bar on app pages
      if (!dest && grid) { dest = grid.nextElementSibling; while (dest && !dest.offsetHeight) dest = dest.nextElementSibling; }
      if (dest) {
        dest.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const show = dest.classList.contains('tabs') ? (dest.nextElementSibling || dest) : dest;
        show.classList.remove('jump-flash'); void show.offsetWidth; show.classList.add('jump-flash'); setTimeout(() => show.classList.remove('jump-flash'), 1700);
      }
    }
    if (j.label) UI.toast('กำลังแสดง: ' + j.label + (j.val ? ' · ' + j.val : ''));
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a.stat.link'); if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    a.classList.add('pressed'); setTimeout(() => a.classList.remove('pressed'), 400);
    if (a.classList.contains('on')) { e.preventDefault(); statLanded(statInfo(a), true); return; } // already showing: just go to the list
    statJump = statInfo(a);
  }, true);

  function fail(err) { UI.toast('บันทึกไม่สำเร็จ: ' + err.message); render(); }

  const S = (el) => el.dataset.student || '';
  const ACTIONS = {
    go: (el) => { location.hash = el.dataset.href; },
    print: () => window.print(),
    report: async (el) => { if (el.dataset.app === 'care' && el.dataset.kind === 'screen') await Store.ensureScreenNotes(null, [el.dataset.id]); Apps.openReport(el.dataset.app, el.dataset.kind, el.dataset.id); },
    'behavior-record': (el) => Apps.get('behavior').openRecord(S(el)),
    'inquiry-new': (el) => Inquiry.openNew(S(el)), // ปค.03 button at the top too (user, 4 Dec 2026)
    'pk04-new': (el) => Pk04.openNew(S(el)), // ปค.04 button next to บันทึกพฤติกรรม (user, 4 Dec 2026: used often)
    'behavior-restore': (el) => Apps.get('behavior').openRecord(S(el), true),
    'behavior-rule': (el) => Apps.get('behavior').ruleDialog(el.dataset.id),
    'behavior-del': (el) => UI.deleteDialog({ title: 'ลบรายการบันทึก', text: `<p style="margin:0 0 10px">ต้องการลบรายการบันทึกพฤติกรรมนี้ใช่หรือไม่?</p><div class="notice warn">${UI.icon('info', 'i16')}<span>· รายการจะหายทันที และคะแนนจะถูกคำนวณใหม่<br>· ระบบ<b>เก็บไว้ 30 วัน</b> กู้คืนได้ที่แท็บ "ที่ลบไว้ (30 วัน)" ของแอปนี้<br>· ครบ 30 วันแล้วลบถาวร · การลบถูกบันทึกพร้อมชื่อคุณ</span></div>`, label: 'ลบรายการ',
      run: (pw) => Store.deleteItem('record', el.dataset.id, pw),
      onDone: (r) => { UI.toast(r === 'ok' ? 'ลบรายการแล้ว · เก็บไว้ 30 วัน ที่แท็บ "ที่ลบไว้" ของแอปคะแนนพฤติกรรม' : 'ไม่พบรายการนี้'); render(); } }),
    'drug-record': (el) => Apps.get('drugs').openRecord(S(el)),
    'drug-edit': (el) => Apps.get('drugs').openEdit(el.dataset.id),
    'drug-photos': (el) => Apps.get('drugs').openPhotos(el.dataset.id),
    'appt-meet': (el) => Apps.get('counsel').apptMeet(el.dataset.id),
    'appt-move': (el) => Apps.get('counsel').apptMove(el.dataset.id),
    'appt-missed': (el) => Apps.get('counsel').apptMissed(el.dataset.id),
    'drug-del': (el) => UI.deleteDialog({ title: 'ลบบันทึกบุหรี่ / สารเสพติด', text: `<p style="margin:0 0 10px">ต้องการลบบันทึกนี้ใช่หรือไม่?</p><div class="notice warn">${UI.icon('info', 'i16')}<span>· รายการจะหายทันที รวมถึงการตัดคะแนนที่มากับบันทึกนี้ (คะแนนจะถูกคำนวณใหม่)<br>· ระบบ<b>เก็บไว้ 30 วัน</b> กู้คืนได้ที่แท็บ "ที่ลบไว้ (30 วัน)" ของแอปนี้ (คืนทั้งบันทึกและคะแนน)<br>· ครบ 30 วันแล้วลบถาวร · การลบถูกบันทึกพร้อมชื่อคุณ</span></div>`, label: 'ลบรายการ',
      run: (pw) => Store.deleteItem('drug', el.dataset.id, pw),
      onDone: (r) => { UI.toast(r === 'ok' ? 'ลบแล้ว · เก็บไว้ 30 วัน ที่แท็บ "ที่ลบไว้" ของแอปบุหรี่ / สารเสพติด' : 'ไม่พบรายการนี้'); render(); } }),
    'survey-open': async () => {
      const [g, r] = document.getElementById('sv-room').value.split('/').map(Number);
      const code = await Store.surveyOpen(g, r, Number(document.getElementById('sv-hours').value));
      render(); const x = (Store.data.surveyRounds || []).find((y) => y.code === code); if (x) Apps.get('care').openQr(x.id);
    },
    'survey-qr': (el) => Apps.get('care').openQr(el.dataset.id),
    'survey-close': (el) => UI.confirmDialog('ปิดรอบแบบประเมิน', 'นักเรียนจะส่งคำตอบรอบนี้ไม่ได้อีก', 'ปิดรอบ', async () => { await Store.surveyClose(el.dataset.id); UI.toast('ปิดรอบแล้ว'); render(); }),
    'survey-refresh': async () => { await Store.refresh('surveyRounds', 'surveyResponses', 'screenings'); UI.toast('โหลดผลล่าสุดแล้ว'); render(); },
    'care-room-edit': (el) => Apps.get('care').roomEdit(el.dataset.room, el.dataset.year),
    'care-room-print': (el) => Apps.get('care').roomReport(el.dataset.room, el.dataset.year),
    'care-room-csv': (el) => Apps.get('care').roomCSV(el.dataset.year),
    'leave-act': (el) => Apps.get('leave').act(el.dataset.id, el.dataset.act),
    'leave-view': (el) => Apps.get('leave').view(el.dataset.id),
    'leave-phone': (el) => Apps.get('leave').updatePhone(el.dataset.id),
    'doc-drive': (el) => Docs.archive(el.dataset.kind, el.dataset.id),
    'leave-del': (el) => UI.deleteDialog({ title: 'ลบคำขอออกนอกโรงเรียน', text: '<p style="margin:0">ต้องการลบคำขอนี้ใช่หรือไม่? เก็บไว้ 30 วันที่แท็บ "ที่ลบไว้" กู้คืนได้</p>',
      run: (pw) => Store.deleteItem('leave', el.dataset.id, pw),
      onDone: (r) => { UI.toast(r === 'ok' ? 'ลบแล้ว · เก็บไว้ 30 วัน' : 'ไม่พบรายการนี้'); render(); } }),
    'leave-bulk-del': () => {
      const ids = [...Apps.get('leave').picked];
      if (!ids.length) return UI.toast('ยังไม่ได้เลือกรายการ');
      UI.deleteDialog({ title: `ลบคำขอออกนอกโรงเรียน ${ids.length} รายการ`, label: `ลบ ${ids.length} รายการ`,
        text: `<p style="margin:0 0 10px">ต้องการลบคำขอที่เลือก <b>${ids.length} รายการ</b> ใช่หรือไม่?</p><div class="notice warn">${UI.icon('info', 'i16')}<span>· รายการจะหายจากรายการทันที<br>· ระบบ<b>เก็บไว้ 30 วัน</b> กู้คืนทีละรายการได้ที่แท็บ "ที่ลบไว้ (30 วัน)"<br>· การลบถูกบันทึกพร้อมชื่อคุณ</span></div>`,
        run: (pw) => Store.deleteLeaves(ids, pw),
        onDone: (r) => { if (r === 'ok') { Apps.get('leave').picked.clear(); UI.toast(`ลบแล้ว ${ids.length} รายการ · เก็บไว้ 30 วัน`); } else UI.toast('ลบไม่สำเร็จ'); render(); } });
    },
    'lost-delete': (el) => UI.deleteDialog({ title: 'ลบรายการของหายได้คืน', text: '<p style="margin:0">ต้องการลบรายการนี้ใช่หรือไม่? เก็บไว้ 30 วันที่แท็บ "ที่ลบไว้" กู้คืนได้</p>',
      run: (pw) => Store.deleteItem('lost', el.dataset.id, pw),
      onDone: async (r) => { UI.toast(r === 'ok' ? 'ลบแล้ว · เก็บไว้ 30 วัน' : 'ไม่พบรายการนี้'); await LostApp.load(); render(); } }),
    'cert-delete': (el) => UI.deleteDialog({ title: 'ลบคำร้องขอใบรับรองความประพฤติ', text: '<p style="margin:0">ต้องการลบคำร้องนี้ใช่หรือไม่? เก็บไว้ 30 วันที่แท็บ "ที่ลบไว้" กู้คืนได้</p>',
      run: (pw) => Store.deleteItem('cert', el.dataset.id, pw),
      onDone: async (r) => { UI.toast(r === 'ok' ? 'ลบแล้ว · เก็บไว้ 30 วัน' : 'ไม่พบรายการนี้'); await CertApp.load(); render(); } }),
    'cctv-delete': (el) => UI.deleteDialog({ title: 'ลบคำร้องขอภาพวงจรปิด', text: '<p style="margin:0">ต้องการลบคำร้องนี้ใช่หรือไม่? เก็บไว้ 30 วันที่แท็บ "ที่ลบไว้" กู้คืนได้</p>',
      run: (pw) => Store.deleteItem('cctv', el.dataset.id, pw),
      onDone: async (r) => { UI.toast(r === 'ok' ? 'ลบแล้ว · เก็บไว้ 30 วัน' : 'ไม่พบรายการนี้'); await CctvApp.load(); render(); } }),
    'bell': () => Bell.toggle(),
    'my-photo': () => myPhotoDialog(),
    'discipline-check': (el) => Apps.get('discipline').openCheck(el.dataset.grade, el.dataset.room, el.dataset.day),
    'discipline-review': (el) => Apps.get('discipline').openReview(el.dataset.id),
    'discipline-del': (el) => UI.deleteDialog({ title: 'ลบผลตรวจระเบียบวินัย', text: `<p style="margin:0 0 10px">ต้องการลบผลตรวจครั้งนี้ใช่หรือไม่?</p><div class="notice warn">${UI.icon('info', 'i16')}<span>· เก็บไว้ 30 วันที่แท็บ "ที่ลบไว้" กู้คืนได้</span></div>`,
      run: (pw) => Store.deleteItem('discipline', el.dataset.id, pw),
      onDone: (r) => { UI.toast(r === 'ok' ? 'ลบแล้ว · เก็บไว้ 30 วัน ที่แท็บ "ที่ลบไว้" ของแอปตรวจระเบียบวินัย' : 'ไม่พบรายการนี้'); render(); } }),
    'nurse-record': (el) => Apps.get('nurse').openRecord(S(el)),
    'nurse-ack': (el) => Apps.get('nurse').openAck(el.dataset.id),
    'nurse-out': (el) => Apps.get('nurse').openOut(el.dataset.id),
    'nurse-health': (el) => Apps.get('nurse').openHealth(el.dataset.id),
    'nurse-ins-import': () => Apps.get('nurse').openInsuranceImport(),
    'nurse-ins-set': (el) => Apps.get('nurse').setInsurance(el.dataset.id, el.dataset.paid === '1'),
    'nurse-vital': (el) => Apps.get('nurse').openVital(el.dataset.id),
    'nurse-follow': (el) => Apps.get('nurse').openFollow(el.dataset.id, el.dataset.act || 'set'),
    'nurse-edit': (el) => Apps.get('nurse').openEdit(el.dataset.id),
    'nurse-refresh': () => Store.refresh('nurseNow', 'nurse', 'nurseFollow').then(render, fail),
    'nurse-del': (el) => UI.deleteDialog({ title: 'ลบบันทึกห้องพยาบาล', text: `<p style="margin:0 0 10px">ต้องการลบบันทึกการพักห้องพยาบาลนี้ใช่หรือไม่?</p><div class="notice warn">${UI.icon('info', 'i16')}<span>· รายการจะหายทันที<br>· ระบบ<b>เก็บไว้ 30 วัน</b> กู้คืนได้ที่แท็บ "ที่ลบไว้ (30 วัน)" ของแอปนี้<br>· ครบ 30 วันแล้วลบถาวร · การลบถูกบันทึกพร้อมชื่อคุณ</span></div>`, label: 'ลบรายการ',
      run: (pw) => Store.deleteItem('nurse', el.dataset.id, pw),
      onDone: (r) => { UI.toast(r === 'ok' ? 'ลบแล้ว · เก็บไว้ 30 วัน ที่แท็บ "ที่ลบไว้" ของแอปห้องพยาบาล' : 'ไม่พบรายการนี้'); render(); } }),
    'counsel-record': (el) => Apps.get('counsel').openRecord(S(el)),
    'care-screen': (el) => Apps.get('care').openScreen(S(el)),
    'care-visit': (el) => Apps.get('care').openVisit(S(el)),
    'home-pin': (el) => HomeMap.pinDialog(S(el)),
    'home-detail': (el) => HomeMap.detailDialog(S(el)),
    'home-nav': (el) => HomeMap.navDialog(S(el)),
    'school-pin': () => HomeMap.schoolDialog(),
    'visit-plan': (el) => HomeMap.planDialog(el),
    'home-import': (el) => HomeMap.importDialog(el),
    'visit-follow': (el) => HomeMap.followDialog(S(el)),
    'visit-follow-del': (el) => HomeMap.followDelete(el.dataset.id),
    'visit-plan-del': (el) => HomeMap.planDelete(el.dataset.plan),
    'care-need': (el) => Apps.get('care').openNeed(S(el)),
    'care-referral': (el) => Apps.get('care').openReferral(S(el)),
    'care-health': (el) => Apps.get('care').openHealth(S(el)),
    'care-health-del': (el) => UI.deleteDialog({ title: 'ลบบันทึกสุขภาพ', text: `<p style="margin:0 0 10px">ต้องการลบบันทึกสุขภาพนี้ใช่หรือไม่?</p><div class="notice warn">${UI.icon('info', 'i16')}<span>· รายการจะหายทันที<br>· ระบบ<b>เก็บไว้ 30 วัน</b> กู้คืนได้ที่แท็บ "ที่ลบไว้ (30 วัน)" ของแอปนี้<br>· ครบ 30 วันแล้วลบถาวร · การลบถูกบันทึกพร้อมชื่อคุณ</span></div>`, label: 'ลบรายการ',
      run: (pw) => Store.deleteItem('health', el.dataset.id, pw),
      onDone: (r) => { UI.toast(r === 'ok' ? 'ลบรายการแล้ว · เก็บไว้ 30 วัน ที่แท็บ "ที่ลบไว้" ของระบบดูแลช่วยเหลือ' : 'ไม่พบรายการนี้'); render(); } }),
    'registry-edit': (el) => Pages.studentDialog(el.dataset.id),
    // home student card pencil (4 Dec 2026): photo for homeroom teachers, a choice when the person may also edit the registry row
    'student-card-edit': (el) => {
      const s = Store.student(el.dataset.id); if (!s) return;
      const pic = Store.canPhoto(s), edit = Store.isAdmin() || (Store.user().role === 'grade_head' && Store.myGrades().includes(Number(s.grade)));
      if (pic && !edit) return ACTIONS['student-photo'](el);
      if (edit && !pic) return Pages.studentDialog(s.id);
      if (!pic && !edit) return UI.toast('แก้ไขได้เฉพาะนักเรียนในห้องที่ปรึกษาหรือระดับชั้นที่คุณดูแล');
      UI.dialog({ title: 'แก้ไข · ' + UI.fullName(s), size: 'sm', footer: '<button type="button" class="btn ghost" data-close>ยกเลิก</button>',
        body: `<div class="sc-choice"><button type="button" class="btn secondary" data-action="student-photo" data-id="${UI.esc(s.id)}">${UI.icon('camera')}${s.photoPath ? 'เปลี่ยนรูปถ่าย' : 'เพิ่มรูปถ่าย'}</button>
          <button type="button" class="btn secondary" data-action="registry-edit" data-id="${UI.esc(s.id)}">${UI.icon('user-pen')}แก้ไขข้อมูลนักเรียน</button></div>` });
    },
    // student photo: admin, grade head, or the homeroom teacher of the room (database checks again)
    'student-photo': (el) => {
      const s = Store.student(el.dataset.id);
      if (!Store.canPhoto(s)) { UI.toast('เปลี่ยนรูปได้เฉพาะนักเรียนในห้องที่ปรึกษาหรือระดับชั้นที่คุณดูแล'); return; }
      UI.dialog({ title: s.photoPath ? 'เปลี่ยนรูปถ่ายนักเรียน' : 'เพิ่มรูปถ่ายนักเรียน', size: 'sm', submitLabel: 'บันทึกรูป',
        body: `<div><b>${UI.esc(UI.fullName(s))}</b> <span class="muted">${UI.klass(s)}</span></div>
          <div class="field"><label>รูปถ่าย <span class="req">*</span></label><input class="input" type="file" name="photoFile" accept="image/*" required style="padding-top:6px"><span class="help">ระบบย่อรูปให้อัตโนมัติ · เก็บสำเนาใน Google Drive ของงานกิจการนักเรียน</span></div>
          <img class="photo-preview" alt="" hidden>`,
        onSubmit: async (v, form) => {
          const file = form.photoFile.files[0];
          if (!file) { UI.toast('เลือกรูปก่อน'); return false; }
          try { await Store.setStudentPhoto(s.id, await UI.shrinkImage(file, 400, 0.82)); UI.toast('บันทึกรูปถ่ายแล้ว'); render(); }
          catch (err) { UI.toast('บันทึกรูปไม่สำเร็จ: ' + err.message); return false; }
        } });
      const inp = document.querySelector('#dialog-root [name=photoFile]'), img = document.querySelector('#dialog-root .photo-preview');
      inp.addEventListener('change', () => { const f = inp.files[0]; if (f) { img.src = URL.createObjectURL(f); img.hidden = false; } });
    },
    'registry-status': (el) => Pages.statusDialog(el.dataset.id),
    'registry-delete': (el) => Pages.deleteDialog(el.dataset.id),
    'item-restore': (el) => {
      const app = el.dataset.app;
      const t = ((Store.data.appTrash || {})[app] || []).find((x) => x.id === el.dataset.id);
      if (!t) return;
      const st = Store.student(t.studentId);
      UI.confirmDialog('กู้คืนรายการ', `กู้คืน <b>${UI.esc(t.label)}</b> ของ <b>${UI.esc(st ? UI.fullName(st) : t.studentId)}</b>${t.itemAt ? ' · บันทึกเมื่อ ' + UI.fmtDate(t.itemAt) : ''}?<br><span class="muted small">รายการกลับมาเหมือนก่อนลบ (ชื่อผู้บันทึกเดิม)${app === 'behavior' || app === 'drugs' ? ' และคะแนนจะถูกคำนวณใหม่' : ''} · การกู้คืนถูกบันทึกในประวัติ</span>`, 'กู้คืน', async () => {
        const r = await Store.restoreItem(t.id, app);
        if (app === 'cctv' && window.CctvApp) await CctvApp.load();
        if (app === 'lost' && window.LostApp) await LostApp.load();
        if (app === 'cert' && window.CertApp) await CertApp.load();
        UI.toast(r === 'ok' ? 'กู้คืนแล้ว · ' + t.label : r === 'exists' ? 'มีรายการนี้อยู่แล้ว — กู้คืนไม่ได้' : r === 'no_student' ? 'ไม่พบนักเรียนคนนี้ในทะเบียน — กู้คืนนักเรียนก่อน' : 'ไม่พบรายการนี้ (อาจครบ 30 วันแล้ว)');
        render();
      });
    },
    'case-restore': (el) => {
      const t = (Store.data.caseTrash || []).find((x) => x.id === el.dataset.id);
      if (!t) return;
      const st = Store.student(t.studentId);
      UI.confirmDialog('กู้คืนเคส', `กู้คืนเคสของ <b>${UI.esc(st ? UI.fullName(st) : t.studentId)}</b> <span class="mono">${UI.esc(t.studentId)}</span> · เปิดเคส ${UI.fmtDate(t.openDate)} · ${t.sessions} ครั้ง?<br><span class="muted small">เคสและบันทึกทุกครั้งกลับมาเหมือนก่อนลบ · การกู้คืนถูกบันทึกในประวัติ</span>`, 'กู้คืน', async () => {
        const r = await Store.restoreCase(t.id);
        UI.toast(r === 'ok' ? 'กู้คืนเคสแล้ว' : r === 'exists' ? 'มีเคสนี้อยู่แล้ว (อาจนำเข้าซ้ำ) — กู้คืนไม่ได้' : r === 'no_student' ? 'ไม่พบนักเรียนคนนี้ในทะเบียน — กู้คืนนักเรียนก่อน' : 'ไม่พบรายการนี้ (อาจครบ 30 วันแล้ว)');
        render();
      });
    },
    'registry-restore': (el) => {
      const t = (Store.data.trash || []).find((x) => x.id === el.dataset.id);
      if (!t) return;
      UI.confirmDialog('กู้คืนนักเรียน', `กู้คืน <b>${UI.esc(t.name)}</b> <span class="mono">${UI.esc(t.id)}</span> ม.${t.grade}/${t.room} กลับเข้าทะเบียน?<br><span class="muted small">ข้อมูลเดิมทั้งหมดกลับมาเหมือนก่อนลบ · การกู้คืนถูกบันทึกในประวัติ</span>`, 'กู้คืน', async () => {
        const r = await Store.restoreStudent(t.id);
        UI.toast(r === 'ok' ? 'กู้คืนแล้ว · ' + t.name : r === 'exists' ? 'มีนักเรียนรหัสนี้อยู่ในทะเบียนแล้ว — กู้คืนไม่ได้' : 'ไม่พบรายการนี้ (อาจครบ 30 วันแล้ว)');
        render();
      });
    },
    'user-delete': (el) => {
      const u = (Store.data.users || []).find((x) => x.id === el.dataset.id);
      if (!u) return;
      UI.deleteDialog({ title: 'ลบผู้ใช้ออกจากระบบ', label: 'ลบผู้ใช้',
        text: `<p style="margin:0 0 10px">ลบ <b>${UI.esc(u.name || '—')}</b> (${UI.esc(u.email || '')}) ออกจากระบบ?</p>
          <div class="notice warn">${UI.icon('info', 'i16')}<span>บัญชีนี้จะเข้าระบบไม่ได้อีก · ห้อง/ระดับชั้นที่กำหนดไว้จะถูกลบด้วย · ข้อมูลที่ครูคนนี้เคยบันทึกยังอยู่ครบ · ถ้าสมัครใหม่ต้องอนุมัติใหม่</span></div>`,
        run: (pw) => Store.deleteUser(u.id, pw),
        onDone: (r) => {
          const msg = { ok: 'ลบผู้ใช้แล้ว · ' + (u.name || u.email), self: 'ลบบัญชีของตัวเองไม่ได้', last_admin: 'ลบไม่ได้ · ต้องมีผู้ดูแลระบบอย่างน้อย 1 คน', not_found: 'ไม่พบผู้ใช้นี้ (อาจถูกลบไปแล้ว)' }[r] || ('ลบไม่สำเร็จ: ' + r);
          UI.toast(msg); render();
        } });
    },
    'user-push': (el) => {
      const u = (Store.data.users || []).find((x) => x.id === el.dataset.id);
      if (!u) return;
      // admin only: the button is shown to admins, admin_push_send refuses everyone else
      UI.dialog({ title: 'ส่งการแจ้งเตือนถึงบุคคล', size: 'sm', submitLabel: 'ส่งการแจ้งเตือน',
        body: `<p style="margin:0 0 10px">ถึง <b>${UI.esc(u.name || '—')}</b> <span class="muted small">${UI.esc(u.email || '')}</span></p>
          <div class="field"><label>หัวข้อ</label><input name="title" maxlength="80" required value="ทดสอบการแจ้งเตือน"></div>
          <div class="field"><label>ข้อความ</label><textarea name="body" maxlength="300" rows="3">ถ้าเห็นข้อความนี้ แปลว่าการแจ้งเตือนบนเครื่องของคุณใช้งานได้แล้ว</textarea></div>
          <div class="help">ส่งเป็นการแจ้งเตือนเด้ง (Web Push) ไปทุกเครื่องที่ครูคนนี้เปิดการแจ้งเตือนไว้ · ห้ามใส่ชื่อหรือข้อมูลนักเรียน</div>`,
        onSubmit: async (v) => {
          const n = await Store.adminPush(u.id, v.title, v.body);
          UI.toast(n > 0 ? `ส่งแล้ว ${n} เครื่อง · ${u.name || ''}` : `${u.name || 'ครูคนนี้'} ยังไม่ได้เปิดการแจ้งเตือนบนเครื่องใด (ให้กด "เปิดการแจ้งเตือน" ที่หน้าแรกก่อน)`);
        } });
    },
    // admin only (button shown to admins; admin_temp_password checks the role and the admin's own password)
    // user, 16 Dec 2026: admins correct a teacher's title / name (RLS: admin only; the database checks 1–120 characters and logs it)
    'user-status': (el) => {
      const u = (Store.data.users || []).find((x) => x.id === el.dataset.id);
      if (!u) return;
      const cur = u.status || 'active';
      UI.dialog({ title: 'สถานะครู', size: 'sm', submitLabel: 'บันทึกสถานะ',
        body: `<p style="margin:0 0 10px"><b>${UI.esc(u.name || '—')}</b> <span class="muted small">${UI.esc(u.email || '')}</span></p>
          <div class="field">${Object.entries(STAFF_STATUS).map(([k, v]) => `<label class="check" style="padding:8px 0"><input type="radio" name="st" value="${k}" ${k === cur ? 'checked' : ''}> ${v}${k === 'active' ? ' <span class="muted small">(ใช้งานระบบได้ปกติ)</span>' : ' <span class="muted small">(เข้าใช้งานระบบไม่ได้)</span>'}</label>`).join('')}</div>
          <div class="notice">${icon('info', 'i16')}<span>ย้ายออก / ลาออก / เกษียณ: บัญชีถูกออกจากระบบทุกเครื่องทันที เข้าใหม่ไม่ได้ ข้อมูลที่ครูบันทึกไว้ยังอยู่ครบ · เปลี่ยนกลับเป็น "ปฏิบัติงาน" ได้ทุกเมื่อ · บันทึกไว้ในประวัติทะเบียนครู</span></div>`,
        onSubmit: async (v) => {
          if (!v.st || v.st === cur) return;
          await Store.setStaffStatus(u.id, v.st);
          UI.toast('เปลี่ยนสถานะเป็น "' + STAFF_STATUS[v.st] + '" แล้ว');
          App.render();
        } });
    },
    'user-rename': (el) => {
      const u = (Store.data.users || []).find((x) => x.id === el.dataset.id);
      if (!u) return;
      const TITLES = ['นาย', 'นาง', 'นางสาว', 'ว่าที่ร้อยตรี', 'ว่าที่ร้อยตรีหญิง', 'ดร.'];
      const cur = String(u.name || '').trim(), t0 = TITLES.slice().sort((a, b) => b.length - a.length).find((t) => cur.startsWith(t)) || '';
      UI.dialog({ title: 'แก้ไขชื่อ / คำนำหน้า', size: 'sm', submitLabel: 'บันทึก',
        body: `<p class="muted small" style="margin:0 0 10px">${UI.esc(u.email || '')}</p>
          <div class="field"><label>คำนำหน้า</label><select class="select" name="t"><option value="">(ไม่มี / พิมพ์ในช่องชื่อ)</option>${TITLES.map((t) => `<option${t === t0 ? ' selected' : ''}>${UI.esc(t)}</option>`).join('')}</select></div>
          <div class="field"><label>ชื่อ - นามสกุล <span class="req">*</span></label><input class="input" name="n" required maxlength="110" value="${UI.esc(cur.slice(t0.length).trim())}"></div>
          <div class="help">ชื่อนี้ใช้ในทะเบียนครู การจับคู่ห้อง / ระดับ และเอกสารที่ลงชื่อใหม่ · เอกสารที่บันทึกไปแล้วยังเป็นชื่อเดิม · บันทึกไว้ในประวัติทะเบียนครู</div>`,
        onSubmit: async (v) => {
          const name = ((v.t || '') + (v.n || '').trim()).replace(/\s+/g, ' ').trim();
          if (!(v.n || '').trim()) throw new Error('กรอกชื่อ - นามสกุล');
          if (name === cur) return;
          await Store.update('users', u.id, { name });
          if (Store.histLoaded) Store.ensureHistory('force');
          App.render();
        } });
    },
    'user-temp-pw': (el) => {
      const u = (Store.data.users || []).find((x) => x.id === el.dataset.id);
      if (!u) return;
      UI.dialog({ title: 'ตั้งรหัสผ่านชั่วคราว', size: 'sm', submitLabel: 'สร้างรหัสชั่วคราว',
        body: `<p style="margin:0 0 10px">ให้ <b>${UI.esc(u.name || '—')}</b> <span class="muted small">${UI.esc(u.email || '')}</span></p>
          <div class="notice">${icon('info', 'i16')}<span>ระบบดูรหัสผ่านเดิมไม่ได้ (เก็บแบบเข้ารหัส) จะสร้าง<b>รหัสใหม่แบบสุ่ม</b>ให้ 1 ชุด ใช้ได้ 24 ชั่วโมง · รหัสเดิมของครูใช้ไม่ได้อีก และบัญชีนี้ถูกออกจากระบบทุกเครื่อง · ครูเข้าด้วยรหัสนี้แล้วต้องตั้งรหัสผ่านของตัวเองทันที</span></div>
          <div class="field"><label>รหัสผ่านของคุณ (ผู้ดูแลระบบ) เพื่อยืนยัน</label><input name="pw" type="password" required autocomplete="current-password"></div>
          <div class="help">ยืนยันตัวตนครูก่อน (ต่อหน้า หรือโทรถาม) แล้วค่อยบอกรหัส · บันทึกไว้ในประวัติทะเบียนครู</div>`,
        onSubmit: async (v) => {
          const r = await Store.adminTempPassword(u.id, v.pw);
          if (r.result === 'locked') throw new Error('ใส่รหัสผ่านผิดหลายครั้ง · ลองใหม่ใน 15 นาที');
          if (r.result !== 'ok') throw new Error('รหัสผ่านของคุณไม่ถูกต้อง');
          const until = new Date(r.until).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' });
          setTimeout(() => {
            const d = UI.dialog({ title: 'รหัสผ่านชั่วคราว', size: 'sm', footer: '<button type="button" class="btn primary" data-close>เสร็จ</button>',
              body: `<p style="margin:0 0 6px">ของ <b>${UI.esc(u.name || '—')}</b> · อีเมลที่ใช้เข้า <b>${UI.esc(u.email || '')}</b></p>
                <div class="temp-pw" id="tp-code">${UI.esc(r.password)}</div>
                <button type="button" class="btn secondary sm" id="tp-copy">${icon('copy', 'i16')}คัดลอก</button>
                <div class="help" style="margin-top:10px">ใช้ได้ถึง ${UI.esc(until)} · แสดงครั้งนี้ครั้งเดียว (ปิดหน้าต่างแล้วดูอีกไม่ได้ ต้องสร้างใหม่) · ให้ครูเข้าระบบด้วยอีเมลข้างบน + รหัสนี้ แล้วตั้งรหัสผ่านของตัวเอง</div>` });
            d.form.querySelector('#tp-copy').addEventListener('click', async () => {
                try { await navigator.clipboard.writeText(r.password); UI.toast('คัดลอกแล้ว'); } catch (e) { UI.toast('คัดลอกไม่ได้ · จดจากหน้าจอแทน'); }
              });
          }, 0);
        } });
    },
    'ir-print': () => InfoReport.print(),
    'registry-promote': () => Pages.promoteDialog(),
    'registry-import': () => Pages.importDialog(),
    'registry-template': () => Pages.template(),
    'contact-template': () => Pages.contactTemplate(),
    'registry-export': () => Pages.exportCSV(),
    'report-export': () => Pages.reportExport(),
    backup: () => Pages.backupDialog(),
    'room-edit': (el) => Pages.roomDialog(el.dataset.id),
    'user-approve': (el) => Pages.approveRequest(el.dataset.id),
    'users-approve-all': () => Pages.approveAllDialog(),
    'users-bulk-role': () => Pages.bulkRoleDialog(),
    'users-bulk-apps': () => Pages.bulkAppsDialog(),
    'users-bulk-push': () => Pages.bulkPushDialog(),
    'staff-emails': () => Pages.staffEmailsDialog(),
    'users-bulk-delete': () => Pages.bulkDeleteDialog(),
    'apps-edit': (el) => Pages.appsDialog(el.dataset.id),
    'app-perms': (el) => Pages.appPermsDialog(el.dataset.app),
    'student-apps': (el) => Pages.studentAppsSet(el.dataset.app, el.dataset.set),
    'api-issue': () => ApiKeys.issueDialog(),
    'api-revoke': (el) => ApiKeys.revoke(el.dataset.id, el.dataset.name),
    'grade-edit': (el) => Pages.gradeDialog(el.dataset.id),
    'room-auto': async (el) => {
      el.disabled = true;
      try {
        const { done, missed, total } = await Pages.autoRooms();
        UI.toast(total ? `จับคู่ห้อง/ระดับชั้นได้ ${done} จาก ${total} คน${missed.length ? ' · ไม่พบชื่อ: ' + missed.join(', ') : ''}` : 'ครูทุกคนมีห้องที่ปรึกษาแล้ว');
        render();
      } catch (err) { fail(err); }
    },
    logout: () => Store.signOut(),
    'page-back': () => { backNow = backTo || { h: '#/', y: 0 }; location.hash = backNow.h; },
    'toggle-nav': () => document.querySelector('.shell').classList.toggle('nav-open'),
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || !ACTIONS[el.dataset.action]) return;
    e.preventDefault();
    // an action that fails (refused by the database, network) tells the user instead of failing silently
    const fail = (err) => UI.toast('ทำรายการไม่สำเร็จ: ' + (err && err.message ? err.message : err), 'error');
    try { const r = ACTIONS[el.dataset.action](el); if (r && typeof r.catch === 'function') r.catch(fail); } catch (err) { fail(err); }
  });

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.saApp) Pages.studentAppsSet(t.dataset.saApp, t.dataset.saG ? 'g' + t.dataset.saG + (t.checked ? '+' : '-') : (t.checked ? 'all' : 'off'));
    if (t.dataset.restoreRole) {
      const [app, role] = t.dataset.restoreRole.split('|');
      const rr = { ...(Store.s.restoreRoles || {}) };
      const set = new Set(rr[app] || []);
      if (t.checked) set.add(role); else set.delete(role);
      rr[app] = [...set];
      Store.saveSettings({ restoreRoles: rr }).then(() => UI.toast('บันทึกสิทธิ์กู้คืนแล้ว'), fail);
    }
    if (t.dataset.appToggle) {
      Store.saveSettings({ apps: { ...Store.s.apps, [t.dataset.appToggle]: t.checked } }).then(render, fail);
    }
    if (t.dataset.userRole) {
      const u = Store.data.users.find((x) => x.id === t.dataset.userRole);
      Store.update('users', u.id, { role: t.value }).then(async () => {
        let msg = 'เปลี่ยนสิทธิ์แล้ว · ' + u.name;
        // newly approved homeroom teacher: try to find their rooms from the advisor list
        if ((t.value === 'teacher' && !Store.roomsOf(u.id).length) || (t.value === 'grade_head' && !Store.gradesOf(u.id).length)) {
          const what = t.value === 'grade_head' ? 'ระดับชั้น' : 'ห้องที่ปรึกษา';
          const r = await Pages.autoRooms(u.id);
          msg += r.done ? ' · กำหนด' + what + 'ให้อัตโนมัติแล้ว' : ' · ไม่พบชื่อในรายชื่อ กรุณากำหนด' + what + 'เอง';
        }
        UI.toast(msg); render();
      }, fail);
    }
  });

  document.addEventListener('submit', (e) => {
    const f = e.target.closest('[data-form]');
    if (!f) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f).entries());
    let saving = Promise.resolve();
    if (f.dataset.form === 'threshold') {
      const b = Number(v.baseScore), w = Number(v.warnBelow), a = Number(v.alertBelow);
      if (!(b > 0 && a < w && w <= b)) { UI.toast('เกณฑ์ไม่ถูกต้อง: เสี่ยงสูง < เฝ้าระวัง ≤ คะแนนตั้งต้น'); return; }
      saving = Store.saveSettings({ baseScore: b, warnBelow: w, alertBelow: a });
    }
    if (f.dataset.form === 'term-dates') {
      const terms = {};
      Object.entries(v).forEach(([n, d]) => { const [k, p] = n.split('|'); if (d) (terms[k] = terms[k] || {})[p] = d; });
      const list = Object.entries(terms).sort((a, b) => ((a[1].start || '') < (b[1].start || '') ? -1 : 1));
      for (let i = 0; i < list.length; i++) {
        const [k, t] = list[i];
        if (!t.start || !t.end || t.start >= t.end) { UI.toast('วันของภาคเรียน ' + k + ' ไม่ถูกต้อง: ใส่วันเริ่มและวันสิ้นสุดให้ครบ และวันเริ่มต้องก่อนวันสิ้นสุด'); return; }
        if (i && list[i - 1][1].end >= t.start) { UI.toast('วันของภาคเรียน ' + list[i - 1][0] + ' และ ' + k + ' ไม่ถูกต้อง: ซ้อนกัน'); return; }
      }
      saving = Store.saveSettings({ terms });
    }
    if (f.dataset.form === 'term') saving = Store.saveSettings({ year: Number(v.year), term: Number(v.term) });
    if (f.dataset.form === 'parent-view') saving = Store.saveSettings({ parentView: { enabled: !!v.enabled, registry: !!v.registry, behavior: !!v.behavior, screening: v.screening, visits: v.visits, counsel: v.counsel, health: v.health, home_pin: (Store.s.parentView || {}).home_pin } });
    saving.then(() => { UI.toast('บันทึกการตั้งค่าแล้ว'); render(); }, fail);
  });

  /* Quick search: live suggestions while typing */
  const qs = document.getElementById('quick-search');
  const qsBox = document.getElementById('quick-results');
  let qsItems = [], qsActive = 0;
  function qsMatch(term) {
    const t = term.toLowerCase();
    const out = [];
    for (const s of Store.data.students) {
      const name = UI.fullName(s).toLowerCase();
      const hit = s.id.startsWith(t) ? 0 : s.id.includes(t) ? 1 : (s.first + ' ' + s.last).toLowerCase().includes(t) || name.includes(t) || (s.nick || '').toLowerCase().includes(t) ? 2 : -1;
      if (hit >= 0) out.push([hit, s]);
    }
    out.sort((a, b) => a[0] - b[0] || (a[1].status === 'studying' ? 0 : 1) - (b[1].status === 'studying' ? 0 : 1) || a[1].id.localeCompare(b[1].id));
    return { total: out.length, list: out.slice(0, 8).map((x) => x[1]) };
  }
  function qsClose() { qsBox.hidden = true; qsItems = []; }
  function qsGo(href) { qsClose(); qs.value = ''; qs.blur(); location.hash = href; }
  function qsDraw() {
    if (qs.dataset.mode === 'staff') { // ทะเบียนครู: filter the staff list in place, no student suggestions
      qsClose(); const tf = document.getElementById('tf-q');
      if (tf && tf.value !== qs.value) { tf.value = qs.value; tf.dispatchEvent(new Event('input', { bubbles: true })); }
      return;
    }
    const v = qs.value.trim();
    if (!v || !Store.data) return qsClose();
    const { total, list } = qsMatch(v);
    qsItems = list.map((s) => '#/student/' + s.id);
    qsItems.push('#/search?q=' + encodeURIComponent(v));
    qsActive = 0;
    qsBox.innerHTML = (list.length ? list.map((s, i) => `<a class="qs-item ${i === 0 ? 'on' : ''}" href="#/student/${esc(s.id)}" data-i="${i}">
        <span class="mono">${esc(s.id)}</span><span class="grow">${esc(UI.fullName(s))}</span><span class="muted small">${UI.klass(s)}${s.no ? ' เลขที่ ' + s.no : ''}</span>${s.status !== 'studying' ? UI.statusBadge(s.status) : ''}</a>`).join('')
      : '<div class="qs-empty">ไม่พบนักเรียนที่ตรงกับคำค้น</div>') +
      `<a class="qs-item qs-all ${list.length ? '' : 'on'}" href="${qsItems[qsItems.length - 1]}" data-i="${qsItems.length - 1}">${icon('search', 'i16')}<span class="grow">ดูผลการค้นหาทั้งหมด${total > list.length ? ` (${total.toLocaleString()} คน)` : ''}</span></a>`;
    if (!list.length) qsActive = qsItems.length - 1;
    qsBox.hidden = false;
    UI.refreshIcons();
  }
  function qsMove(d) {
    if (!qsItems.length) return;
    qsActive = (qsActive + d + qsItems.length) % qsItems.length;
    qsBox.querySelectorAll('.qs-item').forEach((el) => el.classList.toggle('on', Number(el.dataset.i) === qsActive));
  }
  qs.addEventListener('input', qsDraw);
  qs.addEventListener('focus', qsDraw);
  qs.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); qsMove(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); qsMove(-1); }
    else if (e.key === 'Escape') { qsClose(); qs.blur(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (qs.dataset.mode === 'staff') { const l = document.getElementById('tf-list'); if (l) l.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      const v = qs.value.trim();
      if (!v) return;
      if (qsItems.length) return qsGo(qsItems[qsActive]);
      qsGo(Store.student(v) ? '#/student/' + v : '#/search?q=' + encodeURIComponent(v));
    }
  });
  qsBox.addEventListener('mousedown', (e) => { const a = e.target.closest('.qs-item'); if (a) { e.preventDefault(); qsGo(a.getAttribute('href')); } });
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('.quick-search')) qsClose(); });

  /* ---------- loading screen (user, 29 Nov 2026, with a clip: "หน้าโหลด … ให้โหลดข้อมูลในเว็บเราก่อนค่อยเปิด") ----------
     shown by index.html from the first paint; it fades out once the first real screen is ready (app, sign-in, parent page, TV) */
  const splashAt = performance.now();
  function splashText(t) { const el = document.getElementById('splash-text'); if (el) el.firstChild.nodeValue = t; }
  function hideSplash() {
    const el = document.getElementById('splash');
    if (!el || el.classList.contains('out')) return;
    // fast (user, 29 Nov 2026: "เอาแบบเร็ว โหลดแล้วเมนูต่างๆ พร้อมคลิก"): ≥ 0.3 s so it does not flash, clicks pass through as soon as it fades
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 260); }, Math.max(0, 300 - (performance.now() - splashAt)));
  }

  /* ---------- Sign-in ---------- */
  const gateEl = document.getElementById('gate');
  let heroTimer = null;
  function gate(html, light = false, auth = false) {
    if (heroTimer) { clearInterval(heroTimer); heroTimer = null; }
    gateEl.innerHTML = '<h1 class="sr-only">ระบบกิจการนักเรียน · Student Life – Thk</h1>' + html;
    gateEl.classList.toggle('light', light);
    gateEl.classList.toggle('auth-mode', auth);
    if (!auth) document.documentElement.lang = 'th';
    gateEl.hidden = false;
    document.querySelector('.shell').hidden = true;
    UI.refreshIcons();
    hideSplash();
  }
  const BRAND = `<div class="brand-row"><div class="brand-mark"><img src="img/brand.webp?v=20261208i" alt=""></div><div><b>STUDENT LIFE</b><span>กลุ่มบริหารกิจการนักเรียน · ร.ร.ธรรมศาสตร์คลองหลวงวิทยาคม</span></div></div>`;

  /* ---- sign-in pages in Thai or English (TH/EN switch; the rest of the site stays Thai) ---- */
  const SCHOOL_TH = 'ร.ร.ธรรมศาสตร์คลองหลวงวิทยาคม', SCHOOL_EN = 'Thammasat Klongluang Wittayakom School';
  const L = {
    th: {
      school: 'โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม', dept: 'กลุ่มบริหารกิจการนักเรียน · Student Life',
      title1: 'ระบบกิจการนักเรียน', title2: 'ครบในที่เดียว',
      lead: 'พฤติกรรม ดูแลช่วยเหลือ ให้คำปรึกษา ห้องพยาบาล และผู้ปกครอง ข้อมูลนักเรียนเชื่อมกันทุกงาน',
      chips: ['พฤติกรรม & คะแนน', 'ดูแลช่วยเหลือ', 'ศูนย์ให้คำปรึกษาฯ', 'บุหรี่ / สารเสพติด', 'ห้องพยาบาล', 'ผู้ปกครอง'],
      stats: ['นักเรียน', 'ห้องเรียน', 'บุคลากรในระบบ'], slides: 'ภาพประกอบ', slide: 'ภาพที่',
      secure: 'ข้อมูลเข้ารหัส · เห็นเฉพาะส่วนที่มีสิทธิ์', foot: '© 2569 กลุ่มบริหารกิจการนักเรียน · ' + SCHOOL_TH, langLabel: 'ภาษา',
      tabStaff: 'บุคลากร', tabParent: 'นักเรียน',
      welcome: 'ยินดีต้อนรับกลับ', welcomeSub: 'เข้าสู่ระบบกิจการนักเรียน · ' + SCHOOL_TH,
      signupT: 'สมัครใช้งาน', signupSub: 'สำหรับครูและบุคลากร · ผู้ดูแลระบบจะอนุมัติสิทธิ์ให้',
      parentT: 'สำหรับนักเรียน / ผู้ปกครอง', parentSub: 'ดูข้อมูลนักเรียน · ขออนุญาตออกนอกโรงเรียน · ' + SCHOOL_TH,
      parentHow: 'ใช้ <b>รหัสนักเรียน</b> และ <b>เลขประจำตัวประชาชน 13 หลักของนักเรียน</b> เข้าได้ทุกครั้ง ไม่ต้องตั้งรหัสผ่าน',
      studentId: 'รหัสนักเรียน', studentIdTitle: 'รหัสนักเรียน 5 หลัก', cid: 'เลขประจำตัวประชาชนของนักเรียน', cidTitle: 'เลขประจำตัวประชาชน 13 หลัก',
      cidPh: '13 หลัก', showDigits: 'แสดงตัวเลข', digits: 'หลัก', cidLen: (n) => `เลขประจำตัวประชาชนต้องมี 13 หลัก (ตอนนี้ ${n} หลัก)`,
      signIn: 'เข้าสู่ระบบ', signingIn: 'กำลังเข้าสู่ระบบ…', working: 'กำลังดำเนินการ…',
      staffAlt: 'ครูและบุคลากร เข้าสู่ระบบด้วยอีเมล', parentAlt: 'นักเรียน / ผู้ปกครอง เข้าด้วยรหัสนักเรียน',
      name: 'ชื่อ – นามสกุล', email: 'อีเมล', password: 'รหัสผ่าน', showPw: 'แสดงรหัสผ่าน', hidePw: 'ซ่อนรหัสผ่าน',
      or: 'หรือ', google: 'เข้าสู่ระบบด้วยบัญชี Google', googleUp: 'สมัครด้วยบัญชี Google', googleGo: 'กำลังไปที่ Google…',
      googleOff: 'ยังไม่ได้เปิดการเข้าสู่ระบบด้วย Google — ใช้อีเมลและรหัสผ่านไปก่อน หรือแจ้งผู้ดูแลระบบ',
      googleFail: 'เข้าสู่ระบบด้วย Google ไม่สำเร็จ กรุณาลองใหม่ หรือใช้อีเมลและรหัสผ่าน',
      forgot: 'ลืมรหัสผ่าน?', remember: 'จดจำฉัน 30 วัน', rememberHint: 'ถ้าปิดไว้ จะออกจากระบบเมื่อปิดเบราว์เซอร์ (เหมาะกับเครื่องที่ใช้ร่วมกัน)',
      haveAcct: 'มีบัญชีแล้ว?', noAcct: 'ยังไม่มีบัญชี?', approveNote: 'ผู้ดูแลระบบจะอนุมัติสิทธิ์ให้',
      pwRules: ['อย่างน้อย 8 ตัวอักษร', 'มีตัวอังกฤษพิมพ์เล็ก (a–z) อย่างน้อย 1 ตัว', 'มีตัวอังกฤษพิมพ์ใหญ่ (A–Z) อย่างน้อย 1 ตัว', 'มีตัวเลข (0–9) อย่างน้อย 1 ตัว'],
      pwNotOk: 'รหัสผ่านยังไม่ครบเงื่อนไข · ดูรายการสีแดงใต้ช่องรหัสผ่าน',
      forgotT: 'ลืมรหัสผ่าน', forgotSub: 'กรอกอีเมลที่ใช้สมัคร ระบบจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ไปให้',
      sendLink: 'ส่งลิงก์ตั้งรหัสผ่านใหม่', back: 'กลับไปหน้าเข้าสู่ระบบ',
      sent: (m) => `ถ้า <b>${m}</b> มีบัญชีในระบบ ลิงก์ตั้งรหัสผ่านใหม่ถูกส่งไปแล้ว เปิดอีเมลจาก <b>ระบบกิจการนักเรียน THK</b> แล้วกดลิงก์ภายใน 1 ชั่วโมง`,
      junk: '<b>ไม่เจออีเมล?</b> ดูในโฟลเดอร์ <b>จดหมายขยะ / สแปม</b> (Junk / Spam) อีเมลจากระบบมักไปอยู่ที่นั่น เจอแล้วกด <b>"ไม่ใช่สแปม"</b> เพื่อให้ครั้งต่อไปเข้ากล่องจดหมายปกติ',
      mailNote: 'อีเมลอาจใช้เวลา 1–2 นาที และอาจไปอยู่ในโฟลเดอร์จดหมายขยะ · ถ้าไม่ได้รับภายใน 10 นาที ติดต่อผู้ดูแลระบบ',
      newPwT: 'ตั้งรหัสผ่านใหม่', newPwSub: 'ตั้งรหัสผ่านใหม่ แล้วเข้าใช้งานได้ทันที', newPw: 'รหัสผ่านใหม่', confirmPw: 'ยืนยันรหัสผ่านใหม่',
      pwMismatch: 'รหัสผ่านทั้งสองช่องไม่ตรงกัน', savePw: 'บันทึกรหัสผ่านใหม่', pwSaved: 'เปลี่ยนรหัสผ่านเรียบร้อยแล้ว',
      linkExpired: 'ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว กรุณาขอลิงก์ใหม่', askAgain: 'ขอลิงก์ใหม่',
      signedUpMail: 'สมัครเรียบร้อย — กรุณาเปิดอีเมลแล้วกดลิงก์ยืนยัน จากนั้นเข้าสู่ระบบที่นี่',
      signedUpT: 'สมัครเรียบร้อยแล้ว · ขั้นต่อไปตรวจอีเมล', mailSentTo: 'ระบบส่งอีเมลยืนยันไปที่',
      signupSteps: ['เปิดกล่องจดหมายของอีเมลนี้ (ถ้าไม่เจอ ให้ดูในโฟลเดอร์ <b>สแปม / จดหมายขยะ</b> หรือแท็บ <b>โปรโมชัน</b>)', 'เปิดอีเมลเรื่อง <b>ยืนยันอีเมล</b> แล้วกดลิงก์ยืนยันในอีเมล', 'กลับมาที่หน้านี้ แล้ว <b>เข้าสู่ระบบ</b> ด้วยอีเมลและรหัสผ่านที่เพิ่งตั้ง', 'รอผู้ดูแลระบบอนุมัติสิทธิ์ แล้วจะเข้าใช้งานได้'],
      memberT: 'อีเมลนี้เป็นสมาชิกแล้ว', memberIs: 'มีบัญชีในระบบแล้ว ไม่ต้องสมัครใหม่', cancel: 'ยกเลิก',
      memberHint: 'อีเมลนี้มีบัญชีแล้ว · ถ้าเคยสมัครด้วย Google ให้กดปุ่ม "เข้าสู่ระบบด้วยบัญชี Google" · ถ้าจำรหัสผ่านไม่ได้ ให้กด "ลืมรหัสผ่าน?"',
      gotIt: 'เข้าใจแล้ว', signedUpToast: 'สมัครใช้งานเรียบร้อยแล้ว · รอผู้ดูแลระบบอนุมัติสิทธิ์',
      parentErr: { invalid: 'รหัสนักเรียนหรือเลขประจำตัวประชาชนไม่ถูกต้อง', locked: 'ลองผิดหลายครั้งเกินไป กรุณารอ 1 ชั่วโมงแล้วลองใหม่ หรือติดต่อครูที่ปรึกษา', inactive: 'นักเรียนคนนี้ไม่ได้อยู่ในสถานะกำลังศึกษา กรุณาติดต่อโรงเรียน', other: 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่' },
    },
    en: {
      school: SCHOOL_EN, dept: 'Student Affairs Division',
      title1: 'Student Life', title2: 'all in one place',
      lead: 'Behaviour, student care, counselling, the nurse room and parents: every task shares one student record.',
      chips: ['Behaviour & points', 'Student care', 'Counselling', 'Tobacco & drugs', 'Nurse room', 'Parents'],
      stats: ['Students', 'Classrooms', 'Staff in the system'], slides: 'Illustrations', slide: 'Slide',
      secure: 'Encrypted · you see only what your role allows', foot: '© 2026 Student Affairs Division · ' + SCHOOL_EN, langLabel: 'Language',
      tabStaff: 'Staff', tabParent: 'Students',
      welcome: 'Welcome back', welcomeSub: 'Sign in to Student Life · ' + SCHOOL_EN,
      signupT: 'Create an account', signupSub: 'For teachers and staff · an administrator approves your access',
      parentT: 'For students / parents', parentSub: 'Student records · leave requests · ' + SCHOOL_EN,
      parentHow: "Use the <b>student ID</b> and the <b>student's 13-digit national ID</b> every time. No password needed.",
      studentId: 'Student ID', studentIdTitle: '5-digit student ID', cid: "Student's national ID", cidTitle: '13-digit national ID',
      cidPh: '13 digits', showDigits: 'Show digits', digits: 'digits', cidLen: (n) => `The national ID has 13 digits (you typed ${n})`,
      signIn: 'Sign in', signingIn: 'Signing in…', working: 'Working…',
      staffAlt: 'Teachers and staff: sign in with email', parentAlt: 'Students / parents: sign in with the student ID',
      name: 'Full name', email: 'Email', password: 'Password', showPw: 'Show password', hidePw: 'Hide password',
      or: 'or', google: 'Sign in with Google', googleUp: 'Sign up with Google', googleGo: 'Opening Google…',
      googleOff: 'Google sign-in is not turned on yet. Use your email and password, or contact the administrator.',
      googleFail: 'Google sign-in did not work. Please try again, or use your email and password.',
      forgot: 'Forgot password?', remember: 'Remember me for 30 days', rememberHint: 'If off, you are signed out when the browser closes (good for shared computers)',
      haveAcct: 'Already have an account?', noAcct: 'No account yet?', approveNote: 'an administrator approves it',
      pwRules: ['At least 8 characters', 'At least 1 lowercase letter (a–z)', 'At least 1 uppercase letter (A–Z)', 'At least 1 digit (0–9)'],
      pwNotOk: 'The password does not meet the rules yet · see the red items under the password',
      forgotT: 'Reset your password', forgotSub: 'Enter the email you signed up with and we will send you a link to set a new password.',
      sendLink: 'Send reset link', back: 'Back to sign in',
      sent: (m) => `If <b>${m}</b> has an account, a reset link is on its way. Open the email from <b>ระบบกิจการนักเรียน THK</b> and use the link within 1 hour.`,
      junk: '<b>Can’t find it?</b> Look in your <b>Junk / Spam</b> folder; system emails often land there. Mark it <b>"Not spam"</b> so the next one reaches your inbox.',
      mailNote: 'The email can take 1–2 minutes and may land in Junk. If nothing arrives within 10 minutes, contact the administrator.',
      newPwT: 'Set a new password', newPwSub: 'Choose a new password and you are signed in right away.', newPw: 'New password', confirmPw: 'Confirm new password',
      pwMismatch: 'The two passwords do not match', savePw: 'Save new password', pwSaved: 'Your password has been changed',
      linkExpired: 'This link has expired or was already used. Please ask for a new one.', askAgain: 'Ask for a new link',
      signedUpMail: 'Account created. Open your email, click the confirmation link, then sign in here.',
      signedUpT: 'Account created · check your email next', mailSentTo: 'A confirmation email was sent to',
      signupSteps: ['Open the inbox of this email (if it is not there, look in <b>Spam / Junk</b> or <b>Promotions</b>)', 'Open the email about <b>confirming your email</b> and click its link', 'Come back to this page and <b>sign in</b> with the email and password you just set', 'Wait for an administrator to approve your access'],
      memberT: 'You already have an account', memberIs: 'already has an account. No need to sign up again.', cancel: 'Cancel',
      memberHint: 'This email already has an account · if you signed up with Google, use "Sign in with Google" · if you forgot the password, use "Forgot password?"',
      gotIt: 'Got it', signedUpToast: 'Account created · waiting for administrator approval',
      parentErr: { invalid: 'The student ID or national ID is not correct', locked: 'Too many wrong tries. Wait 1 hour and try again, or contact the homeroom teacher', inactive: 'This student is not currently enrolled. Please contact the school', other: 'Sign-in failed. Please try again' },
    },
  };
  let lang = 'th';
  try { if (localStorage.getItem('sa-lang') === 'en') lang = 'en'; } catch (e) { /* storage blocked */ }
  const t = (k) => (L[lang][k] !== undefined ? L[lang][k] : L.th[k]);
  let redraw = null; // re-renders the current sign-in screen after a language change

  /* ---- sign-in page: hero panel (left) + form (right) ---- */
  const HERO_ART = [
    // school building
    `<svg viewBox="0 0 600 520" fill="none"><circle cx="460" cy="90" r="58" fill="#fff" opacity=".14"/><path d="M300 112V32" stroke="#fff" stroke-opacity=".55" stroke-width="4"/><path d="M302 32h52l-12 15 12 15h-52z" fill="#C70E14" opacity=".9"/>
      <path d="M110 220 300 112l190 108z" fill="#fff" opacity=".16"/><rect x="130" y="218" width="340" height="250" rx="6" fill="#fff" opacity=".10"/><rect x="20" y="300" width="110" height="168" rx="6" fill="#fff" opacity=".07"/><rect x="470" y="280" width="120" height="188" rx="6" fill="#fff" opacity=".07"/>
      <circle cx="300" cy="182" r="24" fill="#fff" opacity=".3"/><path d="M300 168v15l10 7" stroke="#111770" stroke-width="4" stroke-linecap="round"/>
      ${[0, 1, 2, 3].map((r) => [0, 1, 2, 3, 4, 5].map((c) => `<rect x="${150 + c * 52}" y="${238 + r * 46}" width="34" height="28" rx="3" fill="#fff" opacity="${(r * 6 + c) % 5 === 1 ? '.45' : '.2'}"/>`).join('')).join('')}
      <rect x="276" y="424" width="48" height="44" rx="4" fill="#fff" opacity=".3"/><path d="M0 468h600" stroke="#fff" stroke-opacity=".25" stroke-width="3"/></svg>`,
    // dashboard
    `<svg viewBox="0 0 600 520" fill="none"><rect x="70" y="120" width="420" height="270" rx="18" fill="#fff" opacity=".13"/><rect x="100" y="150" width="170" height="14" rx="7" fill="#fff" opacity=".35"/>
      ${[90, 150, 120, 200, 165].map((h, i) => `<rect x="${110 + i * 50}" y="${360 - h}" width="32" height="${h}" rx="6" fill="#fff" opacity="${i === 3 ? '.6' : '.3'}"/>`).join('')}
      <circle cx="420" cy="260" r="48" stroke="#fff" stroke-opacity=".2" stroke-width="16"/><path d="M420 212a48 48 0 0 1 45 64" stroke="#C70E14" stroke-width="16" stroke-linecap="round" opacity=".9"/>
      <rect x="360" y="40" width="210" height="64" rx="14" fill="#fff" opacity=".2"/><circle cx="394" cy="72" r="16" fill="#fff" opacity=".55"/><path d="m386 72 6 6 11-12" stroke="#111770" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="422" y="64" width="120" height="14" rx="7" fill="#fff" opacity=".4"/>
      <rect x="40" y="340" width="190" height="120" rx="16" fill="#fff" opacity=".16"/><path d="M62 425c30-28 50 8 80-14s40-26 66-6" stroke="#fff" stroke-opacity=".6" stroke-width="5" stroke-linecap="round"/></svg>`,
    // parents on the phone
    `<svg viewBox="0 0 600 520" fill="none"><rect x="330" y="60" width="190" height="370" rx="30" fill="#fff" opacity=".14"/><rect x="350" y="96" width="150" height="90" rx="14" fill="#fff" opacity=".22"/><circle cx="425" cy="141" r="26" fill="#fff" opacity=".45"/>
      ${[0, 1, 2].map((i) => `<rect x="350" y="${206 + i * 52}" width="150" height="38" rx="10" fill="#fff" opacity=".18"/><rect x="364" y="${219 + i * 52}" width="${[90, 70, 105][i]}" height="12" rx="6" fill="#fff" opacity=".45"/>`).join('')}
      <path d="M190 150 270 180v70c0 52-36 86-80 100-44-14-80-48-80-100v-70z" fill="#fff" opacity=".16"/><path d="m158 248 22 22 44-48" stroke="#fff" stroke-opacity=".75" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  ];
  const HERO_ICONS = ['clipboard-pen', 'hand-heart', 'messages-square', 'cigarette-off', 'bed', 'users'];
  let heroStats = null;
  const welcome = (title, sub) => `<div class="auth-welcome"><div class="auth-logo"><img src="img/brand-full.webp?v=20261208i" alt="Student Life"></div><h2>${title}</h2><p class="muted">${sub}</p></div>`;
  const field = (ic, inner, eye = false) => `<div class="input-ic">${icon(ic, 'i16')}${inner}${eye ? `<button type="button" class="eye" data-eye aria-label="${t('showPw')}">${icon('eye', 'i16')}</button>` : ''}</div>`;
  const notice = (ic, html, cls = '') => `<div class="notice ${cls}">${icon(ic, 'i16')}<span>${html}</span></div>`;
  function authGate(formHtml) {
    document.documentElement.lang = lang;
    gate(`<div class="auth">
      <aside class="auth-hero">
        <div class="auth-art" aria-hidden="true">${HERO_ART.map((a, i) => `<div class="auth-slide${i ? '' : ' on'}">${a}</div>`).join('')}</div>
        <div class="auth-hero-top"><div class="brand-mark"><img src="img/brand.webp?v=20261208i" alt=""></div><div><b>${t('school')}</b><span>${t('dept')}</span></div></div>
        <div class="auth-hero-body">
          <span class="auth-pill">${icon('sparkles', 'i16')} Student Life – Thk</span>
          <div class="auth-title">${t('title1')}<br><em>${t('title2')}</em></div>
          <p class="auth-lead">${t('lead')}</p>
          <div class="auth-chips">${HERO_ICONS.map((ic, i) => `<span>${icon(ic, 'i16')}${t('chips')[i]}</span>`).join('')}</div>
          <div class="auth-stats" id="auth-stats">${[['graduation-cap', 'students'], ['school', 'rooms'], ['users', 'staff']].map(([ic, k], i) => `<div class="auth-stat">${icon(ic, 'i16')}<b data-k="${k}">–</b><span>${t('stats')[i]}</span></div>`).join('')}</div>
        </div>
        <div class="auth-dots" role="group" aria-label="${t('slides')}">${HERO_ART.map((_, i) => `<button type="button" class="${i ? '' : 'on'}" data-slide="${i}" aria-label="${t('slide')} ${i + 1}"></button>`).join('')}</div>
      </aside>
      <section class="auth-side">
        <div class="auth-side-top">${icon('shield-check', 'i16')}<span>${t('secure')}</span>
          <div class="lang-switch" role="group" aria-label="${t('langLabel')}"><button type="button" data-lang="th" class="${lang === 'th' ? 'on' : ''}" aria-pressed="${lang === 'th'}" lang="th">TH</button><button type="button" data-lang="en" class="${lang === 'en' ? 'on' : ''}" aria-pressed="${lang === 'en'}" lang="en">EN</button></div></div>
        <div class="auth-form-wrap">${formHtml}</div>
        <div class="auth-foot">${t('foot')}</div>
      </section></div>`, false, true);
    // slides change every 6 s (not with reduced motion); dots switch them
    const slides = gateEl.querySelectorAll('.auth-slide'), dots = gateEl.querySelectorAll('.auth-dots button');
    let cur = 0;
    const show = (n) => { cur = (n + slides.length) % slides.length; slides.forEach((x, i) => x.classList.toggle('on', i === cur)); dots.forEach((x, i) => x.classList.toggle('on', i === cur)); };
    dots.forEach((d) => d.addEventListener('click', () => show(+d.dataset.slide)));
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) heroTimer = setInterval(() => { if (!document.hidden) show(cur + 1); }, 6000);
    // TH / EN
    gateEl.querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.lang === lang) return;
      lang = b.dataset.lang;
      try { localStorage.setItem('sa-lang', lang); } catch (e) { /* storage blocked */ }
      if (redraw) redraw();
      const again = gateEl.querySelector(`[data-lang="${lang}"]`); if (again) again.focus();
    }));
    // password eye buttons
    gateEl.querySelectorAll('[data-eye]').forEach((b) => b.addEventListener('click', () => {
      const inp = b.parentElement.querySelector('input'); const on = inp.type === 'password';
      inp.type = on ? 'text' : 'password'; b.setAttribute('aria-label', t(on ? 'hidePw' : 'showPw'));
      b.innerHTML = icon(on ? 'eye-off' : 'eye', 'i16'); UI.refreshIcons();
    }));
    // counts (no personal data), fetched once per page load
    const box = gateEl.querySelector('#auth-stats');
    const fill = (st) => { if (!st) { box.hidden = true; return; } box.querySelectorAll('[data-k]').forEach((b) => { b.textContent = Number(st[b.dataset.k] || 0).toLocaleString(lang === 'en' ? 'en-US' : 'th-TH'); }); };
    if (heroStats) fill(heroStats);
    else Store.loginStats().then((st) => { heroStats = st; if (gateEl.contains(box)) fill(st); }).catch(() => fill(null));
  }

  const tabsHtml = (parent) => `<div class="login-tabs"><button type="button" class="${parent ? '' : 'on'}" data-login="in">${icon('briefcase', 'i16')}${t('tabStaff')}</button><button type="button" class="${parent ? 'on' : ''}" data-login="parent">${icon('graduation-cap', 'i16')}${t('tabParent')}</button></div>`;
  const GOOGLE_G = '<svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>';
  const googleBtn = (up) => `<div class="auth-or"><span>${t('or')}</span></div><button type="button" class="btn auth-google" data-google><span class="g">${GOOGLE_G}</span><span>${t(up ? 'googleUp' : 'google')}</span></button>`;
  const submitBtn = (label) => `<button class="btn primary" type="submit">${label} ${icon('arrow-right', 'i16')}</button>`;
  const busy = (btn, on, label) => { btn.disabled = on; btn.innerHTML = on ? esc(t('working')) : `${esc(label)} ${icon('arrow-right', 'i16')}`; if (!on) UI.refreshIcons(); };
  const msgText = (msg) => (typeof msg === 'function' ? msg() : msg);

  // parent sign-in: student ID + the student's national ID, every time (no password to remember)
  function parentScreen(mode = 'parent', msg = '') {
    redraw = () => parentScreen(mode, msg);
    authGate(`<form class="login auth-form" id="login-form" novalidate>${welcome(t('parentT'), t('parentSub'))}${tabsHtml(true)}
      <div class="first-steps-plain muted small">${t('parentHow')}</div>
      ${msg ? notice('info', esc(msgText(msg))) : ''}
      <div id="login-err"></div>
      <div class="field"><label>${t('studentId')} <span class="req">*</span></label><div class="input-ic">${icon('hash', 'i16')}<input class="input mono" name="studentId" required inputmode="numeric" pattern="[0-9]{5}" maxlength="5" title="${t('studentIdTitle')}" oninput="this.value=this.value.replace(/[^0-9]/g,'').slice(0,5)" autocomplete="username"></div></div>
      <div class="field"><label>${t('cid')} <span class="req">*</span></label><div class="input-ic">${icon('id-card', 'i16')}<input class="input mono" type="password" name="cid" required inputmode="numeric" pattern="[0-9A-Za-z]{13}" maxlength="13" title="${t('cidTitle')}" autocomplete="current-password" placeholder="${t('cidPh')}"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:6px"><label class="small muted" style="display:flex;gap:6px;align-items:center;cursor:pointer"><input type="checkbox" id="cid-show"> ${t('showDigits')}</label><span class="small muted" id="cid-count">0/13 ${t('digits')}</span></div></div>
      ${submitBtn(t('signIn'))}
      <a href="#" class="auth-alt" data-login="in">${icon('briefcase', 'i16')} ${t('staffAlt')}</a>
    </form>`);
    const form = document.getElementById('login-form');
    bindTabs(form);
    form.querySelector('#cid-show').addEventListener('change', (e) => { form.cid.type = e.target.checked ? 'text' : 'password'; });
    // keep exactly what the server accepts: 13 letters/digits, spaces and dashes dropped (pasted "1-2345-…" still works)
    const cidCount = form.querySelector('#cid-count');
    const cleanCid = () => { form.cid.value = form.cid.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 13); const n = form.cid.value.length; cidCount.textContent = n + '/13 ' + t('digits'); cidCount.style.color = n === 13 ? 'var(--green-700, #15803d)' : ''; };
    form.cid.addEventListener('input', cleanCid);
    form.cid.addEventListener('paste', (e) => { const x = (e.clipboardData || window.clipboardData).getData('text'); if (x) { e.preventDefault(); form.cid.value = x; cleanCid(); } });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      cleanCid();
      if (form.cid.value.length !== 13) { document.getElementById('login-err').innerHTML = notice('alert-circle', esc(t('cidLen')(form.cid.value.length)), 'danger'); UI.refreshIcons(); form.cid.focus(); return; }
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const v = Object.fromEntries(new FormData(form).entries());
      const btn = form.querySelector('button[type=submit]');
      busy(btn, true); btn.textContent = t('signingIn');
      try {
        await Store.parentSignIn(v.studentId.trim(), v.cid.replace(/[\s-]/g, ''));
        boot();
      } catch (err) {
        busy(btn, false, t('signIn'));
        const pe = t('parentErr');
        document.getElementById('login-err').innerHTML = notice('alert-circle', esc(pe[err.message] || pe.other), 'danger');
        UI.refreshIcons();
      }
    });
  }
  function bindTabs(form) {
    form.querySelectorAll('[data-login]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      const m = a.dataset.login;
      if (m === 'parent' || m === 'activate') parentScreen('parent'); else loginScreen(m);
    }));
  }

  // password rules for staff (same as the Supabase Auth policy: 8+ chars, lower + upper case letter, digit)
  const PW_KEYS = ['len', 'lower', 'upper', 'digit'];
  const pwMissing = (p) => [p.length >= 8 ? '' : 'len', /[a-z]/.test(p) ? '' : 'lower', /[A-Z]/.test(p) ? '' : 'upper', /[0-9]/.test(p) ? '' : 'digit'].filter(Boolean);
  const pwRulesHtml = () => `<ul class="pw-rules" data-pw-rules>${PW_KEYS.map((k, i) => `<li data-rule="${k}">${icon('circle', 'i16')}<span>${t('pwRules')[i]}</span></li>`).join('')}</ul>`;
  function bindRules(form, input) {
    const box = form.querySelector('[data-pw-rules]');
    const paint = (showMissing) => {
      const miss = pwMissing(input.value);
      box.querySelectorAll('[data-rule]').forEach((li) => {
        const ok = !miss.includes(li.dataset.rule);
        li.className = ok ? 'ok' : (showMissing ? 'bad' : '');
        li.querySelector('svg, i').outerHTML = icon(ok ? 'circle-check' : (showMissing ? 'circle-x' : 'circle'), 'i16');
      });
      UI.refreshIcons();
      return miss;
    };
    input.addEventListener('input', () => paint(false));
    return paint;
  }

  // Supabase Auth messages are English; show a sentence that says what to do
  const AUTH_ERRORS = [
    [/Invalid login/i, 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', 'Wrong email or password'],
    [/banned/i, 'บัญชีนี้ปิดการใช้งานแล้ว (ย้ายออก / ลาออก / เกษียณ) · ถ้าไม่ถูกต้อง ติดต่อผู้ดูแลระบบ', 'This account is disabled (moved / resigned / retired). Contact the administrator if this is wrong'],
    [/not confirmed/i, 'ยังไม่ได้ยืนยันอีเมล — กรุณาเปิดลิงก์ในอีเมลก่อน', 'Your email is not confirmed yet. Open the link in the email first'],
    [/different from the old/i, 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม', 'The new password must be different from the old one'],
    [/Password should contain|Password should be at least|weak.?password/i, 'รหัสผ่านต้องมีอย่างน้อย 8 ตัว และมีตัวอังกฤษพิมพ์เล็ก พิมพ์ใหญ่ และตัวเลข เช่น Thk12345', 'Use at least 8 characters with a lowercase letter, an uppercase letter and a digit, e.g. Thk12345'],
    [/pwned|leaked|known to be weak|compromised/i, 'รหัสผ่านนี้ง่ายเกินไปหรือเคยรั่วไหล กรุณาตั้งรหัสผ่านใหม่', 'This password is too common or has leaked. Please choose another'],
    [/already registered|already exists/i, 'อีเมลนี้สมัครไว้แล้ว — กด "เข้าสู่ระบบ" แทน หรือติดต่อผู้ดูแลระบบ', 'This email already has an account. Sign in instead, or contact the administrator'],
    [/email rate limit/i, 'ระบบส่งอีเมลครบจำนวนต่อชั่วโมงแล้ว — กรุณาลองใหม่ในอีกประมาณ 1 ชั่วโมง หรือแจ้งผู้ดูแลระบบ', 'The hourly email limit has been reached. Try again in about an hour, or contact the administrator'],
    [/rate limit|too many|security purposes/i, 'มีการส่งคำขอบ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่ หรือติดต่อผู้ดูแลระบบ', 'Too many requests. Wait a moment and try again, or contact the administrator'],
    [/session missing|expired|invalid.*(token|flow)/i, 'ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว กรุณาขอลิงก์ใหม่', 'This link has expired or was already used. Please ask for a new one'],
    [/invalid.*email|email.*invalid|Unable to validate email/i, 'รูปแบบอีเมลไม่ถูกต้อง', 'That email address is not valid'],
    [/Failed to fetch|NetworkError|network/i, 'เชื่อมต่ออินเทอร์เน็ตไม่ได้ กรุณาลองใหม่', 'No internet connection. Please try again'],
  ];
  function authError(m = '') {
    const hit = AUTH_ERRORS.find(([re]) => re.test(m));
    if (hit) return lang === 'en' ? hit[2] : hit[1];
    return (lang === 'en' ? 'Something went wrong: ' : 'ดำเนินการไม่สำเร็จ: ') + m;
  }

  // the address already has an account: this is Supabase's own answer to the sign-up, there is no address lookup of ours that strangers could call
  function memberDialog(email) {
    const d = UI.dialog({ title: t('memberT'), size: 'sm',
      body: `<div class="signup-done">${notice('user-check', `<span class="mail">${esc(email)}</span> ${t('memberIs')}`)}<p class="muted small" style="margin:0">${t('memberHint')}</p></div>`,
      footer: `<button type="button" class="btn ghost" data-close>${t('cancel')}</button><button type="submit" class="btn primary">${icon('log-in', 'i16')}${t('signIn')}</button>`,
      onSubmit: () => { d.close(); loginScreen('in', () => t('memberHint'), email); return false; } });
  }

  // gate TV not yet paired (28 Nov 2026): a big code; an admin types it in Settings → จอทีวีป้อมยาม, then the TV signs itself in
  async function tvScreen() {
    const secret = Store.tvSecret(), hash = await Store.sha256(secret);
    let code = null;
    const show = (inner) => gate(`<div class="tv-pair">${BRAND}${inner}</div>`, true);
    async function fresh() {
      code = null;
      const r = await Store.tvStart(hash).catch(() => null);
      if (!r || r.state !== 'ok') { show(`<p class="tv-note">${icon('wifi-off', 'i28')}<br>ยังเชื่อมต่อไม่ได้ ระบบจะลองใหม่เองใน 30 วินาที</p>`); setTimeout(fresh, 30000); return; }
      code = r.code;
      show(`<h1>จอทีวีป้อมยาม</h1><p class="tv-note">ผู้ดูแลระบบ: เมนู <b>ตั้งค่า → จอทีวีป้อมยาม</b> แล้วใส่รหัสนี้</p>
        <div class="tv-code" aria-label="รหัสจับคู่">${esc(code.slice(0, 3))}-${esc(code.slice(3))}</div>
        <p class="muted">รหัสใช้ได้ 15 นาที หมดแล้วระบบสร้างรหัสใหม่ให้เอง · จับคู่ครั้งเดียว ไม่ต้องใส่รหัสผ่านบนทีวี</p>`);
    }
    async function poll() {
      if (!code) return;
      const st = await Store.tvStatus(code, hash).catch(() => 'error');
      if (st === 'ready') {
        clearInterval(timer);
        show(`<p class="tv-note">${icon('loader', 'i28')}<br>กำลังเชื่อมต่อ…</p>`);
        try { await Store.tvActivate(code, secret); location.reload(); } catch (e) { show(`<p class="tv-note">เชื่อมต่อไม่สำเร็จ จะเริ่มใหม่ใน 10 วินาที</p>`); setTimeout(() => location.reload(), 10000); }
      } else if (st === 'expired' || st === 'invalid' || st === 'used') fresh();
    }
    const timer = setInterval(poll, 3000);
    await fresh();
  }

  function loginScreen(mode = 'in', msg = '', email = '') {
    if (mode === 'parent' || mode === 'activate') return parentScreen(mode, msg);
    if (mode === 'forgot') return forgotScreen();
    redraw = () => loginScreen(mode, msg, email);
    const up = mode === 'up';
    authGate(`<form class="login auth-form" id="login-form" novalidate>${up ? welcome(t('signupT'), t('signupSub')) : welcome(t('welcome'), t('welcomeSub'))}${tabsHtml(false)}
      ${msg ? notice('info', esc(msgText(msg))) : ''}
      ${up ? `<div class="field"><label>${t('name')} <span class="req">*</span></label>${field('user', '<input class="input" name="name" required placeholder="ครูสมศรี วงศ์ใหญ่" autocomplete="name">')}</div>` : ''}
      <div class="field"><label>${t('email')} <span class="req">*</span></label>${field('mail', `<input class="input" type="email" name="email" required autocomplete="email" placeholder="name@thk.ac.th" value="${esc(email)}">`)}</div>
      <div class="field"><div class="field-head"><label>${t('password')} <span class="req">*</span></label>${up ? '' : `<a href="#" data-login="forgot">${t('forgot')}</a>`}</div>${field('lock', `<input class="input" type="password" name="password" required autocomplete="${up ? 'new-password' : 'current-password'}" placeholder="••••••••">`, true)}${up ? pwRulesHtml() : ''}</div>
      ${up ? '' : `<label class="auth-remember" title="${t('rememberHint')}"><input type="checkbox" name="remember" ${Store.remembers() ? 'checked' : ''}><span class="sw" aria-hidden="true"></span><span>${t('remember')}</span></label>`}
      ${submitBtn(up ? t('signupT') : t('signIn'))}
      ${googleBtn(up)}
      ${up ? '' : `<a href="#" class="auth-alt" data-login="parent">${icon('graduation-cap', 'i16')} ${t('parentAlt')}</a>`}
      <div class="muted small" style="text-align:center">${up ? `${t('haveAcct')} <a href="#" data-login="in">${t('signIn')}</a>` : `${t('noAcct')} <a href="#" data-login="up">${t('signupT')}</a> · ${t('approveNote')}`}</div>
    </form>`);
    const form = document.getElementById('login-form');
    bindTabs(form);
    if (email) form.password.focus();
    const paintRules = up ? bindRules(form, form.password) : null;
    form.querySelector('[data-google]').addEventListener('click', async (e) => {
      const b = e.currentTarget, label = b.innerHTML;
      b.disabled = true; b.querySelector('span:last-child').textContent = t('googleGo');
      try {
        if (await Store.signInWithGoogle(form.remember ? !!form.remember.checked : true)) return boot();
        if (window.top !== window.self) { b.disabled = false; b.innerHTML = label; } // pop-up closed
      } catch (err) { b.disabled = false; b.innerHTML = label; UI.toast(err.message === 'google-off' ? t('googleOff') : err.message === 'google-fail' ? t('googleFail') : authError(err.message)); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      if (up && paintRules(true).length) { UI.toast(t('pwNotOk')); form.password.focus(); return; }
      const v = Object.fromEntries(new FormData(form).entries());
      const btn = form.querySelector('button[type=submit]');
      busy(btn, true);
      try {
        if (up) {
          Store.setRemember(true);
          const res = await Store.signUp(v.name.trim(), v.email.trim(), v.password);
          // with "Confirm email" on, Supabase answers an existing address with an account that has no identities instead of an error
          if (res.user && res.user.identities && !res.user.identities.length) throw new Error('already registered');
          if (!res.session) {
            loginScreen('in', () => t('signedUpMail'));
            UI.dialog({ title: t('signedUpT'), size: 'sm',
              body: `<div class="signup-done">${notice('mail-check', `${t('mailSentTo')} <span class="mail">${UI.esc(v.email.trim())}</span>`)}
                <ol>${t('signupSteps').map((s) => `<li>${s}</li>`).join('')}</ol></div>`,
              footer: `<button type="button" class="btn primary" data-close>${t('gotIt')}</button>` });
            return;
          }
          UI.toast(t('signedUpToast'));
        } else {
          await Store.signIn(v.email.trim(), v.password, !!form.remember.checked);
        }
        boot();
      } catch (err) {
        busy(btn, false, up ? t('signupT') : t('signIn'));
        if (up && /already registered|already exists/i.test(err.message)) memberDialog(v.email.trim());
        else UI.toast(authError(err.message));
      }
    });
  }

  // forgot password: email a reset link (Supabase never says whether the address has an account)
  function forgotScreen(sentTo = '') {
    redraw = () => forgotScreen(sentTo);
    authGate(`<form class="login auth-form" id="login-form" novalidate>${welcome(t('forgotT'), t('forgotSub'))}
      ${sentTo ? notice('mail-check', t('sent')(esc(sentTo))) + notice('folder-x', t('junk'), 'warn') : ''}
      <div class="field"><label>${t('email')} <span class="req">*</span></label>${field('mail', `<input class="input" type="email" name="email" required autocomplete="email" placeholder="name@thk.ac.th" value="${esc(sentTo)}">`)}</div>
      ${submitBtn(t('sendLink'))}
      <div class="muted small">${t('mailNote')}</div>
      <a href="#" class="auth-alt" data-login="in">${icon('arrow-left', 'i16')} ${t('back')}</a>
    </form>`);
    const form = document.getElementById('login-form');
    bindTabs(form);
    form.email.focus();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      const btn = form.querySelector('button[type=submit]');
      busy(btn, true);
      try {
        await Store.resetPassword(form.email.value.trim());
        forgotScreen(form.email.value.trim());
      } catch (err) {
        busy(btn, false, t('sendLink'));
        UI.toast(authError(err.message));
      }
    });
  }

  // back from the reset link: choose a new password (the link signed the user in for this)
  function recoveryScreen(session, temp = false) {
    redraw = () => recoveryScreen(session, temp);
    if (!session) {
      authGate(`<div class="login auth-form" id="login-form">${welcome(t('newPwT'), '')}${notice('alert-circle', esc(t('linkExpired')), 'danger')}
        <button type="button" class="btn primary" data-login="forgot">${t('askAgain')}</button>
        <a href="#" class="auth-alt" data-login="in">${icon('arrow-left', 'i16')} ${t('back')}</a></div>`);
      Store.endRecovery();
      bindTabs(document.getElementById('login-form'));
      return;
    }
    authGate(`<form class="login auth-form" id="login-form" novalidate>${welcome(t('newPwT'), temp ? 'คุณเข้าระบบด้วยรหัสผ่านชั่วคราวจากผู้ดูแลระบบ · กรุณาตั้งรหัสผ่านของคุณเองก่อนใช้งาน (รหัสชั่วคราวใช้ได้ครั้งนี้เท่านั้น)' : t('newPwSub'))}
      ${session.user && session.user.email ? `<div class="muted small">${icon('mail', 'i16')} ${esc(session.user.email)}</div>` : ''}
      <div class="field"><label>${t('newPw')} <span class="req">*</span></label>${field('lock', '<input class="input" type="password" name="password" required autocomplete="new-password" placeholder="••••••••">', true)}${pwRulesHtml()}</div>
      <div class="field"><label>${t('confirmPw')} <span class="req">*</span></label>${field('lock', '<input class="input" type="password" name="confirm" required autocomplete="new-password" placeholder="••••••••">', true)}</div>
      ${submitBtn(t('savePw'))}
    </form>`);
    const form = document.getElementById('login-form');
    const paintRules = bindRules(form, form.password);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!form.checkValidity()) { form.reportValidity(); return; }
      if (paintRules(true).length) { UI.toast(t('pwNotOk')); form.password.focus(); return; }
      if (form.password.value !== form.confirm.value) { UI.toast(t('pwMismatch')); form.confirm.focus(); return; }
      const btn = form.querySelector('button[type=submit]');
      busy(btn, true);
      try {
        await Store.updatePassword(form.password.value);
        Store.setRemember(true);
        setRoute('#/');
        UI.toast(t('pwSaved'));
        boot();
      } catch (err) {
        busy(btn, false, t('savePw'));
        UI.toast(authError(err.message));
      }
    });
  }

  // waiting for approval: the new staff member gives their Thai name as in the school list (user, 24 Nov 2026: name only);
  // the admin side matches it against the advisor / grade-head lists to suggest role + rooms. Nothing here grants access.
  // user, 16 Dec 2026: a teacher marked ย้ายออก / ลาออก / เกษียณ by the admin (the database already refuses everything; this only says why)
  const STAFF_STATUS = { active: 'ปฏิบัติงาน', moved: 'ย้ายออก', resigned: 'ลาออก', retired: 'เกษียณ' };
  function inactiveScreen(p) {
    gate(`<div class="card rule login" style="text-align:center;align-items:center">${BRAND}${icon('user-x', 'i28')}<h2>บัญชีนี้ปิดการใช้งานแล้ว</h2>
      <p class="muted" style="margin:0">บัญชี <b>${esc(p.email || '')}</b> · สถานะ <b>${esc(STAFF_STATUS[p.staffStatus] || p.staffStatus)}</b></p>
      <p style="margin:0">ครูที่ย้ายออก ลาออก หรือเกษียณ ใช้งานระบบไม่ได้ · ถ้าสถานะไม่ถูกต้อง ติดต่อผู้ดูแลระบบ</p>
      <div class="actions"><button class="btn ghost" type="button" id="gate-out">ออกจากระบบ</button></div></div>`);
    document.getElementById('gate-out').addEventListener('click', () => Store.signOut());
  }
  // user, 16 Dec 2026: a student teacher (role intern, set by TK HR) uses only the TK HR site; Student Life shows nothing (0 rows anyway)
  const TK_HR = 'https://student69-debug.github.io/TK-HR/';
  function internScreen(p) {
    gate(`<div class="card rule login" style="text-align:center;align-items:center">${BRAND}${icon('graduation-cap', 'i28')}<h2>บัญชีนักศึกษาฝึกประสบการณ์</h2>
      <p class="muted" style="margin:0">บัญชี <b>${esc(p.email || '')}</b></p>
      <p style="margin:0">บัญชีนี้ใช้ได้เฉพาะเว็บ <b>TK HR</b> (ลงเวลา และบันทึกการฝึกประสบการณ์วิชาชีพ) · ไม่ต้องรอผู้ดูแล Student Life อนุมัติ</p>
      <div class="actions"><a class="btn primary" href="${TK_HR}">${icon('external-link', 'i16')}ไปที่ TK HR</a><button class="btn ghost" type="button" id="gate-out">ออกจากระบบ</button></div></div>`);
    document.getElementById('gate-out').addEventListener('click', () => Store.signOut());
  }
  function pendingScreen(p, editing = false) {
    const rq = p && p.request;
    const thai = (s) => /[ก-๙]/.test(s || '');
    const buttons = `<div class="actions"><button class="btn secondary" type="button" id="gate-retry">${icon('refresh-cw', 'i16')}ตรวจสอบอีกครั้ง</button><button class="btn ghost" type="button" id="gate-out">ออกจากระบบ</button></div>`;
    const bindCommon = () => {
      document.getElementById('gate-retry').addEventListener('click', boot);
      document.getElementById('gate-out').addEventListener('click', () => Store.signOut());
    };
    if (rq && !editing) {
      gate(`<div class="card rule login" style="text-align:center;align-items:center">${BRAND}${icon('hourglass', 'i28')}<h2>ส่งข้อมูลแล้ว · รอผู้ดูแลระบบอนุมัติ</h2>
        <p class="muted" style="margin:0">บัญชี <b>${esc(p.email || '')}</b></p>
        <div class="pending-req"><div class="muted small">ชื่อ – นามสกุล</div><div><b>${esc(rq.name)}</b></div></div>
        <ol class="pending-steps"><li>ระบบจะจับคู่ชื่อกับรายชื่อครูของโรงเรียน และกำหนดห้องที่ปรึกษา / ระดับชั้นให้เมื่อผู้ดูแลระบบอนุมัติ</li><li>เมื่อได้รับอนุมัติ กด <b>ตรวจสอบอีกครั้ง</b> หรือเข้าสู่ระบบใหม่</li></ol>
        <div id="req-dup"></div>
        <button class="btn ghost sm" type="button" id="req-edit">${icon('pencil', 'i16')}แก้ไขชื่อ</button>
        <div class="notice" style="text-align:left">${icon('info', 'i16')}<span>เคยใช้ระบบแล้ว? หน้านี้ขึ้นเพราะเข้าด้วย<b>อีเมลหรือบัญชี Google คนละบัญชีกับที่เคยใช้</b> (ระบบสร้างบัญชีใหม่ให้) · กด <b>ออกจากระบบ</b> แล้วเข้าด้วยอีเมล / วิธีเดิม · จำไม่ได้ ติดต่อผู้ดูแลระบบ</span></div>
        ${buttons}</div>`);
      document.getElementById('req-edit').addEventListener('click', () => pendingScreen(p, true));
      // duplicate name (user, 15 Dec 2026: "เช็คชื่อซ้ำในการขอสมัคร ถ้ามีในระบบแล้ว ก็แจ้งเตือนไปว่า มีในระบบแล้ว")
      Store.nameTaken(rq.name).then((taken) => { const box = document.getElementById('req-dup'); if (taken && box) { box.innerHTML = `<div class="notice danger" style="text-align:left">${icon('triangle-alert', 'i16')}<span><b>ชื่อนี้มีบัญชีในระบบแล้ว</b> · คุณน่าจะเคยสมัครด้วยอีเมลหรือบัญชี Google อื่น กด <b>ออกจากระบบ</b> แล้วเข้าด้วยบัญชีเดิม (ไม่ต้องรออนุมัติ) · จำไม่ได้ ติดต่อผู้ดูแลระบบ</span></div>`; UI.refreshIcons(); } });
      return bindCommon();
    }
    const v = rq ? rq.name : (thai(p && p.name) ? p.name : '');
    gate(`<form class="card rule login pending-form" id="req-form" novalidate>${BRAND}
      <div style="text-align:center">${icon('user-check', 'i28')}<h2 style="margin:6px 0 4px">ยืนยันตัวตนครู</h2>
        <p class="muted small" style="margin:0">บัญชี <b>${esc(p ? p.email : '')}</b> สมัครแล้ว · กรอกชื่อให้ตรงกับรายชื่อครูของโรงเรียน ระบบจะกำหนดห้องที่ปรึกษา / ระดับชั้นให้อัตโนมัติ</p></div>
      <div class="field"><label>ชื่อ – นามสกุล (ภาษาไทย ตามรายชื่อของโรงเรียน) <span class="req">*</span></label>
        <input class="input" name="name" required maxlength="100" value="${esc(v)}" placeholder="เช่น นางสาวสมศรี วงศ์ใหญ่" autocomplete="name"></div>
      <button class="btn primary block" type="submit">${icon('send', 'i16')}ส่งข้อมูลให้ผู้ดูแลระบบ</button>
      ${rq ? '<button class="btn ghost sm" type="button" id="req-cancel">ยกเลิกการแก้ไข</button>' : ''}
      <div class="notice" style="text-align:left">${icon('info', 'i16')}<span>เคยใช้ระบบแล้ว? หน้านี้ขึ้นเพราะเข้าด้วย<b>อีเมลหรือบัญชี Google คนละบัญชีกับที่เคยใช้</b> (ระบบสร้างบัญชีใหม่ให้) · กด <b>ออกจากระบบ</b> แล้วเข้าด้วยอีเมล / วิธีเดิม · จำไม่ได้ ติดต่อผู้ดูแลระบบ</span></div>
      ${buttons}</form>`);
    const f = document.getElementById('req-form');
    if (rq) document.getElementById('req-cancel').addEventListener('click', () => pendingScreen(p));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = f.name.value.trim().replace(/\s+/g, ' ');
      if (!thai(name) || name.length < 4) { UI.toast('กรอกชื่อ – นามสกุลภาษาไทยตามรายชื่อของโรงเรียน'); f.name.focus(); return; }
      const btn = f.querySelector('button[type=submit]');
      btn.disabled = true;
      if (await Store.nameTaken(name) && await UI.confirm('<p><b>ชื่อนี้มีบัญชีในระบบแล้ว</b> คุณน่าจะเคยสมัครด้วยอีเมลหรือบัญชี Google อื่น · เข้าด้วยบัญชีเดิมได้เลยโดยไม่ต้องรออนุมัติ</p><p class="muted small">ถ้าแน่ใจว่าไม่ใช่ (เช่น ชื่อซ้ำกับครูอีกคน) กด "ส่งข้อมูลให้ผู้ดูแลตรวจ"</p>',
        { title: 'มีในระบบแล้ว', tone: 'warn', ok: 'ออกจากระบบ · ไปใช้บัญชีเดิม', cancel: 'ส่งข้อมูลให้ผู้ดูแลตรวจ', html: true })) return Store.signOut();
      try {
        const np = await Store.profileRequest(name);
        UI.toast('ส่งข้อมูลแล้ว');
        pendingScreen(np);
      } catch (err) { btn.disabled = false; UI.toast(err.message); }
    });
    bindCommon();
  }

  async function boot() {
    try {
      const back = new URLSearchParams(location.hash.replace(/^#\/?/, '') + '&' + location.search.slice(1));
      if (back.get('error_description') || back.get('error')) {
        setRoute('#/');
        return loginScreen('in', () => t('googleFail'));
      }
      const session = await Store.session();
      if (Store.recovery()) return recoveryScreen(session);
      if (!session && (/^#\/?tv/.test(curHash()) || Store.isTv())) return tvScreen();
      if (!session) return loginScreen(/^#\/?parent/.test(curHash()) ? 'parent' : 'in');
      const p = await Store.loadProfile();
      if (p && p.role === 'parent') { if (window.Push) Push.register(); return Parent.render(gate); }
      if (p && p.pwTemp) return recoveryScreen(session, true);
      if (!p) return loginScreen('in'); // session gone between the two reads: sign in again (never the pending screen)
      if (p.staffStatus && p.staffStatus !== 'active') return inactiveScreen(p);
      if (p.role === 'intern') return internScreen(p);
      if (p.role === 'pending' || p.role === 'none') return pendingScreen(p);
      // gate TV: the security account sees only this screen; staff who may watch the gate open it at #/gate (new tab from the leave app)
      if (p.role === 'security') {
        // a revoked TV (account deleted) loses its sign-in: back to the pairing code
        Store.sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
        return Gate.render((h) => gate(h, true));
      }
      if (/^#\/?gate/.test(curHash()) && ['admin', 'inspector', 'executive'].includes(p.role)) return Gate.render((h) => gate(h, true), true);
      splashText('กำลังโหลดข้อมูลนักเรียน');
      const t0 = performance.now();
      if (window.Sb) Sb.init({ sb: Store.sb, me: () => { const u = Store.user(); return { id: u.id, name: u.name }; }, site: 'life', dept: 'life', base: '#/sb',
        nav: () => { document.getElementById('nav').innerHTML = navHTML(parse().path); UI.refreshIcons(); } });
      try { await Promise.all([Store.load(), window.Sb ? Sb.loadMe() : null]); } catch (e) { Store.perfReport(performance.now() - t0, false); throw e; }
      gateEl.hidden = true;
      gateEl.innerHTML = '';
      document.querySelector('.shell').hidden = false;
      document.body.classList.toggle('ro', Store.readOnly()); // ผู้บริหาร: hides the main record buttons (the database refuses writes anyway)
      // 30 Nov 2026: behaviour points only grade heads / inspectors / admins; nurse records only nurse-room teachers / admins (the database refuses the rest)
      document.body.classList.toggle('no-behave', !Store.canBehave());
      document.body.classList.toggle('no-nurse', !Store.canNurse());
      render();
      Store.perfReport(performance.now() - t0, true); // usage report: data-loading time of this page load (counts only)
      hideSplash();
      if (window.Feedback) Feedback.mount();
      startReminders();
      // signed out in another tab / session ended: drop everything held in memory at once (no stale data after a sign-out)
      Store.sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') location.reload(); });
      if (window.Push) Push.register();
    } catch (err) {
      gate(`<div class="card rule login">${BRAND}${icon('wifi-off', 'i28')}<h2>เชื่อมต่อฐานข้อมูลไม่ได้</h2><p class="muted" style="margin:0">${esc(err.message)}</p><button class="btn primary" id="gate-reload">ลองอีกครั้ง</button></div>`);
      document.getElementById('gate-reload').addEventListener('click', () => location.reload());
    }
  }

  window.App = { render, hash: curHash, setRoute };
  window.addEventListener('hashchange', render);
  // the side menu / bottom bar opens a page fresh: its remembered filters are dropped
  document.addEventListener('click', (e) => { const a = e.target.closest('#nav a[href^="#/"], .tabbar a[href^="#/"]'); if (a) Filters.forget(a.getAttribute('href')); }, true);
  // back / forward between pages: the address is the same, the route is in history.state
  window.addEventListener('popstate', (e) => { if (!location.hash && e.state && e.state.route && e.state.route !== curRoute) { curRoute = e.state.route; try { sessionStorage.setItem('sa-route', curRoute); } catch (x) { /* */ } render(); } });
  // a filter changed by hand: the highlighted summary card no longer describes the list (pages that keep it in sync mark their toolbar data-stat-sync)
  document.getElementById('content').addEventListener('input', (e) => {
    Filters.save(e.target);
    const bar = e.target.closest('.toolbar');
    if (bar && !bar.hasAttribute('data-stat-sync')) document.querySelectorAll('#content a.stat.on').forEach((a) => a.classList.remove('on'));
  });
  boot();
})();
