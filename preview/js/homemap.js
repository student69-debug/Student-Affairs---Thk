/* แผนที่บ้านนักเรียน (care app → เยี่ยมบ้าน, 11 Dec 2026): pins from public.student_homes (read = who sees the student's
   personal fields), colour = this academic year's latest visit, GPS "ณ จุดที่ยืน", navigation via Google Maps.
   Leaflet + OpenStreetMap / Esri satellite are loaded only when the tab is drawn. */
(function () {
  const { esc, icon, fmtDate, dialog, toast } = UI;
  const D = () => Store.data;
  const ST = { done: ['green', 'เยี่ยมแล้ว'], follow: ['red', 'ต้องติดตามช่วยเหลือ'], closed: ['blue', 'ติดตามจบแล้ว'], wait: ['amber', 'ยังไม่ได้เยี่ยม'] };
  const COLOR = { green: '#16a34a', red: '#dc2626', amber: '#d97706', blue: '#2563eb' };
  const homes = () => new Map((D().care.homes || []).map((h) => [h.studentId, h]));
  const navUrl = (h) => `https://www.google.com/maps/dir/?api=1&destination=${Number(h.lat).toFixed(6)},${Number(h.lng).toFixed(6)}`;
  const framed = () => { try { return window.top !== window.self; } catch (e) { return true; } };

  let leaflet, cur = null; // cur = { L, map, layer } of the room map on screen
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leaflet) return leaflet;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    leaflet = new Promise((ok, fail) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = () => ok(window.L); s.onerror = () => { leaflet = null; fail(new Error('โหลดแผนที่ไม่สำเร็จ')); }; document.head.appendChild(s); });
    return leaflet;
  }
  function baseMap(L, el, ctl = true) {
    const map = L.map(el, { zoomControl: true });
    const esri = (n) => L.tileLayer(`https://server.arcgisonline.com/ArcGIS/rest/services/${n}/MapServer/tile/{z}/{y}/{x}`, { maxZoom: 19, attribution: 'Esri' });
    const road = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' });
    const sat = esri('World_Imagery'), mix = L.layerGroup([esri('World_Imagery'), esri('Reference/World_Transportation'), esri('Reference/World_Boundaries_and_Places')]);
    road.addTo(map);
    if (ctl) L.control.layers({ 'แผนที่ถนน': road, 'ดาวเทียม': sat, 'ดาวเทียม + ชื่อถนน': mix }).addTo(map);
    map.hmLayers = { road, sat, mix };
    return map;
  }
  const houseIcon = (L, tone) => L.divIcon({ className: 'hm-pin', iconSize: [30, 30], iconAnchor: [15, 28], popupAnchor: [0, -26],
    html: `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M3 11 12 3l9 8v10H3z" fill="${COLOR[tone]}" stroke="#fff" stroke-width="1.6"/><rect x="10" y="14" width="4" height="7" fill="#fff"/></svg>` });
  // school = small isometric building with an orange roof and the Thai flag (drawn here, 11 Dec 2026)
  const SCHOOL_SVG = `<svg viewBox="0 0 64 64" width="60" height="60" aria-hidden="true">
    <ellipse cx="32" cy="56" rx="23" ry="5" fill="rgba(8,33,51,.22)"/>
    <path d="M10 35 32 45v11L10 46z" fill="#eadcc0"/><path d="M32 45 54 35v11L32 56z" fill="#fff7e6"/>
    <path d="M14 39.5l4 1.8v3.4l-4-1.8zM21 42.6l4 1.8v3.4l-4-1.8z" fill="#7aa7d6"/>
    <path d="M38 47.6l5-2.3v7l-5 2.3z" fill="#9a5b2a"/><path d="M46 44l4-1.8v3.4L46 47.4z" fill="#7aa7d6"/>
    <path d="M7 34.5 32 46V19z" fill="#f28c28"/><path d="M32 46 57 34.5 32 19z" fill="#d9661a"/>
    <path d="M32 31l3.5 3.5L32 38l-3.5-3.5z" fill="#c70e14"/>
    <path d="M32 19V2" stroke="#5b6472" stroke-width="1.4" stroke-linecap="round"/>
    <rect x="32.7" y="2.5" width="13" height="1.4" fill="#c70e14"/><rect x="32.7" y="3.9" width="13" height="1.4" fill="#fff"/>
    <rect x="32.7" y="5.3" width="13" height="2.8" fill="#1e2a78"/><rect x="32.7" y="8.1" width="13" height="1.4" fill="#fff"/>
    <rect x="32.7" y="9.5" width="13" height="1.4" fill="#c70e14"/><rect x="32.7" y="2.5" width="13" height="8.4" fill="none" stroke="rgba(0,0,0,.25)" stroke-width=".4"/>
  </svg>`;
  const schoolIcon = (L) => L.divIcon({ className: 'hm-pin hm-school', iconSize: [60, 60], iconAnchor: [30, 52], popupAnchor: [0, -44], html: SCHOOL_SVG });

  // this academic year's latest visit decides the colour (any ticked risk / problem item = ต้องติดตาม)
  function status(sid) {
    const care = Apps.get('care'), [from, to] = care.yearRange(care.visitYear());
    const v = (D().care.visits || []).filter((x) => x.studentId === sid && String(x.at).slice(0, 10) >= from && String(x.at).slice(0, 10) <= to).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    if (!v) return { key: 'wait' };
    if (!(v.flags || []).length) return { key: 'done', visit: v };
    const f = follows(sid, bkkDay(v.at));
    return { key: f[0] && f[0].closed ? 'closed' : 'follow', visit: v, last: f[0] || null, follows: f };
  }
  function roomStudents(g, r) { return Store.activeStudents().filter((s) => Number(s.grade) === Number(g) && Number(s.room) === Number(r)).sort((a, b) => (a.no || 99) - (b.no || 99)); }

  // cards of the dashboard (11 Dec 2026): what each one opens on this page (status filter of the map / a section)
  const CARD_FILTER = { visited: 'visited', wait: 'wait', follow: 'follow', pct: 'visited' };
  const SEL = [['', 'ทุกสถานะ'], ['visited', 'เยี่ยมบ้านแล้ว (ทั้งหมด)'], ['done', 'เยี่ยมแล้ว · ปกติ'], ['follow', 'ต้องติดตามช่วยเหลือ'], ['closed', 'ติดตามจบแล้ว'], ['wait', 'ยังไม่ได้เยี่ยม']];
  const keyOk = (f, key) => !f || (f === 'visited' ? key !== 'wait' : f === key);
  function counts(pick, st) {
    const hm = homes(), t = bkkDay(Date.now()), n = { done: 0, follow: 0, closed: 0, wait: 0 };
    st.forEach((s) => { n[status(s.id).key]++; });
    const ids = new Set(st.map((s) => s.id)), plan = new Set();
    (D().care.visitPlans || []).filter((p) => p.grade === Number(pick.grade) && p.room === Number(pick.room) && p.day >= t)
      .forEach((p) => p.stops.forEach((id) => { if (ids.has(id) && !visitedOn(id, p.day)) plan.add(id); }));
    const visited = n.done + n.follow + n.closed;
    return { ...n, total: st.length, pinned: st.filter((s) => hm.has(s.id)).length, noPin: st.filter((s) => !hm.has(s.id)).length, visited, plan: plan.size, pct: st.length ? Math.round(visited * 100 / st.length) : 0 };
  }
  function cardsHtml(pick, c) {
    const href = (hm, go) => Apps.hashOf('#/apps/care', { tab: 'visit', vroom: `${pick.grade}/${pick.room}`, hm, go });
    const st = (ic, l, v, unit, tone, hm, go) => Apps.stat(ic, l, v, unit, tone, '', href(hm, go));
    return `<div class="grid g4 hm-stats">
      ${st('users', 'นักเรียนทั้งหมด', c.total, 'คน', 'blue', 'all', 'hm-stage')}
      ${st('map-pin', 'ปักหมุดบ้านแล้ว', c.pinned, 'คน', 'green', 'pinned', 'hm-stage')}
      ${st('map-pin-off', 'ยังไม่มีพิกัด', c.noPin, 'คน', 'amber', 'nopin', 'hm-nopin')}
      ${st('house', 'เยี่ยมบ้านแล้ว', c.visited, 'คน', 'green', 'visited', 'hm-stage')}
      ${st('hourglass', 'รอเยี่ยมบ้าน', c.wait, 'คน', 'amber', 'wait', 'hm-stage')}
      ${st('calendar-check', 'นัดหมายเยี่ยมบ้าน', c.plan, 'คน', 'blue', 'plan', 'hm-plans')}
      ${st('life-buoy', 'ต้องติดตามช่วยเหลือ', c.follow, 'คน', 'red', 'follow', 'hm-stage')}
      ${st('trending-up', 'ความสำเร็จการเยี่ยมบ้าน', c.pct + '%', '', 'blue', 'pct', 'hm-stage')}</div>`;
  }
  function stageHtml(pick, f) {
    const rooms = Apps.get('care').summaryRooms ? Apps.get('care').summaryRooms() : [];
    return `<div class="hm-stage" id="hm-stage">
        <div class="hm-tools">
          <label class="hm-search">${icon('search', 'i16')}<input class="input" type="search" data-hm-q placeholder="ค้นหาชื่อ / รหัสนักเรียน" aria-label="ค้นหาชื่อหรือรหัสนักเรียนบนแผนที่"></label>
          ${rooms.length > 1 ? `<select class="select" data-hm-room aria-label="เลือกห้อง">${rooms.map((r) => `<option value="${r.grade}/${r.room}" ${Number(r.grade) === Number(pick.grade) && Number(r.room) === Number(pick.room) ? 'selected' : ''}>ม.${r.grade}/${r.room}</option>`).join('')}</select>` : ''}
          <select class="select" data-hm-st aria-label="สถานะการเยี่ยม">${SEL.map(([v, l]) => `<option value="${v}" ${v === f ? 'selected' : ''}>${l}</option>`).join('')}</select>
          <div class="hm-seg" role="group" aria-label="ชั้นแผนที่">${[['road', 'ถนน'], ['sat', 'ดาวเทียม'], ['mix', 'ผสม']].map(([k, l], i) => `<button type="button" data-hm-layer="${k}" aria-pressed="${i ? 'false' : 'true'}">${l}</button>`).join('')}</div>
        </div>
        <div class="hm-mapwrap"><div class="hm-side" role="group" aria-label="เครื่องมือแผนที่">
          <button type="button" class="hm-tool" data-hm-full title="เต็มจอ" aria-label="ขยายแผนที่เต็มจอ" aria-pressed="false">${icon('maximize', 'i16')}</button>
          <button type="button" class="hm-tool hm-2d" data-hm-me title="ตำแหน่งของฉัน" aria-label="แสดงตำแหน่งของฉัน">${icon('locate-fixed', 'i16')}</button>
          <button type="button" class="hm-tool hm-2d" data-hm-lbl title="ป้ายชื่อนักเรียน" aria-label="แสดงป้ายชื่อนักเรียน" aria-pressed="false">${icon('tag', 'i16')}</button>
          <button type="button" class="hm-tool" data-hm-reload title="โหลดข้อมูลใหม่" aria-label="โหลดข้อมูลแผนที่ใหม่">${icon('refresh-cw', 'i16')}</button>
        </div>
        <div id="hm-map" class="hm-map" role="region" aria-label="แผนที่บ้านนักเรียน"><div class="muted small" style="padding:16px">กำลังโหลดแผนที่…</div></div>
        <div id="hm-map3d" class="hm-map" hidden role="region" aria-label="แผนที่บ้านนักเรียน 3 มิติ (แตะบ้านเพื่อดูชื่อ)"></div></div>
      </div>`;
  }
  // ---- whole school (user, 11 Dec 2026: "ภาพรวมทั้งโรงเรียน"): per grade, then per room of a chosen grade; summary roles only ----
  // one pass over visits / follow-ups (status() per student would scan every visit 5,000 times)
  function schoolStats() {
    const care = Apps.get('care'), [from, to] = care.yearRange(care.visitYear()), hm = homes();
    const last = new Map();
    (D().care.visits || []).forEach((v) => { const d = String(v.at).slice(0, 10); if (d < from || d > to) return; const o = last.get(v.studentId); if (!o || String(v.at) > String(o.at)) last.set(v.studentId, v); });
    const lastF = new Map();
    (D().care.visitFollow || []).forEach((f) => { const o = lastF.get(f.studentId); if (!o || String(f.at) > String(o.at)) lastF.set(f.studentId, f); });
    const keyOf = (sid) => { const v = last.get(sid); if (!v) return 'wait'; if (!(v.flags || []).length) return 'done'; const f = lastF.get(sid); return f && f.closed && bkkDay(f.at) >= bkkDay(v.at) ? 'closed' : 'follow'; };
    const rooms = new Map(), grades = new Map(), all = { total: 0, pinned: 0, done: 0, follow: 0, closed: 0, wait: 0 };
    const add = (o, s, k) => { o.total++; if (hm.has(s.id)) o.pinned++; o[k]++; };
    Store.activeStudents().forEach((s) => {
      const g = Number(s.grade), rk = g * 100 + Number(s.room), k = keyOf(s.id);
      if (!rooms.has(rk)) rooms.set(rk, { grade: g, room: Number(s.room), advisor: s.advisor || '', total: 0, pinned: 0, done: 0, follow: 0, closed: 0, wait: 0 });
      if (!grades.has(g)) grades.set(g, { grade: g, total: 0, pinned: 0, done: 0, follow: 0, closed: 0, wait: 0 });
      add(rooms.get(rk), s, k); add(grades.get(g), s, k); add(all, s, k);
    });
    const fin = (o) => { o.visited = o.done + o.follow + o.closed; o.pct = o.total ? Math.round(o.visited * 100 / o.total) : 0; o.pinPct = o.total ? Math.round(o.pinned * 100 / o.total) : 0; return o; };
    return { all: fin(all), grades: [...grades.values()].map(fin).sort((a, b) => a.grade - b.grade), rooms: [...rooms.values()].map(fin).sort((a, b) => a.grade - b.grade || a.room - b.room) };
  }
  const bar = (p) => `<span class="hm-bar" role="img" aria-label="${p}%"><i style="width:${Math.max(0, Math.min(100, p))}%" class="${p < 50 ? 'low' : p < 80 ? 'mid' : 'ok'}"></i></span><b>${p}%</b>`;
  function schoolHtml(q = {}) {
    if (!Store.readsAll()) return '';
    const S = schoolStats(), a = S.all, g = Number(q.vg) || 0;
    const href = (o) => Apps.hashOf('#/apps/care', { tab: 'visit', ...(q.vroom ? { vroom: q.vroom } : {}), ...o });
    const stat = (ic, l, v, unit, tone, go = 'hm-sch-grades') => Apps.stat(ic, l, v, unit, tone, 'ทั้งโรงเรียน', href({ vg: g || undefined, go }));
    const cards = `<div class="grid g6 hm-stats">${stat('users', 'นักเรียนทั้งหมด', a.total.toLocaleString(), 'คน', 'blue')}
      ${stat('map-pin', 'ปักหมุดบ้านแล้ว', a.pinned.toLocaleString(), `คน (${a.pinPct}%)`, 'green')}
      ${stat('house', 'เยี่ยมบ้านแล้ว', a.visited.toLocaleString(), 'คน', 'green')}
      ${stat('hourglass', 'รอเยี่ยมบ้าน', a.wait.toLocaleString(), 'คน', 'amber')}
      ${stat('life-buoy', 'ต้องติดตามช่วยเหลือ', a.follow.toLocaleString(), 'คน', 'red')}
      ${stat('trending-up', 'ความสำเร็จการเยี่ยมบ้าน', a.pct + '%', '', 'blue')}</div>`;
    // hm-x = columns hidden on phones (the table stays one screen wide there)
    const th = '<th>นักเรียน</th><th class="hm-x">ปักหมุด</th><th>เยี่ยมแล้ว</th><th class="hm-x">รอเยี่ยม</th><th>ต้องติดตาม</th><th class="hm-x">ติดตามจบ</th><th>ความสำเร็จ</th>';
    const td = (o) => `<td>${o.total}</td><td class="hm-x">${o.pinned}</td><td>${o.visited}</td><td class="hm-x">${o.wait}</td><td>${o.follow ? `<b class="t-red">${o.follow}</b>` : 0}</td><td class="hm-x">${o.closed}</td><td class="hm-pct">${bar(o.pct)}</td>`;
    const gRows = S.grades.map((o) => `<tr${o.grade === g ? ' class="on"' : ''}><td><a href="${href({ vg: o.grade, go: 'hm-sch-rooms' })}">ม.${o.grade}</a></td>${td(o)}</tr>`).join('')
      + `<tr class="hm-sum"><th>รวม</th>${td(a)}</tr>`;
    const rs = g ? S.rooms.filter((o) => o.grade === g) : [];
    const rRows = rs.map((o) => `<tr><td><a href="${href({ vroom: `${o.grade}/${o.room}`, vg: g, go: 'hm-stage' })}" title="เปิดแผนที่และรายชื่อของห้องนี้">ม.${o.grade}/${o.room}</a></td><td class="hm-adv hm-x">${esc(o.advisor)}</td>${td(o)}</tr>`).join('');
    return `<details class="card hm-school" id="hm-school" ${q.vg || q.go === 'hm-sch-grades' || q.go === 'hm-sch-rooms' ? 'open' : ''}>
      <summary class="card-head"><h3>${icon('school', 'i16')} ภาพรวมการเยี่ยมบ้านทั้งโรงเรียน ปีการศึกษา ${Apps.get('care').visitYear()}</h3><span class="muted small">เยี่ยมแล้ว ${a.pct}% · แตะเพื่อดู</span></summary>
      <div class="card-body">${cards}
        <h4 id="hm-sch-grades">ตามระดับชั้น <span class="muted small">แตะระดับเพื่อดูรายห้อง</span></h4>
        <div class="tbl-wrap"><table class="tbl hm-sch" data-no-page><thead><tr><th>ระดับ</th>${th}</tr></thead><tbody>${gRows}</tbody></table></div>
        ${g ? `<h4 id="hm-sch-rooms">ม.${g} รายห้อง <span class="muted small">แตะห้องเพื่อเปิดแผนที่และรายชื่อของห้องนั้น · ช่องสีแดง = เยี่ยมแล้วไม่ถึงครึ่ง</span></h4>
        <div class="tbl-wrap"><table class="tbl hm-sch" data-no-page><thead><tr><th>ห้อง</th><th class="hm-x">ครูที่ปรึกษา</th>${th}</tr></thead><tbody>${rRows}</tbody></table></div>` : ''}
      </div></details>`;
  }
  function html(pick, q = {}) {
    if (!pick) return '';
    const st = roomStudents(pick.grade, pick.room), hm = homes(), noPin = st.filter((s) => !hm.has(s.id)), c = counts(pick, st);
    const f = CARD_FILTER[q.hm] || (SEL.some(([v]) => v && v === q.hm) ? q.hm : '');
    const school = Store.s.schoolLoc;
    return `<div class="card" id="hm-card" data-room="${pick.grade}/${pick.room}"><div class="card-head"><h3>${icon('map-pin', 'i16')} แผนที่บ้านนักเรียน ม.${pick.grade}/${pick.room}</h3>
        <div class="actions">${canPlan(pick.grade, pick.room) ? `<button class="btn green sm" data-action="home-import" data-grade="${pick.grade}" data-room="${pick.room}">${icon('file-up', 'i16')}นำเข้าพิกัดจากไฟล์</button>` : ''}
        ${Store.isAdmin() ? `<button class="btn blue sm" data-action="school-pin">${icon('school', 'i16')}${school ? 'แก้ตำแหน่งโรงเรียน' : 'ตั้งตำแหน่งโรงเรียน'}</button>` : ''}</div></div>
      <div class="card-body">
        ${cardsHtml(pick, c)}
        ${!school && Store.isAdmin() ? `<div class="notice warn">${icon('info', 'i16')}<span>ยังไม่ได้ตั้งตำแหน่งโรงเรียน · กดปุ่ม "ตั้งตำแหน่งโรงเรียน" ด้านบน</span></div>` : ''}
        <div class="hm-acts" style="margin-top:10px"><button type="button" class="btn ghost sm" data-hm-3d aria-pressed="false">${icon('box', 'i16')}มุมมอง 3 มิติ</button></div>
        ${stageHtml(pick, f)}
        <p class="muted small">สีบ้านตามการเยี่ยมครั้งล่าสุดในปีการศึกษานี้ · แตะบ้านเพื่อดูชื่อ นำทาง หรือบันทึกเยี่ยมบ้าน · พิกัดบ้านเห็นเฉพาะครูที่ดูแลนักเรียนคนนั้น</p>
        ${followHtml(st)}
        ${plansHtml(pick, st)}
        ${noPin.length ? `<details class="hm-nopin" id="hm-nopin"${q.hm === 'nopin' ? ' open' : ''}><summary>นักเรียนที่ยังไม่มีพิกัดบ้าน (${noPin.length})</summary><div class="list">${noPin.map((s) => `<div class="list-row"><div class="grow">${s.no ? esc(s.no) + '. ' : ''}${esc(UI.fullName(s))}${UI.phoneLine(s)}</div>
          ${Store.canPhoto(s) ? `<button class="btn amber sm" data-action="home-pin" data-student="${esc(s.id)}">${icon('crosshair', 'i16')}ปักหมุดบ้าน</button>` : ''}</div>`).join('')}</div></details>` : ''}
      </div></div>`;
  }

  // map tools (11 Dec 2026): search / status filter, road · satellite · hybrid, full screen, my position, name labels, reload
  const sget = (k) => { try { return sessionStorage.getItem(k); } catch (e) { return null; } };
  const sset = (k, v) => { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } };
  function tools(root, map) {
    const stage = root.querySelector('#hm-stage'); if (!stage) return;
    const qIn = stage.querySelector('[data-hm-q]'), stSel = stage.querySelector('[data-hm-st]'), room = root.querySelector('#hm-card').dataset.room;
    document.body.classList.remove('hm-fs');
    const shown = () => {
      const f = stSel.value, t = qIn.value.trim().toLowerCase(), out = [];
      cur.marks.forEach((x) => {
        const ok = keyOk(f, x.key) && (!t || UI.fullName(x.s).toLowerCase().includes(t) || String(x.s.id).includes(t));
        if (ok) { if (!map.hasLayer(x.m)) x.m.addTo(map); out.push(x); } else if (map.hasLayer(x.m)) map.removeLayer(x.m);
      });
      return out;
    };
    qIn.addEventListener('input', shown);
    qIn.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return; e.preventDefault();
      const x = shown()[0]; if (!x) { toast('ไม่พบนักเรียนที่มีพิกัดบ้านตามคำค้น'); return; }
      map.setView(x.m.getLatLng(), Math.max(map.getZoom(), 17)); x.m.openPopup();
    });
    stSel.addEventListener('change', () => { shown(); Apps.markStats(Apps.hashOf('#/apps/care', { tab: 'visit', vroom: room, hm: stSel.value })); });
    const rs = stage.querySelector('[data-hm-room]');
    if (rs) rs.addEventListener('change', () => { location.hash = Apps.hashOf('#/apps/care', { tab: 'visit', vroom: rs.value }); });
    const setLayer = (k) => {
      const L = map.hmLayers; if (!L[k]) k = 'road';
      Object.values(L).forEach((l) => { if (map.hasLayer(l)) map.removeLayer(l); }); L[k].addTo(map);
      stage.querySelectorAll('[data-hm-layer]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.hmLayer === k ? 'true' : 'false'));
      sset('hm-layer', k);
    };
    stage.querySelectorAll('[data-hm-layer]').forEach((b) => b.addEventListener('click', () => setLayer(b.dataset.hmLayer)));
    if (sget('hm-layer')) setLayer(sget('hm-layer'));
    const full = stage.querySelector('[data-hm-full]');
    const setFull = (on) => {
      stage.classList.toggle('hm-full', on); document.body.classList.toggle('hm-fs', on);
      full.setAttribute('aria-pressed', on ? 'true' : 'false'); full.setAttribute('aria-label', on ? 'ออกจากเต็มจอ' : 'ขยายแผนที่เต็มจอ');
      full.innerHTML = icon(on ? 'minimize' : 'maximize', 'i16'); UI.refreshIcons();
      setTimeout(() => { map.invalidateSize(); if (map3d) map3d.resize(); }, 50);
    };
    full.addEventListener('click', () => setFull(!stage.classList.contains('hm-full')));
    stage.addEventListener('keydown', (e) => { if (e.key === 'Escape' && stage.classList.contains('hm-full')) setFull(false); });
    stage.querySelector('[data-hm-me]').addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try {
        const p = await gps(), ll = [p.lat, p.lng];
        if (cur.me) map.removeLayer(cur.me);
        cur.me = L_circle(ll, p.accuracy).addTo(map); map.setView(ll, Math.max(map.getZoom(), 16));
      } catch (err) { toast(err.message === 'frame' ? 'ลิงก์โรงเรียนหาตำแหน่งไม่ได้ (หน้าเว็บอยู่ในกรอบ) · เปิด student69-debug.github.io โดยตรง' : err.message); }
      b.disabled = false;
    });
    const L_circle = (ll, acc) => cur.L.layerGroup([cur.L.circle(ll, { radius: Math.min(acc || 0, 300), color: '#2563eb', weight: 1, fillOpacity: 0.1 }),
      cur.L.circleMarker(ll, { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('ตำแหน่งของฉัน')]);
    const lbl = stage.querySelector('[data-hm-lbl]');
    const setLbl = (on) => {
      cur.marks.forEach((x) => { if (on) x.m.bindTooltip(esc(UI.fullName(x.s)), { permanent: true, direction: 'top', offset: [0, -24], className: 'hm-lbl' }); else x.m.unbindTooltip(); });
      lbl.setAttribute('aria-pressed', on ? 'true' : 'false'); sset('hm-lbl', on ? '1' : '0');
    };
    lbl.addEventListener('click', () => setLbl(lbl.getAttribute('aria-pressed') !== 'true'));
    if (sget('hm-lbl') === '1') setLbl(true);
    stage.querySelector('[data-hm-reload]').addEventListener('click', async (e) => {
      e.currentTarget.disabled = true;
      try { await Store.refresh('homes', 'visits', 'visitPlans', 'visitFollow'); App.render(); toast('โหลดข้อมูลแผนที่ใหม่แล้ว'); }
      catch (err) { toast('โหลดไม่สำเร็จ: ' + err.message); e.currentTarget.disabled = false; }
    });
    shown();
  }
  function popHtml(s, h) {
    const { key, visit } = status(s.id), [tone, label] = ST[key];
    return `<div class="hm-pop"><b>${esc(UI.fullName(s))}</b><div class="muted small">${esc(s.id)} · ม.${esc(s.grade)}/${esc(s.room)}${s.no ? ' เลขที่ ' + esc(s.no) : ''}</div>
        <div><span class="badge ${tone}">${label}</span></div><div class="small">เยี่ยมล่าสุด: ${visit ? fmtDate(visit.at) : '—'}${h.accuracy ? ` · พิกัดแม่นยำ ±${Math.round(h.accuracy)} ม.` : ''}${h.by ? ' · ปักโดย ' + esc(h.by) : ''}</div>
        <div class="hm-acts"><button class="btn primary sm" data-action="home-detail" data-student="${esc(s.id)}">${icon('id-card', 'i16')}ดูรายละเอียด</button>
          <button class="btn green sm" data-action="home-nav" data-student="${esc(s.id)}">${icon('navigation', 'i16')}นำทาง</button>
          <button class="btn blue sm" data-action="care-visit" data-student="${esc(s.id)}">${icon('house', 'i16')}บันทึกเยี่ยมบ้าน</button>
          ${(key === 'follow' || key === 'closed') && canFollow(s) ? `<button class="btn accent sm" data-action="visit-follow" data-student="${esc(s.id)}">${icon('clipboard-check', 'i16')}ติดตามผล</button>` : ''}
          ${Store.canPhoto(s) ? `<button class="btn amber sm" data-action="home-pin" data-student="${esc(s.id)}">${icon('crosshair', 'i16')}แก้พิกัด</button><button class="btn primary sm" data-action="visit-plan" data-grade="${esc(s.grade)}" data-room="${esc(s.room)}" data-student="${esc(s.id)}">${icon('list-plus', 'i16')}เพิ่มในแผนเยี่ยม</button>` : ''}</div></div>`;
  }

  /* ---- รอบ 2 (11 Dec 2026, video 777.mp4): student detail window from a home + navigation from here / from school ---- */
  function kmBetween(a, b) {
    const r = (x) => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng);
    const q = Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(q));
  }
  const fmtDist = (km) => km < 1 ? Math.round(km * 1000) + ' ม.' : (Math.round(km * 10) / 10) + ' กม.';
  function navDialog(sid) {
    const s = Store.student(sid), h = homes().get(sid);
    if (!s || !h) { toast('นักเรียนคนนี้ยังไม่มีพิกัดบ้าน'); return; }
    const sc = Store.s.schoolLoc, to = `${Number(h.lat).toFixed(6)},${Number(h.lng).toFixed(6)}`;
    const fromSchool = sc ? `https://www.google.com/maps/dir/?api=1&origin=${Number(sc.lat).toFixed(6)},${Number(sc.lng).toFixed(6)}&destination=${to}` : '';
    dialog({ title: 'นำทางไปบ้าน ' + UI.fullName(s), size: 'sm', footer: '<button type="button" class="btn ghost" data-close>ปิด</button>',
      body: `<p class="muted small" style="margin-top:0">เลือกจุดเริ่มต้นการเดินทาง ระบบจะเปิด Google Maps (หรือแอป Google Maps บนมือถือ) เพื่อนำทางตามถนนจริง</p>
        <div class="hm-navbtns"><a class="btn blue" href="${navUrl(h)}" target="_blank" rel="noopener">${icon('locate-fixed', 'i16')}จากตำแหน่งปัจจุบัน</a>
          ${fromSchool ? `<a class="btn primary" href="${fromSchool}" target="_blank" rel="noopener">${icon('school', 'i16')}จากโรงเรียน</a>` : ''}</div>
        <p class="muted small">${sc ? `ระยะทางเส้นตรงจากโรงเรียน (โดยประมาณ): <b>${fmtDist(kmBetween(sc, h))}</b> — ระยะทางตามถนนจริงดูได้ใน Google Maps` : 'ยังไม่ได้ตั้งตำแหน่งโรงเรียน จึงเริ่มจากโรงเรียนไม่ได้'}</p>` });
  }
  function detailDialog(sid, tab = 'info') {
    const s = Store.student(sid); if (!s) { toast('ไม่พบนักเรียน'); return; }
    const care = Apps.get('care'), h = homes().get(sid), st = status(sid), [tone, label] = ST[st.key], sc = Store.s.schoolLoc;
    const visits = (D().care.visits || []).filter((v) => v.studentId === sid).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const fl = (D().care.visitFollow || []).filter((f) => f.studentId === sid).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const last = visits.find((v) => v.detail) || {}, dt = last.detail || {};
    const pics = visits.flatMap((v) => [v.photo, ...(v.photos || [])].filter(Boolean).map((p) => ({ p, at: v.at })));
    const row = (l, v) => v == null || v === '' ? '' : `<tr><th>${l}</th><td>${v}</td></tr>`;
    const TABS = [['info', 'ข้อมูลทั่วไป'], ['follow', `ติดตาม (${fl.length})`], ['visits', `ประวัติเยี่ยมบ้าน (${visits.length})`], ['pics', `รูปภาพ (${pics.length})`]];
    const info = `<div class="st-card">${UI.studentCard(s)}</div>
      <div class="tbl-wrap"><table class="tbl hm-kv" data-no-page><tbody>
        ${row('สถานะ', `<span class="badge ${tone}">${label}</span>`)}${row('เยี่ยมล่าสุด', st.visit ? fmtDate(st.visit.at) + ' · ' + esc(st.visit.by || '') : 'ยังไม่ได้เยี่ยม')}
        ${row('พิกัดบ้าน', h ? `${Number(h.lat).toFixed(6)}, ${Number(h.lng).toFixed(6)}${h.accuracy ? ` (±${Math.round(h.accuracy)} ม.)` : ''}${h.by ? ' · ปักโดย ' + esc(h.by) : ''}` : 'ยังไม่มีพิกัด')}
        ${row('ระยะทางจากโรงเรียน', h && sc ? fmtDist(kmBetween(sc, h)) + ' (เส้นตรง)' : '')}
        ${row('นักเรียนอาศัยอยู่กับ', esc(dt.livesWith || ''))}${row('รายได้ครอบครัว (บาท / เดือน)', esc(dt.income || ''))}${row('วิธีเดินทาง', esc(dt.travel || ''))}
        ${row('ความต้องการช่วยเหลือ', esc((dt.needs || []).join(', ')))}</tbody></table></div>
      ${last.detail ? `<p class="muted small">ข้อมูลครอบครัว / การเดินทาง จากการเยี่ยมบ้าน ${fmtDate(last.at)}</p>` : ''}`;
    const follow = (fl.length ? `<ol class="hm-stops">${fl.map((f) => `<li><b>${fmtDate(f.at)}</b> · ${esc(METHOD[f.method] || f.method)}${f.outcome ? ` <span class="badge ${OUT[f.outcome][0]}">${OUT[f.outcome][1]}</span>` : ''}${f.closed ? ' <span class="badge blue">ปิดเรื่อง</span>' : ''}
        <div class="small" style="white-space:pre-wrap">${esc(f.note)}</div><div class="muted small">${esc(f.by || '')}${f.nextAt ? ' · นัดติดตามครั้งถัดไป ' + fmtDate(f.nextAt) : ''}</div></li>`).join('')}</ol>`
      : `<p class="muted">${st.key === 'follow' ? 'การเยี่ยมบ้านครั้งล่าสุดพบความเสี่ยง ยังไม่มีบันทึกติดตามผล' : 'ไม่มีบันทึกติดตามผล'}</p>`)
      + ((st.key === 'follow' || st.key === 'closed') && canFollow(s) ? `<div class="hm-acts"><button class="btn accent sm" data-action="visit-follow" data-student="${esc(sid)}">${icon('clipboard-check', 'i16')}บันทึกติดตามผล</button></div>` : '');
    const vis = visits.length ? `<div class="hm-vlist">${visits.map((v) => `<div class="hm-plan"><div class="hm-plan-head"><b>${fmtDate(v.at)}</b><span class="muted small">${esc(v.by || '')}</span>${v.family ? ` <span class="badge ${v.family === 'broken' ? 'amber' : 'green'}">${v.family === 'broken' ? 'ครอบครัวแตกแยก' : 'ครอบครัวอบอุ่น'}</span>` : ''}</div>
        ${(v.flags || []).length ? `<div class="small">${(v.flags || []).map((k) => esc(care.flagLabel(k))).join(' · ')}</div>` : ''}<div class="small" style="white-space:pre-wrap">${esc(v.note || '')}</div>
        <div class="hm-acts">${Apps.reportBtn('care', 'visit', v.id)}</div></div>`).join('')}</div>` : '<p class="muted">ยังไม่มีบันทึกเยี่ยมบ้าน</p>';
    const gal = pics.length ? `<div class="hm-gal">${pics.map((x) => `<figure>${UI.picImg('visit-photos', x.p, 'alt="รูปเยี่ยมบ้าน"')}<figcaption class="muted small">${fmtDate(x.at)}</figcaption></figure>`).join('')}</div>` : '<p class="muted">ยังไม่มีรูปเยี่ยมบ้าน</p>';
    const acts = `<div class="hm-acts" style="margin-bottom:10px">${!Store.readOnly() ? `<button class="btn blue sm" data-action="care-visit" data-student="${esc(sid)}">${icon('house', 'i16')}บันทึกเยี่ยมบ้าน</button>` : ''}
      ${h ? `<button class="btn green sm" data-action="home-nav" data-student="${esc(sid)}">${icon('navigation', 'i16')}นำทาง</button>` : ''}
      ${Store.canPhoto(s) ? `<button class="btn amber sm" data-action="home-pin" data-student="${esc(sid)}">${icon('crosshair', 'i16')}${h ? 'แก้พิกัดบ้าน' : 'ปักหมุดบ้าน'}</button>` : ''}</div>`;
    const d = dialog({ title: UI.fullName(s), size: 'lg', footer: '<button type="button" class="btn ghost" data-close>ปิด</button>',
      body: `${acts}<div class="tabs hm-dtabs" role="tablist">${TABS.map(([k, l]) => `<button type="button" class="tab" role="tab" data-dt="${k}">${l}</button>`).join('')}</div>
        <div data-dsec="info">${info}</div><div data-dsec="follow" hidden>${follow}</div><div data-dsec="visits" hidden>${vis}</div><div data-dsec="pics" hidden>${gal}</div>` });
    const f = d.form, showT = (k) => {
      f.querySelectorAll('[data-dsec]').forEach((x) => { x.hidden = x.dataset.dsec !== k; });
      f.querySelectorAll('[data-dt]').forEach((b) => { b.classList.toggle('on', b.dataset.dt === k); b.setAttribute('aria-selected', b.dataset.dt === k ? 'true' : 'false'); });
    };
    f.querySelectorAll('[data-dt]').forEach((b) => b.addEventListener('click', () => showT(b.dataset.dt)));
    showT(tab); UI.refreshIcons && UI.refreshIcons(); UI.hydratePhotos(f);
  }
  async function mount(root) {
    const el = root.querySelector('#hm-map'); if (!el) return;
    let L; try { L = await loadLeaflet(); } catch (e) { el.innerHTML = `<div class="notice danger" style="margin:12px">${esc(e.message)} · <button class="btn ghost sm" type="button" data-hm-retry>ลองใหม่</button></div>`; el.querySelector('[data-hm-retry]').onclick = () => mount(root); return; }
    if (!el.isConnected) return;
    el.innerHTML = '';
    const [g, r] = el.closest('#hm-card').dataset.room.split('/'), hm = homes(), map = baseMap(L, el, false), pts = [];
    cur = { L, map, layer: L.layerGroup().addTo(map), marks: [], me: null };
    const school = Store.s.schoolLoc;
    if (school) {
      L.marker([school.lat, school.lng], { icon: schoolIcon(L), title: 'โรงเรียน', zIndexOffset: 500 }).addTo(map).bindPopup('<b>โรงเรียน</b>')
        .bindTooltip(`${icon('graduation-cap', 'i16')} โรงเรียน`, { permanent: true, direction: 'bottom', offset: [0, 10], className: 'hm-school-lbl' });
      pts.push([school.lat, school.lng]);
    }
    roomStudents(g, r).forEach((s) => {
      const h = hm.get(s.id); if (!h) return;
      const { key } = status(s.id), [tone, label] = ST[key];
      const m = L.marker([h.lat, h.lng], { icon: houseIcon(L, tone), title: UI.fullName(s) + ' · ' + label, keyboard: true }).addTo(map).bindPopup(popHtml(s, h));
      cur.marks.push({ m, s, key });
      pts.push([h.lat, h.lng]);
    });
    map.on('popupopen tooltipopen', () => UI.refreshIcons());
    tools(root, map);
    root.querySelectorAll('[data-hm-plan]').forEach((b) => b.addEventListener('click', () => { if (is3d()) set3d(root, false); drawPlan(b.dataset.hmPlan); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }));
    const tg = root.querySelector('[data-hm-3d]'); if (tg) tg.addEventListener('click', () => set3d(root, !is3d()));
    if (is3d()) set3d(root, true);
    if (pts.length > 1) map.fitBounds(pts, { padding: [30, 30], maxZoom: 17 });
    else if (pts.length) map.setView(pts[0], 16);
    else map.setView([13.75, 100.5], 6); // Thailand, until the school position is set
  }

  // GPS → { lat, lng, accuracy }; asks only when the button is pressed, never watches the position
  function gps() {
    return new Promise((ok, fail) => {
      if (framed()) return fail(new Error('frame'));
      if (!navigator.geolocation) return fail(new Error('อุปกรณ์นี้ไม่รองรับการหาตำแหน่ง'));
      navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
        (e) => fail(new Error(e.code === 1 ? 'ไม่ได้อนุญาตให้เข้าถึงตำแหน่ง · เปิดสิทธิ์ตำแหน่งในการตั้งค่าเบราว์เซอร์ แล้วกดอีกครั้ง' : e.code === 3 ? 'หาตำแหน่งไม่ทันเวลา · ลองใหม่ในที่โล่ง' : 'หาตำแหน่งไม่สำเร็จ · ลองใหม่')),
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
    });
  }
  const directUrl = () => 'https://student69-debug.github.io/Student-Affairs---Thk/' + (window.App && App.hash ? App.hash() : '');

  // shared picker: GPS button + map (click / drag) + typed numbers; resolves through onSave({ lat, lng, accuracy, source })
  // center = where the map opens when there is no start (the student page has no settings loaded, it passes the school from parent_home_pin)
  function pickerDialog({ title, start, old, onSave, onClear, center, help }) {
    const sloc = center || (Store.data && Store.data.settings && Store.data.settings.schoolLoc) || null;
    const d = dialog({ title, size: 'lg', submitLabel: 'บันทึกพิกัด', body: `<div class="form-grid">
        ${old ? `<div class="field full"><div class="notice">${icon('info', 'i16')}<span>มีพิกัดเดิมแล้ว (${esc(old.by || '')} · ${fmtDate(old.updatedAt, true)}) · บันทึกใหม่จะแทนที่พิกัดเดิม</span></div></div>` : ''}
        <div class="field full"><button type="button" class="btn primary" data-hm-gps>${icon('crosshair', 'i16')}ใช้ตำแหน่ง ณ จุดที่ยืน (GPS)</button>
          <div class="muted small" data-hm-msg style="margin-top:6px">${help || 'ยืนที่หน้าบ้านแล้วกดปุ่ม หรือแตะ / ลากหมุดบนแผนที่'}</div></div>
        <div class="field full"><div class="hm-map hm-pick" data-hm-pick><div class="muted small" style="padding:16px">กำลังโหลดแผนที่…</div></div></div>
        <div class="field"><label>ละติจูด (Latitude)</label><input class="input" name="lat" inputmode="decimal" required pattern="^-?[0-9]{1,3}(\\.[0-9]+)?$"></div>
        <div class="field"><label>ลองจิจูด (Longitude)</label><input class="input" name="lng" inputmode="decimal" required pattern="^-?[0-9]{1,3}(\\.[0-9]+)?$"></div>
        ${onClear ? `<div class="field full"><button type="button" class="btn ghost sm" data-hm-clear>${icon('trash-2', 'i16')}ลบพิกัดเดิม</button></div>` : ''}</div>`,
      onSubmit: async (v) => {
        const lat = Number(v.lat), lng = Number(v.lng);
        if (!(lat >= 5 && lat <= 21 && lng >= 97 && lng <= 106)) { toast('พิกัดต้องอยู่ในประเทศไทย (ละติจูด 5–21, ลองจิจูด 97–106)'); return false; }
        if (old && !(await UI.confirm('แทนที่พิกัดเดิมด้วยพิกัดใหม่?', { tone: 'warn', ok: 'แทนที่' }))) return false;
        await onSave({ lat, lng, accuracy: src === 'gps' ? acc : null, source: src });
      } });
    const f = d.form, msg = f.querySelector('[data-hm-msg]'), lat = f.querySelector('[name=lat]'), lng = f.querySelector('[name=lng]');
    let src = 'manual', acc = null, marker, map;
    const put = (p, how) => { lat.value = p.lat.toFixed(6); lng.value = p.lng.toFixed(6); src = how; if (marker) { marker.setLatLng([p.lat, p.lng]); map.setView([p.lat, p.lng], Math.max(map.getZoom(), 17)); } };
    [lat, lng].forEach((i) => i.addEventListener('input', () => { src = 'manual'; acc = null; const a = Number(lat.value), b = Number(lng.value); if (marker && a && b) marker.setLatLng([a, b]); }));
    if (start) { lat.value = Number(start.lat).toFixed(6); lng.value = Number(start.lng).toFixed(6); }
    f.querySelector('[data-hm-gps]').addEventListener('click', async (e) => {
      const b = e.currentTarget; b.disabled = true; msg.textContent = 'กำลังหาตำแหน่ง…';
      try {
        const p = await gps(); acc = p.accuracy; put(p, 'gps');
        msg.innerHTML = `ได้ตำแหน่งแล้ว · แม่นยำประมาณ ±${Math.round(p.accuracy)} เมตร${p.accuracy > 50 ? ' <b class="text-danger">(ค่อนข้างคลาดเคลื่อน · ออกไปที่โล่งแล้วกดอีกครั้ง หรือลากหมุดให้ตรงบ้าน)</b>' : ''}`;
      } catch (err) {
        if (err.message === 'frame') { msg.innerHTML = `ลิงก์โรงเรียนใช้ GPS ไม่ได้ (หน้าเว็บอยู่ในกรอบ) · <button type="button" class="btn ghost sm" data-hm-top>เปิดหน้านี้โดยตรง</button> หรือแตะเลือกบนแผนที่แทน`; msg.querySelector('[data-hm-top]').onclick = () => { try { window.top.location.href = directUrl(); } catch (x) { window.open(directUrl(), '_blank', 'noopener'); } }; }
        else msg.textContent = err.message + ' · หรือแตะเลือกบนแผนที่ / กรอกพิกัดเอง';
      } finally { b.disabled = false; }
    });
    const clr = f.querySelector('[data-hm-clear]');
    if (clr) clr.addEventListener('click', async () => { if (await UI.confirm('ลบพิกัดบ้านของนักเรียนคนนี้?', { tone: 'danger', ok: 'ลบพิกัด' })) { await onClear(); d.close(); } });
    loadLeaflet().then((L) => {
      const el = f.querySelector('[data-hm-pick]'); if (!el.isConnected) return; el.innerHTML = '';
      map = baseMap(L, el); const c = start || sloc || { lat: 13.75, lng: 100.5 };
      map.setView([c.lat, c.lng], start || sloc ? 17 : 6);
      marker = L.marker([c.lat, c.lng], { draggable: true }).addTo(map);
      marker.on('dragend', () => { const p = marker.getLatLng(); put({ lat: p.lat, lng: p.lng }, 'map'); acc = null; });
      map.on('click', (e) => { put({ lat: e.latlng.lat, lng: e.latlng.lng }, 'map'); acc = null; });
      setTimeout(() => map.invalidateSize(), 200);
    }).catch((e) => { f.querySelector('[data-hm-pick]').innerHTML = `<div class="notice danger" style="margin:12px">${esc(e.message)} · กรอกพิกัดเองได้</div>`; });
    return d;
  }

  function pinDialog(sid) {
    const s = Store.student(sid);
    if (!s || !Store.canPhoto(s)) { toast('ไม่มีสิทธิ์ปักหมุดบ้านนักเรียนคนนี้'); return; }
    const old = homes().get(sid);
    pickerDialog({ title: 'พิกัดบ้าน · ' + UI.fullName(s), start: old, old,
      onSave: async (p) => { await Store.homePinSet(sid, p); App.render(); },
      onClear: old ? async () => { await Store.homePinClear(sid); toast('ลบพิกัดแล้ว'); App.render(); } : null });
  }
  function schoolDialog() {
    if (!Store.isAdmin()) return;
    pickerDialog({ title: 'ตำแหน่งโรงเรียน', start: Store.s.schoolLoc,
      onSave: async (p) => { await Store.saveSettings({ schoolLoc: { lat: p.lat, lng: p.lng } }); App.render(); } });
  }


  /* ---- มุมมอง 3 มิติ (round 5, 11 Dec 2026): MapLibre GL + OpenFreeMap (free, no key) loaded only when the button is pressed;
     tilted map with the style's 3D buildings, each home a small block in its status colour, the school a large navy block.
     2D stays the default (lighter on phones, keyboard friendly); the choice is kept for this tab (sessionStorage). ---- */
  let gl, map3d = null;
  const is3d = () => { try { return sessionStorage.getItem('hm-3d') === '1'; } catch (e) { return false; } };
  function loadGL() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (gl) return gl;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css'; document.head.appendChild(css);
    gl = new Promise((ok, fail) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js'; s.onload = () => ok(window.maplibregl); s.onerror = () => { gl = null; fail(new Error('โหลดแผนที่ 3 มิติไม่สำเร็จ')); }; document.head.appendChild(s); });
    return gl;
  }
  // a square footprint of `m` metres around a point, as a GeoJSON ring
  function box(lat, lng, m) {
    const dy = m / 2 / 111320, dx = m / 2 / (111320 * Math.cos(lat * Math.PI / 180));
    return [[[lng - dx, lat - dy], [lng + dx, lat - dy], [lng + dx, lat + dy], [lng - dx, lat + dy], [lng - dx, lat - dy]]];
  }
  // a rectangle x1..x2 metres east, y1..y2 metres north of a point, as a GeoJSON ring
  function rect(lat, lng, x1, y1, x2, y2) {
    const ky = 1 / 111320, kx = 1 / (111320 * Math.cos(lat * Math.PI / 180)), p = (x, y) => [lng + x * kx, lat + y * ky];
    return [[p(x1, y1), p(x2, y1), p(x2, y2), p(x1, y2), p(x1, y1)]];
  }
  // school in 3D (11 Dec 2026): cream walls, stepped orange roof with a red top, flag pole in front with the Thai flag (1:1:2:1:1);
  // parts are fill-extrusions with a base (b) and top (h) in metres; only the walls get a dot when zoomed out
  const SCHOOL_3D = [
    ['#f3e6c8', -30, -18, 30, 18, 0, 12, true], ['#f28c28', -31, -19, 31, 19, 12, 14], ['#ea7d1f', -24, -13, 24, 13, 14, 16.5],
    ['#e06f17', -17, -8, 17, 8, 16.5, 19], ['#d9661a', -10, -3.5, 10, 3.5, 19, 21], ['#c70e14', -3, -2.5, 3, 2.5, 21, 22.5],
    ['#5b6472', -0.5, -26.5, 0.5, -25.5, 0, 36],
    ['#c70e14', 0.5, -26.3, 10, -25.7, 34, 35], ['#ffffff', 0.5, -26.3, 10, -25.7, 33, 34], ['#1e2a78', 0.5, -26.3, 10, -25.7, 31, 33],
    ['#ffffff', 0.5, -26.3, 10, -25.7, 30, 31], ['#c70e14', 0.5, -26.3, 10, -25.7, 29, 30]];
  function blocks(g, r) {
    const hm = homes(), f = [], school = Store.s.schoolLoc;
    if (school) SCHOOL_3D.forEach(([color, x1, y1, x2, y2, b, h, dot]) => f.push({ type: 'Feature', properties: { sid: '', color, b, h, dot: !!dot }, geometry: { type: 'Polygon', coordinates: rect(school.lat, school.lng, x1, y1, x2, y2) } }));
    roomStudents(g, r).forEach((s) => { const h = hm.get(s.id); if (h) f.push({ type: 'Feature', properties: { sid: s.id, color: COLOR[ST[status(s.id).key][0]], b: 0, h: 14, dot: true }, geometry: { type: 'Polygon', coordinates: box(h.lat, h.lng, 24) } }); });
    return { type: 'FeatureCollection', features: f };
  }
  function set3d(root, on) {
    const el2 = root.querySelector('#hm-map'), el3 = root.querySelector('#hm-map3d'), tg = root.querySelector('[data-hm-3d]'); if (!el2 || !el3) return;
    try { sessionStorage.setItem('hm-3d', on ? '1' : '0'); } catch (e) { /* private mode */ }
    el2.hidden = on; el3.hidden = !on;
    const stg = root.querySelector('#hm-stage'); if (stg) stg.classList.toggle('is3d', on);
    if (tg) { tg.setAttribute('aria-pressed', on ? 'true' : 'false'); tg.innerHTML = `${icon(on ? 'map' : 'box', 'i16')}${on ? 'กลับเป็นแผนที่ 2 มิติ' : 'มุมมอง 3 มิติ'}`; UI.refreshIcons(); }
    if (!on) { if (map3d) { map3d.remove(); map3d = null; } if (cur) cur.map.invalidateSize(); return; }
    mount3d(el3);
  }
  async function mount3d(el) {
    if (map3d) { map3d.remove(); map3d = null; }
    el.innerHTML = '<div class="muted small" style="padding:16px">กำลังโหลดแผนที่ 3 มิติ…</div>';
    let M; try { M = await loadGL(); } catch (e) { el.innerHTML = `<div class="notice danger" style="margin:12px">${esc(e.message)}</div>`; return; }
    if (!el.isConnected || el.hidden) return;
    el.innerHTML = '';
    const [g, r] = el.closest('#hm-card').dataset.room.split('/'), data = blocks(g, r), school = Store.s.schoolLoc;
    let map;
    try { map = new M.Map({ container: el, style: 'https://tiles.openfreemap.org/styles/liberty', center: school ? [school.lng, school.lat] : [100.5, 13.75], zoom: school ? 16 : 6, pitch: 60, bearing: -20, attributionControl: { compact: true } }); }
    catch (e) { el.innerHTML = '<div class="notice danger" style="margin:12px">เครื่องนี้แสดงแผนที่ 3 มิติไม่ได้ (ไม่รองรับ WebGL) · ใช้แผนที่ 2 มิติแทน</div>'; return; }
    map3d = map;
    map.addControl(new M.NavigationControl({ visualizePitch: true }), 'top-right');
    map.on('error', (e) => { if (e && e.error && /webgl/i.test(String(e.error.message))) el.innerHTML = '<div class="notice danger" style="margin:12px">เครื่องนี้แสดงแผนที่ 3 มิติไม่ได้ · ใช้แผนที่ 2 มิติแทน</div>'; });
    map.on('load', () => {
      map.addSource('hm-blocks', { type: 'geojson', data });
      map.addLayer({ id: 'hm-blocks', type: 'fill-extrusion', source: 'hm-blocks', paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['coalesce', ['get', 'b'], 0], 'fill-extrusion-opacity': 0.95 } });
      // zoomed out a 24 m block is a speck: a dot in the same colour (white ring) shows every home until the blocks are big enough
      map.addSource('hm-dots', { type: 'geojson', data: { type: 'FeatureCollection', features: data.features.filter((x) => x.properties.dot).map((x) => ({ type: 'Feature', properties: x.properties, geometry: { type: 'Point', coordinates: x.geometry.coordinates[0][0] } })) } });
      map.addLayer({ id: 'hm-dots', type: 'circle', source: 'hm-dots', maxzoom: 16.5, paint: { 'circle-color': ['get', 'color'], 'circle-radius': ['case', ['==', ['get', 'sid'], ''], 11, 8], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-pitch-alignment': 'viewport' } });
      const pts = data.features.map((x) => x.geometry.coordinates[0][0]);
      if (pts.length > 1) { const b = pts.reduce((bb, p) => bb.extend(p), new M.LngLatBounds(pts[0], pts[0])); map.fitBounds(b, { padding: 50, maxZoom: 17, pitch: 60, bearing: -20, duration: 0 }); }
      ['hm-blocks', 'hm-dots'].forEach((l) => { map.on('mouseenter', l, () => { map.getCanvas().style.cursor = 'pointer'; }); map.on('mouseleave', l, () => { map.getCanvas().style.cursor = ''; }); });
      map.on('click', (e) => {
        e.features = map.queryRenderedFeatures(e.point, { layers: ['hm-blocks', 'hm-dots'] });
        const f = e.features && e.features[0]; if (!f) return;
        const sid = f.properties.sid, s = sid && Store.student(sid), h = sid && homes().get(sid);
        // the popup is tall: put the home near the bottom of the box and open the popup above it, never wider than the map
        const box = map.getContainer(), H = box.clientHeight, Wd = box.clientWidth;
        map.easeTo({ center: e.lngLat, offset: [0, Math.round(H * 0.32)], duration: 300 });
        new M.Popup({ anchor: 'bottom', maxWidth: Math.min(300, Wd - 24) + 'px', offset: 12 }).setLngLat(e.lngLat).setHTML(s && h ? popHtml(s, h) : '<b>โรงเรียน</b>').addTo(map);
        UI.refreshIcons();
      });
    });
  }

  /* ---- แผนเยี่ยมบ้าน (round 2, 11 Dec 2026): one room, one day, ordered homes; progress = visits recorded on / after the day ---- */
  const bkkDay = (d) => new Date(new Date(d).getTime() + 7 * 3600e3).toISOString().slice(0, 10);
  const visitedOn = (sid, day) => (D().care.visits || []).some((v) => v.studentId === sid && bkkDay(v.at) >= day);
  const canPlan = (g, r) => Store.canPhoto({ grade: Number(g), room: Number(r) });
  const km = (a, b) => { const R = 6371, t = Math.PI / 180, dl = (b.lat - a.lat) * t, dn = (b.lng - a.lng) * t;
    const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  // shortcut: nearest-next-home from the school (no road distances, no manual reordering); good enough for ≤25 homes of one room
  function order(ids) {
    const hm = homes(), pinned = ids.filter((id) => hm.has(id)), rest = ids.filter((id) => !hm.has(id)), out = [];
    let at = Store.s.schoolLoc || (pinned.length ? hm.get(pinned[0]) : null);
    while (pinned.length) { let bi = 0; pinned.forEach((id, i) => { if (km(at, hm.get(id)) < km(at, hm.get(pinned[bi]))) bi = i; }); at = hm.get(pinned[bi]); out.push(pinned.splice(bi, 1)[0]); }
    return out.concat(rest);
  }
  // Google Maps takes up to 9 stops between start and end: split long plans into legs of 10 homes; start = where the phone is
  function routeLinks(plan) {
    const hm = homes(), todo = plan.stops.filter((id) => hm.has(id) && !visitedOn(id, plan.day)).map((id) => hm.get(id)), out = [];
    const ll = (h) => `${Number(h.lat).toFixed(6)},${Number(h.lng).toFixed(6)}`;
    for (let i = 0; i < todo.length; i += 10) {
      const leg = todo.slice(i, i + 10), dest = leg.pop();
      out.push(`https://www.google.com/maps/dir/?api=1${i ? '&origin=' + ll(todo[i - 1]) : ''}&destination=${ll(dest)}${leg.length ? '&waypoints=' + encodeURIComponent(leg.map(ll).join('|')) : ''}&travelmode=driving`);
    }
    return out;
  }
  // the map's own buttons sit in the page-head row with the record buttons (11 Dec 2026, user)
  // 6 buttons in the row on every tab (user, 11 Dec 2026): file import + school location stay on the map card;
  // pick = the visit tab's room, null elsewhere = the dialog asks for the room when the person has several
  const planRooms = () => Apps.get('care').summaryRooms().filter((r) => canPlan(r.grade, r.room));
  function topActions(pick) {
    const d = pick ? (canPlan(pick.grade, pick.room) ? `data-grade="${pick.grade}" data-room="${pick.room}"` : null) : (planRooms().length ? '' : null);
    return d === null ? '' : `<button class="btn primary" data-action="visit-plan" ${d}>${icon('list-plus')}สร้างแผนเยี่ยม</button>`;
  }
  function plansHtml(pick, st) {
    const t = bkkDay(Date.now()), byId = new Map(st.map((s) => [s.id, s])), hm = homes();
    const list = (D().care.visitPlans || []).filter((p) => p.grade === Number(pick.grade) && p.room === Number(pick.room));
    const up = list.filter((p) => p.day >= t).sort((a, b) => a.day.localeCompare(b.day)), past = list.filter((p) => p.day < t).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 5);
    const row = (p) => {
      const done = p.stops.filter((id) => visitedOn(id, p.day)).length, links = routeLinks(p), mine = canPlan(p.grade, p.room);
      return `<div class="hm-plan"><div class="hm-plan-head"><b>${fmtDate(p.day)}</b>${p.day === t ? ' <span class="badge blue">วันนี้</span>' : ''}
          <span class="badge ${done === p.stops.length ? 'green' : 'amber'}">เยี่ยมแล้ว ${done} / ${p.stops.length} บ้าน</span>${p.note ? `<span class="muted small">${esc(p.note)}</span>` : ''}</div>
        <ol class="hm-stops">${p.stops.map((id) => { const s = byId.get(id); return `<li>${s ? esc(UI.fullName(s)) : esc(id)}${visitedOn(id, p.day) ? ' <span class="badge green">เยี่ยมแล้ว</span>' : ''}${hm.has(id) ? '' : ' <span class="muted small">(ยังไม่มีพิกัด)</span>'}</li>`; }).join('')}</ol>
        <div class="hm-acts">${links.map((u, i) => `<a class="btn green sm" href="${esc(u)}" target="_blank" rel="noopener">${icon('navigation', 'i16')}เปิดเส้นทาง${links.length > 1 ? ' ช่วง ' + (i + 1) : ''}</a>`).join('')}
          <button type="button" class="btn blue sm" data-hm-plan="${esc(p.id)}">${icon('map', 'i16')}ดูบนแผนที่</button>
          ${mine ? `<button class="btn amber sm" data-action="visit-plan" data-plan="${esc(p.id)}">${icon('pencil', 'i16')}แก้แผน</button>` : ''}
          ${mine && (Store.isAdmin() || p.byUser === Store.profile.id) ? `<button class="btn ghost sm" data-action="visit-plan-del" data-plan="${esc(p.id)}" aria-label="ลบแผน">${icon('trash-2', 'i16')}</button>` : ''}</div>
        <div class="muted small">วางแผนโดย ${esc(p.by || '')}</div></div>`;
    };
    return `<div class="hm-plans" id="hm-plans"><div class="actions" style="justify-content:space-between"><h4 style="margin:0;font-size:15px">แผนเยี่ยมบ้าน</h4>
</div>
      ${up.length ? up.map(row).join('') : '<p class="muted small">ยังไม่มีแผนที่จะถึง · กด "สร้างแผนเยี่ยม" ด้านบนของหน้า เลือกบ้านที่จะไปในวันเดียวกัน ระบบเรียงลำดับตามระยะทางจากโรงเรียนให้</p>'}
      ${past.length ? `<details><summary class="muted small">แผนที่ผ่านมา (${past.length})</summary>${past.map(row).join('')}</details>` : ''}</div>`;
  }
  function drawPlan(id) {
    const p = (D().care.visitPlans || []).find((x) => x.id === id); if (!p || !cur) return;
    const { L, map, layer } = cur, hm = homes(), pts = []; layer.clearLayers();
    if (Store.s.schoolLoc) pts.push([Store.s.schoolLoc.lat, Store.s.schoolLoc.lng]);
    p.stops.filter((sid) => hm.has(sid)).forEach((sid, i) => {
      const h = hm.get(sid), done = visitedOn(sid, p.day); pts.push([h.lat, h.lng]);
      L.marker([h.lat, h.lng], { icon: L.divIcon({ className: 'hm-pin', iconSize: [26, 26], iconAnchor: [13, 13], html: `<span class="hm-num${done ? ' done' : ''}">${i + 1}</span>` }), zIndexOffset: 1000, keyboard: false }).addTo(layer);
    });
    if (pts.length > 1) { L.polyline(pts, { color: '#111770', weight: 3, dashArray: '6 6' }).addTo(layer); map.fitBounds(pts, { padding: [30, 30], maxZoom: 17 }); }
  }
  function planDialog(el) {
    const old = el.dataset.plan ? (D().care.visitPlans || []).find((x) => x.id === el.dataset.plan) : null;
    if (!old && !el.dataset.grade) {
      const rooms = planRooms();
      if (!rooms.length) { toast('ไม่มีห้องที่วางแผนเยี่ยมบ้านได้'); return; }
      if (rooms.length === 1) return planDialog({ dataset: { grade: rooms[0].grade, room: rooms[0].room } });
      dialog({ title: 'สร้างแผนเยี่ยมบ้าน · เลือกห้อง', submitLabel: 'ถัดไป', body: `<div class="field"><label>ห้อง</label><select class="select" name="room">${rooms.map((x) => `<option value="${x.grade}/${x.room}">ม.${x.grade}/${x.room}</option>`).join('')}</select></div>`,
        onSubmit: (v) => { const [gg, rr] = String(v.room).split('/'); setTimeout(() => planDialog({ dataset: { grade: gg, room: rr } }), 0); } });
      return;
    }
    const g = old ? old.grade : Number(el.dataset.grade), r = old ? old.room : Number(el.dataset.room);
    if (!canPlan(g, r)) { toast('ไม่มีสิทธิ์วางแผนเยี่ยมบ้านห้องนี้'); return; }
    const hm = homes(), st = roomStudents(g, r), on = new Set(old ? old.stops : el.dataset.student ? [el.dataset.student] : []);
    const sorted = [...st.filter((s) => hm.has(s.id)), ...st.filter((s) => !hm.has(s.id))];
    const tomorrow = bkkDay(Date.now() + 86400e3);
    dialog({ title: (old ? 'แก้แผนเยี่ยมบ้าน' : 'สร้างแผนเยี่ยมบ้าน') + ` · ม.${g}/${r}`, size: 'lg', submitLabel: 'บันทึกแผน', body: `<div class="form-grid">
        <div class="field"><label>วันที่จะไปเยี่ยม</label><input class="input" type="date" name="day" required value="${esc(old ? old.day : tomorrow)}"></div>
        <div class="field"><label>หมายเหตุ (ไม่บังคับ)</label><input class="input" name="note" maxlength="500" value="${esc(old && old.note || '')}" placeholder="เช่น ไปกับครูอีกท่าน · รถโรงเรียน"></div>
        <div class="field full"><label>บ้านที่จะไป (1–25 คน) · ระบบเรียงลำดับตามระยะทางจากโรงเรียนเมื่อบันทึก</label>
          <div class="hm-pickl">${sorted.map((s) => { const k = status(s.id).key; return `<label class="hm-chk"><input type="checkbox" name="stop" value="${esc(s.id)}" ${on.has(s.id) ? 'checked' : ''}>
            <span>${s.no ? esc(s.no) + '. ' : ''}${esc(UI.fullName(s))}</span> <span class="badge ${ST[k][0]}">${ST[k][1]}</span>${hm.has(s.id) ? '' : ' <span class="muted small">ยังไม่มีพิกัด</span>'}</label>`; }).join('')}</div></div></div>`,
      onSubmit: async (v, f) => {
        const ids = [...f.querySelectorAll('[name=stop]:checked')].map((x) => x.value);
        if (!ids.length || ids.length > 25) { toast('เลือกนักเรียน 1–25 คน'); return false; }
        await Store.visitPlanSave({ id: old ? old.id : null, grade: g, room: r, day: v.day, note: (v.note || '').trim(), stops: order(ids) });
        toast('บันทึกแผนเยี่ยมบ้านแล้ว'); App.render();
      } });
  }
  async function planDelete(id) {
    if (!(await UI.confirm('ลบแผนเยี่ยมบ้านนี้? (บันทึกเยี่ยมบ้านที่ทำไปแล้วไม่หาย)', { tone: 'danger', ok: 'ลบแผน' }))) return;
    await Store.visitPlanDelete(id); toast('ลบแผนแล้ว'); App.render();
  }

  /* ---- ติดตามผลหลังเยี่ยมบ้าน (round 3, 11 Dec 2026): a student whose latest visit of the year ticked a risk / problem needs follow-up
     until an entry says "ปิดเรื่อง"; the bell reminds on the next date (or a week after the visit when nothing was recorded yet) ---- */
  const METHOD = { phone: 'โทรศัพท์คุยกับผู้ปกครอง', revisit: 'เยี่ยมบ้านซ้ำ', meeting: 'เชิญผู้ปกครองมาโรงเรียน', referral: 'ส่งต่อ (ครูแนะแนว / หน่วยงาน)', line: 'LINE / ข้อความ', other: 'อื่น ๆ' };
  const OUT = { better: ['green', 'ดีขึ้น'], same: ['amber', 'เหมือนเดิม'], worse: ['red', 'แย่ลง'] };
  function follows(sid, since) { return (D().care.visitFollow || []).filter((f) => f.studentId === sid && bkkDay(f.at) >= since).sort((a, b) => String(b.at).localeCompare(String(a.at))); }
  const canFollow = (s) => Store.canPhoto(s) || Store.profile.role === 'counselor';
  // when the next follow-up is due: the entry's next date, else a week after the visit; null when closed / nothing to follow
  function dueOn(st) {
    if (st.key !== 'follow') return null;
    if (st.last) return st.last.nextAt || null;
    return bkkDay(new Date(st.visit.at).getTime() + 7 * 86400e3);
  }
  function followDue() {
    const t = bkkDay(Date.now());
    // start from visits that ticked something (few) instead of every student × every visit (runs with the bell every minute)
    const ids = new Set((D().care.visits || []).filter((v) => (v.flags || []).length).map((v) => v.studentId));
    return [...ids].map((id) => Store.student(id)).filter((s) => s && s.status === 'studying' && canFollow(s))
      .map((s) => ({ s, st: status(s.id) })).filter(({ st }) => { const d = dueOn(st); return d && d <= t; });
  }
  function followHtml(st) {
    const t = bkkDay(Date.now()), rows = st.map((s) => ({ s, x: status(s.id) })).filter(({ x }) => x.key === 'follow' || x.key === 'closed');
    if (!rows.length) return '';
    const care = Apps.get('care'), open = rows.filter(({ x }) => x.key === 'follow'), closed = rows.filter(({ x }) => x.key === 'closed');
    const one = ({ s, x }) => {
      const d = dueOn(x), late = d && d < t, today = d === t;
      const hist = (x.follows || []).map((f) => `<li><b>${fmtDate(f.at)}</b> · ${esc(METHOD[f.method] || f.method)}${f.outcome ? ` <span class="badge ${OUT[f.outcome][0]}">${OUT[f.outcome][1]}</span>` : ''}${f.closed ? ' <span class="badge blue">ปิดเรื่อง</span>' : ''}
          <div class="small" style="white-space:pre-wrap">${esc(f.note)}</div><div class="muted small">${esc(f.by || '')}${f.nextAt ? ' · นัดติดตามครั้งถัดไป ' + fmtDate(f.nextAt) : ''}
          ${Store.isAdmin() || f.byUser === Store.profile.id ? ` <button class="btn ghost sm" data-action="visit-follow-del" data-id="${esc(f.id)}" aria-label="ลบบันทึกติดตามผล">${icon('trash-2', 'i16')}</button>` : ''}</div></li>`).join('');
      return `<div class="hm-plan"><div class="hm-plan-head"><b>${s.no ? esc(s.no) + '. ' : ''}${esc(UI.fullName(s))}</b>
          ${x.key === 'closed' ? '<span class="badge blue">ติดตามจบแล้ว</span>' : d ? `<span class="badge ${late ? 'red' : today ? 'amber' : ''}">${late ? 'เลยกำหนดติดตาม' : today ? 'ถึงกำหนดวันนี้' : 'ติดตามครั้งถัดไป'} ${fmtDate(d)}</span>` : '<span class="badge">ยังไม่ได้นัดครั้งถัดไป</span>'}</div>
        <div class="small">เยี่ยมบ้าน ${fmtDate(x.visit.at)}: ${(x.visit.flags || []).map((k) => esc(care.flagLabel(k))).join(' · ')}</div>
        ${hist ? `<details><summary class="muted small">บันทึกติดตามผล ${x.follows.length} ครั้ง</summary><ol class="hm-stops">${hist}</ol></details>` : '<div class="muted small">ยังไม่มีบันทึกติดตามผล</div>'}
        ${canFollow(s) ? `<div class="hm-acts"><button class="btn accent sm" data-action="visit-follow" data-student="${esc(s.id)}">${icon('clipboard-check', 'i16')}บันทึกติดตามผล</button></div>` : ''}</div>`;
    };
    return `<div class="hm-plans"><h4 style="margin:0;font-size:15px">ติดตามผลหลังเยี่ยมบ้าน (${open.length})</h4>
      ${open.length ? open.map(one).join('') : '<p class="muted small">ไม่มีนักเรียนที่ต้องติดตามในห้องนี้</p>'}
      ${closed.length ? `<details><summary class="muted small">ติดตามจบแล้ว (${closed.length})</summary>${closed.map(one).join('')}</details>` : ''}</div>`;
  }
  function followDialog(sid) {
    const s = Store.student(sid), x = status(sid);
    if (!s || !canFollow(s)) { toast('ไม่มีสิทธิ์บันทึกติดตามผลนักเรียนคนนี้'); return; }
    if (!x.visit) { toast('ยังไม่มีบันทึกเยี่ยมบ้านในปีการศึกษานี้'); return; }
    const t = bkkDay(Date.now()), plus = (n) => bkkDay(Date.now() + n * 86400e3);
    const d = dialog({ title: 'บันทึกติดตามผล · ' + UI.fullName(s), size: 'lg', submitLabel: 'บันทึกติดตามผล', body: `<div class="form-grid">
        <div class="field full"><div class="notice">${icon('info', 'i16')}<span>เยี่ยมบ้าน ${fmtDate(x.visit.at)}: ${(x.visit.flags || []).map((k) => esc(Apps.get('care').flagLabel(k))).join(' · ')}</span></div></div>
        <div class="field"><label>วันที่ติดตาม</label><input class="input" type="date" name="day" required value="${t}" max="${t}"></div>
        <div class="field"><label>วิธีติดตาม</label><select class="select" name="method" required>${Object.entries(METHOD).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
        <div class="field full"><label>ผลการติดตาม / สิ่งที่ทำ <span class="req">*</span></label><textarea class="input" name="note" rows="4" maxlength="2000" required placeholder="เช่น โทรคุยกับมารดา นักเรียนมาเรียนสม่ำเสมอขึ้น ครอบครัวรับปากดูแลเรื่องการเดินทาง"></textarea></div>
        <div class="field full"><label>ภาพรวม (ไม่บังคับ)</label><div class="chips">${Object.entries(OUT).map(([k, [, l]]) => `<label class="hm-chk"><input type="radio" name="outcome" value="${k}"> ${l}</label>`).join('')}</div></div>
        <div class="field full"><label class="hm-chk"><input type="checkbox" name="closed" value="1"> ปิดเรื่อง (ไม่ต้องติดตามต่อ)</label></div>
        <div class="field full" data-next><label>ติดตามครั้งถัดไป</label><input class="input" type="date" name="next" min="${t}" max="${plus(180)}" value="${plus(14)}">
          <div class="chips" style="margin-top:6px">${[[7, '1 สัปดาห์'], [14, '2 สัปดาห์'], [30, '1 เดือน']].map(([n, l]) => `<button type="button" class="btn ghost sm" data-plus="${n}">${l}</button>`).join('')}</div></div></div>`,
      onSubmit: async (v, f) => {
        const closed = !!f.querySelector('[name=closed]').checked, day = v.day || t;
        if (!closed && !v.next) { toast('ใส่วันติดตามครั้งถัดไป หรือติ๊ก "ปิดเรื่อง"'); return false; }
        await Store.visitFollowSave({ student_id: sid, visit_id: x.visit.id, at: day === t ? new Date().toISOString() : day + 'T12:00:00+07:00', method: v.method, note: (v.note || '').trim(),
          outcome: (f.querySelector('[name=outcome]:checked') || {}).value || '', next_at: closed ? '' : v.next, closed });
        toast(closed ? 'บันทึกแล้ว · ปิดเรื่อง' : 'บันทึกติดตามผลแล้ว'); App.render();
      } });
    const f = d.form, box = f.querySelector('[data-next]');
    f.querySelector('[name=closed]').addEventListener('change', (e) => { box.hidden = e.target.checked; });
    f.querySelectorAll('[data-plus]').forEach((b) => b.addEventListener('click', () => { f.querySelector('[name=next]').value = plus(Number(b.dataset.plus)); }));
  }
  function followDelete(id) {
    UI.deleteDialog({ title: 'ลบบันทึกติดตามผล', text: `<p style="margin:0 0 10px">ต้องการลบบันทึกติดตามผลนี้ใช่หรือไม่?</p><div class="notice warn">${icon('info', 'i16')}<span>ระบบเก็บไว้ 30 วัน กู้คืนได้ที่แท็บ "ที่ลบไว้ (30 วัน)" ของแอปดูแลช่วยเหลือนักเรียน</span></div>`, label: 'ลบรายการ',
      run: (pw) => Store.deleteItem('visit_follow', id, pw),
      onDone: (r) => { toast(r === 'ok' ? 'ลบแล้ว · เก็บไว้ 30 วัน ที่แท็บ "ที่ลบไว้"' : 'ไม่พบรายการนี้'); App.render(); } });
  }

  /* ---- นำเข้าพิกัดจากไฟล์ (round 4, 11 Dec 2026): Excel / CSV with a student id and either two columns (lat, lng),
     one "lat, lng" column, or a Google Maps link; preview first, existing pins kept unless "แทนที่" ---- */
  const inTH = (a, b) => a >= 5 && a <= 21 && b >= 97 && b <= 106;
  // → { lat, lng } | { why } ; swapped columns are fixed, short links cannot be opened from the page (no CORS)
  function parseCoords(lat, lng) {
    let a, b;
    if (lng !== undefined && String(lng).trim() !== '') { a = Number(String(lat).trim()); b = Number(String(lng).trim()); }
    else {
      let t = String(lat || '').trim(); if (!t) return { why: 'ไม่มีพิกัด' };
      if (/goo\.gl|maps\.app/i.test(t)) return { why: 'ลิงก์แบบย่อ (เปิดลิงก์ใน Google Maps แล้วคัดลอกตัวเลขพิกัดมาใส่)' };
      try { t = decodeURIComponent(t); } catch (e) { /* keep as typed */ }
      const m = t.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/) || t.match(/@(-?\d+\.\d+),\s*(-?\d+\.\d+)/)
        || t.match(/[?&](?:q|query|destination|ll|daddr)=(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/) || t.match(/(-?\d{1,3}\.\d{3,})\s*[,\s]\s*(-?\d{1,3}\.\d{3,})/);
      if (!m) return { why: 'อ่านพิกัดไม่ได้' };
      a = Number(m[1]); b = Number(m[2]);
    }
    if (!Number.isFinite(a) || !Number.isFinite(b)) return { why: 'อ่านพิกัดไม่ได้' };
    if (!inTH(a, b) && inTH(b, a)) [a, b] = [b, a];
    if (!inTH(a, b)) return { why: 'พิกัดอยู่นอกประเทศไทย' };
    return { lat: a, lng: b };
  }
  const H_ID = /รหัสนักเรียน|เลขประจำตัวนักเรียน|เลขประจำตัว|student.?id|^รหัส$|^id$/i, H_LAT = /ละติจูด|latitude|^lat$/i, H_LNG = /ลองจิจูด|longitude|^lng$|^lon$|^long$/i,
    H_ONE = /พิกัด|ตำแหน่ง|location|ลิงก์|link|แผนที่|google/i;
  // rows = array of arrays (first sheet) → { ready: [{ row, s, lat, lng }], skipped: [{ row, id, why }], error }
  function importRows(rows) {
    let hi = -1, cols;
    for (let i = 0; i < Math.min(rows.length, 10) && hi < 0; i++) {
      const h = (rows[i] || []).map((c) => String(c || '').trim()), f = (re) => h.findIndex((c) => re.test(c) && !/บัตร/.test(c));
      const id = f(H_ID), la = f(H_LAT), ln = f(H_LNG), one = h.findIndex((c, k) => k !== id && H_ONE.test(c));
      if (id >= 0 && ((la >= 0 && ln >= 0) || one >= 0)) { hi = i; cols = { id, la, ln, one }; }
    }
    if (hi < 0) return { error: 'ไม่พบหัวคอลัมน์ ต้องมี "รหัสนักเรียน" และ "ละติจูด" + "ลองจิจูด" หรือคอลัมน์ "พิกัด" / "ลิงก์ Google Maps"', ready: [], skipped: [] };
    const ready = [], skipped = [], seen = new Set();
    rows.slice(hi + 1).forEach((r, k) => {
      const row = hi + k + 2, id = String(r[cols.id] || '').replace(/\D/g, '');
      const blank = !r.some((c) => String(c || '').trim()); if (blank) return;
      if (!id) return skipped.push({ row, id: '', why: 'ไม่มีรหัสนักเรียน' });
      const s = Store.student(id);
      if (!s) return skipped.push({ row, id, why: 'ไม่พบรหัสนี้ในทะเบียน' });
      if (seen.has(id)) return skipped.push({ row, id, why: 'รหัสซ้ำในไฟล์ (ใช้แถวแรก)' });
      seen.add(id);
      if (!Store.canPhoto(s)) return skipped.push({ row, id, why: 'ไม่ใช่นักเรียนที่คุณปักหมุดได้' });
      const c = cols.la >= 0 && cols.ln >= 0 && String(r[cols.la] || '').trim() ? parseCoords(r[cols.la], r[cols.ln]) : parseCoords(cols.one >= 0 ? r[cols.one] : '');
      if (c.why) return skipped.push({ row, id, why: c.why });
      ready.push({ row, s: id, lat: c.lat, lng: c.lng });
    });
    return { ready, skipped };
  }
  function importDialog(el) {
    const g = Number(el.dataset.grade), r = Number(el.dataset.room);
    let res = null;
    const d = dialog({ title: 'นำเข้าพิกัดบ้านจากไฟล์', size: 'lg', submitLabel: 'นำเข้า', body: `<div class="form-grid">
        <div class="field full"><div class="notice">${icon('info', 'i16')}<span>ไฟล์ Excel หรือ CSV ต้องมีคอลัมน์ <b>รหัสนักเรียน</b> และ <b>ละติจูด</b> + <b>ลองจิจูด</b> หรือคอลัมน์เดียว <b>พิกัด</b> (เช่น 14.0721, 100.6152) หรือ <b>ลิงก์ Google Maps</b> แบบเต็ม (ลิงก์ย่อ maps.app.goo.gl อ่านไม่ได้) · นำเข้าได้เฉพาะนักเรียนที่คุณปักหมุดได้</span></div>
          <button type="button" class="btn ghost sm" data-hm-tpl style="margin-top:8px">${icon('download', 'i16')}ดาวน์โหลดแม่แบบ ม.${g}/${r}</button></div>
        <div class="field full"><label>เลือกไฟล์</label><input class="input" type="file" name="file" accept=".xlsx,.xls,.csv"></div>
        <div class="field full" data-hm-res></div>
        <div class="field full"><label class="hm-chk"><input type="checkbox" name="replace" value="1"> แทนที่พิกัดเดิมของนักเรียนที่มีพิกัดแล้ว</label></div></div>`,
      onSubmit: async (v, f) => {
        if (!res || !res.ready.length) { toast('ยังไม่มีแถวที่พร้อมนำเข้า'); return false; }
        const out = await Store.homePinImport(res.ready.map(({ s, lat, lng }) => ({ s, lat, lng })), !!f.querySelector('[name=replace]').checked);
        await UI.confirm(`บันทึกพิกัด ${out.saved} คน${out.kept ? ` · คงพิกัดเดิม ${out.kept} คน (ไม่ได้ติ๊กแทนที่)` : ''}${out.refused ? ` · ไม่มีสิทธิ์ ${out.refused} คน` : ''}${out.bad ? ` · ข้อมูลไม่ถูกต้อง ${out.bad} แถว` : ''}`,
          { title: 'นำเข้าพิกัดเสร็จแล้ว', tone: 'info', ok: 'ตกลง', cancel: 'ปิด' });
        App.render();
      } });
    const f = d.form, box = f.querySelector('[data-hm-res]');
    f.querySelector('[data-hm-tpl]').addEventListener('click', () => {
      const hm = homes(), q = (x) => `"${String(x == null ? '' : x).replace(/"/g, '""')}"`;
      const lines = [['รหัสนักเรียน', 'เลขที่', 'ชื่อ-สกุล', 'ละติจูด', 'ลองจิจูด', 'พิกัด หรือ ลิงก์ Google Maps (ใช้แทนสองช่องก่อนหน้าได้)'].map(q).join(',')]
        .concat(roomStudents(g, r).map((s) => { const h = hm.get(s.id); return [s.id, s.no || '', UI.fullName(s), h ? h.lat : '', h ? h.lng : '', ''].map(q).join(','); }));
      UI.download(`พิกัดบ้าน ม.${g}-${r}.csv`, lines.join('\r\n'));
    });
    f.querySelector('[name=file]').addEventListener('change', async (e) => {
      const file = e.target.files[0]; res = null; box.innerHTML = ''; if (!file) return;
      box.innerHTML = '<span class="muted small">กำลังอ่านไฟล์…</span>';
      try { res = importRows(await UI.readSheet(file, true)); } catch (err) { box.innerHTML = `<div class="notice danger">อ่านไฟล์ไม่ได้: ${esc(err.message)}</div>`; return; }
      if (res.error) { box.innerHTML = `<div class="notice danger">${esc(res.error)}</div>`; return; }
      const has = res.ready.filter((x) => homes().has(x.s)).length;
      box.innerHTML = `<div class="hm-legend"><span class="badge green">พร้อมนำเข้า ${res.ready.length} คน</span>${has ? `<span class="badge amber">ในนั้นมีพิกัดเดิมแล้ว ${has} คน</span>` : ''}<span class="badge ${res.skipped.length ? 'red' : ''}">ข้าม ${res.skipped.length} แถว</span></div>
        ${res.skipped.length ? `<details style="margin-top:6px"><summary class="small">ดูแถวที่ข้าม</summary><div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>แถว</th><th>รหัส</th><th>เหตุผล</th></tr></thead><tbody>
          ${res.skipped.slice(0, 200).map((x) => `<tr><td>${x.row}</td><td>${esc(x.id)}</td><td>${esc(x.why)}</td></tr>`).join('')}</tbody></table></div>
          <button type="button" class="btn ghost sm" data-hm-skip>${icon('download', 'i16')}ดาวน์โหลดแถวที่ข้าม (CSV)</button></details>` : ''}`;
      const sk = box.querySelector('[data-hm-skip]');
      if (sk) sk.addEventListener('click', () => UI.download('แถวที่ไม่ได้นำเข้า.csv', ['แถว,รหัสนักเรียน,เหตุผล'].concat(res.skipped.map((x) => `${x.row},${String(x.id)},"${x.why.replace(/"/g, '""')}"`)).join('\r\n')));
      UI.refreshIcons();
    });
  }

  window.HomeMap = { topActions, navDialog, detailDialog, pickerDialog, schoolHtml, schoolStats, get3d: () => map3d, blocks, importDialog, importRows, parseCoords, followDialog, followDelete, followDue, html, mount, pinDialog, schoolDialog, status, navUrl, order, routeLinks, planDialog, planDelete };
})();
