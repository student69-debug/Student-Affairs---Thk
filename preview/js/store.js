/* Data store — เชื่อมต่อฐานข้อมูล Supabase
   Store.data เก็บสำเนาข้อมูลในหน่วยความจำ (รูปแบบ camelCase) ให้หน้าต่าง ๆ อ่านแบบ synchronous
   ทุกการเขียนส่งไปฐานข้อมูลก่อน แล้วโหลดตารางนั้นใหม่ */
(function () {
  // "remember me": on = session kept in localStorage for 30 days from sign-in; off = sessionStorage (gone when the browser closes)
  // ตารางสอน: the sentence for the slot that is on at `at` (Asia/Bangkok); pure, tested in tests/run.mjs
  const ttCache = new Map();
  function ttText(d, at) {
    if (!d.slots.length) return '';
    const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
    const part = (k) => (f.find((x) => x.type === k) || {}).value;
    const day = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].indexOf(part('weekday')) + 1, hm = part('hour') + ':' + part('minute');
    if (!day) return 'วันหยุด · ไม่มีคาบเรียน';
    const p = d.periods.find((x) => String(x.starts).slice(0, 5) <= hm && hm < String(x.ends).slice(0, 5));
    if (!p) return 'นอกเวลาเรียน';
    const s = d.slots.find((x) => x.day === day && x.period === p.period), when = `คาบ ${p.period} (${String(p.starts).slice(0, 5)}–${String(p.ends).slice(0, 5)})`;
    if (!s) return `ตอนนี้ ${when}: ว่าง`;
    if (s.kind === 'break') return `ตอนนี้ ${when}: พัก`;
    if (s.kind === 'homeroom') return `ตอนนี้ ${when}: โฮมรูม`;
    return `ตอนนี้ ${when}: ${s.subject || ''}${s.teacher ? ' · ครู' + s.teacher : ''}${s.place ? ' · ห้อง ' + s.place : ''}`;
  }
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage blocked */ } },
  };
  const remembers = () => ls.get('sa-remember') !== '0';
  const authStorage = {
    getItem(k) { try { return (remembers() ? localStorage : sessionStorage).getItem(k); } catch (e) { return null; } },
    setItem(k, v) { try { (remembers() ? localStorage : sessionStorage).setItem(k, v); } catch (e) { /* storage blocked */ } },
    removeItem(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } try { sessionStorage.removeItem(k); } catch (e) { /* */ } },
  };
  const REMEMBER_DAYS = 30;
  // a password-reset link lands here with type=recovery; keep the flag across the one-time version reload
  const ss = { get(k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch (e) { /* */ } } };
  if (/type=recovery/.test(location.hash + location.search)) ss.set('sa-recovery', '1');
  const sb = window.supabase.createClient(SA_CONFIG.supabaseUrl, SA_CONFIG.supabaseKey, { auth: { storage: authStorage } });
  sb.auth.onAuthStateChange((ev) => { if (ev === 'PASSWORD_RECOVERY') ss.set('sa-recovery', '1'); });

  // [ชื่อในแอป, ชื่อคอลัมน์ในฐานข้อมูล]
  const MAPS = {
    students: { table: 'students', order: 'id', cols: [['id', 'id'], ['cid', 'cid'], ['prefix', 'prefix'], ['first', 'first_name'], ['last', 'last_name'], ['nick', 'nick'], ['grade', 'grade'], ['room', 'room'], ['no', 'no'], ['advisor', 'advisor'], ['guardian', 'guardian'], ['guardianPhone', 'guardian_phone'], ['address', 'address'], ['status', 'status'], ['photoPath', 'photo_path'], ['studentPhone', 'student_phone'], ['father', 'father_name'], ['fatherPhone', 'father_phone'], ['mother', 'mother_name'], ['motherPhone', 'mother_phone'], ['mine', 'mine'], ['taught', 'taught']] },
    teacherRooms: { table: 'teacher_rooms', order: 'user_id', cols: [['userId', 'user_id'], ['grade', 'grade'], ['room', 'room']] },
    teacherGrades: { table: 'teacher_grades', order: 'user_id', cols: [['userId', 'user_id'], ['grade', 'grade']] },
    gradeStaff: { table: 'grade_staff', order: 'grade', cols: [['grade', 'grade'], ['title', 'title'], ['name', 'name']] },
    history: { table: 'registry_history', order: 'at', desc: true, cols: [['id', 'id'], ['at', 'at'], ['by', 'by_name'], ['studentId', 'student_id'], ['action', 'action'], ['detail', 'detail']] },
    rules: { table: 'behavior_rules', order: 'sort', cols: [['id', 'id'], ['name', 'name'], ['points', 'points'], ['restore', 'restore'], ['sort', 'sort'], ['code', 'code'], ['category', 'category'], ['level', 'level'], ['note', 'note'], ['active', 'active']] },
    records: { table: 'behavior_records', order: 'at', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['ruleId', 'rule_id'], ['title', 'title'], ['points', 'points'], ['note', 'note'], ['by', 'by_name'], ['byUser', 'by_user'], ['at', 'at'], ['term', 'term'], ['incidentId', 'incident_id'], ['involvement', 'involvement']] },
    incidents: { table: 'behavior_incidents', order: 'occurred_at', desc: true, cols: [['id', 'id'], ['at', 'occurred_at'], ['place', 'place'], ['detail', 'detail'], ['by', 'created_by_name'], ['byUser', 'created_by']] },
    health: { table: 'health_logs', order: 'log_date', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['date', 'log_date'], ['symptom', 'symptom'], ['referred', 'referred'], ['detail', 'detail'], ['action', 'action_taken'], ['by', 'by_name'], ['byUser', 'by_user'], ['at', 'at']] },
    subjects: { table: 'teacher_subjects', order: 'id', cols: [['id', 'id'], ['year', 'year'], ['term', 'term'], ['grade', 'grade'], ['room', 'room'], ['code', 'subject_code'], ['subject', 'subject_name'], ['email', 'staff_email'], ['staffName', 'staff_name']] },
    screenings: { table: 'care_screenings', order: 'at', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['at', 'at'], ['tool', 'tool'], ['result', 'result'], ['by', 'by_name'], ['note', 'note']] },
    visits: { table: 'care_visits', order: 'at', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['at', 'at'], ['by', 'by_name'], ['note', 'note'], ['photo', 'photo'], ['family', 'family'], ['flags', 'flags'], ['otherRisk', 'other_risk'], ['otherProblem', 'other_problem'], ['detail', 'detail'], ['photos', 'photos']] },
    homes: { table: 'student_homes', order: 'updated_at', desc: true, cols: [['studentId', 'student_id'], ['lat', 'lat'], ['lng', 'lng'], ['accuracy', 'accuracy'], ['source', 'source'], ['by', 'by_name'], ['updatedAt', 'updated_at']] },
    visitFollow: { table: 'care_visit_follow', order: 'at', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['visitId', 'visit_id'], ['at', 'at'], ['method', 'method'], ['note', 'note'], ['outcome', 'outcome'], ['nextAt', 'next_at'], ['closed', 'closed'], ['byUser', 'by_user'], ['by', 'by_name'], ['updatedAt', 'updated_at']] },
    visitPlans: { table: 'care_visit_plans', order: 'day', desc: true, cols: [['id', 'id'], ['grade', 'grade'], ['room', 'room'], ['day', 'day'], ['stops', 'stops'], ['note', 'note'], ['byUser', 'by_user'], ['by', 'by_name'], ['updatedAt', 'updated_at']] },
    visitRooms: { table: 'care_visit_rooms', order: 'updated_at', desc: true, cols: [['id', 'id'], ['year', 'year'], ['grade', 'grade'], ['room', 'room'], ['uses', 'uses'], ['parentCare', 'parent_care'], ['obstacles', 'obstacles'], ['suggestions', 'suggestions'], ['by', 'by_name'], ['updatedAt', 'updated_at']] },
    needs: { table: 'care_needs', order: 'id', cols: [['id', 'id'], ['studentId', 'student_id'], ['kind', 'kind'], ['text', 'text']] },
    referrals: { table: 'care_referrals', order: 'at', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['at', 'at'], ['type', 'type'], ['to', 'to'], ['note', 'note']] },
    discipline: { table: 'discipline_checks', order: 'at', desc: true, cols: [['id', 'id'], ['at', 'at'], ['term', 'term'], ['grade', 'grade'], ['room', 'room'], ['day', 'day'], ['items', 'items'], ['checked', 'checked'], ['results', 'results'], ['status', 'status'], ['submittedAt', 'submitted_at'], ['decisions', 'decisions'], ['reviewedBy', 'reviewed_by'], ['reviewedName', 'reviewed_name'], ['reviewedAt', 'reviewed_at'], ['note', 'note'], ['by', 'by_name'], ['byUser', 'by_user'], ['updatedAt', 'updated_at'], ['editedAt', 'edited_at'], ['editedName', 'edited_name'], ['edits', 'edits']] },
    leave: { table: 'leave_requests', order: 'at', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['at', 'at'], ['term', 'term'], ['leaveDate', 'leave_date'], ['outPlan', 'out_plan'], ['backPlan', 'back_plan'], ['returns', 'returns'], ['reason', 'reason'], ['detail', 'detail'], ['pickup', 'pickup'], ['pickupName', 'pickup_name'], ['pickupRelation', 'pickup_relation'], ['pickupPhone', 'pickup_phone'], ['pickupPlate', 'pickup_plate'], ['parentContacted', 'parent_contacted'], ['photos', 'photos'], ['status', 'status'], ['log', 'log'], ['advisorName', 'advisor_name'], ['approveName', 'approve_name'], ['outAt', 'out_at'], ['backAt', 'back_at'], ['by', 'by_name'], ['byUser', 'by_user'], ['docNo', 'doc_no'], ['pickupPhoto', 'pickup_photo'], ['docYear', 'doc_year'], ['advisorBy', 'advisor_by'], ['approveBy', 'approve_by'], ['advisorAt', 'advisor_at'], ['approveAt', 'approve_at'], ['advisorSign', 'advisor_sign'], ['approveSign', 'approve_sign'], ['parentSign', 'parent_sign'], ['photoRetake', 'photo_retake']] },
    surveyRounds: { table: 'survey_rounds', order: 'opens_at', desc: true, cols: [['id', 'id'], ['code', 'code'], ['grade', 'grade'], ['room', 'room'], ['opensAt', 'opens_at'], ['closesAt', 'closes_at'], ['closed', 'closed'], ['by', 'by_name'], ['byUser', 'by_user']] },
    surveyResponses: { table: 'survey_responses', order: 'at', desc: true, cols: [['id', 'id'], ['roundId', 'round_id'], ['studentId', 'student_id'], ['at', 'at'], ['score', 'score'], ['result', 'result'], ['urgent', 'urgent'], ['wantsHelp', 'wants_help'], ['message', 'message']] },
    drugs: { table: 'drug_cases', order: 'at', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['at', 'at'], ['term', 'term'], ['category', 'category'], ['substance', 'substance'], ['act', 'act'], ['foundBy', 'found_by'], ['place', 'place'], ['items', 'items'], ['level', 'level'], ['actions', 'actions'], ['points', 'points'], ['recordId', 'behavior_record_id'], ['status', 'status'], ['followUp', 'follow_up'], ['note', 'note'], ['photos', 'photos'], ['by', 'by_name'], ['byUser', 'by_user'], ['updatedAt', 'updated_at']] },
    nurse: { table: 'nurse_visits', order: 'at', desc: true, cols: [['id', 'id'], ['studentId', 'student_id'], ['at', 'at'], ['outAt', 'out_at'], ['term', 'term'], ['period', 'period'], ['symptomGroup', 'symptom_group'], ['symptom', 'symptom'], ['temp', 'temp'], ['care', 'care'], ['medicine', 'medicine'], ['outcome', 'outcome'], ['parentNotified', 'parent_notified'], ['note', 'note'], ['by', 'by_name'], ['outBy', 'out_by_name'], ['byUser', 'by_user'], ['updatedAt', 'updated_at'], ['vitals', 'vitals'], ['followAt', 'follow_at'], ['followFor', 'follow_for'], ['followStatus', 'follow_status'], ['ackBy', 'ack_by'], ['ackName', 'ack_name'], ['ackAt', 'ack_at'], ['ackSign', 'ack_sign'], ['ackPhoto', 'ack_photo']] },
    nurseHealth: { table: 'nurse_health', order: 'student_id', cols: [['id', 'student_id'], ['allergyStatus', 'allergy_status'], ['allergies', 'allergies'], ['conditionStatus', 'condition_status'], ['conditions', 'conditions'], ['careNote', 'care_note'], ['source', 'source'], ['consentAt', 'consent_at'], ['by', 'by_name'], ['updatedAt', 'updated_at']] },
    users: { table: 'profiles', order: 'created_at', desc: true, cols: [['id', 'id'], ['name', 'name'], ['email', 'email'], ['role', 'role'], ['apps', 'app_access'], ['request', 'request'], ['createdAt', 'created_at'], ['status', 'staff_status'], ['aka', 'aka']] }, // newest sign-ups first (user, 24 Nov 2026)
  };
  const fromRow = (kind, r) => { const o = {}; MAPS[kind].cols.forEach(([a, b]) => { o[a] = r[b] ?? (b === 'next_at' || b === 'student_id' ? '' : r[b]); }); return o; };
  const toRow = (kind, o) => { const r = {}; MAPS[kind].cols.forEach(([a, b]) => { if (a in o && a !== 'byUser' && a !== 'mine' && a !== 'taught' && !(a === 'by' && (kind === 'records' || kind === 'history' || kind === 'health' || kind === 'incidents'))) r[b] = o[a] === '' && (b === 'next_at' || b === 'student_id') ? null : o[a]; }); return r; };

  function check({ data, error }) {
    // keep the database code (e.g. PT409 = "already done / changed meanwhile") so a page can stop instead of trying again
    if (error) { const e = new Error(error.message); e.code = error.code; throw e; }
    return data;
  }

  // fetch every page of a query, a few pages at a time in parallel; stop at the first short page
  const PAGE = 1000, PARALLEL = 4;
  async function paged(makeQuery) {
    // perf (2 Dec 2026): most tables are far below 1000 rows, so ask for the first page alone;
    // before, every table sent 4 page requests at once (≈100 requests at sign-in instead of ≈30)
    const first = check(await makeQuery(0, PAGE - 1));
    if (first.length < PAGE) return first;
    const out = [...first];
    for (let start = PAGE; ; start += PAGE * PARALLEL) {
      const pages = await Promise.all(Array.from({ length: PARALLEL }, (_, i) => makeQuery(start + i * PAGE, start + i * PAGE + PAGE - 1).then(check)));
      for (const rows of pages) {
        out.push(...rows);
        if (rows.length < PAGE) return out;
      }
    }
  }

  /* ---- counselling cases: full content for counsellors/admins, progress for homeroom teachers / grade heads ---- */
  const CASE_COLS = 'id,student_id,open_date,problem_types,severity,plan,next_appt,next_appt_time,appt_status,appt_after_session,owner_email,consent,updated_at,sessions:counsel_case_sessions(session_no,session_date,note_a,note_b,note_c,note_d,checklist)';
  const caseFrom = (r) => ({
    id: r.id, studentId: r.student_id, openDate: r.open_date, types: r.problem_types || [], severity: r.severity, plan: r.plan,
    nextAppt: r.next_appt || '', nextTime: (r.next_appt_time || '').slice(0, 5), owner: r.owner_email || '', consent: r.consent || [], updatedAt: r.updated_at,
    apptStatus: r.appt_status || 'scheduled', apptAfter: r.appt_after_session || 0,
    sessions: (r.sessions || []).sort((a, b) => a.session_no - b.session_no)
      .map((s) => ({ no: s.session_no, date: s.session_date || '', notes: [s.note_a, s.note_b, s.note_c, s.note_d], check: s.checklist || [] })),
  });
  const progressFrom = (r) => ({
    caseId: r.case_id, studentId: r.student_id, openDate: r.open_date, plan: r.plan, nextAppt: r.next_appt || '', nextTime: (r.next_appt_time || '').slice(0, 5), owner: r.owner_email || '',
    ownerName: r.owner_name || '', sessions: r.sessions, lastSession: r.last_session || '', sessionDates: r.session_dates || [], closed: r.closed,
  });
  // row → app object of the kinds that are not plain MAPS tables (used by CUSTOM and by app_bundle)
  const FROM = {
    cases: caseFrom, progress: progressFrom, counsellors: (r) => r,
    screenings: (r) => Object.assign(fromRow('screenings', r), { noteCut: !!r.note_cut }), // long notes come later (ensureScreenNotes)
    apptLog: (r) => ({ id: r.id, caseId: r.case_id, at: r.at, action: r.action, from: r.appt_from || '', timeFrom: (r.time_from || '').slice(0, 5), to: r.appt_to || '', timeTo: (r.time_to || '').slice(0, 5), note: r.note || '', by: r.by_name || '' }),
    nurseFollow: (r) => ({ id: r.id, studentId: r.student_id, at: r.follow_at, what: r.follow_for || '', status: r.follow_status, by: r.follow_by || '', missed: r.missed, moved: r.moved }),
    incidentPeople: (r) => ({ incidentId: r.incident_id, studentId: r.student_id, involvement: r.involvement }),
  };
  const CUSTOM = {
    async cases() {
      if (!Store.readsCases()) return [];
      return (await paged((a, b) => sb.from('counsel_cases').select(CASE_COLS).order('open_date', { ascending: false }).range(a, b))).map(caseFrom);
    },
    async progress() { return (await paged((a, b) => sb.rpc('case_progress').range(a, b))).map(progressFrom); },
    async counsellors() { return check(await sb.rpc('counsellor_list')); },
    // moved / missed appointments of counselling cases (counsellors and admins)
    async apptLog() {
      if (!Store.readsCases()) return [];
      return (await paged((a, b) => sb.from('counsel_appt_log').select('id,case_id,at,action,appt_from,time_from,appt_to,time_to,note,by_name').order('at', { ascending: false }).range(a, b))).map(FROM.apptLog);
    },
    // students resting in the nurse room right now (every staff member; no symptoms)
    async nurseNow() { return (check(await sb.rpc('nurse_now')) || []).map((r) => ({ id: r.id, studentId: r.student_id, at: r.at, period: r.period || '', by: r.by_name || '' })); },
    // open follow-up appointments of the nurse room (purpose only, no symptoms)
    async nurseFollow() { return (await paged((a, b) => sb.rpc('nurse_follow_list').range(a, b))).map(FROM.nurseFollow); },
    // everyone involved in each incident (directory info only, so it works across rooms)
    async incidentPeople() { return (await paged((a, b) => sb.rpc('incident_people').range(a, b))).map(FROM.incidentPeople); },
  };
  // app_bundle (2 Dec 2026, perf): many lists in ONE database call (security invoker = the same RLS as one request per list).
  // Kinds it does not return (function missing, error) are fetched one by one as before.
  const BUNDLE = new Set(['users', 'teacherRooms', 'teacherGrades', 'rules', 'records', 'incidents', 'screenings', 'visits', 'needs', 'referrals', 'health', 'drugs', 'discipline', 'leave', 'nurse', 'cases', 'apptLog', 'progress', 'counsellors', 'incidentPeople', 'nurseFollow']);
  // compact screenings (3 Dec 2026): {v, t: tools, b: names, r: [[id, student_id, epoch s, tool #, result, name #, note | 1 = long note left out | null]]}
  function decodeScreenings(j) {
    if (!j || !Array.isArray(j.r)) return null;
    const t = j.t || [], b = j.b || [];
    return j.r.map(([id, sid, at, ti, result, bi, note]) => ({ id, student_id: sid, at: at == null ? null : new Date(at * 1000).toISOString(), tool: t[ti] ?? '', result, by_name: b[bi] ?? '', note: note === 1 ? null : note, note_cut: note === 1 }));
  }
  async function fetchBundle(kinds) {
    const out = {}, want = [];
    kinds.forEach((k) => ((k === 'cases' || k === 'apptLog') && !Store.readsCases() ? (out[k] = []) : want.push(k))); // like CUSTOM: counsellors / admins only
    if (!want.length) return out;
    const { data, error } = await sb.rpc('app_bundle', { p_kinds: want });
    if (error || !data) return out;
    if (data.screenings && !Array.isArray(data.screenings)) data.screenings = decodeScreenings(data.screenings);
    want.forEach((k) => { if (Array.isArray(data[k])) out[k] = data[k].map(FROM[k] || ((r) => fromRow(k, r))); });
    return out;
  }

  // students_list_compact (2 Dec 2026): rows as value lists (≈half the bytes); back to the named-field rows students_list gives.
  // a: room → advisor (a row's number 0 = the room's advisor), photo 1 = '<id>.jpg', status null = studying, 0/1 = false/true
  const SCOLS = ['id', 'cid', 'prefix', 'first_name', 'last_name', 'nick', 'grade', 'room', 'no', 'advisor', 'guardian', 'guardian_phone', 'address', 'status', 'photo_path', 'mine', 'taught', 'student_phone', 'father_name', 'father_phone', 'mother_name', 'mother_phone'];
  function decodeStudents(j) {
    const adv = (j && j.a) || {};
    return ((j && j.r) || []).map((v) => {
      const o = {};
      SCOLS.forEach((c, i) => { o[c] = v[i]; });
      if (typeof o.advisor === 'number') o.advisor = adv[o.grade + '/' + o.room] ?? null;
      if (typeof o.photo_path === 'number') o.photo_path = o.id + '.jpg';
      if (o.status === null) o.status = 'studying';
      o.mine = o.mine === null ? null : o.mine === 1;
      o.taught = o.taught === null ? null : o.taught === 1;
      return o;
    });
  }
  async function studentRows() {
    const r = await sb.rpc('students_list_compact');
    if (!r.error) return decodeStudents(r.data);
    // the database function not installed yet (or an older database): the previous one-call list
    return check(await sb.rpc('students_list_json')) || [];
  }
  // signed links of private buckets, shared by every picture (2 Dec 2026, logs: 51 photo downloads + 20 signing calls for 8 page loads):
  // a link is reused for 50 minutes (it is valid 60), so the browser's image cache works; "no file" is remembered 10 minutes;
  // a failed request caches nothing. Memory only: gone on reload / sign-out.
  const URL_TTL = 50 * 60e3, MISS_TTL = 10 * 60e3, urlCache = new Map();
  // 15 Dec 2026 (logs: 13,327 photo downloads of 2,646 files in one morning, each 0.6 s): a reload signed new links, so the
  // browser image cache never hit. The links now also live in this tab's sessionStorage (gone when the tab closes), tied to
  // the account that signed them; sign-out clears them. Links only (no names, no data); each still expires in 60 minutes.
  const URL_KEY = 'sa-urls', urlOwner = () => (Store.profile && Store.profile.id) || '';
  let urlFrom = null;
  function urlLoad(now) {
    const o = urlOwner();
    if (!o || urlFrom === o) return;
    urlFrom = o;
    try {
      const d = JSON.parse(ss.get(URL_KEY) || 'null');
      if (d && d.o === o && d.m) Object.entries(d.m).forEach(([k, c]) => { if (c && c.u && now - c.t < URL_TTL && !urlCache.has(k)) urlCache.set(k, c); });
    } catch (e) { /* a broken copy is ignored */ }
  }
  function urlSave(now) {
    const o = urlOwner();
    if (!o) return;
    const m = {};
    urlCache.forEach((c, k) => { if (c.u && now - c.t < URL_TTL) m[k] = c; });
    ss.set(URL_KEY, JSON.stringify({ o, m }));
  }
  async function signCached(bucket, paths, now = Date.now()) {
    urlLoad(now);
    const out = new Map(), need = [];
    [...new Set(paths)].filter(Boolean).forEach((p) => {
      const c = urlCache.get(bucket + ':' + p);
      if (c && now - c.t < (c.u ? URL_TTL : MISS_TTL)) { if (c.u) out.set(p, c.u); } else need.push(p);
    });
    if (need.length) {
      const { data, error } = await sb.storage.from(bucket).createSignedUrls(need, 3600);
      if (!error && data) {
        const got = new Map(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
        need.forEach((p) => { const u = got.get(p) || null; urlCache.set(bucket + ':' + p, { u, t: now }); if (u) out.set(p, u); });
        urlSave(now);
      }
    }
    return out;
  }
  const forgetUrl = (bucket, path) => { urlCache.delete(bucket + ':' + path); urlSave(Date.now()); };
  const OTHER_SITES = 'THK-|แจ้งซ่อม|แผนการสอน|ตารางสอน|นิเทศ|สอนแทน';
  async function fetchAll(kind) {
    if (CUSTOM[kind]) return CUSTOM[kind]();
    const m = MAPS[kind];
    // students come through students_list(): everyone sees the directory, personal fields only for own scope
    // students: one call (students_list_json) so the list is computed once, not once per 1000-row page
    const rows = kind === 'students' ? await studentRows() : await paged((a, b) => {
      let q = sb.from(m.table).select(m.cols.map((c) => c[1]).join(',')).range(a, b);
      if (m.order) q = q.order(m.order, { ascending: !m.desc });
      if (m.order !== 'id' && m.cols.some((c) => c[1] === 'id')) q = q.order('id');
      if (kind === 'history') q = q.not('action', 'match', OTHER_SITES); // lines written by THK-Academic / THK-Repair stay in the DB for those sites, not shown here (user, 12 Dec 2026)
      if (kind === 'users') q = q.neq('role', 'parent'); // parent accounts are counted separately, not listed
      if (kind === 'discipline') q = q.or(`day.gte.${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' }).slice(0, 7)}-01,status.eq.submitted`); // like app_bundle: this month + waiting for a head
      return q;
    });
    const list = rows.map((r) => fromRow(kind, r));
    if (kind !== 'students' || Store.profile.role !== 'teacher') return list;
    Store.directory = list; // own rooms and classes; for a nurse-room teacher everyone (names and rooms only), used by the nurse app alone
    return list.filter((s) => s.mine || s.taught);
  }

  // ตำแหน่งของแต่ละชนิดข้อมูลใน Store.data
  const SLOT = {
    students: ['students'], history: ['history'], users: ['users'], cases: ['cases'], apptLog: ['apptLog'], progress: ['progress'], counsellors: ['counsellors'], subjects: ['subjects'],
    health: ['care', 'health'], incidents: ['behavior', 'incidents'], incidentPeople: ['behavior', 'people'],
    teacherRooms: ['teacherRooms'], teacherGrades: ['teacherGrades'], gradeStaff: ['gradeStaff'], rules: ['behavior', 'rules'], records: ['behavior', 'records'],
    screenings: ['care', 'screenings'], visits: ['care', 'visits'], visitRooms: ['care', 'visitRooms'], homes: ['care', 'homes'], visitPlans: ['care', 'visitPlans'], visitFollow: ['care', 'visitFollow'], needs: ['care', 'needs'], referrals: ['care', 'referrals'], drugs: ['drugs'], discipline: ['discipline'], leave: ['leave'], surveyRounds: ['surveyRounds'], surveyResponses: ['surveyResponses'], nurse: ['nurse'], nurseNow: ['nurseNow'], nurseFollow: ['nurseFollow'], nurseHealth: ['nurseHealth'],
  };
  // perf / race guard (2 Dec 2026): every fetch of a kind gets a number; only the newest one may write the slot
  const gen = {};
  // one running load per key (2 Dec 2026): a redraw while it runs gets the same promise instead of a second request;
  // fresh = asked after a write → waits for the running one, then loads again (so an older reply never wins)
  const running = {};
  // lists re-read each time their tab / page is entered: entering again within a minute keeps the list ('force' = after a write)
  const loadedAt = {};
  const stale = (key, fresh) => fresh === 'force' || (!!fresh && !(Date.now() - (loadedAt[key] || 0) < 60000));
  const stamp = (key) => { loadedAt[key] = Date.now(); };
  function share(key, fresh, make) {
    const cur = running[key];
    if (cur && !fresh) return cur;
    const p = (cur ? cur.catch(() => {}).then(make) : make()).finally(() => { if (running[key] === p) delete running[key]; });
    return (running[key] = p);
  }
  async function fetchFresh(kinds) {
    const mine = kinds.map((k) => (gen[k] = (gen[k] || 0) + 1));
    // two or more bundle kinds → one app_bundle call (in parallel with the rest, e.g. the student list); a single kind → its own request
    const viaB = kinds.filter((k) => BUNDLE.has(k));
    const useB = viaB.length > 1;
    const [b, rest] = await Promise.all([useB ? fetchBundle(viaB) : {}, Promise.all(kinds.map((k) => (useB && BUNDLE.has(k) ? null : (k === 'homes' || k === 'visitPlans' || k === 'visitFollow') ? fetchAll(k).catch(() => []) : fetchAll(k))))]);
    // homes / visitPlans / visitFollow: a missing table (migration not run yet) must not break the rest of the care page
    const lists = await Promise.all(kinds.map((k, i) => (rest[i] || (k in b ? b[k] : fetchAll(k)))));
    kinds.forEach((k, i) => { if (gen[k] === mine[i]) { setSlot(k, lists[i]); Store.loaded.add(k); if (k === 'discipline') Store.discLoaded.clear(); } });
  }
  // which data each app reads (2 Dec 2026, lazy app data). Kinds an app needs only on its own pages are LAZY: they load when
  // the app (or the page named in PAGE_KINDS) opens. Everything else feeds the home page, the bell or the student timeline
  // (events of every app), so it still loads at sign-in — but only for apps that are on for this person.
  const CORE = ['students', 'users', 'teacherRooms', 'teacherGrades', 'rules'];
  const APP_KINDS = {
    behavior: ['records', 'incidents', 'incidentPeople'],
    care: ['screenings', 'visits', 'needs', 'referrals', 'health', 'visitFollow', 'visitRooms', 'homes', 'visitPlans', 'surveyRounds', 'surveyResponses'],
    counsel: ['cases', 'apptLog', 'progress', 'counsellors'],
    drugs: ['drugs', 'records'],
    discipline: ['discipline'],
    leave: ['leave'],
    nurse: ['nurse', 'nurseFollow', 'nurseNow', 'nurseHealth'],
  };
  const LAZY = new Set(['visitRooms', 'homes', 'visitPlans', 'surveyRounds', 'surveyResponses', 'nurseNow', 'nurseHealth', 'gradeStaff', 'subjects']);
  const appOn = (id) => Store.s.apps[id] !== false && Store.appOk(id);
  // kinds a page needs (main.js render asks before drawing); null = nothing beyond sign-in
  function pageKinds(path) {
    const parts = path.split('/');
    const all = (lazyToo) => Object.keys(APP_KINDS).filter(appOn).flatMap((id) => APP_KINDS[id].filter((k) => lazyToo || !LAZY.has(k)));
    if (parts[0] === 'apps' && APP_KINDS[parts[1]]) return APP_KINDS[parts[1]];
    if (path === '' || parts[0] === 'reports') return all(false);
    if (parts[0] === 'student') return all(false).concat(appOn('nurse') ? ['nurseHealth'] : []); // allergy card on the student page
    if (['teachers', 'settings', 'registry'].includes(parts[0]) && Store.isAdmin()) return ['gradeStaff', 'subjects'];
    return null;
  }
  function setSlot(kind, list) {
    const p = SLOT[kind];
    if (p.length === 1) Store.data[p[0]] = list; else Store.data[p[0]][p[1]] = list;
  }

  const Store = {
    sb,
    decodeStudents,
    data: null,
    profile: null,
    directory: [],

    async session() {
      const s = check(await sb.auth.getSession()).session;
      // a paired gate TV keeps its sign-in (no 30-day rule); an admin revokes it by deleting the TV account
      if (s && remembers() && !this.recovery() && ls.get('sa-tv') !== '1') {
        const at = Number(ls.get('sa-login-at')) || 0;
        if (!at) ls.set('sa-login-at', String(Date.now())); // signed in before this rule: count 30 days from now
        else if (Date.now() - at > REMEMBER_DAYS * 864e5) { await sb.auth.signOut({ scope: 'local' }); return null; }
      }
      return s;
    },
    remembers,
    setRemember(on) { ls.set('sa-remember', on ? '1' : '0'); ls.set('sa-login-at', String(Date.now())); },
    // counts for the sign-in page (no personal data; callable before sign-in)
    async loginStats() { const { data, error } = await sb.rpc('login_stats'); return error ? null : data; },
    async signIn(email, password, remember = true) { this.setRemember(remember); check(await sb.auth.signInWithPassword({ email, password })); },
    // public auth settings (which sign-in providers are on); fetched once
    async authSettings() {
      if (this._authSettings) return this._authSettings;
      try { const r = await fetch(SA_CONFIG.supabaseUrl + '/auth/v1/settings', { headers: { apikey: SA_CONFIG.supabaseKey } }); this._authSettings = await r.json(); } catch (e) { return {}; }
      return this._authSettings;
    },
    // Google sign-in: leaves the page for Google and comes back signed in (a new account waits for approval like any sign-up).
    // Google refuses to show inside a frame (the school domain frames this site), so a framed page uses a pop-up that comes back
    // to google.html and the address in the tab stays; with pop-ups blocked the whole tab moves. true = signed in here.
    async signInWithGoogle(remember = true) {
      const framed = window.top !== window.self;
      const pop = framed ? window.open('', 'sa-google', 'width=500,height=680') : null; // before any await: a pop-up must come straight from the click
      try {
        const st = await this.authSettings();
        if (!(st.external && st.external.google)) throw new Error('google-off');
        this.setRemember(remember);
        const redirectTo = pop ? new URL('google.html', location.href).href : location.origin + location.pathname;
        const { data, error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo, skipBrowserRedirect: framed, queryParams: { prompt: 'select_account' } } });
        if (error) throw new Error(error.message);
        if (!framed) return false;
        if (!pop) { try { window.top.location.href = data.url; } catch (e) { window.open(data.url, '_blank', 'noopener'); } return false; }
        pop.location.href = data.url;
        const answer = await this.googleAnswer(pop);
        if (!answer) return false; // closed without choosing an account
        if (!answer.get('access_token')) throw new Error(answer.get('error_description') || 'google-fail');
        check(await sb.auth.setSession({ access_token: answer.get('access_token'), refresh_token: answer.get('refresh_token') }));
        return true;
      } catch (e) { if (pop) pop.close(); throw e; }
    },
    // what google.html sends back; only from our own pop-up on this same site. null = the pop-up was closed
    googleAnswer(pop) {
      return new Promise((resolve) => {
        const end = (v) => { clearInterval(timer); removeEventListener('message', got); resolve(v); };
        const got = (e) => { if (e.origin === location.origin && e.source === pop && e.data && typeof e.data.saGoogle === 'string') end(new URLSearchParams(e.data.saGoogle)); };
        const timer = setInterval(() => { if (pop.closed) setTimeout(() => end(null), 500); }, 1000);
        addEventListener('message', got);
      });
    },
    // forgot password: Supabase emails a link back to this page (it never says whether the email has an account)
    async resetPassword(email) { check(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
    recovery: () => ss.get('sa-recovery') === '1',
    async updatePassword(password) { check(await sb.auth.updateUser({ password })); ss.set('sa-recovery', null); },
    endRecovery() { ss.set('sa-recovery', null); },
    async signUp(name, email, password) {
      return check(await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } }));
    },
    // new staff say who they are while waiting for approval (checked in the database: own pending account only)
    async profileRequest(name) {
      check(await sb.rpc('profile_request', { p_name: name }));
      return this.loadProfile();
    },
    // yes / no: the name already has an approved account (pending accounts only; never which one)
    async nameTaken(name) { const { data, error } = await sb.rpc('profile_name_taken', { p_name: name }); return !error && data === true; },
    async signOut() { ls.set('sa-tv', '0'); const wasParent = this.profile && this.profile.role === 'parent'; ss.set('sa-recovery', null); ss.set(URL_KEY, null); ss.set('sa-filters', null); ss.set('sa-dc-month', null); await sb.auth.signOut(); location.hash = wasParent ? '#/parent' : '#/'; location.reload(); },

    /* ---- gate-TV pairing (28 Nov 2026): the TV keeps a random secret, shows a code; an admin accepts the code ---- */
    tvSecret() {
      let s = ls.get('sa-tv-secret');
      if (!/^[0-9a-f]{64}$/.test(s || '')) { s = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) => b.toString(16).padStart(2, '0')).join(''); ls.set('sa-tv-secret', s); }
      return s;
    },
    async sha256(text) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, '0')).join(''); },
    async tvStart(hash) { return check(await sb.rpc('tv_pair_start', { p_hash: hash })); },
    async tvStatus(code, hash) { return check(await sb.rpc('tv_pair_status', { p_code: code, p_hash: hash })); },
    async tvActivate(code, secret) {
      const res = await fetch(SA_CONFIG.supabaseUrl + '/functions/v1/tv-activate', {
        method: 'POST', headers: { apikey: SA_CONFIG.supabaseKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ code, secret }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.token) throw new Error(body.error || 'server');
      this.setRemember(true);
      ls.set('sa-tv', '1');
      check(await sb.auth.verifyOtp({ token_hash: body.token, type: 'email' }));
      ls.set('sa-tv-secret', ''); // used once; a new pairing makes a new one
    },
    isTv: () => ls.get('sa-tv') === '1',
    async tvApprove(code, name) { return check(await sb.rpc('tv_pair_approve', { p_code: code, p_name: name })); },

    /* ---- parents ---- */
    parentEmail: (studentId) => 'p' + String(studentId).trim() + '@parents.thk-student-affairs.invalid',
    // parents sign in with student ID + the student's national ID every time (checked and rate limited by the edge function)
    // busy server (5xx, network, auth rate limit): wait a random 2-8 s and try again, up to 4 times, without a message
    // (7 Dec 2026, a whole school signing in at once; random waits spread the retries). Wrong ID / locked / inactive never retry.
    async parentSignIn(studentId, cid, wait = (ms) => new Promise((r) => setTimeout(r, ms))) {
      for (let n = 0; ; n++) {
        let err;
        try {
          const res = await fetch(SA_CONFIG.supabaseUrl + '/functions/v1/parent-activate', {
            method: 'POST', headers: { apikey: SA_CONFIG.supabaseKey, 'Content-Type': 'application/json' },
            body: JSON.stringify({ studentId, cid }),
          });
          const body = await res.json().catch(() => ({}));
          if (res.ok && body.token) {
            this.setRemember(true);
            const r = await sb.auth.verifyOtp({ token_hash: body.token, type: 'email' });
            if (!r.error) return;
            err = new Error('server');
          } else if (res.status < 500 && res.status !== 408) throw Object.assign(new Error(body.error || 'server'), { final: true }); // invalid / locked / inactive
          else err = new Error('server');
        } catch (e) { if (e.final) throw e; err = new Error('server'); } // network error / busy: try again
        if (n >= 4) throw err;
        await wait(2000 + Math.random() * 6000);
      }
    },
    async parentView() { return check(await sb.rpc('parent_view')); },
    // leave requests filed by the student / parent (own linked child only, checked in the database)
    // Web Push (28 Nov 2026): this device's registration; the database decides who gets which notification
    async pushKey() { return check(await sb.rpc('push_public_key')); },
    async pushSubscribe(endpoint, p256dh, auth, ua) { return check(await sb.rpc('push_subscribe', { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_ua: ua })); },
    async pushUnsubscribe(endpoint) { return check(await sb.rpc('push_unsubscribe', { p_endpoint: endpoint })); },
    async pushTest() { return check(await sb.rpc('push_test')); },
    // usage report (2 Dec 2026; students / parents too since 7 Dec 2026, counted apart): each page load reports how long the data took (counts only, no name); never blocks the page
    perfReport(ms, ok) { if (this.profile && !['pending', 'security', 'none', 'intern'].includes(this.profile.role)) sb.rpc('perf_report', { p_ms: Math.round(ms), p_ok: ok }).then(() => {}, () => {}); },
    async usageData(days = 30) {
      const since = new Date(Date.now() - days * 864e5);
      const hours = check(await sb.from('usage_hourly').select('*').gte('hour', since.toISOString()).order('hour'));
      const act = await paged((a, b) => sb.from('staff_activity').select('day').gte('day', since.toISOString().slice(0, 10)).order('day').range(a, b));
      const perDay = {};
      act.forEach((r) => { perDay[r.day] = (perDay[r.day] || 0) + 1; });
      return { hours, perDay };
    },
    async notices() { return check(await sb.from('notices').select('id,title,body,url,tag,at,read_at').order('at', { ascending: false }).limit(30)); },
    async noticesSeen() { return check(await sb.rpc('notices_seen')); },
    // own notices up to `before` deleted on the server (every device); null = the function is not installed yet
    async noticesClear(before) { const r = await sb.rpc('notices_clear', { p_before: before }); if (r.error && /notices_clear|PGRST202/.test((r.error.code || '') + r.error.message)) return null; return check(r); },
    async adminTempPassword(user, password) { return check(await sb.rpc('admin_temp_password', { p_user: user, p_password: password })); },
    async setStaffStatus(id, status) { check(await sb.rpc('admin_set_staff_status', { p_user: id, p_status: status })); await this.refresh('users'); if (this.histLoaded) await this.ensureHistory('force'); },
    async adminPushMany(users, title, body) { return check(await sb.rpc('admin_push_many', { p_users: users, p_title: title, p_body: body })); },
    async adminPush(user, title, body) { return check(await sb.rpc('admin_push_send', { p_user: user, p_title: title, p_body: body })); },
    async parentLeaves() { return check(await sb.rpc('parent_leave_list')) || []; },
    async gateBoard() { return check(await sb.rpc('gate_board')) || []; },
    // TK-ONE emergency (fire / intruder) declared right now: {id, kind, drill, place, declared_at, instructions, assembly} or null; a failure = null (the board keeps working)
    async secActive() { const { data, error } = await sb.rpc('sec_active'); return error || !data || !data.id ? null : data; },
    async parentLeaveSave(p) { return check(await sb.rpc('parent_leave_save', { p })); },
    async parentLeavePhoto(id, photo) { return check(await sb.rpc('parent_leave_photo', { p_id: id, p_photo: photo })); },
    async parentLeaveCancel(id) { return check(await sb.rpc('parent_leave_cancel', { p_id: id })); },

    /* ---- API keys for other school systems (admin only, enforced in the database) ---- */
    async apiKeys() { return check(await sb.rpc('admin_list_app_keys')); },
    async issueKey(name, scopes) { const rows = check(await sb.rpc('admin_issue_app_key', { p_name: name, p_scopes: scopes })); return rows[0]; },
    async revokeKey(id) { check(await sb.rpc('admin_revoke_app_key', { p_client_id: id })); },
    // admin only, with the admin's own password (checked in the database); every attempt is logged in
    // registry_history. Students with data in any app are refused (move out / graduate instead).
    // moves the student to the 30-day bin (admin, or grade head for own grades); the photo stays until the bin is emptied
    async deleteStudent(id, password) {
      const r = check(await sb.rpc('delete_student', { p_id: id, p_password: password }));
      await this.refresh(...(r === 'ok' ? ['students', 'history'] : ['history']));
      if (r === 'ok') await this.loadTrash();
      return r;
    },
    async loadTrash() {
      this.data.trash = (check(await sb.rpc('student_trash_list')) || []).map((r) => ({ id: r.id, name: r.name, grade: r.grade, room: r.room, deletedAt: r.deleted_at, by: r.deleted_by_name || '', purgeAt: r.purge_at }));
      return this.data.trash;
    },
    async restoreStudent(id) {
      const r = check(await sb.rpc('restore_student', { p_id: id }));
      if (r === 'ok') await this.refresh('students', 'history');
      await this.loadTrash();
      return r;
    },
    // admin: remove photos of students whose 30 days are over (the nightly job only queues them)
    async purgePhotos() {
      const paths = check(await sb.rpc('admin_photo_purge_queue')) || [];
      if (!paths.length) return 0;
      // queued as '<bucket>/<path>' for app buckets, plain '<id>.jpg' for student portraits
      for (const b of ['drug-evidence', 'leave-photos']) { const l = paths.filter((p) => p.startsWith(b + '/')).map((p) => p.slice(b.length + 1)); if (l.length) check(await sb.storage.from(b).remove(l)); }
      const st = paths.filter((p) => !/^(drug-evidence|leave-photos)\//.test(p));
      if (st.length) check(await sb.storage.from('student-photos').remove(st));
      check(await sb.rpc('admin_photo_purged', { p_paths: paths }));
      return paths.length;
    },
    async apiLog(clientId) { return check(await sb.rpc('admin_api_log', { p_client_id: clientId, p_limit: 100 })); },

    /* ---- photos (private Storage bucket, short-lived signed links) ---- */
    signCached, forgetUrl,
    photoUrls(paths) { return signCached('student-photos', paths); },
    async uploadPhoto(studentId, blob) {
      const path = studentId + '.jpg';
      check(await sb.storage.from('student-photos').upload(path, blob, { upsert: true, contentType: 'image/jpeg', cacheControl: '3600' }));
      forgetUrl('student-photos', path);
      this.driveSync('student-photos', path);
      return path;
    },
    // copy of each new photo to the school Google Drive (folder per app / year / room); runs in the background,
    // a failure never blocks saving (it is logged in private.drive_sync_log)
    driveSync(bucket, path) {
      return sb.functions.invoke('drive-sync', { body: { bucket, path } })
        .then(({ error }) => { if (error) console.warn('drive-sync', path, error.message); return !error; })
        .catch((e) => { console.warn('drive-sync', path, e); return false; });
    },
    // bulk import (admin): never replaces a photo that is already there; photo_path is set only after the Drive copy exists,
    // so running the import again picks up exactly the students that did not finish
    async importPhoto(id, blob) {
      const path = id + '.jpg';
      const { error } = await sb.storage.from('student-photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' });
      if (error && !/exists|duplicate/i.test(error.message)) throw new Error(error.message);
      if (!await this.driveSync('student-photos', path)) throw new Error('เก็บลง Google Drive ไม่สำเร็จ');
      check(await sb.from('students').update({ photo_path: path }).eq('id', id));
    },

    async loadProfile() {
      // the stored session's user (no call to the auth server): a failed getUser() used to return null here and an APPROVED teacher saw
      // the "ยืนยันตัวตนครู" screen with a blank e-mail (user's screenshot, 4 Dec 2026). The profile select below still checks the token;
      // a network / token error throws → boot shows "เชื่อมต่อฐานข้อมูลไม่ได้ · ลองอีกครั้ง".
      const { data, error } = await sb.auth.getSession();
      if (error) throw error;
      const user = data.session && data.session.user;
      if (!user) return null;
      const rows = check(await sb.from('profiles').select('id,name,email,role,app_access,request,pw_temp_until,staff_status').eq('id', user.id));
      this.profile = rows[0] ? fromRow('users', rows[0]) : { id: user.id, name: user.email, email: user.email, role: 'none' };
      // signed in with a temporary password from the admin: must choose their own first (cleared by the database when they do)
      this.profile.staffStatus = (rows[0] && rows[0].staff_status) || 'active';
      this.profile.pwTemp = !!(rows[0] && rows[0].pw_temp_until && new Date(rows[0].pw_temp_until) > new Date());
      return this.profile;
    },

    async load() {
      const s = check(await sb.from('app_settings').select('*').eq('id', 1).single());
      this.data = { settings: { year: s.year, term: s.term, baseScore: s.base_score, warnBelow: s.warn_below, alertBelow: s.alert_below, apps: s.apps || {}, parentView: s.parent_view || {}, restoreRoles: s.restore_roles || {}, studentApps: s.student_apps || {}, drugPoints: s.drug_points || {}, terms: s.terms || {}, disciplineItems: s.discipline_items || [], schoolLoc: s.school_loc || null, flagNotify: s.flag_notify || { mode: 'save', time: '08:30' } },
        behavior: {}, care: {}, history: [] };
      this.loaded = new Set();
      // sign-in loads the shared lists + the non-lazy data of apps that are on for this person; the rest comes with ensurePage()
      const kinds = [...new Set(CORE.concat(Object.keys(APP_KINDS).filter(appOn).flatMap((id) => APP_KINDS[id].filter((k) => !LAZY.has(k)))))];
      // history (registry / staff changes) is NOT loaded here: ensureHistory() when a history tab opens (main.js render)
      this.histLoaded = false;
      await Promise.all([fetchFresh(kinds), this.isAdmin() && sb.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'parent').then(({ count }) => { this.data.parentCount = count || 0; })]);
      // 30-day bins are NOT loaded here: ensureBin() fetches one when its tab opens (main.js render)
      this.data.trash = [];
      this.data.appTrash = {};
      this.data.caseTrash = [];
      this.binLoaded = {};
      this.insLoaded = false; this.insurance = new Map(); // accident insurance: ensureInsurance() when the nurse app opens
      if (this.isAdmin()) this.purgePhotos().catch(() => {});
    },
    // put rows just written (as returned by the database) into the list, newest first / drop a deleted one
    merge(kind, rows) {
      const m = MAPS[kind], list = rows.map((r) => fromRow(kind, r)), ids = new Set(list.map((o) => o.id)), p = SLOT[kind];
      const old = (p.length === 1 ? this.data[p[0]] : this.data[p[0]][p[1]]) || [], k = (m.cols.find((c) => c[1] === m.order) || [])[0];
      const all = list.concat(old.filter((o) => !ids.has(o.id)));
      setSlot(kind, m.desc ? all.sort((a, b) => new Date(b[k]) - new Date(a[k])) : all);
    },
    async pull(kind, id) { const m = MAPS[kind], q = sb.from(m.table).select(m.cols.map((c) => c[1]).join(',')); this.merge(kind, check(await (Array.isArray(id) ? q.in('id', id) : q.eq('id', id)))); },
    drop(kind, id) { const p = SLOT[kind], old = (p.length === 1 ? this.data[p[0]] : this.data[p[0]][p[1]]) || []; setSlot(kind, old.filter((o) => o.id !== id)); },
    // history and the lazy app lists are fetched only once their page asked for them (ensureHistory / ensurePage); until then refresh skips them
    async refresh(...kinds) { await fetchFresh([...new Set(kinds)].filter((k) => (k !== 'history' || this.histLoaded) && (!LAZY.has(k) || this.loaded.has(k)))); },
    loaded: new Set(),
    pageKinds,
    // data a page needs that is not loaded yet (lazy lists, or an app switched on after sign-in); null = draw at once
    ensurePage(path) {
      const need = (pageKinds(path) || []).filter((k) => !this.loaded.has(k));
      if (!need.length) return null;
      // two renders overlapping must share one fetch: a second fetch would make the first one's reply "old", and each new
      // render would start another, so the page stayed on "กำลังโหลด…" forever (2 Dec 2026)
      return share('page:' + need.join(','), false, () => fetchFresh(need)
        .then(() => need.forEach((k) => this.loaded.add(k)))
        .catch((e) => { if (window.UI) UI.toast('โหลดข้อมูลไม่สำเร็จ: ' + e.message); need.forEach((k) => this.loaded.add(k)); }));
    },
    // ตรวจระเบียบวินัย (3 Dec 2026, user: load only the chosen month): sign-in has this month + checks waiting for a head;
    // another month / date range, or one student's checks (student page), are added when asked. key = 'm:2026-11', 'r:from:to', 's:<id>'
    discLoaded: new Set(),
    ensureDiscipline(key, from, to, sid) {
      if (this.discLoaded.has(key)) return null;
      return share('disc:' + key, false, () => {
        const m = MAPS.discipline;
        let q = sb.from(m.table).select(m.cols.map((c) => c[1]).join(','));
        // results is jsonb: send JSON text (contains() with a JS array sends Postgres array syntax → "invalid input syntax for type json")
        q = sid ? q.filter('results', 'cs', JSON.stringify([{ student_id: sid }])) : q.gte('day', from).lte('day', to);
        return q.order('at', { ascending: false }).limit(3000)
          .then((r) => { this.merge('discipline', check(r)); this.discLoaded.add(key); })
          .catch((e) => { if (window.UI) UI.toast('โหลดผลตรวจระเบียบไม่สำเร็จ: ' + e.message); this.discLoaded.add(key); });
      });
    },
    // registry / staff change history (can grow to thousands of rows): fetched when a history tab is entered, fresh each time
    ensureHistory(fresh) {
      if (this.histLoaded && !stale('history', fresh)) return null;
      return share('history', fresh, () => fetchFresh(['history']).then(() => { this.histLoaded = true; stamp('history'); })
        .catch((e) => { if (window.UI) UI.toast('โหลดประวัติไม่สำเร็จ: ' + e.message); }));
    },

    /* ---- writes ---- */
    async add(kind, obj) {
      const rows = (Array.isArray(obj) ? obj : [obj]).map((o) => toRow(kind, o));
      rows.forEach((r) => { if (kind !== 'students' && kind !== 'rules') delete r.id; });
      const m = MAPS[kind], small = ['records', 'screenings', 'visits', 'needs', 'referrals', 'health'].includes(kind);
      for (let i = 0; i < rows.length; i += 500) {
        const q = sb.from(m.table).insert(rows.slice(i, i + 500));
        if (small) this.merge(kind, check(await q.select(m.cols.map((c) => c[1]).join(',')))); else check(await q);
      }
      if (!small) await this.refresh(kind);
    },
    async update(kind, id, patch) {
      check(await sb.from(MAPS[kind].table).update(toRow(kind, patch)).eq('id', id));
      await this.refresh(kind, ...(kind === 'users' && this.isAdmin() ? ['history'] : []));
    },
    // leave request phone → registry (4 Dec 2026): returns the stored number list; homeroom / own-grade head / admin (checked in the DB)
    async leavePhoneToRegistry(id, field, mode, name) {
      return check(await sb.rpc('leave_phone_to_registry', { p_id: id, p_field: field, p_mode: mode, p_name: name }));
    },
    async upsert(kind, list) {
      const rows = list.map((o) => toRow(kind, o));
      for (let i = 0; i < rows.length; i += 500) check(await sb.from(MAPS[kind].table).upsert(rows.slice(i, i + 500)));
      await this.refresh(kind);
    },
    // delete with the user's password (checked + logged in the database); kind: record | health | case | subjects
    // remove a user account (admin only, own password, logged). returns ok | bad_password | locked | self | last_admin | not_found
    async deleteUser(id, password) {
      const r = check(await sb.rpc('admin_delete_user', { p_id: id, p_password: password }));
      if (r === 'ok') await this.refresh('users', 'teacherRooms', 'teacherGrades', 'history');
      return r;
    },
    // many accounts at once (admin; one password). returns {result: ok, deleted, skipped} | bad_password | locked | 'missing' (function not installed)
    async deleteUsers(ids, password) {
      const { data, error } = await sb.rpc('admin_delete_users', { p_ids: ids, p_password: password });
      if (error && (error.code === 'PGRST202' || /admin_delete_users/.test(error.message || ''))) return 'missing';
      const r = check({ data, error }) || {};
      if (r.result === 'ok') await this.refresh('users', 'teacherRooms', 'teacherGrades', 'history');
      return ['bad_password', 'locked'].includes(r.result) ? r.result : r;
    },
    // many leave requests at once (admin; one password; each goes to the 30-day bin). returns ok | bad_password | locked
    async deleteLeaves(ids, password) {
      const r = check(await sb.rpc('leave_delete_many', { p_ids: ids, p_password: password })) || {};
      if (r.result === 'ok') {
        const gone = new Set(ids);
        setSlot('leave', (this.data.leave || []).filter((x) => !gone.has(x.id)));
        await Promise.all([this.loadAppTrash('leave'), this.refresh('history')]);
      }
      return r.result === 'ok' ? 'ok' : r.result;
    },
    async deleteItem(kind, id, password) {
      const r = check(await sb.rpc('delete_item', { p_kind: kind, p_id: String(id), p_password: password }));
      const slots = { nurse: ['nurseNow', 'nurseFollow'], case: ['cases', 'progress'], subjects: ['subjects'], inquiry: ['records'], pk04: ['records'] }[kind];
      const list = { record: 'records', health: 'health', drug: 'drugs', nurse: 'nurse', discipline: 'discipline', leave: 'leave', visit_follow: 'visitFollow' }[kind];
      if (r === 'ok') {
        const d = kind === 'drug' && this.data.drugs.find((x) => x.id === id);
        if (d && d.recordId) this.drop('records', d.recordId);
        if (list) this.drop(list, id);
        await this.refresh(...(slots || []), ...(this.isAdmin() ? ['history'] : []));
      }
      if (r === 'ok' && kind === 'case') await this.loadCaseTrash();
      if (r === 'ok' && (kind === 'record' || kind === 'health' || kind === 'drug' || kind === 'nurse' || kind === 'discipline' || kind === 'leave' || kind === 'inquiry' || kind === 'cctv' || kind === 'lost' || kind === 'pk04' || kind === 'cert')) await this.loadAppTrash({ record: 'behavior', health: 'care', drug: 'drugs', nurse: 'nurse', discipline: 'discipline', leave: 'leave', inquiry: 'behavior', cctv: 'cctv', lost: 'lost', pk04: 'behavior', cert: 'cert' }[kind]);
      return r;
    },
    // deleted counselling cases, kept 30 days (counsellors and admins)
    // bin of one app ('registry', 'counsel' or an app id): a promise while it must be fetched (first time, or fresh = tab just entered), else null
    ensureBin(bin, fresh) {
      this.binLoaded = this.binLoaded || {};
      // tab entered again within a minute of the last load: keep that list (own deletes / restores reload the bin themselves)
      if (!this.binOk(bin) || (this.binLoaded[bin] && (!fresh || Date.now() - this.binLoaded[bin] < 60000))) return null;
      return share('bin:' + bin, fresh, () => (bin === 'registry' ? this.loadTrash() : bin === 'counsel' ? this.loadCaseTrash() : this.loadAppTrash(bin))
        .then(() => { this.binLoaded[bin] = Date.now(); })
        .catch((e) => { this.binLoaded[bin] = Date.now() - 60000; if (window.UI) UI.toast('โหลดรายการที่ลบไว้ไม่สำเร็จ: ' + e.message); }));
    },
    async loadCaseTrash() {
      this.data.caseTrash = (check(await sb.rpc('case_trash_list')) || []).map((r) => ({ id: r.id, studentId: r.student_id, openDate: r.open_date, sessions: r.sessions_n, deletedAt: r.deleted_at, by: r.deleted_by_name || '', purgeAt: r.purge_at }));
      return this.data.caseTrash;
    },
    // deleted behaviour records / health logs, kept 30 days; each app has its own bin
    async loadAppTrash(app) {
      this.data.appTrash = this.data.appTrash || {};
      this.data.appTrash[app] = (check(await sb.rpc('app_trash_list', { p_app: app })) || []).map((r) => ({ id: r.id, kind: r.kind, studentId: r.student_id, label: r.label, itemAt: r.item_at, itemBy: r.by_name || '', deletedAt: r.deleted_at, by: r.deleted_by_name || '', purgeAt: r.purge_at }));
      return this.data.appTrash[app];
    },
    async restoreItem(id, app) {
      const r = check(await sb.rpc('restore_item', { p_id: id }));
      if (r === 'ok') await this.refresh(...({ behavior: ['records'], care: ['health', 'visitFollow'], drugs: ['drugs', 'records'], discipline: ['discipline'], leave: ['leave'], nurse: ['nurse', 'nurseNow', 'nurseFollow'] }[app] || []), ...(this.isAdmin() ? ['history'] : []));
      await this.loadAppTrash(app);
      return r;
    },
    // แบบประเมินตนเองออนไลน์ (round code for a room; answers come in signed out through survey_submit)
    async surveyOpen(grade, room, hours) { const code = check(await sb.rpc('survey_open', { p_grade: grade, p_room: room, p_hours: hours })); await this.refresh('surveyRounds'); return code; },
    async surveyClose(id) { check(await sb.rpc('survey_close', { p_id: id })); await this.refresh('surveyRounds'); },
    // ขออนุญาตออกนอกโรงเรียน: every step goes through leave_save / leave_action (the database checks who may do what)
    async saveLeave(p) { const id = check(await sb.rpc('leave_save', { p })); await this.pull('leave', id); return id; },
    async leaveRetake(id, note) { check(await sb.rpc('leave_photo_retake', { p_id: id, p_note: note })); await this.pull('leave', id); },
    async leaveAction(id, action, note = '', photos = null, sign = null) { check(await sb.rpc('leave_action', { p_id: id, p_action: action, p_note: note, p_photos: photos, p_sign: sign })); await this.pull('leave', id); },
    // one photo into the request's folder (e.g. who picks the student up), copied to Google Drive in the background
    // สรุปการเยี่ยมบ้านประจำห้อง: written answers 19–22 (the counts come from the visits themselves)
    async homePinSet(sid, p) { check(await sb.rpc('home_pin_set', { p_student: sid, p_lat: p.lat, p_lng: p.lng, p_accuracy: p.accuracy, p_source: p.source })); await this.refresh('homes'); },
    async visitFollowSave(p) { const id = check(await sb.rpc('visit_follow_save', { p })); await this.refresh('visitFollow'); return id; },
    async visitPlanSave(p) { const id = check(await sb.rpc('visit_plan_save', { p })); await this.refresh('visitPlans'); return id; },
    async visitPlanDelete(id) { check(await sb.rpc('visit_plan_delete', { p_id: id })); await this.refresh('visitPlans'); },
    async homePinImport(rows, replace) {
      const sum = { saved: 0, kept: 0, refused: 0, bad: 0 };
      for (let i = 0; i < rows.length; i += 500) { // the database takes ≤ 500 rows a call
        const r = check(await sb.rpc('home_pin_import', { p_rows: rows.slice(i, i + 500), p_replace: !!replace }));
        Object.keys(sum).forEach((k) => { sum[k] += Number(r[k]) || 0; });
      }
      await this.refresh('homes', ...(this.isAdmin() ? ['history'] : []));
      return sum;
    },
    async homePinClear(sid) { check(await sb.rpc('home_pin_clear', { p_student: sid })); await this.refresh('homes'); },
    async saveVisitRoom(p) { check(await sb.rpc('care_room_save', { p })); await this.refresh('visitRooms'); },
    // a finished form as PDF: into the private bucket, copied to Google Drive, then removed here (Drive keeps it; the system stays light)
    async saveDocument(path, blob) {
      check(await sb.storage.from('documents').upload(path, blob, { contentType: 'application/pdf', upsert: true }));
      const ok = await this.driveSync('documents', path);
      if (ok) await sb.storage.from('documents').remove([path]);
      return ok;
    },
    // nurse room (2 Dec 2026): the homeroom teacher signs that they know a student went home / to hospital
    // 3 Dec 2026: plus a photo of who picked the student up / the student leaving for hospital (shown on the gate TV)
    async nurseAck(id, blob, photo) {
      const t = Date.now().toString(36), path = `${id}/ack-${t}.jpg`, pic = `${id}/ack-photo-${t}.jpg`;
      check(await sb.storage.from('nurse-signs').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' }));
      check(await sb.storage.from('nurse-signs').upload(pic, photo, { contentType: 'image/jpeg', cacheControl: '3600' }));
      const r = check(await sb.rpc('nurse_ack', { p_id: id, p_sign: path, p_photo: pic }));
      this.driveSync('nurse-signs', path); this.driveSync('nurse-signs', pic); // Drive copy: ห้องพยาบาล › year › room
      await this.pull('nurse', id);
      return r;
    },
    async leavePhotoUpload(id, blob, kind = 'pickup') {
      const path = `${id}/${kind}-${Date.now().toString(36)}.jpg`;
      check(await sb.storage.from('leave-photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' }));
      this.driveSync('leave-photos', path);
      return path;
    },
    // photos: private bucket leave-photos, <request id>/<name>.jpg, copied to Google Drive in the background
    async leavePhotos(id, blobs) {
      const x = this.data.leave.find((y) => y.id === id), paths = [...((x && x.photos) || [])];
      for (const b of blobs) {
        const path = `${id}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.jpg`;
        check(await sb.storage.from('leave-photos').upload(path, b, { contentType: 'image/jpeg', cacheControl: '3600' }));
        paths.push(path);
        this.driveSync('leave-photos', path);
      }
      check(await sb.rpc('leave_action', { p_id: id, p_action: 'photos', p_photos: paths.slice(0, 5) }));
      await this.pull('leave', id);
    },
    // any private bucket: signed links (1 hour) for the paths the storage policies let this person read
    signedUrls(bucket, paths) { return signCached(bucket, paths); },
    // ตารางสอน (8 Dec 2026, tables tt_periods / tt_slots, staff read): what one class has right now, Bangkok time.
    // One request per class, kept in memory 10 minutes; '' when the class has no timetable or it is the weekend.
    ttNow(g, r, at = new Date()) {
      const key = this.s.year + '/' + this.s.term + ':' + g + '/' + r, c = ttCache.get(key), now = at.getTime();
      const load = c && c.t > now ? c.p : (async () => {
        const [p, sl] = await Promise.all([
          sb.from('tt_periods').select('period,starts,ends').eq('year', this.s.year).eq('term', this.s.term),
          sb.from('tt_slots').select('day,period,kind,subject,teacher,place').eq('year', this.s.year).eq('term', this.s.term).eq('grade', g).eq('room', r)]);
        if (p.error || sl.error) throw p.error || sl.error;
        return { periods: p.data || [], slots: sl.data || [] };
      })();
      if (!(c && c.t > now)) { ttCache.set(key, { p: load, t: now + 10 * 6e4 }); load.catch(() => ttCache.delete(key)); }
      return load.then((d) => ttText(d, at));
    },
    // own profile photo (29 Nov 2026): <user id>.jpg in the private bucket staff-photos, copied to Drive (ทะเบียนครู › ปี › รูปครู)
    async setMyPhoto(blob) {
      const path = this.user().id + '.jpg';
      check(await sb.storage.from('staff-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: true, cacheControl: '60' }));
      forgetUrl('staff-photos', path);
      this.driveSync('staff-photos', path);
    },
    async removeMyPhoto() { check(await sb.storage.from('staff-photos').remove([this.user().id + '.jpg'])); forgetUrl('staff-photos', this.user().id + '.jpg'); },
    // pictures go to Drive (rule, 28 Nov 2026): upload to the private bucket first, the row keeps only the path, then driveSync
    async uploadVisitPhoto(studentId, blob) {
      const path = `${studentId}/${Date.now()}.jpg`;
      check(await sb.storage.from('visit-photos').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' }));
      return path;
    },
    async uploadInquirySign(inquiryId, blob) {
      const path = `${inquiryId}/sign-${Date.now()}.jpg`;
      check(await sb.storage.from('inquiry-signs').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' }));
      return path;
    },
    leaveUrls(paths) { return signCached('leave-photos', paths); },
    // ตรวจระเบียบวินัย (3 Dec 2026): homeroom saves pass / fail, the grade head decides warn / deduct; no behaviour points
    // one tap of the live check (4 Dec 2026): saved at once into the shared draft; returns the draft's results
    async markDiscipline(p) { return check(await sb.rpc('discipline_mark', { p })); },
    // one discipline check as stored (snake_case), for the live check dialog after a Broadcast ping
    async disciplineRow(id) { return check(await sb.from('discipline_checks').select('id,grade,room,day,status,items,results,note').eq('id', id).maybeSingle()); },
    async saveDiscipline(p) { const id = check(await sb.rpc('discipline_save', { p })); await this.pull('discipline', id); return id; },
    async reviewDiscipline(id, p) { check(await sb.rpc('discipline_review', { p_id: id, p })); await this.pull('discipline', id); },
    /* ---- บุหรี่ / สารเสพติด: writes go through functions (a deduction also lands in behaviour records) ---- */
    async saveDrug(p) {
      const id = check(await sb.rpc('drug_save', { p }));
      await this.pull('drugs', id);
      const d = this.data.drugs.find((x) => x.id === id);
      if (d && d.recordId) await this.pull('records', d.recordId);
      return id;
    },
    // evidence photos: private bucket drug-evidence, <case id>/<name>.jpg, short-lived signed links
    _evUrls: new Map(),
    async evidenceUrls(paths) {
      (await signCached('drug-evidence', paths)).forEach((u, p) => this._evUrls.set(p, u)); // drugs.js reads _evUrls for the links
      return this._evUrls;
    },
    async uploadEvidence(caseId, blob) {
      const path = `${caseId}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}.jpg`;
      check(await sb.storage.from('drug-evidence').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '3600' }));
      this.driveSync('drug-evidence', path);
      return path;
    },
    async removeEvidence(paths) { if (paths.length) check(await sb.storage.from('drug-evidence').remove(paths)); paths.forEach((p) => { this._evUrls.delete(p); forgetUrl('drug-evidence', p); }); },
    async updateDrug(id, p) { const r = check(await sb.rpc('drug_update', { p_id: id, p })); await this.pull('drugs', id); return r; },
    /* ---- ห้องพยาบาล: writes go through nurse_save / nurse_update (any staff may check a resting student out) ---- */
    async saveNurse(p) { const id = check(await sb.rpc('nurse_save', { p })); await this.pull('nurse', id); await this.refresh('nurseNow', 'nurseFollow'); return id; },
    async updateNurse(id, p) { const r = check(await sb.rpc('nurse_update', { p_id: id, p })); await this.pull('nurse', id); await this.refresh('nurseNow', 'nurseFollow'); return r; },
    async nurseVital(id, p) { check(await sb.rpc('nurse_vital', { p_id: id, p })); await this.pull('nurse', id); },
    async nurseFollowUp(id, p) { check(await sb.rpc('nurse_follow', { p_id: id, p })); await this.pull('nurse', id); await this.refresh('nurseFollow'); },
    // allergies / chronic illness: the database checks who may write and refuses to overwrite a newer version (seen)
    async saveHealth(p) { const r = check(await sb.rpc('nurse_health_save', { p })); if (r) this.merge('nurseHealth', [r]); else this.drop('nurseHealth', p.student_id); },
    async nurseAlert(id) { const r = check(await sb.rpc('nurse_alert', { p_student: id })); return { health: r.health ? fromRow('nurseHealth', r.health) : null, given: r.given || [], guardian: r.guardian || null, insurance: r.insurance || null, insuranceYear: r.insurance_year }; },
    /* ---- accident insurance (nurse app): one row per paid student for the current academic year; loaded when the nurse app opens ---- */
    insurance: new Map(),
    ensureInsurance(fresh) {
      if (!this.appOk('nurse') || (this.insLoaded && !stale('insurance', fresh))) return null;
      return share('insurance', fresh, () => paged((a, b) => sb.from('student_insurance').select('student_id,year,insurer,source,by_name,updated_at').eq('year', this.data.settings.year).order('student_id').range(a, b))
        .then((rows) => { stamp('insurance'); this.insurance = new Map(rows.map((r) => [r.student_id, { insurer: r.insurer, source: r.source, by: r.by_name, updatedAt: r.updated_at }])); })
        .catch((e) => { if (window.UI) UI.toast('โหลดข้อมูลประกันไม่สำเร็จ: ' + e.message); })
        .finally(() => { this.insLoaded = true; }));
    },
    canInsurance() { return this.isAdmin() || this.nurseStaff(); },
    // screening notes over 60 characters are not in the sign-in bundle (3 Dec 2026, ≈1 MB of imported notes):
    // one student's when a student page opens (sid), or only the given rows (the page of the คัดกรอง table on screen, a report)
    ensureScreenNotes(sid, ids) {
      const list = (this.data.care && this.data.care.screenings) || [];
      const want = ids && new Set(ids);
      const need = list.filter((x) => x.noteCut && (want ? want.has(x.id) : x.studentId === sid));
      if (!need.length) return null;
      const key = 'snotes:' + (want ? need.map((x) => x.id).sort().join(',') : sid);
      return share(key, false, () => paged((a, b) => { const q = sb.from('care_screenings').select('id,note').order('id').range(a, b); return want ? q.in('id', need.map((x) => x.id)) : q.eq('student_id', sid); })
        .then((rows) => { const m = new Map(rows.map((r) => [r.id, r.note || ''])); list.forEach((x) => { if (m.has(x.id)) x.note = m.get(x.id); }); })
        .catch((e) => { if (window.UI) UI.toast('โหลดหมายเหตุผลคัดกรองไม่สำเร็จ: ' + e.message); })
        .finally(() => need.forEach((x) => { x.noteCut = false; })));
    },
    // fill the cut notes of the rows shown on the current table page (cells <td data-snote="<id>">)
    async fillScreenNotes(t) {
      const cells = [...t.querySelectorAll('tr:not(.pg-hide) > td[data-snote]')];
      if (!cells.length) return;
      await this.ensureScreenNotes(null, cells.map((c) => c.dataset.snote));
      const by = new Map(((this.data.care && this.data.care.screenings) || []).map((x) => [x.id, x]));
      cells.forEach((c) => { const x = by.get(c.dataset.snote); if (x && !x.noteCut) { c.textContent = x.note || '—'; c.removeAttribute('data-snote'); } });
    },
    /* ---- days each staff account used the system (only the date): ping once a Bangkok day while the page is open; admin reads a summary ---- */
    activityPing() {
      const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Bangkok' });
      if (this.pingDay === day || !this.profile || ['parent', 'pending', 'security', 'none', 'intern'].includes(this.profile.role)) return;
      this.pingDay = day;
      sb.rpc('activity_ping').then(({ error }) => { if (error) this.pingDay = null; });
    },
    /* ---- who is online now (29 Nov 2026): every open page says "still here" once a minute; admin reads who was seen in 5 minutes ---- */
    presencePing() {
      if (!this.profile || ['pending', 'security', 'none', 'intern'].includes(this.profile.role) || document.hidden) return; // parents too since 8 Dec 2026 (count only)
      if (this.pingAt && Date.now() - this.pingAt < 50000) return;
      this.pingAt = Date.now();
      sb.rpc('presence_ping').then(({ error }) => { if (error) this.pingAt = 0; });
    },
    online: null, // Map user id → last seen (admin only)
    async loadOnline() {
      if (!this.isAdmin()) return null;
      const [{ data, error }, st] = await Promise.all([sb.rpc('staff_online_now'), sb.rpc('student_online_now')]);
      if (error) throw error;
      this.online = new Map((data || []).map((r) => [r.user_id, r.seen_at]));
      this.studentsOnline = st.error ? null : st.data; // { total, grades: { '1': n } } — a count, never who
      return this.online;
    },
    /* ---- ผู้ช่วยเฝ้าระวัง (12 Dec 2026): warning signs the database computes for the person's own students (home page) ---- */
    watch: null, // Map student id → [{ k, n }]
    ensureWatch() {
      if (this.watch && Date.now() - this.watchAt < 600000) return null;
      return share('watch', false, () => sb.rpc('watch_mine').then(({ data, error }) => {
        this.watchAt = Date.now();
        const m = new Map();
        if (!error) (data || []).forEach((x) => { if (!m.has(x.s)) m.set(x.s, []); m.get(x.s).push({ k: x.k, n: Number(x.n) }); });
        this.watch = m; // missing function / error = no extra signs (home keeps its own score / screening list)
      }));
    },
    activity: null, // Map user id → { last, d7, d30 } (admin, loaded when ทะเบียนครู opens)
    ensureActivity(fresh) {
      if (!this.isAdmin() || (this.activity && !stale('activity', fresh))) return null;
      return share('activity', fresh, () => sb.rpc('admin_activity').then(({ data, error }) => {
        if (error) throw error;
        stamp('activity');
        this.activity = new Map((data || []).map((r) => [r.user_id, { last: r.last_day, d7: r.d7, d30: r.d30 }]));
      }).catch((e) => { this.activity = new Map(); if (window.UI) UI.toast('โหลดข้อมูลการใช้งานไม่สำเร็จ: ' + e.message); }));
    },
    async insuranceImport(cids, insurer, replace) { const r = check(await sb.rpc('insurance_import', { p_year: this.data.settings.year, p_insurer: insurer, p_cids: cids, p_replace: replace })); await this.ensureInsurance('force'); return r; },
    async insuranceSet(id, paid) { const r = check(await sb.rpc('insurance_set', { p_student: id, p_year: this.data.settings.year, p_paid: paid })); await this.ensureInsurance('force'); return r; },
    async restoreCase(id) {
      const r = check(await sb.rpc('restore_case', { p_id: id }));
      if (r === 'ok') await this.refresh('cases', 'progress', ...(this.isAdmin() ? ['history'] : []));
      await this.loadCaseTrash();
      return r;
    },
    /* ---- one incident, several students (e.g. a fight) ---- */
    async recordIncident({ at, place, detail, rule, people, term = this.termKey() }) {
      const inc = check(await sb.from('behavior_incidents').insert({ occurred_at: at, place: place || '', detail: detail || '' }).select(MAPS.incidents.cols.map((c) => c[1]).join(',')).single());
      const rows = check(await sb.from('behavior_records').insert(people.map((p) => ({
        student_id: p.studentId, rule_id: rule.id, title: rule.name, points: p.points, note: detail || '', at, term,
        incident_id: inc.id, involvement: p.involvement,
      }))).select(MAPS.records.cols.map((c) => c[1]).join(',')));
      this.merge('incidents', [inc]); this.merge('records', rows);
      this.data.behavior.people.push(...rows.map((r) => ({ incidentId: inc.id, studentId: r.student_id, involvement: r.involvement })));
      return inc.id;
    },

    /* ---- counselling cases ---- */
    async apptAction(caseId, action, note, date, time) {
      const r = check(await sb.rpc('counsel_appt_action', { p_case: caseId, p_action: action, p_note: note, p_date: date || null, p_time: (date && time) || null }));
      await this.refresh('cases', 'apptLog', 'progress');
      return r;
    },
    async saveCase(c) {
      const row = { student_id: c.studentId, open_date: c.openDate || null, problem_types: c.types || [], severity: c.severity, plan: c.plan,
        next_appt: c.nextAppt || null, next_appt_time: (c.nextAppt && c.nextTime) || null, owner_email: c.owner || null, consent: Array.from({ length: 8 }, (_, i) => !!(c.consent && c.consent[i])),
        // sessions already recorded when this appointment is set; a later session = the appointment was met (the database keeps it unless the date changes)
        appt_after_session: Math.min(50, (c.sessions || []).filter((s) => s.date).length) };
      if (c.legacyId) row.legacy_id = c.legacyId;
      let id = c.id;
      const ret = 'id,updated_at';
      if (id) {
        let q = sb.from('counsel_cases').update(row).eq('id', id);
        if (c.updatedAt) q = q.eq('updated_at', c.updatedAt);
        const rows = check(await q.select(ret));
        if (!rows.length) throw new Error('มีผู้แก้ไขหรือลบเคสนี้หลังจากที่คุณเปิด ยังไม่ได้บันทึกของคุณ · คัดลอกข้อความของคุณไว้ก่อน แล้วโหลดหน้าใหม่');
        if (c.updatedAt) c.updatedAt = rows[0].updated_at; // a retry after a failed session save must not look like someone else's edit
      } else {
        const r = check(await sb.from('counsel_cases').insert(row).select(ret).single());
        id = c.id = r.id; c.updatedAt = r.updated_at; // a retry updates this case instead of adding a second one
      }
      const sessions = (c.sessions || []).slice(0, 6);
      if (sessions.length) {
        check(await sb.from('counsel_case_sessions').upsert(sessions.map((s, i) => ({
          case_id: id, session_no: i + 1, session_date: s.date || null,
          note_a: s.notes[0] || '', note_b: s.notes[1] || '', note_c: s.notes[2] || '', note_d: s.notes[3] || '',
          checklist: Array.from({ length: 6 }, (_, j) => !!(s.check && s.check[j])),
        })), { onConflict: 'case_id,session_no' }));
      }
      // an import (no updatedAt) never removes sessions recorded here
      if (c.updatedAt) check(await sb.from('counsel_case_sessions').delete().eq('case_id', id).gt('session_no', sessions.length));
      return id;
    },
    // old app case id -> our case id (so importing the same export twice updates instead of duplicating)
    async legacyCaseIds() {
      const rows = await paged((a, b) => sb.from('counsel_cases').select('id,legacy_id').not('legacy_id', 'is', null).range(a, b));
      return new Map(rows.map((r) => [r.legacy_id, r.id]));
    },
    async importHealth(list) {
      const rows = list.map((h) => ({ legacy_id: h.legacyId || null, student_id: h.studentId, log_date: h.date, symptom: h.symptom, referred: !!h.referred,
        detail: h.detail || '', action_taken: h.action || '', by_name: h.by || '' }));
      const withId = rows.filter((r) => r.legacy_id), without = rows.filter((r) => !r.legacy_id);
      for (let i = 0; i < withId.length; i += 500) check(await sb.from('health_logs').upsert(withId.slice(i, i + 500), { onConflict: 'legacy_id', ignoreDuplicates: true }));
      for (let i = 0; i < without.length; i += 500) check(await sb.from('health_logs').insert(without.slice(i, i + 500)));
      return rows.length;
    },

    /* ---- subject teachers (current term) ---- */
    async importSubjects(rows, replace) {
      const { year, term } = this.s;
      if (replace) check(await sb.from('teacher_subjects').delete().eq('year', year).eq('term', term));
      const out = rows.map((r) => ({ year, term, grade: r.grade, room: r.room, subject_code: r.code, subject_name: r.subject || '', staff_email: r.email.toLowerCase(), staff_name: r.staffName || '' }));
      for (let i = 0; i < out.length; i += 500) check(await sb.from('teacher_subjects').upsert(out.slice(i, i + 500), { onConflict: 'year,term,grade,room,subject_code,staff_email', ignoreDuplicates: true }));
      await this.refresh('subjects');
    },

    async setRooms(userId, rooms) {
      // one call: replaces the set and logs the change in the staff history
      check(await sb.rpc('admin_set_rooms', { p_user: userId, p_rooms: rooms.map(([g, r]) => [Number(g), Number(r)]) }));
      await this.refresh('teacherRooms', 'history', 'students', 'records', 'progress', 'screenings', 'visits', 'needs', 'referrals', 'health');
    },
    async setGrades(userId, grades) {
      check(await sb.rpc('admin_set_grades', { p_user: userId, p_grades: grades.map(Number) }));
      await this.refresh('teacherGrades', 'history', 'students', 'records', 'progress', 'screenings', 'visits', 'needs', 'referrals', 'health');
    },
    async saveSettings(patch) {
      const COL = { year: 'year', term: 'term', baseScore: 'base_score', warnBelow: 'warn_below', alertBelow: 'alert_below', apps: 'apps', parentView: 'parent_view', restoreRoles: 'restore_roles', studentApps: 'student_apps', drugPoints: 'drug_points', terms: 'terms', schoolLoc: 'school_loc', flagNotify: 'flag_notify' };
      check(await sb.from('app_settings').update(Object.fromEntries(Object.entries(patch).map(([k, v]) => [COL[k], v]))).eq('id', 1));
      Object.assign(this.s, patch);
    },
    async promote(year) { check(await sb.rpc('promote_students', { p_year: year })); await this.load(); },
    async log(studentId, action, detail) {
      await this.add('history', { studentId: studentId || '', action, detail });
    },
    // every table the admin may read, as rows (no photos, passwords or bins); paging needs a fixed order
    async backup() {
      const tables = { students: 'id', profiles: 'id', app_settings: 'id', teacher_rooms: 'user_id,grade,room', teacher_grades: 'user_id,grade', grade_staff: 'grade,name', teacher_subjects: 'id', parent_links: 'user_id,student_id',
        registry_history: 'id', behavior_rules: 'id', behavior_incidents: 'id', behavior_records: 'id', care_screenings: 'id', care_visits: 'id', care_visit_rooms: 'id', care_needs: 'id', care_referrals: 'id', health_logs: 'id',
        counsel_cases: 'id', counsel_case_sessions: 'case_id,session_no', counsel_appt_log: 'id', drug_cases: 'id', discipline_checks: 'id', leave_requests: 'id', survey_rounds: 'id', survey_responses: 'id', nurse_visits: 'id', nurse_health: 'student_id', student_insurance: 'student_id,year', student_homes: 'student_id', care_visit_plans: 'id', care_visit_follow: 'id', flag_checks: 'id', flag_appeals: 'id', life_news: 'id', cert_requests: 'id', gift_sends: 'id', gift_cats: 'id', feedback: 'id' };
      const out = { at: new Date().toISOString(), tables: {} };
      for (const [t, key] of Object.entries(tables)) out.tables[t] = await paged((a, b) => key.split(',').reduce((q, k) => q.order(k), sb.from(t).select('*')).range(a, b));
      return out;
    },

    /* ---- reads ---- */
    get s() { return this.data.settings; },
    user() { return this.profile; },
    isAdmin() { return this.profile && this.profile.role === 'admin'; },
    canSeeConfidential() { const r = this.profile && this.profile.role; return r === 'admin' || r === 'counselor'; },
    student(id) {
      const arr = this.data.students;
      if (this._sArr !== arr) { this._sArr = arr; this._sMap = new Map(arr.map((s) => [s.id, s])); }
      return this._sMap.get(id) || this.directory.find((s) => s.id === id);
    },
    // students the nurse app may record: everyone for a nurse-room teacher the admin chose
    nurseStudents() { return this.profile.role === 'teacher' ? this.directory.filter((s) => s.status === 'studying') : this.activeStudents(); },
    nurseStaff() { return !!(this.profile.apps && this.profile.apps.nurse_staff === true); },
    // ครูให้คำปรึกษา (user, 27 Nov 2026): a teacher the admin chose works the counselling app for every grade (database: private.counsel_staff)
    counselStaff() { return this.profile.role === 'teacher' && !!(this.profile.apps && this.profile.apps.counsel_staff === true) && this.appOk('counsel'); },
    // grades chosen by the admin (empty = every grade); the database applies the same rule (private.counsel_student_ok)
    // ตรวจระเบียบวินัย fine rights (17 Dec 2026): disc_check / disc_review switches + optional grades (none = every grade); the DB checks the same (private.disc_grade_ok)
    discOk(key, g) { return this.dutyOk(key, g); },
    // fine-rights switches (17 Dec 2026): disc_check / disc_review (discipline), beh_record / beh_task / beh_head (behavior); the DB checks the same
    dutyOk(key, g) { const a = (this.profile && this.profile.apps) || {}; if (a[key] !== true || !this.appOk(key.startsWith('beh_') ? 'behavior' : key.startsWith('leave_') ? 'leave' : 'discipline')) return false; const gl = a[key + '_grades']; if (!Array.isArray(gl)) return true; const l = gl.map(Number); return g == null ? l.length > 0 : l.includes(Number(g)); }, // no list = every grade, [] = none yet (17 Dec 2026)
    // กลุ่มสาระ per account from THK-Academic's ss_people (user_id, dept; staff read); a Map, cached for the page; failure = empty
    staffDepts() {
      if (!this._depts) this._depts = sb.from('ss_people').select('user_id,dept').then((r) => { if (r.error) throw r.error; return (this.deptMap = new Map((r.data || []).filter((x) => x.dept).map((x) => [x.user_id, x.dept === 'กิจกรรมพัฒนาผู้เรียน' ? 'กิจกรรมพัฒนาผู้เรียน (แนะแนว)' : x.dept]))); })
        .catch(() => { this._depts = null; if (!this.deptMap) this.deptMap = new Map(); return new Map(); }); // a failed load is tried again next time (L1); deptMap = what ทะเบียนครู shows (17 Dec 2026)
      return this._depts;
    },
    // students a teacher with the ผู้บันทึกพฤติกรรม switch may pick (own + the switch's grades); null = the normal list
    behPick() { return this.profile.role === 'teacher' && this.dutyOk('beh_record') ? this.directory.filter((s) => s.status === 'studying' && (s.mine || this.dutyOk('beh_record', s.grade))) : null; },
    discStudents() { return this.profile.role === 'teacher' && this.discOk('disc_check') ? this.directory.filter((s) => s.status === 'studying' && (s.mine || s.taught || this.discOk('disc_check', s.grade))) : this.activeStudents(); },
    counselGrades() { const g = this.profile.apps && this.profile.apps.counsel_grades; return Array.isArray(g) ? g.map(Number).filter((x) => x >= 1 && x <= 6) : []; }, // only what the admin ticked; none = every grade (owner, 18 Dec 2026: the admin chooses)
    counselStudents() { if (!this.counselStaff()) return this.activeStudents(); const g = this.counselGrades(); return this.directory.filter((s) => s.status === 'studying' && (!g.length || g.includes(Number(s.grade)))); },
    // whose allergies / chronic illness this person may read, and may edit (both enforced in the database)
    healthStudents() { return this.seesAll() || this.nurseStaff() ? this.nurseStudents() : this.myStudents(); },
    canHealth() { return this.isAdmin() || this.nurseStaff(); }, // 30 Nov 2026: allergies only by nurse-room teachers / admins (homeroom teachers read)
    canNurse() { return this.isAdmin() || this.nurseStaff(); }, // nurse visits written only by them (the database refuses everyone else)
    canBehave() { return ['admin', 'grade_head', 'inspector'].includes(this.profile && this.profile.role) || this.dutyOk('beh_record'); }, // behaviour points (homeroom teachers read own room)
    activeStudents() { return this.data.students.filter((s) => s.status === 'studying'); },
    // students whose full record the signed-in user may see (all for admin/counselor, own rooms for teachers)
    myStudents() { return this.data.students.filter((s) => s.status === 'studying' && s.mine); },
    // may this person use an app? admins always; others unless the admin switched it off for them (enforced in the database too)
    appOk(id) { return this.isAdmin() || !(this.profile && this.profile.apps && this.profile.apps[id] === false); },
    // may this role see and restore the app's 30-day bin? (admins always; enforced in the database too)
    binOk(app) { const r = this.profile && this.profile.role; return this.isAdmin() || (((this.s.restoreRoles || {})[app] || []).includes(r) && (app === 'registry' || this.appOk(app))); },
    seesAll() { const r = this.profile && this.profile.role; return r === 'admin' || r === 'counselor'; },
    // reads every student in full (since 26 Nov 2026 grade heads too); writing is still limited, see canWrite
    readsAll() { const r = this.profile && this.profile.role; return r === 'admin' || r === 'counselor' || r === 'grade_head' || r === 'executive'; },
    // who loads counselling cases: readsAll + ครูศูนย์ให้คำปรึกษาฯ (the switch was ignored here, so they only saw homeroom progress; 18 Dec 2026). RLS limits their grades.
    readsCases() { return this.readsAll() || this.counselStaff(); },
    // head duty (teacher_grades) counts for grade heads and, as an extra duty, admin / inspector / counselor (17 Dec 2026; DB private.head_role)
    headRole() { return ['grade_head', 'admin', 'inspector', 'counselor'].includes(this.profile && this.profile.role); },
    readOnly() { return !!(this.profile && this.profile.role === 'executive'); }, // ผู้บริหาร: reads all, the database refuses every write
    // may add records with personal data for this student (care, health…): grade heads only in their own grades or homeroom (the database checks again)
    canWrite(s) {
      if (!s || !this.profile) return false;
      if (this.seesAll()) return true;
      if (this.headRole() && this.myGrades().includes(Number(s.grade))) return true;
      if (this.profile.role === 'grade_head') return this.myGrades().includes(Number(s.grade)) || this.homeroomOf(s);
      return !!s.mine;
    },
    roomsOf(userId) { return (this.data.teacherRooms || []).filter((t) => t.userId === userId).sort((a, b) => a.grade - b.grade || a.room - b.room); },
    myRooms() { return this.roomsOf(this.profile.id); },
    // may change this student's photo: admin, grade head of the grade, homeroom teacher of the room (checked again in the database)
    canPhoto(s) {
      if (!s || !this.profile) return false;
      if (this.isAdmin()) return true;
      if (this.headRole() && this.myGrades().includes(Number(s.grade))) return true;
      return this.homeroomOf(s);
    },
    homeroomOf(s) { return this.myRooms().some((t) => Number(t.grade) === Number(s.grade) && Number(t.room) === Number(s.room)); },
    async setStudentPhoto(id, blob) {
      await this.uploadPhoto(id, blob);
      check(await sb.rpc('set_student_photo', { p_id: id }));
      await this.refresh('students');
    },
    gradesOf(userId) { return (this.data.teacherGrades || []).filter((t) => t.userId === userId).map((t) => t.grade).sort(); },
    myGrades() { return this.gradesOf(this.profile.id); },
    // e.g. 'ระดับชั้น ม.2 · ห้อง ม.1/3'
    myScopeText() {
      const g = this.myGrades(), r = this.myRooms();
      return [g.length ? 'ระดับชั้น ' + g.map((x) => 'ม.' + x).join(', ') : '', r.length ? 'ห้องที่ปรึกษา ' + r.map((t) => 'ม.' + t.grade + '/' + t.room).join(', ') : ''].filter(Boolean).join(' · ');
    },
    termKey() { return this.s.term + '/' + this.s.year; },
    // earlier terms this person may record behaviour into, newest first (the database checks role, term and date again)
    pastTerms() {
      const ord = (k) => k.slice(2) + k[0];
      return ['admin', 'grade_head', 'inspector'].includes(this.profile && this.profile.role)
        ? Object.keys(this.s.terms || {}).filter((k) => ord(k) < ord(this.termKey())).sort((a, b) => (ord(a) < ord(b) ? 1 : -1)) : [];
    },
  };

  Store.ttText = ttText;
  window.Store = Store;
})();
