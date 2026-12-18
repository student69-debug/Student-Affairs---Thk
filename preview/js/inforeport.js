/* รายงานสารสนเทศ (user, 3 Dec 2026): a printable document, not a dashboard — choose period, scope and topics, get an A4
   report with tables, a summary sentence per topic and small bar charts as figures. Built only from data already in the
   browser (each person's rows are what RLS gave them); nothing new is fetched except discipline checks of the chosen dates.
   Access (user chose ข): admin, executive = whole school · grade_head = own grades · inspector = behaviour + leave topics. */
(function () {
  const { esc, fmtDate, icon, fullName, klass, scoreLevel } = UI;
  const D = () => Store.data;
  const day = (v) => (v ? new Date(v).toLocaleDateString('sv-SE') : ''); // local YYYY-MM-DD
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const n = (v) => Number(v || 0).toLocaleString();

  const TOPICS = [
    ['leave', 'การขออนุญาตออกนอกโรงเรียน (ตามสาเหตุ)', 'leave'],
    ['leaveTop', 'นักเรียนที่ขออนุญาตออกบ่อย', 'leave'],
    ['behRules', 'พฤติกรรมที่ถูกตัดคะแนนบ่อย', 'behavior'],
    ['behTop', 'นักเรียนที่ถูกตัดคะแนนบ่อย', 'behavior'],
    ['behRooms', 'คะแนนพฤติกรรมตามห้อง', 'behavior'],
    ['nurse', 'การใช้ห้องพยาบาล', 'nurse'],
    ['disc', 'ผลตรวจระเบียบวินัย', 'discipline'],
  ];
  const ROLES = ['admin', 'executive', 'grade_head', 'inspector'];
  const role = () => Store.user().role;
  const allowed = () => ROLES.includes(role());
  // topics this person may print: the app must be on; inspectors only behaviour + leave
  const topicsFor = () => TOPICS.filter(([, , app]) => Store.s.apps[app] !== false && Store.appOk(app) && (role() !== 'inspector' || app === 'behavior' || app === 'leave'));
  // grades this person may report on
  const grades = () => (role() === 'grade_head' ? Store.myGrades().map(Number).sort() : [1, 2, 3, 4, 5, 6]);

  function termRange() {
    const t = (Store.s.terms || {})[Store.termKey()];
    if (t && t.start && t.end) return [t.start, t.end];
    const now = new Date(); return [new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString('sv-SE'), now.toLocaleDateString('sv-SE')];
  }
  function opts(q) {
    const [ts, te] = termRange();
    const gs = grades();
    const grade = gs.includes(Number(q.grade)) ? Number(q.grade) : '';
    const room = grade && /^\d+$/.test(q.room || '') ? Number(q.room) : '';
    const ok = topicsFor().map((t) => t[0]);
    const want = q.t ? String(q.t).split(',').filter((k) => ok.includes(k)) : ok;
    const from = /^\d{4}-\d{2}-\d{2}$/.test(q.from || '') ? q.from : ts, to = /^\d{4}-\d{2}-\d{2}$/.test(q.to || '') ? q.to : te;
    return { from, to: to < from ? from : to, grade, room, topics: want, grades: gs };
  }
  // a student counts when their current class is inside the chosen scope
  function inScope(o) {
    const byId = new Map((D().students || []).map((s) => [s.id, s]));
    return (sid) => { const s = byId.get(sid); return !!s && o.grades.includes(Number(s.grade)) && (!o.grade || Number(s.grade) === o.grade) && (!o.room || Number(s.room) === o.room); };
  }
  const inRange = (o) => (d) => !!d && d >= o.from && d <= o.to;
  const stu = (sid) => Store.student(sid);
  const tbl = (head, rows, cls = '') => `<table class="rp-tbl ${cls}"><thead><tr>${head.map((h) => `<th${/^#|^จำนวน|^ร้อยละ|^คะแนน|^ครั้ง|^คน|^รวม|^เฉลี่ย|^ไม่ผ่าน|^อนุญาต|^ไม่อนุญาต|^รอ|^เฝ้า|^เสี่ยง|^กลับ|^ส่ง/.test(h) ? ' class="num"' : /^ระดับชั้น$|^ชั้น|^ระดับ$/.test(h) ? ' class="sh"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.join('') : `<tr><td colspan="${head.length}" class="muted">ไม่มีข้อมูลในช่วงนี้</td></tr>`}</tbody></table>`;
  const tr = (cells) => `<tr>${cells.map((c) => (typeof c === 'number' ? `<td class="num">${n(c)}</td>` : `<td>${c}</td>`)).join('')}</tr>`;
  const fig = (title, body) => `<figure class="rp-fig"><figcaption>${esc(title)}</figcaption>${body}</figure>`;
  const bars = (items, unit) => Charts.hbars(items.slice(0, 10), { unit });
  const count = (list, key) => { const m = new Map(); list.forEach((x) => { const k = key(x); if (k) m.set(k, (m.get(k) || 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]); };

  /* ---- topics: each returns { secret, html } ---- */
  const T = {
    leave(o, ok, rng) {
      const R = LeaveApp.REASONS;
      const list = (D().leave || []).filter((x) => x.status !== 'cancelled' && ok(x.studentId) && rng(x.leaveDate));
      const appr = (x) => ['approved', 'out', 'returned'].includes(x.status);
      const by = count(list, (x) => x.reason || 'other');
      const kids = new Set(list.map((x) => x.studentId)).size;
      const a = list.filter(appr).length, r = list.filter((x) => x.status === 'rejected').length;
      const top = by[0];
      const gs = o.grade ? [o.grade] : o.grades;
      return { html: `<p>ในช่วงนี้มีคำขออนุญาตออกนอกโรงเรียน <b>${n(list.length)}</b> ครั้ง จากนักเรียน <b>${n(kids)}</b> คน${top ? ` สาเหตุที่พบมากที่สุดคือ <b>${esc(R[top[0]] || top[0])}</b> ${n(top[1])} ครั้ง (ร้อยละ ${pct(top[1], list.length)})` : ''} · อนุญาต ${n(a)} ครั้ง ไม่อนุญาต ${n(r)} ครั้ง รอดำเนินการ ${n(list.length - a - r)} ครั้ง</p>
        ${list.length ? fig('ภาพที่ · จำนวนคำขอตามสาเหตุ', bars(by.map(([k, v]) => ({ k: R[k] || k, v })), 'ครั้ง')) : ''}
        <h4>ตารางที่ · จำนวนคำขอตามสาเหตุ</h4>${tbl(['สาเหตุ', 'จำนวน (ครั้ง)', 'ร้อยละ'], by.map(([k, v]) => tr([esc(R[k] || k), v, pct(v, list.length)])).concat(list.length ? [`<tr class="rp-sum"><td>รวม</td><td class="num">${n(list.length)}</td><td class="num">100</td></tr>`] : []))}
        <h4>ตารางที่ · ผลการพิจารณาตามระดับชั้น</h4>${tbl(['ระดับชั้น', 'จำนวน (ครั้ง)', 'อนุญาต', 'ไม่อนุญาต', 'รอดำเนินการ'], gs.map((g) => {
          const l = list.filter((x) => Number((stu(x.studentId) || {}).grade) === g); if (!l.length) return '';
          const ga = l.filter(appr).length, gr = l.filter((x) => x.status === 'rejected').length;
          return tr(['ม.' + g, l.length, ga, gr, l.length - ga - gr]); }).filter(Boolean))}` };
    },
    leaveTop(o, ok, rng) {
      const R = LeaveApp.REASONS;
      const list = (D().leave || []).filter((x) => x.status !== 'cancelled' && ok(x.studentId) && rng(x.leaveDate));
      const per = count(list, (x) => x.studentId).slice(0, 20);
      return { secret: per.length > 0, html: `<p>นักเรียนที่ยื่นคำขอออกนอกโรงเรียนมากที่สุด ${n(per.length)} อันดับแรก (นับทุกคำขอที่ไม่ได้ยกเลิก)</p>
        ${tbl(['#', 'ชื่อ – นามสกุล', 'ชั้น', 'จำนวน (ครั้ง)', 'สาเหตุหลัก'], per.map(([sid, v], i) => {
          const s = stu(sid), main = count(list.filter((x) => x.studentId === sid), (x) => x.reason || 'other')[0];
          return tr([i + 1, esc(fullName(s)), s ? klass(s) : '', v, esc(main ? R[main[0]] || main[0] : '')]); }))}` };
    },
    behRules(o, ok, rng) {
      const list = (D().records || []).filter((x) => Number(x.points) < 0 && ok(x.studentId) && rng(day(x.at)));
      const rules = new Map((D().rules || []).map((r) => [r.id, r]));
      const key = (x) => x.ruleId || x.title;
      const by = count(list, key).slice(0, 15);
      const label = (k) => { const r = rules.get(k); return r ? `${r.code ? r.code + ' ' : ''}${r.title}` : (list.find((x) => key(x) === k) || {}).title || k; };
      const kids = new Set(list.map((x) => x.studentId)).size, pts = list.reduce((a, x) => a + Math.abs(Number(x.points) || 0), 0);
      return { html: `<p>ในช่วงนี้มีการตัดคะแนนพฤติกรรม <b>${n(list.length)}</b> ครั้ง นักเรียน <b>${n(kids)}</b> คน รวม <b>${n(pts)}</b> คะแนน${by[0] ? ` พฤติกรรมที่พบบ่อยที่สุดคือ <b>${esc(label(by[0][0]))}</b> ${n(by[0][1])} ครั้ง` : ''}</p>
        ${list.length ? fig('ภาพที่ · พฤติกรรมที่ถูกตัดคะแนนบ่อย 10 อันดับ', bars(by.map(([k, v]) => ({ k: label(k), v })), 'ครั้ง')) : ''}
        <h4>ตารางที่ · พฤติกรรมที่ถูกตัดคะแนนบ่อย</h4>${tbl(['#', 'พฤติกรรม (ข้อระเบียบ)', 'จำนวน (ครั้ง)', 'คน', 'รวมคะแนนที่ตัด'], by.map(([k, v], i) => {
          const l = list.filter((x) => key(x) === k);
          return tr([i + 1, esc(label(k)), v, new Set(l.map((x) => x.studentId)).size, l.reduce((a, x) => a + Math.abs(Number(x.points) || 0), 0)]); }))}` };
    },
    behTop(o, ok, rng) {
      const B = Apps.get('behavior');
      const list = (D().records || []).filter((x) => Number(x.points) < 0 && ok(x.studentId) && rng(day(x.at)));
      const per = count(list, (x) => x.studentId).slice(0, 20);
      return { secret: per.length > 0, html: `<p>นักเรียนที่ถูกตัดคะแนนบ่อยที่สุด ${n(per.length)} อันดับแรก · คะแนนคงเหลือเป็นคะแนนภาคเรียนปัจจุบัน</p>
        ${tbl(['#', 'ชื่อ – นามสกุล', 'ชั้น', 'ครั้ง', 'คะแนนที่ถูกตัด', 'คะแนนคงเหลือ', 'ระดับ'], per.map(([sid, v], i) => {
          const s = stu(sid), sc = B.score(sid), lv = scoreLevel(sc);
          return tr([i + 1, esc(fullName(s)), s ? klass(s) : '', v, list.filter((x) => x.studentId === sid).reduce((a, x) => a + Math.abs(Number(x.points) || 0), 0), sc, esc(lv.label)]); }))}` };
    },
    behRooms(o, ok) {
      const B = Apps.get('behavior');
      const st = (D().students || []).filter((s) => s.status === 'studying' && ok(s.id));
      const rooms = count(st, (s) => klass(s)).map(([k]) => k).sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
      let w = 0, h = 0;
      const rows = rooms.map((k) => { const l = st.filter((s) => klass(s) === k), sc = l.map((s) => B.score(s.id));
        const lw = sc.filter((x) => scoreLevel(x).key === 'watch').length, lh = sc.filter((x) => scoreLevel(x).key === 'high').length; w += lw; h += lh;
        return tr([k, l.length, Math.round(sc.reduce((a, b) => a + b, 0) / (sc.length || 1)), lw, lh]); });
      return { html: `<p>คะแนนพฤติกรรมภาคเรียน ${esc(Store.termKey())} (คะแนน ณ วันที่พิมพ์ ไม่ขึ้นกับช่วงวันที่) นักเรียน <b>${n(st.length)}</b> คน เฝ้าระวัง <b>${n(w)}</b> คน เสี่ยงสูง <b>${n(h)}</b> คน</p>
        ${tbl(['ชั้น / ห้อง', 'จำนวน (คน)', 'คะแนนเฉลี่ย', 'เฝ้าระวัง', 'เสี่ยงสูง'], rows)}` };
    },
    nurse(o, ok, rng) {
      const N = NurseApp;
      const list = (D().nurse || []).filter((x) => ok(x.studentId) && rng(day(x.at)));
      const by = count(list, (x) => x.symptomGroup || 'other'), out = count(list, (x) => x.outcome || 'other');
      const kids = new Set(list.map((x) => x.studentId)).size;
      const home = list.filter((x) => x.outcome === 'home').length, hosp = list.filter((x) => x.outcome === 'hospital').length;
      return { html: `<p>ในช่วงนี้มีนักเรียนใช้ห้องพยาบาล <b>${n(list.length)}</b> ครั้ง (<b>${n(kids)}</b> คน)${by[0] ? ` อาการที่พบมากที่สุดคือ <b>${esc(N.GROUPS[by[0][0]] || by[0][0])}</b> ${n(by[0][1])} ครั้ง` : ''} · ผู้ปกครองรับกลับบ้าน ${n(home)} ครั้ง ส่งโรงพยาบาล ${n(hosp)} ครั้ง</p>
        ${list.length ? fig('ภาพที่ · จำนวนครั้งตามอาการ', bars(by.map(([k, v]) => ({ k: N.GROUPS[k] || k, v })), 'ครั้ง')) : ''}
        <h4>ตารางที่ · จำนวนครั้งตามอาการ</h4>${tbl(['อาการ', 'จำนวน (ครั้ง)', 'ร้อยละ'], by.map(([k, v]) => tr([esc(N.GROUPS[k] || k), v, pct(v, list.length)])))}
        <h4>ตารางที่ · ผลการดูแล</h4>${tbl(['ผลการดูแล', 'จำนวน (ครั้ง)', 'ร้อยละ'], out.map(([k, v]) => tr([esc((N.OUTCOMES[k] || N.OUTCOMES.other)[0]), v, pct(v, list.length)])))}` };
    },
    disc(o, ok, rng) {
      const TP = new Map(DisciplineApp.TOPICS);
      const checks = (D().discipline || []).filter((c) => c.status !== 'draft' && rng(c.day) && o.grades.includes(Number(c.grade)) && (!o.grade || Number(c.grade) === o.grade) && (!o.room || Number(c.room) === o.room));
      const fails = checks.flatMap((c) => (c.results || []).flatMap((r) => Object.entries(r.r || {}).filter(([, v]) => v === 'fail').map(([t]) => ({ t, g: Number(c.grade), sid: r.student_id }))));
      const by = count(fails, (f) => f.t);
      const gs = o.grade ? [o.grade] : o.grades;
      return { html: `<p>ในช่วงนี้มีการตรวจระเบียบวินัย <b>${n(checks.length)}</b> ครั้ง (ห้อง × วัน) พบไม่ผ่าน <b>${n(fails.length)}</b> รายการ จากนักเรียน <b>${n(new Set(fails.map((f) => f.sid)).size)}</b> คน${by[0] ? ` หัวข้อที่ไม่ผ่านมากที่สุดคือ <b>${esc(TP.get(by[0][0]) || by[0][0])}</b> ${n(by[0][1])} รายการ` : ''}</p>
        ${fails.length ? fig('ภาพที่ · หัวข้อที่ไม่ผ่าน', bars(by.map(([k, v]) => ({ k: TP.get(k) || k, v })), 'รายการ')) : ''}
        <h4>ตารางที่ · หัวข้อที่ไม่ผ่านตามระดับชั้น</h4>${tbl(['หัวข้อ', ...gs.map((g) => 'ม.' + g), 'รวม'], [...TP.keys()].map((t) => {
          const l = fails.filter((f) => f.t === t); if (!l.length) return '';
          return tr([esc(TP.get(t)), ...gs.map((g) => l.filter((f) => f.g === g).length), l.length]); }).filter(Boolean))}` };
    },
  };

  function doc(o) {
    const ok = inScope(o), rng = inRange(o);
    const parts = o.topics.map((k) => ({ k, label: TOPICS.find((t) => t[0] === k)[1], ...T[k](o, ok, rng) }));
    const secret = parts.some((p) => p.secret);
    const scope = o.room ? `ชั้น ม.${o.grade}/${o.room}` : o.grade ? `ระดับชั้น ม.${o.grade}` : role() === 'grade_head' ? `ระดับชั้น ${o.grades.map((g) => 'ม.' + g).join(', ')}` : 'ทั้งโรงเรียน';
    let fi = 0, ti = 0; // number the figures and tables in reading order
    const body = parts.map((p, i) => `<section class="rp-sec"><h3>${i + 1}. ${esc(p.label)}</h3>${p.html}</section>`).join('')
      .replace(/ภาพที่ ·/g, () => `ภาพที่ ${++fi}`).replace(/ตารางที่ ·/g, () => `ตารางที่ ${++ti}`);
    return `<div class="rp ir">
      <div class="rp-head"><img src="img/logo.png" alt=""><div><b>โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</b><div>กลุ่มบริหารกิจการนักเรียน</div></div>${secret ? '<span class="rp-secret">เอกสารลับ</span>' : ''}</div>
      <h2>รายงานสารสนเทศ กลุ่มบริหารกิจการนักเรียน</h2>
      <p class="ir-sub">${esc(scope)} · ระหว่างวันที่ ${fmtDate(o.from)} ถึง ${fmtDate(o.to)} · ภาคเรียนที่ ${esc(Store.termKey())}</p>
      ${parts.length ? body : '<p class="muted">ยังไม่ได้เลือกหัวข้อ</p>'}
      <div class="rp-sign">${[[Store.user().name, 'ผู้รายงาน'], ['', 'หัวหน้ากลุ่มบริหารกิจการนักเรียน'], ['', 'ผู้อำนวยการโรงเรียน']].map(([nm, r]) => `<div>ลงชื่อ ..........................................<br>( ${nm ? esc(nm) : '..........................................'} )<br>${esc(r)}</div>`).join('')}</div>
      <p class="rp-foot">พิมพ์เมื่อ ${fmtDate(new Date().toISOString(), true)} โดย ${esc(Store.user().name)} · ข้อมูลจากระบบ Student Life ตามสิทธิ์ของผู้พิมพ์${secret ? ' · มีข้อมูลส่วนบุคคลของนักเรียน ใช้ภายในโรงเรียนเท่านั้น (PDPA)' : ''}</p>
    </div>`;
  }

  const hashOf = (o, patch = {}) => { const v = { ...o, ...patch }; const p = new URLSearchParams({ tab: 'info', from: v.from, to: v.to });
    if (v.grade) p.set('grade', v.grade); if (v.room) p.set('room', v.room); p.set('t', v.topics.join(',') || '-'); return '#/reports?' + p; };

  function page(q) {
    if (!allowed()) return { title: 'รายงานสารสนเทศ', html: `<div class="card">${UI.empty('หน้านี้สำหรับผู้ดูแลระบบ ผู้บริหาร หัวหน้าระดับ และสารวัตรนักเรียน', 'lock')}</div>` };
    const o = opts(q);
    if (!o.grades.length) return { title: 'รายงานสารสนเทศ', html: `<div class="card">${UI.empty('บัญชีของคุณยังไม่ได้กำหนดระดับชั้นที่ดูแล · แจ้งผู้ดูแลระบบ', 'lock')}</div>` };
    const avail = topicsFor();
    const rooms = o.grade ? [...new Set((D().students || []).filter((s) => s.status === 'studying' && Number(s.grade) === o.grade).map((s) => Number(s.room)))].sort((a, b) => a - b) : [];
    const [ts, te] = termRange(), now = new Date();
    const m0 = new Date(now.getFullYear(), now.getMonth(), 1).toLocaleDateString('sv-SE'), today = now.toLocaleDateString('sv-SE');
    const controls = `<div class="card ir-ctl no-print"><div class="card-body">
      <div class="ir-row"><div class="field"><label>ตั้งแต่วันที่</label><input type="date" class="input" id="ir-from" value="${esc(o.from)}"></div>
        <div class="field"><label>ถึงวันที่</label><input type="date" class="input" id="ir-to" value="${esc(o.to)}"></div>
        <div class="field ir-quick"><label>ช่วงด่วน</label><div><a class="btn sm ${o.from === ts && o.to === te ? 'primary' : 'ghost'}" href="${hashOf(o, { from: ts, to: te })}">ภาคเรียนนี้</a> <a class="btn sm ${o.from === m0 && o.to === today ? 'primary' : 'ghost'}" href="${hashOf(o, { from: m0, to: today })}">เดือนนี้</a></div></div>
        <div class="field"><label>ระดับชั้น</label><select class="select" id="ir-grade"><option value="">${role() === 'grade_head' ? 'ทุกระดับที่ดูแล' : 'ทั้งโรงเรียน'}</option>${o.grades.map((g) => `<option value="${g}"${g === o.grade ? ' selected' : ''}>ม.${g}</option>`).join('')}</select></div>
        <div class="field"><label>ห้อง</label><select class="select" id="ir-room"${o.grade ? '' : ' disabled'}><option value="">ทุกห้อง</option>${rooms.map((r) => `<option value="${r}"${r === o.room ? ' selected' : ''}>${r}</option>`).join('')}</select></div></div>
      <div class="field"><label>หัวข้อในรายงาน</label><div class="ir-topics">${avail.map(([k, l]) => `<label class="check"><input type="checkbox" data-ir-t="${k}"${o.topics.includes(k) ? ' checked' : ''}> ${esc(l)}</label>`).join('')}</div></div>
      <div class="actions"><button class="btn primary" data-action="ir-print">${icon('printer')}พิมพ์ / บันทึกเป็น PDF</button><span class="muted small">แสดงเฉพาะข้อมูลที่บัญชีของคุณเห็นได้ · ตัวอย่างเอกสารอยู่ด้านล่าง</span></div>
    </div></div>`;
    return { title: 'รายงานสารสนเทศ', html: controls + `<div class="rp-preview ir-paper" id="ir-doc">${doc(o)}</div>`,
      after() {
        const go = () => {
          const v = (id) => document.getElementById(id).value;
          const t = [...document.querySelectorAll('[data-ir-t]')].filter((x) => x.checked).map((x) => x.dataset.irT);
          App.setRoute(hashOf({ ...o, from: v('ir-from') || o.from, to: v('ir-to') || o.to, grade: Number(v('ir-grade')) || '', room: Number(v('ir-room')) || '', topics: t }));
          App.render();
        };
        ['ir-from', 'ir-to', 'ir-grade', 'ir-room'].forEach((id) => document.getElementById(id).addEventListener('change', (e) => { if (id === 'ir-grade') document.getElementById('ir-room').value = ''; go(); }));
        document.querySelectorAll('[data-ir-t]').forEach((x) => x.addEventListener('change', go));
      } };
  }
  // discipline checks outside this month load first (main.js render waits)
  function need(q) {
    if (!allowed() || !window.DisciplineApp || !Store.loaded.has('discipline') || (Store.isAdmin() && q.tab === 'room')) return null;
    const o = opts(q);
    return o.topics.includes('disc') ? Store.ensureDiscipline(`r:${o.from}:${o.to}`, o.from, o.to) : null;
  }
  function print() { const el = document.getElementById('ir-doc'); if (el) Apps.printHtml(el.innerHTML); }

  window.InfoReport = { page, need, print, allowed, doc, opts, TOPICS };
})();
