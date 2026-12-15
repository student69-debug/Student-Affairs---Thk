/* หน้าสำหรับผู้ปกครอง — ข้อมูลทั้งหมดมาจาก parent_view() ซึ่งกรองตามการตั้งค่าที่ฝั่งฐานข้อมูลแล้ว */
(function () {
  const { esc, fmtDate, icon, signed, empty } = UI;

  // plain-language level for parents (teachers' own thresholds are not exposed here; share of the base score)
  function level(score, base) {
    const pct = (score / base) * 100;
    if (score > base) return { key: 'great', label: 'ดีเยี่ยม', text: 'ได้คะแนนความดีเพิ่มจากคะแนนตั้งต้น', ic: 'award' };
    if (pct >= 100) return { key: 'great', label: 'ดีมาก', text: 'ยังไม่ถูกหักคะแนนในภาคเรียนนี้', ic: 'smile' };
    if (pct >= 80) return { key: 'good', label: 'ดี', text: 'ถูกหักคะแนนเล็กน้อย ช่วยกันดูแลต่อไป', ic: 'thumbs-up' };
    if (pct >= 60) return { key: 'watch', label: 'ควรดูแล', text: 'ถูกหักคะแนนหลายครั้ง ควรพูดคุยกับนักเรียน', ic: 'eye' };
    return { key: 'risk', label: 'ต้องติดตามใกล้ชิด', text: 'คะแนนต่ำ กรุณาติดต่อครูที่ปรึกษา', ic: 'triangle-alert' };
  }
  // "วันนี้ 11:02 น." / "เมื่อวาน" / "3 วันก่อน" next to the full date
  function when(at) {
    const d = new Date(at), today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const n = Math.round((today - day) / 864e5);
    const rel = n === 0 ? 'วันนี้' : n === 1 ? 'เมื่อวาน' : n > 1 && n < 7 ? n + ' วันก่อน' : '';
    return (rel ? `<b>${rel}</b> · ` : '') + fmtDate(at, true);
  }

  function ring(score, base, lv) {
    const r = 52, c = 2 * Math.PI * r;
    const frac = Math.max(0, Math.min(1, score / base));
    return `<svg class="pv-ring lv-${lv.key}" viewBox="0 0 128 128" role="img" aria-label="คะแนน ${score} จาก ${base}">
      <circle cx="64" cy="64" r="${r}" class="track"/>
      <circle cx="64" cy="64" r="${r}" class="fill" stroke-dasharray="${(c * frac).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 64 64)"/>
      <text x="64" y="66" class="num">${score}</text><text x="64" y="88" class="of">จาก ${base}</text></svg>`;
  }

  function scoreCard(c) {
    const base = c.baseScore || 100;
    const plus = c.behavior.filter((r) => r.points > 0), minus = c.behavior.filter((r) => r.points < 0);
    const sum = (l) => l.reduce((a, r) => a + r.points, 0);
    const lv = level(c.score, base);
    return `<div class="card pv-scorecard" id="pv-score-${esc(c.id)}">
      <div class="pv-score-top">
        ${ring(c.score, base, lv)}
        <div class="pv-score-txt">
          <div class="muted small">คะแนนความประพฤติ · ภาคเรียนที่ ${esc(c.term)}</div>
          <div class="pv-level lv-${lv.key}">${icon(lv.ic, 'i16')}${lv.label}</div>
          <div class="pv-level-text">${lv.text}</div>
          <div class="pv-calc">เริ่มต้น <b>${base}</b>${plus.length ? ` <span class="pos">+${sum(plus)}</span>` : ''}${minus.length ? ` <span class="neg">${signed(sum(minus))}</span>` : ''} = <b>${c.score}</b></div>
        </div>
      </div>
      <div class="pv-tiles">
        <div class="pv-tile pos">${icon('star', 'i20')}<div><b>${plus.length ? '+' + sum(plus) : '0'}</b><span>ความดี ${plus.length} ครั้ง</span></div></div>
        <div class="pv-tile neg">${icon('circle-minus', 'i20')}<div><b>${minus.length ? signed(sum(minus)) : '0'}</b><span>ถูกหักคะแนน ${minus.length} ครั้ง</span></div></div>
      </div></div>`;
  }

  function behaviorCard(c) {
    const rows = c.behavior;
    const nPlus = rows.filter((r) => r.points > 0).length, nMinus = rows.filter((r) => r.points < 0).length;
    const item = (r) => `<li class="pv-item ${r.points > 0 ? 'pos' : r.points < 0 ? 'neg' : ''}" data-kind="${r.points > 0 ? 'pos' : r.points < 0 ? 'neg' : 'zero'}">
      <span class="pv-dot">${icon(r.points > 0 ? 'thumbs-up' : r.points < 0 ? 'circle-alert' : 'minus', 'i16')}</span>
      <div class="grow"><div class="t">${esc(r.title)}</div><div class="s">${when(r.at)}${r.note ? `<br>${esc(r.note)}` : ''}</div></div>
      <span class="pv-pts">${signed(r.points)}</span></li>`;
    return `<div class="card pv-behavior"><div class="card-head"><h3>${icon('list-checks', 'i16')} บันทึกพฤติกรรม</h3><span class="muted small">${rows.length} รายการ</span></div>
      ${rows.length ? `<div class="pv-filter" role="tablist">
          <button class="on" data-pv-filter="all">ทั้งหมด ${rows.length}</button>
          <button data-pv-filter="pos" ${nPlus ? '' : 'disabled'}>ความดี ${nPlus}</button>
          <button data-pv-filter="neg" ${nMinus ? '' : 'disabled'}>ถูกหักคะแนน ${nMinus}</button></div>
        <ul class="pv-list">${rows.map(item).join('')}</ul>`
        : empty('ยังไม่มีบันทึกพฤติกรรมในภาคเรียนนี้', 'smile')}</div>`;
  }

  function careCard(c) {
    const tiles = [];
    const tile = (ic, title, value, tone, sub) => `<div class="pv-care ${tone}">${icon(ic, 'i20')}<div class="grow"><div class="t">${title}</div><div class="v">${value}</div>${sub ? `<div class="s">${sub}</div>` : ''}</div></div>`;
    if ('screening' in c) {
      const s = c.screening;
      const txt = !s ? 'ยังไม่มีผลคัดกรอง'
        : s.result === 'normal' ? 'ปกติ'
        : s.result === 'contact' ? 'ครูที่ปรึกษาจะติดต่อผู้ปกครอง'
        : UI.SCREEN[s.result] ? UI.SCREEN[s.result][0] : s.result;
      tiles.push(tile('clipboard-check', 'ผลคัดกรองล่าสุด', esc(txt), !s ? 'muted' : s.result === 'normal' ? 'ok' : 'info', s ? fmtDate(s.at) + (s.tool ? ' · ' + esc(s.tool) : '') : ''));
    }
    if ('visits' in c) {
      const v = c.visits;
      tiles.push(tile('house', 'การเยี่ยมบ้าน', v.length ? `เยี่ยมแล้ว ${v.length} ครั้ง` : 'ยังไม่มีการเยี่ยมบ้าน', v.length ? 'ok' : 'muted',
        v.length ? v.map((x) => fmtDate(x.at) + (x.note ? ' · ' + esc(x.note) : '')).join('<br>') : ''));
    }
    if ('counsel' in c) {
      tiles.push(tile('messages-square', 'การพบครูแนะแนว', c.counsel.length ? c.counsel.length + ' ครั้ง' : 'ยังไม่มี', c.counsel.length ? 'info' : 'muted', c.counsel.length ? 'ล่าสุด ' + fmtDate(c.counsel[0].at) : ''));
    }
    if ('health' in c) {
      tiles.push(tile('thermometer', 'บันทึกสุขภาพที่โรงเรียน', c.health.length ? c.health.length + ' ครั้ง' : 'ไม่มี', c.health.length ? 'info' : 'muted',
        c.health.slice(0, 10).map((h) => fmtDate(h.at) + ' · ' + esc(h.symptom) + (h.referred ? ' (ส่งต่อ)' : '')).join('<br>')));
    }
    return tiles.length ? `<div class="card"><div class="card-head"><h3>${icon('heart-handshake', 'i16')} การดูแลช่วยเหลือ</h3></div><div class="pv-cares">${tiles.join('')}</div></div>` : '';
  }

  /* ---- student page layout (user, 11 Dec 2026): name card on top, ONE score card in the hero look (tap = a window with the ring card and the
     behaviour records), shortcuts, leave history; care and the lost & found card live in their own windows ---- */
  function scoreHero(c) {
    const base = c.baseScore || 100, lv = level(c.score, base);
    return `<button type="button" class="m-hero pv-score-hero" id="pv-score-${esc(c.id)}" data-pv-score="${esc(c.id)}"><span class="m-hero-l"><span class="m-hero-k">คะแนนความประพฤติ · ภาคเรียนที่ ${esc(c.term)}</span>
      <span class="m-hero-n"><b>${Number(c.score)}</b> / ${Number(base)}</span><span class="m-hero-t">${esc(lv.label)} · กดเพื่อดูคะแนนและบันทึกพฤติกรรม</span></span><span class="m-hero-ic" aria-hidden="true">${icon(lv.ic, 'i28')}</span></button>`;
  }
  const pinOpen = (c) => !!(homePin && homePin.care !== false && (homePin.grades || []).map(Number).includes(Number(c.grade)));
  function quick(c, first) {
    const q = [], b = (attr, ic, label) => `<button type="button" ${attr}><span class="m-q-ic">${icon(ic)}</span><span>${label}</span></button>`;
    if (L() && can('leave', c)) q.push(b(`data-pv-leave="${esc(c.id)}"`, 'door-open', 'ขอออกนอกโรงเรียน'));
    if ('score' in c) q.push(b(`data-pv-score="${esc(c.id)}"`, 'award', 'คะแนน / พฤติกรรม'));
    q.push(b(`data-pv-care="${esc(c.id)}"`, 'heart-handshake', 'ดูแลช่วยเหลือ'));
    if (pinOpen(c)) q.push(b(`data-pv-pin="${esc(c.id)}"`, 'map-pin', 'พิกัดบ้าน'));
    if (certMe(c)) q.push(b(`data-pv-cert="${esc(c.id)}"`, 'file-badge', 'ขอใบรับรองความประพฤติ'));
    if (first && lost) q.push(b('data-pv-lf="found"', 'hand-helping', 'เก็บของได้'), b('data-pv-lost', 'package-search', 'ของหายได้คืน'));
    return `<div class="m-quick pv-quick" aria-label="ทางลัด">${q.join('')}</div>`;
  }
  const kid = (id) => students.find((s) => s.id === id);
  function openScore(id) {
    const c = kid(id); if (!c || !('score' in c)) return;
    const d = UI.dialog({ title: 'คะแนนความประพฤติ · ' + c.first, size: 'lg', footer: '<button type="button" class="btn ghost" data-close>ปิด</button>', body: `<div class="pv-win">${scoreCard(c)}${behaviorCard(c)}</div>` });
    bindFilters(d.form); UI.refreshIcons();
  }
  // พิกัดบ้าน (user, 11 Dec 2026): the student pins their own home on a map (road / satellite) when the admin opened their grade
  // (Settings → จัดการแอป); parent_home_pin_set writes the same row the teachers' home map shows
  function pinHtml(c) {
    if (!pinOpen(c)) return '';
    const p = (homePin.pins || []).find((x) => x.student_id === c.id);
    return `<div class="card"><div class="card-head"><h3>${icon('map-pin', 'i16')} พิกัดบ้าน</h3></div><div class="card-body">
      <p style="margin:0 0 10px">${p ? `${icon('circle-check', 'i16')} มีพิกัดบ้านแล้ว · อัปเดต ${fmtDate(p.updated_at, true)}${p.mine ? '' : ' (ครูปักไว้)'}` : 'ยังไม่มีพิกัดบ้าน · ปักหมุดบ้านเพื่อให้ครูที่ปรึกษาไปเยี่ยมบ้านได้ถูก'}</p>
      <button type="button" class="btn primary" data-pv-pin="${esc(c.id)}">${icon('crosshair', 'i16')}${p ? 'แก้พิกัดบ้าน' : 'ปักพิกัดบ้าน'}</button>
      <p class="muted small" style="margin:8px 0 0">เห็นเฉพาะครูที่ดูแลนักเรียน · ไม่แสดงต่อนักเรียนคนอื่น</p></div></div>`;
  }
  function openPin(id) {
    const c = kid(id); if (!c || !pinOpen(c) || !window.HomeMap) return;
    const p = (homePin.pins || []).find((x) => x.student_id === id);
    HomeMap.pickerDialog({ title: 'พิกัดบ้าน · ' + c.first + ' ' + c.last, start: p || null, old: p ? { by: 'บันทึกไว้แล้ว', updatedAt: p.updated_at } : null, center: homePin.school,
      help: 'ยืนที่บ้านแล้วกดปุ่ม GPS หรือแตะ / ลากหมุดให้ตรงบ้าน · เลือกภาพดาวเทียมได้ที่ปุ่มมุมขวาบนของแผนที่',
      onSave: async (v) => {
        const r = await Store.sb.rpc('parent_home_pin_set', { p_student: id, p_lat: v.lat, p_lng: v.lng, p_accuracy: v.accuracy, p_source: v.source });
        if (r.error) throw new Error(r.error.message);
        if (lastGate) setTimeout(() => render(lastGate, true), 50);
      } });
  }
  function openCare(id) {
    const c = kid(id); if (!c) return;
    const body = careCard(c) + pinHtml(c);
    const d = UI.dialog({ title: 'การดูแลช่วยเหลือนักเรียน', size: 'lg', footer: '<button type="button" class="btn ghost" data-close>ปิด</button>',
      body: `<div class="pv-win">${body || `<div class="card">${empty('ยังไม่มีข้อมูลการดูแลช่วยเหลือที่แสดงได้', 'heart-handshake')}</div>`}</div>` });
    d.form.querySelectorAll('[data-pv-pin]').forEach((b) => b.addEventListener('click', () => openPin(b.dataset.pvPin)));
    UI.refreshIcons();
  }
  function openLost(gate) {
    if (!lost) return;
    const d = UI.dialog({ title: 'ของหายได้คืน', size: 'lg', footer: '<button type="button" class="btn ghost" data-close>ปิด</button>', body: `<div class="pv-win">${lostCard()}</div>` });
    bindLost(d.form, gate); UI.refreshIcons();
  }

  function childCard(c, first) {
    const name = `${c.prefix}${c.first} ${c.last}`;
    const parts = [];
    parts.push(`<div class="pv-hero">
      ${c.photoPath ? `<img class="pv-photo" data-photo="${esc(c.photoPath)}" alt="">` : `<div class="pv-photo">${esc(c.first.slice(0, 1))}</div>`}
      <div class="grow"><h2>${esc(name)}</h2>
        <div class="pv-chips"><span>${icon('school', 'i16')}ม.${c.grade}/${c.room} เลขที่ ${c.no}</span><span>${icon('hash', 'i16')}${esc(c.id)}</span></div>
        ${c.advisor ? `<div class="pv-adv">${icon('user-round', 'i16')}ครูที่ปรึกษา: ${esc(c.advisor)}</div>` : ''}</div></div>`);
    if ('score' in c) parts.push(scoreHero(c));
    parts.push(quick(c, first));
    parts.push(leaveCard(c));
    parts.push(nurseCard(c));
    parts.push(inquiryCard(c));
    parts.push(pkCard(c));
    parts.push(certCard(c));
    return `<section class="pv-child">${parts.join('')}</section>`;
  }

  /* ---- ห้องพยาบาล (user, 3 Dec 2026: "ให้เก็บเป็นข้อมูลให้ ครูที่ปรึกษาหรือให้ผู้ปกครองได้รับรู้"): times in / out and whether the child
     went home or to hospital, and who confirmed — parent_nurse_list gives nothing else (no symptoms, care or medicine) ---- */
  /* ---- ปค.04 การดำเนินการเพื่อปรับเปลี่ยนพฤติกรรม (4 Dec 2026): only children with a รายงานตัว / บำเพ็ญประโยชน์ order; one photo a day per kind,
     the grade head approves = 1 day. parent_pk04_list / pk04_task_submit check everything in the database ---- */
  let pk = [];
  const PK_KIND = { report: 'รายงานตัว', service: 'บำเพ็ญประโยชน์' };
  const PK_ST = { pending: ['b-warning', 'รอหัวหน้าระดับอนุมัติ'], approved: ['b-success', 'อนุมัติแล้ว · นับ 1 วัน'], rejected: ['b-danger', 'ไม่อนุมัติ'] };
  const bkkDay = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
  function pkCard(c) {
    const l = pk.filter((x) => x.student_id === c.id);
    if (!l.length) return '';
    const kinds = (x) => ['report', 'service'].filter((k) => x[k + '_days'] > 0).map((k) => {
      const t = (x.tasks || []).filter((y) => y.kind === k), ok = t.filter((y) => y.status === 'approved').length, d = x[k + '_days'];
      const sentToday = t.some((y) => y.day === bkkDay() && y.status !== 'rejected');
      return `<div class="pk-pv-k"><div><b>${PK_KIND[k]}</b> ${ok} / ${d} วัน ${ok >= d ? '<span class="badge b-success">ครบแล้ว</span>' : ''}</div>
        <div class="meter"><span class="bar"><i style="width:${Math.min(100, Math.round((ok / d) * 100))}%;background:#16a34a"></i></span></div>
        ${ok < d ? (sentToday ? '<div class="muted small">ส่งของวันนี้แล้ว · ส่งได้อีกครั้งพรุ่งนี้</div>' : `<button class="btn primary sm" data-pv-pk="${k}" data-id="${esc(x.id)}">${icon('camera', 'i16')}ส่งรูป${PK_KIND[k]}วันนี้</button>`) : ''}</div>`;
    }).join('');
    const tasks = (x) => (x.tasks || []).slice().reverse().slice(0, 10).map((t) => `<div class="list-row" id="pv-pk-${esc(t.id)}">${UI.picImg('behavior-tasks', t.photo, 'class="lf-thumb" alt=""')}
      <div class="grow"><div>${PK_KIND[t.kind] || ''} · ${fmtDate(t.day)}</div><div class="small"><span class="badge ${PK_ST[t.status][0]}">${PK_ST[t.status][1]}</span>${t.review_name ? ' · ' + esc(t.review_name) : ''}</div>
      ${t.status === 'rejected' && t.review_note ? `<div class="small">เหตุผล: ${esc(t.review_note)}</div>` : ''}</div></div>`).join('');
    return `<div class="card" id="pv-pk"><div class="card-head"><h3>${icon('calendar-check', 'i16')} การดำเนินการเพื่อปรับเปลี่ยนพฤติกรรม</h3></div>
      ${l.map((x) => `<div class="card-body" id="pv-pko-${esc(x.id)}"><div class="muted small">ตามแบบบันทึกพฤติกรรม (ปค.04) วันที่ ${fmtDate(x.day)}${x.rule_name ? ' · ' + esc(x.rule_name) : ''}</div>
        <div class="pk-pv-ks">${kinds(x)}</div>${(x.tasks || []).length ? `<div class="list">${tasks(x)}</div>` : ''}</div>`).join('')}
      <div class="card-body muted small">ถ่ายรูปตอนรายงานตัว / ทำกิจกรรม วันละ 1 ครั้ง หัวหน้าระดับอนุมัติแล้วนับเป็น 1 วัน</div></div>`;
  }
  function bindPk(root, gate) {
    root.querySelectorAll('[data-pv-pk]').forEach((b) => b.addEventListener('click', () => {
      const kind = b.dataset.pvPk, id = b.dataset.id;
      UI.dialog({ title: 'ส่งรูป' + PK_KIND[kind], submitLabel: 'ส่งให้หัวหน้าระดับ',
        body: `<div class="field"><label>รูปตอน${PK_KIND[kind]} <span class="req">*</span></label><input class="input lf-file" type="file" name="photo" accept="image/*" required><div class="muted small">ถ่ายรูปใหม่ หรือเลือกจากคลังรูปภาพก็ได้</div>
          <img id="pk-prev" class="lf-big" alt="รูปที่จะส่ง" hidden></div>
          <div class="field"><label>หมายเหตุ</label><input class="input" name="note" maxlength="300" placeholder="เช่น รายงานตัวที่ห้องปกครอง 07:30 น."></div>`,
        onSubmit: async (v, form) => {
          const f = form.querySelector('[name=photo]').files[0];
          if (!f) { UI.toast('ถ่ายรูปก่อนส่ง'); return false; }
          const path = `${id}/${kind}-${Date.now().toString(36)}.jpg`;
          const up = await Store.sb.storage.from('behavior-tasks').upload(path, await UI.shrinkImage(f, 1280, 0.85), { contentType: 'image/jpeg' });
          if (up.error) throw new Error('ส่งรูปไม่สำเร็จ: ' + up.error.message);
          const r = await Store.sb.rpc('pk04_task_submit', { p_pk04: id, p_kind: kind, p_photo: path, p_note: (v.note || '').trim() || null });
          if (r.error) throw new Error(r.error.message);
          Store.driveSync('behavior-tasks', path); // Drive copy, like every picture
          UI.toast('ส่งแล้ว · รอหัวหน้าระดับอนุมัติ');
          setTimeout(() => render(gate, true), 50);
        } });
      const inp = document.querySelector('#dialog-root [name=photo]'), prev = document.getElementById('pk-prev');
      inp.addEventListener('change', () => { const f = inp.files[0]; if (f) { prev.src = URL.createObjectURL(f); prev.hidden = false; } });
    }));
  }

  /* ---- คำร้องขอใบรับรองความประพฤติ ปค.13 (15 Dec 2026): file with a photo, follow the status until collected ---- */
  let cert = null; // { me: [{id, father, mother, phone}], list: [...] } from parent_cert_list; null = app off / failed
  const CERT_ST = { submitted: ['b-warning', 'ส่งแล้ว · รอครูรับคำร้อง'], accepted: ['b-info', 'ส่งคำร้องสำเร็จ · รอดำเนินการ'], issued: ['b-info', 'รอผู้อำนวยการลงนาม'],
    ready: ['b-success', 'หนังสือรับรองพร้อมแล้ว · มาติดต่อรับที่ห้องปกครอง'], done: ['b-neutral', 'รับแล้ว · เสร็จสิ้น'], rejected: ['b-danger', 'ไม่ผ่าน'], cancelled: ['b-neutral', 'ยกเลิกแล้ว'] };
  const certMe = (c) => (cert && can('cert', c) ? (cert.me || []).find((m) => m.id === c.id) : null);
  function certCard(c) {
    const me = certMe(c), l = ((cert && cert.list) || []).filter((x) => x.student_id === c.id);
    if (!me && !l.length) return '';
    const open = l.some((x) => ['submitted', 'accepted', 'issued'].includes(x.status));
    return `<div class="card" id="pv-cert-${esc(c.id)}"><div class="card-head"><h3>${icon('file-badge', 'i16')} ใบรับรองความประพฤติ (ปค.13)</h3>
      ${me && !open ? `<button class="btn primary sm" data-pv-cert="${esc(c.id)}">${icon('plus', 'i16')}ยื่นคำร้อง</button>` : ''}</div>
      ${l.length ? `<div class="list">${l.slice(0, 5).map((x) => { const st = CERT_ST[x.status] || CERT_ST.submitted;
        return `<div class="list-row" id="pv-ct-${esc(x.id)}"><div class="grow"><div class="t">${esc(x.purpose)}</div>
          <div class="s">ยื่นเมื่อ ${fmtDate(x.at, true)}${x.need_date ? ' · ต้องใช้ ' + fmtDate(x.need_date) : ''}</div>
          <div class="small"><span class="badge ${st[0]}">${st[1]}</span></div>${x.status === 'rejected' && x.reject_note ? `<div class="small">เหตุผล: ${esc(x.reject_note)}</div>` : ''}</div>
          ${x.status === 'submitted' ? `<button class="btn ghost sm" data-pv-certx="${esc(x.id)}">ยกเลิก</button>` : ''}</div>`; }).join('')}</div>`
        : `<div class="card-body muted small">ต้องการใบรับรองความประพฤติ กด "ยื่นคำร้อง" แนบรูปถ่ายชุดนักเรียน แล้วรอครูรับคำร้อง</div>`}</div>`;
  }
  function openCert(id, gate) {
    const c = kid(id), me = c && certMe(c); if (!me) return;
    const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
    const d = UI.dialog({ title: 'คำร้องขอใบรับรองความประพฤติ (ปค.13)', size: 'lg', submitLabel: 'ส่งคำร้อง',
      body: `<div class="form-grid"><div class="field full"><div class="notice">${icon('info', 'i16')}<span>${esc(c.prefix + c.first + ' ' + c.last)} · ม.${esc(c.grade)}/${esc(c.room)} · กรอกแล้วกดส่ง ครูตรวจรูปและกด "รับคำร้อง" จึงถือว่าส่งสำเร็จ</span></div></div>
        <div class="field full"><label>ขอใบรับรองเพื่อ <span class="req">*</span></label><input class="input" name="purpose" list="pv-cert-why" maxlength="300" required placeholder="เช่น สมัครเรียนต่อ ม.4 / สมัครทุนการศึกษา">
          <datalist id="pv-cert-why"><option value="สมัครเรียนต่อ"><option value="สมัครทุนการศึกษา"><option value="สมัครงาน"><option value="ย้ายสถานศึกษา"><option value="ประกอบการขอรับรางวัล"></datalist></div>
        <div class="field"><label>วันเกิดนักเรียน <span class="req">*</span></label><input class="input" type="date" name="birth_date" max="${today}" required></div>
        <div class="field"><label>ต้องใช้ใบรับรองวันที่</label><input class="input" type="date" name="need_date" min="${today}"></div>
        <div class="field"><label>ชื่อ-นามสกุลบิดา</label><input class="input" name="father" maxlength="120" value="${esc(me.father || '')}"></div>
        <div class="field"><label>ชื่อ-นามสกุลมารดา</label><input class="input" name="mother" maxlength="120" value="${esc(me.mother || '')}"></div>
        <div class="field"><label>เบอร์โทรศัพท์ที่ติดต่อได้ <span class="req">*</span></label><input class="input" name="phone" ${UI.numAttrs('phone')} value="${esc(UI.numValue('phone', me.phone || ''))}" required></div>
        <div class="field full"><label>รูปถ่ายนักเรียน (ชุดนักเรียน หน้าตรง) <span class="req">*</span></label><input class="input lf-file" type="file" name="photo" accept="image/*" required>
          <div class="muted small">ใช้ติดหนังสือรับรอง · ถ่ายใหม่หรือเลือกจากคลังรูปภาพก็ได้</div><img id="pv-cert-prev" class="lf-big" alt="รูปที่จะส่ง" hidden></div></div>`,
      onSubmit: async (v, form) => {
        const f = form.querySelector('[name=photo]').files[0];
        if (!f) { UI.toast('แนบรูปถ่ายก่อนส่ง'); return false; }
        const rid = crypto.randomUUID(), path = `${rid}/photo-${Date.now().toString(36)}.jpg`;
        const up = await Store.sb.storage.from('cert-photos').upload(path, await UI.shrinkImage(f, 900, 0.85), { contentType: 'image/jpeg' });
        if (up.error) throw new Error('ส่งรูปไม่สำเร็จ: ' + up.error.message);
        const r = await Store.sb.rpc('parent_cert_save', { p: { id: rid, student_id: id, purpose: v.purpose.trim(), birth_date: v.birth_date, need_date: v.need_date || null,
          father: v.father.trim(), mother: v.mother.trim(), phone: UI.numValue('phone', v.phone), photo: path } });
        if (r.error) throw new Error(r.error.message);
        Store.driveSync('cert-photos', path); // Drive copy, like every picture
        UI.toast('ส่งคำร้องแล้ว · รอครูรับคำร้อง');
        setTimeout(() => render(gate, true), 50);
      } });
    const inp = d.form.querySelector('[name=photo]'), prev = d.form.querySelector('#pv-cert-prev');
    inp.addEventListener('change', () => { const f = inp.files[0]; if (prev.src) URL.revokeObjectURL(prev.src); prev.hidden = !f; if (f) prev.src = URL.createObjectURL(f); });
  }
  function bindCert(root, gate) {
    root.querySelectorAll('[data-pv-cert]').forEach((b) => b.addEventListener('click', () => openCert(b.dataset.pvCert, gate)));
    root.querySelectorAll('[data-pv-certx]').forEach((b) => b.addEventListener('click', async () => {
      if (!(await UI.confirm('ยกเลิกคำร้องนี้?', { title: 'ยกเลิกคำร้อง', ok: 'ยกเลิกคำร้อง', cancel: 'ไม่ใช่', tone: 'warn' }))) return;
      const r = await Store.sb.rpc('cert_action', { p_id: b.dataset.pvCertx, p_action: 'cancel', p: {} });
      if (r.error) return UI.toast(r.error.message, 'error');
      UI.toast('ยกเลิกแล้ว'); render(gate, true);
    }));
  }

  let nurse = [];
  const NURSE_OUT = { home: 'ผู้ปกครองรับกลับบ้าน', hospital: 'ส่งโรงพยาบาล' };
  const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.' : '');
  const nurseText = (x) => `พักห้องพยาบาล ${hm(x.at)}${x.out_at ? '–' + hm(x.out_at) : ''} · ${NURSE_OUT[x.outcome] || ''}`;
  function nurseCard(c) {
    const l = nurse.filter((x) => x.student_id === c.id);
    if (!l.length) return '';
    return `<div class="card"><div class="card-head"><h3>${icon('heart-pulse', 'i16')} ห้องพยาบาล</h3></div>
      <div class="card-body muted small">ครั้งที่ห้องพยาบาลให้ผู้ปกครองรับกลับบ้านหรือส่งโรงพยาบาล (60 วันล่าสุด) · สอบถามอาการได้ที่ครูที่ปรึกษา</div><div class="list">
      ${l.map((x) => `<div class="list-row" id="pv-nv-${esc(x.id)}"><div class="grow"><div class="t"><b>${fmtDate(x.at)}</b> · ${esc(nurseText(x))}</div>
        <div class="s">${x.ack_at ? `ครูที่ปรึกษา${x.ack_name ? ' ' + esc(x.ack_name) : ''} ยืนยันแล้ว ${esc(hm(x.ack_at))}` : 'รอครูที่ปรึกษายืนยัน'}</div></div>
        <span class="badge ${x.outcome === 'hospital' ? 'b-danger' : 'b-warning'}">${esc(NURSE_OUT[x.outcome] || '')}</span></div>`).join('')}</div></div>`;
  }

  /* ---- ปค.03 บันทึกการสอบสวนข้อเท็จจริง: finished forms of this child (user, 27 Nov 2026: parents see the full form, no signature pictures) ---- */
  let inquiries = [];
  function inquiryCard(c) {
    const l = inquiries.filter((x) => x.student_id === c.id);
    if (!l.length) return '';
    return `<div class="card"><div class="card-head"><h3>${icon('file-search', 'i16')} บันทึกการสอบสวนข้อเท็จจริง (ปค.03)</h3></div><div class="list">
      ${l.map((x) => `<div class="list-row" id="pv-iq-${esc(x.id)}"><div class="grow"><div class="t">${esc(x.topic || '')}</div>
        <div class="s">${fmtDate(x.at)} · ${x.verdict === 'guilty' ? 'กระทำผิด: ' + esc(x.rule_name || '') + (x.points ? ` (${x.points} คะแนน)` : '') : 'ไม่ได้กระทำความผิด'}</div></div>
        <button class="btn secondary sm" data-pv-inq="${esc(x.id)}">${icon('file-text', 'i16')}ดูบันทึก</button></div>`).join('')}</div></div>`;
  }
  function showInquiry(id) {
    const x = inquiries.find((y) => y.id === id), c = students.find((s) => s.id === (x && x.student_id));
    if (!x || !c || !window.Inquiry) return;
    Apps.showReport(Inquiry.report(x, c, { noSign: true }));
  }

  /* ---- ขออนุญาตออกนอกโรงเรียน: the student / parent files it, the homeroom teacher then the grade head decide ---- */
  let leaves = [], students = [], homePin = null;
  const L = () => window.LeaveApp;
  // which parts the admin opened for each child's grade (Settings → จัดการแอป, 14 Dec 2026); null = old database / failed: show, the database decides
  let pvApps = null;
  const can = (app, c) => !pvApps || !pvApps[c.id] || pvApps[c.id][app] !== false;
  const STEP = { pending: 'รอครูที่ปรึกษาให้ความเห็น', advisor_ok: 'รอหัวหน้าระดับอนุญาต', approved: 'อนุญาตแล้ว · แสดงที่ป้อมยามเมื่อออก', out: 'ออกจากโรงเรียนแล้ว', returned: 'กลับเข้าโรงเรียนแล้ว', rejected: 'ไม่อนุญาต', cancelled: 'ยกเลิกแล้ว' };
  // who decided and why, in words a parent understands (user, 27 Nov 2026: "ต้องมีการแจ้งเตือนว่าอนุญาตหรือไม่อนุญาต ตามเหตุผล")
  function decision(x) {
    if (x.status === 'rejected') {
      const step2 = (x.log || []).some((l) => l.action === 'reject' && String(l.step) === '2');
      const who = step2 ? `หัวหน้าระดับ / รองหัวหน้าระดับ${x.approve_name ? ' (' + esc(x.approve_name) + ')' : ''}` : `ครูที่ปรึกษา${x.advisor_name ? ' (' + esc(x.advisor_name) + ')' : ''}`;
      return { tone: 'danger', icon: 'circle-x', text: `<b>ไม่อนุญาตให้ออกนอกโรงเรียน</b> · คำขอวันที่ ${fmtDate(x.leave_date)}<br>โดย ${who}<br>เหตุผล: ${esc(x.reject_note || '—')}` };
    }
    if (['approved', 'out', 'returned'].includes(x.status)) {
      return { tone: 'success', icon: 'circle-check', text: `<b>อนุญาตให้ออกนอกโรงเรียนแล้ว</b> · คำขอวันที่ ${fmtDate(x.leave_date)}<br>ครูที่ปรึกษา${x.advisor_name ? ' ' + esc(x.advisor_name) : ''} เห็นควรอนุญาต · หัวหน้าระดับ${x.approve_name ? ' ' + esc(x.approve_name) : ''} อนุญาต<br>กด "ดูใบอนุญาต" แล้วแสดงที่ป้อมยาม` };
    }
    if (x.status === 'advisor_ok') return { tone: 'info', icon: 'hourglass', text: `ครูที่ปรึกษา${x.advisor_name ? ' ' + esc(x.advisor_name) : ''} เห็นควรอนุญาตแล้ว · <b>รอหัวหน้าระดับ / รองหัวหน้าระดับอนุญาต</b>` };
    if (x.status === 'pending') return { tone: 'info', icon: 'hourglass', text: '<b>รอครูที่ปรึกษาให้ความเห็น</b>' };
    return null;
  }
  function leaveCard(c) {
    if (!L() || !can('leave', c)) return ''; // parents do not load the settings; the database refuses when the app is switched off
    const mine = leaves.filter((x) => x.student_id === c.id);
    const tone = (st) => (st === 'rejected' ? 'b-danger' : st === 'approved' || st === 'out' || st === 'returned' ? 'b-success' : st === 'cancelled' ? 'b-neutral' : 'b-warning');
    return `<div class="card pv-leave"><div class="card-head"><h3>${icon('door-open', 'i16')} ขออนุญาตออกนอกโรงเรียน</h3></div>
      ${(() => { const wk = new Date(Date.now() + 7 * 36e5 - 7 * 864e5).toISOString().slice(0, 10), last = mine.find((x) => ['rejected', 'approved', 'out', 'returned'].includes(x.status) && x.leave_date >= wk), d = last && decision(last);
        return d ? `<div class="card-body" style="padding-bottom:0"><div class="notice ${d.tone === 'danger' ? 'danger' : 'success'}" role="status">${icon(d.icon, 'i16')}<span>${d.text}</span></div></div>` : ''; })()}
      <div class="card-body muted small">ยื่นคำขอที่ปุ่มกลมตรงกลางด้านล่าง (หรือไอคอน "ขอออกนอกโรงเรียน") · ยื่นแล้ว ครูที่ปรึกษาให้ความเห็นก่อน แล้วหัวหน้าระดับ / รองหัวหน้าระดับอนุญาต · เมื่ออนุญาตแล้วผู้ปกครองมารับและแจ้งที่ป้อมยาม</div>
      ${mine.length ? `<div class="list">${mine.map((x) => `<div class="list-row" id="pv-lv-${esc(x.id)}"><div class="grow">
          <div><b>${fmtDate(x.leave_date)}</b>${x.out_plan ? ' · ออก ' + esc(String(x.out_plan).slice(0, 5)) + ' น.' : ''} · ${esc(L().REASONS[x.reason] || x.reason)}${x.doc ? ` <span class="muted small">ที่ ${esc(x.doc)}</span>` : ''}</div>
          <div class="small"><span class="badge ${tone(x.status)}">${esc(STEP[x.status] || x.status)}</span>
</div>
          ${x.photo_retake && ['pending', 'advisor_ok'].includes(x.status) ? `<div class="notice warn" style="margin-top:6px">${icon('camera', 'i16')}<span>ครูขอรูปผู้ปกครองที่มารับใหม่: ${esc(x.photo_retake)}<br><button class="btn amber" style="margin-top:6px;min-height:44px" data-pv-retake="${esc(x.id)}">${icon('camera', 'i16')}ถ่ายรูปผู้มารับใหม่</button></span></div>` : ''}
          ${(() => { const d = decision(x); return d ? `<div class="small" style="margin-top:4px;color:${d.tone === 'danger' ? 'var(--red-700)' : d.tone === 'success' ? 'var(--green-700, #1a7f37)' : 'var(--ink-600)'}">${d.text}</div>` : ''; })()}</div>
          <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">${['approved', 'out', 'returned'].includes(x.status) ? `<button class="btn primary sm" data-pv-doc="${esc(x.id)}">${icon('file-text', 'i16')}ดูใบอนุญาต</button>` : ''}
          ${x.mine && ['pending', 'advisor_ok', 'approved'].includes(x.status) ? `<button class="btn ghost sm" data-pv-cancel="${esc(x.id)}">ยกเลิก</button>` : ''}</div></div>`).join('')}</div>` : ''}</div>`;
  }
  function openLeave(sid, gate) {
    const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
    const d = new Date(), now = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); // device clock, user 2 Dec 2026
    let pad, cam;
    const dlg = UI.dialog({ title: 'ยื่นขออนุญาตออกนอกโรงเรียน', submitLabel: 'ยื่นคำขอ',
      body: `<div class="form-grid">
        <div class="field"><label>วันที่ <span class="req">*</span></label><input class="input" type="date" name="leaveDate" value="${today}" min="${today}" required></div>
        <div class="field"><label>เวลาที่ขอออก</label><input class="input" type="time" name="outPlan" value="${now}"></div>
        <div class="field"><label>หลังออกจากโรงเรียน</label><select class="select" name="returns">${L().RETURNS_OPTS}</select></div>
        <div class="field" id="pv-back"><label>เวลาที่จะกลับ (ถ้ากลับมาเรียนต่อ)</label><input class="input" type="time" name="backPlan"></div>
        <div class="field"><label>ประเภทการขออนุญาตกิจธุระ <span class="req">*</span></label><select class="select" name="reason">${Object.entries(L().REASONS).filter(([k]) => k !== 'activity').map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
        <div class="field full"><label>รายละเอียด (ระบุเหตุผลสั้น ๆ) <span class="req">*</span></label><textarea class="textarea" name="detail" maxlength="1000" required placeholder="เช่น ไปพบแพทย์ตามนัด" style="min-height:56px"></textarea></div>
        <div class="field"><label>ชื่อผู้ปกครองที่มารับ <span class="req">*</span></label><input class="input" name="pickupName" maxlength="200" required></div>
        <div class="field"><label>เกี่ยวข้องเป็น</label><input class="input" name="pickupRelation" maxlength="100" placeholder="บิดา มารดา ญาติ"></div>
        <div class="field"><label>เบอร์โทรผู้ปกครอง <span class="req">*</span></label><input class="input" name="pickupPhone" required ${UI.numAttrs('phone')}></div>
        ${L().plateField()}
        ${L().liveCamField('ถ่ายรูปผู้ปกครองที่มารับ (กล้องสด)')}
        <div class="field full muted small" style="margin-top:-6px">นักเรียนถ่ายรูปผู้ปกครองที่มารับ ให้เห็นหน้าชัด ครูที่ปรึกษาใช้ตรวจว่าเป็นผู้ปกครองจริง</div>
        ${L().signField('ผู้ปกครอง')}</div>
        <div class="notice">${icon('info', 'i16')}<span>ยื่นได้วันละ 1 ครั้งต่อนักเรียน (ยื่นผิดให้ยกเลิกคำขอเดิมก่อน) · คำขอจะส่งให้ครูที่ปรึกษาก่อน แล้วจึงถึงหัวหน้าระดับ ติดตามสถานะได้ที่หน้านี้</span></div>`,
      onSubmit: async (v) => {
        // the parent signs on screen; the file goes in first under a new request id, the database checks it is theirs (user, 2 Dec 2026)
        const plate = L().plateValue(v);
        if (plate === null) { UI.toast('ทะเบียนรถ: กรอกหมวด เลขทะเบียน และจังหวัดให้ครบ หรือเว้นว่างทั้งหมด'); return false; }
        if (cam.empty()) { UI.toast('ถ่ายรูปผู้ปกครองที่มารับก่อน'); return false; }
        if (pad.empty()) { UI.toast('ผู้ปกครองลงลายมือชื่อก่อน'); return false; }
        // one request per student per day (user, 2 Dec 2026; the database refuses too) — told before the signature is uploaded
        if (leaves.some((x) => x.student_id === sid && x.leave_date === v.leaveDate && x.status !== 'cancelled')) { UI.toast('นักเรียนคนนี้มีคำขอของวันที่นี้แล้ว (ยื่นได้วันละ 1 ครั้ง ถ้ายื่นผิดให้ยกเลิกคำขอเดิมก่อน)'); return false; }
        const id = crypto.randomUUID(), sign = `${id}/parent-sign-${Date.now().toString(36)}.jpg`;
        const up = await Store.sb.storage.from('leave-photos').upload(sign, await pad.blob(), { contentType: 'image/jpeg', cacheControl: '3600' });
        if (up.error) throw new Error('ส่งลายมือชื่อไม่สำเร็จ: ' + up.error.message);
        // the pickup photo taken by the student (user, 4 Dec 2026): the homeroom teacher checks it is really the parent
        const photo = `${id}/pickup-${Date.now().toString(36)}.jpg`;
        const up2 = await Store.sb.storage.from('leave-photos').upload(photo, cam.blob(), { contentType: 'image/jpeg', cacheControl: '3600' });
        if (up2.error) throw new Error('ส่งรูปผู้มารับไม่สำเร็จ: ' + up2.error.message);
        await Store.parentLeaveSave({ id, parent_sign: sign, pickup_photo: photo, student_id: sid, leave_date: v.leaveDate, out_plan: v.outPlan, back_plan: v.returns === 'false' ? '' : v.backPlan, returns: v.returns === 'other' ? 'other' : v.returns === 'true', reason: v.reason,
          detail: v.detail.trim(), pickup_name: v.pickupName.trim(), pickup_relation: v.pickupRelation.trim(), pickup_phone: v.pickupPhone.trim(), pickup_plate: plate });
        Store.driveSync('leave-photos', sign); Store.driveSync('leave-photos', photo); // Drive copy, like every picture
        UI.toast('ยื่นคำขอแล้ว · รอครูที่ปรึกษาให้ความเห็น');
        render(gate);
      } });
    pad = L().signPad(dlg.form);
    cam = L().liveCam(dlg.form);
    // going home = no time back (user, 2 Dec 2026)
    const ret = document.querySelector('#dialog-root [name="returns"]'), back = document.getElementById('pv-back');
    const sync = () => { back.hidden = ret.value === 'false'; if (back.hidden) back.querySelector('input').value = ''; };
    ret.addEventListener('change', sync); sync();
  }
  // the teacher asked for a new pickup photo (user, 9 Dec 2026): live camera again, into the same request's folder
  function retakePhoto(id, gate) {
    const x = leaves.find((y) => y.id === id);
    if (!x) return;
    let cam;
    const dlg = UI.dialog({ title: 'ถ่ายรูปผู้ปกครองที่มารับใหม่', submitLabel: 'ส่งรูปใหม่',
      body: `<div class="notice warn">${icon('info', 'i16')}<span>ครูขอรูปใหม่: ${esc(x.photo_retake || '')}<br>ถ่ายให้เห็นหน้าผู้ปกครองที่มารับชัด ๆ</span></div><div class="form-grid">${L().liveCamField('ถ่ายรูปผู้ปกครองที่มารับ (กล้องสด)')}</div>`,
      onSubmit: async () => {
        if (cam.empty()) { UI.toast('ถ่ายรูปผู้ปกครองที่มารับก่อน'); return false; }
        const photo = `${id}/pickup-${Date.now().toString(36)}.jpg`;
        const up = await Store.sb.storage.from('leave-photos').upload(photo, cam.blob(), { contentType: 'image/jpeg', cacheControl: '3600' });
        if (up.error) throw new Error('ส่งรูปไม่สำเร็จ: ' + up.error.message);
        await Store.parentLeavePhoto(id, photo);
        Store.driveSync('leave-photos', photo);
        UI.toast('ส่งรูปใหม่แล้ว · รอครูตรวจอีกครั้ง');
        render(gate);
      } });
    cam = L().liveCam(dlg.form);
  }
  // the finished form ปค.22, only after both steps are given (the database lists only this parent's own child)
  function showDoc(id) {
    const x = leaves.find((y) => y.id === id), c = students.find((s) => s.id === (x && x.student_id));
    if (!x || !c || !['approved', 'out', 'returned'].includes(x.status)) return;
    const pass = { studentId: x.student_id, leaveDate: x.leave_date, docNo: x.doc_no, docYear: x.doc_year, outPlan: x.out_plan, backPlan: x.back_plan, returns: x.returns, reason: x.reason, detail: x.detail,
      pickupName: x.pickup_name, pickupRelation: x.pickup_relation, pickupPhone: x.pickup_phone, pickupPlate: x.pickup_plate, status: x.status, advisorName: x.advisor_name, advisorAt: x.advisor_at,
      approveName: x.approve_name, approveAt: x.approve_at, outAt: x.out_at, backAt: x.back_at, log: x.log || [], advisorSign: x.advisor_sign, approveSign: x.approve_sign, parentSign: x.parent_sign };
    Apps.showReport({ title: `ใบขออนุญาตออกนอกบริเวณโรงเรียน (ปค.22)${x.doc ? ' ที่ ' + x.doc : ''}`, studentId: x.student_id, html: L().pk22(pass, c),
      // the two approval signatures (the database lets a parent open only these files of a finished pass); a failed link leaves the name line
      after: async (root) => { const p = [pass.parentSign, pass.advisorSign, pass.approveSign].filter(Boolean); if (!p.length) return; const m = await Store.leaveUrls(p).catch(() => new Map());
        root.querySelectorAll('img[data-lv]').forEach((img) => { const v = m.get(img.dataset.lv); if (v) img.src = v; else img.style.visibility = 'hidden'; }); } });
  }
  function bindLeave(root, gate) {
    root.querySelectorAll('[data-pv-doc]').forEach((b) => b.addEventListener('click', () => showDoc(b.dataset.pvDoc)));
    root.querySelectorAll('[data-pv-inq]').forEach((b) => b.addEventListener('click', () => { markSeen('iq:' + b.dataset.pvInq, 1); pvBell.redraw && pvBell.redraw(); showInquiry(b.dataset.pvInq); }));
    root.querySelectorAll('[data-pv-leave]').forEach((b) => b.addEventListener('click', () => openLeave(b.dataset.pvLeave, gate)));
    root.querySelectorAll('[data-pv-retake]').forEach((b) => b.addEventListener('click', () => retakePhoto(b.dataset.pvRetake, gate)));
    root.querySelectorAll('[data-pv-cancel]').forEach((b) => b.addEventListener('click', () => UI.confirmDialog('ยกเลิกคำขอ', 'ต้องการยกเลิกคำขอออกนอกโรงเรียนนี้?', 'ยกเลิกคำขอ', async () => {
      await Store.parentLeaveCancel(b.dataset.pvCancel); UI.toast('ยกเลิกคำขอแล้ว'); render(gate);
    }, true)));
  }

  /* ---- ของหายได้คืน (user, 4 Dec 2026): the student files a found item from their own phone, browses items waiting for owners,
     asks for one back, and confirms receiving it; parent_lost_list gives only the family's own items + the gallery without finder names ---- */
  let lost = null;
  // แบบสำรวจ (user, 8 Dec 2026): surveys the admin opened for students; one form per linked student (form shared with the staff page, js/poll.js)
  let polls = [];
  const pollAns = (p, sid) => (p.answers || []).find((a) => String(a.student_id) === String(sid));
  function pollCard() {
    if (!polls.length || !students.length || !window.PollApp) return '';
    return polls.map((p) => `<div class="card" id="pv-pl-${esc(p.id)}"><div class="card-head"><h3>${icon('clipboard-list', 'i16')} แบบสำรวจ: ${esc(p.title)}</h3></div><div class="card-body">
      ${p.event_date ? `<p><b>วันจัดกิจกรรม:</b> ${fmtDate(p.event_date)}</p>` : ''}${p.notice ? `<div class="notice warn">${icon('megaphone', 'i16')}<span>${esc(p.notice)}</span></div>` : ''}
      ${students.map((c) => PollApp.formHtml(p, pollAns(p, c.id), `<b>${esc(`${c.prefix}${c.first} ${c.last}`)}</b> · ม.${esc(c.grade)}/${esc(c.room)}`, `data-pv-poll="${esc(p.id)}" data-sid="${esc(c.id)}"`, false)).join('')}
      </div></div>`).join('');
  }
  function bindPoll(root) {
    root.querySelectorAll('form[data-pv-poll]').forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = PollApp.formValue(f); if (!v) return;
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      const r = await Store.sb.rpc('parent_poll_answer', { p_poll: f.dataset.pvPoll, p_student: f.dataset.sid, p_choice: v.choice, p_ack: v.ack });
      if (r.error) { UI.toast(r.error.message, 'error'); btn.disabled = false; return; }
      UI.toast('ส่งแบบสำรวจแล้ว · แก้ได้จนกว่าจะปิด');
      render(lastGate, true);
    }));
  }
  const LC = () => (window.LostApp ? LostApp.CATS : {});
  const hmT = (t) => (t ? String(t).slice(0, 5) + ' น.' : '');
  function lostState(x) {
    if (x.role === 'finder') return { submitted: ['b-warning', 'ส่งแล้ว · นำของไปส่งที่ห้องปกครอง รอครูกดรับของ'], cancelled: ['b-neutral', 'ยกเลิก' + (x.cancel_note ? ' · ' + x.cancel_note : '')] }[x.status]
      || ['b-success', `ครูรับของแล้ว${x.received_name ? ' (' + x.received_name + ')' : ''} · ขอบคุณที่นำมาส่ง`];
    return { claimed: ['b-warning', 'ขอรับคืนแล้ว · ไปรับที่ห้องปกครอง (นำบัตรนักเรียนไปด้วย)'], handed: ['b-success', 'ครูบันทึกการคืนแล้ว'],
      returned: ['b-success', 'ได้รับของคืนแล้ว'] }[x.status] || ['b-neutral', 'ยกเลิก'];
  }
  // 8 Dec 2026: found cash never shows a picture or amount to students (the database leaves photo / detail out too)
  const lfLabel = (x) => (x.category === 'cash' ? 'มีผู้เก็บเงินได้' : LC()[x.category] || '');
  const LF_WARN = `<div class="notice danger lf-warn">${icon('alert-triangle', 'i16')}<span><b>ประกาศสำคัญ :</b> การสวมสิทธิ์ เพื่อนำสิ่งของของผู้อื่นเป็นของตนเองมีความผิดตามกฎหมาย ผู้กระทำผิดจะถูกดำเนินคดี</span></div>`;
  const lfGrid = (l) => `<div class="lf-grid">${l.map((x) => `<button type="button" class="lf-tile" data-g="${esc(x.id)}">${x.category === 'cash' ? `<span class="lf-cash">${icon('banknote', 'i28')}<span>มีผู้เก็บเงินได้</span></span>` : UI.thumbImg('lost-photos', x.photo, 'alt="" loading="lazy"')}
    <span class="lf-cap"><b>${esc(lfLabel(x))}</b><span>${fmtDate(x.found_date)}${x.found_time ? ' · ' + esc(hmT(x.found_time)) : ''}</span></span></button>`).join('')}</div>`; // no place for students (user, 9 Dec 2026: staff only)
  // no pictures on the page itself (user, 11 Dec 2026: "ยังไม่ต้องโชว์รูปในหน้าแรก ให้โชว์ก็ต่อเมื่อนักเรียนกดเมนู ของหายได้คืน"): the gallery opens from the buttons
  function lostCard() {
    if (!lost) return '';
    const mine = lost.mine || [], n = (lost.gallery || []).length;
    return `<div class="card" id="pv-lost"><div class="card-head"><h3>${icon('package-search', 'i16')} ของหายได้คืน</h3>
      <div class="actions"><button class="btn primary sm" data-pv-lf="found">${icon('plus', 'i16')}เก็บของได้</button>
      <button class="btn secondary sm" data-pv-lf="gallery">${icon('images', 'i16')}ดูของที่มีคนเก็บได้${n ? ` (${n})` : ''}</button></div></div>
      <div class="card-body"><p class="muted small" style="margin:0 0 10px">ของที่มีคนเก็บได้ อยู่ที่ห้องปกครอง · เป็นของคุณ? ไปรับที่ห้องปกครอง หรือหัวหน้าระดับ (นำบัตรนักเรียนไปด้วย) · เก็บของได้: กดปุ่ม "เก็บของได้" แล้วนำไปส่งห้องปกครอง</p>
      ${LF_WARN}<p class="small" style="margin:0">${n ? `มีของที่มีคนเก็บได้ รอเจ้าของมารับ <b>${n}</b> ชิ้น · กด "ดูของที่มีคนเก็บได้" เพื่อดูรูป` : 'ตอนนี้ยังไม่มีของที่มีคนเก็บได้'}</p></div>
      ${mine.length ? `<div class="list">${mine.map((x) => { const [tone, text] = lostState(x); return `<div class="list-row" id="pv-lf-${esc(x.id)}">
        <div class="grow"><div><b>${x.role === 'finder' ? 'เก็บได้' : 'ของฉัน'}:</b> ${esc(LC()[x.category] || '')} · ${fmtDate(x.found_date)}${x.place ? ' · ' + esc(x.place) : ''}</div>
        <div class="small"><span class="badge ${tone}">${esc(text)}</span></div></div>
        <div style="display:flex;flex-direction:column;gap:6px;align-items:flex-end">
        ${x.role === 'finder' && x.status === 'submitted' ? `<button class="btn ghost sm" data-pv-lfa="cancel" data-id="${esc(x.id)}">ยกเลิก</button>` : ''}
</div></div>`; }).join('')}</div>` : ''}</div>`;
  }
  const lostAct = async (id, action, p) => { const r = await Store.sb.rpc('lost_action', { p_id: id, p_action: action, p: p || {} }); if (r.error) throw new Error(r.error.message); };
  function openFound(gate) {
    const me = lost.me || [];
    if (!me.length) { UI.toast('บัญชีนี้ยังไม่ได้เชื่อมกับนักเรียน'); return; }
    const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10), min = new Date(Date.now() + 7 * 36e5 - 30 * 864e5).toISOString().slice(0, 10);
    const d = new Date(), now = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
    const meRow = (s) => `<b>${esc(s.name)}</b><div class="muted small">ม.${esc(s.grade)}/${esc(s.room)} เลขที่ ${esc(s.no ?? '')} · ${esc(s.id)} · โทร ${esc(s.phone || '— (ไม่มีในทะเบียน)')}</div>`;
    const dlg = UI.dialog({ title: 'เก็บของได้', submitLabel: 'บันทึก · แจ้งครูห้องปกครอง',
      body: `<div class="form-grid">
        <div class="field full"><label>นักเรียนที่เก็บของได้</label>${me.length > 1 ? `<select class="select" name="student_id">${me.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (${esc(s.id)})</option>`).join('')}</select>` : ''}<div class="lf-me">${meRow(me[0])}</div></div>
        <div class="field"><label>วันที่เก็บได้ <span class="req">*</span></label><input class="input" type="date" name="found_date" value="${today}" min="${min}" max="${today}" required></div>
        <div class="field"><label>เวลา</label><input class="input" type="time" name="found_time" value="${now}"></div>
        <div class="field"><label>สิ่งของที่เก็บได้ <span class="req">*</span></label><select class="select" name="category" required><option value="" selected disabled>— เลือกหมวดที่เก็บได้ —</option>${Object.entries(LC()).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label>รายละเอียด (สี ยี่ห้อ)</label><input class="input" name="detail" maxlength="300" placeholder="เช่น สีดำ มีพวงกุญแจ"></div>
        <div class="field full"><label>สถานที่ที่พบของ <span class="req">*</span></label><input class="input" name="place" maxlength="200" required placeholder="เช่น โรงอาหาร โต๊ะริมหน้าต่าง"></div>
        <div class="field full"><label>รูปสิ่งของที่เก็บได้ <span class="req">*</span></label><input class="input lf-file" type="file" name="photo" accept="image/*" required><div class="muted small">ถ่ายรูปใหม่ หรือเลือกจากคลังรูปภาพก็ได้</div>
          <img id="lf-prev" class="lf-big" alt="รูปสิ่งของ" hidden></div></div>
        <div class="notice">${icon('info', 'i16')}<span>บันทึกแล้วนำของไปส่งที่<b>ห้องปกครอง</b> ครูจะกด "รับของแล้ว" และแจ้งกลับมาที่หน้านี้</span></div>`,
      onSubmit: async (v, form) => {
        const f = form.querySelector('[name=photo]').files[0];
        if (!f) { UI.toast('แนบรูปสิ่งของที่เก็บได้ก่อน'); return false; }
        if (!(v.place || '').trim()) { UI.toast('ระบุสถานที่ที่พบของ'); return false; }
        const id = crypto.randomUUID(), path = `${id}/found-${Date.now().toString(36)}.jpg`;
        const up = await Store.sb.storage.from('lost-photos').upload(path, await UI.shrinkImage(f, 1280, 0.85), { contentType: 'image/jpeg' });
        if (up.error) throw new Error('ส่งรูปไม่สำเร็จ: ' + up.error.message);
        await Store.sb.storage.from('lost-photos').upload(UI.thumbPath(path), await UI.shrinkImage(f, 400, 0.8), { contentType: 'image/jpeg' }); // small copy for the tiles; a failure keeps the full photo
        const r = await Store.sb.rpc('lost_found_save', { p: { id, photo: path, student_id: v.student_id || me[0].id, found_date: v.found_date, found_time: v.found_time, category: v.category, place: v.place.trim(), detail: (v.detail || '').trim() } });
        if (r.error) throw new Error(r.error.message);
        Store.driveSync('lost-photos', path); // Drive copy, like every picture
        UI.toast('บันทึกแล้ว · นำของไปส่งที่ห้องปกครอง');
        render(gate, true);
      } });
    const form = dlg.form, sel = form.querySelector('[name=student_id]'), box = form.querySelector('.lf-me');
    if (sel) sel.addEventListener('change', () => { box.innerHTML = meRow(me.find((s) => s.id === sel.value) || me[0]); });
    const fl = form.querySelector('[name=photo]'), im = form.querySelector('#lf-prev');
    fl.addEventListener('change', () => { if (im.src) URL.revokeObjectURL(im.src); const f = fl.files[0]; im.hidden = !f; if (f) im.src = URL.createObjectURL(f); });
  }
  function openGallery(gate) {
    const all = lost.gallery || [];
    const dlg = UI.dialog({ title: 'ของที่มีคนเก็บได้ (อยู่ที่ห้องปกครอง)', size: 'lg', footer: '<button type="button" class="btn ghost" data-close>ปิด</button>',
      body: `<div class="toolbar lf-filter">
        <div class="field"><label>หมวดสิ่งของ</label><select class="select" id="lf-cat"><option value="">ทุกหมวด</option>${Object.entries(LC()).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
        <div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" id="lf-from"></div>
        <div class="field"><label>ถึงวันที่</label><input class="input" type="date" id="lf-to"></div></div>
        ${LF_WARN}<div id="lf-g"></div><p class="muted small">เป็นของคุณ? ไปรับที่ห้องปกครอง หรือหัวหน้าระดับ (นำบัตรนักเรียนไปด้วย) ครูจะตรวจและบันทึกการคืนให้</p>` });
    const root = dlg.form, box = root.querySelector('#lf-g');
    const draw = () => {
      const f = { cat: root.querySelector('#lf-cat').value, from: root.querySelector('#lf-from').value, to: root.querySelector('#lf-to').value, place: '' };
      const l = all.filter((x) => LostApp._test.match(x, f));
      box.innerHTML = l.length ? lfGrid(l) : empty('ไม่มีของที่ตรงกับที่เลือก', 'package-search');
      UI.refreshIcons(); UI.hydratePhotos(box);
      box.querySelectorAll('[data-g]').forEach((b) => b.addEventListener('click', () => claim(all.find((x) => x.id === b.dataset.g), b.querySelector('img'), gate)));
    };
    root.querySelector('.lf-filter').addEventListener('input', draw); root.querySelector('.lf-filter').addEventListener('change', draw); draw();
  }
  function claim(x, img, gate) {
    if (!x) return;
    // 8 Dec 2026: view only — the student goes to the teacher, who records the return (no online claim)
    UI.dialog({ title: 'ของที่มีคนเก็บได้', cancelLabel: 'ปิด',
      body: `${LF_WARN}${img && img.src ? `<img class="lf-big" src="${esc(img.src)}" alt="">` : ''}<p><b>${esc(lfLabel(x))}</b> · ${fmtDate(x.found_date)}${x.detail ? `<br><span class="muted">${esc(x.detail)}</span>` : ''}</p>
        <div class="notice">${icon('info', 'i16')}<span>เป็นของคุณ? ไปรับที่<b>ห้องปกครอง</b> หรือ<b>หัวหน้าระดับ</b> (นำบัตรนักเรียนไปด้วย) ครูจะตรวจ ถ่ายรูป และบันทึกการคืนให้</span></div>` });
  }
  function bindLost(root, gate) {
    root.querySelectorAll('[data-pv-lf]').forEach((b) => b.addEventListener('click', () => (b.dataset.pvLf === 'found' ? openFound(gate) : openGallery(gate))));
    root.querySelectorAll('#pv-lost [data-g]').forEach((b) => b.addEventListener('click', () => claim((lost.gallery || []).find((x) => x.id === b.dataset.g), b.querySelector('img'), gate)));
    const TXT = { cancel: ['ยกเลิกการแจ้งเก็บของได้?', 'ยกเลิก'] };
    root.querySelectorAll('[data-pv-lfa]').forEach((b) => b.addEventListener('click', async () => {
      const [t, ok] = TXT[b.dataset.pvLfa];
      if (await UI.confirm(t, { title: 'ของหายได้คืน', ok, tone: 'warn', run: () => lostAct(b.dataset.id, b.dataset.pvLfa) })) { UI.toast('ยกเลิกแล้ว'); render(gate, true); }
    }));
  }

  // filter chips above the behaviour list (all / good deeds / deductions)
  function bindFilters(root) {
    root.querySelectorAll('.pv-behavior').forEach((card) => {
      card.querySelectorAll('[data-pv-filter]').forEach((b) => b.addEventListener('click', () => {
        card.querySelectorAll('[data-pv-filter]').forEach((x) => x.classList.toggle('on', x === b));
        const k = b.dataset.pvFilter;
        card.querySelectorAll('.pv-item').forEach((li) => { li.hidden = k !== 'all' && li.dataset.kind !== k; });
      }));
    });
  }

  /* ---- the bell for students / parents (user, 29 Nov 2026): answers to leave requests (step 1, step 2, not allowed, out, back) and
     finished ปค.03 the family has not opened yet on this device; tapping one scrolls to it and marks it read ---- */
  const SEEN = 'sa-pv-seen';
  const seenMap = () => { try { return JSON.parse(localStorage.getItem(SEEN) || '{}'); } catch (e) { return {}; } };
  const saveMap = (m) => { try { localStorage.setItem(SEEN, JSON.stringify(m)); } catch (e) { /* private mode */ } };
  // read marks also go to the account (11 Dec 2026: "ทำให้ล้างได้ทุกเครื่อง"), sent together a moment later; a failed send stays on this device
  let pending = {}, sendT = 0;
  const flushSeen = () => { const p = pending; pending = {}; sendT = 0; if (Object.keys(p).length) Store.sb.rpc('pv_bell_mark', { p }).then(() => {}, () => {}); };
  const markSeen = (k, v) => { const m = seenMap(); m[k] = v; saveMap(m); pending[k] = v; if (!sendT) sendT = setTimeout(flushSeen, 800); };
  // marks from other devices: merged into this device's map when the page loads
  const mergeSeen = (srv) => { if (!srv || typeof srv !== 'object' || Array.isArray(srv)) return; saveMap(Object.assign(seenMap(), srv)); };
  const LEAVE_NEWS = { advisor_ok: ['hourglass', 'ครูที่ปรึกษาเห็นควรอนุญาตแล้ว · รอหัวหน้าระดับ'], approved: ['circle-check', 'อนุญาตให้ออกนอกโรงเรียนแล้ว · กดดูใบอนุญาต'],
    rejected: ['circle-x', 'ไม่อนุญาตให้ออกนอกโรงเรียน · ดูเหตุผล'], out: ['door-open', 'บันทึกออกจากโรงเรียนแล้ว'], returned: ['door-closed', 'บันทึกกลับเข้าโรงเรียนแล้ว'] };
  function pvBellItems() {
    const m = seenMap(), wk = new Date(Date.now() + 7 * 36e5 - 7 * 864e5).toISOString().slice(0, 10), out = [];
    leaves.filter((x) => LEAVE_NEWS[x.status] && x.leave_date >= wk && m['lv:' + x.id] !== x.status).forEach((x) => {
      const s = students.find((c) => c.id === x.student_id);
      out.push({ key: 'lv:' + x.id, val: x.status, ic: LEAVE_NEWS[x.status][0], text: `${LEAVE_NEWS[x.status][1]} · คำขอวันที่ ${fmtDate(x.leave_date)}${students.length > 1 && s ? ' · ' + (s.first || '') : ''}`, target: 'pv-lv-' + x.id });
    });
    // the teacher wants a new pickup photo (9 Dec 2026): stays in the bell until a new photo is sent (each new request shows again)
    leaves.filter((x) => x.photo_retake && ['pending', 'advisor_ok'].includes(x.status) && m['rt:' + x.id] !== x.photo_retake)
      .forEach((x) => out.push({ key: 'rt:' + x.id, val: x.photo_retake, ic: 'camera', text: `ครูขอรูปผู้ปกครองที่มารับใหม่ · คำขอวันที่ ${fmtDate(x.leave_date)} · กดเพื่อถ่ายรูปใหม่`, target: 'pv-lv-' + x.id }));
    nurse.filter((x) => x.at >= new Date(Date.now() - 7 * 864e5).toISOString() && !m['nv:' + x.id]).forEach((x) => {
      const s = students.find((c) => c.id === x.student_id);
      out.push({ key: 'nv:' + x.id, val: 1, ic: 'heart-pulse', text: `${nurseText(x)} · ${fmtDate(x.at)}${students.length > 1 && s ? ' · ' + (s.first || '') : ''}`, target: 'pv-nv-' + x.id });
    });
    const LF_NEWS = { stored: 'ครูรับของที่เก็บได้แล้ว ขอบคุณที่นำมาส่ง', cancelled: 'ครูยังไม่ได้รับของที่แจ้งเก็บได้ · ดูเหตุผล', returned: 'ครูบันทึกการคืนของให้แล้ว · เสร็จสิ้น' };
    ((lost && lost.mine) || []).filter((x) => ((x.role === 'finder' && (x.status === 'stored' || (x.status === 'cancelled' && x.cancel_note !== 'นักเรียนยกเลิกเอง'))) || (x.role === 'owner' && x.status === 'returned' && x.returned_at >= new Date(Date.now() - 7 * 864e5).toISOString())) && m['lf:' + x.id] !== x.status)
      .forEach((x) => out.push({ key: 'lf:' + x.id, val: x.status, ic: 'package-search', text: `ของหายได้คืน: ${LF_NEWS[x.status]} · ${(LC()[x.category] || '')}`, target: 'pv-lf-' + x.id }));
    // new items in the gallery (found in the last 7 days, not the family's own find): every student is told, tap = open the gallery (user, 8 Dec 2026)
    const wk7 = new Date(Date.now() + 7 * 36e5 - 7 * 864e5).toISOString().slice(0, 10), own = new Set(((lost && lost.mine) || []).map((x) => x.id));
    ((lost && lost.gallery) || []).filter((x) => x.found_date >= wk7 && !own.has(x.id) && !m['lg:' + x.id])
      .forEach((x) => out.push({ key: 'lg:' + x.id, val: 1, ic: 'package-search', text: x.category === 'cash' ? `มีผู้เก็บเงินได้ · เป็นของคุณไหม? กดดู` : `มีคนเก็บของได้: ${LC()[x.category] || 'สิ่งของ'} · เป็นของคุณไหม? กดดูรูป`, go: 'gallery' }));
    const PK_NEWS = { approved: 'อนุมัติแล้ว นับ 1 วัน', rejected: 'ไม่อนุมัติ · ดูเหตุผลแล้วส่งใหม่' };
    pk.forEach((x) => {
      if (!m['pko:' + x.id]) out.push({ key: 'pko:' + x.id, val: 1, ic: 'calendar-check', text: `ต้อง${[x.report_days ? 'รายงานตัว ' + x.report_days + ' วัน' : '', x.service_days ? 'บำเพ็ญประโยชน์ ' + x.service_days + ' วัน' : ''].filter(Boolean).join(' และ ')} (ปค.04) · ส่งรูปวันละครั้ง`, target: 'pv-pko-' + x.id });
      (x.tasks || []).filter((t) => PK_NEWS[t.status] && m['pk:' + t.id] !== t.status).forEach((t) => out.push({ key: 'pk:' + t.id, val: t.status, ic: 'calendar-check', text: `${PK_KIND[t.kind] || ''} วันที่ ${fmtDate(t.day)}: ${PK_NEWS[t.status]}`, target: 'pv-pk-' + t.id }));
    });
    polls.forEach((p) => students.filter((c) => !pollAns(p, c.id)).forEach((c) => { if (!m['pl:' + p.id + ':' + c.id]) out.push({ key: 'pl:' + p.id + ':' + c.id, val: 1, ic: 'clipboard-list', text: `แบบสำรวจรอตอบ: ${p.title}${students.length > 1 ? ' · ' + (c.first || '') : ''}`, target: 'pv-pl-' + p.id }); }));
    const CT_NEWS = { accepted: 'ส่งคำร้องสำเร็จ · รอดำเนินการ', ready: 'หนังสือรับรองพร้อมแล้ว · มาติดต่อรับที่ห้องปกครอง', rejected: 'คำร้องไม่ผ่าน · ดูเหตุผล' };
    ((cert && cert.list) || []).filter((x) => CT_NEWS[x.status] && m['ct:' + x.id] !== x.status)
      .forEach((x) => out.push({ key: 'ct:' + x.id, val: x.status, ic: 'file-badge', text: `ใบรับรองความประพฤติ: ${CT_NEWS[x.status]}`, target: 'pv-ct-' + x.id }));
    inquiries.filter((x) => !m['iq:' + x.id]).forEach((x) => out.push({ key: 'iq:' + x.id, val: 1, ic: 'file-text', text: `บันทึกการสอบสวน (ปค.03) เสร็จแล้ว · ${x.topic || ''}`, target: 'pv-iq-' + x.id }));
    return out;
  }
  function pvBell(root) {
    const wrap = root.querySelector('.pv-top .bell-wrap');
    if (!wrap) return;
    const btn = wrap.querySelector('.bell-btn'), box = wrap.querySelector('.bell-box');
    const draw = () => {
      const items = pvBellItems();
      btn.querySelector('.bell-n').textContent = items.length > 99 ? '99+' : items.length ? String(items.length) : '';
      document.querySelectorAll('.pv-tabbar .bell-n').forEach((x) => { x.textContent = btn.querySelector('.bell-n').textContent; });
      document.querySelectorAll('[data-pv-n]').forEach((x) => { x.textContent = String(items.length); });
      if (window.Push) Push.badge(items.length); // same number on the home-screen icon
      btn.setAttribute('aria-label', items.length ? `การแจ้งเตือน ${items.length} รายการ` : 'การแจ้งเตือน');
      box.innerHTML = `<div class="bell-head"><span>การแจ้งเตือน</span>${items.length ? '<button type="button" class="btn ghost sm" data-bell-clear>ล้างการแจ้งเตือน</button>' : ''}</div>${items.length ? items.map((x, i) => `<button type="button" class="bell-item" data-i="${i}">${icon(x.ic, 'i16')}<span>${esc(x.text)}</span></button>`).join('') : '<div class="bell-empty muted small">ไม่มีการแจ้งเตือนใหม่</div>'}`;
      // clear = mark everything shown as read on this device (user, 11 Dec 2026); the cards on the page stay
      const cb = box.querySelector('[data-bell-clear]');
      if (cb) cb.addEventListener('click', (e) => { e.stopPropagation(); items.forEach((x) => markSeen(x.key, x.val)); flushSeen(); draw(); UI.toast('ล้างการแจ้งเตือนแล้ว', 'success'); });
      box.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => {
        const x = items[Number(b.dataset.i)];
        markSeen(x.key, x.val); box.hidden = true; draw();
        if (x.go === 'gallery') { if (lastGate) openGallery(lastGate); return; }
        if (String(x.target).startsWith('pv-lf-')) { openLost(lastGate); return; }
        const el = document.getElementById(x.target);
        if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('pv-flash'); setTimeout(() => el.classList.remove('pv-flash'), 2000); }
      }));
      UI.refreshIcons();
    };
    pvBell.redraw = draw;
    btn.addEventListener('click', (e) => { e.stopPropagation(); box.hidden = !box.hidden; });
    if (!pvBell.doc) { pvBell.doc = true; document.addEventListener('click', (e) => { if (!e.target.closest('.pv-top .bell-wrap, [data-pv-bell]')) document.querySelectorAll('.pv-top .bell-box').forEach((b) => { b.hidden = true; }); }); }
    draw();
  }

  // the answer may arrive while the page is open: reload when the parent comes back to the tab, and every 2 minutes while visible
  let lastGate = null, timer = null;
  const refreshIfIdle = () => { if (lastGate && !document.hidden && !document.getElementById('dialog-root').innerHTML) render(lastGate, true); };
  // bottom tab bar (phones / tablets, CSS): home, score window, round leave button, lost & found window, care window (11 Dec 2026)
  function tabBar(v) {
    const c = (v.students || [])[0];
    const it = (attr, ic, label, cls = '') => `<button type="button" ${attr}${cls ? ` class="${cls}"` : ''}>${icon(ic)}<span>${label}</span></button>`;
    return `<nav class="tabbar pv-tabbar" aria-label="เมนูลัด">
      ${it('data-pv-go="top"', 'house', 'หน้าแรก')}
      ${c && 'score' in c ? it(`data-pv-score="${esc(c.id)}"`, 'award', 'คะแนน') : it('data-pv-go="top"', 'user-round', 'นักเรียน')}
      ${c && L() && can('leave', c) ? it(`data-pv-leave="${esc(c.id)}" aria-label="ยื่นขออนุญาตออกนอกโรงเรียน"`, 'door-open', 'ขอออก', 'tb-main') : it('data-pv-go="top"', 'layout-grid', 'ทั้งหมด', 'tb-main')}
      ${lost ? it('data-pv-lost', 'package-search', 'ของหาย') : it('data-pv-go="top"', 'info', 'ข้อมูล')}
      ${c ? it(`data-pv-care="${esc(c.id)}"`, 'heart-handshake', 'ดูแลช่วยเหลือ') : it('data-pv-go="top"', 'info', 'ข้อมูล')}</nav>`;
  }
  function bindTabs(root) {
    root.querySelectorAll('[data-pv-go]').forEach((b) => b.addEventListener('click', (e) => {
      e.preventDefault();
      const id = b.dataset.pvGo, el = id === 'top' ? null : document.getElementById(id);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    root.querySelectorAll('[data-pv-score]').forEach((b) => b.addEventListener('click', () => openScore(b.dataset.pvScore)));
    root.querySelectorAll('[data-pv-care]').forEach((b) => b.addEventListener('click', () => openCare(b.dataset.pvCare)));
    root.querySelectorAll('[data-pv-pin]').forEach((b) => b.addEventListener('click', () => openPin(b.dataset.pvPin)));
    root.querySelectorAll('[data-pv-lost]').forEach((b) => b.addEventListener('click', () => openLost(lastGate)));
    root.querySelectorAll('[data-pv-bell]').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); const t = root.querySelector('.pv-top .bell-btn'); if (t) { window.scrollTo({ top: 0 }); t.click(); } }));
  }
  // parent_bundle answer -> the ten values in the old order; a part the database could not give gets its old fallback
  function fromBundle(b) {
    const part = (k, bad) => (b._err[k] ? bad : b[k] || bad);
    return [b._err.view ? { error: b._err.view } : b.view, part('leaves', []), part('nurse', []), part('pk04', []), part('inquiries', []),
      part('lost', null), part('polls', []), part('seen', null), part('home_pin', null), part('apps', null), part('cert', null)];
  }
  async function render(gate, quiet) {
    lastGate = gate;
    const t0 = quiet ? 0 : render.t0 || performance.now(); // kept across the busy-server retries below // usage report: time to the student page on a full load (counts only)
    if (!timer) { // every 100-160 s, a different moment on each device: 700 pages opened together must not refresh together
      const next = () => { timer = setTimeout(() => { Store.presencePing(); refreshIfIdle(); next(); }, 100000 + Math.random() * 60000); };
      next(); document.addEventListener('visibilitychange', refreshIfIdle);
    }
    if (!quiet && !document.getElementById('splash')) gate(`<div class="login" style="align-items:center">${icon('loader', 'i28')}<div class="muted">กำลังโหลดข้อมูล…</div></div>`);
    // all six reads at once (7 Dec 2026, before the 700-student test): one round trip instead of six in a row
    const rpc = (fn, bad) => Store.sb.rpc(fn).then((r) => (r.error ? bad : r.data || bad), () => bad);
    let v;
    let seenSrv;
    // one request for all ten (15 Dec 2026: ~1,080 loads in one morning = ~11,900 requests); a part that failed in the
    // database falls back like its own call did; an older database without parent_bundle uses the ten calls below
    const b = await Store.sb.rpc('parent_bundle').then((r) => (!r.error && r.data && r.data._err ? r.data : null), () => null);
    if (b) [v, leaves, nurse, pk, inquiries, lost, polls, seenSrv, homePin, pvApps, cert] = fromBundle(b);
    else [v, leaves, nurse, pk, inquiries, lost, polls, seenSrv, homePin, pvApps, cert] = await Promise.all([
      Store.parentView().catch((e) => ({ error: e.message })),
      Store.parentLeaves().catch(() => []),
      rpc('parent_nurse_list', []),
      rpc('parent_pk04_list', []),
      rpc('parent_inquiry_list', []),
      rpc('parent_lost_list', null), // null = app off / failed: the card is hidden
      rpc('parent_poll_list', []),
      rpc('pv_bell_seen', null),
      rpc('parent_home_pin', null), // null = failed / old database: no home-pin shortcut
      rpc('parent_apps', null),
      rpc('parent_cert_list', null),
    ]);
    mergeSeen(seenSrv);
    if (v && v.error) {
      if (quiet) return; // a refresh that fails keeps the page as it is
      if ((render.tries = (render.tries || 0) + 1) <= 4) { // busy server: wait 2-8 s at random and load again, no message
        render.t0 = t0;
        await new Promise((r) => setTimeout(r, 2000 + Math.random() * 6000));
        return render(gate, quiet);
      }
    }
    render.tries = 0; render.t0 = 0;
    students = (v && v.students) || [];
    const head = `<header class="pv-top"><div class="brand-row" style="border:0;padding:0"><div class="brand-mark"><img src="img/brand.webp?v=20261208i" alt=""></div><div><b>STUDENT LIFE</b><span>สำหรับผู้ปกครอง · ร.ร.ธรรมศาสตร์คลองหลวงวิทยาคม</span></div></div>
      <div class="bell-wrap"><button type="button" class="icon-btn bell-btn" aria-label="การแจ้งเตือน">${icon('bell')}<span class="bell-n"></span></button><div class="bell-box" hidden></div></div>
      <button class="btn ghost sm" id="pv-out">${icon('log-out', 'i16')}ออกจากระบบ</button></header>`;
    let body;
    if (!v || v.error) body = `<div class="card">${empty('โหลดข้อมูลไม่สำเร็จ กรุณาลองใหม่', 'wifi-off')}</div>`;
    else if (!v.enabled) body = `<div class="card">${empty('ระบบสำหรับผู้ปกครองปิดใช้งานชั่วคราว', 'lock')}</div>`;
    else if (!v.students.length) body = `<div class="card">${empty('บัญชีนี้ยังไม่ได้เชื่อมกับนักเรียน กรุณาติดต่อครูที่ปรึกษา', 'user-x')}</div>`;
    else body = pollCard() + v.students.map((c, i) => childCard(c, i === 0)).join('');
    gate(`<div class="pv">${head}<main class="pv-main">${window.Push && v && v.enabled ? Push.slot() : ''}${body}
      <p class="pv-foot">${icon('info', 'i16')}ข้อมูลจากกลุ่มบริหารกิจการนักเรียน · หากข้อมูลไม่ถูกต้องหรือมีข้อสงสัย กรุณาติดต่อครูที่ปรึกษา</p></main>${v && v.enabled && v.students.length ? tabBar(v) : ''}</div>`, true);
    document.getElementById('pv-out').addEventListener('click', () => Store.signOut());
    UI.hydratePhotos(document.getElementById('gate'));
    bindFilters(document.getElementById('gate'));
    bindLeave(document.getElementById('gate'), gate);
    bindLost(document.getElementById('gate'), gate);
    bindPk(document.getElementById('gate'), gate);
    bindCert(document.getElementById('gate'), gate);
    bindPoll(document.getElementById('gate'));
    pvBell(document.getElementById('gate'));
    bindTabs(document.getElementById('gate'));
    if (window.Push) Push.fillAll(document.getElementById('gate'));
    Store.presencePing(); // admin's "นักเรียนออนไลน์ตอนนี้" card counts this page (no name is shown)
    if (t0) Store.perfReport(performance.now() - t0, !!(v && !v.error));
  }

  window.Parent = { render, _test: { fromBundle, childCard, quick, pinHtml, tabBar, pvBellItems, mergeSeen, markSeen, flushSeen, lostCard, lfGrid, pollCard, set: (l, i, s, n, lf, p, pl) => { leaves = l; inquiries = i; students = s; nurse = n || []; lost = lf || null; pk = p || []; polls = pl || []; }, setPin: (h) => { homePin = h; }, setApps: (a) => { pvApps = a; }, setCert: (x) => { cert = x; }, certCard, pkCard, leaveCard } };
})();
