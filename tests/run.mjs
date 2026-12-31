// Site tests: node tests/run.mjs  (no packages, no network; the database is replaced by a fake)
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const dir = new URL('../js/', import.meta.url);
const read = (f) => fs.readFileSync(new URL(f, dir), 'utf8');

// ---- fake browser + fake Supabase: every query is recorded, `answer` decides what comes back ----
let calls = [], answer = () => ({ data: [], error: null });
const query = (table) => {
  const c = { table, ops: [] };
  const p = new Proxy({}, { get: (_, k) => (k === 'then'
    ? (res, rej) => { calls.push(c); return Promise.resolve(answer(c)).then(res, rej); }
    : (...a) => { c.ops.push([k, ...a]); return p; }) });
  return p;
};
const sb = { from: query, rpc: (fn, a) => query('rpc:' + fn + ':' + JSON.stringify(a ?? null)), auth: { onAuthStateChange() {} }, storage: { from: () => ({ remove: async () => ({ data: null, error: { message: 'network' } }) }) } };
const storage = { getItem: () => null, setItem() {}, removeItem() {} };
const ctx = vm.createContext({ console, setTimeout, clearTimeout, setInterval: () => 0, localStorage: storage, sessionStorage: storage, location: { hash: '', pathname: '/', origin: '' }, URLSearchParams, Date, Math, JSON, Map, Set, crypto,
  document: { addEventListener() {}, getElementById: () => null, querySelector: () => null }, addEventListener() {}, MutationObserver: class { observe() {} } });
ctx.window = ctx; ctx.supabase = { createClient: () => sb };
ctx.App = { hash: () => ctx.location.hash || '#/', setRoute: () => {}, render: () => {} }; // main.js is not loaded here
for (const f of ['config.js', 'store.js', 'ui.js', 'charts.js', 'counsel.js', 'apps.js', 'homemap.js', 'visitreport.js', 'drugs.js', 'nurse.js', 'discipline.js', 'leave.js', 'gate.js', 'inquiry.js', 'pk04.js', 'cctv.js', 'lost.js', 'cert.js', 'gift.js', 'poll.js', 'flag.js', 'announce.js', 'docs.js', 'pages.js', 'inforeport.js', 'parent.js', 'help.js']) vm.runInContext(read(f), ctx, { filename: f });
const { Store, Pages, UI } = ctx;

