/* แผนที่บ้านนักเรียน (care app → เยี่ยมบ้าน, 11 Dec 2026): pins from public.student_homes (read = who sees the student's
   personal fields), colour = this academic year's latest visit, GPS "ณ จุดที่ยืน", navigation via Google Maps.
   Leaflet + OpenStreetMap / Esri satellite are loaded only when the tab is drawn. */
(function () {
  const { esc, icon, fmtDate, dialog, toast } = UI;
  const D = () => Store.data;
  const ST = { done: ['green', 'เยี่ยมแล้ว'], follow: ['red', 'ต้องติดตามช่วยเหลือ'], wait: ['amber', 'ยังไม่ได้เยี่ยม'] };
  const COLOR = { green: '#16a34a', red: '#dc2626', amber: '#d97706' };
  const homes = () => new Map((D().care.homes || []).map((h) => [h.studentId, h]));
  const navUrl = (h) => `https://www.google.com/maps/dir/?api=1&destination=${Number(h.lat).toFixed(6)},${Number(h.lng).toFixed(6)}`;
  const framed = () => { try { return window.top !== window.self; } catch (e) { return true; } };

  let leaflet;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leaflet) return leaflet;
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    leaflet = new Promise((ok, fail) => { const s = document.createElement('script'); s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js'; s.onload = () => ok(window.L); s.onerror = () => { leaflet = null; fail(new Error('โหลดแผนที่ไม่สำเร็จ')); }; document.head.appendChild(s); });
    return leaflet;
  }
  function baseMap(L, el) {
    const map = L.map(el, { zoomControl: true });
    const road = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' });
    const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Esri' });
    road.addTo(map); L.control.layers({ 'แผนที่ถนน': road, 'ดาวเทียม': sat }).addTo(map);
    return map;
  }
  const houseIcon = (L, tone) => L.divIcon({ className: 'hm-pin', iconSize: [30, 30], iconAnchor: [15, 28], popupAnchor: [0, -26],
    html: `<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M3 11 12 3l9 8v10H3z" fill="${COLOR[tone]}" stroke="#fff" stroke-width="1.6"/><rect x="10" y="14" width="4" height="7" fill="#fff"/></svg>` });
  const schoolIcon = (L) => L.divIcon({ className: 'hm-pin', iconSize: [36, 36], iconAnchor: [18, 34], popupAnchor: [0, -30],
    html: `<svg viewBox="0 0 24 24" width="36" height="36" aria-hidden="true"><path d="M2 10 12 4l10 6v11H2z" fill="#111770" stroke="#fff" stroke-width="1.4"/><path d="M12 4V1h4v2h-4" fill="#C70E14"/><rect x="6" y="13" width="3" height="3" fill="#fff"/><rect x="15" y="13" width="3" height="3" fill="#fff"/><rect x="10.5" y="15" width="3" height="6" fill="#fff"/></svg>` });

  // this academic year's latest visit decides the colour (any ticked risk / problem item = ต้องติดตาม)
  function status(sid) {
    const care = Apps.get('care'), [from, to] = care.yearRange(care.visitYear());
    const v = (D().care.visits || []).filter((x) => x.studentId === sid && String(x.at).slice(0, 10) >= from && String(x.at).slice(0, 10) <= to).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    return { key: !v ? 'wait' : (v.flags || []).length ? 'follow' : 'done', visit: v };
  }
  function roomStudents(g, r) { return Store.activeStudents().filter((s) => Number(s.grade) === Number(g) && Number(s.room) === Number(r)).sort((a, b) => (a.no || 99) - (b.no || 99)); }

  function html(pick) {
    if (!pick) return '';
    const st = roomStudents(pick.grade, pick.room), hm = homes(), n = { done: 0, follow: 0, wait: 0 }, noPin = [];
    st.forEach((s) => { n[status(s.id).key]++; if (!hm.has(s.id)) noPin.push(s); });
    const school = Store.s.schoolLoc;
    return `<div class="card" id="hm-card" data-room="${pick.grade}/${pick.room}"><div class="card-head"><h3>${icon('map-pin', 'i16')} แผนที่บ้านนักเรียน ม.${pick.grade}/${pick.room}</h3>
        ${Store.isAdmin() ? `<div class="actions"><button class="btn blue sm" data-action="school-pin">${icon('school', 'i16')}${school ? 'แก้ตำแหน่งโรงเรียน' : 'ตั้งตำแหน่งโรงเรียน'}</button></div>` : ''}</div>
      <div class="card-body">
        <div class="hm-legend">${Object.entries(ST).map(([k, [tone, l]]) => `<span class="badge ${tone}">${l} ${n[k]}</span>`).join('')}<span class="badge">ยังไม่มีพิกัด ${noPin.length}</span></div>
        ${!school && Store.isAdmin() ? `<div class="notice warn">${icon('info', 'i16')}<span>ยังไม่ได้ตั้งตำแหน่งโรงเรียน · กดปุ่ม "ตั้งตำแหน่งโรงเรียน" ด้านบน</span></div>` : ''}
        <div id="hm-map" class="hm-map" role="region" aria-label="แผนที่บ้านนักเรียน"><div class="muted small" style="padding:16px">กำลังโหลดแผนที่…</div></div>
        <p class="muted small">สีบ้านตามการเยี่ยมครั้งล่าสุดในปีการศึกษานี้ · แตะบ้านเพื่อดูชื่อ นำทาง หรือบันทึกเยี่ยมบ้าน · พิกัดบ้านเห็นเฉพาะครูที่ดูแลนักเรียนคนนั้น</p>
        ${noPin.length ? `<details class="hm-nopin"><summary>นักเรียนที่ยังไม่มีพิกัดบ้าน (${noPin.length})</summary><div class="list">${noPin.map((s) => `<div class="list-row"><div class="grow">${s.no ? esc(s.no) + '. ' : ''}${esc(UI.fullName(s))}</div>
          ${Store.canPhoto(s) ? `<button class="btn amber sm" data-action="home-pin" data-student="${esc(s.id)}">${icon('crosshair', 'i16')}ปักหมุดบ้าน</button>` : ''}</div>`).join('')}</div></details>` : ''}
      </div></div>`;
  }

  async function mount(root) {
    const el = root.querySelector('#hm-map'); if (!el) return;
    let L; try { L = await loadLeaflet(); } catch (e) { el.innerHTML = `<div class="notice danger" style="margin:12px">${esc(e.message)} · <button class="btn ghost sm" type="button" data-hm-retry>ลองใหม่</button></div>`; el.querySelector('[data-hm-retry]').onclick = () => mount(root); return; }
    if (!el.isConnected) return;
    el.innerHTML = '';
    const [g, r] = el.closest('#hm-card').dataset.room.split('/'), hm = homes(), map = baseMap(L, el), pts = [];
    const school = Store.s.schoolLoc;
    if (school) { L.marker([school.lat, school.lng], { icon: schoolIcon(L), title: 'โรงเรียน' }).addTo(map).bindPopup('<b>โรงเรียน</b>'); pts.push([school.lat, school.lng]); }
    roomStudents(g, r).forEach((s) => {
      const h = hm.get(s.id); if (!h) return;
      const { key, visit } = status(s.id), [tone, label] = ST[key];
      const pop = `<div class="hm-pop"><b>${esc(UI.fullName(s))}</b><div class="muted small">${esc(s.id)} · ม.${esc(s.grade)}/${esc(s.room)}${s.no ? ' เลขที่ ' + esc(s.no) : ''}</div>
        <div><span class="badge ${tone}">${label}</span></div><div class="small">เยี่ยมล่าสุด: ${visit ? fmtDate(visit.at) : '—'}${h.accuracy ? ` · พิกัดแม่นยำ ±${Math.round(h.accuracy)} ม.` : ''}</div>
        <div class="hm-acts"><a class="btn green sm" href="${navUrl(h)}" target="_blank" rel="noopener">${icon('navigation', 'i16')}นำทาง</a>
          <button class="btn blue sm" data-action="care-visit" data-student="${esc(s.id)}">${icon('house', 'i16')}บันทึกเยี่ยมบ้าน</button>
          ${Store.canPhoto(s) ? `<button class="btn amber sm" data-action="home-pin" data-student="${esc(s.id)}">${icon('crosshair', 'i16')}แก้พิกัด</button>` : ''}</div></div>`;
      L.marker([h.lat, h.lng], { icon: houseIcon(L, tone), title: UI.fullName(s) + ' · ' + label, keyboard: true }).addTo(map).bindPopup(pop);
      pts.push([h.lat, h.lng]);
    });
    map.on('popupopen', () => UI.refreshIcons());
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
  function pickerDialog({ title, start, old, onSave, onClear }) {
    const d = dialog({ title, size: 'lg', submitLabel: 'บันทึกพิกัด', body: `<div class="form-grid">
        ${old ? `<div class="field full"><div class="notice">${icon('info', 'i16')}<span>มีพิกัดเดิมแล้ว (${esc(old.by || '')} · ${fmtDate(old.updatedAt, true)}) · บันทึกใหม่จะแทนที่พิกัดเดิม</span></div></div>` : ''}
        <div class="field full"><button type="button" class="btn primary" data-hm-gps>${icon('crosshair', 'i16')}ใช้ตำแหน่ง ณ จุดที่ยืน (GPS)</button>
          <div class="muted small" data-hm-msg style="margin-top:6px">ยืนที่หน้าบ้านแล้วกดปุ่ม หรือแตะ / ลากหมุดบนแผนที่</div></div>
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
      map = baseMap(L, el); const c = start || Store.s.schoolLoc || { lat: 13.75, lng: 100.5 };
      map.setView([c.lat, c.lng], start || Store.s.schoolLoc ? 17 : 6);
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

  window.HomeMap = { html, mount, pinDialog, schoolDialog, status, navUrl };
})();
