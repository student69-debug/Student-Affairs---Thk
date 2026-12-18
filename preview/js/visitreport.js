/* รายงานเยี่ยมบ้าน 11 แบบ (round 3 of the home-visit video, user 11 Dec 2026: "ทำเลย เริ่มรอบ 3")
   Built in the browser from data the person already reads (care visits / follow-ups / home pins under RLS; students_list scope).
   Filters: academic year, term, grade, room, teacher (who visited), date range, status, student (individual report).
   Output: A4 sheet through Apps.showReport (print / save as PDF) + Excel (UI.loadXlsx) + CSV (UI.download). */
(function () {
  const { esc, icon, fmtDate, toast } = UI;
  const D = () => Store.data;
  const TYPES = [
    ['person', 'รายงานเยี่ยมบ้านรายบุคคล', 'พร้อมรูปภาพ', 'user-round'],
    ['room', 'รายงานสรุปรายชั้นเรียน', 'สถิติแต่ละห้อง', 'layout-grid'],
    ['school', 'รายงานภาพรวมสถานศึกษา', 'ภาพรวมทั้งโรงเรียน พร้อมกราฟ', 'school'],
    ['visited', 'นักเรียนที่เยี่ยมบ้านแล้ว', 'รายชื่อ', 'house'],
    ['wait', 'นักเรียนที่ยังไม่ได้เยี่ยมบ้าน', 'รายชื่อ', 'hourglass'],
    ['nopin', 'นักเรียนที่ยังไม่มีพิกัด', 'รายชื่อ', 'map-pin-off'],
    ['follow', 'นักเรียนที่ต้องติดตามช่วยเหลือ', 'รายชื่อและปัญหา', 'triangle-alert'],
    ['family', 'ข้อมูลครอบครัวและเศรษฐกิจ', 'จากการเยี่ยมล่าสุด', 'users'],
    ['house', 'รายงานสภาพที่อยู่อาศัย', 'จากการเยี่ยมล่าสุด', 'home'],
    ['progress', 'ความก้าวหน้าการเยี่ยมบ้าน', 'รายเดือน / รายครู', 'trending-up'],
    ['followres', 'ผลการติดตามช่วยเหลือ', 'บันทึกติดตามผลหลังเยี่ยมบ้าน', 'clipboard-check'],
  ];
  const TT = Object.fromEntries(TYPES.map((t) => [t[0], t]));
  const STL = { done: 'เยี่ยมแล้ว · ปกติ', follow: 'ต้องติดตามช่วยเหลือ', closed: 'ติดตามจบแล้ว', wait: 'ยังไม่ได้เยี่ยม' };
  const METHOD = { phone: 'โทรศัพท์', revisit: 'เยี่ยมบ้านซ้ำ', meeting: 'เชิญผู้ปกครองมาโรงเรียน', referral: 'ส่งต่อ', line: 'LINE / ข้อความ', other: 'อื่น ๆ' };
  const OUT = { better: 'ดีขึ้น', same: 'เหมือนเดิม', worse: 'แย่ลง' };
  const day = (x) => String(x || '').slice(0, 10);
  const care = () => Apps.get('care');
  const MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const monLabel = (ym) => { const [y, m] = ym.split('-').map(Number); return `${MON[m - 1]} ${y + 543}`; };

  // the filter values from the address (q) with defaults
  function filters(q) {
    const c = care(), year = Number(q.ry) || c.visitYear();
    return { rt: TT[q.rt] ? q.rt : 'room', year, term: ['1', '2'].includes(q.rterm) ? q.rterm : '', grade: /^\d$/.test(q.rg || '') ? q.rg : '', room: /^\d+$/.test(q.rr || '') ? q.rr : '',
      by: q.rby || '', from: /^\d{4}-\d\d-\d\d$/.test(q.rfrom || '') ? q.rfrom : '', to: /^\d{4}-\d\d-\d\d$/.test(q.rto || '') ? q.rto : '', st: STL[q.rst] ? q.rst : '', sid: q.rsid || '' };
  }
  // the date window: year (+ term) narrowed by from / to
  function range(f) {
    const c = care(), [a, b] = c.yearRange(f.year), t = Store.s.terms || {}, tm = f.term && t[f.term + '/' + f.year];
    let from = tm && tm.start ? tm.start : a, to = tm && tm.end ? tm.end : b;
    if (f.from && f.from > from) from = f.from; if (f.to && f.to < to) to = f.to;
    return [from, to];
  }
  // rooms the person may report on = the visit summary's rooms (own rooms, or every room for whole-school readers)
  function rooms() { return care().summaryRooms(); }
  function build(f) {
    const [from, to] = range(f), allowed = new Set(rooms().map((r) => r.grade * 100 + r.room));
    const st = Store.activeStudents().filter((s) => allowed.has(s.grade * 100 + s.room) && (!f.grade || String(s.grade) === f.grade) && (!f.room || String(s.room) === f.room))
      .sort((a, b) => a.grade - b.grade || a.room - b.room || (a.no || 99) - (b.no || 99));
    const ids = new Set(st.map((s) => s.id)), hm = new Map((D().care.homes || []).map((h) => [h.studentId, h]));
    const visits = (D().care.visits || []).filter((v) => ids.has(v.studentId) && day(v.at) >= from && day(v.at) <= to && (!f.by || v.by === f.by))
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const latest = new Map(); visits.forEach((v) => { if (!latest.has(v.studentId)) latest.set(v.studentId, v); });
    const fol = (D().care.visitFollow || []).filter((x) => ids.has(x.studentId) && day(x.at) >= from && day(x.at) <= to).sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const key = (s) => { const v = latest.get(s.id); if (!v) return 'wait'; if (!(v.flags || []).length) return 'done'; const k = HomeMap.status(s.id).key; return k === 'closed' ? 'closed' : 'follow'; };
    const rows = st.map((s) => ({ s, v: latest.get(s.id), h: hm.get(s.id), k: key(s) })).filter((r) => !f.st || r.k === f.st);
    return { from, to, st, rows, visits, fol, hm };
  }
  const name = (s) => esc(UI.fullName(s));
  const cls = (s) => `ม.${esc(s.grade)}/${esc(s.room)}`;
  const tbl = (head, body, num = []) => `<table class="rp-tbl"><thead><tr>${head.map((h, i) => `<th${num.includes(i) ? ' class="num"' : /^(เลขที่|รหัส|ชั้น|ห้อง|ระดับชั้น|วันที่)$/.test(h) ? ' class="sh"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.length ? body.map((r) => `<tr>${r.map((c, i) => `<td${num.includes(i) ? ' class="num"' : ''}>${c}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${head.length}">ไม่มีข้อมูล</td></tr>`}</tbody></table>`;
  const pct = (a, b) => b ? Math.round((a / b) * 100) : 0;
  const count = (arr, fn) => { const m = new Map(); arr.forEach((x) => { const k = fn(x); if (k) m.set(k, (m.get(k) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ k, v })); };

  // [section html, excel rows (first = header)] of one report type
  function content(f, R) {
    const c = care(), dt = (r) => (r.v && r.v.detail) || {};
    const listRow = (r) => [r.s.no ? esc(r.s.no) : '', esc(r.s.id), name(r.s), cls(r.s)];
    const listXl = (r) => [r.s.no || '', r.s.id, UI.fullName(r.s), `ม.${r.s.grade}/${r.s.room}`];
    switch (f.rt) {
      case 'person': {
        const s = Store.student(f.sid); if (!s || !R.st.some((x) => x.id === s.id)) return ['<p>เลือกนักเรียนก่อน (นักเรียนในห้อง / ระดับที่ดูแล)</p>', [['ไม่มีข้อมูล']]];
        const vs = R.visits.filter((v) => v.studentId === s.id), h = R.hm.get(s.id), v = vs[0];
        const kv = [['ชื่อ - นามสกุล', name(s)], ['รหัสนักเรียน', esc(s.id)], ['ชั้น / ห้อง', cls(s) + (s.no ? ' เลขที่ ' + esc(s.no) : '')], ['ครูที่ปรึกษา', esc(s.advisor || '')], ['ผู้ปกครอง', esc(s.guardian || '')],
          ['โทรศัพท์', esc(s.guardianPhone || '')], ['ที่อยู่', esc(s.address || '')], ['พิกัดบ้าน', h ? `${Number(h.lat).toFixed(6)}, ${Number(h.lng).toFixed(6)}${h.accuracy ? ` (±${Math.round(h.accuracy)} ม.)` : ''}` : 'ยังไม่มีพิกัด'],
          ['เยี่ยมบ้านในช่วงนี้', vs.length + ' ครั้ง']].filter((x) => x[1]);
        const last = v ? [['วันที่เยี่ยมล่าสุด', fmtDate(v.at)], ['ครูผู้เยี่ยม', esc(v.by || '')], ['สภาพครอบครัว', esc(c.familyLabel(v.family))], ['สภาพ / ความเสี่ยง', (v.flags || []).map((k) => esc(c.flagLabel(k))).join(', ')], ...c.detailRows(v), ['สรุปผลการเยี่ยม', esc(v.note || '')]].filter((x) => x[1]) : [];
        const pics = vs.flatMap((x) => [x.photo, ...(x.photos || [])].filter(Boolean)).slice(0, 12);
        const html = `<section class="rp-sec"><h3>1. ข้อมูลนักเรียน</h3>${tbl(['รายการ', 'ข้อมูล'], kv)}</section>
          <section class="rp-sec"><h3>2. การเยี่ยมบ้านครั้งล่าสุด</h3>${last.length ? tbl(['รายการ', 'ข้อมูล'], last) : '<p>ยังไม่ได้เยี่ยมบ้านในช่วงนี้</p>'}</section>
          <section class="rp-sec"><h3>3. ประวัติการเยี่ยมบ้าน</h3>${tbl(['วันที่', 'ครูผู้เยี่ยม', 'สภาพครอบครัว', 'สรุปผล'], vs.map((x) => [fmtDate(x.at), esc(x.by || ''), esc(c.familyLabel(x.family)), esc(x.note || '')]))}</section>
          ${pics.length ? `<section class="rp-sec"><h3>4. รูปภาพ</h3><div class="vr-pics">${pics.map((p) => UI.picImg('visit-photos', p, 'alt="รูปเยี่ยมบ้าน"')).join('')}</div></section>` : ''}`;
        return [html, [['รายการ', 'ข้อมูล']].concat(kv.concat(last).map(([a, b]) => [a, String(b).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")]))];
      }
      case 'room': case 'school': {
        const by = new Map(); R.rows.forEach((r) => { const k = f.rt === 'room' ? `${r.s.grade}/${r.s.room}` : String(r.s.grade); const o = by.get(k) || { k, n: 0, v: 0, f: 0, c: 0, w: 0, p: 0 }; o.n++; if (r.k !== 'wait') o.v++; if (r.k === 'follow') o.f++; if (r.k === 'closed') o.c++; if (r.k === 'wait') o.w++; if (r.h) o.p++; by.set(k, o); });
        const list = [...by.values()], all = list.reduce((a, o) => ({ n: a.n + o.n, v: a.v + o.v, f: a.f + o.f, c: a.c + o.c, w: a.w + o.w, p: a.p + o.p }), { n: 0, v: 0, f: 0, c: 0, w: 0, p: 0 });
        const lab = (o) => f.rt === 'room' ? 'ม.' + esc(o.k) : 'ม.' + esc(o.k);
        const adv = (o) => { const [g, r] = o.k.split('/'); const s = R.st.find((x) => String(x.grade) === g && String(x.room) === r); return s ? esc(s.advisor || '') : ''; };
        const head = [f.rt === 'room' ? 'ห้อง' : 'ระดับชั้น', ...(f.rt === 'room' ? ['ครูที่ปรึกษา'] : []), 'นักเรียน', 'ปักหมุดแล้ว', 'เยี่ยมแล้ว', 'ยังไม่เยี่ยม', 'ต้องติดตาม', 'ติดตามจบ', '% เยี่ยม'];
        const n0 = f.rt === 'room' ? 2 : 1, nums = [0, 1, 2, 3, 4, 5, 6].map((i) => i + n0);
        const body = list.map((o) => [lab(o), ...(f.rt === 'room' ? [adv(o)] : []), o.n, o.p, o.v, o.w, o.f, o.c, pct(o.v, o.n) + '%']);
        const sum = ['<b>รวม</b>', ...(f.rt === 'room' ? [''] : []), all.n, all.p, all.v, all.w, all.f, all.c, pct(all.v, all.n) + '%'];
        const chart = f.rt === 'school' ? `<div class="vr-chart">${Charts.hbars(list.map((o) => ({ k: 'ม.' + o.k, v: pct(o.v, o.n) })), { unit: '%' })}</div>
          <p>ภาพที่ 1 ร้อยละนักเรียนที่เยี่ยมบ้านแล้ว จำแนกตามระดับชั้น</p>` : '';
        const html = `<section class="rp-sec"><h3>1. สรุปภาพรวม</h3><p>นักเรียนทั้งหมด ${all.n.toLocaleString()} คน เยี่ยมบ้านแล้ว ${all.v.toLocaleString()} คน (${pct(all.v, all.n)}%) ยังไม่ได้เยี่ยม ${all.w.toLocaleString()} คน ต้องติดตามช่วยเหลือ ${all.f.toLocaleString()} คน ปักหมุดบ้านแล้ว ${all.p.toLocaleString()} คน</p>${chart}</section>
          <section class="rp-sec"><h3>2. ${f.rt === 'room' ? 'รายห้อง' : 'รายระดับชั้น'}</h3>${tbl(head, list.length ? body.concat([sum]) : [], nums)}</section>`;
        return [html, [head].concat(list.map((o) => [f.rt === 'room' ? 'ม.' + o.k : 'ม.' + o.k, ...(f.rt === 'room' ? [adv(o)] : []), o.n, o.p, o.v, o.w, o.f, o.c, pct(o.v, o.n)]))];
      }
      case 'visited': case 'wait': case 'nopin': {
        const pick = f.rt === 'visited' ? R.rows.filter((r) => r.k !== 'wait') : f.rt === 'wait' ? R.rows.filter((r) => r.k === 'wait') : R.rows.filter((r) => !r.h);
        const extra = f.rt === 'visited' ? ['วันที่เยี่ยมล่าสุด', 'ครูผู้เยี่ยม', 'สถานะ'] : ['ครูที่ปรึกษา', 'ผู้ปกครอง'];
        const ex = (r) => f.rt === 'visited' ? [fmtDate(r.v.at), esc(r.v.by || ''), esc(STL[r.k])] : [esc(r.s.advisor || ''), esc(r.s.guardian || '')];
        const exX = (r) => f.rt === 'visited' ? [day(r.v.at), r.v.by || '', STL[r.k]] : [r.s.advisor || '', r.s.guardian || ''];
        const head = ['เลขที่', 'รหัส', 'ชื่อ - สกุล', 'ชั้น', ...extra];
        return [`<section class="rp-sec"><p>รวม ${pick.length.toLocaleString()} คน</p>${tbl(head, pick.map((r) => [...listRow(r), ...ex(r)]))}</section>`, [head].concat(pick.map((r) => [...listXl(r), ...exX(r)]))];
      }
      case 'follow': {
        const pick = R.rows.filter((r) => r.k === 'follow');
        const head = ['เลขที่', 'รหัส', 'ชื่อ - สกุล', 'ชั้น', 'วันที่เยี่ยม', 'ความเสี่ยง / ปัญหาที่พบ', 'ปัญหาและความต้องการ'];
        const fl = (r) => (r.v.flags || []).map((k) => c.flagLabel(k)).join(', ');
        return [`<section class="rp-sec"><p>รวม ${pick.length.toLocaleString()} คน</p>${tbl(head, pick.map((r) => [...listRow(r), fmtDate(r.v.at), esc(fl(r)), esc(dt(r).problems || '')]))}</section>`,
          [head].concat(pick.map((r) => [...listXl(r), day(r.v.at), fl(r), dt(r).problems || '']))];
      }
      case 'family': case 'house': {
        const keys = f.rt === 'family' ? ['livesWith', 'members', 'income', 'guardianJob', 'relation', 'needs'] : ['houseType', 'ownership', 'environment', 'clean', 'safety', 'utilities', 'studySpace'];
        const L = Object.fromEntries(c.VD.labels), seen = R.rows.filter((r) => r.v && r.v.detail);
        const val = (r, k) => { const x = dt(r)[k]; return Array.isArray(x) ? x.join(', ') : x == null ? '' : String(x); };
        const sums = (f.rt === 'family' ? ['income', 'livesWith', 'needs'] : ['houseType', 'safety', 'utilities']).map((k) => `<h4>${esc(L[k])}</h4>${Charts.hbars(count(k === 'needs' ? seen.flatMap((r) => (dt(r).needs || []).map((n) => ({ n }))) : seen, (x) => k === 'needs' ? x.n : val(x, k)), { unit: 'คน' })}`).join('');
        const head = ['ชั้น', 'ชื่อ - สกุล', ...keys.map((k) => L[k])];
        return [`<section class="rp-sec"><h3>1. สรุป</h3><p>มีข้อมูลจากแบบเยี่ยมบ้าน ${seen.length.toLocaleString()} คน จากนักเรียน ${R.rows.length.toLocaleString()} คน (ข้อมูลจากการเยี่ยมบ้านครั้งล่าสุดในช่วงที่เลือก)</p>${sums}</section>
          <section class="rp-sec"><h3>2. รายบุคคล</h3>${tbl(head, seen.map((r) => [cls(r.s), name(r.s), ...keys.map((k) => esc(val(r, k)))]))}</section>`,
          [['ชั้น', 'รหัส', 'ชื่อ - สกุล', ...keys.map((k) => L[k])]].concat(seen.map((r) => [`ม.${r.s.grade}/${r.s.room}`, r.s.id, UI.fullName(r.s), ...keys.map((k) => val(r, k))]))];
      }
      case 'progress': {
        const byM = count(R.visits, (v) => day(v.at).slice(0, 7)).sort((a, b) => a.k.localeCompare(b.k)), byT = count(R.visits, (v) => v.by || 'ไม่ระบุ');
        const html = `<section class="rp-sec"><h3>1. รายเดือน</h3><p>บันทึกเยี่ยมบ้าน ${R.visits.length.toLocaleString()} ครั้ง</p>${Charts.hbars(byM.map((x) => ({ k: monLabel(x.k), v: x.v })), { unit: 'ครั้ง' })}
            ${tbl(['เดือน', 'จำนวนครั้ง'], byM.map((x) => [monLabel(x.k), x.v]), [1])}</section>
          <section class="rp-sec"><h3>2. รายครู</h3>${tbl(['ครูผู้เยี่ยม', 'จำนวนครั้ง'], byT.map((x) => [esc(x.k), x.v]), [1])}</section>`;
        return [html, [['ประเภท', 'รายการ', 'จำนวนครั้ง']].concat(byM.map((x) => ['เดือน', monLabel(x.k), x.v]), byT.map((x) => ['ครู', x.k, x.v]))];
      }
      case 'followres': {
        const ok = new Set(R.rows.map((r) => r.s.id)), list = R.fol.filter((x) => ok.has(x.studentId));
        const outc = count(list, (x) => OUT[x.outcome] || ''), head = ['วันที่', 'ชื่อ - สกุล', 'ชั้น', 'วิธีติดตาม', 'ผล', 'ปิดเรื่อง', 'สิ่งที่ทำ', 'ผู้บันทึก'];
        const S = (id) => Store.student(id) || { id, first: id, last: '', grade: '', room: '' };
        return [`<section class="rp-sec"><h3>1. สรุป</h3><p>บันทึกติดตามผล ${list.length.toLocaleString()} ครั้ง ปิดเรื่องแล้ว ${list.filter((x) => x.closed).length.toLocaleString()} ครั้ง</p>${Charts.hbars(outc, { unit: 'ครั้ง' })}</section>
          <section class="rp-sec"><h3>2. รายการ</h3>${tbl(head, list.map((x) => [fmtDate(x.at), name(S(x.studentId)), cls(S(x.studentId)), esc(METHOD[x.method] || x.method || ''), esc(OUT[x.outcome] || ''), x.closed ? 'ปิดแล้ว' : '', esc(x.note || ''), esc(x.by || '')]))}</section>`,
          [head].concat(list.map((x) => [day(x.at), UI.fullName(S(x.studentId)), `ม.${S(x.studentId).grade}/${S(x.studentId).room}`, METHOD[x.method] || x.method || '', OUT[x.outcome] || '', x.closed ? 'ปิดแล้ว' : '', x.note || '', x.by || '']))];
      }
    }
    return ['', []];
  }
  function sheet(f) {
    const R = build(f), [body] = content(f, R), t = TT[f.rt], secret = ['person', 'follow', 'family', 'house', 'followres'].includes(f.rt);
    const scope = [f.grade ? 'ม.' + f.grade + (f.room ? '/' + f.room : '') : 'ทุกระดับที่ดูแล', f.by ? 'ครูผู้เยี่ยม ' + f.by : '', f.st ? STL[f.st] : ''].filter(Boolean).join(' · ');
    return `<div class="rp ir">
      <div class="rp-head"><img src="img/logo.png" alt=""><div><b>โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</b><div>กลุ่มบริหารกิจการนักเรียน · ระบบดูแลช่วยเหลือนักเรียน</div></div>${secret ? '<span class="rp-secret">เอกสารลับ</span>' : ''}</div>
      <h2>${esc(t[1])}</h2>
      <p class="ir-sub">ปีการศึกษา ${esc(f.year)}${f.term ? ' ภาคเรียนที่ ' + esc(f.term) : ''} · ${esc(fmtDate(R.from))} – ${esc(fmtDate(R.to))} · ${esc(scope)}</p>
      ${body}
      <div class="rp-sign">${[[Store.user().name, 'ผู้รายงาน'], ['', 'หัวหน้าระดับชั้น'], ['', 'หัวหน้ากลุ่มบริหารกิจการนักเรียน']].map(([nm, r]) => `<div>ลงชื่อ ..........................................<br>( ${nm ? esc(nm) : '..........................................'} )<br>${esc(r)}</div>`).join('')}</div>
      ${secret ? '<p class="rp-foot">ข้อมูลส่วนบุคคล ใช้เพื่อการดูแลช่วยเหลือนักเรียนเท่านั้น (พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562)</p>' : ''}
      <p class="rp-foot">พิมพ์เมื่อ ${esc(new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }))} โดย ${esc(Store.user().name)} · ข้อมูลจากระบบ Student Life</p></div>`;
  }
  const fileName = (f) => `เยี่ยมบ้าน-${TT[f.rt][1]}-${f.year}${f.grade ? '-ม' + f.grade + (f.room ? '-' + f.room : '') : ''}`;
  async function excel(f) { const [, rows] = content(f, build(f)), X = await UI.loadXlsx(), wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), 'รายงาน'); X.writeFile(wb, fileName(f) + '.xlsx'); }
  function csv(f) { const [, rows] = content(f, build(f)); UI.download(fileName(f) + '.csv', rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n') ); }

  function html(q) {
    const f = filters(q), rs = rooms(), grades = [...new Set(rs.map((r) => r.grade))].sort((a, b) => a - b);
    const teachers = [...new Set((D().care.visits || []).map((v) => v.by).filter(Boolean))].sort();
    const studs = Store.activeStudents().filter((s) => rs.some((r) => r.grade === s.grade && r.room === s.room) && (!f.grade || String(s.grade) === f.grade) && (!f.room || String(s.room) === f.room)).sort((a, b) => a.grade - b.grade || a.room - b.room || (a.no || 99) - (b.no || 99));
    const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`;
    return `<div class="vr-wrap"><div class="card vr-types"><div class="card-head"><h3>${icon('files', 'i16')} ประเภทรายงาน</h3></div><div class="card-body">
        ${TYPES.map(([k, l, h, ic]) => `<button type="button" class="vr-type ${k === f.rt ? 'on' : ''}" data-vr-type="${k}" aria-pressed="${k === f.rt}">${icon(ic, 'i16')}<span><b>${esc(l)}</b><small>${esc(h)}</small></span></button>`).join('')}</div></div>
      <div class="card vr-main"><div class="card-head"><h3>${icon('filter', 'i16')} ตัวกรองรายงาน · ${esc(TT[f.rt][1])}</h3></div><div class="card-body">
        <form class="form-grid vr-form" data-vr-form>
          <div class="field"><label>ปีการศึกษา</label><input class="input" type="number" name="ry" min="2560" max="2600" value="${esc(f.year)}"></div>
          <div class="field"><label>ภาคเรียน</label><select class="select" name="rterm">${opt('', 'ทั้งปีการศึกษา', f.term)}${opt('1', 'ภาคเรียนที่ 1', f.term)}${opt('2', 'ภาคเรียนที่ 2', f.term)}</select></div>
          <div class="field"><label>ระดับชั้น</label><select class="select" name="rg">${opt('', 'ทุกระดับ', f.grade)}${grades.map((g) => opt(g, 'ม.' + g, f.grade)).join('')}</select></div>
          <div class="field"><label>ห้อง</label><select class="select" name="rr" ${f.grade ? '' : 'disabled'}>${opt('', 'ทุกห้อง', f.room)}${rs.filter((r) => String(r.grade) === f.grade).map((r) => opt(r.room, 'ม.' + r.grade + '/' + r.room, f.room)).join('')}</select></div>
          <div class="field"><label>ครูผู้เยี่ยม</label><select class="select" name="rby">${opt('', 'ทุกคน', f.by)}${teachers.map((t) => opt(t, t, f.by)).join('')}</select></div>
          <div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" name="rfrom" value="${esc(f.from)}"></div>
          <div class="field"><label>ถึงวันที่</label><input class="input" type="date" name="rto" value="${esc(f.to)}"></div>
          <div class="field"><label>สถานะการเยี่ยมบ้าน</label><select class="select" name="rst">${opt('', 'ทุกสถานะ', f.st)}${Object.entries(STL).map(([k, l]) => opt(k, l, f.st)).join('')}</select></div>
          ${f.rt === 'person' ? `<div class="field full"><label>นักเรียน <span class="req">*</span></label><select class="select" name="rsid">${opt('', '- เลือกนักเรียน -', f.sid)}${studs.map((s) => opt(s.id, s.id + ' ' + UI.fullName(s) + ` (ม.${s.grade}/${s.room})`, f.sid)).join('')}</select></div>` : ''}
        </form>
        <div class="vr-acts"><button type="button" class="btn primary" data-vr="print">${icon('printer', 'i16')}สร้างรายงาน / พิมพ์ A4</button>
          <button type="button" class="btn green" data-vr="xlsx">${icon('file-spreadsheet', 'i16')}Excel</button><button type="button" class="btn blue" data-vr="csv">${icon('download', 'i16')}CSV</button></div>
        <p class="muted small">พิมพ์ได้ทั้งเครื่องพิมพ์และ "บันทึกเป็น PDF" · รายงานใช้เฉพาะนักเรียนที่คุณดูแลและข้อมูลที่คุณเห็นอยู่แล้ว</p>
        <div class="rp-preview vr-prev" data-no-page>${sheet(f)}</div></div></div></div>`;
  }
  function bind(root, q) {
    const f0 = filters(q), form = root.querySelector('[data-vr-form]'); if (!form) return;
    const go = (patch) => { const f = { ...f0, ...patch }; location.hash = (Apps.hashOf('#/apps/care', { tab: 'vreport', rt: f.rt, ry: f.year, rterm: f.term, rg: f.grade, rr: f.grade ? f.room : '', rby: f.by, rfrom: f.from, rto: f.to, rst: f.st, rsid: f.sid })); };
    root.querySelectorAll('[data-vr-type]').forEach((b) => b.addEventListener('click', () => go({ rt: b.dataset.vrType })));
    form.addEventListener('change', (e) => { const v = Object.fromEntries(new FormData(form)); go({ year: v.ry || f0.year, term: v.rterm || '', grade: v.rg || '', room: e.target.name === 'rg' ? '' : (v.rr || ''), by: v.rby || '', from: v.rfrom || '', to: v.rto || '', st: v.rst || '', sid: v.rsid || '' }); });
    const need = () => { if (f0.rt === 'person' && !f0.sid) { toast('เลือกนักเรียนก่อน'); return false; } return true; };
    root.querySelector('[data-vr=print]').addEventListener('click', () => { if (need()) Apps.showReport({ title: TT[f0.rt][1], html: sheet(f0) }); });
    root.querySelector('[data-vr=xlsx]').addEventListener('click', () => { if (need()) excel(f0).catch((e) => toast('ส่งออกไม่สำเร็จ: ' + e.message)); });
    root.querySelector('[data-vr=csv]').addEventListener('click', () => { if (need()) csv(f0); });
    UI.hydratePhotos(root);
  }

  /* ---- คลังรูปภาพ (round 4, 11 Dec 2026): every home-visit photo of the rooms the person looks after, newest first ---- */
  const PAGE = 48;
  function photos(q) {
    const allowed = new Set(rooms().map((r) => r.grade * 100 + r.room)), g = /^\d$/.test(q.gg || '') ? q.gg : '', r = g && /^\d+$/.test(q.gr || '') ? q.gr : '';
    const from = /^\d{4}-\d\d-\d\d$/.test(q.gfrom || '') ? q.gfrom : '', to = /^\d{4}-\d\d-\d\d$/.test(q.gto || '') ? q.gto : '', t = String(q.gq || '').trim().toLowerCase();
    const out = [];
    (D().care.visits || []).forEach((v) => {
      const s = Store.student(v.studentId); if (!s || !allowed.has(s.grade * 100 + s.room)) return;
      if ((g && String(s.grade) !== g) || (r && String(s.room) !== r) || (from && day(v.at) < from) || (to && day(v.at) > to)) return;
      if (t && !(String(s.id).includes(t) || UI.fullName(s).toLowerCase().includes(t))) return;
      [v.photo, ...(v.photos || [])].filter(Boolean).forEach((p) => out.push({ p, v, s }));
    });
    return { list: out.sort((a, b) => String(b.v.at).localeCompare(String(a.v.at))), g, r, from, to, t: q.gq || '' };
  }
  function galleryHtml(q) {
    const F = photos(q), rs = rooms(), grades = [...new Set(rs.map((x) => x.grade))].sort((a, b) => a - b), n = Math.max(PAGE, Number(q.gn) || PAGE);
    const opt = (v, l, cur) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`;
    const shown = F.list.slice(0, n), students = new Set(F.list.map((x) => x.s.id)).size;
    return `<div class="card"><div class="card-head"><h3>${icon('images', 'i16')} คลังรูปภาพเยี่ยมบ้าน</h3><span class="muted small">${F.list.length.toLocaleString()} รูป · ${students.toLocaleString()} คน</span></div><div class="card-body">
      <form class="form-grid vg-form" data-vg-form>
        <div class="field"><label>ค้นหาชื่อ / รหัส</label><input class="input" type="search" name="gq" value="${esc(F.t)}" placeholder="พิมพ์แล้วกด Enter"></div>
        <div class="field"><label>ระดับชั้น</label><select class="select" name="gg">${opt('', 'ทุกระดับ', F.g)}${grades.map((x) => opt(x, 'ม.' + x, F.g)).join('')}</select></div>
        <div class="field"><label>ห้อง</label><select class="select" name="gr" ${F.g ? '' : 'disabled'}>${opt('', 'ทุกห้อง', F.r)}${rs.filter((x) => String(x.grade) === F.g).map((x) => opt(x.room, 'ม.' + x.grade + '/' + x.room, F.r)).join('')}</select></div>
        <div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" name="gfrom" value="${esc(F.from)}"></div>
        <div class="field"><label>ถึงวันที่</label><input class="input" type="date" name="gto" value="${esc(F.to)}"></div></form>
      ${shown.length ? `<div class="vg-grid">${shown.map((x, i) => `<figure class="vg-tile"><button type="button" class="vg-pic" data-vg-open="${i}" aria-label="${esc('ดูรูป ' + UI.fullName(x.s))}">${UI.picImg('visit-photos', x.p, `alt="${esc('รูปเยี่ยมบ้าน ' + UI.fullName(x.s))}" loading="lazy"`)}</button>
          <figcaption><button type="button" class="vg-name" data-action="home-detail" data-student="${esc(x.s.id)}">${esc(UI.fullName(x.s))}</button><span class="muted small">ม.${esc(x.s.grade)}/${esc(x.s.room)} · ${fmtDate(x.v.at)}</span></figcaption></figure>`).join('')}</div>
        ${F.list.length > n ? `<div class="vr-acts" style="justify-content:center"><button type="button" class="btn blue" data-vg-more>${icon('chevrons-down', 'i16')}ดูเพิ่มอีก ${Math.min(PAGE, F.list.length - n)} รูป</button></div>` : ''}`
        : UI.empty('ยังไม่มีรูปเยี่ยมบ้าน · แนบรูปได้ในขั้นที่ 6 ของแบบบันทึกเยี่ยมบ้าน', 'images')}</div></div>`;
  }
  function bindGallery(root, q) {
    const form = root.querySelector('[data-vg-form]'); if (!form) return;
    const F = photos(q), n = Math.max(PAGE, Number(q.gn) || PAGE);
    const go = (patch) => { const v = { ...Object.fromEntries(new FormData(form)), ...patch }; location.hash = Apps.hashOf('#/apps/care', { tab: 'vgallery', gq: v.gq, gg: v.gg, gr: v.gg ? v.gr : '', gfrom: v.gfrom, gto: v.gto, gn: v.gn && v.gn > PAGE ? v.gn : '' }); };
    form.addEventListener('change', (e) => { if (e.target.name !== 'gq') go(e.target.name === 'gg' ? { gr: '' } : {}); });
    form.addEventListener('submit', (e) => { e.preventDefault(); go({}); });
    form.gq.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go({}); } });
    const more = root.querySelector('[data-vg-more]'); if (more) more.addEventListener('click', () => go({ gn: n + PAGE }));
    root.querySelectorAll('[data-vg-open]').forEach((b) => b.addEventListener('click', () => {
      const x = F.list[Number(b.dataset.vgOpen)], img = b.querySelector('img'); if (!x || !img || !img.src) return;
      UI.dialog({ title: UI.fullName(x.s) + ' · ' + fmtDate(x.v.at), size: 'lg', footer: `<button type="button" class="btn primary" data-action="home-detail" data-student="${esc(x.s.id)}" data-close>ดูรายละเอียดนักเรียน</button><button type="button" class="btn ghost" data-close>ปิด</button>`,
        body: `<img class="photo-full" src="${esc(img.src)}" alt="${esc('รูปเยี่ยมบ้าน ' + UI.fullName(x.s))}"><p class="muted small" style="text-align:center">ม.${esc(x.s.grade)}/${esc(x.s.room)} · เยี่ยมโดย ${esc(x.v.by || '')}</p>` });
    }));
    UI.hydratePhotos(root);
  }
  window.VisitReport = { TYPES, html, bind, galleryHtml, bindGallery, photos, build, content, sheet, filters };
})();