const fresh = () => {
  calls = []; answer = () => ({ data: [], error: null });
  Store.profile = { id: 'u', role: 'admin', name: 'ทดสอบ' };
  Store.data = { settings: { year: 2569, term: 2, apps: { care: true }, terms: { '1/2569': {}, '2/2569': {}, '1/2570': {} } }, behavior: { records: [], incidents: [], people: [] }, care: {}, history: [],
    students: [{ id: '30001', cid: '1234567890123', first: 'ก', last: 'ข', grade: 4, room: 12, no: 1, guardianPhone: '081', status: 'studying' }] };
};
const op = (c, name) => c.ops.find((o) => o[0] === name);
const tests = {
  'ตารางสอน: the "now" sentence follows Bangkok time, breaks, weekends, classes without a timetable (8 Dec 2026)': () => {
    const P = [{ period: 1, starts: '08:30:00', ends: '09:20:00' }, { period: 4, starts: '11:00:00', ends: '11:50:00' }];
    const S = [{ day: 2, period: 1, kind: 'class', subject: 'คณิต พฐ', teacher: 'ก', place: '247' }, { day: 2, period: 4, kind: 'break' }];
    const d = { periods: P, slots: S };
    // Tue 8 Dec 2026 01:40 UTC = 08:40 Bangkok
    if (Store.ttText(d, new Date('2026-12-08T01:40:00Z')) !== 'ตอนนี้ คาบ 1 (08:30–09:20): คณิต พฐ · ครูก · ห้อง 247') throw new Error('class');
    if (!Store.ttText(d, new Date('2026-12-08T04:10:00Z')).endsWith(': พัก')) throw new Error('break');
    if (Store.ttText(d, new Date('2026-12-08T12:00:00Z')) !== 'นอกเวลาเรียน') throw new Error('after school');
    if (!Store.ttText(d, new Date('2026-12-06T02:00:00Z')).startsWith('วันหยุด')) throw new Error('sunday');
    if (Store.ttText({ periods: P, slots: [] }, new Date('2026-12-08T01:40:00Z')) !== '') throw new Error('no timetable');
    if (!/data-ttnow="4\/12"/.test(UI.studentCard({ ...Store.data.students[0], mine: true }))) throw new Error('picker card has no now line');
  },
  'grade head who is also a homeroom teacher: rooms shown + editable in ทะเบียนครู, approval keeps both, room cover counts them (7 Dec 2026)': () => {
    fresh();
    Store.profile = { id: 'me', role: 'admin', name: 'ฉัน' };
    Store.data.students = [{ id: '30001', grade: 5, room: 2, advisor: 'นายสมพร ทดสอบ', status: 'studying', first: 'ก', last: 'ข' }];
    Store.data.gradeStaff = [{ name: 'นายสมพร ทดสอบ', grade: 5 }];
    Store.data.users = [{ id: 'me', role: 'admin', name: 'ฉัน' }, { id: 'g', role: 'grade_head', name: 'นายสมพร ทดสอบ' }];
    Store.data.teacherGrades = [{ userId: 'g', grade: 5 }]; Store.data.teacherRooms = [{ userId: 'g', grade: 5, room: 2 }];
    const h = Pages.usersTable(Store.data.users, true);
    assert.ok(h.includes('ระดับ ม.5') && h.includes('ที่ปรึกษา ม.5/2'), 'grade + homeroom chips');
    assert.ok(h.includes('data-action="room-edit" data-id="g"') && h.includes('data-action="grade-edit" data-id="g"'), 'both pencils');
    const pl = Pages.planFor({ request: { name: 'นายสมพร ทดสอบ' } });
    assert.equal(pl.role, 'grade_head'); assert.deepEqual(JSON.parse(JSON.stringify(pl.rooms)), [[5, 2]]); assert.deepEqual(JSON.parse(JSON.stringify(pl.grades)), [5]);
    assert.equal(Pages.roomCover().find((x) => x.grade === 5).missing.length, 0, 'room 5/2 counts as covered');
  },
  'student sign-in: a busy server is tried again quietly, a wrong ID is not (7 Dec 2026, 700 students at once)': async () => {
    fresh();
    const waits = [];
    const run = async (answers) => {
      let i = 0; const urls = [];
      ctx.fetch = async (u) => { urls.push(u); const a = answers[Math.min(i++, answers.length - 1)]; if (a === 'net') throw new TypeError('Failed to fetch'); return { ok: a.status === 200, status: a.status, json: async () => a.body }; };
      sb.auth.verifyOtp = async () => ({ data: {}, error: null });
      let err = null;
      try { await Store.parentSignIn('30001', '1234567890123', async (ms) => { waits.push(ms); }); } catch (e) { err = e.message; }
      return { err, tries: urls.length };
    };
    let r = await run(['net', { status: 503, body: {} }, { status: 200, body: { ok: true, token: 't' } }]);
    assert.deepEqual(r, { err: null, tries: 3 }, 'network error and 503 retried, then signed in');
    assert.ok(waits.every((w) => w >= 2000 && w <= 8000), 'random 2-8 s waits');
    r = await run([{ status: 401, body: { error: 'invalid' } }]);
    assert.deepEqual(r, { err: 'invalid', tries: 1 }, 'wrong ID: no retry');
    r = await run([{ status: 429, body: { error: 'locked' } }]);
    assert.deepEqual(r, { err: 'locked', tries: 1 }, 'locked: no retry');
    r = await run([{ status: 500, body: { error: 'server' } }]);
    assert.deepEqual(r, { err: 'server', tries: 5 }, 'gives up after 5 tries');
    delete sb.auth.verifyOtp; delete ctx.fetch;
  },
  'the help owl never covers a page\'s last buttons: room under the content on computers and phones, hidden under the new-version bar (4 Dec 2026)': () => {
    const css = fs.readFileSync(new URL('../css/styles.css', import.meta.url), 'utf8');
    const pads = [...css.matchAll(/body:has\(>\.fb\) \.content\{padding-bottom:(\d+)px\}/g)].map((m) => +m[1]);
    assert.equal(pads.length, 2, 'computers + phones');
    assert.ok(pads[0] >= 64 + 20 + 16 && pads[1] >= 52 + 12 + 16, pads.join()); // owl size + its distance from the edge + a gap
    assert.match(css, /body:has\(>\.update-bar\) \.fb\{display:none\}/);
  },
  'ids are escaped wherever they are put into HTML': () => {
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) assert.equal((read(f).match(/\$\{(s|x|c|r)\.id\}/g) || []).length, 0, f);
  },
  'no browser pop-ups: confirm / alert / prompt go through UI.confirm (centred box)': () => {
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) assert.equal((read(f).replace(/UI\.confirm\(|\.confirm = /g, '').match(/(^|[^.\w])(window\.)?(confirm|alert|prompt)\(/gm) || []).length, 0, f);
  },
  'sign-in: an approved teacher never lands on the pending screen when the auth server is slow (4 Dec 2026)': async () => {
    fresh();
    sb.auth.getUser = async () => ({ data: { user: null }, error: { message: 'network' } }); // must not be used
    sb.auth.getSession = async () => ({ data: { session: { user: { id: 't1', email: 'a@thk.ac.th' } } }, error: null });
    answer = (c) => (c.table === 'profiles' ? { data: [{ id: 't1', name: 'ครู', email: 'a@thk.ac.th', role: 'teacher' }], error: null } : { data: [], error: null });
    assert.equal((await Store.loadProfile()).role, 'teacher');
    answer = (c) => (c.table === 'profiles' ? { data: null, error: { message: 'network' } } : { data: [], error: null });
    await assert.rejects(() => Store.loadProfile()); // an error is an error screen, not role "none"
    sb.auth.getSession = async () => ({ data: { session: null }, error: null });
    assert.equal(await Store.loadProfile(), null);
    assert.match(read('main.js'), /if \(!p\) return loginScreen/);
  },
  'ทะเบียนครู: a pending account whose name already has an approved account is flagged (4 Dec 2026)': () => {
    fresh();
    Store.data.users = [{ id: 'old', role: 'teacher', name: 'นางสาวสมศรี วงศ์ใหญ่', email: 'old@thk.ac.th' },
      { id: 'new', role: 'pending', name: 'x', email: 'x<b>@gmail.com', request: { name: 'สมศรี  วงศ์ใหญ่' } },
      { id: 'other', role: 'pending', name: 'y', email: 'y@thk.ac.th', request: { name: 'สมชาย ใจดี' } }];
    const h = Pages.usersTable(Store.data.users, true);
    assert.match(h, /ชื่อนี้มีบัญชีอยู่แล้ว: old@thk\.ac\.th/); assert.equal((h.match(/ชื่อนี้มีบัญชีอยู่แล้ว/g) || []).length, 1);
    assert.doesNotMatch(h, /x<b>@/);
  },
  'routes: an unknown address (e.g. #access_token=… after a first Google sign-in) opens the home page, not "ไม่พบหน้า" (4 Dec 2026)': () => {
    const m = read('main.js'), r = m.slice(m.indexOf('function route('), m.indexOf('function route(') + 4000);
    assert.doesNotMatch(r, /ไม่พบหน้าที่ต้องการ/); assert.match(r, /setRoute\('#\/'\);\s*return Pages\.home\(\{\}\)/);
  },
  'nurse: a nurse-room notice for the class teacher (nurse-class) refreshes the resting board; teacher hint names both (8 Dec 2026)': () => {
    assert.match(read('main.js'), /\^nurse-\(in\|class\)\$[^\n]*refresh\('nurseNow'\)/);
    assert.match(read('nurse.js'), /นักเรียนในที่ปรึกษา และห้องที่คุณสอนในคาบนั้น/);
  },
  'leave pickup photo: live camera only, no file picker in the parent leave form (4 Dec 2026)': () => {
    const f = read('parent.js'), form = f.slice(f.indexOf('function openLeave'), f.indexOf('function showDoc'));
    assert.doesNotMatch(form, /type="file"/); assert.match(form, /liveCamField\(/); assert.match(form, /cam\.empty\(\)/);
    assert.match(read('leave.js'), /getUserMedia/);
  },
  'import: a wrong value anywhere stops the whole file': () => {
    const head = ['รหัสนักเรียน', 'เลขประจำตัวประชาชน', 'ชั้น', 'ห้อง'];
    for (const row of [['30001', '1.10E+12', '4', '1'], ['30001', '', 'x', '1'], ['30001', '', '4', 'ม.4/12'], ['30001', '', '7', '1'], ['<img>', '', '4', '1'], ['', '', '4', '1'], ['39999', '1234567890123', '4', '1']])
      assert.ok(Pages.importRows(head, [['30001', '', '4', '1'].map((v, i) => (i ? v : '30002')), row]).errors.length, row.join());
    assert.ok(Pages.importRows(head, [['30001', '', '4', '1'], ['30001', '', '4', '2']]).errors.some((e) => e.includes('ซ้ำ')));
    assert.ok(Pages.importRows(['ชื่อ'], [['a']]).errors.length);
  },
  'import: "ม.4" is grade 4 and blank cells keep the old value': () => {
    const r = Pages.importRows(['รหัสนักเรียน', 'เลขประจำตัวประชาชน', 'ชั้น', 'ห้อง', 'เบอร์โทร'], [['30001', '', 'ม.4', '3', '']]);
    assert.equal(r.errors.length, 0);
    assert.deepEqual([r.out[0].grade, r.out[0].room, r.out[0].cid, r.out[0].guardianPhone], [4, 3, '1234567890123', '081']);
  },
  'contact import: lost zeros come back, other columns never change, doubtful rows are skipped': () => {
    const go = (...rows) => Pages.contactRows([['รายงาน'], ['รหัสนักเรียน', 'ชั้น', 'ชื่อ', 'ผู้ปกครอง', 'เบอร์โทรผู้ปกครอง'], ...rows]);
    const tel = (t) => { const r = go(['30001', '1', 'ก', '', t]); return r.out[0] ? r.out[0].guardianPhone : r.skipped.length ? 'skip' : 'same'; };
    assert.equal(tel('812345678'), '081-234-5678'); assert.equal(tel('+66 81 234 5678'), '081-234-5678'); assert.equal(tel('662123456'), '066-212-3456');
    assert.equal(tel('0812345678/021234567'), '081-234-5678, 02-123-4567'); assert.equal(tel('21234567'), '02-123-4567');
    for (const bad of ['8.12E+08', '12345', '08123456789', '0012345678', 'แม่', '<img>']) assert.equal(tel(bad), 'skip', bad);
    assert.equal(tel('-'), 'same');
    const r = go(['30001', '1', 'ก', 'นาง ค', '']);
    assert.deepEqual([r.out[0].grade, r.out[0].guardian, r.out[0].guardianPhone, r.out[0].cid], [4, 'นาง ค', '081', '1234567890123']);
    assert.equal(go(['30001', '', 'ผิดคน', '', '0812345678']).skipped[0][2], 'ชื่อไม่ตรงกับทะเบียน');
    assert.deepEqual(Array.from(go(['39999', '', '', '', '0812345678']).skipped[0]), [3, '39999', 'ไม่มีรหัสนี้ในทะเบียน']);
    assert.equal(go(['30001', '', '', '', '0812345678'], ['30001', '', '', '', '0812345679']).out.length, 0);
    assert.ok(Pages.contactRows([['รหัสนักเรียน', 'ชื่อ'], ['30001', 'ก']]).error);
  },
  'photo import: matched by id, doubtful rows are left out, a student with a photo is not touched': () => {
    const u = 'https://cdn.example/';
    Store.data.students = [['30001', 'กานดา', 'ใจดี'], ['30002', 'ขวัญ', 'มีสุข'], ['30003', 'คมกริช', 'ทองคำ'], ['30004', 'งามตา', 'ศรี']].map(([id, first, last]) => ({ id, first, last, prefix: 'เด็กหญิง', photoPath: id === '30004' ? '30004.jpg' : null }));
    const r = Pages.photoRows([['เลขที่', 'รหัสประจำตัว', 'ชื่อ-สกุล', 'ลิงก์รูปภาพ'], ['1', '30001', 'เด็กหญิงกานดา ใจดีี', u + '1.JPG'], ['2', '30002', 'เด็กชายประยุทธ์ วงศ์ใหญ่', u + '2.jpg'], ['3', '30003', 'คมกริช ทองคํา', 'javascript:alert(1)'], ['4', '30004', '', u + '4.jpg'], ['5', '39999', '', u + '5.jpg']]);
    assert.deepEqual([r.out.map((x) => x.id).join(), r.have, r.skipped.map((x) => x[2]).join('|')], ['30001', 1, 'ชื่อไม่ตรงกับทะเบียน|ลิงก์ไม่ถูกต้อง|ไม่มีรหัสนี้ในทะเบียน']);
    const same = Pages.photoRows([['รหัสนักเรียน', 'ลิงก์'], ['30001', u + 'd.png'], ['30002', u + 'd.png']]);
    assert.deepEqual([same.out.length, same.skipped.length], [0, 2]);
    assert.ok(Pages.photoRows([['รหัสนักเรียน', 'ชื่อ']]).error);
  },
  'photo import: photo_path is set only after the Drive copy; an existing file is kept': async () => {
    const keep = sb.storage.from, drive = Store.driveSync, opts = [];
    let up = { error: null }, copied = false;
    sb.storage.from = () => ({ upload: async (p, b, o) => { opts.push(o); return up; } }); Store.driveSync = async () => copied;
    try {
      await assert.rejects(Store.importPhoto('30001', {}), /Drive/); assert.ok(!calls.some((c) => c.table === 'students'));
      copied = true; up = { error: { message: 'The resource already exists' } };
      await Store.importPhoto('30001', {}); assert.equal(op(calls.find((c) => c.table === 'students'), 'update')[1].photo_path, '30001.jpg');
      up = { error: { message: 'row-level security' } }; await assert.rejects(Store.importPhoto('30001', {}), /security/);
      assert.ok(opts.every((o) => !o.upsert));
    } finally { sb.storage.from = keep; Store.driveSync = drive; }
  },
  'contact import: father / mother / student numbers, only the columns in the file change': () => {
    const r = Pages.contactRows([['รหัสนักเรียน', 'ชื่อบิดา', 'เบอร์โทรบิดา', 'เบอร์แม่', 'เบอร์โทรนักเรียน'], ['30001', 'นาย ก', '812345678', '', '0899999999']]);
    assert.deepEqual([r.out[0].father, r.out[0].fatherPhone, r.out[0].motherPhone, r.out[0].studentPhone, r.out[0].guardianPhone], ['นาย ก', '081-234-5678', undefined, '089-999-9999', '081']);
    assert.equal(Pages.contactRows([['รหัสนักเรียน', 'เบอร์โทรมารดา'], ['30001', '12']]).skipped[0][2], 'เบอร์โทรไม่ถูกต้อง');
  },
  'registry: gender comes from the title': () => {
    assert.deepEqual(['ด.ช.', 'นาย', 'ด.ญ.', 'นางสาว', 'เด็กหญิง', '', 'Mr.'].map((p) => Pages.sexOf({ prefix: p })), ['m', 'm', 'f', 'f', 'f', 'x', 'x']);
  },
  'nurse: father, mother and student numbers each get a call button': () => {
    const h = ctx.NurseApp._test.guardianHtml({ name: '', phone: '', others: [{ who: 'บิดา', name: '<b>', phone: '0812345678' }, { who: 'มารดา', name: '', phone: '' }] });
    assert.match(h, /โทรบิดา 0812345678/); assert.match(h, /title="&lt;b&gt;"/); assert.ok(!/ยังไม่มีเบอร์/.test(h));
  },
  'report: one record on paper, every value escaped, empty rows left out': () => {
    Store.data.students[0].advisor = 'ครู <i>';
    const h = ctx.Apps.reportSheet({ title: 'รายงาน', secret: true, studentId: '30001', by: '<b>x</b>', rows: [['รายการ', ctx.UI.esc('<img src=x>')], ['ว่าง', '']] });
    assert.ok(!/<img src=x>|<b>x<\/b>|<i>/.test(h)); assert.ok(!h.includes('ว่าง')); assert.match(h, /เอกสารลับ/); assert.match(h, /ครูที่ปรึกษา/);
    for (const a of ctx.Apps.all) assert.equal(typeof a.report, 'function', a.id);
    assert.ok(ctx.Apps.get('discipline') && ctx.Apps.get('leave'));
  },
  'home visit 6 steps (11 Dec 2026): report prints the family / house / travel answers escaped and every photo; old visits unchanged': () => {
    const care = ctx.Apps.get('care'), cc = care.c(); cc.visits = cc.visits || []; const vs = cc.visits;
    vs.push({ id: 'vw1', studentId: '30001', at: '2026-12-11T08:00:00Z', by: 'ครู', note: 'n', photo: '30001/1234567.jpg', photos: ['30001/1234568.jpg'], family: 'warm', flags: [],
      detail: { income: '<b>x</b>', needs: ['อาหาร', 'ทุนการศึกษา'], distanceKm: 2.4, members: 4 } });
    vs.push({ id: 'vw0', studentId: '30001', at: '2026-01-01T08:00:00Z', by: 'ครู', note: 'old', photo: '', family: 'warm', flags: [] });
    try {
      const r = care.report('visit', 'vw1'), h = r.rows.map((x) => x[0] + '=' + x[1]).join('|');
      assert.match(h, /รายได้ครอบครัว[^=]*=&lt;b&gt;x&lt;\/b&gt;/); assert.match(h, /ความต้องการช่วยเหลือ=อาหาร, ทุนการศึกษา/); assert.match(h, /ระยะทาง[^=]*=2\.4/);
      assert.equal((r.rows.find((x) => x[0] === 'รูปถ่าย')[1].match(/data-pic=/g) || []).length, 2);
      const o = care.report('visit', 'vw0').rows.map((x) => x[0]);
      assert.ok(!o.includes('รายได้ครอบครัว (บาท / เดือน)')); assert.ok(o.includes('สรุปผลการเยี่ยม'));
    } finally { vs.splice(vs.findIndex((x) => x.id === 'vw1'), 2); }
    const st = fs.readFileSync(new URL('../js/store.js', import.meta.url), 'utf8');
    assert.match(st, /\['detail', 'detail'\], \['photos', 'photos'\]/);
  },
  'home map round 2 (11 Dec 2026): a home opens the detail window + navigation choice; links only to Google Maps (source check)': () => {
    const h = fs.readFileSync(new URL('../js/homemap.js', import.meta.url), 'utf8'), m = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
    assert.match(h, /data-action="home-detail"/); assert.match(h, /data-action="home-nav"/);
    assert.match(m, /'home-detail': \(el\) => HomeMap\.detailDialog/); assert.match(m, /'home-nav': \(el\) => HomeMap\.navDialog/);
    assert.match(h, /maps\/dir\/\?api=1&origin=\$\{Number\(sc\.lat\)\.toFixed\(6\)\}/, 'from-school link built from numbers only');
    assert.equal(typeof ctx.HomeMap.detailDialog, 'function'); assert.equal(typeof ctx.HomeMap.navDialog, 'function');
  },
  'visit reports (11 Dec 2026): all 11 types build an A4 sheet + rows, names escaped, only reachable students': () => {
    const VR = ctx.VisitReport, care = ctx.Apps.get('care'), cc = care.c(); cc.visits = cc.visits || [];
    const s0 = ctx.VisitReport.build(ctx.VisitReport.filters({})).st[0], saved = s0.first; s0.first = '<img src=x>';
    cc.visits.push({ id: 'vr1', studentId: s0.id, at: care.yearRange(care.visitYear())[0] + 'T05:00:00Z', by: 'ครู<b>', note: '<i>n', photo: '', family: 'broken', flags: ['study'], detail: { income: 'ต่ำกว่า 5,000', livesWith: 'มารดา', needs: ['อาหาร'], houseType: 'บ้านเช่า / ห้องเช่า' } });
    try {
      assert.equal(VR.TYPES.length, 11);
      for (const [k] of VR.TYPES) {
        const f = VR.filters({ rt: k, rsid: s0.id }), h = VR.sheet(f), [, rows] = VR.content(f, VR.build(f));
        assert.ok(!h.includes('<img src=x>') && !h.includes('ครู<b>') && !h.includes('<i>n'), k + ' escaped');
        assert.match(h, /rp-sign/, k); assert.ok(Array.isArray(rows) && rows.length >= 1, k + ' rows');
      }
      const R = VR.build(VR.filters({ rt: 'room' })), ok = new Set(care.summaryRooms().map((r) => r.grade * 100 + r.room));
      assert.ok(R.st.every((s) => ok.has(s.grade * 100 + s.room)), 'only rooms of the visit summary');
      const fam = VR.content(VR.filters({ rt: 'family' }), R)[1]; assert.ok(fam.some((r) => r.includes('ต่ำกว่า 5,000')));
    } finally { s0.first = saved; cc.visits.splice(cc.visits.findIndex((x) => x.id === 'vr1'), 1); }
  },
  'visit photo gallery (11 Dec 2026): every photo of reachable students newest first, filters, names escaped': () => {
    const VR = ctx.VisitReport, cc = ctx.Apps.get('care').c(); cc.visits = cc.visits || [];
    const s0 = VR.build(VR.filters({})).st[0], saved = s0.first; s0.first = '<img src=x>';
    cc.visits.push({ id: 'vg1', studentId: s0.id, at: '2026-12-01T05:00:00Z', by: 'ครู', note: '', photo: s0.id + '/1000001.jpg', photos: [s0.id + '/1000002.jpg'], flags: [] },
      { id: 'vg2', studentId: s0.id, at: '2026-12-05T05:00:00Z', by: 'ครู', note: '', photo: s0.id + '/1000003.jpg', flags: [] });
    try {
      const all = VR.photos({}).list.filter((x) => x.s.id === s0.id);
      assert.equal(all.length, 3); assert.equal(all[0].p, s0.id + '/1000003.jpg', 'newest first');
      assert.equal(VR.photos({ gfrom: '2026-12-03' }).list.filter((x) => x.s.id === s0.id).length, 1);
      assert.equal(VR.photos({ gq: 'zzz-nobody' }).list.length, 0);
      const h = VR.galleryHtml({}); assert.ok(!h.includes('<img src=x>')); assert.match(h, /data-pic="visit-photos:/);
    } finally { s0.first = saved; ['vg1', 'vg2'].forEach((id) => cc.visits.splice(cc.visits.findIndex((x) => x.id === id), 1)); }
  },
  'student picker card: numbers only for own students, every value escaped': () => {
    const c = ctx.UI.studentCard;
    const own = c({ id: '30001', first: '<b>', last: 'x', prefix: '', grade: 4, room: 1, mine: true, guardian: '<i>', guardianPhone: '081-234-5678', fatherPhone: '0899999999' });
    assert.match(own, /href="tel:0812345678"/); assert.match(own, /href="tel:0899999999"/); assert.match(own, /&lt;b&gt;/); assert.ok(!own.includes('<i>') && !own.includes('<b><'));
    const other = c({ id: '30002', first: 'a', last: 'b', grade: 4, room: 2, mine: false, guardianPhone: '' });
    assert.ok(!other.includes('tel:')); assert.match(other, /เฉพาะครูที่ดูแล/);
  },
  'grade head: reads every grade, writes only own grades and homeroom': () => {
    Store.profile = { id: 'g', role: 'grade_head', name: 'x' };
    Store.data.teacherGrades = [{ userId: 'g', grade: 4 }]; Store.data.teacherRooms = [{ userId: 'g', grade: 2, room: 3 }];
    assert.equal(Store.readsAll(), true); assert.equal(Store.seesAll(), false);
    assert.deepEqual([{ grade: 4, room: 1, mine: true }, { grade: 2, room: 3, mine: true }, { grade: 5, room: 1, mine: true }].map((s) => Store.canWrite(s)), [true, true, false]);
  },
  'photo purge: each bucket gets only its own files': async () => {
    const removed = {}; const keep = sb.storage.from;
    sb.storage.from = (b) => ({ remove: async (l) => { removed[b] = l; return { data: null, error: null }; } });
    answer = (c) => ({ data: c.table.startsWith('rpc:admin_photo_purge_queue') ? ['1.jpg', 'drug-evidence/a/x.jpg', 'leave-photos/b/y.jpg'] : null, error: null });
    try { await Store.purgePhotos(); } finally { sb.storage.from = keep; }
    assert.deepEqual(removed, { 'drug-evidence': ['a/x.jpg'], 'leave-photos': ['b/y.jpg'], 'student-photos': ['1.jpg'] });
  },
  'leave pass ปค.22: two halves, number, ticks from the approvals, escaped': () => {
    const h = ctx.LeaveApp.pk22({ studentId: '30001', leaveDate: '2026-11-26', docNo: 7, docYear: 2569, outPlan: '10:30:00', returns: false, reason: 'sick', detail: '<b>ไข้</b>', pickupName: 'นาง ก', pickupPhone: '081', pickupRelation: 'มารดา',
      status: 'advisor_ok', advisorName: 'ครู ข', advisorAt: '2026-11-26T03:00:00Z', log: [{ action: 'request' }, { action: 'approve1' }] });
    assert.equal((h.match(/ปค\. 22/g) || []).length, 2); assert.match(h, /7\/2569/); assert.match(h, /☑<\/b> เห็นควรอนุญาต/); assert.match(h, /☐<\/b> อนุญาต/);
    assert.ok(!h.includes('<b>ไข้')); assert.match(h, /10:30/);
    const r = ctx.LeaveApp.pk22({ studentId: '30001', leaveDate: '2026-11-26', reason: 'sick', status: 'rejected', advisorName: 'ครู ข', log: [{ action: 'reject', step: 1, note: 'ไม่ได้ติดต่อผู้ปกครอง' }] });
    assert.match(r, /☑<\/b> ไม่ควรอนุญาต เนื่องจาก <span class="u w">ไม่ได้ติดต่อผู้ปกครอง/);
  },
  'leave vehicle plate (3 Dec 2026): optional, all three parts or none, shown escaped on ปค.22 and in the list': () => {
    const L = ctx.LeaveApp;
    assert.equal(L.plateValue({}), '');
    assert.equal(L.plateValue({ plateCat: ' 1 กก', plateNo: '12-34', plateProv: 'ปทุมธานี' }), '1กก 1234 ปทุมธานี');
    assert.equal(L.plateValue({ plateCat: '1กก', plateNo: '', plateProv: 'ปทุมธานี' }), null);
    assert.equal(L.plateValue({ plateProv: 'ปทุมธานี' }), null);
    // 9 Dec 2026: a 1-digit plate number is valid (the typing check used to demand exactly 4)
    assert.equal(L.plateValue({ plateCat: 'กข', plateNo: '1', plateProv: 'ปทุมธานี' }), 'กข 1 ปทุมธานี');
    const vm = read('ui.js').match(/plate: \{ len: 4, min: 1,/); assert.ok(vm, 'plate allows 1–4 digits');
    assert.match(read('ui.js'), /v\.length < \(NUM\[kind\]\.min \|\| NUM\[kind\]\.len\)/);
    assert.match(L.plateField(), /กรุงเทพมหานคร/); assert.equal((L.plateField().match(/<option>/g) || []).length, 77);
    const h = L.pk22({ studentId: '30001', leaveDate: '2026-11-26', reason: 'sick', pickupPlate: '<i>1กก</i> 1 ปทุมธานี', status: 'pending', log: [] });
    assert.match(h, /ทะเบียนรถ/); assert.ok(!h.includes('<i>1กก'));
    assert.match(L.plateHtml({ pickupPlate: '<b>x</b>' }), /&lt;b&gt;x/); assert.equal(L.plateHtml({}), '');
    assert.ok(!L.pk22({ studentId: '30001', leaveDate: '2026-11-26', reason: 'sick', status: 'pending', log: [] }).includes('ทะเบียนรถ'));
  },
  'leave reminder: waits on the homeroom teacher, then the grade head (not the one who gave step 1), then the gate': () => {
    Store.data.students = [{ id: '30001', first: 'ก', last: 'ข', grade: 4, room: 1, advisor: 'ครู ก, ครู ข', status: 'studying', mine: true }, { id: '30002', first: 'ค', last: 'ง', grade: 4, room: 2, advisor: 'ครู ค', status: 'studying', mine: true }];
    Store.data.leave = [{ id: 'a', studentId: '30001', status: 'pending', at: '2' }, { id: 'b', studentId: '30002', status: 'pending', at: '1' }, { id: 'c', studentId: '30001', status: 'advisor_ok', advisorBy: 'g', at: '3' }, { id: 'd', studentId: '30001', status: 'advisor_ok', advisorBy: 't', at: '4' }];
    const L = ctx.LeaveApp;
    Store.profile = { id: 't', role: 'teacher', name: 'x' }; Store.data.teacherRooms = [{ userId: 't', grade: 4, room: 1 }]; Store.data.teacherGrades = [];
    assert.deepEqual(L.forMe().map((x) => x.id), ['a']);
    Store.profile = { id: 'g', role: 'grade_head', name: 'x' }; Store.data.teacherRooms = []; Store.data.teacherGrades = [{ userId: 'g', grade: 4 }];
    assert.deepEqual(L.forMe().map((x) => x.id).sort(), ['b', 'd']);
    assert.match(L.homeNotice(), /รอคุณ 2 รายการ/);
  },
  'number fields: only digits, cut to the right length, ids upper-cased': () => {
    const v = ctx.UI.numValue;
    assert.equal(v('phone', '08-1234-5678 9'), '0812345678'); assert.equal(v('sid', 'ab12345678'), '12345'); assert.equal(v('cid', 'g1234567890123x'), 'G123456789012');
    assert.match(ctx.UI.numAttrs('phone'), /pattern="0\[0-9\]\{9\}"/); assert.match(ctx.UI.numAttrs('sid'), /maxlength="5"/);
  },
  'leave: no file button on the staff side for any role (students / parents file)': () => {
    const L = ctx.LeaveApp; Store.data.leave = [];
    for (const role of ['teacher', 'grade_head', 'admin', 'inspector']) {
      Store.profile = { id: 'u', role, name: 'x' };
      assert.doesNotMatch(L.studentTab('30001'), /leave-new|ยื่นขออนุญาต/);
      assert.doesNotMatch(JSON.stringify(L.page({ tab: 'list' })), /leave-new|ยื่นขออนุญาตออก</);
    }
  },
  'leave: finished requests (home, returned, rejected, cancelled) move to the เสร็จสิ้นแล้ว tab': () => {
    const L = ctx.LeaveApp; Store.profile = { id: 'u', role: 'admin', name: 'x' };
    Store.data.leave = [{ id: 'p1', studentId: '30001', status: 'pending', at: '1' }, { id: 'o1', studentId: '30001', status: 'out', returns: true, at: '2' },
      { id: 'o2', studentId: '30001', status: 'out', returns: false, at: '3' }, { id: 'r1', studentId: '30001', status: 'returned', at: '4' }, { id: 'x1', studentId: '30001', status: 'rejected', at: '5' }];
    const count = (tab) => Number(JSON.stringify(L.page({ tab }).html).match(/(\d+) รายการ/)[1]);
    assert.equal(count('list'), 2);
    assert.equal(count('done'), 3);
  },
  'home visit summary: counts each student once (latest visit of the year), totals from the registry': () => {
    const care = ctx.Apps.get('care');
    Store.data.students = [{ id: '40001', prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 1, room: 9, status: 'studying' }, { id: '40002', prefix: 'ด.ญ.', first: 'ค', last: 'ง', grade: 1, room: 9, status: 'studying' },
      { id: '40003', prefix: 'ด.ญ.', first: 'จ', last: 'ฉ', grade: 1, room: 9, status: 'studying' }];
    Store.data.settings.terms = { '1/2569': { start: '2026-05-16', end: '2026-10-31' }, '2/2569': { start: '2026-11-01', end: '2027-05-15' } };
    Store.data.care.visits = [{ id: 'a', studentId: '40001', at: '2026-06-10T08:00:00Z', family: 'warm', flags: ['game'] }, { id: 'b', studentId: '40001', at: '2026-11-20T08:00:00Z', family: 'broken', flags: ['divorced', 'urgent'] },
      { id: 'c', studentId: '40002', at: '2025-12-01T08:00:00Z', family: 'warm', flags: ['study'] }];
    const n = care.roomCounts(1, 9, 2569);
    assert.deepEqual([n.total, n.m, n.f, n.visited], [3, 1, 2, 1]);
    assert.deepEqual(Object.fromEntries(Object.entries(n.who).map(([k, v]) => [k, v.length])), { broken: 1, divorced: 1, urgent: 1 });
  },
  'home map (11 Dec 2026): colour = latest visit this year, names escaped, pin button only for who may pin, RPC args': async () => {
    const H = ctx.HomeMap;
    Store.data.students = [{ id: '40001', prefix: 'ด.ช.', first: '<b>x', last: 'ข', grade: 1, room: 9, no: 1, status: 'studying' }, { id: '40002', prefix: 'ด.ญ.', first: 'ค', last: 'ง', grade: 1, room: 9, no: 2, status: 'studying' },
      { id: '40003', prefix: 'ด.ญ.', first: 'จ', last: 'ฉ', grade: 1, room: 9, no: 3, status: 'studying' }];
    Store.data.settings.terms = { '1/2569': { start: '2026-05-16', end: '2026-10-31' }, '2/2569': { start: '2026-11-01', end: '2027-05-15' } };
    Store.data.care.visits = [{ id: 'a', studentId: '40001', at: '2026-11-20T08:00:00Z', flags: [] }, { id: 'b', studentId: '40002', at: '2026-11-21T08:00:00Z', flags: ['game'] }, { id: 'c', studentId: '40003', at: '2025-12-01T08:00:00Z', flags: [] }];
    Store.data.care.homes = [{ studentId: '40001', lat: 14.1, lng: 100.6 }];
    assert.deepEqual(['40001', '40002', '40003'].map((id) => H.status(id).key), ['done', 'follow', 'wait']);
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 1, room: 9 }]; Store.data.teacherGrades = [];
    let h = H.html({ grade: 1, room: 9 });
    assert.deepEqual([...h.matchAll(/<div class="val">([^<]*)/g)].map((m) => m[1].trim()), ['3', '1', '2', '2', '1', '0', '1', '67%']); assert.doesNotMatch(h, /<b>x/); assert.match(h, /data-action="home-pin" data-student="40002"/);
    Store.data.teacherRooms = [{ userId: 't', grade: 2, room: 1 }];
    assert.doesNotMatch(H.html({ grade: 1, room: 9 }), /data-action="home-pin"/);
    assert.equal(H.navUrl({ lat: 14.1, lng: 100.6 }), 'https://www.google.com/maps/dir/?api=1&destination=14.100000,100.600000');
    calls = [];
    await Store.homePinSet('40002', { lat: 14.2, lng: 100.7, accuracy: 8, source: 'gps' });
    assert.ok(calls[0].table.startsWith('rpc:home_pin_set:') && calls[0].table.includes('"p_student":"40002"') && calls[0].table.includes('"p_source":"gps"'));
  },
  'visit plan (11 Dec 2026): nearest home first, unpinned last, route skips visited homes, splits after 10, names escaped': () => {
    const H = ctx.HomeMap;
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 1, room: 9 }]; Store.data.teacherGrades = [];
    Store.data.settings.schoolLoc = { lat: 14.0, lng: 100.0 };
    const ids = Array.from({ length: 13 }, (_, i) => String(50001 + i));
    Store.data.students = ids.map((id, i) => ({ id, prefix: 'ด.ช.', first: i ? 'ก' + i : '<i>z', last: 'ข', grade: 1, room: 9, no: i + 1, status: 'studying' }));
    // home i is (i+1) km-ish north of the school, listed far-to-near; the last student has no pin
    Store.data.care.homes = ids.slice(0, 12).map((id, i) => ({ studentId: id, lat: 14.0 + (12 - i) * 0.01, lng: 100.0 }));
    Store.data.care.visits = [{ id: 'v', studentId: ids[11], at: '2026-12-12T03:00:00Z', flags: [] }];
    const o = H.order(ids);
    assert.equal(o[0], ids[11]); assert.equal(o[11], ids[0]); assert.equal(o[12], ids[12]);
    const links = H.routeLinks({ stops: o, day: '2026-12-12' });
    assert.equal(links.length, 2); // 11 pinned homes not yet visited → 10 + 1
    assert.ok(!links[0].includes('origin=') && links[1].includes('origin=') && decodeURIComponent(links[0]).split('|').length === 9);
    Store.data.care.visitPlans = [{ id: 'p1', grade: 1, room: 9, day: '2099-01-01', stops: o, note: '<b>n', by: 'y', byUser: 't' }];
    const h = H.html({ grade: 1, room: 9 });
    assert.match(h, /เยี่ยมแล้ว 0 \/ 13 บ้าน/); assert.doesNotMatch(h, /<i>z|<b>n/); assert.match(h, /data-action="visit-plan-del" data-plan="p1"/);
    Store.data.settings.schoolLoc = null; Store.data.care.visitPlans = []; Store.data.care.homes = [];
  },
  'visit follow-up (11 Dec 2026): red until an entry closes it, due a week after the visit or on the next date, bell only for writers, escaped': () => {
    const H = ctx.HomeMap, day = (n) => new Date(Date.now() + 7 * 36e5 + n * 864e5).toISOString().slice(0, 10);
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 1, room: 9 }]; Store.data.teacherGrades = [];
    Store.data.settings.year = 2569; Store.data.settings.terms = { '1/2569': { start: '2026-05-16', end: '2026-10-31' }, '2/2569': { start: '2026-11-01', end: '2099-05-15' } };
    Store.data.students = [{ id: '60001', prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 1, room: 9, no: 1, status: 'studying' }, { id: '60002', prefix: 'ด.ญ.', first: 'ค', last: 'ง', grade: 1, room: 9, no: 2, status: 'studying' }];
    Store.data.care.homes = [];
    Store.data.care.visits = [{ id: 'v1', studentId: '60001', at: day(-10) + 'T03:00:00Z', flags: ['game'] }, { id: 'v2', studentId: '60002', at: day(-2) + 'T03:00:00Z', flags: ['study'] }];
    Store.data.care.visitFollow = [];
    assert.equal(JSON.stringify(H.followDue().map((x) => x.s.id)), '["60001"]'); // visited 10 days ago, nothing recorded → due; the other only 2 days ago
    Store.data.care.visitFollow = [{ id: 'f1', studentId: '60001', at: day(-1) + 'T03:00:00Z', method: 'phone', note: '<b>x', nextAt: day(5), closed: false, by: 'y', byUser: 't' }];
    assert.equal(H.followDue().length, 0); assert.equal(H.status('60001').key, 'follow');
    const h = H.html({ grade: 1, room: 9 });
    assert.match(h, /ติดตามผลหลังเยี่ยมบ้าน \(2\)/); assert.doesNotMatch(h, /<b>x/); assert.match(h, /data-action="visit-follow-del" data-id="f1"/);
    Store.data.care.visitFollow.push({ id: 'f2', studentId: '60001', at: day(0) + 'T03:00:00Z', method: 'revisit', note: 'ok', closed: true, by: 'y', byUser: 't' });
    assert.equal(H.status('60001').key, 'closed');
    Store.data.teacherRooms = [{ userId: 't', grade: 2, room: 1 }];
    Store.data.care.visitFollow = []; assert.equal(H.followDue().length, 0); // another room's teacher is never reminded
    Store.data.care.visits = []; Store.data.care.visitFollow = [];
  },
  'home pin import (11 Dec 2026): two columns, one column, Google Maps links, swapped, short links refused, scope + duplicates skipped': async () => {
    const H = ctx.HomeMap, j = (x) => JSON.stringify(x);
    assert.equal(j(H.parseCoords('14.0721', '100.6152')), j({ lat: 14.0721, lng: 100.6152 }));
    assert.equal(j(H.parseCoords('100.6152', '14.0721')), j({ lat: 14.0721, lng: 100.6152 }));
    assert.equal(j(H.parseCoords('14.0721, 100.6152')), j({ lat: 14.0721, lng: 100.6152 }));
    assert.equal(j(H.parseCoords('https://www.google.com/maps/place/x/@14.0721,100.6152,17z/data=!3d14.0725!4d100.6155')), j({ lat: 14.0725, lng: 100.6155 }));
    assert.equal(j(H.parseCoords('https://maps.google.com/?q=14.0721%2C100.6152')), j({ lat: 14.0721, lng: 100.6152 }));
    assert.match(H.parseCoords('https://maps.app.goo.gl/abc').why, /ลิงก์แบบย่อ/);
    assert.match(H.parseCoords('48.8566, 2.3522').why, /นอกประเทศไทย/);
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 1, room: 9 }]; Store.data.teacherGrades = [];
    Store.data.students = [{ id: '70001', first: 'ก', last: 'ข', grade: 1, room: 9, status: 'studying' }, { id: '70002', first: 'ค', last: 'ง', grade: 1, room: 9, status: 'studying' },
      { id: '70003', first: 'จ', last: 'ฉ', grade: 2, room: 1, status: 'studying' }];
    const r = H.importRows([['รายชื่อห้อง ม.1/9'], ['รหัสนักเรียน', 'ชื่อ', 'ละติจูด', 'ลองจิจูด', 'ลิงก์ Google Maps'],
      ['70001', 'ก', '14.07', '100.61', ''], ['70002', 'ค', '', '', 'https://www.google.com/maps/@14.08,100.62,15z'], ['70001', 'ก', '14.1', '100.6', ''],
      ['70003', 'จ', '14.07', '100.61', ''], ['79999', 'x', '14.07', '100.61', ''], ['', '', '', '', ''], ['70002', 'ค', 'abc', '', '']]);
    assert.equal(j(r.ready.map((x) => [x.s, x.lat, x.lng])), j([['70001', 14.07, 100.61], ['70002', 14.08, 100.62]]));
    assert.equal(j(r.skipped.map((x) => [x.row, x.why.slice(0, 8)])), j([[5, 'รหัสซ้ำใ'], [6, 'ไม่ใช่นั'], [7, 'ไม่พบรหั'], [9, 'รหัสซ้ำใ']]));
    assert.match(H.importRows([['ชื่อ', 'ที่อยู่']]).error, /ไม่พบหัวคอลัมน์/);
    calls = []; answer = () => ({ data: { saved: 2, kept: 0, refused: 0, bad: 0 }, error: null });
    const out = await Store.homePinImport(Array.from({ length: 600 }, (_, i) => ({ s: String(70000 + i), lat: 14, lng: 100 })), true);
    const rpcs = calls.filter((c) => c.table.startsWith('rpc:home_pin_import:'));
    assert.equal(rpcs.length, 2); assert.equal(out.saved, 4); assert.ok(rpcs[0].table.includes('"p_replace":true'));
  },
  '3D home map (11 Dec 2026): school = big navy block, homes coloured like 2D, unpinned left out, toggle button on the card': () => {
    const H = ctx.HomeMap;
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 1, room: 9 }]; Store.data.teacherGrades = [];
    Store.data.settings.schoolLoc = { lat: 14.07, lng: 100.61 };
    Store.data.students = [{ id: '80001', first: 'ก', last: 'ข', grade: 1, room: 9, status: 'studying' }, { id: '80002', first: 'ค', last: 'ง', grade: 1, room: 9, status: 'studying' }];
    Store.data.care.homes = [{ studentId: '80001', lat: 14.08, lng: 100.62 }]; Store.data.care.visits = []; Store.data.care.visitFollow = []; Store.data.care.visitPlans = [];
    const f = H.blocks(1, 9).features;
    const sch = f.filter((x) => !x.properties.sid), home = f.filter((x) => x.properties.sid);
    assert.equal(home.length, 1); assert.equal(home[0].properties.sid, '80001'); assert.equal(home[0].properties.color, '#d97706'); assert.ok(home[0].properties.dot);
    assert.equal(sch.filter((x) => x.properties.dot).length, 1); // one dot for the school when zoomed out
    assert.ok(sch.some((x) => x.properties.color === '#1e2a78' && x.properties.b >= 30), 'Thai flag blue stripe up the pole');
    assert.ok(sch.every((x) => x.properties.h > x.properties.b));
    assert.match(H.html({ grade: 1, room: 9 }), /data-hm-3d aria-pressed="false"/);
    Store.data.settings.schoolLoc = null; Store.data.care.homes = [];
  },
  'home map dashboard (11 Dec 2026): 8 clickable cards with the right counts, status filter from the address, tools on the map': () => {
    const H = ctx.HomeMap;
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 1, room: 9 }]; Store.data.teacherGrades = [];
    Store.data.students = [{ id: '80001', first: 'ก', last: 'ข', grade: 1, room: 9, status: 'studying' }, { id: '80002', first: 'ค', last: 'ง', grade: 1, room: 9, status: 'studying' }];
    Store.data.care.homes = [{ studentId: '80001', lat: 14.08, lng: 100.62 }]; Store.data.care.visits = []; Store.data.care.visitFollow = []; Store.data.care.visitPlans = [];
    const h = H.html({ grade: 1, room: 9 }, { hm: 'follow' }), vals = [...h.matchAll(/<div class="val">([^<]*)/g)].map((m) => m[1].trim());
    assert.equal((h.match(/<a class="card stat link/g) || []).length, 8);
    assert.deepEqual(vals, ['2', '1', '1', '0', '2', '0', '0', '0%']);
    assert.match(h, /<option value="follow" selected>/);
    assert.match(h, /data-hm-layer="mix"/); assert.match(h, /data-hm-full/); assert.match(h, /data-hm-me/); assert.match(h, /data-hm-lbl/);
    assert.match(H.html({ grade: 1, room: 9 }, { hm: 'nopin' }), /id="hm-nopin" open/);
    assert.match(H.html({ grade: 1, room: 9 }, { hm: 'pct' }), /<option value="visited" selected>/);
    Store.data.care.homes = [];
  },
  'leave: step 1 button for the homeroom teacher, grade head stands in, admin never; step 2 never the same person': () => {
    const L = ctx.LeaveApp;
    Store.data.students = [{ id: '30001', first: 'ก', last: 'ข', grade: 4, room: 1, advisor: 'ครู ก, ครู ข', status: 'studying', mine: true }];
    Store.data.leave = [{ id: 'p', studentId: '30001', status: 'pending', at: '1' }, { id: 'q', studentId: '30001', status: 'advisor_ok', advisorBy: 'g', advisorName: 'x', at: '2' }];
    const btns = () => L.table(Store.data.leave);
    Store.profile = { id: 'a', role: 'admin', name: 'x' }; Store.data.teacherRooms = []; Store.data.teacherGrades = [];
    assert.doesNotMatch(btns(), /data-act="approve1"/); assert.match(btns(), /data-act="approve2"/);
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 4, room: 1 }];
    assert.match(btns(), /data-act="approve1"/); assert.doesNotMatch(btns(), /แทนครูที่ปรึกษา/);
    Store.profile = { id: 'g', role: 'grade_head', name: 'z' }; Store.data.teacherRooms = []; Store.data.teacherGrades = [{ userId: 'g', grade: 4 }];
    assert.match(btns(), /เห็นควรอนุญาต \(แทนครูที่ปรึกษา\)/); assert.doesNotMatch(btns(), /data-act="approve2"/);
  },
  'leave: requests waiting on me come first in the list (button on page 1)': () => {
    const L = ctx.LeaveApp;
    Store.data.students = [{ id: '30001', first: 'ก', last: 'ข', grade: 4, room: 1, advisor: 'ครู ก', status: 'studying', mine: true },
      { id: '30002', first: 'ค', last: 'ง', grade: 5, room: 2, advisor: 'ครู ค', status: 'studying', mine: false }];
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 4, room: 1 }]; Store.data.teacherGrades = [];
    Store.data.leave = [{ id: 'old', studentId: '30001', status: 'pending', at: '1' }, ...[2, 3, 4, 5, 6, 7].map((n) => ({ id: 'n' + n, studentId: '30002', status: 'pending', at: String(n) }))];
    const h = JSON.stringify(L.page({ tab: 'list' }).html);
    assert.ok(h.indexOf('data-act=\\"approve1\\"') > -1 && h.indexOf('data-act=\\"approve1\\"') < h.indexOf('30002'));
  },
  'leave: a grade head of another grade gives step 2, records out / back and stands in for step 1 (9 Dec 2026), reminded only for own grade': () => {
    const L = ctx.LeaveApp;
    Store.data.students = [{ id: '30001', first: 'ก', last: 'ข', grade: 4, room: 1, advisor: 'ครู ก', status: 'studying', mine: true }];
    Store.data.leave = [{ id: 'p', studentId: '30001', status: 'pending', at: '1' }, { id: 'q', studentId: '30001', status: 'advisor_ok', advisorBy: 't', advisorName: 'x', at: '2' },
      { id: 'r', studentId: '30001', status: 'approved', at: '3' }];
    Store.profile = { id: 'h', role: 'grade_head', name: 'z' }; Store.data.teacherRooms = []; Store.data.teacherGrades = [{ userId: 'h', grade: 1 }];
    const h = L.table(Store.data.leave);
    assert.match(h, /เห็นควรอนุญาต \(แทนครูที่ปรึกษา\)/); assert.match(h, /data-act="approve2"/); assert.match(h, /data-act="out"/);
    assert.equal(L.forMe().length, 0);
    Store.data.teacherGrades = [{ userId: 'h', grade: 4 }];
    assert.deepEqual(L.forMe().map((x) => x.id).sort(), ['p', 'q']);
  },
  'leave: an inspector (สารวัตร) gives step 2 for any grade, never step 1, signature labelled as standing in': () => {
    const L = ctx.LeaveApp;
    Store.data.students = [{ id: '30001', first: 'ก', last: 'ข', grade: 4, room: 1, advisor: 'ครู ก', status: 'studying', mine: true }];
    Store.data.leave = [{ id: 'p', studentId: '30001', status: 'pending', at: '1' }, { id: 'q', studentId: '30001', status: 'advisor_ok', advisorBy: 't', advisorName: 'x', at: '2' },
      { id: 'r', studentId: '30001', status: 'approved', at: '3', approveSign: 'r/sign2.jpg', approveName: 'y', log: [{ action: 'approve2', role: 'inspector' }] }];
    Store.profile = { id: 'i', role: 'inspector', name: 'z' }; Store.data.teacherRooms = []; Store.data.teacherGrades = [];
    const h = L.table(Store.data.leave);
    assert.doesNotMatch(h, /data-act="approve1"/); assert.match(h, /อนุญาต \(แทนหัวหน้าระดับ\)/); assert.match(h, />สารวัตร \(แทนหัวหน้าระดับ\)</);
  },
  'ปค.03: form ticks follow the opinion, text is escaped, the parents copy has no signature pictures': () => {
    const I = ctx.Inquiry; Store.data.behavior.rules = [{ id: 'r1', code: '50.1.1', name: 'ทะเลาะวิวาท', points: -20, level: 'กลาง' }];
    const x = { student_id: '30001', topic: '<b>t</b>', statement: 'ข้าพเจ้า <script>', statement_sign: 'data:image/jpeg;base64,AAAA', verdict: 'guilty', rule_id: 'r1',
      actions: ['deduct', 'probation'], investigator_name: 'ครู ก', investigator_sign: 'data:image/jpeg;base64,BBBB', status: 'head', at: '2026-11-27T03:00:00Z' };
    const h = I.pk03(x, { id: '30001', prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 3, room: 1 });
    assert.doesNotMatch(h, /<b>t<\/b>|<script>/); assert.match(h, /ทะเลาะวิวาท/); assert.match(h, /data:image\/jpeg;base64,BBBB/);
    assert.equal((h.match(/pk-box">✓/g) || []).length, 3); // guilty + deduct + probation
    assert.doesNotMatch(I.pk03(x, { id: '30001', first: 'ก', last: 'ข' }, { noSign: true }), /data:image/);
  },
  'leave: both signatures show under the status, a stand-in is marked': () => {
    Store.data.leave = [{ id: 'r', studentId: '30001', status: 'approved', at: '1', advisorSign: 'r/sign1-a.jpg', advisorName: '<b>x</b>', approveSign: 'r/sign2-b.jpg', approveName: 'y', log: [{ action: 'approve1', note: 'แทนครูที่ปรึกษา: ลาป่วย' }] }];
    const h = ctx.LeaveApp.table(Store.data.leave);
    assert.match(ctx.LeaveApp.pk22({ ...Store.data.leave[0], leaveDate: '2026-12-09', advisorAt: '2026-12-09T07:00:00Z' }), /\(แทนครูที่ปรึกษา\)<br>/); assert.match(h, /data-lv-sign="r\/sign1-a.jpg"/); assert.match(h, /data-lv-sign="r\/sign2-b.jpg"/); assert.match(h, />แทนครูที่ปรึกษา</); assert.doesNotMatch(h, /<b>x<\/b>/);
  },
  'leave bulk delete: tick boxes only when asked (admin list), ticked rows stay ticked, ids escaped; one call deletes many and drops them from the list': async () => {
    Store.data.leave = [{ id: 'a"1', studentId: '30001', status: 'pending', at: '2' }, { id: 'b2', studentId: '30001', status: 'pending', at: '1' }];
    assert.doesNotMatch(ctx.LeaveApp.table(Store.data.leave), /lv-pick/, 'no boxes by default (student page, non-admins)');
    ctx.LeaveApp.picked.clear(); ctx.LeaveApp.picked.add('b2');
    const h = ctx.LeaveApp.table(Store.data.leave, true, true);
    assert.equal((h.match(/class="lv-pick"/g) || []).length, 2); assert.match(h, /id="lv-all"/);
    assert.match(h, /data-id="b2" aria-label="เลือกรายการนี้" checked/); assert.doesNotMatch(h, /data-id="a"1"/);
    fresh();
    answer = (c) => ({ data: c.table.startsWith('rpc:leave_delete_many') ? { result: 'ok', deleted: 2 } : [], error: null });
    assert.equal(await Store.deleteLeaves(['a"1', 'b2'], 'pw'), 'ok');
    assert.equal(calls.filter((c) => c.table.startsWith('rpc:leave_delete_many')).length, 1, 'one request for all');
    assert.equal(Store.data.leave.length, 0);
    answer = (c) => ({ data: c.table.startsWith('rpc:leave_delete_many') ? { result: 'bad_password', deleted: 0 } : [], error: null });
    Store.data.leave = [{ id: 'c3', studentId: '30001', status: 'pending', at: '1' }];
    assert.equal(await Store.deleteLeaves(['c3'], 'x'), 'bad_password'); assert.equal(Store.data.leave.length, 1, 'wrong password keeps the list');
    ctx.LeaveApp.picked.clear();
  },
  'student page: phone numbers are tap-to-call links, other text stays escaped text': () => {
    const h = ctx.UI.telLinks('092-193-8989, 081-111-2222');
    assert.match(h, /href="tel:0921938989"/); assert.match(h, /href="tel:0811112222"/);
    assert.doesNotMatch(ctx.UI.telLinks('<b>x</b>'), /href=|<b>/);
    assert.equal((ctx.UI.telLinks('') .match(/href=/g) || []).length, 0);
  },
  'counselling teacher (ศูนย์ให้คำปรึกษาฯ): only the grades the admin ticked, none = every grade; the switch loads the case list (18 Dec 2026)': () => {
    Store.directory = [{ id: '60001', grade: 1, room: 1, status: 'studying' }, { id: '60002', grade: 3, room: 1, status: 'studying' }, { id: '60003', grade: 4, room: 2, status: 'studying' }];
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: { counsel_staff: true, counsel_grades: [3, 4, 'x', 9] } };
    const saveRooms = Store.myRooms; Store.myRooms = () => [{ grade: 1, room: 1 }];
    assert.equal(JSON.stringify(Store.counselGrades()), '[3,4]', 'own homeroom grade is NOT added: the admin chooses');
    assert.equal(Store.counselStudents().map((s) => s.id).join(), '60002,60003');
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: { counsel_staff: true } };
    assert.equal(Store.counselStudents().length, 3, 'none ticked = every grade');
    assert.equal(Store.readsCases(), true, 'a centre teacher loads the case list (was thrown away: only homeroom progress showed)');
    Store.profile.apps.counsel_grades = [3, 4];
    const card = ctx.Apps.searchCard({ id: 'counsel', title: 't', typeLabel: 'x', typeHtml: '', q: {} });
    assert.doesNotMatch(card, /ห้องที่ดูแล|ยังไม่มีห้อง/, 'a centre teacher picks among the granted grades, not a "no rooms" label');
    assert.match(card, /value="3"[^>]*>ม\.3/); assert.match(card, /value="4"[^>]*>ม\.4/); assert.doesNotMatch(card, />ม\.1</);
    Store.profile.apps.counsel_grades = [3];
    assert.match(ctx.Apps.searchCard({ id: 'counsel', title: 't', typeLabel: 'x', typeHtml: '', q: {} }), /ม\.3 \(ทั้งระดับ\)/, 'one granted grade = the whole grade, not own rooms');
    Store.profile.apps.counsel_staff = false; assert.equal(Store.readsCases(), false, 'a plain teacher does not');
    Store.myRooms = saveRooms;
  },
  'nurse access tab (18 Dec 2026): admin only, nurse-room teachers listed (app-off ones apart), names escaped': () => {
    const N = ctx.Apps.all.find((a) => a.id === 'nurse');
    Store.data.users = [{ id: 'n1', role: 'teacher', name: 'ครู<b>ก</b>', apps: { nurse_staff: true } }, { id: 'n2', role: 'teacher', name: 'ครูข', apps: { nurse_staff: true, nurse: false } }];
    Store.profile = { id: 'ad', role: 'admin', name: 'x' };
    const h = JSON.stringify(N.page({ tab: 'access' }));
    assert.match(h, /data-na-del=\\"n1\\"/); assert.doesNotMatch(h, /data-na-del=\\"n2\\"/); assert.match(h, /ปิดแอปนี้:<\/b> ครูข/); assert.doesNotMatch(h, /<b>ก<\/b>/);
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: {} };
    assert.doesNotMatch(JSON.stringify(N.page({ tab: 'access' })), /data-na-add/, 'no access tab for a teacher');
  },
  'กิจการพิเศษ / ของขวัญ (18 Dec 2026): in the menu for every staff member; admin-only access tab; receivers only for receivers; names escaped': async () => {
    const G = ctx.GiftApp; assert.ok(G && G.show()); assert.equal(G.name, 'กิจการพิเศษและกิจกรรมนักเรียน');
    const src = read('gift.js');
    assert.match(src, /rpc\('gift_save'/); assert.match(src, /Store\.driveSync\(BUCKET/); assert.doesNotMatch(src, /(^|[^.\w])(confirm|alert)\(/m);
    assert.match(src, /Store\.isAdmin\(\) \? \[\['access'/, 'access tab admin only');
    assert.match(src, /\.\.\.\(staff\(\) \? \[\['receive'/, 'receive tab only for receivers');
    // edit / delete (18 Dec 2026): receivers any filing not deleted, a sender only while waiting
    assert.match(src, /const own = !Store\.readOnly\(\) && x\.status !== 'cancelled' && \(staff\(\) \|\| \(x\.by_user === uid\(\) && x\.status === 'submitted'\)\)/);
    assert.match(src, /data-gv="delete">/); assert.match(src, /canBack = staff\(\) && !Store\.readOnly\(\) && x\.status === 'cancelled'/); assert.match(src, /\$\{staff\(\) \? deletedHtml\(dp\) : ''\}/);
    // categories (18 Dec 2026): a select per row, required before saving, names escaped, sent with each item
    assert.match(src, /<select class="select" name="c\$\{k\}"/); assert.match(src, /if \(noCat\) \{/); assert.match(src, /items: items\.map\(\(i\) => \(\{ cat: i\.cat, name: i\.name/);
    assert.match(src, /c\.active \|\| c\.id === cur/); assert.match(src, /ขอบคุณที่ร่วมเป็นส่วนหนึ่งในการส่งมอบรอยยิ้มให้นักเรียน/); assert.match(src, /\$\{edit \? '' : thanksHtml\(\)\}/); assert.match(src, /setTimeout\(thanksPopup, 300\)/); assert.match(src, /'gift-thanks:' \+ uid\(\)/); assert.match(src, /rpc\('gift_thanks_seen'/); assert.match(src, /!x\.thanked_at && !seen\.includes/); assert.match(src, /rpc\('gift_cat_save'/); assert.match(src, /list\.find\(\(x\) => x\.id === q\.edit && x\.status !== 'cancelled' && \(staff\(\)/);
  },
  'counselling access tab (18 Dec 2026): admin only; centre teachers listed per ticked grade, none ticked = every grade line, names escaped': () => {
    const C = ctx.Apps.all.find((a) => a.id === 'counsel');
    Store.data.users = [{ id: 'a1', role: 'teacher', name: 'ครู<b>ก</b>', apps: { counsel_staff: true, counsel_grades: [2, 3] } },
      { id: 'a2', role: 'teacher', name: 'ครูข', apps: { counsel_staff: true } }, { id: 'a3', role: 'teacher', name: 'ครูค', apps: { counsel: false } }];
    Store.profile = { id: 'ad', role: 'admin', name: 'x' };
    const h = C.page({ tab: 'access' }).html;
    assert.match(h, /สิทธิ์การเข้าถึง/); assert.doesNotMatch(h, /<b>ก<\/b>/); assert.match(h, /ครู&lt;b&gt;ก/);
    assert.equal((h.match(/data-ac-del="a1"/g) || []).length, 2, 'one remove button per ticked grade');
    assert.match(h, /ดูแลทุกระดับ\):<\/b> ครูข/); assert.match(h, /ปิดแอปนี้:<\/b> ครูค/);
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: { counsel_staff: true } };
    assert.doesNotMatch(JSON.stringify(C.page({ tab: 'access' })), /data-ac-add/, 'no access tab for a teacher');
  },

  'counselling teacher: only a teacher with the switch, and the room filter of the care lists': () => {
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: { counsel_staff: true } }; assert.equal(Store.counselStaff(), true);
    Store.profile = { id: 'g', role: 'grade_head', name: 'x', apps: { counsel_staff: true } }; assert.equal(Store.counselStaff(), false);
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: {} }; assert.equal(Store.counselStaff(), false);
    Store.profile = { id: 'a', role: 'admin', name: 'x' };
    Store.data.students = [{ id: '50001', grade: 1, room: 1, status: 'studying', first: 'ก', last: 'ข', prefix: '' }, { id: '50002', grade: 1, room: 2, status: 'studying', first: 'ค', last: 'ง', prefix: '' }];
    Object.assign(Store.data.care, { screenings: [], needs: [], referrals: [], health: [] });
    Store.data.care.visits = [{ id: 'v1', studentId: '50001', at: '2026-11-20T08:00:00Z', note: '' }, { id: 'v2', studentId: '50002', at: '2026-11-21T08:00:00Z', note: '' }];
    const care = ctx.Apps.get('care');
    care.tables(undefined, { grade: '1', room: '2' }); assert.equal(care._n.visit, 1);
    care.tables(undefined, { grade: '1' }); assert.equal(care._n.visit, 2);
  },
  'help: answers are escaped, a weak match says "อาจหมายถึง", a new question says it went to the admin': () => {
    const H = ctx.Help;
    const h = H.answerHtml({ question: '<b>q</b>', answer: '<img src=x onerror=1>', maybe: true }, '"><x>');
    assert.doesNotMatch(h, /<img|<b>q|"><x>/); assert.match(h, /อาจหมายถึง/); assert.match(h, /data-help="force"/);
    assert.match(H.answerHtml({ queued: 5 }, 'x'), /ส่งคำถามให้แอดมินแล้ว/);
  },
  'settings: only the changed value is sent': async () => {
    await Store.saveSettings({ apps: { care: false } });
    assert.deepEqual(Object.keys(op(calls[0], 'update')[1]), ['apps']);
    assert.equal(Store.s.apps.care, false);
  },
  'settings: a refused save keeps the old value': async () => {
    answer = () => ({ data: null, error: { message: 'no' } });
    await assert.rejects(Store.saveSettings({ term: 1 }));
    assert.equal(Store.s.term, 2);
  },
  'case: someone else saved first -> refused, nothing deleted': async () => {
    await assert.rejects(Store.saveCase({ id: 'C', updatedAt: 't1', sessions: [] }), /มีผู้แก้ไข/);
    assert.ok(op(calls[0], 'eq') && calls[0].ops.some((o) => o[0] === 'eq' && o[1] === 'updated_at' && o[2] === 't1'));
    assert.ok(!calls.some((c) => op(c, 'delete')));
  },
  'case: import never deletes sessions, a normal save removes only the later ones': async () => {
    answer = () => ({ data: [{ id: 'C', updated_at: 't2' }], error: null });
    await Store.saveCase({ id: 'C', sessions: [{ date: '', notes: [] }] });
    assert.ok(!calls.some((c) => op(c, 'delete')));
    calls = [];
    await Store.saveCase({ id: 'C', updatedAt: 't1', sessions: [{ date: '', notes: [] }] });
    assert.deepEqual(op(calls.find((c) => op(c, 'delete')), 'gt'), ['gt', 'session_no', 1]);
  },
  'case: retry after a failed session save does not add a second case': async () => {
    const c = { sessions: [{ date: '', notes: [] }] };
    answer = (q) => (q.table === 'counsel_cases' ? { data: op(q, 'single') ? { id: 'N', updated_at: 't1' } : [{ id: 'N', updated_at: 't2' }], error: null } : { data: null, error: { message: 'net' } });
    await assert.rejects(Store.saveCase(c));
    await assert.rejects(Store.saveCase(c));
    assert.equal(calls.filter((q) => op(q, 'insert')).length, 1);
  },
  'photos: a failed delete is not marked as done': async () => {
    answer = () => ({ data: ['1.jpg'], error: null });
    await assert.rejects(Store.purgePhotos());
    assert.ok(!calls.some((c) => c.table.startsWith('rpc:admin_photo_purged')));
  },
  'records: saving adds the returned row without loading the table again': async () => {
    Store.data.behavior.records = [{ id: 'old', at: '2026-11-01T00:00:00Z' }, { id: 'older', at: '2026-10-01T00:00:00Z' }];
    answer = () => ({ data: [{ id: 'new', at: '2026-10-15T00:00:00Z', student_id: '30001', points: -5 }], error: null });
    await Store.add('records', { studentId: '30001', points: -5 });
    assert.equal(calls.length, 1);
    assert.deepEqual(Array.from(Store.data.behavior.records, (r) => r.id), ['old', 'new', 'older']);
  },
  'bins: fetched only when the tab opens, again when it is entered again, never without permission': async () => {
    const was = Store.binOk;
    Store.binLoaded = {};
    answer = () => ({ data: [{ id: 't1', kind: 'record', label: 'x', deleted_at: '2026-11-01T00:00:00Z', purge_at: '2026-12-01T00:00:00Z' }], error: null });
    Store.binOk = () => true;
    await Store.ensureBin('behavior', false);
    assert.equal(Store.data.appTrash.behavior.length, 1);
    const n = calls.length;
    assert.equal(Store.ensureBin('behavior', false), null); // same tab redrawn: no new fetch
    assert.equal(calls.length, n);
    assert.equal(Store.ensureBin('behavior', true), null, 'tab entered again within a minute: the list just loaded is kept');
    Store.binLoaded.behavior -= 61000;
    await Store.ensureBin('behavior', true);                 // tab entered again after a minute: fresh
    assert.equal(calls.length, n + 1);
    Store.binLoaded = {};
    const a = Store.ensureBin('behavior', true), b = Store.ensureBin('behavior', false); // two redraws while it loads
    assert.equal(a, b, 'a redraw during the load shares it');
    await a;
    assert.equal(calls.length, n + 2, 'one request, not two');
    Store.binLoaded.behavior -= 61000;
    await Promise.all([Store.ensureBin('behavior', true), Store.ensureBin('behavior', true)]);
    assert.equal(calls.length, n + 4, 'asked fresh twice at once: waits, then loads again');
    Store.binOk = () => false;
    assert.equal(Store.ensureBin('drugs', true), null);
    Store.binOk = was;
  },
  'nurse-room teacher: the school list stays inside the nurse app': async () => {
    Store.profile.role = 'teacher';
    // the old one-call list answers (compact function missing); the format itself is tested in 'compact student list'
    answer = (c) => (c.table.startsWith('rpc:students_list_compact') ? { data: null, error: { message: 'missing' } } : { data: c.table.startsWith('rpc:students_list') ? [{ id: '1', status: 'studying', mine: true }, { id: '2', status: 'studying', mine: false, taught: false }] : [], error: null });
    await Store.refresh('students');
    assert.deepEqual(Array.from(Store.activeStudents(), (s) => s.id), ['1']);
    assert.deepEqual(Array.from(Store.nurseStudents(), (s) => s.id), ['1', '2']);
    assert.equal(Store.student('2').id, '2');
    Store.profile.role = 'grade_head';
    await Store.refresh('students');
    assert.equal(Store.activeStudents().length, 2);
  },
  'counsel import: the sample files read back, match no student, and a date rewritten by Excel is refused': async () => {
    const { sample, csvObjects } = ctx.CounselApp;
    const open = (text) => csvObjects({ text: async () => text });
    const [cases, sess, health] = [await open(sample('cases')), await open(sample('case_sessions')), await open(sample('health_logs'))];
    assert.ok(sess.length && sess.every((s) => cases.some((c) => c.id === s.case_id)));
    for (const r of [...cases, ...health]) assert.ok(/^[0-9a-f-]{36}$/.test(r.id) && !/^\d+$/.test(r.student_id));
    await assert.rejects(open(sample('cases').replace('2026-11-03', '3/11/2026')), /open_date/);
    await assert.rejects(open(sample('cases').replace('2026-11-03', '2569-11-03')), /open_date/);
  },
  'sign-up: a misspelt name finds its one owner, never a guess between two': () => {
    Store.data.gradeStaff = [{ grade: 5, title: 'หัวหน้าระดับ', name: 'นายธนากร แสงทองดี' }];
    Object.assign(Store.data.students[0], { advisor: 'นางสาวสมศรี วงศ์ใหญ่,นายประเสริฐ ก้องเกียรติ' });
    const plan = (name) => Pages.planFor({ request: { name } });
    assert.equal(plan('นางสาวสมศรี  วงศ์ใหญ่').fixedName, undefined);
    for (const n of ['นางสาวสมศริ วงศ์ใหย', 'สมศริ วงศ์ใหย', 'นางสางสมศรี วงศ์ใหญ่', 'นางสาว สมศรี วงค์ใหญ่']) {
      const p = plan(n);
      assert.deepEqual([p.role, p.fixedName, JSON.stringify(p.rooms)], ['teacher', 'นางสาวสมศรี วงศ์ใหญ่', '[[4,12]]'], n);
    }
    assert.deepEqual([plan('ธนากร แสงทองดื').role, plan('ธนากร แสงทองดื').grades[0]], ['grade_head', 5]);
    for (const n of ['สมศรี', 'สมหญิง วงศ์ใหญ่', 'นางสาวพรทิพย์ ใจงาม', '']) assert.equal(plan(n).role, '', n);
    Store.data.students[0].advisor += ',นางสาวสมศรา วงศ์ใหญ่';
    const two = plan('สมศรู วงศ์ใหญ่');
    assert.deepEqual([two.role, two.near.length], ['', 2]);
    assert.equal(Pages.planFor({ request: null }), null);
  },
  'Google pop-up: an answer counts only from our own pop-up on this site; closing it gives up': async () => {
    let got; const pop = { closed: false }, off = [];
    Object.assign(ctx, { addEventListener: (k, f) => { got = f; }, removeEventListener: (k) => off.push(k), clearInterval() {}, setInterval: () => 1 });
    let done = null;
    const p = Store.googleAnswer(pop).then((v) => { done = v; });
    for (const e of [{ origin: 'https://evil.example', source: pop }, { origin: '', source: {} }, { origin: '', source: pop, data: {} }]) got({ data: { saGoogle: 'access_token=x' }, ...e });
    await Promise.resolve();
    assert.equal(done, null);
    got({ origin: '', source: pop, data: { saGoogle: 'access_token=a&refresh_token=b' } });
    await p;
    assert.deepEqual([done.get('access_token'), done.get('refresh_token'), off.length], ['a', 'b', 1]);
    ctx.setInterval = (f) => { pop.closed = true; setTimeout(f, 0); return 1; };
    assert.equal(await Store.googleAnswer(pop), null);
  },
  'nurse: no information is never shown as "not allergic"; text is escaped': () => {
    const t = ctx.NurseApp._test;
    for (const h of [null, { allergyStatus: 'unknown', conditionStatus: 'yes', conditions: 'x' }]) { assert.match(t.healthNotices(h), /ยังไม่มีข้อมูลการแพ้/); assert.ok(t.healthState(h).missing); assert.ok(!t.healthState(h).none); }
    assert.match(t.healthNotices({ allergyStatus: 'none', conditionStatus: 'none', allergies: [] }), /ยืนยันแล้วว่าไม่มีประวัติแพ้/);
    const html = t.healthNotices({ allergyStatus: 'yes', conditionStatus: 'yes', conditions: '<img>', careNote: '<b x>', allergies: [{ name: '<script>', kind: 'drug', severity: 'severe', reaction: '<i>' }] });
    assert.ok(!/<(img|script|i>|b x)/.test(html.replace(/<i data-lucide[^>]*>/g, '')), html);
  },
  'nurse: the same medicine within 24 h is found; first aid and the visit being edited are not': () => {
    const t = ctx.NurseApp._test, given = [{ visit: 'a', at: '2026-11-25T02:10:00Z', medicine: 'พาราเซตามอล, ทำแผล' }];
    assert.equal(t.repeats(given, ['พาราเซตามอล', 'ทำแผล'], 'b').length, 1);
    assert.equal(t.repeats(given, ['พาราเซตามอล'], 'a').length, 0);
    assert.equal(t.repeats(given, ['ยาแก้แพ้'], 'b').length, 0);
    assert.deepEqual(Array.from(t.newDrugs(['พาราเซตามอล', 'ยาแก้แพ้', 'ทำแผล'], ['พาราเซตามอล'])), ['ยาแก้แพ้']);
  },
  'compact student list: decodes to the same rows students_list gives; falls back to the old list when the function is missing': async () => {
    const full = { id: '30001', cid: '1234567890123', prefix: 'ด.ช.', first_name: 'ก', last_name: 'ข', nick: '', grade: 4, room: 12, no: 1, advisor: 'ครู ก, ครู ข', guardian: 'แม่', guardian_phone: '081', address: '', status: 'studying', photo_path: '30001.jpg', mine: true, taught: false, student_phone: null, father_name: '', father_phone: '', mother_name: '', mother_phone: '' };
    const other = { ...full, id: '30002', advisor: '0', status: 'moved', photo_path: null, mine: false, taught: null, cid: '' };
    const enc = (o, a, p) => [o.id, o.cid, o.prefix, o.first_name, o.last_name, o.nick, o.grade, o.room, o.no, a, o.guardian, o.guardian_phone, o.address, o.status === 'studying' ? null : o.status, p, o.mine === null ? null : +o.mine, o.taught === null ? null : +o.taught, o.student_phone, o.father_name, o.father_phone, o.mother_name, o.mother_phone];
    const out = Store.decodeStudents({ v: 1, a: { '4/12': 'ครู ก, ครู ข' }, r: [enc(full, 0, 1), enc(other, '0', null)] });
    assert.equal(JSON.stringify(out[0]), JSON.stringify(full));
    assert.equal(JSON.stringify(out[1]), JSON.stringify(other), 'an advisor literally "0" stays text, null taught stays null');
    fresh();
    answer = (c) => (c.table.startsWith('rpc:students_list_compact') ? { data: null, error: { message: 'Could not find the function' } } : { data: [full], error: null });
    await Store.refresh('students');
    assert.ok(calls.some((c) => c.table.startsWith('rpc:students_list_json')), 'fallback used');
    assert.equal(Store.data.students[0].id, '30001');
  },
  'usage report: Bangkok hours, daily peak, slow hours and failed loads become suggestions, empty data says so': () => {
    const row = (iso, o) => ({ hour: iso, peak_online: 0, online_sum: 0, samples: 0, max_active_db: 0, loads: 0, load_ms_sum: 0, load_ms_max: 0, slow_loads: 0, failed_loads: 0, ...o });
    // 07:00 UTC = 14:00 Bangkok on 2 Dec
    const hours = [row('2026-12-02T07:00:00Z', { peak_online: 60, samples: 12, loads: 10, load_ms_sum: 60000, load_ms_max: 9000, slow_loads: 4, failed_loads: 2 }),
      row('2026-12-02T02:00:00Z', { peak_online: 20, samples: 12, loads: 6, load_ms_sum: 6000, load_ms_max: 1500 })];
    const h = Pages.usageReport(hours, { '2026-12-02': 45 }, new Date('2026-12-02T09:00:00Z'));
    assert.match(h, /ช่วง 14:00–14:59 เว็บโหลดเฉลี่ย 6\.0 วินาที/);
    assert.ok(!/ช่วง 09:00–09:59/.test(h), 'a fast hour is not flagged');
    assert.match(h, /โหลดไม่สำเร็จ/);
    assert.match(h, /\(14:00\)/, 'daily peak hour in Bangkok time');
    assert.match(h, />45</);
    assert.match(Pages.usageReport([], {}, new Date()), /ยังไม่มีข้อมูล/);
  },
  'usage report database side (3 Dec 2026): peak hours in Bangkok time, near-full connections / slow queries / lock waits become advice, old rows without db numbers say so': () => {
    const row = (iso, o) => ({ hour: iso, peak_online: 0, samples: 1, loads: 0, load_ms_sum: 0, db_conn_max: 5, db_conn_limit: 60, db_api_conn_max: 2, db_wait_max: 0, db_long_ms: 0, db_xacts: 100, db_hit: 1e6, db_read: 10, db_temp: 0, db_deadlocks: 0, ...o });
    const calm = Pages.dbUsageHtml([row('2026-12-03T07:00:00Z', { db_xacts: 900 }), row('2026-12-03T02:00:00Z', { db_xacts: 300 })], new Date('2026-12-03T09:00:00Z'));
    assert.match(calm, /ช่วงพีคของฐานข้อมูล: 14:00 \(≈900/, 'busiest hour first, Bangkok time');
    assert.match(calm, /รับงานได้สบาย/);
    assert.ok(!/ใกล้เต็ม/.test(calm));
    const busy = Pages.dbUsageHtml([row('2026-12-03T07:00:00Z', { db_conn_max: 50, db_wait_max: 4, db_long_ms: 6500, db_hit: 9e5, db_read: 1e5 })], new Date('2026-12-03T09:00:00Z'));
    for (const re of [/50 จาก 60/, /ใกล้เต็ม/, /รอกันเอง \(lock\) สูงสุด 4/, /6\.5 วินาที/, /หน่วยความจำ 90\.0%/]) assert.match(busy, re);
    assert.ok(!/รับงานได้สบาย/.test(busy));
    assert.match(Pages.dbUsageHtml([row('2026-12-02T07:00:00Z', { db_conn_limit: 0 })]), /เริ่มเก็บตัวเลขฝั่งฐานข้อมูล/);
  },
  'signed links: reused for 50 minutes, "no file" remembered 10 minutes, a failed request caches nothing, a changed photo is asked again': async () => {
    let signs = 0, fail = false;
    const real = Store.sb.storage.from;
    Store.sb.storage.from = () => ({ createSignedUrls: async (paths) => { signs++; return fail ? { data: null, error: { message: 'net' } } : { data: paths.map((p) => ({ path: p, signedUrl: p === 'none.jpg' ? null : 'https://x/' + p + '?t=' + signs })), error: null }; } });
    try {
      const t0 = 1e12;
      const a = await Store.signCached('staff-photos', ['a.jpg', 'none.jpg'], t0);
      assert.equal(signs, 1); assert.equal(a.get('a.jpg'), 'https://x/a.jpg?t=1'); assert.ok(!a.has('none.jpg'));
      const b = await Store.signCached('staff-photos', ['a.jpg'], t0 + 49 * 60e3);
      assert.equal(signs, 1, 'same link reused within 50 minutes (browser cache works)'); assert.equal(b.get('a.jpg'), 'https://x/a.jpg?t=1');
      await Store.signCached('staff-photos', ['none.jpg'], t0 + 5 * 60e3);
      assert.equal(signs, 1, '"no file" remembered within 10 minutes');
      await Store.signCached('staff-photos', ['none.jpg'], t0 + 11 * 60e3);
      assert.equal(signs, 2, 'a missing photo is asked again after 10 minutes');
      await Store.signCached('staff-photos', ['a.jpg'], t0 + 51 * 60e3);
      assert.equal(signs, 3, 'renewed before the 60-minute link expires');
      Store.forgetUrl('staff-photos', 'a.jpg');
      await Store.signCached('staff-photos', ['a.jpg'], t0 + 52 * 60e3);
      assert.equal(signs, 4, 'a changed photo is signed again');
      fail = true;
      const c = await Store.signCached('leave-photos', ['z.jpg'], t0);
      assert.equal(c.size, 0); fail = false;
      await Store.signCached('leave-photos', ['z.jpg'], t0 + 1000);
      assert.equal(signs, 6, 'a failed request is not cached as "no file"');
    } finally { Store.sb.storage.from = real; }
  },
  'signed links survive a reload of the tab (15 Dec 2026): same account reuses them, another account does not, sign-out clears them': async () => {
    const box = new Map();
    const tab = { getItem: (k) => (box.has(k) ? box.get(k) : null), setItem: (k, v) => box.set(k, String(v)), removeItem: (k) => box.delete(k) };
    let signs = 0;
    const page = (uid) => {
      const sb2 = { auth: { onAuthStateChange() {}, signOut: async () => ({}) }, storage: { from: () => ({ createSignedUrls: async (ps) => { signs++; return { data: ps.map((p) => ({ path: p, signedUrl: 'https://x/' + p + '?t=' + signs })), error: null }; } }) } };
      const c = vm.createContext({ console, setTimeout, clearTimeout, localStorage: storage, sessionStorage: tab, location: { hash: '', pathname: '/', origin: '', reload() {} }, URLSearchParams, Date, Math, JSON, Map, Set, crypto, document: { addEventListener() {} }, addEventListener() {} });
      c.window = c; c.supabase = { createClient: () => sb2 };
      for (const f of ['config.js', 'store.js']) vm.runInContext(read(f), c, { filename: f });
      c.Store.profile = { id: uid, role: 'teacher' };
      return c.Store;
    };
    const t0 = Date.now();
    const a = await page('u1').signCached('student-photos', ['11111.jpg'], t0);
    assert.equal(signs, 1);
    const b = await page('u1').signCached('student-photos', ['11111.jpg'], t0 + 60e3);
    assert.equal(signs, 1, 'reloaded tab, same account: no new signing');
    assert.equal(b.get('11111.jpg'), a.get('11111.jpg'), 'same link, so the browser image cache hits');
    await page('u2').signCached('student-photos', ['11111.jpg'], t0 + 60e3);
    assert.equal(signs, 2, 'another account never uses the first account\'s links');
    const s3 = page('u2');
    await s3.signOut();
    assert.ok(!box.has('sa-urls'), 'sign-out clears the copy');
    assert.ok(!/"[^"]*name|cid/.test(box.get('sa-urls') || ''), 'links only');
  },
  'nurse acknowledgement: only home / hospital visits of my own homeroom wait on me, until signed': () => {
    fresh();
    Store.profile = { id: 'u', role: 'teacher', apps: {} };
    Store.data.teacherRooms = [{ userId: 'u', grade: 4, room: 12 }];
    Store.data.students.push({ id: '30009', first: 'ค', last: 'ง', grade: 5, room: 1, status: 'studying' });
    const v = (id, sid, outcome, ackAt = null) => ({ id, studentId: sid, at: '2026-12-02T03:00:00Z', outcome, ackAt, term: Store.termKey() });
    Store.data.nurse = [v('a', '30001', 'home'), v('b', '30001', 'hospital', '2026-12-02T04:00:00Z'), v('c', '30001', 'class'), v('d', '30009', 'home')];
    const n = ctx.Apps.get('nurse');
    assert.deepEqual(Array.from(n.pendingAck(), (x) => x.id), ['a']);
    const html = n.ackHtml({});
    assert.match(html, /data-action="nurse-ack" data-id="a"/);
    assert.ok(!/data-action="nurse-ack" data-id="d"/.test(html), 'another room: no button');
    assert.match(html, /ครูที่ปรึกษารับทราบแล้ว/);
  },
  'app icon badge: each notification adds 1, the open app sets the bell count, 0 clears it': async () => {
    const store = new Map(), shown = [], badges = [], on = {};
    const sw = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim() {} },
      registration: { showNotification: async (t) => { shown.push(t); } },
      navigator: { setAppBadge: async (n) => { badges.push(n); }, clearAppBadge: async () => { badges.push(0); } } };
    const caches = { open: async () => ({ match: async (k) => (store.has(k) ? { text: async () => store.get(k) } : undefined), put: async (k, r) => { store.set(k, await r.text()); } }) };
    const c2 = vm.createContext({ self: sw, caches, Response: class { constructor(b) { this.b = b; } async text() { return this.b; } }, Promise, Number, Math });
    vm.runInContext(fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), c2);
    const fire = async (type, ev) => { let p; on[type]({ ...ev, waitUntil: (x) => { p = x; } }); await p; };
    const push = (title) => fire('push', { data: { json: () => ({ title, url: '#/' }) } });
    await push('a'); await push('b');
    assert.equal(badges.at(-1), 2); assert.equal(shown.length, 2);
    await fire('message', { data: { badge: 5 } }); await push('c');
    assert.equal(badges.at(-1), 6);
    await fire('message', { data: { badge: 0 } });
    assert.equal(badges.at(-1), 0, '0 clears the badge');
  },
  'program-file cache: versioned js/css/pictures of this site come from the cache after the first time, an older version is deleted; pages, unversioned files, other sites and writes are not touched': async () => {
    const on = {}, net = [], store = new Map();
    const sw = { addEventListener: (t, f) => { on[t] = f; }, skipWaiting() {}, clients: { claim() {} }, location: { origin: 'https://site.test', hostname: 'site.test' }, registration: {}, navigator: {} };
    const cache = { match: async (r) => store.get(r.url), put: async (r, res) => { store.set(r.url, res); }, keys: async () => [...store.keys()].map((url) => ({ url })), delete: async (k) => store.delete(k.url) };
    const fetchFn = async (r) => { net.push(r.url); return { ok: true, type: 'basic', body: r.url, clone() { return { ...this, cached: true }; } }; };
    const c2 = vm.createContext({ self: sw, caches: { open: async () => cache }, fetch: fetchFn, URL, Response: class {}, Promise, Number, Math });
    vm.runInContext(fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8'), c2);
    const get = async (url, method = 'GET') => { let res, wait = []; on.fetch({ request: { url, method }, respondWith: (p) => { res = p; }, waitUntil: (p) => wait.push(p) }); if (!res) return 'network'; const out = await res; await Promise.all(wait); return out; };
    await get('https://site.test/js/main.js?v=1');
    assert.equal((await get('https://site.test/js/main.js?v=1')).cached, true, 'second time from the cache');
    assert.equal(net.length, 1);
    await get('https://site.test/js/main.js?v=2');
    assert.deepEqual([...store.keys()], ['https://site.test/js/main.js?v=2'], 'old version removed');
    for (const u of ['https://site.test/index.html', 'https://site.test/', 'https://site.test/js/main.js', 'https://x.supabase.co/rest/v1/rpc/app_bundle?v=1', 'https://site.test/survey.html?v=1'])
      assert.equal(await get(u), 'network', 'not touched: ' + u);
    assert.equal(await get('https://site.test/js/main.js?v=3', 'POST'), 'network');
  },
  'perf: a small table is one request, a full first page fans out, an older reply never overwrites a newer one': async () => {
    fresh();
    await Store.refresh('rules');
    assert.equal(calls.length, 1, 'small table = 1 request');
    calls = [];
    answer = (c) => { const r = op(c, 'range'); return { data: r && r[1] === 0 ? Array.from({ length: 1000 }, (_, i) => ({ id: 'r' + i })) : r && r[1] === 1000 ? [{ id: 'last' }] : [], error: null }; };
    await Store.refresh('rules');
    assert.equal(Store.data.behavior.rules.length, 1001);
    calls = [];
    // two refreshes of the same list: the first answers late with old rows, the second answers at once
    let n = 0;
    answer = () => { const mine = ++n; const data = [{ id: mine === 1 ? 'old' : 'new' }]; return mine === 1 ? new Promise((r) => setTimeout(() => r({ data, error: null }), 20)) : { data, error: null }; };
    await Promise.all([Store.refresh('rules'), Store.refresh('rules')]);
    assert.equal(Store.data.behavior.rules[0].id, 'new');
  },
  'perf: sign-in loads no change history; it comes when a history tab asks, and refresh skips it until then': async () => {
    fresh();
    answer = (c) => ({ data: op(c, 'single') ? { id: 1, year: 2569, term: 2, apps: {}, terms: {} } : [], error: null, count: 0 });
    Store.purgePhotos = async () => {};
    await Store.load();
    assert.ok(!calls.some((c) => c.table === 'registry_history'), 'no history at sign-in');
    assert.ok(calls.length <= 35, 'start-up requests: ' + calls.length);
    calls = [];
    await Store.refresh('users', 'history');
    assert.ok(!calls.some((c) => c.table === 'registry_history'), 'refresh skips history until loaded');
    await Store.ensureHistory(true);
    const hq = calls.find((c) => c.table === 'registry_history'), nx = op(hq, 'not');
    assert.ok(nx && nx[1] === 'action' && nx[2] === 'match', 'other sites\' lines left out by the query');
    for (const a of ['สิทธิ์ผู้ดูแล THK-Academic', 'ผู้ตรวจแผนการสอน', 'ตารางสอน · จับคู่ชื่อครู', 'สิทธิ์ระบบแจ้งซ่อม']) assert.ok(new RegExp(nx[3]).test(a), a);
    for (const a of ['เปลี่ยนสิทธิ์แอป', 'อนุมัติผู้ใช้', 'กำหนดห้องที่ปรึกษา', 'จับคู่จอทีวี', 'ตั้งรหัสผ่านชั่วคราว', 'แก้ไขข้อมูล', 'เชื่อมกลุ่ม LINE']) assert.ok(!new RegExp(nx[3]).test(a), a);
    assert.equal(Store.ensureHistory(false), null, 'loaded once: no second fetch on redraw');
    assert.equal(Store.ensureHistory(true), null, 'tab entered again within a minute: kept');
    calls = [];
    await Store.ensureHistory('force');
    assert.equal(calls.filter((c) => c.table === 'registry_history').length, 1, "'force' always reads again");
    calls = [];
    await Store.refresh('history');
    assert.equal(calls.filter((c) => c.table === 'registry_history').length, 1);
  },
  'lost & found: the category box starts empty (no accidental เงินสด) and staff fix a wrong category (12 Dec 2026)': () => {
    for (const f of ['../js/lost.js', '../js/parent.js']) assert.match(read(f), /name="category" required><option value="" selected disabled>— เลือกหมวดที่เก็บได้ —<\/option>/, f);
    const src = read('../js/lost.js');
    // 12 Dec 2026: เครื่องสำอาง — every key in the page list must be allowed by the database check
    const keys = [...src.match(/const CATS = \{([^}]*)\}/)[1].matchAll(/(\w+): '/g)].map((m) => m[1]);
    assert.ok(keys.includes('cosmetics')); const mig = read('../../db/migrations/20261212070000_lost_cosmetics.sql');
    keys.forEach((k) => assert.match(mig, new RegExp("'" + k + "'"), k));
    assert.match(src, /if \(st && x\.status !== 'cancelled' && !Store\.readOnly\(\)\)[^\n]*data-lfa="category"/);
    assert.match(src, /rpc\('lost_set_category', \{ p_id: x\.id, p_category: v\.category \}\)/);
  },
  'ทะเบียนครู room cover: a room counts only with an approved homeroom account, studying students only': () => {
    const d = Store.data, keep = [d.users, d.teacherRooms, d.students];
    d.students = [{ id: '1', grade: 1, room: 1, status: 'studying', advisor: 'ก' }, { id: '2', grade: 1, room: 2, status: 'studying', advisor: 'ข' }, { id: '3', grade: 1, room: 3, status: 'moved' }, { id: '4', grade: 2, room: 1, status: 'studying' }];
    d.users = [{ id: 'a', role: 'teacher' }, { id: 'b', role: 'pending' }];
    d.teacherRooms = [{ userId: 'a', grade: 1, room: 1 }, { userId: 'b', grade: 1, room: 2 }];
    const c = Pages.roomCover();
    assert.equal(c.length, 2);
    assert.equal(c[0].all.length, 2); assert.equal(JSON.stringify(c[0].missing.map((r) => r.room)), '[2]');
    assert.equal(c[1].missing.length, 1);
    [d.users, d.teacherRooms, d.students] = keep;
  },
  'รายงานสารสนเทศ (3 Dec 2026): grade head = own grades, inspector = behaviour + leave only, names escaped, secret mark with student lists': () => {
    const IR = ctx.InfoReport, keep = Store.profile, d = Store.data, kept = [d.students, d.leave, d.records, d.nurse, d.discipline];
    d.students = [{ id: '10001', prefix: 'ด.ช.', first: '<x>', last: 'ก', grade: 1, room: 1, status: 'studying' }, { id: '10002', prefix: 'ด.ญ.', first: 'ข', last: 'ค', grade: 2, room: 1, status: 'studying' }];
    d.leave = [{ id: 'l1', studentId: '10001', leaveDate: '2026-11-10', reason: 'sick', status: 'approved' }, { id: 'l2', studentId: '10002', leaveDate: '2026-11-10', reason: 'family', status: 'rejected' }, { id: 'l3', studentId: '10001', leaveDate: '2026-11-11', reason: 'sick', status: 'cancelled' }];
    d.records = [{ id: 'r1', studentId: '10001', points: -5, title: 'มาสาย', at: '2026-11-10T03:00:00Z' }]; d.nurse = []; d.discipline = [];
    Store.profile = { id: 'gh', role: 'grade_head', apps: {} };
    const keepG = Store.myGrades; Store.myGrades = () => [1];
    let o = IR.opts({ from: '2026-11-01', to: '2026-11-30' });
    assert.equal(JSON.stringify(o.grades), '[1]');
    let h = IR.doc({ ...o, topics: ['leave', 'leaveTop'] });
    assert.ok(h.includes('<b>1</b> ครั้ง'), 'one non-cancelled request in grade 1');
    assert.ok(!h.includes('ข ค'), 'other grade left out');
    assert.ok(h.includes('&lt;x&gt;') && !h.includes('<x>'), 'escaped');
    assert.ok(h.includes('เอกสารลับ'), 'student list = secret');
    assert.ok(!IR.doc({ ...o, topics: ['leave'] }).includes('rp-secret'), 'counts only = not secret');
    Store.profile = { id: 'in', role: 'inspector', apps: {} };
    o = IR.opts({ from: '2026-11-01', to: '2026-11-30', t: 'leave,nurse,disc,behRules' });
    assert.equal(JSON.stringify(o.topics), JSON.stringify(['leave', 'behRules']), 'inspector: no nurse / discipline');
    Store.profile = { id: 't', role: 'teacher', apps: {} };
    assert.equal(IR.allowed(), false);
    Store.myGrades = keepG; Store.profile = keep; [d.students, d.leave, d.records, d.nurse, d.discipline] = kept;
  },
  'temporary password (3 Dec 2026): admin sees the key button for staff, never for self / parent / TV accounts': () => {
    const keep = Store.profile;
    Store.profile = { id: 'me', role: 'admin', apps: {} };
    const h = Pages.usersTable([{ id: 'me', role: 'admin', name: 'ฉัน' }, { id: 't1', role: 'teacher', name: 'ครู <b>' }, { id: 'p1', role: 'parent', name: 'ผป' }, { id: 's1', role: 'security', name: 'ทีวี' }, { id: 'w1', role: 'pending', name: 'รอ' }], true);
    const ids = [...h.matchAll(/data-action="user-temp-pw" data-id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(JSON.stringify(ids), JSON.stringify(['t1', 'w1']));
    assert.ok(!h.includes('ครู <b>'), 'names escaped');
    assert.ok(!Pages.usersTable([{ id: 't1', role: 'teacher', name: 'x' }], false).includes('user-temp-pw'), 'not for non-admin view');
    Store.profile = keep;
  },
  'care app (11 Dec 2026): all 5 record buttons on every tab, none for executives (source check)': () => {
    const a = fs.readFileSync(new URL('../js/apps.js', import.meta.url), 'utf8');
    for (const k of ['care-screen', 'care-visit', 'care-health', 'care-need', 'care-referral']) assert.match(a, new RegExp(`const ADD = \\[.*'${k}'`));
    assert.match(a, /actions: Store\.readOnly\(\) \? '' : ADD\.map/); assert.doesNotMatch(a, /\['trash', 'overview', 'survey'\]\.includes\(tab\) \? 'health'/);
  },
  'care visit tab (11 Dec 2026): 6 page-head buttons = 5 record + สร้างแผนเยี่ยม; import / school stay on the map card': () => {
    const pick = { grade: 1, room: 1 }, saved = ctx.Store.isAdmin;
    ctx.Store.isAdmin = () => true;
    try {
      const top = ctx.HomeMap.topActions(pick);
      assert.doesNotMatch(top, /school-pin|home-import/); assert.ok((top.match(/<button/g) || []).length <= 1);
      const card = ctx.HomeMap.html(pick, {});
      assert.match(card, /data-action="school-pin"/); assert.ok(!card.includes('data-action="visit-plan" data-grade'), 'plan button only in the page head');
      const any = ctx.HomeMap.topActions(null);
      if (any) assert.doesNotMatch(any, /data-grade/, 'other tabs: the dialog asks for the room');
    } finally { ctx.Store.isAdmin = saved; }
    assert.match(fs.readFileSync(new URL('../js/apps.js', import.meta.url), 'utf8'), /HomeMap\.topActions\(tab === 'visit' && !filtered \? this\.visitPick\(q\) : null\)/, 'plan button on every tab');
  },
  'ทะเบียนครู bulk delete (11 Dec 2026): bar has ลบที่เลือก, store calls admin_delete_users once, missing function reported (source check)': () => {
    const pg = fs.readFileSync(new URL('../js/pages.js', import.meta.url), 'utf8'), st = fs.readFileSync(new URL('../js/store.js', import.meta.url), 'utf8');
    assert.match(pg, /data-action="users-bulk-delete"/); assert.match(pg, /u\.role !== 'admin'/, 'admins skipped in the page too');
    assert.match(st, /rpc\('admin_delete_users', \{ p_ids: ids, p_password: password \}\)/); assert.match(st, /PGRST202[^\n]*return 'missing'/);
  },
  'ทะเบียนครู bulk apps: keep / on / off per app, admins keep every app, teacher-only duties skip other roles': () => {
    const id = ctx.Apps.all[0].id;
    const t = { role: 'teacher', apps: { [id]: false, counsel_staff: true, counsel_grades: [3] } };
    assert.equal(JSON.stringify(Pages.mergeApps(t, {})), JSON.stringify(t.apps));
    const on = Pages.mergeApps(t, { ['app_' + id]: 'on', nurse_staff: 'on', counsel_staff: 'off' });
    assert.ok(!(id in on)); assert.equal(on.nurse_staff, true); assert.ok(!('counsel_staff' in on) && !('counsel_grades' in on));
    assert.equal(Pages.mergeApps({ role: 'teacher', apps: {} }, { ['app_' + id]: 'off' })[id], false);
    assert.ok(!(id in Pages.mergeApps({ role: 'admin', apps: {} }, { ['app_' + id]: 'off' })));
    assert.ok(!('nurse_staff' in Pages.mergeApps({ role: 'grade_head', apps: {} }, { nurse_staff: 'on' })));
    assert.equal(Pages.mergeApps({ role: 'grade_head', apps: {} }, { cctv_staff: 'on' }).cctv_staff, true);
  },
  'record rights (30 Nov 2026): behaviour points only grade head / inspector / admin, nurse only nurse-room teacher / admin': () => {
    const set = (role, apps = {}) => { Store.profile = { id: 'u', role, apps }; };
    for (const r of ['admin', 'grade_head', 'inspector']) { set(r); assert.ok(Store.canBehave(), r); }
    for (const r of ['teacher', 'counselor', 'executive', 'pending']) { set(r); assert.ok(!Store.canBehave(), r); }
    set('admin'); assert.ok(Store.canNurse());
    set('teacher', { nurse_staff: true }); assert.ok(Store.canNurse());
    for (const r of ['teacher', 'grade_head', 'counselor', 'inspector']) { set(r); assert.ok(!Store.canNurse(), r); }
  },
  'nurse health: who may edit, whose data is listed, saved with the version that was opened': async () => {
    const s = Store.data.students[0]; s.mine = false;
    const set = (role, apps, rooms = []) => { Store.profile = { id: 'u', role, apps }; Store.data.teacherRooms = rooms; Store.directory = [s]; };
    set('admin'); assert.ok(Store.canHealth(s));
    set('teacher', {}); assert.ok(!Store.canHealth(s)); assert.equal(Store.healthStudents().length, 0);
    set('teacher', {}, [{ userId: 'u', grade: 4, room: 12 }]); assert.ok(!Store.canHealth(s)); // 30 Nov 2026: homeroom teachers read only
    set('teacher', { nurse_staff: true }); assert.ok(Store.canHealth(s)); assert.equal(Store.healthStudents().length, 1);
    for (const r of ['counselor', 'grade_head', 'inspector']) { set(r, {}); assert.ok(!Store.canHealth(s), r); }
    Store.data.nurseHealth = [];
    answer = () => ({ data: { student_id: '30001', allergy_status: 'none', updated_at: 't2' }, error: null });
    await Store.saveHealth({ student_id: '30001', seen: 't1' });
    assert.equal(Store.data.nurseHealth[0].updatedAt, 't2');
    answer = () => ({ data: null, error: null });
    await Store.saveHealth({ student_id: '30001' });
    assert.equal(Store.data.nurseHealth.length, 0);
  },
  'nurse: guardian phone — hidden without the right, each number dials, nothing else gets into the link': () => {
    const g = ctx.NurseApp._test.guardianHtml;
    assert.equal(g(null), '');
    assert.match(g({ name: '', phone: '' }), /ยังไม่มีเบอร์โทร/);
    assert.deepEqual([...g({ name: 'ก', phone: '081-234-5678, 02 123 4567' }).matchAll(/href="([^"]*)"/g)].map((m) => m[1]), ['tel:0812345678', 'tel:021234567']);
    const bad = g({ name: '<img>', phone: '0812345678"><script>' });
    assert.ok(!/<img>|<script>/.test(bad)); assert.match(bad, /href="tel:0812345678"/);
    assert.ok(!g({ name: '', phone: '12<b>' }).includes('<b>1')); assert.ok(!g({ name: '', phone: '12<i x>' }).includes('<i x>'));
  },
  'pictures: a stored path becomes a lazy <img data-pic>, an old data URL still shows, nothing unescaped gets in': () => {
    const p = ctx.UI.picImg;
    assert.equal(p('visit-photos', ''), '');
    assert.match(p('visit-photos', '40166/1700000000001.jpg', 'alt="x"'), /^<img data-pic="visit-photos:40166\/1700000000001\.jpg" alt="x">$/);
    assert.match(p('inquiry-signs', 'data:image/jpeg;base64,QUJD'), /^<img src="data:image\/jpeg;base64,QUJD"/);
    assert.ok(!p('visit-photos', '"><script>').includes('<script>'));
    assert.ok(!p('visit-photos', 'javascript:alert(1)').includes('src="javascript'));
  },
  'cctv: time window wraps midnight, every value escaped, answer buttons only for the checker, never on the student page': () => {
    const T = ctx.CctvApp._test;
    assert.equal(T.shift('23:50', 30), '00:20'); assert.equal(T.shift('00:10', -30), '23:40');
    assert.equal(T.span({ req_time: '16:40:00', window_min: 15 }), '16:25–16:55 น.');
    Store.profile = { id: 'u1', role: 'teacher', name: 'ครู ก', apps: {} };
    const x = { id: '11111111-2222-3333-4444-555555555555', by_user: 'u1', by_name: '<b>ก</b>', kind: 'out', req_date: '2026-11-29', req_time: '16:40:00', window_min: 15,
      places: ['<img src=x>'], detail: '<script>', status: 'pending', at: '2026-11-29T09:00:00Z' };
    const own = T.card(x, false);
    assert.ok(!/<img src=x>|<script>|<b>ก/.test(own)); assert.match(own, /data-cv="cancel"/); assert.doesNotMatch(own, /data-cv="approve"/);
    assert.equal(T.staff(), false);
    Store.profile.apps = { cctv_staff: true };
    assert.equal(T.staff(), true); assert.match(T.card(x, true), /data-cv="approve"/);
    const done = T.card({ ...x, by_user: 'u9', status: 'not_found', result_note: '<i>n</i>' }, true);
    assert.doesNotMatch(done, /data-cv=/); assert.ok(!done.includes('<i>n'));
    const a = ctx.Apps.get('cctv'); assert.ok(a.staffOnly); assert.equal(a.events('30001').length, 0);
  },
  'cctv: requester confirms or sends back until confirmed; checker may replace until then; return note escaped': () => {
    const T = ctx.CctvApp._test;
    Store.profile = { id: 'u1', role: 'teacher', name: 'ครู ก', apps: {} };
    const x = { id: '11111111-2222-3333-4444-555555555555', by_user: 'u1', by_name: 'ก', kind: 'out', req_date: '2026-12-02', req_time: '16:40:00', window_min: 15,
      places: ['ประตู 1'], status: 'approved', result_photo: '11111111-2222-3333-4444-555555555555/1.jpg', at: '2026-12-02T09:00:00Z' };
    let h = T.card(x, false);
    assert.match(h, /data-cv="confirm"/); assert.match(h, /data-cv="return"/); assert.doesNotMatch(h, /data-cv="replace"/);
    h = T.card({ ...x, confirmed_at: '2026-12-02T10:00:00Z' }, false);
    assert.doesNotMatch(h, /data-cv="(confirm|return|replace)"/); assert.match(h, /ครูยืนยันแล้ว/);
    h = T.card({ ...x, status: 'not_found' }, false);
    assert.match(h, /data-cv="return"/); assert.doesNotMatch(h, /data-cv="confirm"/);
    h = T.card({ ...x, by_user: 'u2' }, false);
    assert.doesNotMatch(h, /data-cv="(confirm|return)"/);
    Store.profile.apps = { cctv_staff: true };
    assert.match(T.card({ ...x, by_user: 'u2' }, false), /data-cv="replace"/);
    assert.doesNotMatch(T.card({ ...x, by_user: 'u2', confirmed_at: '2026-12-02T10:00:00Z' }, false), /data-cv="replace"/);
    h = T.card({ ...x, by_user: 'u2', status: 'pending', returns: 1, return_note: '<img src=x>' }, true);
    assert.ok(!h.includes('<img src=x>')); assert.match(h, /ครูส่งกลับ ครั้งที่ 1/); assert.match(h, /data-cv="approve"/);
    T.set([{ ...x, seen_at: '2026-12-02T09:30:00Z' }, { ...x, id: 'b', confirmed_at: 't', seen_at: 't' }]);
    Store.profile.apps = {};
    assert.equal(ctx.CctvApp.toConfirm().length, 1);
  },
  'student page in one request (15 Dec 2026): parent_bundle maps to the ten old values, a failed part keeps its fallback, the page falls back when the function is missing': () => {
    const f = ctx.Parent._test.fromBundle;
    const all = f({ _err: {}, view: { enabled: true }, leaves: [{ id: 'l' }], nurse: [], pk04: [], inquiries: [], lost: { me: '1' }, polls: [], seen: { a: 1 }, home_pin: { grades: [] }, apps: { x: {} } });
    assert.equal(JSON.stringify(all), JSON.stringify([{ enabled: true }, [{ id: 'l' }], [], [], [], { me: '1' }, [], { a: 1 }, { grades: [] }, { x: {} }, null]), 'an older bundle without cert = cert card hidden');
    const bad = f({ _err: { view: 'boom', lost: 'x', leaves: 'y' }, nurse: null });
    assert.equal(bad[0].error, 'boom', 'a failed view gives the page its retry path');
    assert.equal(bad[1].length, 0); assert.equal(bad[5], null, 'lost failed = card hidden, like its own call'); assert.equal(bad[2].length, 0, 'null list = empty list');
    const src = read('parent.js');
    assert.match(src, /rpc\('parent_bundle'\)/);
    assert.match(src, /r\.data && r\.data\._err \? r\.data : null/, 'only a real bundle answer is used');
    assert.match(src, /else \[v, leaves, nurse, pk, inquiries, lost, polls, seenSrv, homePin, pvApps, cert\] = await Promise\.all/, 'older database: the separate calls');
    const sql = fs.readFileSync(new URL('../../db/migrations/20261215100000_parent_bundle.sql', import.meta.url), 'utf8');
    assert.match(sql, /security invoker/); assert.match(sql, /set search_path = ''/); assert.match(sql, /revoke all on function public\.parent_bundle\(\) from public, anon/);
    for (const fn of ['parent_view', 'parent_leave_list', 'parent_nurse_list', 'parent_pk04_list', 'parent_inquiry_list', 'parent_lost_list', 'parent_poll_list', 'pv_bell_seen', 'parent_home_pin', 'parent_apps']) assert.ok(sql.includes('public.' + fn + '()'), fn);
  },
  'teacher status (16 Dec 2026): admin dialog with 4 choices, inactive accounts get their own screen, banned sign-in has a Thai message': () => {
    const main = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8'), pages = fs.readFileSync(new URL('../js/pages.js', import.meta.url), 'utf8'), store = fs.readFileSync(new URL('../js/store.js', import.meta.url), 'utf8');
    assert.match(main, /if \(p\.staffStatus && p\.staffStatus !== 'active'\) return inactiveScreen\(p\);/);
    assert.match(main, /\[\/banned\/i, 'บัญชีนี้ปิดการใช้งานแล้ว/);
    assert.match(main, /'user-status': \(el\) =>/); assert.match(store, /rpc\('admin_set_staff_status'/);
    assert.match(pages, /admin && u\.id !== Store\.user\(\)\.id \? `<button[^`]*data-action="user-status"/, 'only admins, never on their own row');
    assert.match(pages, /\['out', 'ย้ายออก \/ ลาออก \/ เกษียณ'\]/);
  },
  'every list toolbar remembers its choices per route; the side menu opens fresh; sign-out forgets (16 Dec 2026)': () => {
    const main = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8'), store = fs.readFileSync(new URL('../js/store.js', import.meta.url), 'utf8');
    assert.match(main, /if \(page\.after\) page\.after\(\);\r?\n    Filters\.restore\(contentEl\);/, 'restored after the page binds its filters');
    assert.match(main, /Filters\.save\(e\.target\)/); assert.match(main, /Filters\.forget\(a\.getAttribute\('href'\)\)/);
    assert.match(main, /\['file', 'password', 'checkbox', 'radio'\]/, 'never keeps passwords / files');
    assert.match(store, /ss\.set\('sa-filters', null\)/, 'sign-out forgets');
  },
  'ทะเบียนครู: admins edit a teacher\'s name / title (16 Dec 2026)': () => {
    const main = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8'), pages = fs.readFileSync(new URL('../js/pages.js', import.meta.url), 'utf8');
    assert.match(pages, /admin && u.role !== 'parent' \? ` <button[^`]*data-action="user-rename"/, 'pencil only in the admin view');
    assert.match(main, /'user-rename': \(el\) =>/); assert.match(main, /Store\.update\('users', u\.id, \{ name \}\)/);
    assert.match(main, /value="\$\{UI\.esc\(cur\.slice/, 'current name escaped in the input');
  },
  'staff duplicates + homerooms (15 Dec 2026): pending screen asks profile_name_taken, ทะเบียนครู has a "ชื่อซ้ำ" tab, registry has a homeroom tab for grade heads': () => {
    const main = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8'), pages = fs.readFileSync(new URL('../js/pages.js', import.meta.url), 'utf8');
    assert.match(main, /Store\.nameTaken\(rq\.name\)/); assert.match(main, /await Store\.nameTaken\(name\)/);
    assert.match(pages, /GROUPS\.dup = /); assert.match(pages, /\['dup', 'ชื่อซ้ำ'\]/);
    assert.match(pages, /\['homeroom', 'ครูที่ปรึกษา'\]/); assert.match(pages, /rpc\('grade_homerooms'\)/);
    assert.match(pages, /a\.map\(\(n\) => `<div>\$\{esc\(n\)\}<\/div>`\)/, 'homeroom names escaped');
  },
  'ปค.13 father / mother (17 Dec 2026): title split from the registry, mother title required, first signer gets an edit button': () => {
    const C = ctx.CertApp;
    assert.equal(JSON.stringify(C.splitName('น.ส. จีรนันท์ ส่องประเสริฐ', 'm')), JSON.stringify({ t: 'นางสาว', first: 'จีรนันท์', last: 'ส่องประเสริฐ' }));
    assert.equal(JSON.stringify(C.splitName('นายดนัย ส่องประเสริฐ', 'f')), JSON.stringify({ t: 'นาย', first: 'ดนัย', last: 'ส่องประเสริฐ' }));
    assert.equal(JSON.stringify(C.splitName('จีรนันท์ ส่องประเสริฐ', 'm')), JSON.stringify({ t: '', first: 'จีรนันท์', last: 'ส่องประเสริฐ' }));
    assert.match(C.nameFields('m', 'จีรนันท์ ส่องประเสริฐ'), /<option value="" selected>— เลือกคำนำหน้า —/, 'mother: no title in the registry = must choose');
    assert.match(C.nameFields('m', 'นางจีรนันท์ ส'), /<option selected>นาง<\/option>/);
    assert.match(C.nameFields('f', ''), /<option selected>นาย<\/option>/, 'father defaults to นาย when empty');
    assert.ok(!/<b>/.test(C.nameFields('f', 'นาย<b>x</b> y')), 'escaped');
    assert.throws(() => C.nameValue({ m_t: '', m_first: 'จีรนันท์', m_last: 'ส' }, 'm'), /คำนำหน้ามารดา/);
    assert.equal(C.nameValue({ m_t: 'นางสาว', m_first: 'จีรนันท์', m_last: 'ส่องประเสริฐ' }, 'm'), 'นางสาวจีรนันท์ ส่องประเสริฐ');
    assert.equal(C.nameValue({ f_t: '-', f_first: 'จ.ส.อ.เจตน์', f_last: 'ก' }, 'f'), 'จ.ส.อ.เจตน์ ก');
    assert.equal(C.nameValue({ m_t: '', m_first: '', m_last: '' }, 'm'), '', 'blank stays blank');
    // AI team review round 2: per-who aliases, ว่าที่ ร.ต.หญิง
    assert.equal(JSON.stringify(C.splitName('ว่าที่ ร.ต.หญิงสมศรี ใจดี', 'm')), JSON.stringify({ t: 'ว่าที่ร้อยตรีหญิง', first: 'สมศรี', last: 'ใจดี' }));
    assert.equal(C.splitName('น.ส.สมใจ ดี', 'f').t, '', 'a mother alias is not a father title');
    // request ≠ registry: only for people who write the student, values compared without spaces / dashes
    const st0 = Store.student, ia0 = Store.isAdmin;
    Store.student = () => ({ id: '30001', mine: true, father: 'นายดนัย ส่องประเสริฐ', mother: null, studentPhone: '097-098-6838' });
    const df = C.regDiff({ student_id: '30001', info: { grade: 1 }, father: 'นายดนัย  ส่องประเสริฐ', mother: 'นางสาวจีรนันท์ ส', phone: '0970986838' });
    assert.equal(JSON.stringify(df.map((d) => d[0])), '["mother"]', 'only the mother differs');
    Store.student = () => ({ id: '30001', mine: false, father: null, mother: null, studentPhone: null }); Store.isAdmin = () => false;
    assert.equal(C.regDiff({ student_id: '30001', info: { grade: 1 }, father: 'นายก ข' }).length, 0, 'masked row = no box');
    assert.equal(JSON.stringify(C.regDiff({ student_id: '30001', info: { grade: 1 }, father: 'นายก ข', mother: 'นางค ง' }, { father: 'นายก ข', mother: null, phone: null }).map((d) => d[0])), '["mother"]', 'masked row + cert_registry values (inspector, 22 Dec 2026) = box');
    Store.student = st0; Store.isAdmin = ia0;
    const src = fs.readFileSync(new URL('../js/cert.js', import.meta.url), 'utf8'), par = fs.readFileSync(new URL('../js/parent.js', import.meta.url), 'utf8');
    assert.match(src, /btn\('edit', 'แก้ไขข้อมูล'/); assert.match(src, /p_action: 'edit', p: \{ seen: x\.updated_at/); assert.match(src, /r === 'same'/); assert.match(src, /rpc\('cert_to_registry'/);
    assert.match(par, /CertApp\.nameFields\('m', me\.mother\)/); assert.match(par, /CertApp\.nameValue\(v, 'm'\)/);
  },
  'ปค.13 certificate request (15 Dec 2026): forms escape every value, the certificate only when the score passed, the student card + bell, bin / bundle wired': () => {
    const C = ctx.CertApp._test;
    const x = { id: 'c1', student_id: '30001', at: '2026-12-15T02:00:00Z', info: { prefix: 'ด.ช.', first: '<b>ก</b>', last: 'ข', grade: 3, room: 2, no: 5 }, birth_date: '2011-05-01',
      father: 'นาย <i>พ่อ</i> สกุล', mother: 'นาง แม่ สกุล', purpose: 'สมัคร<script>', need_date: '2026-12-20', phone: '0812345678', photo: 'c1/photo-a.jpg', status: 'issued', score: 95, score_pass: true, issue_date: '2026-12-15', issue_term: '2/2569', issued_name: 'ครู<b>' };
    const d0 = C.docs(x), dc = C.certDoc(x), d = { html: d0.html + dc.html };
    assert.ok(!/class="ctf"/.test(d0.html) && /class="ctf"/.test(dc.html) && !/pk13/.test(dc.html), 'ปค.13 and the certificate are separate files (16 Dec 2026)');
    assert.ok(!/<script>|<b>ก<\/b>|<i>พ่อ|ครู<b>/.test(d.html), 'escaped');
    assert.match(ctx.CertApp._test.certPage({ student_id: '30001', info: {}, purpose: 'x', deputy_at: '2026-12-16T17:30:00Z' }), /๑๗ เดือน ธันวาคม พ\.ศ\. ๒๕๖๙/, 'no issue date yet: the Bangkok day the deputy signed'); assert.match(d.html, /class="pk22 pk13"/); assert.equal((d.html.match(/แบบคำร้องขอใบรับรองความประพฤติ</g) || []).length, 1, "ปค.13 = one A4 page, not two halves"); assert.match(d.html, /class="ctf"/); assert.match(d.html, /๑๕ เดือน ธันวาคม พ\.ศ\. ๒๕๖๙/);
    assert.match(ctx.CertApp._test.certPage({ student_id: '30001', info: {}, purpose: 'x', mother: 'นางสาวก ข' }), /มารดาชื่อ <span class="nm">นางสาวก ข<\/span>/, 'names stay on one line');
    assert.match(d.html, /ภาคเรียนที่ ๒ ปีการศึกษา ๒๕๖๙/); assert.match(d.html, /นายชาญณรงค์ รุ่งแสง/); assert.ok(/class="ctf-photo"/.test(d.html) && !/cert-photos:c1\/photo-a/.test(d.html), "empty photo frame: the real photo is glued by hand (16 Dec 2026)");
    assert.equal(C.certDoc({ ...x, status: 'deputy', score_pass: false, score: 55 }), null, 'no certificate before the deputy director allows');
    assert.equal(C.certDoc({ ...x, status: 'rejected' }), null, 'no certificate when not allowed');
    // round 2: every line signed on screen; signatures are files (data-pic), names of who signed, ticks from the decisions
    const sg = C.docs({ ...x, student_sign: 'c1/sign-student-a.jpg', head_sign: 'c1/sign-head-a.jpg', head_name: 'หัวหน้า<b>', affairs_ok: false, affairs_note: 'เหตุ<i>', affairs_sign: 'c1/sign-affairs-a.jpg', affairs_name: 'ก', deputy_ok: true, deputy_sign: 'c1/sign-deputy-a.jpg' }).html;
    for (const k of ['student', 'head', 'affairs', 'deputy']) assert.match(sg, new RegExp('data-pic="cert-photos:c1/sign-' + k + '-a\\.jpg"'), k);
    assert.ok(!/หัวหน้า<b>|เหตุ<i>/.test(sg), 'signer names / notes escaped');
    assert.match(sg, /☑<\/b> ไม่เห็นควรอนุญาตให้ดำเนินการ/); assert.match(sg, /☑<\/b> อนุญาตให้ดำเนินการ/);
    assert.match(C.docs({ ...x, score_pass: false, score: 55 }).html, /เท่ากับ <span class="u ">55<\/span>/);
    const P = ctx.Parent._test;
    P.set([], [], [{ id: '30001', prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 3, room: 2 }], [], null, [], []);
    P.setApps(null); P.setCert({ me: [{ id: '30001', father: 'x' }], list: [{ id: 'r1', student_id: '30001', at: '2026-12-15T02:00:00Z', purpose: '<b>ทุน</b>', status: 'ready' }] });
    const card = P.certCard({ id: '30001' });
    assert.match(card, /มาติดต่อรับที่ห้องปกครอง/); assert.ok(!card.includes('<b>ทุน</b>')); assert.match(card, /data-pv-cert="30001"/, 'no open request: a new one may be filed');
    assert.ok(Array.from(P.pvBellItems()).some((i) => i.key === 'ct:r1'), 'bell item');
    P.setApps({ 30001: { cert: false } }); assert.equal(P.certCard({ id: '99999' }), ''); P.setApps(null); P.setCert(null);
    const m = read('main.js'), st = read('store.js'), sql = fs.readFileSync(new URL('../../db/migrations/20261215200000_cert_app.sql', import.meta.url), 'utf8');
    assert.ok(m.includes("'cert-delete'") && m.includes("app === 'cert' && window.CertApp") && st.includes("cert: 'cert' }[kind]") && st.includes("cert_requests: 'id'"));
    assert.ok(sql.includes("when 'cert' then public.parent_cert_list()") && sql.includes("'cert', private.student_app_ok('cert', l.student_id)"));
    const sc = fs.readFileSync(new URL('../../db/migrations/20261215201000_cert_score_in_db.sql', import.meta.url), 'utf8');
    assert.ok(sc.includes('private.cert_score(x.student_id)') && !sc.includes("(p ->> 'score')"), 'the score is counted in the database, not taken from the page');
    assert.ok(read('pages.js').includes("['cert', 'file-badge', 'ใบรับรองความประพฤติ (ปค.13)'"), 'student apps row');
  },
  'lost & found small copies (15 Dec 2026): tiles ask for the 400 px copy and fall back to the full photo; big views and return photos stay full': () => {
    assert.equal(UI.thumbPath('a1/found-kz9.jpg'), 'a1/found-kz9-t.jpg');
    assert.equal(UI.thumbPath('a1/return-kz9.jpg'), 'a1/return-kz9.jpg', 'return photos have no small copy');
    const h = UI.thumbImg('lost-photos', 'a1/found-kz9.jpg', 'alt=""');
    assert.match(h, /data-pic="lost-photos:a1\/found-kz9-t\.jpg"/); assert.match(h, /data-pic-alt="a1\/found-kz9\.jpg"/);
    assert.ok(!UI.thumbImg('lost-photos', 'x/"><b>.jpg').includes('<b>'), 'escaped');
    assert.equal(UI.thumbImg('lost-photos', ''), '');
    for (const f of ['lost.js', 'parent.js']) assert.match(read(f), /upload\(UI\.thumbPath\(path\), await UI\.shrinkImage\(f, 400/, f + ' uploads the small copy');
    assert.match(read('lost.js'), /lf-big" alt="รูปสิ่งของที่เก็บได้"/, 'the item window keeps the full photo');
    const sql = fs.readFileSync(new URL('../../db/migrations/20261215120000_lost_thumbs.sql', import.meta.url), 'utf8');
    assert.match(sql, /\(-t\)\?/); assert.match(sql, /not copied to Drive/);
  },
  'parent bell: decided requests of the last 7 days and finished ปค.03, each once until opened': () => {
    const T = ctx.Parent._test, day = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
    const keep = ctx.localStorage, mem = new Map();
    ctx.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
    const keys = () => JSON.stringify(T.pvBellItems().map((x) => x.key));
    T.set([{ id: 'a', student_id: '30001', status: 'approved', leave_date: day }, { id: 'b', student_id: '30001', status: 'pending', leave_date: day },
      { id: 'c', student_id: '30001', status: 'rejected', leave_date: '2020-01-01' }], [{ id: 'q', topic: '<b>x</b>' }], [{ id: '30001', first: 'ก' }]);
    assert.equal(keys(), '["lv:a","iq:q"]');
    ctx.localStorage.setItem('sa-pv-seen', JSON.stringify({ 'lv:a': 'approved' }));
    assert.equal(keys(), '["iq:q"]');
    T.set([{ id: 'a', student_id: '30001', status: 'out', leave_date: day }], [], [{ id: '30001' }]);
    assert.equal(keys(), '["lv:a"]'); // a new step shows again
    ctx.localStorage = keep;
  },
  'staff photo: initial without title, own file name only, every value escaped': () => {
    const a = ctx.UI.staffAvatar('11111111-aaaa', 'นางสาว<b>สมใจ</b>');
    assert.match(a, /data-pic="staff-photos:11111111-aaaa\.jpg"/); assert.ok(!a.includes('<b>'));
    assert.equal(ctx.UI.staffInitial('ครูเอกสิทธิ์'), 'เ'); assert.equal(ctx.UI.staffInitial(''), '?');
    assert.doesNotMatch(ctx.UI.staffAvatar('', 'x'), /data-pic/);
  },
  'documents: only finished forms become a PDF; the Drive button shows only on finished passes for step-2 people': () => {
    const src = ctx.Docs._test.source;
    Store.data.students = [{ id: '30001', first: 'ก', last: 'ข', grade: 4, room: 1, status: 'studying', mine: true }];
    Store.data.leave = [{ id: 'p', studentId: '30001', status: 'pending', at: '2026-11-29T03:00:00Z', leaveDate: '2026-11-29', log: [] }, { id: 'a', studentId: '30001', status: 'approved', at: '2026-11-29T04:00:00Z', leaveDate: '2026-11-29', log: [], docNo: 1, docYear: 2569 }];
    assert.equal(src('leave', 'p'), null); assert.equal(src('leave', 'x'), null); assert.equal(src('other', 'a'), null);
    const a = src('leave', 'a'); assert.ok(a.landscape); assert.match(a.html, /pk22/);
    Store.profile = { id: 'h', role: 'grade_head', name: 'z' }; Store.data.teacherRooms = []; Store.data.teacherGrades = [{ userId: 'h', grade: 4 }];
    const html = ctx.LeaveApp.table(Store.data.leave);
    assert.equal((html.match(/data-action="doc-drive"/g) || []).length, 1);
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 4, room: 1 }];
    assert.doesNotMatch(ctx.LeaveApp.table(Store.data.leave), /doc-drive/);
  },
  'leave phone: a pickup number is matched against the registry, new ones offered to own-grade heads and the homeroom teacher': () => {
    const L = ctx.LeaveApp;
    Store.data.students = [{ id: '30001', first: 'ก', last: 'ข', grade: 4, room: 1, status: 'studying', mine: true, guardianPhone: '081-111-2222', motherPhone: '089-333-4444, 02-123-4567' },
      { id: '30002', first: 'ค', last: 'ง', grade: 5, room: 1, status: 'studying', mine: false }];
    const known = { id: 'a', studentId: '30001', pickupPhone: '0893334444', status: 'pending' };
    const fresh = { id: 'b', studentId: '30001', pickupPhone: '0819998888', status: 'pending', pickupName: 'แม่ <b>', pickupRelation: 'แม่' };
    const masked = { id: 'c', studentId: '30002', pickupPhone: '0819998888', status: 'pending' };
    assert.equal(L.phoneCheck(known).who, 'มารดา');
    assert.equal(L.phoneCheck(fresh).known, false);
    assert.equal(L.phoneCheck(masked), null);
    Store.profile = { id: 'h', role: 'grade_head', name: 'x' }; Store.data.teacherRooms = []; Store.data.teacherGrades = [{ userId: 'h', grade: 4 }];
    assert.match(L.phoneHtml(fresh, true), /data-action="leave-phone"/); assert.match(L.phoneHtml(fresh, true), /081-999-8888/);
    assert.doesNotMatch(L.phoneHtml(known, true), /leave-phone/); assert.match(L.phoneHtml(known, true), /มีในทะเบียน \(มารดา\)/);
    Store.data.teacherGrades = [{ userId: 'h', grade: 5 }];
    assert.doesNotMatch(L.phoneHtml(fresh, true), /leave-phone/);
    Store.profile = { id: 't', role: 'teacher', name: 'y' }; Store.data.teacherRooms = [{ userId: 't', grade: 4, room: 2 }];
    assert.doesNotMatch(L.phoneHtml(fresh, true), /leave-phone/); assert.match(L.phoneHtml(fresh, true), /เบอร์ใหม่/);
    // 4 Dec 2026: the homeroom teacher of the room gets the button; the save goes through leave_phone_to_registry (number from the request)
    Store.data.teacherRooms = [{ userId: 't', grade: 4, room: 1 }];
    assert.match(L.phoneHtml(fresh, true), /data-action="leave-phone"/);
    const src = fs.readFileSync(new URL('../js/leave.js', import.meta.url), 'utf8');
    assert.match(src, /leavePhoneToRegistry\(x\.id, nameField/); assert.doesNotMatch(src, /updateStudentFields/);
  },
  'gate TV: a pass a grade head gave step 1 for prints (แทนครูที่ปรึกษา) (9 Dec 2026)': () => {
    const tp = ctx.Gate._test.toPass, base = { id: 'g', student_id: '30001', leave_date: '2026-12-09', status: 'approved', advisor_name: 'ครู ก', advisor_at: '2026-12-09T07:00:00Z', approve_name: 'ข' };
    const st = { id: '30001', first: 'ก', last: 'ข', grade: 4, room: 1 };
    assert.match(ctx.LeaveApp.pk22(tp({ ...base, stand_in: true }), st), /\(แทนครูที่ปรึกษา\)<br>/);
    assert.doesNotMatch(ctx.LeaveApp.pk22(tp(base), st), /แทนครูที่ปรึกษา/);
  },
  'gate TV voice: the spoken sentence spells out the title, class and who picks up': () => {
    const say = ctx.Gate._test.sayText;
    assert.equal(say({ student: { prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 4, room: 2 }, pickup_relation: 'แม่', pickup_name: 'x' }),
      'ประกาศ เด็กชายก ข ชั้นมัธยมศึกษาปีที่ 4 ห้อง 2 ได้รับอนุญาตออกนอกโรงเรียน แม่มารับ');
    assert.match(say({ student: { prefix: 'น.ส.', first: 'ค', last: 'ง', grade: 6, room: 1 }, pickup_name: 'y' }), /^ประกาศ นางสาวค ง .* ผู้ปกครองมารับ$/);
    assert.match(say({ student: { prefix: 'นาย', first: 'จ', last: 'ฉ', grade: 5, room: 3 } }), /^ประกาศ นายจ ฉ .*ออกนอกโรงเรียน$/);
  },
  'gate TV voice on Android TV: uses Fully Kiosk text-to-speech in Thai when it is there, falling back to fewer arguments': () => {
    const said = [];
    ctx.fully = { textToSpeech: (...a) => { if (a.length > 2) throw new Error('old Fully'); said.push(a); } };
    try { ctx.Gate._test.speak('ทดสอบ'); } finally { delete ctx.fully; }
    assert.deepEqual(said, [['ทดสอบ', 'th_TH']]);
  },
  'gate TV: approved pass shows the form and the pickup photo, a pass that left is small, every value escaped': () => {
    const t = ctx.Gate._test;
    const row = { id: 'a', student_id: '40166', status: 'approved', doc_no: 3, doc_year: 2569, leave_date: '2026-11-28', out_plan: '10:30:00', returns: false, reason: 'doctor',
      pickup_name: '<img src=x onerror=1>', pickup_relation: 'มารดา', pickup_photo: 'a/pickup.jpg', approve_name: 'ครู ข', approve_at: '2026-11-28T03:00:00Z',
      student: { id: '40166', prefix: 'ด.ช.', first: '<b>ก', last: 'ข', grade: 1, room: 1, no: 2, photo_path: '40166.jpg' } };
    const p = t.toPass(row);
    assert.equal(p.pickupName, row.pickup_name); assert.equal(p.docNo, 3); assert.equal(p.leaveDate, '2026-11-28');
    const h = t.card(row, false);
    assert.ok(!h.includes('<img src=x') && !h.includes('<b>ก')); assert.match(h, /อนุญาตแล้ว · รอออก/); assert.match(h, /data-gt-lv="a\/pickup.jpg"/); assert.match(h, /ม\.1\/1/);
    assert.match(t.card({ ...row, status: 'out', out_at: new Date().toISOString() }, false), /ออกแล้ว/);
  },
  'gate TV: a pass recorded out by itself (3 signatures, 3 Dec 2026) stays large; parent signature reaches ปค.22': () => {
    const t = ctx.Gate._test, now = new Date().toISOString();
    const row = { id: 'b', student_id: '40166', status: 'out', auto_out: true, out_at: now, approve_at: now, parent_sign: 'b/parent-sign-x.jpg', student: { id: '40166' } };
    assert.ok(t.fresh(row)); assert.ok(t.fresh({ status: 'approved' })); assert.ok(!t.fresh({ ...row, auto_out: false })); assert.ok(!t.fresh({ ...row, status: 'returned' }));
    assert.match(t.card(row, false), /อนุญาตครบ 3 ลายเซ็น · ออกได้/);
    assert.equal(t.toPass(row).parentSign, 'b/parent-sign-x.jpg');
  },
  'gate TV: a nurse-room student confirmed by the homeroom teacher shows large with the photo, escaped, name read out (3 Dec 2026)': () => {
    const t = ctx.Gate._test, now = new Date().toISOString();
    const row = { kind: 'nurse', id: 'n1', outcome: 'hospital', at: now, out_at: now, ack_at: now, ack_name: '<b>ครู</b>', ack_photo: 'n1/ack-photo-x.jpg', ack_sign: 'n1/ack-x.jpg',
      student: { id: '40166', prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 2, room: 3 } };
    assert.ok(t.fresh(row));
    const h = t.card(row, true);
    assert.match(h, /ส่งโรงพยาบาล · ออกได้/); assert.match(h, /data-gt-nv="n1\/ack-photo-x\.jpg"/); assert.ok(!h.includes('<b>ครู'));
    assert.match(t.sayText(row), /เด็กชายก ข .*ส่งโรงพยาบาล/);
  },
  'parent page: nurse visits sent home / to hospital in the bell, each once': () => {
    const T = ctx.Parent._test, keep = ctx.localStorage, mem = new Map();
    ctx.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
    const now = new Date().toISOString();
    T.set([], [], [{ id: '30001' }], [{ id: 'v', student_id: '30001', at: now, out_at: now, outcome: 'home' }, { id: 'old', student_id: '30001', at: '2020-01-01T03:00:00Z', outcome: 'home' }]);
    const it = T.pvBellItems();
    assert.equal(JSON.stringify(it.map((x) => x.key)), '["nv:v"]'); assert.match(it[0].text, /ผู้ปกครองรับกลับบ้าน/);
    ctx.localStorage.setItem('sa-pv-seen', JSON.stringify({ 'nv:v': 1 }));
    assert.equal(T.pvBellItems().length, 0);
    T.set([], [], [], []); ctx.localStorage = keep;
  },
  'parent bell read marks sync to the account: marks are sent, marks from another device hide items (11 Dec 2026)': () => {
    const T = ctx.Parent._test, keep = ctx.localStorage, mem = new Map(), sbKeep = Store.sb, calls = [];
    ctx.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
    Store.sb = { rpc: (fn, args) => { calls.push([fn, args]); return Promise.resolve({ data: null }); } };
    const now = new Date().toISOString();
    T.set([], [], [{ id: '30001' }], [{ id: 'v', student_id: '30001', at: now, out_at: now, outcome: 'home' }, { id: 'w', student_id: '30001', at: now, out_at: now, outcome: 'hospital' }]);
    assert.equal(T.pvBellItems().length, 2);
    T.mergeSeen({ 'nv:v': 1 }); // read on another device
    assert.equal(JSON.stringify(T.pvBellItems().map((x) => x.key)), '["nv:w"]');
    T.mergeSeen([1]); T.mergeSeen(null); // junk ignored
    T.markSeen('nv:w', 1); T.flushSeen();
    assert.equal(calls.length, 1); assert.equal(calls[0][0], 'pv_bell_mark'); assert.equal(JSON.stringify(calls[0][1]), '{"p":{"nv:w":1}}');
    assert.equal(T.pvBellItems().length, 0);
    T.flushSeen(); assert.equal(calls.length, 1, 'nothing pending = no call');
    T.set([], [], [], []); ctx.localStorage = keep; Store.sb = sbKeep;
  },
  'home visits, whole school (11 Dec 2026): counts per grade / room in one pass, summary roles only, advisor escaped': () => {
    const H = ctx.HomeMap, y = ctx.Apps.get('care').visitYear(), [from] = ctx.Apps.get('care').yearRange(y), at = from + 'T03:00:00Z';
    Store.data.students = [
      { id: '10001', prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 1, room: 1, no: 1, status: 'studying', advisor: 'ครู <b>' },
      { id: '10002', prefix: 'ด.ญ.', first: 'ค', last: 'ง', grade: 1, room: 1, no: 2, status: 'studying', advisor: 'ครู <b>' },
      { id: '10003', prefix: 'ด.ช.', first: 'จ', last: 'ฉ', grade: 1, room: 2, no: 1, status: 'studying' },
      { id: '20001', prefix: 'ด.ช.', first: 'ช', last: 'ซ', grade: 2, room: 1, no: 1, status: 'studying' }];
    Store.data.care = { ...(Store.data.care || {}), homes: [{ studentId: '10001', lat: 14, lng: 100 }],
      visits: [{ studentId: '10001', at, flags: [] }, { studentId: '10002', at, flags: ['drug'] }, { studentId: '20001', at: '2000-01-01T00:00:00Z', flags: [] }],
      visitFollow: [{ studentId: '10002', at: from + 'T05:00:00Z', closed: true }] };
    const S = H.schoolStats();
    assert.deepEqual([S.all.total, S.all.pinned, S.all.done, S.all.closed, S.all.wait, S.all.visited], [4, 1, 1, 1, 2, 2], 'a visit from another year does not count');
    assert.equal(S.grades.find((x) => x.grade === 1).pct, 67);
    Store.profile = { id: 'a', role: 'admin', name: 'a' };
    const h = H.schoolHtml({ vg: '1' });
    assert.match(h, /ม\.1\/1/); assert.match(h, /ม\.1\/2/); assert.doesNotMatch(h, /ครู <b>/); assert.match(h, /ครู &lt;b&gt;/);
    Store.profile = { id: 't', role: 'teacher', name: 't' }; assert.equal(H.schoolHtml({}), '', 'homeroom teachers do not get the school overview');
  },
  'กิจกรรมหน้าเสาธง (11 Dec 2026): counts / %, own status per day, calendar colours, names escaped, menu only for grade teachers': () => {
    const F = ctx.FlagApp._test;
    const ent = [{ u: 't', n: 'ครู <b>', s: 'absent', note: 'x', r: 'ม.2/<i>3' }, { u: 'o', n: 'ข', s: 'present' }, { n: 'ค', s: 'leave' }, { n: 'ง', s: 'official' }];
    const n = F.counts(ent);
    assert.deepEqual([n.present, n.absent, n.leave, n.official], [1, 1, 1, 1]); assert.equal(F.pct(n), 25);
    Store.profile = { id: 't', role: 'teacher', name: 'x' }; Store.data.teacherRooms = [{ userId: 't', grade: 2, room: 1 }]; Store.data.teacherGrades = [];
    assert.ok(ctx.FlagApp.show(), 'homeroom teacher sees the menu');
    F.set([{ id: '1', day: '2026-12-07', grade: 2, entries: ent, by_name: 'หัวหน้า', updated_at: '2026-12-07T01:00:00Z' }]);
    assert.equal(F.myStatus('2026-12-07', 2), 'absent'); assert.equal(F.myStatus('2026-12-08', 2), 'none'); assert.equal(F.myStatus('2026-12-07', 3), 'none');
    const h = F.summaryHtml({ d: '2026-12-07', v: 'm' }, 2);
    assert.match(h, /fg-day fg-absent[^"]*" data-fg-day="2026-12-07"/, 'own status colours the day');
    assert.match(h, /data-fg-day="2026-12-08"/); assert.match(h, /class="fg-legend"/); assert.doesNotMatch(h, /วันทำการที่ยังไม่บันทึก/, 'not on a homeroom teacher\'s page');
    const d = F.summaryHtml({ d: '2026-12-07', v: 'd' }, 2);
    assert.doesNotMatch(d, /ครู <b>/); assert.match(d, /ครู &lt;b&gt;/); assert.match(d, /ที่ปรึกษา ม\.2\/&lt;i&gt;3/, 'homeroom shown, escaped');
    assert.equal(F.dow('2026-12-07'), 0, '7 Dec 2026 is a Monday');
    assert.equal(F.col('2026-12-06'), 0, 'calendar columns start on Sunday (user, 21 Dec 2026)');
    assert.equal(F.col('2026-12-07'), 1);
    // report (11 Dec 2026): per-person totals, holidays, names escaped
    const R = F.reportData('2026-12-07', '2026-12-11', 2);
    assert.equal(R.done.length, 1); assert.equal(R.people.length, 4); assert.equal(R.people.find((p) => p.n === 'ครู <b>').absent, 1);
    const rh = F.reportHtml('2026-12-07', '2026-12-08', 2);
    assert.doesNotMatch(rh, /ครู <b>/); assert.match(rh, /ไม่มา: ครู &lt;b&gt;/); assert.match(rh, /ม\.2\/&lt;i&gt;3/);
    // heads apart (17 Dec 2026): h stamped by flag_save → own table in the summary and the report, marked in the daily names
    F.set([{ id: '1', day: '2026-12-07', grade: 2, entries: [...ent, { u: 'hh', n: 'หัวหน้า <i>', s: 'absent', h: true }], by_name: 'หัวหน้า', updated_at: '2026-12-07T01:00:00Z' }]);
    const dh = F.summaryHtml({ d: '2026-12-07', v: 'd' }, 2);
    assert.match(dh, /fg-grp">ครูที่ปรึกษา <span class="muted small">4 คน/); assert.match(dh, /fg-grp">หัวหน้าระดับ \/ รองหัวหน้าระดับ \(ทุกระดับ\) <span class="muted small">1 คน · มา 0%/); assert.doesNotMatch(dh, /หัวหน้า <i>/);
    const rh2 = F.reportHtml('2026-12-07', '2026-12-08', 2);
    assert.match(rh2, /2\.1 ครูที่ปรึกษา \(4 คน\)/); assert.match(rh2, /2\.2 หัวหน้าระดับ \/ รองหัวหน้าระดับ \(ทุกระดับ\) \(1 คน\)/); assert.match(rh2, /หัวหน้า &lt;i&gt; \(หัวหน้าระดับ\)/);
    assert.match(rh2, /ครูที่ปรึกษา มา 25% · หัวหน้าระดับ \/ รองหัวหน้าระดับ มา 0%/);
    // heads = one school-wide row (grade 0, 17 Dec 2026): shown in every grade, counted once in the whole-school report
    F.set([{ id: '1', day: '2026-12-07', grade: 2, entries: ent, by_name: 'หัวหน้า', updated_at: '2026-12-07T01:00:00Z' },
      { id: 'h', day: '2026-12-07', grade: 0, entries: [{ u: 'hh', n: 'หัวหน้า <i>', s: 'absent', h: true }], by_name: 'หัวหน้า', updated_at: '2026-12-07T01:00:00Z' }]);
    assert.match(F.summaryHtml({ d: '2026-12-07', v: 'd' }, 2), /หัวหน้าระดับ \/ รองหัวหน้าระดับ \(ทุกระดับ\) <span class="muted small">1 คน/);
    assert.match(F.summaryHtml({ d: '2026-12-07', v: 'd' }, 5), /หัวหน้า &lt;i&gt;/, 'a grade without its own check still shows the heads');
    const hw = F.reportAll('2026-12-07', '2026-12-08', [1, 2, 3, 4, 5, 6]);
    assert.equal(hw.people.filter((p) => p.h).length, 1, 'heads once for the school'); assert.equal(hw.head.absent, 1); assert.equal(hw.teach.absent, 1);
    Store.profile = { id: 'hh', role: 'grade_head', name: 'x' }; assert.equal(F.myStatus('2026-12-07', 4), 'absent', 'a head sees own status in any grade'); Store.profile = { id: 't', role: 'teacher', name: 'x' };
    // live register (17 Dec 2026): flag_heads wins over the saved mark, both ways
    F.set([{ id: '1', day: '2026-12-07', grade: 2, entries: [...ent, { u: 'hh', n: 'หัวหน้า <i>', s: 'absent', h: true }], by_name: 'หัวหน้า', updated_at: '2026-12-07T01:00:00Z' }]);
    F.setHeads({ all: ['t'] });
    const lv = F.summaryHtml({ d: '2026-12-07', v: 'd' }, 2);
    assert.match(lv, /หัวหน้าระดับ \/ รองหัวหน้าระดับ \(ทุกระดับ\) <span class="muted small">1 คน/); assert.match(F.reportHtml('2026-12-07', '2026-12-08', 2), /ครู &lt;b&gt; \(หัวหน้าระดับ\)/, 'made head in the register = head now');
    assert.doesNotMatch(F.reportHtml('2026-12-07', '2026-12-08', 2), /หัวหน้า &lt;i&gt; \(หัวหน้าระดับ\)/, 'no longer head in the register = homeroom group');
    F.setHeads(null);
    F.set([{ id: '1', day: '2026-12-07', grade: 2, entries: ent, by_name: 'หัวหน้า', updated_at: '2026-12-07T01:00:00Z' }]);
    const all = F.reportAll('2026-12-07', '2026-12-08', [1, 2, 3, 4, 5, 6]);
    assert.equal(all.grades.length, 6); assert.equal(all.people.length, 4); assert.equal(all.grades[1].done.length, 1); assert.equal(all.grades[0].hol.length, 1, 'a day ม.2 checked is a working day for m1 too (22 Dec 2026)'); assert.equal(all.grades[0].miss.length, 1, 'ม.1 not recorded that day');
    const wh = F.reportHtml('2026-12-07', '2026-12-08', [1, 2, 3, 4, 5, 6]);
    assert.match(wh, /ทั้งโรงเรียน/); assert.doesNotMatch(wh, /ครู <b>/); assert.match(wh, /<td class="num">25%<\/td>/);
    assert.deepEqual([...F.monthsIn('2026-11-01', '2027-02-15')], ['2026-11', '2026-12', '2027-01', '2027-02']);
    // a past weekday no grade checked = school holiday; one another grade checked = not recorded (11 Dec 2026)
    F.openDays.add('2026-12-09');
    assert.ok(F.holiday('2026-12-08') && !F.holiday('2026-12-09') && !F.holiday('2026-12-07') && !F.holiday('2026-12-12'), 'holiday rules');
    const h2 = F.summaryHtml({ d: '2026-12-07', v: 'm' }, 2);
    assert.match(h2, /fg-day fg-hol[^"]*" data-fg-day="2026-12-08"/); assert.match(h2, /fg-day fg-rec[^"]*" data-fg-day="2026-12-09"/, 'central calendar: another grade checked = working day (22 Dec 2026)'); assert.doesNotMatch(h2, /id="fg-g"/, 'no grade picker on the summary');
    { const src = read('flag.js'); assert.ok(/function dayDialog[\s\S]*editSecs\(day\)[\s\S]*saveSec\(day, s, sb\)/.test(src), 'day window: every table editable in place (22 Dec 2026)'); assert.ok(!/tab: 'check', d: day/.test(src), 'no jump to the check tab from a day'); }
    assert.equal(F.myStatusAll('2026-12-07'), 'absent'); assert.equal(F.myStatusAll('2026-12-09'), 'notme'); assert.equal(F.myStatusAll('2026-12-08'), 'none'); assert.ok(!F.holiday('2026-12-07', 2) && !F.holiday('2026-12-07', 1));
    Store.data.teacherRooms = []; assert.ok(!ctx.FlagApp.show(), 'no grade, no menu');
    // the bell: a grade head's own grades with no check today, weekdays only, never for admins / teachers
    const td = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10), wk = F.dow(td) < 5;
    Store.profile = { id: 'h', role: 'grade_head', name: 'h' }; Store.data.teacherGrades = [{ userId: 'h', grade: 3 }, { userId: 'h', grade: 4 }];
    const early = new Date(Date.now() + 7 * 36e5).toISOString().slice(11, 16) <= '08:55';
    F.today(td, [3]); assert.deepEqual([...ctx.FlagApp.forMe()], wk && early ? [4] : [], 'gone after 08:55');
    F.today('2000-01-03', []); assert.deepEqual([...ctx.FlagApp.forMe()], [], 'yesterday\'s load does not count');
    Store.profile = { id: 'a', role: 'admin', name: 'a' }; F.today(td, []); assert.deepEqual([...ctx.FlagApp.forMe()], []);
  },
  'หน้าเสาธง มอบสิทธิ์ (31 Dec 2026): heads\' table saved by the deputy / admin, a delegate only on the delegated days; names escaped': () => {
    const F = ctx.FlagApp._test, L = [{ id: 'd1', u: 'h', n: 'นาย<b>ก', f: '2026-12-28', t: '2026-12-29', why: 'leave', by: 'x' }];
    Store.profile = { id: 'h', role: 'grade_head', name: 'h' };
    F.setDg({ can: false, people: [], list: L });
    assert.deepEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30'].map((d) => F.canHead(d)), [false, true, true, false]);
    assert.ok(/คุณได้รับมอบสิทธิ์/.test(F.dgHtml('2026-12-28')) && !/data-dg-new/.test(F.dgHtml('2026-12-28')));
    Store.profile = { id: 'other', role: 'grade_head', name: 'o' }; assert.ok(!F.canHead('2026-12-28'), 'another head reads only');
    assert.ok(F.dgHtml('2026-12-28').includes('นาย&lt;b&gt;ก') && /ดูได้อย่างเดียว/.test(F.dgHtml('2026-12-30')));
    Store.profile = { id: 'a', role: 'admin', name: 'a' }; F.setDg({ can: true, people: [], list: L }); assert.ok(F.canHead('2026-12-30') && /data-dg-new/.test(F.dgHtml('2026-12-30')));
    F.setDg(null); assert.ok(!F.canHead('2026-12-28'), 'not loaded = no right');
  },
  'เมนูสำรวจ: summary by room = all studying students of the room under its teachers\' choice; two advisors who differ = newer counts (17 Dec 2026)': () => {
    const P = ctx.PollApp, p = { id: 'p1', choices: [{ id: 'none', label: 'ไม่มี' }, { id: 'bbq', label: 'หมูกระทะ' }] };
    const studs = [...Array(30)].map((_, i) => ({ grade: 1, room: 1 + (i % 3) })).concat([...Array(5)].map(() => ({ grade: 2, room: 1 })));
    const ans = [{ poll_id: 'p1', grade: 1, room: 1, choice: 'bbq', at: '2026-12-10T01:00:00Z' }, { poll_id: 'p1', grade: 1, room: 1, choice: 'none', at: '2026-12-11T01:00:00Z' },
      { poll_id: 'p1', grade: 1, room: 2, choice: 'bbq', at: '2026-12-10T01:00:00Z' }, { poll_id: 'p1', grade: 1, room: 2, choice: 'bbq', at: '2026-12-11T01:00:00Z' },
      { poll_id: 'p1', grade: 2, room: 1, choice: 'bbq', student_id: '1' }, { poll_id: 'other', grade: 1, room: 3, choice: 'bbq' }];
    const s = P._test.roomSummary(p, ans, studs);
    assert.equal(s.byChoice.none, 10); assert.equal(s.byChoice['none#'], 1); assert.equal(s.byChoice.bbq, 10); assert.equal(s.byChoice['bbq#'], 1);
    assert.equal(s.byChoice._none, 15); assert.equal(s.byChoice['_none#'], 2);
    assert.equal(s.roomsDone, 2); assert.equal(s.rooms, 4); assert.equal(s.studsDone, 20); assert.equal(s.studs, 35);
    assert.equal(s.byGrade[1].done, 2); assert.equal(s.byGrade[1].rooms, 3); assert.equal(s.byGrade[2]._none, 5);
    assert.equal(s.differ.length, 1); assert.equal(s.differ[0].room, 1);
  },
  'เมนูสำรวจ: counts per choice and grade, rooms not answered, bell = own unanswered rooms, menu only while open (8 Dec 2026)': () => {
    const P = ctx.PollApp, a = ctx.Apps.get('poll');
    assert.equal(typeof a.report, 'function'); assert.equal(a.name, 'สำรวจ');
    const p = { id: 'p1', status: 'open', title: 't', choices: [{ id: 'none', label: 'ไม่มี' }, { id: 'bbq', label: 'หมูกระทะ' }], rules: ['r'] };
    const ans = [{ poll_id: 'p1', grade: 1, room: 1, choice: 'bbq', by_user: 't1' }, { poll_id: 'p1', grade: 1, room: 2, choice: 'none', by_user: 'x' }, { poll_id: 'other', grade: 2, room: 1, choice: 'bbq', by_user: 't1' }];
    const s = P._test.summary(p, ans, [{ grade: 1, room: 1 }, { grade: 1, room: 2 }, { grade: 2, room: 1 }]);
    assert.equal(JSON.stringify(s.byChoice), '{"none":1,"bbq":1}'); assert.equal(s.byGrade[1].bbq, 1); assert.equal(s.byGrade[2]._none, 1);
    assert.equal(JSON.stringify(s.missing), '[{"grade":2,"room":1}]'); assert.equal(s.total, 3); assert.equal(s.answered, 2);
    Store.profile = { id: 't1', role: 'teacher', name: 'ครู' };
    Store.data.teacherRooms = [{ userId: 't1', grade: 1, room: 1 }, { userId: 't1', grade: 2, room: 1 }];
    P._test.set([p], ans);
    assert.equal(P.forMe().map((x) => x.grade + '/' + x.room).join(), '2/1'); assert.equal(P.show(), true);
    P._test.set([{ ...p, status: 'closed' }], ans);
    assert.equal(P.forMe().length, 0); assert.equal(P.show(), false);
    P._test.set([{ ...p, closes_at: '2000-01-01T00:00:00Z' }], ans);
    assert.equal(P.show(), false, 'past its closing time = closed');
    Store.profile = { id: 'u', role: 'admin', name: 'ทดสอบ' }; assert.equal(P.show(), true);
    // round 2: each advisor answers — the co-advisor's answer does not count as mine
    P._test.set([p], [{ poll_id: 'p1', grade: 2, room: 1, choice: 'bbq', by_user: 'other-teacher' }]);
    Store.profile = { id: 't1', role: 'teacher', name: 'ครู' };
    assert.equal(P.forMe().length, 2, 'both own rooms still wait for my own answer');
    P._test.set([{ ...p, audience: 'student' }], []);
    assert.equal(P.forMe().length, 0, 'a student-only survey is not in the teacher bell');
    const ss = P._test.studentSummary({ ...p, audience: 'both' }, [{ poll_id: 'p1', grade: 1, room: 1, choice: 'bbq', student_id: '30001' }, { poll_id: 'p1', grade: 1, room: 1, choice: 'x', by_user: 't1' }],
      [{ id: '30001', grade: 1, room: 1 }, { id: '30002', grade: 1, room: 1 }]);
    assert.equal(ss.answered, 1); assert.equal(ss.total, 2); assert.equal(ss.byGrade[1]._none, 1); assert.equal(ss.rooms[0].answered, 1);
    // the student page: one form per own child, values escaped, unanswered survey in the student bell
    const Pa = ctx.Parent;
    Pa._test.set([], [], [{ id: '30001', prefix: 'ด.ช.', first: '<b>', last: 'x', grade: 1, room: 1 }], [], null, [], [{ id: 'q1', title: '<i>t', choices: p.choices, rules: ['r'], answers: [] }]);
    const card = Pa._test.pollCard();
    assert.match(card, /data-pv-poll="q1"/); assert.match(card, /&lt;b&gt;/); assert.ok(!card.includes('<i>t') && !card.includes('<b>x'));
    assert.ok(Pa._test.pvBellItems().some((x) => x.key === 'pl:q1:30001'));
    Pa._test.set([], [], [], [], null, [], []);
    Store.profile = { id: 'u', role: 'admin', name: 'ทดสอบ' };
    P._test.set([], []); Store.data.teacherRooms = [];
  },
  'parent page: a new item in the lost & found gallery shows in every student bell, not their own find, not old ones (8 Dec 2026)': () => {
    const T = ctx.Parent._test, keep = ctx.localStorage, mem = new Map();
    ctx.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
    const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
    const g = (id, d) => ({ id, found_date: d, category: 'phone', place: '<b>โรงอาหาร' });
    T.set([], [], [{ id: '30001' }], [], { mine: [{ id: 'own', role: 'finder', status: 'stored', category: 'phone' }], gallery: [g('a', today), g('own', today), g('old', '2020-01-01')] });
    const it = T.pvBellItems().filter((x) => x.key.startsWith('lg:'));
    assert.equal(JSON.stringify(it.map((x) => x.key)), '["lg:a"]'); assert.equal(it[0].go, 'gallery');
    assert.doesNotMatch(it[0].text, /โรงอาหาร/, 'students never see where it was found (9 Dec 2026)');
    assert.doesNotMatch(read('parent.js'), /lf-place/, 'no place on the student gallery');
    ctx.localStorage.setItem('sa-pv-seen', JSON.stringify({ 'lg:a': 1 }));
    assert.equal(T.pvBellItems().filter((x) => x.key.startsWith('lg:')).length, 0);
    T.set([], [], [], []); ctx.localStorage = keep;
  },
  'leave pickup photo retake (9 Dec 2026): teacher asks, approval waits, student gets a button + bell line, text escaped': () => {
    const T = ctx.Parent._test, keep = ctx.localStorage, mem = new Map();
    ctx.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
    const today = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
    const lv = { id: 'L1', student_id: '30001', leave_date: today, status: 'pending', reason: 'sick', photo_retake: '<b>ไม่ใช่ผู้ปกครอง', mine: true };
    T.set([lv], [], [{ id: '30001' }], []);
    const h = T.leaveCard({ id: '30001' });
    assert.match(h, /data-pv-retake="L1"/); assert.doesNotMatch(h, /<b>ไม่ใช่/);
    const b = T.pvBellItems().filter((x) => x.key === 'rt:L1');
    assert.equal(b.length, 1); assert.equal(b[0].target, 'pv-lv-L1');
    T.set([{ ...lv, status: 'approved' }], [], [{ id: '30001' }], []);
    assert.doesNotMatch(T.leaveCard({ id: '30001' }), /data-pv-retake/);
    assert.equal(T.pvBellItems().filter((x) => x.key === 'rt:L1').length, 0);
    T.set([], [], [], []); ctx.localStorage = keep;
    const src = read('leave.js');
    assert.match(src, /data-lv-retake/); assert.match(src, /photoRetake\) \{ toast\('รอนักเรียนถ่ายรูปผู้มารับใหม่/);
    assert.match(read('store.js'), /\['photoRetake', 'photo_retake'\]/);
  },
  'roles: executive reads everything but is read-only in the site; registry menu shown': () => {
    const keep = Store.profile;
    Store.profile = { id: 'e', role: 'executive', apps: {} };
    assert.ok(Store.readsAll()); assert.ok(Store.readOnly()); assert.ok(!Store.isAdmin());
    Store.profile = { id: 'g', role: 'grade_head', apps: {} };
    assert.ok(!Store.readOnly());
    Store.profile = keep;
    assert.ok(ctx.Pages.ROLES.executive && ctx.Pages.ROLES.security);
  },
  'nurse insurance: header found below the title rows, staff skipped, IDs cleaned, short IDs kept aside, notice escaped': () => {
    const t = ctx.NurseApp._test;
    const rows = [['ชื่อผู้ถือกรมธรรม์'], [''], ['ที่อยู่'], ['ID ', 'ลำดับ', 'ชื่อ', 'ชั้นเรียน'],
      ['1100000000001', '1', 'ก', 'ม.1/1'], ['1-1000-00000-00-2', '2', 'ข', 'ม.6/10'], ['a1234567890bc', '3', 'ค', 'ม.4/2'],
      ['3100000000009', '4', 'ครู', 'บุคลากร'], ['12345', '5', 'ง', 'ม.2/1'], ['1100000000001', '6', 'ซ้ำ', 'ม.1/1'], ['', '', '', '']];
    const r = t.insuranceRows(rows);
    assert.deepEqual([...r.cids], ['1100000000001', '1100000000002', 'A1234567890BC']);
    assert.equal(r.staff, 1); assert.equal(r.bad.length, 1); assert.equal(r.rows.get('1100000000002')[2], 'ข');
    assert.equal(t.insuranceRows([['a'], ['b']]), null);
    assert.match(t.insuranceHtml({ insurance: null, insuranceYear: 2569 }), /ยังไม่จ่าย/);
    const h = t.insuranceHtml({ insurance: { year: 2569, insurer: '<b>x' }, insuranceYear: 2569 });
    assert.match(h, /จ่ายแล้ว/); assert.ok(!h.includes('<b>x'));
    assert.equal(t.insuranceHtml(null), '');
  },
  'nurse vitals: limits, old visits keep their temperature, values are escaped': () => {
    const t = ctx.NurseApp._test;
    for (const [k, v, f] of [['temp', 37.4, ''], ['temp', 37.5, '↑'], ['pulse', 100, ''], ['pulse', 101, '↑'], ['pulse', 59, '↓'], ['sys', 130, '↑'], ['dia', 59, '↓'], ['spo2', 94, '↓'], ['spo2', 100, '']]) assert.equal(t.flag(k, v), f, k + v);
    assert.equal(t.measures({ at: 'a', temp: 38, vitals: null })[0].temp, 38);
    assert.equal(t.measures({ temp: null, vitals: null }).length, 0);
    assert.ok(!t.vitalChips({ sys: '<b>', dia: 1, pulse: '<i>' }).includes('<b>'));
    assert.ok(t.badBp({ sys: '120', dia: '' })); assert.ok(t.badBp({ sys: '80', dia: '120' })); assert.ok(!t.badBp({ sys: '120', dia: '80' })); assert.ok(!t.badBp({}));
  },
  'nurse follow-up: weekends move to Monday, an unchanged appointment is not sent again': () => {
    const t = ctx.NurseApp._test, wed = new Date(2026, 10, 25, 9);
    assert.deepEqual([1, 3, 4, 7].map((n) => t.dayAdd(n, wed)), ['2026-11-26', '2026-11-30', '2026-11-30', '2026-12-02']);
    const x = { followAt: '2026-11-30', followFor: 'ล้างแผล' };
    assert.deepEqual(Object.keys(t.followVals({ followDate: '2026-11-30', followFor: 'ล้างแผล ' }, x)), []);
    assert.deepEqual(Object.keys(t.followVals({ followDate: '', followFor: '' }, x)), []);
    assert.equal(t.followVals({ followDate: '2026-12-01', followFor: '' }, x).follow_date, '2026-12-01');
    assert.ok(t.isDue({ status: 'missed', at: '2999-01-01' })); assert.ok(!t.isDue({ status: 'scheduled', at: '2999-01-01' }));
  },
  'import เลขที่: matched by national ID found by its values, only the number changes, bad rows skipped without showing IDs': () => {
    Store.data.students = [
      { id: '40001', cid: '1100000000011', first: 'ก', last: 'ข', grade: 4, room: 1, no: 5, status: 'studying', guardian: 'x' },
      { id: '40002', cid: '1100000000022', first: 'ค', last: 'ง', grade: 4, room: 1, no: 2, status: 'studying' },
      { id: '40003', cid: '1100000000033', first: 'จ', last: 'ฉ', grade: 4, room: 2, no: 1, status: 'studying' },
      { id: '40004', cid: '1100000000044', first: 'ช', last: 'ซ', grade: 4, room: 1, no: 3, status: 'studying' }];
    const sheets = [
      { name: 'Sheet4', rows: [['เลขที่', 'รหัสประจำตัว'], ['1', '40001']] },
      { name: 'Sheet1', rows: [[''], ['เลขประจำตัวนักเรียน', 'ชั้น', 'ห้อง', 'เลขที่', 'อื่น'],
        ['1100000000011', 'ม.4', '1', '1', 'a'],
        ['1100000000022', 'ม.4', '1', '2', 'b'],
        ['1100000000033', 'ม.4', '1', '7', 'c'],
        ['1100000000044', 'ม.4', '1', '0', 'd'],
        ['1100000000099', 'ม.4', '1', '9', 'e'],
        ['123', 'ม.4', '1', '4', 'f']] }];
    const r = Pages.numberRows(sheets);
    assert.equal(r.sheet, 'Sheet1');
    assert.equal(JSON.stringify(r.out.map((s) => [s.id, s.no])), JSON.stringify([['40001', 1]]));
    assert.equal(r.out[0].guardian, 'x'); assert.equal(r.same, 1);
    assert.equal(JSON.stringify(r.skipped.map(([, id, why]) => [id, why.split(' ')[0]])), JSON.stringify([['40003', 'ห้องในไฟล์'], ['40004', 'เลขที่ว่างหรือไม่ถูกต้อง'], ['', 'ไม่พบเลขบัตรนี้ในทะเบียน'], ['', 'เลขบัตรประชาชนไม่ครบ']]));
    assert.ok(!JSON.stringify(r.skipped).includes('1100000000'));
    assert.match(Pages.numberRows([{ name: 'x', rows: [['เลขที่', 'ชื่อ'], ['1', 'a']] }]).error, /ไม่พบชีต/);
  },
  'students online (8 Dec 2026): student pages ping, the admin gets a count only (total + per grade)': async () => {
    ctx.document.hidden = false;
    Store.profile = { id: 'p', role: 'parent', name: 'x' }; Store.pingAt = 0; calls = [];
    Store.presencePing(); assert.ok(calls.some((c) => c.table.startsWith('rpc:presence_ping')), 'student page pings');
    Store.profile = { id: 'u', role: 'admin', name: 'x' };
    answer = (c) => (c.table.startsWith('rpc:student_online_now') ? { data: { total: 3, grades: { 1: 2, 4: 1 } }, error: null } : { data: [], error: null });
    await Store.loadOnline(); assert.equal(Store.studentsOnline.total, 3);
    const src = read('pages.js'); assert.match(src, /นักเรียนออนไลน์ตอนนี้/); assert.match(src, /'ม\.' \+ k/);
  },
  'student page layout (11 Dec 2026): name card first, one score hero opening a window, no file button / lost card on the page, care instead of the bell, home pin only for open grades; names escaped': () => {
    const P = ctx.Parent._test;
    ctx.LeaveApp = ctx.LeaveApp || {};
    const kid = { id: '69101', prefix: 'ด.ช.', first: 'ก<b>', last: 'ข', grade: 1, room: 1, no: 1, score: 92, baseScore: 100, term: '2/2569', behavior: [] };
    P.set([], [], [kid], [], { me: '69101', mine: [], gallery: [] }, [], []);
    P.setPin({ grades: [2], care: true, pins: [] });
    const v = { enabled: true, students: [kid] }, h = P.childCard(kid, true), bar = P.tabBar(v);
    assert.doesNotMatch(h, /ก<b>/); assert.match(h, /ก&lt;b&gt;/);
    assert.ok(h.indexOf('pv-hero') < h.indexOf('pv-score-hero'), 'name card before the score card');
    assert.match(h, /<b>92<\/b> \/ 100/); assert.match(h, /data-pv-score="69101"/);
    assert.doesNotMatch(h, /pv-scorecard|pv-behavior|id="pv-lost"|ยื่นขออนุญาตออก</);
    assert.match(h, /data-pv-care="69101"/); assert.match(h, /data-pv-lost/); assert.doesNotMatch(h, /data-pv-pin/);
    assert.equal(P.pinHtml(kid), '');
    P.setPin({ grades: [1], care: true, pins: [] });
    assert.match(P.childCard(kid, true), /data-pv-pin="69101"/); assert.match(P.pinHtml(kid), /ปักพิกัดบ้าน/);
    P.setPin({ grades: [1], care: false, pins: [] }); assert.equal(P.pinHtml(kid), '');
    P.setPin(null);
    assert.equal((bar.match(/<button /g) || []).length, 5); assert.match(bar, /class="tb-main"/); assert.match(bar, /data-pv-leave="69101"/);
    assert.match(bar, /data-pv-care="69101"/); assert.doesNotMatch(bar, /data-pv-bell|แจ้งเตือน/);
  },
  'student app access (14 Dec 2026): a closed grade hides the leave button / card / round tab; the admin card sets grades; the database checks every parent function': () => {
    const P = ctx.Parent._test;
    ctx.LeaveApp = ctx.LeaveApp || {};
    const kid = { id: '69101', prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 1, room: 1, no: 1, score: 92, baseScore: 100, term: '2/2569', behavior: [] };
    P.set([], [], [kid], [], null, [], []);
    P.setApps({ '69101': { leave: false, lost: true, behavior: true, nurse: true, care: true } });
    assert.doesNotMatch(P.childCard(kid, true), /data-pv-leave/); assert.doesNotMatch(P.tabBar({ students: [kid] }), /data-pv-leave/);
    P.setApps(null);
    assert.match(P.childCard(kid, true), /data-pv-leave="69101"/, 'no answer = show, the database decides');
    Store.profile = { id: 'u', role: 'admin', name: 'x' };
    Store.data.settings.studentApps = { leave: [4, 5, 6], lost: [] };
    const h = Pages.studentAppsCard(true);
    assert.match(h, /เฉพาะ ม\.4, ม\.5, ม\.6/); assert.match(h, /ครูใช้อย่างเดียว · นักเรียนไม่เห็น/);
    assert.equal((h.match(/data-sa-app="behavior" data-sa-g="\d" checked/g) || []).length, 6, 'missing key = every grade');
    const sql = fs.readFileSync(new URL('../../db/migrations/20261214100000_student_app_access.sql', import.meta.url), 'utf8');
    for (const f of ['parent_leave_save', 'parent_leave_photo', 'pk04_task_submit', 'lost_found_save', 'parent_leave_list', 'parent_nurse_list', 'parent_inquiry_list', 'parent_pk04_list', 'parent_lost_list']) assert.ok(sql.includes(f), f);
    delete Store.data.settings.studentApps;
  },
  'iPhone photo attach (11 Dec 2026): found-item / hand-back / ปค.04 photo inputs do not force the camera; an unreadable photo falls back before failing': () => {
    for (const f of ['parent.js', 'lost.js']) assert.doesNotMatch(read(f), /capture="environment"/, f);
    const ui = read('ui.js'); assert.match(ui, /createImageBitmap\(file\)/); assert.match(ui, /file\.size <= 5 \* 1024 \* 1024\) resolve\(file\)/);
  },
  'subject teacher (11 Dec 2026): the picker card of a taught student shows only the guardian phone the database sent (no name)': () => {
    const c = UI.studentCard({ id: '30001', prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 1, room: 1, no: 1, mine: false, guardian: '', guardianPhone: '081-234-5678', studentPhone: '', fatherPhone: '', motherPhone: '' });
    assert.match(c, /href="tel:0812345678"/); assert.match(c, /ผู้ปกครอง · 081-234-5678/); assert.match(c, /เบอร์อื่นเห็นได้เฉพาะครูที่ปรึกษา/);
    assert.match(UI.studentCard({ id: '30003', prefix: 'ด.ช.', first: 'จ', last: 'ฉ', grade: 1, room: 1, no: 3, mine: false, photoPath: '30003.jpg' }), /data-photo="30003\.jpg"/, 'taught student photo shown');
    const n = UI.studentCard({ id: '30002', prefix: 'ด.ช.', first: 'ค', last: 'ง', grade: 1, room: 1, no: 2, mine: false, studentPhone: '' });
    assert.doesNotMatch(n, /href="tel:/); assert.match(n, /เบอร์โทรและรูปถ่ายเห็นได้เฉพาะครูที่ดูแล/);
  },
  'student page back button (25 Dec 2026): in the top bar, only on a student page, returns to the page it was opened from': () => {
    const m = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8'), h = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    if (!/class="btn blue sm back-btn" data-action="page-back"[^>]*hidden/.test(h)) throw new Error('no button');
    if (!m.includes("'.topbar .back-btn').hidden = !path.startsWith('student/')") || !/rememberBack\(location\.hash\);\s+curRoute = location\.hash/.test(m)) throw new Error('not wired');
  },
  'phone app look (11 Dec 2026): home has the greeting / waiting-tasks card / app shortcuts, name escaped; index has the 5-item bottom bar': () => {
    Store.profile = { id: 't', role: 'teacher', name: 'ครู <b>x' }; Store.data.teacherRooms = []; Store.data.teacherGrades = [];
    const h = Pages.mHomeHtml();
    assert.match(h, /class="m-home"/); assert.match(h, /data-m-tasks/); assert.match(h, /data-action="bell" data-m-bell/);
    assert.doesNotMatch(h, /ครู <b>x/); assert.match(h, /ครู &lt;b&gt;x/);
    for (const a of ctx.Apps.enabled()) assert.ok(h.includes(`href="#/apps/${a.id}"`), a.id);
    const ix = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'), bar = ix.slice(ix.indexOf('<nav class="tabbar"'), ix.indexOf('</nav>', ix.indexOf('<nav class="tabbar"')));
    assert.equal((bar.match(/<(a|button) /g) || []).length, 5); assert.match(bar, /data-action="toggle-nav"/); assert.match(bar, /class="tb-bell" data-action="bell"/);
  },
  'bell (11 Dec 2026): the home card shows the same new count as the bell, a clear button hides received notices (main.js source)': () => {
    const m = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
    assert.match(m, /\[data-m-tasks\]'\)\.forEach\(\(x\) => \{ x\.textContent = n\.toLocaleString/, 'hero = the bell number, not every waiting task');
    assert.match(m, /data-bell-clear/); assert.match(m, /Store\.noticesClear\(before\)/, 'clears on the server (every device)'); assert.match(m, /const n = taskCount\(bellItems\(\)\) \+ shown\(\)/, 'cleared notices no longer count');
  },
  'student / parent bell has a clear button that marks every shown item read (parent.js source)': () => {
    const m = fs.readFileSync(new URL('../js/parent.js', import.meta.url), 'utf8');
    assert.match(m, /data-bell-clear>ล้างการแจ้งเตือน/); assert.match(m, /items\.forEach\(\(x\) => markSeen\(x\.key, x\.val\)\)/);
  },
  'search results: a tappable phone (guardian, else mother / father / student), no link inside a link, no empty () (12 Dec 2026)': () => {
    const src = read('../js/pages.js'), css = read('../css/styles.css');
    assert.match(src, /<div class="list-row sr-row">/);
    const st = { guardianPhone: '', motherPhone: '089-111-2222', id: '1' };
    assert.match(UI.phoneLine(st), /มารดา:<\/span> <a class="tel-link mono" href="tel:0891112222"/); assert.equal(UI.phoneLine({ id: '2' }), '');
    assert.match(UI.phoneLine({ guardianPhone: '081-000-0000<b>' }), /&lt;b&gt;|tel:0810000000/); assert.doesNotMatch(UI.phoneLine({ guardianPhone: '081-000-0000<b>' }), /<b>/);
    // 12 Dec 2026 (second request): the same line in the home watch list, the registry list and the home-map "no pin" list
    assert.equal((src.match(/UI\.phoneLine\(s\)/g) || []).length, 3, 'search, watch list, registry');
    assert.match(read('../js/homemap.js'), /UI\.fullName\(s\)\)\}\$\{UI\.phoneLine\(s\)\}/); assert.match(src, /<th>เบอร์ติดต่อ<\/th>/);
    assert.match(src, /s\.nick \? ` <span class="muted small">\(\$\{esc\(s\.nick\)\}\)/);
    assert.match(css, /\.sr-row \.sr-link::after\{content:"";position:absolute;inset:0\}/); assert.match(css, /\.sr-row \.tel-link\{position:relative;z-index:1\}/);
  },
  'ผู้ช่วยเฝ้าระวัง: database signs join the home watch list with a tip, escaped, score not doubled; no signs = nothing extra (12 Dec 2026)': () => {
    Store.profile = { id: 't', role: 'teacher', name: 'x' }; Store.data.teacherRooms = [{ userId: 't', grade: 4, room: 1 }];
    Store.data.students = [{ id: '40001', prefix: 'นาย', first: 'ก', last: 'ค', grade: 4, room: 1, no: 1, status: 'studying', mine: true }];
    Store.data.settings.apps = {}; Store.data.care = { screenings: [] };
    Store.watch = new Map([['40001', [{ k: 'nurse', n: 4 }, { k: 'score', n: 70 }, { k: 'bogus<b>', n: 1 }]]]);
    const w = Pages.watchRows(Store.data.students);
    assert.equal(w.length, 1); assert.deepEqual(w[0].reasons.length, 1, 'nurse only: score comes from the page itself, unknown kinds dropped');
    assert.match(w[0].reasons[0], /ห้องพยาบาล 4 ครั้ง \/ 14 วัน/); assert.match(w[0].tips[0], /โทรคุยกับผู้ปกครอง/);
    Store.watch = null; assert.equal(Pages.watchRows(Store.data.students).length, 0);
    const src = read('../js/pages.js'); assert.match(src, /tips\.map\(esc\)/); assert.match(src, /ผู้ช่วยเฝ้าระวังตรวจสัญญาณเตือน/);
    const sql = read('../../db/migrations/20261212060000_watch_agent.sql');
    assert.match(sql, /revoke all on function public\.watch_mine\(\) from public, anon/); assert.match(sql, /set search_path to ''/);
    assert.doesNotMatch(sql, /push_notify\([^;]*fullName|first_name/);
  },
  'home: my homeroom shows only studying students of my room, in number order, names escaped': () => {
    Store.profile = { id: 't', role: 'teacher', name: 'x' }; Store.data.teacherRooms = [{ userId: 't', grade: 4, room: 1 }];
    Store.data.students = [
      { id: '40002', prefix: 'นาย', first: 'ข<b>', last: 'ค', nick: 'บี', grade: 4, room: 1, no: 2, advisor: 'ครู ก, ครู ข', status: 'studying' },
      { id: '40001', prefix: 'นางสาว', first: 'ก', last: 'ค', grade: 4, room: 1, no: 1, advisor: 'ครู ก, ครู ข', status: 'studying' },
      { id: '40003', prefix: 'นาย', first: 'ย้าย', last: 'ค', grade: 4, room: 1, no: 3, status: 'moved' },
      { id: '40100', prefix: 'นาย', first: 'อื่น', last: 'ค', grade: 4, room: 2, no: 1, status: 'studying' }];
    const h = Pages.myRoomsHtml();
    assert.match(h, /ม\.4\/1/); assert.match(h, /ครู ก · ครู ข/); assert.match(h, /ทั้งหมด 2 คน/); assert.match(h, /ชาย 1/); assert.match(h, /หญิง 1/);
    assert.ok(h.indexOf('40001') < h.indexOf('40002')); assert.doesNotMatch(h, /40003|40100/); assert.doesNotMatch(h, /ข<b>/);
    // 4 Dec 2026 cards: one per student, link to the page, guardian number tappable, no link nested in a link
    Store.data.students[0].guardianPhone = '081-234-5678';
    const c = Pages.myRoomsHtml();
    assert.equal((c.match(/class="stu-card"/g) || []).length, 2); assert.match(c, /href="#\/student\/40002"/); assert.match(c, /href="tel:0812345678"/);
    assert.doesNotMatch(c, /<a class="sc-link"[^>]*>[^<]*<a /);
    // 9 Dec 2026: no guardian number → mother's number, labelled; nothing at all → —
    Store.data.students[1].motherPhone = '089-111-2222';
    const cm = Pages.myRoomsHtml();
    assert.match(cm, /มารดา:<\/span> [^]*?href="tel:0891112222"/); assert.match(cm, /ผู้ปกครอง:<\/span> [^]*?href="tel:0812345678"/);
    delete Store.data.students[1].motherPhone; Store.data.students[0].guardianPhone = '';
    assert.match(Pages.myRoomsHtml(), /ผู้ปกครอง:<\/span> <span class="muted">—/);
    Store.data.students[0].guardianPhone = '081-234-5678';
    // homeroom teacher: photo button, no data edit (the database lets only own-grade heads / admins edit the registry); insurance line once loaded
    assert.match(c, /data-action="student-card-edit" data-id="40002"/); assert.doesNotMatch(c, /data-action="student-photo"|registry-edit/); assert.doesNotMatch(c, /ประกันอุบัติเหตุ/);
    assert.match(read('main.js'), /'student-card-edit': [^]*?pic && !edit\) return ACTIONS\['student-photo'\][^]*?edit && !pic\) return Pages\.studentDialog/);
    Store.insLoaded = true; Store.insurance = new Map([['40001', { insurer: 'ชับบ์<x>' }]]);
    const ci = Pages.myRoomsHtml();
    assert.match(ci, /จ่ายแล้ว/); assert.match(ci, /ยังไม่จ่าย/); assert.doesNotMatch(ci, /ชับบ์<x>/);
    Store.profile = { id: 't', role: 'grade_head', name: 'x' }; Store.data.teacherGrades = [{ userId: 't', grade: 4 }];
    assert.match(Pages.myRoomsHtml(), /data-action="student-card-edit" data-id="40001"/);
    Store.insLoaded = false; Store.insurance = new Map(); Store.data.teacherGrades = [];
    Store.data.teacherRooms = [];
    assert.equal(Pages.myRoomsHtml(), '');
  },
  'lazy app data: sign-in skips one-app lists and apps switched off; a page loads what it needs once; refresh skips unloaded lists': async () => {
    fresh();
    const settings = { id: 1, year: 2569, term: 2, apps: { care: true, nurse: true, counsel: true }, terms: {} };
    answer = (c) => ({ data: op(c, 'single') ? settings : [], error: null, count: 0 });
    Store.purgePhotos = async () => {};
    Store.profile = { id: 'u', role: 'teacher', name: 'x', apps: { drugs: false } };
    await Store.load();
    const tables = calls.map((c) => c.table);
    for (const t of ['care_visit_rooms', 'student_homes', 'care_visit_plans', 'survey_rounds', 'survey_responses', 'nurse_health', 'grade_staff', 'drug_cases']) assert.ok(!tables.includes(t), 'not at sign-in: ' + t);
    assert.ok(!tables.includes('rpc:nurse_now:null'), 'no resting board at sign-in');
    for (const t of ['behavior_records', 'care_screenings', 'nurse_visits', 'leave_requests']) assert.ok(tables.includes(t), 'home needs ' + t);
    assert.equal(Store.data.care.visitRooms, undefined, 'not loaded is not the same as empty');
    assert.equal(Store.ensurePage(''), null, 'home: nothing more to load');
    calls = [];
    await Store.ensurePage('apps/care');
    assert.deepEqual(calls.map((c) => c.table).sort(), ['care_visit_plans', 'care_visit_rooms', 'student_homes', 'survey_responses', 'survey_rounds']);
    assert.equal(Store.ensurePage('apps/care'), null, 'loaded once');
    assert.ok(Array.isArray(Store.data.care.visitRooms));
    calls = [];
    await Store.refresh('nurseNow', 'nurse');
    assert.deepEqual(calls.map((c) => c.table), ['nurse_visits'], 'refresh skips the board until the nurse app opened');
    calls = [];
    await Store.ensurePage('student/30001');
    assert.deepEqual(calls.map((c) => c.table), ['nurse_health'], 'student page: allergy card list');
    assert.equal(Store.pageKinds('teachers'), null, 'grade-staff list is admin only');
    calls = [];
    Store.profile.apps = {};
    await Store.ensurePage('apps/drugs');
    assert.ok(calls.some((c) => c.table === 'drug_cases'), 'an app switched on later loads when opened');
    const a = Store.ensurePage('apps/nurse'), b = Store.ensurePage('apps/nurse');
    assert.ok(a && a === b, 'two renders at once share one fetch');
    await a;
    assert.equal(Store.ensurePage('apps/nurse'), null, 'overlapping renders still end loaded (no endless "loading")');
    Store.drop('nurseHealth', 'x'); Store.merge('gradeStaff', []);
  },
  'app bundle: sign-in asks the database once for every app list, maps the rows, and falls back one by one for lists it did not return': async () => {
    fresh();
    const settings = { id: 1, year: 2569, term: 2, apps: {}, terms: {} };
    answer = (c) => {
      if (op(c, 'single')) return { data: settings, error: null };
      if (c.table.startsWith('rpc:app_bundle')) return { data: { records: [{ id: 'r1', student_id: '30001', points: -5, at: '2026-12-01T03:00:00Z' }], incidentPeople: [{ incident_id: 'i1', student_id: '30001', involvement: 'x' }], nurseFollow: [{ id: 'n1', student_id: '30001', follow_at: '2026-12-03', follow_for: 'f', follow_status: 'scheduled' }] }, error: null };
      return { data: [], error: null, count: 0 };
    };
    Store.purgePhotos = async () => {};
    Store.profile = { id: 'u', role: 'teacher', name: 'x', apps: {} };
    await Store.load();
    const bundle = calls.filter((c) => c.table.startsWith('rpc:app_bundle'));
    assert.equal(bundle.length, 1, 'one bundle call');
    const asked = JSON.parse(bundle[0].table.slice('rpc:app_bundle:'.length)).p_kinds;
    assert.ok(asked.includes('records') && asked.includes('leave') && !asked.includes('cases'), 'cases are counsellors / admins only');
    assert.ok(!asked.includes('students') && !asked.includes('nurseNow'), 'students and lazy lists are not in it');
    assert.equal(Store.data.behavior.records[0].studentId, '30001', 'table rows mapped like a direct select');
    assert.equal(Store.data.behavior.people[0].incidentId, 'i1');
    assert.equal(Store.data.nurseFollow[0].what, 'f');
    assert.ok(!calls.some((c) => c.table === 'behavior_records'), 'no second request for a list the bundle returned');
    assert.ok(calls.some((c) => c.table === 'leave_requests'), 'a list the bundle left out is fetched on its own');
    assert.equal((Store.data.cases || []).length, 0, 'not a counsellor: no cases');
    calls = [];
    await Store.refresh('leave');
    assert.deepEqual(calls.map((c) => c.table), ['leave_requests'], 'a single list keeps its own request');
  },
  'screening notes (3 Dec 2026): long notes are left out of the sign-in bundle and fetched for one student or the care app': async () => {
    fresh();
    const settings = { id: 1, year: 2569, term: 2, apps: {}, terms: {} };
    answer = (c) => {
      if (op(c, 'single')) return { data: settings, error: null };
      if (c.table.startsWith('rpc:app_bundle')) return { data: { screenings: { v: 1, t: ['x'], b: ['<b>ครู</b>'], r: [['s1', '30001', 1793426400, 0, 'risk', 0, 1], ['s2', '30002', 1793426400, 0, 'normal', 0, 'สั้น']] }, records: [] }, error: null };
      if (c.table === 'care_screenings') return { data: [{ id: 's1', note: 'ยาว '.repeat(30) }], error: null };
      return { data: [], error: null, count: 0 };
    };
    Store.purgePhotos = async () => {};
    Store.profile = { id: 'u', role: 'admin', name: 'x', apps: {} };
    await Store.load();
    const sc = Store.data.care.screenings;
    assert.equal(sc[0].noteCut, true); assert.equal(sc[0].at, '2026-10-31T06:00:00.000Z', 'epoch back to a date'); assert.equal(sc[0].tool, 'x'); assert.equal(sc[0].by, '<b>ครู</b>'); assert.equal(sc[0].studentId, '30001'); assert.ok(!sc[0].note, 'no long note at sign-in'); assert.equal(sc[1].note, 'สั้น');
    assert.equal(Store.ensureScreenNotes('30002'), null, 'nothing cut for that student: no request');
    calls = [];
    const w = Store.ensureScreenNotes('30001');
    assert.ok(w); await w;
    assert.equal(calls.length, 1); assert.ok(op(calls[0], 'eq'), 'one student only');
    assert.match(sc[0].note, /ยาว/); assert.equal(sc[0].noteCut, false);
    assert.equal(Store.ensureScreenNotes('30001'), null, 'loaded once');
    // the คัดกรอง table asks only for the rows of its shown page
    sc[1].noteCut = true; sc.push({ id: 's3', studentId: '30003', noteCut: true, note: '' });
    calls = [];
    await Store.ensureScreenNotes(null, ['s3']);
    assert.equal(calls.length, 1); const inn = op(calls[0], 'in'); assert.ok(inn && inn[2].length === 1 && inn[2][0] === 's3', 'only the asked row');
    assert.equal(sc[1].noteCut, true, 'rows not on the page stay cut');
    assert.equal(Store.ensureScreenNotes(null, ['s3']), null);
  },
  'discipline pass / fail: counts, review button only for heads of that grade, escaped, no points': async () => {
    fresh();
    const A = ctx.DisciplineApp;
    const G = 4, R = 12;
    Store.data.students.push({ id: '30002', first: 'ค', last: 'ง', grade: 4, room: 12, no: 2, status: 'studying' }, { id: '30003', first: 'จ', last: 'ฉ', grade: 4, room: 12, no: 3, status: 'studying' });
    const st = Store.activeStudents().filter((s) => s.grade === G && s.room === R);
    assert.equal(st.length >= 2, true, 'sample room has students');
    const c = { id: 'c1', grade: G, room: R, day: '2026-12-03', at: '2026-12-03T02:00:00Z', term: Store.termKey(), status: 'submitted', items: ['hair', 'nails'], by: '<b>ครู</b>', updatedAt: 'u',
      results: [{ student_id: st[0].id, r: { hair: 'fail', nails: 'pass' }, note: '<i>n</i>' }, { student_id: st[1].id, r: { hair: 'pass' } }], decisions: [] };
    assert.equal(A.stateOf(c.results[0]), 'fail'); assert.equal(A.stateOf(c.results[1]), 'pass'); assert.equal(A.stateOf({ r: {} }), '');
    const n = A.counts(c);
    assert.equal(n.pass, 1); assert.equal(n.fail, 1); assert.equal(n.total, n.pass + n.fail + n.none);
    Store.data.discipline = [c];
    Store.data.teacherGrades = [{ userId: 'g', grade: G }];
    Store.profile = { id: 'g', role: 'grade_head', name: 'x' };
    let h = A.checksTable([c]);
    assert.match(h, /data-action="discipline-review"/); assert.ok(!h.includes('<b>ครู</b>'));
    assert.equal(A.forMe().length, 1);
    assert.doesNotMatch(A.checksTable([{ ...c, grade: G === 6 ? 5 : G + 1 }]), /discipline-review/);
    Store.profile = { id: 't', role: 'teacher', name: 'x' };
    assert.doesNotMatch(A.checksTable([c]), /discipline-review/); assert.equal(A.forMe().length, 0);
    Store.profile = { id: 'a', role: 'admin', name: 'x' };
    assert.match(A.checksTable([c]), /discipline-review/);
    const tab = A.studentTab(st[0].id);
    assert.match(tab, /ทรงผม\/สีผม/); assert.ok(!tab.includes('<i>n</i>')); assert.match(tab, /รอหัวหน้าระดับ/);
    assert.equal(A.list(st[1].id).length, 0, 'passed students have no entry');
    calls = []; answer = (q) => q.table === 'discipline_checks' ? { data: [{ ...c, status: 'reviewed', decisions: [{ student_id: st[0].id, decision: 'deduct' }] }], error: null } : { data: null, error: null };
    await Store.reviewDiscipline('c1', { decisions: [{ student_id: st[0].id, decision: 'deduct' }], seen: 'u' });
    assert.deepEqual(calls.map((q) => q.table.split(':').slice(0, 2).join(':')), ['rpc:discipline_review', 'discipline_checks'], 'no behaviour records are touched');
    assert.match(A.studentTab(st[0].id), /ตัดคะแนน/);    // students left unmarked = not at school: counted and listed for the head
    const c2 = { ...c, id: 'c3', status: 'submitted', results: [{ student_id: st[0].id, r: { hair: 'fail' }, note: 'ป่วย<b>' }], decisions: [] };
    assert.equal(A.counts(c2).none, st.length - 1);
    assert.deepEqual(A.absentOf(c2).map((x) => x.s.id), st.slice(1).map((x) => x.id), 'the unmarked students are the absent ones');
    // โบว์นักเรียน only for girls (11 Dec 2026)
    assert.ok(A.noBow({ prefix: 'ด.ช.' }, 'bow')); assert.ok(A.noBow({ prefix: 'นาย' }, 'bow'));
    assert.ok(!A.noBow({ prefix: 'ด.ญ.' }, 'bow')); assert.ok(!A.noBow({ prefix: 'นางสาว' }, 'bow')); assert.ok(!A.noBow({ prefix: 'ด.ช.' }, 'hair'));
    assert.match(A.checksTable([c2]), new RegExp(`<b[^>]*>${st.length - 1}</b>`), 'absent count shown in red');
  },
  'discipline: only the chosen month is fetched, once; the homeroom teacher may edit a reviewed check (back to the head)': async () => {
    fresh();
    const A = ctx.DisciplineApp;
    const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
    const st = Store.activeStudents()[0];
    Store.data.teacherRooms = [{ userId: 't', grade: st.grade, room: st.room }];
    Store.profile = { id: 't', role: 'teacher', name: 'x' };
    assert.equal(A.need({ tab: 'room' }), null, 'this month comes with sign-in');
    assert.equal(A.need({ tab: 'review' }), null);
    calls = []; answer = () => ({ data: [], error: null });
    const w = A.need({ tab: 'room', month: '2026-01' });
    assert.ok(w, 'another month is fetched');
    assert.equal(A.need({ tab: 'room', month: '2026-01' }), w, 'a redraw while it loads shares the request');
    await w;
    assert.equal(A.need({ tab: 'people', month: '2026-01' }), null, 'fetched once');
    assert.equal(calls.filter((q) => q.table === 'discipline_checks').length, 1);
    const c = { id: 'c9', grade: st.grade, room: st.room, day, at: day + 'T02:00:00Z', term: Store.termKey(), status: 'reviewed', items: ['hair'], by: 'x', updatedAt: 'u',
      results: [{ student_id: st.id, r: { hair: 'fail' } }], decisions: [{ student_id: st.id, decision: 'warn' }], reviewedName: 'h' };
    const old = { ...c, id: 'c8', day: '2026-01-05' };
    Store.data.discipline = [c, old];
    assert.match(A.checksTable([c]), /title="แก้ไขผลตรวจ"/, 'own room, reviewed, recent → pencil');
    assert.doesNotMatch(A.checksTable([old]), /แก้ไขผลตรวจ/, 'older than 60 days → view only');
    assert.doesNotMatch(A.checksTable([{ ...c, room: st.room + 40 }]), /แก้ไขผลตรวจ/, 'not own room → view only');
    assert.equal(A.filter({ month: '2026-01' }).checks.length, 1, 'month filter');
    assert.equal(A.filter({ from: '2026-01-01', to: day }).checks.length, 2, 'date range');
  },
  'search card: none for homeroom teachers in any app, kept for nurse-room / counselling teachers and other roles': () => {
    const card = (id) => ctx.Apps.searchCard({ id, title: 't', typeLabel: 'x', typeHtml: '' });
    Store.profile = { id: 't', role: 'teacher', name: 'x' };
    for (const id of ['behavior', 'care', 'counsel', 'drugs', 'nurse', 'discipline', 'leave']) assert.equal(card(id), '', id);
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: { nurse_staff: true } };
    assert.match(card('nurse'), /data-search="nurse"/); assert.equal(card('drugs'), '');
    Store.profile = { id: 'g', role: 'grade_head', name: 'x' };
    assert.match(card('nurse'), /data-search="nurse"/);
  },
  'lost & found: staff gating, filter, escaped tiles, student card buttons by role and step, bell lines': () => {
    const L = ctx.LostApp, T = L._test, a = ctx.Apps.get('lost');
    assert.ok(a.staffOnly);
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: {} };
    assert.equal(L.staff(), false); assert.equal(a.show(), true); // 8 Dec 2026: every teacher may file a found item
    Store.profile.apps = { lost_staff: true }; assert.equal(L.staff(), true);
    Store.profile = { id: 'i', role: 'inspector', name: 'x', apps: {} }; assert.equal(L.staff(), true);
    Store.profile = { id: 'g', role: 'grade_head', name: 'x', apps: {} }; assert.equal(L.staff(), true); assert.equal(a.show(), true); // 8 Dec 2026
    const x = { id: 'a1', category: 'phone', found_date: '2026-12-04', found_time: '10:30:00', place: '<img src=x>โรงอาหาร', detail: '<script>', status: 'stored', photo: 'a1/found-1.jpg' };
    assert.ok(T.match(x, { cat: 'phone', from: '2026-12-01', to: '2026-12-04', place: 'โรงอาหาร' }));
    assert.ok(!T.match(x, { cat: 'keys' })); assert.ok(!T.match(x, { from: '2026-12-05' })); assert.ok(!T.match(x, { place: 'สนาม' }));
    const h = T.tile(x); assert.ok(!h.includes('<img src=x>')); assert.match(h, /data-pic="lost-photos:a1\/found-1-t.jpg" data-pic-alt="a1\/found-1.jpg"/);
    T.set([x, { ...x, id: 'b', status: 'submitted' }, { ...x, id: 'c', status: 'claimed' }]);
    assert.equal(L.forMe().length, 1); // 8 Dec 2026: only items waiting to be received (no online claims)
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: {} }; assert.equal(L.forMe().length, 0);
    // student page card
    const P = ctx.Parent._test, me = [{ id: '30001', name: 'ก', grade: 1, room: 1, no: 1, phone: '' }];
    P.set([], [], [], [], { me, gallery: [x], mine: [
      { ...x, id: 'f1', role: 'finder', status: 'submitted' }, { ...x, id: 'o1', role: 'owner', status: 'claimed', mine_claim: true },
      { ...x, id: 'o2', role: 'owner', status: 'returned', returned_at: new Date().toISOString() }, { ...x, id: 'f2', role: 'finder', status: 'stored', received_name: '<b>ครู</b>' }] });
    const c = P.lostCard();
    assert.ok(!c.includes('data-g="') && !c.includes('data-pic=')); assert.match(c, /data-pv-lf="gallery"[^>]*>.*ดูของที่มีคนเก็บได้ \(1\)/); // 11 Dec 2026: no pictures on the page, only after the button
    assert.match(c, /data-pv-lfa="cancel" data-id="f1"/); assert.ok(!/data-pv-lfa="(unclaim|confirm)"/.test(c)); // 8 Dec 2026: students never claim or confirm; the teacher records the return
    { const src = read('lost.js'); assert.match(src, /submitLabel: 'ยืนยันการรับของคืน'/);
      // 19 Dec 2026: student | staff | outsider; outsider needs phone, relation, ID-card tick and the item description; staff picked from lost_staff_names
      for (const k of ["['student', 'นักเรียน'", "['staff', 'ครู / บุคลากร'", "['outsider', 'บุคคลภายนอก'", "rpc('lost_staff_names')", 'idcheck: !!v.oid', "if (desc.length < 3)"]) assert.ok(src.includes(k), k); assert.ok(!src.includes('name="close"') && !src.includes("['claims'")); }
    assert.ok(!c.includes('<b>ครู</b>') && !c.includes('<img src=x>'));
    const keys = Array.from(P.pvBellItems()).map((i) => i.key);
    assert.ok(keys.includes('lf:o2') && keys.includes('lf:f2') && !keys.includes('lf:f1'));
    P.set([], [], [], [], { me, mine: [], gallery: Array.from({ length: 9 }, (_, i) => ({ ...x, id: 'g' + i, found_date: '2026-12-0' + (i + 1) })) });
    const g = P.lostCard(); assert.ok(!g.includes('data-g="')); assert.match(g, /<b>9<\/b> ชิ้น/);
    P.set([], [], [], [], { me, mine: [], gallery: [] }); assert.match(P.lostCard(), /ยังไม่มีของที่มีคนเก็บได้/);
    // 8 Dec 2026: found cash = no picture, no category word, only "มีผู้เก็บเงินได้"; legal warning on the card
    P.set([], [], [], [], { me, mine: [], gallery: [{ ...x, found_date: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }), id: 'cash1', category: 'cash', photo: null, detail: null }] });
    const cc = P.lostCard() + P.lfGrid([{ ...x, id: 'cash1', category: 'cash', photo: null, detail: null }]); assert.match(cc, /มีผู้เก็บเงินได้/); assert.ok(!cc.includes('data-pic=') && !cc.includes('>เงินสด<')); // the gallery tile (dialog)
    assert.match(cc, /ประกาศสำคัญ :<\/b> การสวมสิทธิ์ เพื่อนำสิ่งของของผู้อื่นเป็นของตนเองมีความผิดตามกฎหมาย ผู้กระทำผิดจะถูกดำเนินคดี/);
    assert.ok(Array.from(P.pvBellItems()).some((i) => i.key === 'lg:cash1' && /^มีผู้เก็บเงินได้/.test(i.text)));
    // 18 Dec 2026: นักเรียนทำความดี = items ห้องปกครอง received per student finder; cash total from the staff-entered amount
    { const it = (id, f, st, c, a, d) => ({ id, finder_id: f, finder_name: 'n' + f, finder_class: f === 'A' ? 'ม.1/1' : 'ม.4/2', status: st, category: c, amount: a, found_date: d || '2026-12-10' });
      const R = T.goodRows([it(1, 'A', 'stored', 'phone'), it(2, 'A', 'returned', 'cash', 500), it(3, 'A', 'submitted', 'cash', 900), it(4, 'B', 'stored', 'cash', 2000), it(5, 'B', 'cancelled', 'keys'), it(6, null, 'stored', 'keys'), it(7, 'A', 'stored', 'keys', null, '2026-11-01')], {});
      assert.equal(JSON.stringify(R.map((r) => [r.id, r.n, r.cash, r.back])), JSON.stringify([['A', 3, 500, 1], ['B', 1, 2000, 0]]));
      assert.equal(T.goodRows([it(1, 'A', 'stored', 'phone'), it(4, 'B', 'stored', 'cash', 2000)], { sort: 'cash' }).map((r) => r.id).join(), 'B,A');
      assert.equal(T.goodRows([it(1, 'A', 'stored', 'phone', null, '2026-11-01')], { from: '2026-12-01' }).length, 0);
      assert.equal(T.goodRows([it(1, 'A', 'stored', 'phone'), it(4, 'B', 'stored', 'cash', 1)], { grade: '4' }).map((r) => r.id).join(), 'B'); }
    // 18 Dec 2026: running number per category (หูฟัง 2/2569) on the student tile; cash keeps no category word on its own
    const nn = P.lfGrid([{ ...x, id: 'n1', category: 'earphones', cat_no: 2, cat_year: 2569 }, { ...x, id: 'n2', category: 'cash', photo: null, detail: null, cat_no: 3, cat_year: 2569 }]);
    assert.match(nn, /หูฟัง 2\/2569/); assert.match(nn, /มีผู้เก็บเงินได้ · เงินสด 3\/2569/);
    assert.match(read('lost.js'), /const nameOf = \(x\) => \(CATS\[x\.category\] \|\| ''\) \+ numOf\(x\)/);
    P.set([], [], [], [], null); assert.equal(P.lostCard(), '');
  },
  'lost & found: a teacher files a found item and sees only their own list; a staff filing shows no student id (8 Dec 2026)': () => {
    const L = ctx.LostApp, T = L._test, a = ctx.Apps.get('lost');
    Store.profile = { id: 't', role: 'teacher', name: 'ครู', apps: {} };
    const mine = { id: 'm1', category: 'phone', found_date: '2026-12-08', place: '<i>ห้อง 101</i>', status: 'submitted', photo: 'm1/found-1.jpg', by_user: 't',
      finder_id: null, finder_name: 'ครูสมมติ', finder_class: 'ครู / บุคลากร', log: [{ at: '2026-12-08T03:00:00Z', action: 'found_staff', by: 'ครูสมมติ' }] };
    T.set([mine], [{ id: 'g1', category: 'phone', found_date: '2026-12-09', photo: 'g1/found-1.jpg', detail: '<b>ดำ</b>' }, { id: 'g2', category: 'cash', found_date: '2026-12-09', photo: null }]);
    const pg = a.page({});
    // 10 Dec 2026: other teachers see the gallery the way students do (no place, cash without a picture)
    assert.match(pg.html, /รอเจ้าของมารับ \(2\)/); assert.match(pg.html, /data-lg="g1"/); assert.match(pg.html, /data-lg="g2"[\s\S]*มีผู้เก็บเงินได้/);
    assert.ok(read('lost.js').includes("Store.sb.rpc('lost_gallery')"));
    assert.match(pg.actions, /id="lf-new"/); assert.match(pg.html, /ของที่ฉันแจ้งเก็บได้/); assert.match(pg.html, /data-lf="m1"/);
    assert.ok(!pg.html.includes('<i>ห้อง 101</i>')); assert.ok(!pg.html.includes('tabs'));
    const d = T.details(mine);
    assert.ok(!d.includes('null')); assert.match(d, /ครู \/ บุคลากร/); assert.match(d, /ครูบันทึกของที่เก็บได้/);
    // 20 Dec 2026: a teacher files for an outsider: phone shown to staff (tap to call), name escaped, filer named
    const out = T.details({ ...mine, finder_kind: 'outsider', finder_name: '<b>สมศรี</b>', finder_class: 'บุคคลภายนอก · แม่ค้า', finder_phone: '0812345678', by_name: 'ครูสมมติ' });
    assert.ok(!out.includes('<b>สมศรี</b>')); assert.match(out, /ติดต่อผู้เก็บได้/); assert.match(out, /tel:0812345678/); assert.match(out, /ครูผู้บันทึก/);
    assert.ok(!T.details(mine).includes('ติดต่อผู้เก็บได้'));
    assert.ok(read('lost.js').includes("{ ...who, id, photo: path,"));
    Store.profile = { id: 'i', role: 'inspector', name: 'x', apps: {} };
    assert.match(a.page({}).actions, /id="lf-new"/);
  },
  'lost & found: the reminder reads the waiting items only on its notice, its page, a return to the tab or every 15 minutes (perf, 4 Dec 2026)': () => {
    const m = read('main.js');
    assert.ok(m.includes("x.tag === 'lost-new' || x.tag === 'lost-claim')) lostNews = true"));
    assert.ok(m.includes(String.raw`if (force === true || lostNews || tick % 15 === 0 || /^#\/apps\/lost/.test(h)) { lostNews = false; checkLost(false); }`));
    assert.ok(!m.includes(String.raw`due || /^#\/apps\/lost/`));
  },
  'ปค.03 and CCTV reminders read their lists only on their own notice, their page, a return to the tab or every 15 minutes (perf, 4 Dec 2026)': () => {
    const m = read('main.js');
    assert.ok(m.includes(String.raw`if (fresh.some((x) => /^cctv/.test(x.tag || ''))) cctvNews = true;`));
    assert.ok(m.includes(String.raw`if (fresh.some((x) => /^(inquiry|pk04)/.test(x.tag || ''))) inqNews = true;`));
    assert.ok(m.includes(String.raw`if (force === true || inqNews || tick % 15 === 0 || /^#\/apps\/behavior/.test(h)) { inqNews = false; checkInquiries(false); }`));
    assert.ok(m.includes(String.raw`if (force === true || cctvNews || tick % 15 === 0 || /^#\/apps\/cctv/.test(h)) { cctvNews = false; checkCctv(false); }`));
    assert.ok(!m.includes(String.raw`due || /^#\/apps\/behavior/`) && !m.includes(String.raw`due || /^#\/apps\/cctv/`));
    assert.ok(m.includes('    tick++;') && !m.includes('++tick % 5'));
  },
  'lost & found: the every-minute check reads only waiting items (id + status), then the page reads the full list again (perf, 4 Dec 2026)': async () => {
    const L = ctx.LostApp;
    Store.profile = { id: 'i', role: 'inspector', name: 'x', apps: {} };
    L._test.set([{ id: 'a', status: 'stored' }]);
    answer = () => ({ data: [{ id: 'b', status: 'submitted' }], error: null });
    await L.loadWaiting();
    const c = calls.find((q) => q.table === 'lost_items');
    assert.deepEqual(op(c, 'select'), ['select', 'id,status']); assert.equal(JSON.stringify(op(c, 'in')), '["in","status",["submitted"]]');
    assert.deepEqual(Array.from(L.forMe()).map((x) => x.id), ['b']); assert.equal(L.loaded(), false);
    await L.load(); assert.equal(L.loaded(), true);
  },
  'discipline live check (4 Dec 2026): a draft never reaches the grade head, the student page or the report; taps are saved and the live link is closed': () => {
    fresh();
    const A = ctx.DisciplineApp;
    Store.data.students.push({ id: '30002', first: 'ค', last: 'ง', grade: 4, room: 12, no: 2, status: 'studying' });
    const c = { id: 'd1', grade: 4, room: 12, day: '2026-12-04', at: '2026-12-04T02:00:00Z', term: Store.termKey(), status: 'draft', items: ['hair'], by: 'ครู', updatedAt: 'u',
      results: [{ student_id: '30002', r: { hair: 'fail' }, m: { hair: '<b>ครู ข</b>' }, note: '' }], decisions: [] };
    Store.data.discipline = [c];
    Store.data.teacherGrades = [{ userId: 'g', grade: 4 }];
    Store.profile = { id: 'g', role: 'grade_head', name: 'x' };
    const h = A.checksTable([c]);
    assert.doesNotMatch(h, /data-action="discipline-review"/); assert.match(h, /กำลังตรวจ/);
    assert.equal(A.forMe().length, 0); assert.equal(A.list('30002').length, 0);
    const src = read('discipline.js');
    assert.ok(src.includes("Store.markDiscipline({ grade, room: rm, day, ...p })"));
    assert.ok(src.includes("filter: 'day=eq.' + day") && src.includes('Store.sb.removeChannel(chan)'));
    assert.ok(read('inforeport.js').includes("c.status !== 'draft'"));
  },
  'discipline undo (15 Dec 2026): one step per tap / all pass / clear, capped, never overwrites a later change, locked with the dialog': () => {
    const src = read('discipline.js');
    assert.ok(src.includes('UNDO_MAX = 20') && src.includes('if (hist.length > UNDO_MAX) hist.shift()'), 'capped history');
    assert.ok(src.includes("if ((b.dataset.v || '') !== x.to) { skip++; return; }"), 'a cell changed since is left alone');
    assert.equal((src.match(/remember\(/g) || []).length, 3, 'tap, all pass, clear each record a step');
    assert.ok(src.includes('u.disabled = locked || !hist.length') && src.includes('#dc-clear, #dc-undo,'), 'disabled at 0 and when sent from the other device');
    assert.ok(src.includes('if (live) sendCells(back)'), 'undo saved like a tap');
  },
  'หน้าเสาธง คำร้อง (23 Dec 2026): own absent days, one open request, names / reasons escaped, only the affairs group decides': () => {
    const F = ctx.FlagApp._test, td = new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10);
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: {} }; Store.data.teacherRooms = [{ userId: 't', grade: 2, room: 1 }]; Store.data.teacherGrades = [];
    F.set([{ id: '1', day: td, grade: 2, entries: [{ u: 't', n: 'x', s: 'absent' }], by_name: 'h' }]); F.setAppeals([]);
    assert.deepEqual([...F.absentDays()], [td]); assert.ok(F.canFile(td)); assert.ok(!F.judge());
    assert.match(F.appealHtml(), /data-ap-new/); assert.doesNotMatch(F.appealHtml(), /รอพิจารณา \(/);
    const a = { id: 'a1', user_id: 't', by_name: 'ครู <b>', day: td, want: 'leave', reason: '<img src=x>', photos: [], status: 'pending' };
    F.setAppeals([a]); assert.ok(!F.canFile(td), 'one open request a day'); assert.match(F.appealHtml(), /รอพิจารณา/); assert.doesNotMatch(F.appealHtml(), /data-ap-act|<img src=x>|&lt;img/, 'own waiting request = the status only');
    F.setAppeals([{ ...a, status: 'rejected' }]); assert.ok(F.canFile(td), 'may file again after a refusal');
    Store.profile = { id: 'j', role: 'grade_head', name: 'j', apps: { affairs_head: true } }; assert.ok(!F.judge(), 'only admin / deputy / the switch (24 Dec 2026)');
    Store.profile.apps = { flag_judge: true }; F.setAppeals([{ ...a, photos: ['a1/proof-1-0.pdf'] }]); assert.match(F.appealHtml(), /fg-ap-pdf/);
    assert.ok(F.judge()); assert.match(F.appealHtml(), /data-ap-act="approve"/); assert.match(F.appealHtml(), /ครู &lt;b&gt;/); assert.doesNotMatch(F.appealHtml(), /<img src=x>/);
    F.setAppeals([{ ...a, user_id: 'j' }]); assert.doesNotMatch(F.appealHtml(), /data-ap-act="approve"/, 'never the own request');
    F.set([{ id: '1', day: td, grade: 2, entries: [{ u: 't', n: 'x', s: 'present' }], by_name: 'หัว<b>', saved_at: td + 'T01:33:00Z' }]);
    assert.match(F.dayBody(td, false), /บันทึกไปแล้วเมื่อ .* เวลา 08:33 น\. โดย หัว&lt;b&gt;/, 'who saved it and when (Bangkok)');
    { const src = read('flag.js'); assert.ok(/id="ap-photos"[^>]*required/.test(src) && src.includes("!files.length ? 'ต้องแนบ"), 'evidence required'); }
    // the app switched off for the person (25 Dec 2026): own statuses + คำร้อง still open, nothing else
    F.set([]); F.setAppeals([]); F.setMyDays([{ d: td, s: 'absent' }]); Store.profile = { id: 't', role: 'teacher', name: 'x', apps: { flag: false, flag_judge: true } };
    { const h = F.app.page({ tab: 'summary' }).html; assert.match(h, /data-ap-new/); assert.match(h, /สถานะของฉันล่าสุด/); assert.doesNotMatch(h, /สรุปผล/); assert.ok(!F.judge()); assert.ok(read('main.js').includes('Store.appOk(a.id) || a.own')); }
    F.setMyDays([]); F.set([]); F.setAppeals(null);
  },
  'คัดลอกอีเมลครู (24 Dec 2026): working approved staff only, once each, school addresses apart': () => {
    const u0 = Store.data.users, mk = (id, role, email, status) => ({ id, role, email, name: id, status });
    Store.data.users = [mk('1', 'teacher', 'A@thk.ac.th'), mk('2', 'admin', 'a@thk.ac.th '), mk('3', 'teacher', 'b@gmail.com'), mk('4', 'pending', 'p@thk.ac.th'), mk('5', 'parent', 'x@thk.ac.th'), mk('6', 'teacher', 'old@thk.ac.th', 'retired'), mk('7', 'teacher', 'bad,x@thk.ac.th'), mk('8', 'security', 'tv@thk.ac.th')];
    const E = ctx.Pages.staffEmails(); assert.deepEqual([[...E.school], [...E.other]], [['a@thk.ac.th'], ['b@gmail.com']]); Store.data.users = u0;
  },
  'ประกาศหน้าแรก (24 Dec 2026): escaped, hidden / expired only for admins, no signed links, only https links, teachers get no write buttons': () => {
    const A = ctx.Announce._test, r = { id: 'n1', title: '<b>x', body: '<img src=x>', url: 'https://a.b/c', files: [{ p: 'n1/1-0.pdf', n: 'a<i>.pdf' }], until: null, hidden: false, by_name: 'ผู้<u>', at: '2026-12-24T01:00:00Z' };
    Store.profile = { id: 't', role: 'teacher', name: 'x', apps: {} }; A.set([r, { ...r, id: 'n2', title: 'ลับ', hidden: true }, { ...r, id: 'n3', title: 'เก่า', until: '2020-01-01' }, { ...r, id: 'n4', title: 'ร้าย', url: 'javascript:alert(1)' }]);
    const h = A.cardHtml(); assert.doesNotMatch(h, /<b>x|<img src=x>|a<i>|<u>|ลับ|เก่า|data-an-edit|data-an-new|data-an-push|data-an-who|javascript:/); assert.match(h, /data-an-see[\s\S]*data-an-get/);
    A.set([]); assert.equal(A.cardHtml(), '', 'no card for a teacher without news');
    Store.profile.role = 'admin'; A.set([{ ...r, hidden: true }]); assert.match(A.cardHtml(), /ซ่อนอยู่[\s\S]*data-an-edit/); assert.doesNotMatch(A.cardHtml(), /data-an-push/, 'no notice for a hidden one'); A.set([r]); assert.match(A.cardHtml(), /data-an-push/); A.set(null);
    { const w = A.whoHtml([{ name: 'ก<b>', n: 2, last: '2026-12-24T01:00:00Z' }, { name: 'ข', n: 0 }], ''); assert.match(w, /เปิดแล้ว 1 คน[\s\S]*ก&lt;b&gt;[\s\S]*2 ครั้ง[\s\S]*ยังไม่เปิด 1 คน/); assert.match(A.whoHtml([{ name: 'ข', n: 0 }], 'zz'), /ยังไม่เปิด 0 คน/); }
    { const f = { ...r, id: 'n9', title: 'อนาคต', at: new Date(Date.now() + 864e5).toISOString(), notify_due: true, popup: true }; // scheduled + pop-up (28 Dec 2026)
      A.set([f]); assert.match(A.cardHtml(), /ตั้งเวลาไว้[\s\S]*data-an-prev/); assert.doesNotMatch(A.cardHtml(), /data-an-push|ยังไม่มีประกาศ/); Store.profile.role = 'teacher'; assert.equal(A.cardHtml(), '', 'a teacher never sees it early'); Store.profile.role = 'admin'; A.set(null);
      assert.doesNotMatch(A.popHtml(r), /<b>x|<img src=x>/); assert.match(A.popHtml({ title: 'สวัสดีปีใหม่ 2570', body: 'ก' }), /party-popper[\s\S]*ขอบคุณ/); }
    assert.doesNotMatch(read('announce.js'), /createSignedUrl|signedUrls\(/, 'a file never gets an address that works when passed on');
  },
  'flag check undo (15 Dec 2026): a step before every tap / ทุกคนมา / ยกเลิกทั้งหมด / add / remove, capped, notes typed later kept, reset with the form': () => {
    const src = read('flag.js');
    assert.ok(src.includes('UNDO_MAX = 20') && src.includes('if (form.hist.length > UNDO_MAX) form.hist.shift()'));
    assert.equal((src.match(/remember\(\);/g) || []).length, 5, 'tap, all, clear, add, remove');
    assert.ok(src.includes('const notes = new Map(form.rows.map((r) => [keyOf(r), r.note]))'), 'notes typed after the step stay');
    assert.ok(src.includes("hist: [], part }"), 'new form (another day / grade / after a save) starts with no history, on the homeroom tab');
    // two tabs (17 Dec 2026): heads apart; ทุกคนมา / ยกเลิกทั้งหมด only on the open tab; add-name on the homeroom tab
    assert.ok(src.includes("const inPart = (r, p) => (p === 'head' ? !!r.head : !r.head);"));
    assert.ok(src.includes("partIdx().forEach((i) => { form.rows[i].s = 'present'; })") && src.includes("partIdx().forEach((i) => { form.rows[i].s = ''; })"));
    assert.ok(src.includes("${f.part === 'teach' ? `<div class=\"fg-add\">"), 'add a typed name only on the homeroom tab');
    assert.ok(src.includes('b.disabled = !n') && src.includes("${n ? '' : 'disabled'}"), 'disabled at 0');
  },
  'discipline review undo (15 Dec 2026): a step only when the choices changed, read from the state before the tap, capped, untick still works': () => {
    const src = read('discipline.js');
    assert.ok(src.includes('data-rv-undo disabled'), 'starts disabled');
    assert.ok(src.includes('const step = (change) => { const before = pick(true); change(); if (pick(false) !== before)'), 'no-op taps are not steps');
    assert.ok(src.includes("if (r) { step(() => { if (r.dataset.was === '1') r.checked = false; }); return; }"), 'untick kept');
    assert.ok(src.includes('UNDO_MAX = 20, hist = [];') && src.includes('if (hist.length > UNDO_MAX) hist.shift(); } mark(); undoUi();'));
  },
  'ปค.04 undo (15 Dec 2026): UI.formUndo records a step per committed change, restores with input + change so the form follows, ignores its own restores': () => {
    const u = read('ui.js'), p = read('pk04.js');
    assert.ok(!p.includes('UI.formUndo(f);'), 'ปค.04 now gets it from UI.dialog like every form');
    assert.ok(u.includes("if (onSubmit && undo) setTimeout(() => { if (form.isConnected) formUndo(form, { auto: true }); }, 0);"), 'every form dialog');
    assert.ok(u.includes("if (auto && fields().length < 2) return null;") && u.includes("'hidden', 'password'"), 'not on password-only / one-box dialogs');
    assert.ok(read('discipline.js').split('undo: false').length === 3 && !read('apps.js').includes("footer, undo: false") && read('apps.js').includes("ก่อนหน้า</button>"), 'discipline forms have their own undo; the visit wizard steps say ก่อนหน้า');
    assert.ok(u.includes("form.addEventListener('focusin'"), 'a prefill is never undone');
    assert.ok(u.includes("if (restoring) return;") && u.includes("x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true }));"));
    assert.ok(u.includes("hist.push(last); if (hist.length > max) hist.shift();") && u.includes('function formUndo(form, { max = 20, host, auto = false } = {})'));
    assert.ok(/formUndo, shrinkImage/.test(u), 'exported');
  },
  'ปค.04: print escapes the form, blank pen-signature lines with the new deputy name; check-in sheet numbers approved days; review buttons only for the own-grade head; student card + bell': () => {
    const K = ctx.Pk04._test; Store.data.behavior.rules = [{ id: 'r1', code: '50.1.1', name: 'ทะเลาะวิวาท', points: -20 }];
    const x = { id: 'p1', student_id: '30001', day: '2026-12-04', term: '2/2569', house: '<i>แดง</i>', offense: 'ต่อย <script>', rule_id: 'r1', points: -20, warn: false, probation: true,
      report_days: 3, service_days: 0, activity: '', by_user: 'h', info: { prefix: 'ด.ช.', first: 'ก', last: 'ข', grade: 2, room: 5, no: 7, advisor: 'ครู ก, ครู ข', address: '1 <b>ถนน</b>', guardian: 'นาง ค (มารดา)', guardian_phone: '081-111-1111' } };
    const h = K.pk04(x);
    assert.ok(!h.includes('<script>') && !h.includes('<b>ถนน</b>') && !h.includes('<i>แดง</i>'));
    assert.match(h, /นายชาญณรงค์ รุ่งแสง/); assert.match(h, /รองผู้อำนวยการ กลุ่มบริหารกิจการนักเรียน/); assert.doesNotMatch(h, /อุดมทรัพย์|ครูปฏิบัติหน้าที่/);
    assert.doesNotMatch(h, /<img/, 'no on-screen signatures'); assert.match(h, /มารดา/); assert.match(h, /รายงานตัว 3 วัน/);
    // 9 Dec 2026: คณะสี is a list
    { const f = read('pk04.js'); assert.match(f, /<select class="select" name="house">/); assert.ok(f.includes("['เหลือง', 'เขียว', 'ฟ้า', 'ชมพู', 'แสด']")); }
    // 9 Dec 2026: form order ว่ากล่าวตักเตือน, รายงานตัว, บำเพ็ญประโยชน์, ทำทัณฑ์บน
    { const f = read('pk04.js'), i = ['name="warn"', "days('report')", "days('service')", 'name="probation"'].map((k) => f.indexOf(k)); assert.ok(i.every((v, j) => v > 0 && (j === 0 || v > i[j - 1])), 'order ' + i); }
    // 9 Dec 2026: homeroom names and the filer (grade head) printed under their lines; no SDC box
    assert.match(h, /ครูที่ปรึกษา<br>\( <span class="pk-u w">ครู ก \/ ครู ข<\/span>/); assert.doesNotMatch(h, /SDC/);
    assert.match(K.pk04({ ...x, by_name: 'หัว<b>หน้า' }), /หัวหน้าระดับชั้น\/รองหัวหน้าระดับชั้น<br>\( <span class="pk-u w">หัว&lt;b&gt;หน้า<\/span>/);
    const t = [{ id: 'a', pk04_id: 'p1', student_id: '30001', kind: 'report', day: '2026-12-05', at: '2026-12-05T00:30:00Z', status: 'approved', review_name: '<b>หน</b>', review_at: '2026-12-05T02:00:00Z' },
      { id: 'b', pk04_id: 'p1', student_id: '30001', kind: 'report', day: '2026-12-06', at: '2026-12-06T00:30:00Z', status: 'pending' }];
    K.set([x], t);
    const sh = K.sheet(x, 'report');
    assert.equal((sh.split('pk-days-tbl')[1].match(/<tr><td>/g) || []).length, 3, 'one row per day ordered'); assert.ok(!sh.includes('<b>หน</b>')); assert.match(sh, /รออนุมัติ/);
    Store.data.teacherGrades = [{ userId: 'g', grade: 2 }]; Store.profile = { id: 'g', role: 'grade_head', name: 'x' };
    assert.equal(K.canReview('30001'), Store.student('30001') ? Number(Store.student('30001').grade) === 2 : false);
    Store.profile = { id: 't', role: 'teacher', name: 'x' }; assert.equal(K.canReview('30001'), false); assert.equal(ctx.Pk04.forMe().length, 0);
    const P = ctx.Parent._test; P.set([], [], [], [], null, [{ id: 'p1', student_id: '30001', day: '2026-12-04', report_days: 3, service_days: 0, tasks: [{ id: 'r', kind: 'report', day: '2026-12-01', status: 'rejected', review_note: '<b>ชัด</b>' }] }]);
    const c = P.pkCard({ id: '30001' });
    assert.match(c, /data-pv-pk="report" data-id="p1"/); assert.ok(!c.includes('<b>ชัด</b>')); assert.equal(P.pkCard({ id: '99999' }), '');
    const keys = Array.from(P.pvBellItems()).map((i) => i.key); assert.ok(keys.includes('pko:p1') && keys.includes('pk:r'));
    const a = read('apps.js'); assert.equal((a.match(/\['pk04', 'แบบบันทึกพฤติกรรม \(ปค\.04\)'\]/g) || []).length, 2, 'tab in both tab bars');
    assert.equal((a.match(/data-action="pk04-new"/g) || []).length, 2, 'button next to บันทึกพฤติกรรม on every tab'); assert.ok(read('main.js').includes("'pk04-new': (el) => Pk04.openNew(S(el))"));
    assert.equal((a.match(/data-action="inquiry-new"/g) || []).length, 2); assert.ok(read('main.js').includes("'inquiry-new': (el) => Inquiry.openNew(S(el))"));
  },
  'API page: teachers scope can be issued, api_staff documented, curl lines keep their line breaks (4 Dec 2026)': () => {
    const k = read('apikeys.js');
    assert.ok(k.includes("'staff:read': ['รายชื่อครู") && k.includes("['students:contact', 'staff:read'].filter((k) => v[k])"));
    assert.ok(k.includes('<span class="mono">api_staff</span>') && k.includes('120 ครั้งต่อนาที'));
    assert.ok(!/[^\\]\\\n  -H/.test(k), 'a single backslash at a line end inside a template literal joins the lines');
  },
  'no บันทึกพฤติกรรม button anywhere (user, 4 Dec 2026: deductions only through ปค.04 / ปค.03 / discipline / drugs)': () => {
    for (const f of ['apps.js', 'pages.js', 'drugs.js', 'nurse.js', 'leave.js', 'discipline.js', 'counsel.js']) assert.ok(!read(f).includes('data-action="behavior-record"'), f);
  },
  'page-head and student-header buttons are coloured, not white / grey (user, 4 Dec 2026)': () => {
    const all = ['apps.js', 'pages.js', 'counsel.js', 'leave.js'].map(read).join(' ');
    for (const act of ['inquiry-new', 'pk04-new', 'room-auto', 'registry-import', 'registry-promote', 'report-export', 'drug-record', 'nurse-record', 'counsel-record', 'student-photo'])
      assert.doesNotMatch(all, new RegExp('class="btn (secondary|ghost)" data-action="' + act + '"'), act);
    assert.ok(read('leave.js').includes('<a class="btn green" href="#/gate"'));
  },
  'table pager: a table redrawn inside its .tbl-wrap gets ONE pager, the old one is removed (12 Dec 2026 "ขึ้นซ้อนกัน")': () => {
    const sibs = []; // elements placed after the wrap, in order
    const wrap = { get nextElementSibling() { return sibs[0] || null; }, after(el) { sibs.unshift(el); el.remove = () => sibs.splice(sibs.indexOf(el), 1); } };
    const mkEl = () => ({ classList: { _c: new Set(), contains(c) { return this._c.has(c); }, toggle() {}, remove() {}, add() {} }, set className(v) { v.split(' ').forEach((c) => this.classList._c.add(c)); } });
    const mkTable = () => { const rows = Array.from({ length: 12 }, () => ({ classList: { toggle() {}, remove() {} }, cells: [{ querySelector: () => null, textContent: 'x', childNodes: [] }] }));
      return { tBodies: [{ rows }], tHead: null, closest: (s) => (s === '.tbl-wrap' ? wrap : null), hasAttribute: () => false, querySelector: () => null }; };
    const doc = ctx.document, oldCreate = doc.createElement, oldQsa = doc.querySelectorAll;
    doc.createElement = mkEl; doc.querySelectorAll = () => [];
    try {
      const run = (t) => UI.paginate({ querySelectorAll: () => [t] });
      run(mkTable()); assert.equal(sibs.length, 1);
      run(mkTable()); assert.equal(sibs.length, 1, 'second draw of the list must not stack a second pager');
    } finally { doc.createElement = oldCreate; doc.querySelectorAll = oldQsa; }
  },
  'student teacher (role intern, 16 Dec 2026): own screen, not in the pending queue, no approve / push buttons': () => {
    const m = read('main.js');
    assert.ok(m.indexOf("if (p.role === 'intern') return internScreen(p);") > 0 && m.indexOf("if (p.role === 'intern') return internScreen(p);") < m.indexOf("return pendingScreen(p);"), 'intern routed before the pending screen');
    assert.match(Pages.ROLES.intern, /นักศึกษาฝึกประสบการณ์/);
    Store.data.users = [{ id: 'in1', role: 'intern', name: 'นาย<b>ทดสอบ', email: 'x@example.test' }];
    const h = Pages.usersTable(Store.data.users, true);
    assert.match(h, /ใช้ได้เฉพาะเว็บ TK HR/);
    assert.doesNotMatch(h, /data-action="user-approve"|data-action="user-push"|<b>ทดสอบ/);
  },
  'สิทธิ์ครูในแอปนี้ (17 Dec 2026): admin-only button on every app page, duties are real apps / known switches': () => {
    const m = read('main.js');
    assert.match(m, /am && Store\.isAdmin\(\) && Apps\.all\.some/, 'button only for admins on a real app');
    assert.match(m, /'app-perms': \(el\) => Pages\.appPermsDialog/);
    const known = ['nurse_staff', 'counsel_staff', 'cctv_staff', 'lost_staff', 'cert_staff', 'affairs_head', 'deputy_director', 'disc_check', 'disc_review', 'beh_record', 'beh_task', 'beh_head', 'leave_step1', 'leave_step2', 'leave_gate', 'gift_staff', 'flag_judge'];
    for (const [app, list] of Object.entries(Pages.APP_DUTIES)) {
      assert.ok(ctx.Apps.all.some((a) => a.id === app), app);
      for (const d of list) assert.ok(known.includes(d[0]), d[0]);
    }
    assert.match(read('pages.js'), /function appPermsDialog[\s\S]*?Store\.isAdmin\(\)/);
    // discipline fine rights: grades limit, the ทะเบียนครู dialog keeps them
    Store.profile = { id: 't', role: 'teacher', apps: { disc_check: true, disc_check_grades: [3], disc_review: true } };
    Store.data.settings.apps = { discipline: true };
    assert.equal(Store.discOk('disc_check', 3), true); assert.equal(Store.discOk('disc_check', 4), false); assert.equal(Store.discOk('disc_review', 6), true);
    Store.profile.apps = {}; assert.equal(Store.discOk('disc_review', 1), false);
    // behaviour fine rights (17 Dec 2026)
    Store.data.settings.apps = { discipline: true, behavior: true };
    Store.profile = { id: 't', role: 'teacher', apps: { beh_record: true, beh_record_grades: [2], beh_head: true } };
    assert.equal(Store.canBehave(), true); assert.equal(Store.dutyOk('beh_record', 2), true); assert.equal(Store.dutyOk('beh_record', 3), false); assert.equal(Store.dutyOk('beh_head', 5), true);
    Store.profile.apps = { behavior: false, beh_record: true }; assert.equal(Store.dutyOk('beh_record', 2), false, 'app off = no switch');
    Store.profile.apps = {}; assert.equal(Store.canBehave(), false);
    Store.data.settings.apps = { leave: true };
    Store.profile.apps = { leave_gate: true, leave_gate_grades: [4] };
    assert.equal(Store.dutyOk('leave_gate', 4), true); assert.equal(Store.dutyOk('leave_gate', 5), false); assert.equal(Store.dutyOk('leave_step1', 4), false);
    // AI team review (17 Dec 2026): H1 the apps dialog starts from the saved object (other sites' keys stay); H3 [] = no grade yet; M3 a left-on switch stays visible
    assert.match(read('pages.js'), /const apps = \{ \.\.\.cur \}, shown = /); assert.ok(!/FINE_KEYS/.test(read('pages.js')));
    assert.match(read('pages.js'), /if \(gk && STRICT\(k\)\) a\[gk\] = \[\]/); assert.match(read('pages.js'), /u\.role === 'teacher' \|\| a\[d\[0\]\] === true/);
    Store.profile.apps = { discipline: true, disc_check: true, disc_check_grades: [] }; assert.equal(Store.dutyOk('disc_check', 1), false, '[] = no grade'); assert.equal(Store.dutyOk('disc_check'), false, '[] = no duty yet');
    Store.profile.apps = { disc_check: true }; assert.equal(Store.dutyOk('disc_check', 6), true, 'no list = every grade');
  },
  'back to TK Life (17 Dec 2026): phone bar หน้าแรก and the sidebar link go to the department chooser': () => {
    assert.match(read('../index.html'), /<a href="\.\.\/TK-Life\/" title=[^>]*><i data-lucide="house"><\/i><span>หน้าแรก<\/span><\/a>/);
    assert.match(read('main.js'), /<a href="\.\.\/TK-Life\/" class="nav-hub">\$\{icon\('arrow-left'\)\}<span>กลับไปหน้าเลือกฝ่าย<\/span><\/a>/);
  },
  'ทะเบียนครู: teachers in the school lists with no account (17 Dec 2026): titles / spaces ignored, pending shown apart, names escaped': async () => {
    const keep = { st: Store.data.students, us: Store.data.users, gs: Store.data.gradeStaff };
    Store.data.students = [{ id: '10001', grade: 1, room: 2, status: 'studying', advisor: 'นายสมชาย ใจดี, นางสาวมาลี <b>' }, { id: '10002', grade: 1, room: 1, status: 'studying', advisor: 'ครูวีระ กล้าหาญ' },
      { id: '10003', grade: 2, room: 1, status: 'left', advisor: 'นายออก ไปแล้ว' }];
    Store.data.users = [{ id: 'a', role: 'teacher', name: 'สมชาย  ใจดี' }, { id: 'b', role: 'pending', name: 'x', request: { name: 'นาย วีระ กล้าหาญ' } }];
    Store.data.gradeStaff = [{ name: 'นางหัวหน้า ระดับหก', grade: 6, title: 'หัวหน้าระดับ' }];
    const L = ctx.Pages.unregistered();
    assert.equal(JSON.stringify(L.map((x) => [x.name, x.pending, x.rooms.join(), x.heads.join()])), JSON.stringify([['ครูวีระ กล้าหาญ', true, 'ม.1/1', ''], ['นางสาวมาลี <b>', false, 'ม.1/2', ''], ['นางหัวหน้า ระดับหก', false, '', 'หัวหน้าระดับ ม.6']]));
    assert.ok(!read('../js/pages.js').includes('<td>${x.name}</td>'), 'names go through esc()');
    // invisible zero-width spaces in an account name and a 1-letter typo (17 Dec 2026)
    Store.data.students = [{ id: '10001', grade: 1, room: 2, status: 'studying', advisor: 'นายไกรวุฒิ ภิรมย์ชม, นางสาวกาญจนา ศรีสวัสดิ์' }];
    Store.data.users = [{ id: 'a', role: 'grade_head', name: 'นายไกร\u200Bวุฒิ\u200B ภิรมย์\u200Bชม' }, { id: 'b', role: 'teacher', name: 'นางสาวกาญจนา ศรีสวัสดิ' }];
    Store.data.gradeStaff = [];
    const L2 = ctx.Pages.unregistered();
    assert.equal(L2.length, 1, 'zero-width spaces ignored = registered'); assert.equal(L2[0].near, 'นางสาวกาญจนา ศรีสวัสดิ', 'one letter off = registered, account name shown'); assert.equal(L2[0].uid, 'b', 'account id kept for the rename pencil');
    assert.match(read('../js/pages.js'), /rpc\('admin_list_rename'/);
    // กลุ่มสาระ under the name in ทะเบียนครู, escaped (17 Dec 2026)
    Store.deptMap = new Map([['a', 'คณิต <b>']]);
    const ut = ctx.Pages.usersTable([{ id: 'a', role: 'teacher', name: 'ก', email: 'a@x' }], true);
    assert.match(ut, /dept-line[^]*คณิต &lt;b&gt;/); assert.doesNotMatch(ut, /คณิต <b>/); Store.deptMap = null;
    assert.match(read('../js/pages.js'), /id="tf-dept"/); assert.match(read('../js/pages.js'), /dp === '-' \? !d : d === dp/);
    // middle name and a name the admin linked (profiles.aka) count as registered, shown apart with the reason
    Store.data.students = [{ id: '10001', grade: 2, room: 7, status: 'studying', advisor: 'นางสาวสุวรรณรัตน์ จันทร์อิ่ม, นางมาลี ชื่อเดิม, นายไม่มี บัญชีเลย' }];
    Store.data.users = [{ id: 'a', role: 'teacher', name: 'นางสาวสุวรรณรัตน์ กลาง จันทร์อิ่ม' }, { id: 'b', role: 'teacher', name: 'นางมาลี นามสกุลใหม่', aka: ['นางมาลี ชื่อเดิม'] }];
    const L3 = ctx.Pages.unregistered();
    assert.equal(JSON.stringify(L3.map((x) => x.how).sort()), JSON.stringify(['', 'linked', 'middle'])); assert.equal(L3.find((x) => x.how === 'linked').uid, 'b');
    assert.equal(L3.find((x) => x.how === 'middle').near, 'นางสาวสุวรรณรัตน์ กลาง จันทร์อิ่ม'); assert.equal(L3.find((x) => x.how === 'linked').near, 'นางมาลี นามสกุลใหม่');
    assert.equal(L3.filter((x) => !x.how).length, 1, 'only the person without any account is left');
    // จับคู่ห้องอัตโนมัติ uses the linked name too (17 Dec 2026)
    const sr = Store.setRooms, sg = Store.setGrades, sent = {}; Store.setRooms = async (id, r) => { sent[id] = JSON.stringify(r); }; Store.setGrades = async () => {};
    Store.data.teacherRooms = []; Store.data.teacherGrades = [];
    const res = await ctx.Pages.autoRooms('b');
    assert.equal(res.done, 1); assert.equal(sent.b, '[[2,7]]', 'rooms found through the linked name');
    Store.setRooms = sr; Store.setGrades = sg;
    Store.data.students = keep.st; Store.data.users = keep.us; Store.data.gradeStaff = keep.gs;
  },
  'extra duties (17 Dec 2026): admin / inspector / counselor with grades in teacher_grades count as head of those grades; a teacher never': () => {
    const keepP = Store.profile, keepG = Store.data.teacherGrades, keepR = Store.data.teacherRooms;
    Store.data.teacherRooms = []; Store.data.teacherGrades = [{ userId: 'i', grade: 4 }, { userId: 't', grade: 5 }];
    Store.profile = { id: 'i', role: 'inspector', name: 'x' };
    assert.ok(Store.headRole()); assert.ok(Store.canPhoto({ grade: 4, room: 1 })); assert.ok(!Store.canPhoto({ grade: 3, room: 1 }));
    Store.profile = { id: 't', role: 'teacher', name: 'x' };
    assert.ok(!Store.headRole(), 'a leftover grade row of a teacher is not a head duty'); assert.ok(!Store.canPhoto({ grade: 5, room: 1 }));
    const src = read('../js/pages.js');
    assert.match(src, /หน้าที่เสริม: หัวหน้า \/ รองหัวหน้าระดับ/); assert.match(src, /r === 'grade_head' && LEAD\.includes\(u\.role\)/);
    Store.profile = keepP; Store.data.teacherGrades = keepG; Store.data.teacherRooms = keepR;
  },
  'ทะเบียนครู แอปที่ใช้ได้ = icon grid, one tick per app, saved by the same app_<id> names (18 Dec 2026)': () => {
    const src = read('../js/pages.js'), css = read('../css/styles.css');
    assert.match(src, /class="app-grid">\$\{Apps\.all\.map\(\(a\) => `<label class="ag-tile"[^`]*name="app_\$\{a\.id\}"/);
    assert.match(src, /data-ag="1">เปิดทั้งหมด/); assert.match(src, /if \(!shown\('app_' \+ a\.id\)\) return/);
    assert.match(css, /\.ag-tile:not\(\[data-tri\]\):not\(:has\(input:checked\)\)\{opacity/);
    // many teachers: three-way tiles keep the old field names, so mergeApps reads them unchanged
    assert.match(src, /<input type="hidden" name="app_\$\{a\.id\}" value="">/); assert.match(src, /NEXT = \{ '': 'on', on: 'off', off: '' \}/);
    const u = { id: 'x', role: 'teacher', apps: { behavior: false, acad_admin: true } };
    const a = Pages.mergeApps(u, { app_behavior: 'on', app_nurse: 'off', app_care: '' });
    assert.equal(a.behavior, undefined); assert.equal(a.nurse, false); assert.equal(a.care, undefined); assert.equal(a.acad_admin, true);
  },
  'earlier terms: only for admin, grade head and inspector, never a later term': () => {
    for (const [role, n] of [['admin', 1], ['grade_head', 1], ['inspector', 1], ['teacher', 0], ['counselor', 0]]) {
      Store.profile.role = role;
      assert.deepEqual(Array.from(Store.pastTerms()), n ? ['1/2569'] : [], role);
    }
  },
  'งานสารบรรณ (27 Dec 2026): shared saraban.js is a copy of the THK-Repair master; menu link, page, bell line and notice hook in main.js': () => {
    const mine = fs.readFileSync(new URL('../js/saraban.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    const master = new URL('../../THK-Repair/js/saraban.js', import.meta.url);
    if (fs.existsSync(master)) assert.equal(mine, fs.readFileSync(master, 'utf8').replace(/\r\n/g, '\n'), 'copy the master js/saraban.js');
    const m = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
    assert.ok(/window\.Sb && Sb\.on\(\) \? link\('sb'/.test(m), 'menu link only when Sb.on()');
    assert.ok(/parts\[0\] === 'sb'/.test(m) && /Sb\.mount\(document\.getElementById\('srb-root'\)/.test(m), 'page');
    assert.ok(/site: 'life', dept: 'life'/.test(m) && /x\.tag === 'sb'\)\) Sb\.onNotice\(\)/.test(m), 'init + notice');
    assert.ok(!/innerHTML = [^;]*Sb\.me/.test(m), 'no raw sb_me text in HTML');
    const ix = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    assert.ok(ix.indexOf('js/saraban.js') > 0 && ix.indexOf('js/saraban.js') < ix.indexOf('js/main.js'), 'loaded before main.js');
  },
};

let bad = 0;
for (const [name, fn] of Object.entries(tests)) {
  fresh();
  try { await fn(); console.log('ok   ' + name); } catch (e) { bad++; console.log('FAIL ' + name + '\n     ' + e.message); }
}
console.log(bad ? bad + ' failed' : Object.keys(tests).length + ' passed');
process.exit(bad ? 1 : 0);
