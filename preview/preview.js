// Preview site (เว็บทดลอง, 18 Dec 2026): role picker + sample data, loaded right after fake.js (before store.js).
// The role lives in sessionStorage 'pv-role' (this tab only); no role = the picker instead of the sign-in page.
(function () {
  const ROLES = [
    ['admin', 'ผู้ดูแลระบบ', 'เห็นทุกเมนู ทุกระดับชั้น', 'shield-check'],
    ['teacher', 'ครูที่ปรึกษา', 'เห็นเฉพาะห้องที่ปรึกษา', 'user'],
    ['grade_head', 'หัวหน้าระดับ', 'ดูทุกระดับ แก้ได้ระดับของตัวเอง', 'users'],
    ['nurse', 'ครูห้องพยาบาล', 'บันทึกห้องพยาบาลให้นักเรียนทุกห้อง', 'bed'],
    ['counsel', 'ครูศูนย์ให้คำปรึกษาฯ', 'ครูที่ปรึกษา ม.1 ที่ผู้ดูแลเลือกให้ดูแล ม.3', 'messages-square'],
    ['parent', 'นักเรียน / ผู้ปกครอง', 'หน้านักเรียนบนมือถือ', 'smartphone'],
  ];
  const want = new URLSearchParams(location.search).get('pv'); // a link straight into one role: ?pv=teacher
  if (want && ROLES.some((r) => r[0] === want)) sessionStorage.setItem('pv-role', want);
  const role = sessionStorage.getItem('pv-role');
  const NAME = { admin: 'ครูผู้ดูแล ทดลองระบบ', teacher: 'ครูที่ปรึกษา ทดลองระบบ', grade_head: 'หัวหน้าระดับ ทดลองระบบ', counsel: 'ครูศูนย์ให้คำปรึกษา ทดลองระบบ', nurse: 'ครูห้องพยาบาล ทดลองระบบ', parent: 'ด.ช.อนุชา คงดี' };
  const settingsRow = { id: 1, year: 2569, term: 2, base_score: 100, warn_below: 81, alert_below: 60, school_loc: { lat: 14.07, lng: 100.61 },
    apps: { care: true, counsel: true, behavior: true, drugs: true, nurse: true, leave: true, discipline: true, cctv: true, lost: true, poll: true, flag: true, cert: true },
    parent_view: {}, restore_roles: {}, terms: { '1/2569': { start: '2026-05-16', end: '2026-10-31' }, '2/2569': { start: '2026-11-01', end: '2027-05-15' } } };
  const child = { id: '69101', prefix: 'ด.ช.', first: 'อนุชา', last: 'คงดี', grade: 1, room: 1, no: 1, advisor: 'ครูประยุทธ ศรีวงศ์', score: 92, baseScore: 100, term: '2/2569',
    behavior: [{ id: 'b1', at: '2026-12-01T03:00:00Z', title: 'ช่วยงานโรงเรียน', points: 2 }, { id: 'b2', at: '2026-12-05T03:00:00Z', title: 'มาสาย', points: -10 }], counsel: [], health: [], visits: [], screening: null };
  window.PREVIEW_READ = (name) => {
    if (name === 'rpc:flag_delegations') return { can: role === 'admin', people: [{ id: 'p1', n: 'นายหัวหน้ากลุ่ม ตัวอย่าง' }], list: [] };
    if (name === 'profiles' && role) return [{ id: 'u1', name: NAME[role], email: 'preview@example.com', role: role === 'counsel' || role === 'nurse' ? 'teacher' : role,
      app_access: role === 'counsel' ? { counsel_staff: true, counsel_grades: [3] } : role === 'nurse' ? { nurse_staff: true } : {}, staff_status: 'active' }];
    if (name === 'app_settings') return settingsRow;
    // กิจการพิเศษ / ของขวัญ: the made-up admin is a receiver; three made-up filings
    if (name === 'rpc:gift_me') return { dept: role === 'admin' ? 'สนับสนุน' : 'คณิตศาสตร์', staff: role === 'admin', day: new Date().toISOString().slice(0, 10) };
    if (name === 'gift_sends') return [['ครูทดลอง หนึ่ง', 'คณิตศาสตร์', 'submitted', [['ขนมปี๊บ', 3], ['ตุ๊กตา', 2]]], ['ครูทดลอง สอง', 'ภาษาไทย', 'received', [['สมุดระบายสี', 20], ['ดินสอสี', 20], ['ลูกอม', 5]]],
      ['ครูผู้ดูแล ทดลองระบบ', 'สนับสนุน', 'submitted', [['ของเล่น', 4]]]].map(([n, d, st, it], i) => ({ id: 'g' + i, year: 2569, day: new Date().toISOString().slice(0, 10), by_user: i === 2 ? 'u1' : 'x' + i,
      by_name: n, dept: d, items: it.map(([a, q]) => ({ name: a, qty: q })), photos: ['g' + i + '/gift-a.jpg'], status: st, received_name: st === 'received' ? 'ครูกิจการพิเศษ ทดลอง' : null, received_at: st === 'received' ? new Date().toISOString() : null }));
    // ห้องพยาบาล: students resting now + paid accident insurance (made-up, from the sample students)
    if (name === 'rpc:nurse_now' && window.Store && Store.directory) return Store.directory.filter((s) => s.status === 'studying').slice(0, 3)
      .map((s, i) => ({ id: 'nn' + i, student_id: s.id, at: new Date(Date.now() - (i + 1) * 25 * 6e4).toISOString(), period: String(i + 2), by_name: NAME.nurse }));
    if (name === 'student_insurance' && window.Store && Store.directory) return Store.directory.filter((s, i) => i % 4)
      .map((s) => ({ student_id: s.id, year: 2569, insurer: 'บริษัทประกันตัวอย่าง', source: 'file', by_name: 'ระบบ', updated_at: '2026-11-27T03:00:00Z' }));
    if (name === 'rpc:student_online_now') return { total: 0, grades: {} };
    if (name === 'rpc:parent_bundle') return { _err: {}, view: { enabled: true, students: [child] }, leaves: [], nurse: [], pk04: [], inquiries: [],
      lost: { me: '69101', mine: [], gallery: [] }, polls: [], seen: null, home_pin: { grades: [1], care: true, school: { lat: 14.07, lng: 100.6 }, pins: [] }, apps: null,
      cert: { me: [{ id: '69101', father: 'นายสมชาย คงดี', mother: 'นางสมศรี คงดี', phone: '081-234-5678' }], list: [] } };
    return undefined;
  };
  const NUDGE = 'โหมดทดลอง · ข้อมูลสมมติ · กดบันทึกแล้วไม่บันทึกจริง';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const css = () => { const st = document.createElement('style'); st.textContent = `
    .pv-banner{background:#b45309;color:#fff;font:600 13px/1.5 Sarabun,sans-serif;padding:3px 10px;text-align:center}[data-push-slot]{display:none!important}
    .pv-pick{max-width:560px;margin:40px auto;padding:24px}.pv-pick h2{margin:0 0 6px}.pv-pick .t{font-weight:600;margin:16px 0 8px}
    .pv-roles{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:10px}
    .pv-role{display:grid;grid-template-columns:28px 1fr;gap:2px 10px;align-items:center;text-align:left;min-height:64px;padding:12px;border:1px solid #d6dbe6;border-radius:12px;background:#fff;cursor:pointer;font:inherit}
    .pv-role:hover,.pv-role:focus-visible{border-color:#111770;outline:2px solid #111770}.pv-role svg{grid-row:span 2;color:#111770}.pv-role span{color:#64707e;font-size:14px}`;
    document.head.appendChild(st); };
  const banner = () => { css(); const b = document.createElement('div'); b.className = 'pv-banner'; b.textContent = NUDGE; document.body.prepend(b); };
  const picker = (g) => {
    g.innerHTML = `<div class="card pv-pick"><h2>เว็บทดลอง Student Life</h2>
      <p class="muted">ลองใช้เวอร์ชันใหม่ก่อนขึ้นใช้จริง · ข้อมูลนักเรียนเป็นชื่อสมมติทั้งหมด · กดบันทึกแล้วไม่บันทึกจริง ไม่กระทบเว็บจริง</p>
      <p class="t">เข้าใช้งานเป็น</p>
      <div class="pv-roles">${ROLES.map(([k, t, s, ic]) => `<button class="pv-role" data-pv="${k}"><i data-lucide="${ic}"></i><b>${t}</b><span>${s}</span></button>`).join('')}</div>
      <p class="muted small">เวอร์ชัน ${(document.querySelector('script[src*="js/store.js"]') || { src: '' }).src.split('v=')[1] || ''}</p></div>`;
    g.querySelectorAll('[data-pv]').forEach((b) => b.addEventListener('click', () => { sessionStorage.setItem('pv-role', b.dataset.pv); location.hash = '#/'; location.reload(); }));
    if (window.lucide) lucide.createIcons();
  };
  // sample students / records (tests/seed.js), set up for the chosen role
  const fill = async () => {
    const D = Store.data, seed = window.buildSampleData();
    for (const [k, v] of Object.entries(seed)) {
      if (k === 'settings' || k === 'version') continue;
      if (v && typeof v === 'object' && !Array.isArray(v) && D[k] && typeof D[k] === 'object' && !Array.isArray(D[k])) Object.assign(D[k], v); else D[k] = v;
    }
    const s0 = D.students.find((s) => s.status === 'studying') || D.students[0];
    D.teacherRooms = role === 'admin' ? [] : [{ userId: 'u1', grade: s0.grade, room: s0.room }];
    D.teacherGrades = role === 'grade_head' ? [{ userId: 'u1', grade: s0.grade }] : [];
    const all = D.students;
    if (role === 'teacher' || role === 'counsel' || role === 'nurse') D.students = all.filter((s) => s.grade === s0.grade && s.room === s0.room);
    D.students.forEach((s) => { s.mine = true; });
    Store.directory = D.students;
    if (role === 'nurse') { // a nurse-room teacher gets every student's name and records visits for anyone
      Store.directory = all;
      const pick = all.filter((s) => s.status === 'studying'), ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
      const G = ['fever', 'headache', 'stomach', 'injury', 'period', 'faint'], O = ['class', 'resting', 'home', 'class', 'hospital', 'class'];
      D.nurse = pick.filter((s, i) => i % 2 === 0).slice(0, 6).map((s, i) => ({ id: 'nv' + i, studentId: s.id, at: ago(i * 20 + 2), outAt: O[i] === 'resting' ? null : ago(i * 20 + 1),
        term: '2/2569', period: String(1 + (i % 7)), symptomGroup: G[i], symptom: 'อาการสมมติ ' + (i + 1), temp: 36.5 + (i % 3) * 0.6, care: 'นอนพัก ประคบเย็น', medicine: i % 2 ? 'พาราเซตามอล' : '',
        outcome: O[i], parentNotified: O[i] === 'home' || O[i] === 'hospital', note: '', by: NAME.nurse, outBy: O[i] === 'resting' ? '' : NAME.nurse, byUser: 'u1', updatedAt: ago(1),
        vitals: [], followAt: null, followFor: '', followStatus: null, ackBy: null, ackName: null, ackAt: null, ackSign: null, ackPhoto: null }));
    }
    if (role === 'counsel') { // every name (students_list gives a centre teacher all names); cases only in the ticked ม.3
      Store.directory = all;
      const pick = all.filter((s) => s.status === 'studying' && s.grade === 3), day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
      D.cases = pick.filter((s, i) => i % 3 === 0).slice(0, 5).map((s, i) => ({ id: 'pc' + i, studentId: s.id, openDate: day(-20 + i * 3), types: [['K1', 'K2', 'K3', 'K1', 'K2'][i]],
        severity: ['ปลอดภัย', 'เฝ้าระวัง', 'ควรพบผู้เชี่ยวชาญ', 'เฝ้าระวัง', 'ปลอดภัย'][i], plan: i === 4 ? 'ยุติให้คำปรึกษา' : 'นัดหมายครั้งถัดไป',
        nextAppt: i === 4 ? '' : day(i - 1), nextTime: '10:00', owner: 'preview@example.com', consent: [], updatedAt: new Date().toISOString(), apptStatus: 'scheduled', apptAfter: 1,
        sessions: [{ no: 1, date: day(-20 + i * 3), notes: ['พูดคุยสร้างสัมพันธภาพ (ข้อความสมมติ)', '', '', ''], check: [] }] }));
    }
    if (role === 'admin') D.users = D.users.concat([ // made-up centre teachers for ศูนย์ให้คำปรึกษาฯ → สิทธิ์การเข้าถึง
      { id: 'ct1', name: 'ครูศูนย์ทดลอง หนึ่ง', email: 'ct1@example.com', role: 'teacher', apps: { counsel_staff: true, counsel_grades: [1, 2] } },
      { id: 'ct2', name: 'ครูศูนย์ทดลอง สอง', email: 'ct2@example.com', role: 'teacher', apps: { counsel_staff: true, counsel_grades: [4] } },
      { id: 'ct3', name: 'ครูศูนย์ทดลอง สาม', email: 'ct3@example.com', role: 'teacher', apps: { counsel_staff: true } },
      { id: 'ct4', name: 'ครูทดลอง สี่', email: 'ct4@example.com', role: 'teacher', apps: {} }]);
    if (!D.users.some((u) => u.id === 'u1')) D.users.unshift({ id: 'u1', name: NAME[role], email: 'preview@example.com', role, apps: {} });
    App.render();
  };
  const start = async () => {
    for (let i = 0; i < 200 && !(window.Store && window.App); i++) await sleep(50);
    Store.signOut = async () => { sessionStorage.removeItem('pv-role'); location.hash = '#/'; location.reload(); }; // never touches the live site's sign-in
    banner();
    if (!role) { // boot shows the sign-in page: replace it with the picker
      for (let i = 0; i < 200; i++) { const g = document.getElementById('gate'); if (g && !g.hidden && g.innerHTML.trim()) { picker(g); return; } await sleep(50); }
      return;
    }
    if (role === 'parent') return;
    for (let i = 0; i < 300; i++) { const sh = document.querySelector('.shell'); if (sh && !sh.hidden && document.getElementById('content').innerHTML.trim()) break; await sleep(50); }
    const s = document.createElement('script'); s.src = 'seed.js'; s.onload = fill; document.head.appendChild(s);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
