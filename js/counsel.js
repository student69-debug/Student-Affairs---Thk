/* แอปให้คำปรึกษา (ระบบเคส) — ย้ายมาจากระบบให้คำปรึกษาเดิม (Google Apps Script)
   ครูแนะแนว/ผู้ดูแลระบบ: เห็นและแก้ไขเคสเต็ม (ประเภทปัญหา K ความรุนแรง บันทึกการพูดคุย)
   ครูที่ปรึกษา/หัวหน้าระดับ: เห็นเฉพาะความคืบหน้า (แผน วันที่พบ นัดถัดไป ผู้รับผิดชอบ) ผ่าน case_progress() */
(function () {
  const { esc, fmtDate, icon, empty, fullName, klass, dialog, toast } = UI;
  const D = () => Store.data;

  const KTYPES = [['K1', 'ปัญหาการเรียน/การปรับตัว'], ['K2', 'ความสัมพันธ์กับเพื่อน/การกลั่นแกล้ง'], ['K3', 'ความสัมพันธ์ในครอบครัว'], ['K4', 'อารมณ์/ความเครียด/วิตกกังวล'], ['K5', 'พฤติกรรม/วินัย'], ['K6', 'บุหรี่/สารเสพติด/พนัน'], ['K7', 'ความรุนแรง/ถูกทำร้าย'], ['K8', 'ความปลอดภัย/เสี่ยงทำร้ายตนเอง'], ['K9', 'เศรษฐกิจ/ปัจจัยพื้นฐาน'], ['K10', 'สุขภาพ'], ['K11', 'เพศ/ความสัมพันธ์/การตั้งครรภ์']];
  const KMAP = Object.fromEntries(KTYPES);
  const STEPS = ['แนะนำตัวและอธิบายบทบาทหน้าที่ของนักจิตให้คำปรึกษา', 'ชี้แจงวัตถุประสงค์และลักษณะของการให้บริการ', 'แจ้งสิทธิของนักเรียน เช่น สิทธิในการปฏิเสธ ตัดสินใจหยุด หรือขอพักการให้คำปรึกษา', 'ชี้แจงหลักการรักษาความลับ (Confidentiality)', 'อธิบายข้อจำกัดของการรักษาความลับ เช่น กรณีเสี่ยงต่อการทำร้ายตนเองหรือผู้อื่น หรือกรณีที่ต้องดำเนินการตามกฎหมายเพื่อคุ้มครองเด็ก', 'แจ้งรายละเอียดการเก็บรวบรวม ใช้ และเปิดเผยข้อมูลส่วนบุคคลตาม PDPA', 'เปิดโอกาสให้นักเรียนซักถาม', 'ดำเนินการขอความยินยอมตามฐานกฎหมายและอำนาจของผู้ให้ความยินยอมที่เหมาะสมกับกรณี'];
  const CHECK = ['ช่วงเปิดการคุย: ได้ตกลงเรื่องความลับและขอบเขตกับนักเรียนไหม', 'สำรวจ: ถามอะไรไปบ้าง ใช้คำถามปลายเปิดกี่ครั้ง', 'ทำความเข้าใจ: ได้สะท้อนความรู้สึกหรือสรุปความไหม', 'ทางไปต่อ: มีเป้าหมายหรือแผนเล็ก ๆ ที่ตกลงร่วมกันไหม', 'ปิดและนัด: ปิดอย่างไร มีนัดต่อหรือไม่', 'ความปลอดภัย: มีสัญญาณเสี่ยงไหม ถ้ามี ทำอะไรไปและมั่นใจระดับไหน'];
  const TPL = [
    { t: 'บันทึกครั้งที่ 1', f: [['A. ประเด็นปัญหาและบริบทของเคส', 'นักเรียนกำลังเผชิญกับอะไร'], ['B. ข้อมูลจากการพูดคุยและการประเมินเบื้องต้น', 'นักเรียนรู้สึก คิด และแสดงพฤติกรรมอย่างไร'], ['C. การช่วยเหลือที่ดำเนินการไปแล้ว', 'เราได้ช่วยเหลืออะไรและเกิดผลอย่างไร'], ['D. ข้อมูลเพิ่มเติมและปัจจัยที่เกี่ยวข้อง', 'มีปัจจัยเสี่ยง ปัจจัยสนับสนุน และข้อมูลใดที่ควรศึกษาเพิ่มเติม']] },
    { t: 'บันทึกครั้งที่ 2', f: [['E. สถานการณ์และความเปลี่ยนแปลงตั้งแต่ครั้งก่อน', ''], ['F. ประเด็นสำคัญในการพูดคุยครั้งนี้', ''], ['G. การดำเนินงานและการตอบสนองของนักเรียน', ''], ['H. ความก้าวหน้าและข้อมูลที่ควรติดตาม', '']] },
    { t: 'บันทึกครั้งที่ 3', f: [['A. ความเปลี่ยนแปลงตั้งแต่ครั้งก่อน', ''], ['B. ผลของสิ่งที่ลองทำ', ''], ['C. อุปสรรคและสิ่งที่ช่วยได้', ''], ['D. ปรับแผน (ลองเครื่องมือ)/สิ่งที่จะลองต่อ', '']] },
    { t: 'บันทึกครั้งที่ 4 เป็นต้นไป', f: [['A. ความก้าวหน้าเทียบเป้าหมาย', ''], ['B. ผลเครื่องมือซ้ำ', ''], ['C. ข้อมูลจากครู/ผู้ปกครอง', ''], ['D. ตัดสินใจ: คุยต่อ ส่งต่อ เตรียมยุติ', '']] }];
  const tplFor = (i) => TPL[Math.min(i, 3)];
  const SEV = ['ปลอดภัย', 'เฝ้าระวัง', 'ควรพบผู้เชี่ยวชาญ'];
  const SEVCLS = { 'ปลอดภัย': 'b-success', 'เฝ้าระวัง': 'b-warning', 'ควรพบผู้เชี่ยวชาญ': 'b-danger' };
  const PLANS = ['นัดหมายครั้งถัดไป', 'ส่งต่อผู้เชี่ยวชาญ', 'ยุติให้คำปรึกษา'];
  const CLOSED = 'ยุติให้คำปรึกษา';
  const MAX_SESS = 6;

  const isC = () => Store.seesAll() || Store.counselStaff(); // opens and edits cases (+ ครูให้คำปรึกษา chosen by the admin, 27 Nov 2026)
  const isR = () => Store.readsAll() || Store.counselStaff(); // reads full cases (grade heads too since 26 Nov 2026)
  const sevBadge = (s) => `<span class="badge ${SEVCLS[s] || 'b-neutral'}">${esc(s)}</span>`;
  const planBadge = (p) => `<span class="badge ${p === CLOSED ? 'b-neutral' : p === 'ส่งต่อผู้เชี่ยวชาญ' ? 'b-warning' : 'b-info'}">${esc(p)}</span>`;
  const kBadges = (types) => (types || []).map((k) => `<span class="badge b-navy" title="${esc(KMAP[k] || k)}">${esc(k)}</span>`).join(' ');
  const ownerName = (email) => { const c = (D().counsellors || []).find((x) => x.email === email); return c ? c.name : (email || '—'); };
  const sLink = (id) => Apps.sLink(id);
  const today = () => new Date().toISOString().slice(0, 10);
  const dayDiff = (d) => Math.round((new Date(d + 'T00:00') - new Date(today() + 'T00:00')) / 864e5);
  const apptText = (c) => fmtDate(c.nextAppt) + (c.nextTime ? ' · ' + c.nextTime + ' น.' : '');
  const sessionDates = (c) => c.sessions.filter((s) => s.date).map((s) => s.date);
  const timeText = (d, t) => fmtDate(d) + (t ? ' · ' + t + ' น.' : '');

  /* appointment outcome (user, 23 Nov 2026): met = a session recorded after the appointment was set (even before its date) */
  function apptState(c) {
    if (!c.nextAppt || c.plan === CLOSED) return null;
    if (sessionDates(c).length > (c.apptAfter || 0)) return 'met';
    if (c.apptStatus === 'missed') return 'missed';
    const dd = dayDiff(c.nextAppt);
    if (dd < 0) return 'overdue';
    if (dd === 0) return 'today';
    return c.apptStatus === 'moved' ? 'moved' : 'upcoming';
  }
  const APPT = { met: ['พบแล้ว · ยังไม่ได้นัดต่อ', 'b-success'], missed: ['ขาดนัด · รอนัดใหม่', 'b-orange'], overdue: ['เลยกำหนด · ยังไม่มีผล', 'b-danger'],
    today: ['วันนี้', 'b-warning'], moved: ['เลื่อนนัดแล้ว', 'b-info'], upcoming: ['', 'b-neutral'] };
  const apptBadge = (c) => { const st = apptState(c); if (!st) return '—'; const [l, cls] = APPT[st]; return `<span class="badge ${cls}">${apptText(c)}${l ? ' · ' + l : ''}</span>`; };
  const caseLog = (id) => (D().apptLog || []).filter((x) => x.caseId === id);
  // missed appointments since the last recorded session
  const missedRun = (c) => { const last = sessionDates(c).sort().pop() || ''; return caseLog(c.id).filter((x) => x.action === 'missed' && x.at.slice(0, 10) >= last).length; };

  function cases(sid) { return (D().cases || []).filter((c) => !sid || c.studentId === sid); }
  function progress(sid) { return (D().progress || []).filter((p) => !sid || p.studentId === sid); }
  const open = (list) => list.filter((c) => c.plan !== CLOSED);

  /* ---------- summary card / timeline / student tab ---------- */
  function summary(sid) {
    if (isR()) {
      const l = cases(sid), o = open(l)[0];
      return { big: `${l.length}<small> เคส</small>`, label: 'เคสให้คำปรึกษา', badge: o ? sevBadge(o.severity) : '',
        rows: [['สถานะ', o ? esc(o.plan) : l.length ? 'ยุติแล้ว' : '—'], ['นัดถัดไป', o && o.nextAppt ? apptText(o) : '—']] };
    }
    const p = progress(sid), o = p.find((x) => !x.closed);
    return { big: o ? '<span style="font-size:18px">อยู่ในความดูแล</span>' : '<span class="muted" style="font-size:18px">—</span>', label: 'การดูแลของงานแนะแนว', badge: '',
      rows: [['พบครูแนะแนว', p.reduce((a, x) => a + x.sessions, 0) + ' ครั้ง'], ['นัดถัดไป', o && o.nextAppt ? apptText(o) : '—']] };
  }

  function events(sid) {
    const ev = [];
    if (isR()) {
      cases(sid).forEach((c) => {
        ev.push({ app: 'counsel', at: c.openDate + 'T08:00:00', studentId: c.studentId, by: ownerName(c.owner), dot: 'counsel', ic: 'folder-open', title: `เปิดเคสให้คำปรึกษา ${kBadges(c.types)} ${sevBadge(c.severity)}`, note: '' });
        c.sessions.filter((s) => s.date).forEach((s) => ev.push({ app: 'counsel', at: s.date + 'T09:00:00', studentId: c.studentId, by: ownerName(c.owner), dot: 'counsel', ic: 'message-circle', title: `ให้คำปรึกษาครั้งที่ ${s.no}`, note: '' }));
        caseLog(c.id).forEach((x) => ev.push({ app: 'counsel', at: x.at, studentId: c.studentId, by: x.by, dot: 'counsel', ic: x.action === 'missed' ? 'calendar-x' : 'calendar-clock', title: x.action === 'missed' ? `ไม่มาตามนัด ${x.from ? fmtDate(x.from) : ''}` : `เลื่อนนัด ${x.from ? fmtDate(x.from) : ''} → ${timeText(x.to, x.timeTo)}`, note: esc(x.note) }));
      });
    } else {
      progress(sid).forEach((p) => p.sessionDates.forEach((d, i) => ev.push({ app: 'counsel', at: d + 'T09:00:00', studentId: p.studentId, by: p.ownerName, dot: 'counsel', ic: 'message-circle', title: `พบครูแนะแนวครั้งที่ ${i + 1}`, note: '' })));
    }
    return ev;
  }

  function progressTable(list, showStudent) {
    if (!list.length) return empty('ไม่ได้อยู่ในความดูแลของงานแนะแนว', 'messages-square');
    return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${showStudent ? '<th>นักเรียน</th>' : ''}<th>เปิดเคส</th><th>แผน</th><th class="num">พบแล้ว</th><th>ครั้งล่าสุด</th><th>นัดถัดไป</th><th>ผู้รับผิดชอบ</th></tr></thead><tbody>
      ${list.map((p) => `<tr>${showStudent ? `<td>${sLink(p.studentId)}</td>` : ''}<td>${fmtDate(p.openDate)}</td><td>${planBadge(p.plan)}</td><td class="num">${p.sessions}</td><td>${p.lastSession ? fmtDate(p.lastSession) : '—'}</td><td>${p.nextAppt && !p.closed ? apptText(p) : '—'}</td><td>${esc(p.ownerName || '—')}</td></tr>`).join('')}
      </tbody></table></div>
      <p class="muted small" style="margin:0;padding:10px 20px">${icon('lock', 'i16')} ประเภทปัญหา ความรุนแรง และบันทึกการพูดคุย เห็นเฉพาะครูแนะแนวและผู้ดูแลระบบ</p>`;
  }

  function caseTable(list, showStudent = true) {
    if (!list.length) return empty('ยังไม่มีเคส', 'folder-open');
    return `<div class="tbl-wrap"><table class="tbl"><thead><tr>${showStudent ? '<th>นักเรียน</th>' : ''}<th>เปิดเคส</th><th>ประเภทปัญหา</th><th class="no-print"></th>
      ${list.map((c) => {
        return `<tr class="clickable" data-action="go" data-href="#/apps/counsel?case=${esc(c.id)}">${showStudent ? `<td>${sLink(c.studentId)}</td>` : ''}<td>${fmtDate(c.openDate)}</td><td>${kBadges(c.types) || '—'}</td><td>${sevBadge(c.severity)}</td><td>${planBadge(c.plan)}</td><td class="num">${sessionDates(c).length}</td>
        <td>${apptBadge(c)}</td><td>${esc(ownerName(c.owner))}</td><td class="no-print">${Apps.reportBtn('counsel', 'case', c.id)}</td></tr>`; }).join('')}
      </tbody></table></div>`;
  }

  function studentTab(sid) {
    if (!isR()) return progressTable(progress(sid), false);
    const list = cases(sid);
    if (!isC()) return caseTable(list, false);
    return `<div class="card-body no-print" style="border-bottom:1px solid var(--ink-200);display:flex;justify-content:flex-end"><button class="btn primary sm" data-action="go" data-href="#/apps/counsel?case=new&student=${sid}">${icon('folder-plus', 'i16')}เปิดเคสใหม่</button></div>${caseTable(list, false)}`;
  }

  function openRecord(sid) {
    if (!isC()) { toast('เปิดเคสและบันทึกการให้คำปรึกษาได้เฉพาะครูแนะแนวและผู้ดูแลระบบ'); return; }
    const o = sid && open(cases(sid))[0];
    location.hash = o ? '#/apps/counsel?case=' + o.id : '#/apps/counsel?case=new' + (sid ? '&student=' + sid : '');
  }

  /* ---------- pages ---------- */
  function page(q) {
    // grade heads: whole cases to read, nothing to change
    if (!isC() && isR() && q.case) {
      const r = window.CounselApp.report('case', q.case);
      return { title: 'เคสให้คำปรึกษา', actions: `<button class="btn blue" data-action="go" data-href="#/apps/counsel">${icon('arrow-left')}กลับ</button>${r ? `<button class="btn green" data-action="report" data-app="counsel" data-kind="case" data-id="${esc(q.case)}">${icon('printer')}รายงาน / พิมพ์</button>` : ''}`,
        html: r ? `<div class="notice">${icon('eye', 'i16')}<span>ดูอย่างเดียว · เปิดเคสและบันทึกได้เฉพาะครูแนะแนวและผู้ดูแลระบบ</span></div><div class="card"><div class="card-body">${Apps.reportSheet(r)}</div></div>` : `<div class="card">${empty('ไม่พบเคสนี้', 'folder-x')}</div>` };
    }
    if (!isC() && isR() && !q.tab) {
      const list = cases();
      return { title: 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน', html: `<div class="notice">${icon('eye', 'i16')}<span>หัวหน้าระดับดูเคสได้ทุกระดับชั้น (ดูอย่างเดียว) · กดแถวเพื่ออ่านทั้งเคส</span></div>
        <div class="card"><div class="card-head"><h3>เคสให้คำปรึกษา</h3><span class="muted small">${list.length} เคส · เปิดอยู่ ${open(list).length}</span></div>${caseTable(list)}</div>` };
    }
    if (!isC()) {
      // other roles reach the case bin only when an admin allowed their role (Settings → จัดการแอป)
      const binBtn = Store.binOk('counsel') ? `<button class="btn ${q.tab === 'trash' ? 'blue' : 'amber'}" data-action="go" data-href="#/apps/counsel?tab=${q.tab === 'trash' ? 'overview' : 'trash'}">${icon(q.tab === 'trash' ? 'arrow-left' : 'archive-restore')}${q.tab === 'trash' ? 'กลับ' : `ที่ลบไว้ (30 วัน)${(D().caseTrash || []).length ? ' · ' + D().caseTrash.length : ''}`}</button>` : '';
      if (q.tab === 'trash') return { title: 'ให้คำปรึกษา · ที่ลบไว้', actions: binBtn, html: trashPage() };
      const mine = new Set(Store.myStudents().map((s) => s.id));
      const list = progress().filter((p) => mine.has(p.studentId));
      return { title: 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน', actions: binBtn, html: `<div class="notice">${icon('info', 'i16')}<span>หน้านี้แสดงความคืบหน้าของนักเรียนในความดูแลของคุณที่อยู่ในความดูแลของงานแนะแนว — รายละเอียดเคสเห็นเฉพาะครูแนะแนว</span></div>
        <div class="card" id="appts"><div class="card-head"><h3>นักเรียนในความดูแลของงานแนะแนว</h3><span class="muted small">${list.filter((p) => !p.closed).length} เคสที่ยังเปิด</span></div>${progressTable(list, true)}</div>` };
    }
    if (q.case) return editorPage(q);
    const tab = q.tab || 'overview';
    const base = '#/apps/counsel';
    // app standard: summary cards → search → tabs → content, on every tab
    const search = Apps.searchCard({ id: 'counsel', title: 'ค้นหาเคสให้คำปรึกษา', hint: 'ช่วงวันที่ = วันที่เปิดเคส', typeLabel: 'ประเภทปัญหา', typeHtml: '<option value="">ทุกประเภทปัญหา</option>' + Apps.optList(KTYPES.map(([k, l]) => [k, k + ' ' + l]), q.k), q });
    const bindS = () => Apps.bindSearch('counsel', (v) => Apps.hashOf('#/apps/counsel', { tab: 'cases', grade: v.grade, k: v.type, from: v.from, to: v.to }));
    const tabsDiv = `<div class="tabs no-print">${[['overview', 'ภาพรวม'], ['cases', 'เคสทั้งหมด'], ['io', 'นำเข้า / ส่งออก'], ['trash', `ที่ลบไว้ (30 วัน)${(D().caseTrash || []).length ? ' · ' + D().caseTrash.length : ''}`], ['guide', 'คู่มือ'], ...(Store.isAdmin() ? [['access', 'สิทธิ์การเข้าถึง']] : [])].map(([k, l]) => `<button data-action="go" data-href="${base}?tab=${k}" class="${k === tab ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const tabs = cardsHtml() + dashHtml(cases()) + search + tabsDiv; // charts on every tab (user, 3 Dec 2026)
    const actions = `<button class="btn primary" data-action="go" data-href="#/apps/counsel?case=new">${icon('folder-plus')}เปิดเคสใหม่</button>`;
    let html = '';
    if (tab === 'overview') return { title: 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน', actions, html: tabs + overview(), after: bindS };
    else if (tab === 'cases') return { title: 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน', actions, html: tabs + casesList(q), after: () => { bindS(); bindCasesFilter(); } };
    else if (tab === 'io') return { title: 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน', actions, html: tabs + ioPage(), after: () => { bindS(); bindIo(); } };
    else if (tab === 'access' && Store.isAdmin()) return { title: 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน', actions, html: tabs + accessPage(), after: () => { bindS(); bindAccess(); } };
    else if (tab === 'trash') html = trashPage();
    else html = guide();
    return { title: 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน', actions, html: tabs + html, after: bindS };
  }

  // summary cards stay on top of every tab (app standard, like the care app); each opens its list below
  function cardsHtml() {
    const all = cases(), o = open(all);
    const m = new Date(), monthStart = `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}-01`;
    const appts = o.filter((c) => { const st = apptState(c); return st && st !== 'met'; }), soon = appts.filter((c) => ['today', 'upcoming', 'moved'].includes(apptState(c)) && dayDiff(c.nextAppt) <= 7);
    const mineOwner = o.filter((c) => c.owner === Store.user().email).length;
    return `<div class="grid g4">
        ${Apps.stat('folder-open', 'เคสที่ยังเปิด', o.length, 'เคส', '', `ของฉัน ${mineOwner} เคส`, '#/apps/counsel?tab=cases&status=open')}
        ${Apps.stat('siren', 'ควรพบผู้เชี่ยวชาญ', o.filter((c) => c.severity === 'ควรพบผู้เชี่ยวชาญ').length, 'เคส', 'red', '', '#/apps/counsel?tab=cases&status=open&sev=' + encodeURIComponent('ควรพบผู้เชี่ยวชาญ'))}
        ${Apps.stat('calendar-clock', 'นัดภายใน 7 วัน', soon.length, 'นัด', 'amber', `เลยกำหนด ยังไม่มีผล ${appts.filter((c) => apptState(c) === 'overdue').length} · ขาดนัด ${appts.filter((c) => apptState(c) === 'missed').length}`, '#/apps/counsel?tab=overview&go=appts')}
        ${Apps.stat('folder-plus', 'เปิดเคสเดือนนี้', all.filter((c) => c.openDate >= monthStart).length, 'เคส', 'green', '', '#/apps/counsel?tab=cases&from=' + monthStart)}</div>`;
  }

  function overview() {
    const all = cases(), o = open(all);
    const appts = o.filter((c) => { const st = apptState(c); return st && st !== 'met'; }).sort((a, b) => ((a.nextAppt + (a.nextTime || '99')) < (b.nextAppt + (b.nextTime || '99')) ? -1 : 1));
    const metNoNext = o.filter((c) => apptState(c) === 'met');
    const close = o.filter((c) => c.severity !== 'ปลอดภัย').sort((a, b) => SEV.indexOf(b.severity) - SEV.indexOf(a.severity));
    const kcount = KTYPES.map(([k, l]) => [k, l, o.filter((c) => c.types.includes(k)).length]);
    const kmax = Math.max(1, ...kcount.map((x) => x[2]));
    return `
      <div class="grid g-main">
        <div class="card" id="appts"><div class="card-head"><h3>นัดหมายที่ต้องติดตาม</h3><span class="muted small">บันทึกการพบแล้ว นัดจะหายจากรายการเอง</span></div>${appts.length ? `<div class="list">${appts.slice(0, 20).map((c) => { const s = Store.student(c.studentId), miss = missedRun(c);
          return `<div class="list-row appt-row"><a class="grow" href="#/apps/counsel?case=${esc(c.id)}"><div class="t">${esc(fullName(s))} <span class="muted small">${s ? klass(s) : ''}</span></div><div class="s">${kBadges(c.types)} · ${esc(ownerName(c.owner))}</div>${miss >= 2 ? `<div class="appt-warn">${icon('triangle-alert', 'i16')} ขาดนัด ${miss} ครั้งติดกัน · ควรประสานครูที่ปรึกษาหรือผู้ปกครอง</div>` : ''}</a>
            <div class="appt-side">${apptBadge(c)}<div class="appt-btns no-print"><button class="btn sm secondary" data-action="appt-meet" data-id="${esc(c.id)}">${icon('check', 'i16')}พบแล้ว</button><button class="btn sm ghost" data-action="appt-move" data-id="${esc(c.id)}">${icon('calendar-clock', 'i16')}เลื่อนนัด</button><button class="btn sm ghost" data-action="appt-missed" data-id="${esc(c.id)}">${icon('calendar-x', 'i16')}ไม่มาตามนัด</button></div></div></div>`; }).join('')}</div>` : empty('ไม่มีนัดหมายที่รอผล', 'calendar')}
          ${metNoNext.length ? `<div class="card-body muted small" style="border-top:1px solid var(--ink-200)">${icon('circle-check', 'i16')} พบแล้วแต่ยังไม่ได้นัดต่อ ${metNoNext.length} เคส: ${metNoNext.slice(0, 6).map((c) => `<a href="#/apps/counsel?case=${esc(c.id)}">${esc(fullName(Store.student(c.studentId)))}</a>`).join(', ')}${metNoNext.length > 6 ? ' …' : ''} — เปิดเคสเพื่อกำหนดนัดใหม่ หรือเปลี่ยนแผนเป็นยุติ</div>` : ''}</div>
        <div class="card"><div class="card-head"><h3>จำนวนเคสตามประเภทปัญหา</h3><span class="muted small">เคสที่ยังเปิด</span></div><div class="card-body kbars">
          ${kcount.map(([k, l, n]) => `<div class="kbar" title="${esc(l)}"><span class="k">${k}</span><span class="l">${esc(l)}</span><span class="bar"><i style="width:${(n / kmax) * 100}%"></i></span><span class="n">${n}</span></div>`).join('')}</div></div>
      </div>
      <div class="card"><div class="card-head"><h3>เคสที่ต้องดูแลใกล้ชิด</h3><span class="muted small">ความรุนแรง เฝ้าระวัง / ควรพบผู้เชี่ยวชาญ</span></div>${caseTable(close)}</div>`;
  }

  // สรุปภาพรวมของแอป (ครูแนะแนว / ผู้ดูแลระบบ)
  function dashHtml(all) {
    const C = window.Charts, o = open(all);
    const studentsOf = (list) => list.map((c) => Store.student(c.studentId)).filter(Boolean);
    const sev = C.byGrade([...new Map(studentsOf(o).map((s) => [s.id, s])).values()], (l) => { const g = new Set(l.map((s) => s.id)); const v = {}; SEV.forEach((x) => { v[x] = 0; }); o.forEach((c) => { if (g.has(c.studentId) && v[c.severity] !== undefined) v[c.severity]++; }); return { v }; });
    const sessions = all.flatMap((c) => (c.sessions || []).map((s) => s.date)).filter(Boolean);
    return C.dash('สรุปภาพรวม', `เคสทั้งหมด ${all.length.toLocaleString()} · ยังเปิด ${o.length.toLocaleString()} · ยุติแล้ว ${(all.length - o.length).toLocaleString()}`, [
      C.chartCard('เคสเปิดใหม่ 6 เดือนล่าสุด', 'นับตามวันที่เปิดเคส', C.monthly(all, (c) => c.openDate, { unit: 'เคส', color: 'var(--blue-600)' }), '#/apps/counsel?tab=cases'),
      C.chartCard('การให้คำปรึกษา 6 เดือนล่าสุด', 'จำนวนครั้งต่อเดือน (ทุกเคส)', C.monthly(sessions, (d) => d, { unit: 'ครั้ง', color: 'var(--navy-700)' })),
      C.chartCard('เคสที่ยังเปิด', 'แยกตามความรุนแรง', C.donut(SEV.map((x, i) => ({ l: x, c: ['var(--green-600)', 'var(--amber-500)', 'var(--red-700)'][i], v: o.filter((c) => c.severity === x).length })), { center: 'เคส', unit: 'เคส' }), '#/apps/counsel?tab=cases'),
      C.chartCard('ความรุนแรงของเคสที่ยังเปิด', 'แยกตามระดับชั้น', C.stack(sev, [{ k: SEV[0], l: SEV[0], c: 'var(--green-600)' }, { k: SEV[1], l: SEV[1], c: 'var(--amber-500)' }, { k: SEV[2], l: SEV[2], c: 'var(--red-700)' }], 'เคส'), '#/apps/counsel?tab=cases'),
    ]);
  }

  // เคสที่ลบไว้ 30 วัน (กู้คืนได้)
  function trashPage() {
    if (!Store.binOk('counsel')) return `<div class="notice">${icon('lock', 'i16')}<span>บทบาทของคุณไม่มีสิทธิ์ดูและกู้คืนเคสที่ลบไว้ — ผู้ดูแลระบบเปิดสิทธิ์ได้ที่ ตั้งค่า → จัดการแอป → สิทธิ์กู้คืนข้อมูลที่ลบ</span></div>`;
    const list = D().caseTrash || [];
    const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 864e5));
    return `<div class="notice">${icon('archive-restore', 'i16')}<span>เคสที่ถูกลบจะเก็บไว้ที่นี่ <b>30 วัน</b> พร้อมบันทึกทุกครั้ง กู้คืนได้ระหว่างนี้ เมื่อครบกำหนด ระบบจะลบถาวรอัตโนมัติ (ทุกคืนเวลา 02:20 น.) · ทุกการลบและกู้คืนถูกบันทึกในประวัติ</span></div>
      <div class="card"><div class="card-head"><h3>เคสที่ลบไว้</h3><span class="muted small">${list.length} เคส</span></div>
      ${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>นักเรียน</th><th>เปิดเคส</th><th>บันทึก</th><th>ลบโดย</th><th>ลบเมื่อ</th><th>ลบถาวร</th><th></th></tr></thead><tbody>${list.map((t) => { const n = daysLeft(t.purgeAt);
        return `<tr><td>${sLink(t.studentId)} <span class="mono muted small">${esc(t.studentId)}</span></td><td>${fmtDate(t.openDate)}</td><td>${t.sessions} ครั้ง</td><td>${esc(t.by || '—')}</td><td>${fmtDate(t.deletedAt, true)}</td><td>${fmtDate(t.purgeAt)} <span class="badge ${n <= 3 ? 'b-danger' : n <= 7 ? 'b-warning' : 'b-neutral'}">เหลือ ${n} วัน</span></td>
        <td style="text-align:right"><button class="btn secondary sm" data-action="case-restore" data-id="${esc(t.id)}">${icon('rotate-ccw', 'i16')}กู้คืน</button></td></tr>`; }).join('')}</tbody></table></div>` : empty('ไม่มีเคสที่ถูกลบ', 'archive')}</div>`;
  }

  function casesList(q) {
    return `<div class="card"><div class="toolbar no-print">
        <input class="input grow" id="cf-q" placeholder="ค้นหาชื่อ / รหัสนักเรียน" value="${esc(q.q || '')}">
        <select class="select" id="cf-status" aria-label="สถานะเคส"><option value="">ทั้งหมด</option>${Apps.optList([['open', 'ยังเปิดอยู่'], ['closed', 'ยุติแล้ว']], q.status)}</select>
        <select class="select" id="cf-sev" aria-label="ระดับความรุนแรง"><option value="">ทุกระดับความรุนแรง</option>${Apps.optList(SEV.map((s) => [s, s]), q.sev)}</select>
        <input type="hidden" id="cf-sfrom" value="${/^\d{4}-\d{2}-\d{2}$/.test(q.sfrom || '') ? q.sfrom : ''}">
        <select class="select" id="cf-k" aria-label="ประเภทปัญหา"><option value="">ทุกประเภทปัญหา</option>${Apps.optList(KTYPES.map(([k, l]) => [k, k + ' ' + l]), q.k)}</select>
        <select class="select" id="cf-grade" aria-label="ระดับชั้น" ${Apps.gradeLock('counsel') ? 'hidden' : ''}>${Apps.get('behavior').gradeOptions(q.grade || '', 'counsel')}</select>
        <span class="bf-dates"><input class="input" type="date" id="cf-from" title="เปิดเคสตั้งแต่วันที่" aria-label="เปิดเคสตั้งแต่วันที่" value="${esc(q.from || '')}"><span class="muted">–</span><input class="input" type="date" id="cf-to" title="เปิดเคสถึงวันที่" aria-label="เปิดเคสถึงวันที่" value="${esc(q.to || '')}"></span>
        <select class="select" id="cf-owner" aria-label="ผู้รับผิดชอบ"><option value="">ทุกผู้รับผิดชอบ</option><option value="${esc(Store.user().email)}">เคสของฉัน</option>${(D().counsellors || []).filter((c) => c.email !== Store.user().email).map((c) => `<option value="${esc(c.email)}">${esc(c.name)}</option>`).join('')}</select>
      </div><div id="cf-out"></div></div>`;
  }
  function bindCasesFilter() {
    const $ = (id) => document.getElementById(id);
    const draw = () => {
      const t = $('cf-q').value.trim().toLowerCase(), st = $('cf-status').value, sev = $('cf-sev').value, k = $('cf-k').value, ow = $('cf-owner').value, g = $('cf-grade').value, room = Apps.roomVal('cf-grade'), from = $('cf-from').value, to = $('cf-to').value, sfrom = $('cf-sfrom').value;
      const list = cases().filter((c) => {
        const s = Store.student(c.studentId);
        if (g && (!s || String(s.grade) !== g)) return false;
        if (g && room && String(s.room) !== room) return false;
        // from the home card "ให้คำปรึกษาเดือนนี้": cases with a session on or after this date
        if (sfrom && !(c.sessions || []).some((x) => String(x.date || '').slice(0, 10) >= sfrom)) return false;
        const d = String(c.openDate || '').slice(0, 10);
        if ((from && d < from) || (to && d > to)) return false;
        return (!st || (st === 'open' ? c.plan !== CLOSED : c.plan === CLOSED)) && (!sev || c.severity === sev) && (!k || c.types.includes(k)) && (!ow || c.owner === ow)
          && (!t || c.studentId.includes(t) || (s && fullName(s).toLowerCase().includes(t)));
      });
      $('cf-out').innerHTML = `<div class="card-body muted small" style="padding:10px 20px">${list.length} เคส${sfrom ? ` · มีการให้คำปรึกษาตั้งแต่ ${fmtDate(sfrom)} <a href="#" id="cf-sfrom-clear">ล้าง</a>` : ''}</div>` + caseTable(list.slice(0, 300));
      const clr = $('cf-sfrom-clear');
      if (clr) clr.addEventListener('click', (e) => { e.preventDefault(); $('cf-sfrom').value = ''; draw(); });
      UI.refreshIcons();
    };
    ['cf-q', 'cf-status', 'cf-sev', 'cf-k', 'cf-owner', 'cf-grade', 'cf-from', 'cf-to'].forEach((id) => $(id).addEventListener('input', draw));
    draw();
  }

  /* ---------- case editor ---------- */
  let draft = null;
  function blankSession() { return { date: today(), notes: ['', '', '', ''], check: CHECK.map(() => false) }; }
  function editorPage(q) {
    const existing = q.case !== 'new' && cases().find((c) => c.id === q.case);
    if (q.case !== 'new' && !existing) return { title: 'ไม่พบเคส', html: `<div class="card">${empty('ไม่พบเคสนี้ หรืออาจถูกลบแล้ว', 'folder-x')}</div>` };
    if (!draft || draft._key !== q.case + (q.student || '') + (q.meet || '')) {
      draft = existing ? JSON.parse(JSON.stringify(existing)) : { id: null, studentId: q.student || '', openDate: today(), types: [], severity: 'ปลอดภัย', plan: 'นัดหมายครั้งถัดไป', nextAppt: '', owner: Store.user().email, consent: STEPS.map(() => false), sessions: [blankSession()] };
      draft._key = q.case + (q.student || '') + (q.meet || '');
      if (existing && q.meet) {
        if (draft.sessions.length < MAX_SESS) draft.sessions.push(blankSession()); else toast(`บันทึกได้สูงสุด ${MAX_SESS} ครั้งต่อเคส — แก้บันทึกครั้งล่าสุดแทน`);
        draft.nextAppt = ''; draft.nextTime = ''; draft._meet = true;
      }
    }
    const c = draft;
    const s = c.studentId && Store.student(c.studentId);
    const counsellors = D().counsellors || [];
    const ownerOpts = counsellors.some((x) => x.email === c.owner) || !c.owner ? counsellors : counsellors.concat([{ email: c.owner, name: c.owner }]);
    const log = existing ? caseLog(existing.id) : [];
    const html = `<form id="case-form" class="case-form" novalidate>
      ${c._meet ? `<div class="notice">${icon('check', 'i16')}<span><b>บันทึกการพบ</b> · กรอกบันทึกครั้งล่าสุด (วันนี้) ด้านล่าง แล้วกำหนด <b>นัดหมายครั้งถัดไป</b> หรือเว้นว่างถ้าไม่มีนัดต่อ / เปลี่ยนแผนเป็น "ยุติให้คำปรึกษา" ถ้าจบเคส แล้วกด บันทึกเคส</span></div>` : ''}
      <div class="card rule"><div class="card-head"><h3>${existing ? 'เคสให้คำปรึกษา' : 'เปิดเคสใหม่'}</h3>${existing ? `<span class="muted small">แก้ไขล่าสุด ${fmtDate(existing.updatedAt, true)}</span>` : ''}</div>
        <div class="card-body"><div class="form-grid">
          ${existing ? `<div class="field full"><label>นักเรียน</label><div class="t" style="font:500 17px var(--font-display)">${sLink(c.studentId)} <span class="mono muted small">${esc(c.studentId)}</span></div>${Store.student(c.studentId) ? `<div class="st-card">${UI.studentCard(Store.student(c.studentId))}</div>` : ''}</div>`
            : `<div class="field full"><label>นักเรียน <span class="req">*</span></label><input class="input" name="student" list="dl-cs" required autocomplete="off" placeholder="พิมพ์รหัสหรือชื่อนักเรียน" value="${s ? esc(s.id + ' — ' + fullName(s) + ' (' + klass(s) + ')') : ''}"><datalist id="dl-cs">${Store.counselStudents().map((x) => `<option value="${esc(x.id)} — ${esc(fullName(x))} (${klass(x)})"></option>`).join('')}</datalist></div>`}
          <div class="field"><label>วันที่เปิดเคส</label><input class="input" type="date" name="openDate" value="${esc(c.openDate)}"></div>
          <div class="field"><label>ผู้รับผิดชอบเคส</label><select class="select" name="owner">${ownerOpts.map((x) => `<option value="${esc(x.email)}" ${x.email === c.owner ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
          <div class="field"><label>ระดับความรุนแรง</label><div class="radio-row" style="min-height:40px">${SEV.map((v) => `<label><input type="radio" name="severity" value="${v}" ${c.severity === v ? 'checked' : ''}> ${sevBadge(v)}</label>`).join('')}</div></div>
          <div class="field"><label>แผนการดำเนินงาน</label><select class="select" name="plan">${PLANS.map((v) => `<option ${c.plan === v ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
          <div class="field"><label>นัดหมายครั้งถัดไป (วันที่ · เวลา) ${existing && !c._meet && apptState(existing) ? apptBadge(existing) : ''}</label><div class="appt-dt"><input class="input" type="date" name="nextAppt" value="${esc(c.nextAppt)}"><input class="input" type="time" name="nextTime" step="300" value="${esc(c.nextTime || '')}" aria-label="เวลานัด"></div></div>
          <div class="field full"><label>ประเภทปัญหา (รหัส K)</label><div class="kgrid">${KTYPES.map(([k, l]) => `<label class="kchk"><input type="checkbox" name="k" value="${k}" ${c.types.includes(k) ? 'checked' : ''}><b>${k}</b> ${esc(l)}</label>`).join('')}</div></div>
        </div></div></div>

      ${log.length ? `<details class="card"><summary class="card-head"><h3>ประวัตินัดหมาย</h3><span class="muted small">เลื่อน / ขาดนัด ${log.length} ครั้ง</span></summary><div class="list">${log.map((x) => `<div class="list-row"><span class="badge ${x.action === 'missed' ? 'b-orange' : 'b-info'}">${x.action === 'missed' ? 'ไม่มาตามนัด' : 'เลื่อนนัด'}</span><div class="grow"><div class="t" style="font-size:14px">${x.from ? timeText(x.from, x.timeFrom) : '—'}${x.to ? ' → ' + timeText(x.to, x.timeTo) : ''}</div><div class="s">${esc(x.note)}</div></div><span class="muted small">${fmtDate(x.at, true)} · ${esc(x.by)}</span></div>`).join('')}</div></details>` : ''}
      <details class="card" ${existing ? '' : 'open'}><summary class="card-head"><h3>ขั้นตอนก่อนเริ่มให้คำปรึกษา</h3><span class="muted small">${c.consent.filter(Boolean).length}/${STEPS.length}</span></summary>
        <div class="card-body checks">${STEPS.map((t, i) => `<label><input type="checkbox" name="consent${i}" ${c.consent[i] ? 'checked' : ''}> ${i + 1}. ${esc(t)}</label>`).join('')}</div></details>

      ${c.sessions.map((ss, i) => { const tpl = tplFor(i); return `<div class="card session"><div class="card-head"><h3>${esc(tpl.t.replace(' เป็นต้นไป', ''))}${i >= 3 ? ` (ครั้งที่ ${i + 1})` : ''}</h3><input class="input" type="date" name="sdate${i}" value="${esc(ss.date)}" style="width:auto;height:34px"></div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:12px">
          ${tpl.f.map(([lab, hint], j) => `<div class="field"><label>${esc(lab)}</label><textarea class="textarea" name="n${i}_${j}" placeholder="${esc(hint)}">${esc(ss.notes[j] || '')}</textarea></div>`).join('')}
          <div class="checks"><span class="small muted">Check-list หลังพูดคุย</span>${CHECK.map((t, j) => `<label><input type="checkbox" name="c${i}_${j}" ${ss.check && ss.check[j] ? 'checked' : ''}> ${esc(t)}</label>`).join('')}</div>
        </div></div>`; }).join('')}

      <div class="actions no-print" style="justify-content:space-between">
        <div class="actions">
          ${c.sessions.length < MAX_SESS ? `<button type="button" class="btn secondary" data-case="add">${icon('plus', 'i16')}เพิ่มบันทึกครั้งที่ ${c.sessions.length + 1}</button>` : `<span class="muted small">บันทึกได้สูงสุด ${MAX_SESS} ครั้งต่อเคส</span>`}
          ${c.sessions.length > 1 ? `<button type="button" class="btn ghost" data-case="pop">${icon('minus', 'i16')}ลบบันทึกครั้งที่ ${c.sessions.length}</button>` : ''}
        </div>
        <div class="actions">
          ${existing && (Store.isAdmin() || Store.appOk('counsel')) ? `<button type="button" class="btn danger" data-case="delete" title="ลบเคสที่บันทึกซ้ำ/ผิด (เก็บไว้ 30 วัน)">${icon('trash-2', 'i16')}ลบเคส</button>` : ''}
          ${existing ? `<button type="button" class="btn secondary" data-action="report" data-app="counsel" data-kind="case" data-id="${esc(c.id)}" title="พิมพ์ตามที่บันทึกไว้ล่าสุด">${icon('printer', 'i16')}รายงาน / พิมพ์</button>` : ''}
          <button type="button" class="btn ghost" data-case="cancel">ยกเลิก</button>
          <button type="submit" class="btn primary">${icon('save', 'i16')}บันทึกเคส</button>
        </div></div>
    </form>`;
    const meet = c._meet; delete c._meet;
    return { title: existing ? 'เคส · ' + fullName(Store.student(existing.studentId)) : 'เปิดเคสใหม่', html, after: () => { bindEditor(); if (meet) { const last = [...document.querySelectorAll('#case-form .session')].pop(); if (last) { last.scrollIntoView({ block: 'start' }); const t = last.querySelector('textarea'); if (t) t.focus({ preventScroll: true }); } } } };
  }

  function collect(form) {
    const f = form.elements, c = draft;
    if (!c.id) { const id = UI.parseStudent(f.student.value); c.studentId = id || ''; c._studentText = f.student.value; }
    c.openDate = f.openDate.value || today();
    c.owner = f.owner.value;
    c.severity = (form.querySelector('input[name=severity]:checked') || {}).value || 'ปลอดภัย';
    c.plan = f.plan.value;
    c.nextAppt = f.nextAppt.value;
    c.nextTime = f.nextAppt.value ? f.nextTime.value : '';
    c.types = [...form.querySelectorAll('input[name=k]:checked')].map((x) => x.value);
    c.consent = STEPS.map((_, i) => !!(f['consent' + i] && f['consent' + i].checked));
    c.sessions = c.sessions.map((ss, i) => ({ date: f['sdate' + i].value, notes: [0, 1, 2, 3].map((j) => f[`n${i}_${j}`].value), check: CHECK.map((_, j) => f[`c${i}_${j}`].checked) }));
  }

  function bindEditor() {
    const form = document.getElementById('case-form');
    if (!form) return;
    form.addEventListener('click', (e) => {
      const b = e.target.closest('[data-case]');
      if (!b) return;
      const act = b.dataset.case;
      if (act === 'add' || act === 'pop') {
        collect(form);
        if (act === 'add') draft.sessions.push(blankSession()); else draft.sessions.pop();
        const y = window.scrollY; App.render(); window.scrollTo(0, act === 'add' ? document.body.scrollHeight : y);
      } else if (act === 'cancel') {
        draft = null; history.back();
      } else if (act === 'delete') {
        const id = draft.id, st = Store.student(draft.studentId);
        const until = new Date(Date.now() + 30 * 864e5).toISOString();
        const who = `<b>${esc(fullName(st))}</b> <span class="mono">${esc(draft.studentId)}</span> · เปิดเคส ${fmtDate(draft.openDate)} · ${draft.sessions.length} ครั้ง`;
        UI.deleteDialog({ title: 'ลบเคส', label: 'ลบเคส',
          text: `<p style="margin:0 0 10px">ลบเคสของ ${who}</p>
            <div class="notice warn">${icon('info', 'i16')}<span><b>สิ่งที่จะเกิดขึ้น</b><br>· เคสนี้และบันทึกการให้คำปรึกษาทุกครั้งจะหายจากรายการทันที แต่ระบบยัง<b>เก็บไว้ 30 วัน</b> (ถึง ${fmtDate(until)}) กู้คืนได้ที่แท็บ "ที่ลบไว้"<br>· ครบ 30 วันแล้วระบบ<b>ลบถาวร</b>อัตโนมัติ กู้คืนไม่ได้อีก<br>· การลบถูกบันทึกในประวัติพร้อมชื่อคุณ<br>· ใช้สำหรับเคสที่บันทึกซ้ำหรือบันทึกผิด ถ้าแค่ต้องการปิดเคส ให้เปลี่ยนแผนเป็น "ยุติให้คำปรึกษา" แทน</span></div>`,
          run: (pw) => Store.deleteItem('case', id, pw),
          onDone: (r) => {
            draft = null;
            if (r !== 'ok') { toast('ไม่พบเคสนี้ (อาจถูกลบไปแล้ว)'); location.hash = '#/apps/counsel?tab=cases'; return; }
            toast('ลบเคสแล้ว · เก็บไว้ 30 วัน');
            location.hash = '#/apps/counsel?tab=cases';
            setTimeout(() => dialog({ title: 'ลบเคสแล้ว · เก็บไว้ 30 วัน', size: 'sm',
              body: `<div class="signup-done"><div class="notice">${icon('archive', 'i16')}<span>เคสของ ${who} ถูกย้ายไปที่ <b>ที่ลบไว้</b></span></div>
                <ol><li>ระบบเก็บเคสและบันทึกทุกครั้งไว้ถึง <b>${fmtDate(until)}</b> (30 วัน)</li>
                <li>ถ้าลบผิด กดแท็บ <b>ที่ลบไว้ (30 วัน)</b> แล้วกด <b>กู้คืน</b> เคสจะกลับมาครบเหมือนเดิม</li>
                <li>ครบ 30 วันแล้ว ระบบลบถาวรอัตโนมัติ และกู้คืนไม่ได้อีก</li>
                <li>การลบครั้งนี้ถูกบันทึกในประวัติพร้อมชื่อคุณแล้ว</li></ol></div>`,
              footer: '<button type="button" class="btn ghost" data-close>ปิด</button><a class="btn primary" href="#/apps/counsel?tab=trash" data-close>ดูที่ลบไว้</a>' }), 50);
          } });
      }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      collect(form);
      if (!draft.studentId) { toast('กรุณาเลือกนักเรียนจากรายการ'); return; }
      if (draft.plan !== CLOSED && draft.nextAppt && draft.nextAppt < draft.openDate) { toast('วันนัดถัดไปต้องไม่ก่อนวันที่เปิดเคส'); return; }
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
      try {
        const id = await Store.saveCase(draft);
        await Store.refresh('cases', 'progress');
        draft = null;
        toast('บันทึกเคสแล้ว · ' + fullName(Store.student(Store.data.cases.find((x) => x.id === id).studentId)));
        location.hash = '#/apps/counsel?case=' + id;
        App.render();
      } catch (err) {
        btn.disabled = false; btn.textContent = 'บันทึกเคส';
        toast('บันทึกไม่สำเร็จ: ' + err.message);
      }
    });
  }

  /* ---------- import from the old app's database / export ---------- */
  // student_id is text on purpose (no real student matches, so an unedited sample is skipped);
  // new ids on each page load, so an edited sample can't overwrite a case imported from an earlier one
  let sampleIds;
  function sample(name) {
    const [c1, c2, s1, s2, s3, h1, h2] = sampleIds = sampleIds || Array.from({ length: 7 }, () => crypto.randomUUID());
    const ID = 'ใส่รหัสนักเรียน', consent = '{t,t,t,t,t,t,t,t}';
    return {
      cases: [['id', 'student_id', 'open_date', 'problem_types', 'severity', 'plan', 'next_appt', 'owner_email', 'consent'],
        [c1, ID, '2026-11-03', '{K1,K4}', SEV[1], PLANS[0], '2026-11-17', 'somsri@thk.ac.th', consent],
        [c2, ID, '2026-11-05', '{K3}', SEV[0], CLOSED, '', 'somsri@thk.ac.th', consent]],
      case_sessions: [['id', 'case_id', 'session_no', 'session_date', 'note_a', 'note_b', 'note_c', 'note_d', 'checklist'],
        [s1, c1, 1, '2026-11-03', 'ตัวอย่าง: ประเด็นปัญหา', 'ตัวอย่าง: ข้อมูลจากการพูดคุย', 'ตัวอย่าง: การช่วยเหลือ', 'ตัวอย่าง: ข้อมูลเพิ่มเติม', '{t,t,t,f,t,t}'],
        [s2, c1, 2, '2026-11-10', 'ตัวอย่าง: ความเปลี่ยนแปลง', '', '', '', '{t,f,t,t,t,t}'],
        [s3, c2, 1, '2026-11-05', 'ตัวอย่าง: ประเด็นปัญหา', '', '', '', '{t,t,t,t,t,t}']],
      health_logs: [['id', 'student_id', 'log_date', 'symptom', 'referred', 'detail', 'action_taken', 'recorded_by'],
        [h1, ID, '2026-11-04', 'ปวดศีรษะ', 'f', 'ตัวอย่าง: พักผ่อนน้อย', 'นอนพัก 1 คาบ', 'ครูสมศรี ตัวอย่าง'],
        [h2, ID, '2026-11-06', 'มีไข้', 't', 'ตัวอย่าง: ไข้ 38.5', 'แจ้งผู้ปกครองรับกลับ', 'ครูสมศรี ตัวอย่าง']],
    }[name].map(csvLine).join('\n');
  }
  const sampleBtn = (name) => `<button type="button" class="btn ghost sm" data-sample="${name}" style="align-self:flex-start">${icon('download', 'i16')}ไฟล์ตัวอย่าง ${name}</button>`;

  function ioPage() {
    return `<div class="grid g2">
      <div class="card"><div class="card-head"><h3>นำเข้าจากระบบให้คำปรึกษาเดิม</h3></div><div class="card-body" style="display:flex;flex-direction:column;gap:12px;font-size:14px">
        <p style="margin:0">ใช้ไฟล์ CSV ที่ส่งออกจากฐานข้อมูลของระบบเดิม (Supabase → Table Editor → Export → CSV) นำเข้าซ้ำได้ — เคสที่เคยนำเข้าแล้วจะถูกอัปเดต ไม่ซ้ำ</p>
        <div class="field"><label>ตาราง cases <span class="req">*</span></label><input class="input" type="file" id="io-cases" accept=".csv" style="padding-top:6px">${sampleBtn('cases')}</div>
        <div class="field"><label>ตาราง case_sessions</label><input class="input" type="file" id="io-sessions" accept=".csv" style="padding-top:6px">${sampleBtn('case_sessions')}</div>
        <div class="field"><label>ตาราง health_logs (บันทึกสุขภาพ)</label><input class="input" type="file" id="io-health" accept=".csv" style="padding-top:6px">${sampleBtn('health_logs')}</div>
        <p class="muted small" style="margin:0">ก่อนใช้ไฟล์ตัวอย่าง: เปลี่ยน student_id เป็นรหัสจริง · id ต้องไม่ซ้ำกัน (รูปแบบ UUID) และ case_id ต้องตรงกับ id ในไฟล์ cases · วันที่เป็น ค.ศ. แบบ 2026-11-03 · ถ้าแก้ใน Excel ให้บันทึกเป็น “CSV UTF-8” และดูว่าวันที่ไม่ถูกเปลี่ยนรูปแบบ</p>
        <button class="btn primary" id="io-run" style="align-self:flex-start">${icon('upload', 'i16')}นำเข้า</button>
        <div id="io-result"></div>
      </div></div>
      <div class="card"><div class="card-head"><h3>ส่งออก</h3></div><div class="card-body" style="display:flex;flex-direction:column;gap:12px;font-size:14px">
        <p style="margin:0">ไฟล์ CSV เปิดด้วย Excel ได้ — มีข้อมูลอ่อนไหว เก็บไว้ในที่ที่จำกัดคนเข้าถึง</p>
        <button class="btn secondary" id="io-exp-cases" style="align-self:flex-start">${icon('download', 'i16')}ข้อมูลของเคส (1 แถวต่อเคส)</button>
        <button class="btn secondary" id="io-exp-sessions" style="align-self:flex-start">${icon('download', 'i16')}รายละเอียดการให้คำปรึกษา (1 แถวต่อครั้ง)</button>
      </div></div></div>`;
  }

  // Postgres / Supabase CSV arrays look like {K1,K3} or ["K1","K3"]; booleans t/true
  const arr = (v) => String(v || '').replace(/^[[{]|[\]}]$/g, '').split(',').map((x) => x.trim().replace(/^"|"$/g, '')).filter(Boolean);
  const bool = (v) => /^(t|true|1)$/i.test(String(v).trim());
  const dateOnly = (v) => { const m = String(v || '').match(/\d{4}-\d{2}-\d{2}/); return m ? m[0] : ''; };
  // Excel rewrites 2026-11-03 as 3/11/2026: stop here instead of saving the case under today's date
  const DATE_COLS = ['open_date', 'next_appt', 'session_date', 'log_date'];
  async function csvObjects(file) {
    const rows = UI.parseCSV(await file.text());
    const head = (rows.shift() || []).map((h) => h.trim());
    const list = rows.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
    list.forEach((r, i) => DATE_COLS.forEach((k) => { if ((r[k] || '').trim() && !/^\s*20\d\d-\d\d-\d\d/.test(r[k])) throw new Error(`แถวที่ ${i + 2} ช่อง ${k}: "${r[k]}" ต้องเป็นวันที่ ค.ศ. แบบ 2026-11-03`); }));
    return list;
  }

  function bindIo() {
    const $ = (id) => document.getElementById(id);
    document.querySelectorAll('[data-sample]').forEach((b) => b.addEventListener('click', () => UI.download(`ตัวอย่าง-${b.dataset.sample}.csv`, sample(b.dataset.sample))));
    $('io-exp-cases').addEventListener('click', () => {
      const rows = [['เลขประจำตัว', 'ชื่อ - นามสกุล', 'ชั้น', 'วันที่เปิดเคส', 'ประเภทปัญหา', 'ความรุนแรง', 'แผนการดำเนินงาน', 'นัดหมายครั้งถัดไป', 'ผู้รับผิดชอบ', 'จำนวนครั้ง']]
        .concat(cases().map((c) => { const s = Store.student(c.studentId); return [c.studentId, s ? fullName(s) : '', s ? klass(s) : '', c.openDate, c.types.join(' '), c.severity, c.plan, c.nextAppt + (c.nextAppt && c.nextTime ? ' ' + c.nextTime : ''), ownerName(c.owner), sessionDates(c).length]; }));
      UI.download('เคสให้คำปรึกษา.csv', rows.map(csvLine).join('\n'));
    });
    $('io-exp-sessions').addEventListener('click', () => {
      const rows = [['เลขประจำตัว', 'ชื่อ - นามสกุล', 'ครั้งที่', 'วันที่', 'บันทึก 1', 'บันทึก 2', 'บันทึก 3', 'บันทึก 4']];
      cases().forEach((c) => { const s = Store.student(c.studentId); c.sessions.forEach((ss) => rows.push([c.studentId, s ? fullName(s) : '', ss.no, ss.date, ...ss.notes])); });
      UI.download('รายละเอียดการให้คำปรึกษา.csv', rows.map(csvLine).join('\n'));
    });
    $('io-run').addEventListener('click', async () => {
      const fc = $('io-cases').files[0], fs = $('io-sessions').files[0], fh = $('io-health').files[0];
      if (!fc && !fh) { toast('เลือกไฟล์ cases และ/หรือ health_logs ก่อน'); return; }
      const btn = $('io-run'), out = $('io-result');
      btn.disabled = true;
      const report = [];
      try {
        if (fc) {
          const rows = await csvObjects(fc);
          const sess = fs ? await csvObjects(fs) : [];
          const byCase = {};
          sess.forEach((s) => { (byCase[s.case_id] = byCase[s.case_id] || []).push(s); });
          const legacy = await Store.legacyCaseIds();
          let ok = 0; const skip = [];
          for (let i = 0; i < rows.length; i++) {
            const r = rows[i];
            out.innerHTML = `<div class="muted small">กำลังนำเข้าเคส ${i + 1} / ${rows.length}…</div>`;
            const sid = String(r.student_id || '').trim();
            if (!Store.student(sid)) { skip.push(sid || '(ว่าง)'); continue; }
            const list = (byCase[r.id] || []).sort((a, b) => a.session_no - b.session_no).slice(0, MAX_SESS);
            await Store.saveCase({
              id: legacy.get(r.id) || null, legacyId: r.id, studentId: sid, openDate: dateOnly(r.open_date) || today(),
              types: arr(r.problem_types).filter((k) => KMAP[k]), severity: SEV.includes(r.severity) ? r.severity : 'ปลอดภัย',
              plan: PLANS.includes(r.plan) ? r.plan : 'นัดหมายครั้งถัดไป', nextAppt: dateOnly(r.next_appt), owner: String(r.owner_email || '').trim().toLowerCase(),
              consent: arr(r.consent).map(bool),
              sessions: list.map((s) => ({ date: dateOnly(s.session_date), notes: [s.note_a, s.note_b, s.note_c, s.note_d], check: arr(s.checklist).map(bool) })),
            });
            ok++;
          }
          report.push(`เคส: นำเข้า ${ok} เคส` + (skip.length ? ` · ข้าม ${skip.length} เคส (ไม่พบรหัสในทะเบียน: ${[...new Set(skip)].slice(0, 15).join(', ')}${skip.length > 15 ? ' …' : ''})` : ''));
        }
        if (fh) {
          const rows = (await csvObjects(fh)).filter((r) => Store.student(String(r.student_id || '').trim()));
          const n = await Store.importHealth(rows.map((r) => ({ legacyId: r.id || null, studentId: String(r.student_id).trim(), date: dateOnly(r.log_date) || today(),
            symptom: r.symptom || '-', referred: bool(r.referred), detail: r.detail || '', action: r.action_taken || '', by: r.recorded_by || '' })));
          report.push(`บันทึกสุขภาพ: นำเข้า ${n} รายการ`);
        }
        await Store.refresh('cases', 'progress', 'health');
        await Store.log('', 'นำเข้าข้อมูล', 'นำเข้าจากระบบให้คำปรึกษาเดิม · ' + report.join(' · '));
        out.innerHTML = `<div class="notice">${icon('circle-check', 'i16')}<span>${report.map(esc).join('<br>')}</span></div>`;
      } catch (err) {
        out.innerHTML = `<div class="notice danger">${icon('triangle-alert', 'i16')}<span>นำเข้าไม่สำเร็จ: ${esc(err.message)} — นำเข้าซ้ำได้ เคสที่สำเร็จแล้วจะไม่ซ้ำ</span></div>`;
      }
      btn.disabled = false;
      UI.refreshIcons();
    });
  }
  function csvLine(a) { return a.map((x) => { const s = String(x ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(','); }

  /* ---- สิทธิ์การเข้าถึง (admin; owner, 18 Dec 2026): the app switch + centre teachers per grade. Saves the same
     profiles.app_access keys as "สิทธิ์ครูในแอปนี้" (counsel_staff, counsel_grades; none ticked = every grade); the database enforces them. ---- */
  const GR = [1, 2, 3, 4, 5, 6];
  const staffList = () => (D().users || []).filter((u) => u.role === 'teacher' && (u.status || 'active') === 'active');
  const centreGrades = (u) => (Array.isArray(u.apps && u.apps.counsel_grades) ? u.apps.counsel_grades.map(Number).filter((g) => GR.includes(g)) : []);
  const isCentre = (u) => !!(u.apps && u.apps.counsel_staff === true);
  const covers = (u, g) => isCentre(u) && (!centreGrades(u).length || centreGrades(u).includes(g));
  function accessPage() {
    const all = staffList(), centre = all.filter(isCentre), appOn = Store.s.apps.counsel !== false;
    const who = (u) => `<span class="chip" style="gap:6px">${esc(u.name || u.email)}<button class="btn ghost sm" style="min-height:28px;padding:0 6px" data-ac-del="${esc(u.id)}" data-g="__G__" title="เอาออกจากระดับนี้" aria-label="เอา ${esc(u.name || u.email)} ออกจากระดับนี้">${icon('x', 'i14')}</button></span>`;
    const rows = GR.map((g) => { const l = centre.filter((u) => centreGrades(u).includes(g));
      return `<div style="padding:10px 0;border-top:1px solid var(--ink-100,#eef1f6)"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px"><b>ม.${g}</b>
        <button class="btn blue sm" data-ac-add="${g}">${icon('user-plus')}เพิ่มครู</button></div>
        <div class="chips">${l.map((u) => who(u).replace(/__G__/g, g)).join('') || '<span class="muted small">ยังไม่มีครูเลือกระดับนี้</span>'}</div></div>`; }).join('');
    const allG = centre.filter((u) => !centreGrades(u).length), off = all.filter((u) => u.apps && u.apps.counsel === false);
    return `<div class="card"><div class="card-head"><h3>เปิดใช้งานแอปนี้</h3></div><div class="card-body">
        <label class="list-row" style="cursor:pointer"><div class="grow"><div class="t">ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน (ทั้งโรงเรียน)</div>
        <div class="s">ปิดแล้วทุกคนเข้าเมนูนี้ไม่ได้ทันที (สวิตช์เดียวกับ ตั้งค่า → จัดการแอป)</div></div>
        <span class="switch"><input type="checkbox" data-app-toggle="counsel" ${appOn ? 'checked' : ''}><span></span></span></label></div></div>
      <div class="card" style="margin-top:16px"><div class="card-head"><h3>ครูศูนย์ให้คำปรึกษาฯ ตามระดับชั้น</h3><span class="muted small">${centre.length} คน</span></div>
        <div class="card-body"><div class="notice">${icon('info', 'i16')}<span>ครูเห็น เปิด และบันทึกเคสได้เฉพาะระดับที่เลือก · เพิ่ม / เอาออกที่นี่ หรือที่ปุ่ม "สิทธิ์ครูในแอปนี้" ข้อมูลเดียวกัน · เฉพาะบัญชีบทบาทครูที่ปรึกษา</span></div>
        <div style="margin-top:8px">${rows}</div>
        ${allG.length ? `<p class="small" style="margin-top:12px"><b>ไม่ได้เลือกระดับ (= ดูแลทุกระดับ):</b> ${allG.map((u) => esc(u.name || u.email)).join(' · ')}</p>` : ''}
        ${off.length ? `<p class="small muted"><b>ครูที่ปิดแอปนี้:</b> ${off.map((u) => esc(u.name || u.email)).join(' · ')}</p>` : ''}</div></div>`;
  }
  async function saveApps(u, apps) { await Store.update('users', u.id, { apps }); u.apps = apps; App.render(); }
  function bindAccess() {
    const root = document.getElementById('content'); if (!root) return;
    root.querySelectorAll('[data-ac-del]').forEach((b) => b.addEventListener('click', async () => {
      const u = staffList().find((x) => x.id === b.dataset.acDel), g = Number(b.dataset.g); if (!u) return;
      if (!(await UI.confirm(`เอา ${u.name || u.email} ออกจากการดูแลเคส ม.${g}?`, { title: 'เอาออกจากระดับนี้', ok: 'เอาออก', tone: 'warn' }))) return;
      const left = centreGrades(u).filter((x) => x !== g), a = { ...(u.apps || {}) };
      if (left.length) a.counsel_grades = left; else { delete a.counsel_staff; delete a.counsel_grades; } // last grade gone = no longer a centre teacher (an empty list would mean every grade)
      try { await saveApps(u, a); toast('บันทึกแล้ว'); } catch (e) { toast(e.message || 'บันทึกไม่สำเร็จ', 'danger'); }
    }));
    root.querySelectorAll('[data-ac-add]').forEach((b) => b.addEventListener('click', () => addDialog(Number(b.dataset.acAdd))));
  }
  function addDialog(g) {
    const cand = staffList().filter((u) => !centreGrades(u).includes(g));
    dialog({ title: `เพิ่มครูศูนย์ให้คำปรึกษาฯ ม.${g}`, size: 'sm', submitLabel: 'เพิ่ม',
      body: `<div class="field"><label>ครู (พิมพ์ชื่อหรืออีเมล) <span class="req">*</span></label><input class="input" name="who" list="dl-ac" required autocomplete="off">
        <datalist id="dl-ac">${cand.map((u) => `<option value="${esc((u.name || '') + ' · ' + (u.email || ''))}"></option>`).join('')}</datalist>
        <div class="muted small" style="margin-top:6px">ครูที่ยังไม่เป็นครูศูนย์ฯ จะเปิดสวิตช์และเปิดแอปนี้ให้ในคราวเดียวกัน</div></div>`,
      onSubmit: async (v) => {
        const u = cand.find((x) => (x.name || '') + ' · ' + (x.email || '') === v.who); if (!u) throw new Error('เลือกครูจากรายการ');
        const a = { ...(u.apps || {}) }, had = isCentre(u) && !centreGrades(u).length;
        if (had) { toast('ครูคนนี้ดูแลทุกระดับอยู่แล้ว'); return; }
        delete a.counsel; a.counsel_staff = true; a.counsel_grades = [...new Set([...(isCentre(u) ? centreGrades(u) : []), g])].sort();
        await saveApps(u, a); toast(`เพิ่ม ${u.name || u.email} ใน ม.${g} แล้ว`);
      } });
  }

  function guide() {
    return `<div class="grid g2">
      <div class="card"><div class="card-head"><h3>ประเภทปัญหา (รหัส K)</h3></div><div class="list">${KTYPES.map(([k, l]) => `<div class="list-row"><span class="badge b-navy">${k}</span><div class="grow">${esc(l)}</div></div>`).join('')}</div></div>
      <div style="display:flex;flex-direction:column;gap:16px">
        <div class="card"><div class="card-head"><h3>ระดับความรุนแรงของเคส</h3></div><div class="list">
          <div class="list-row">${sevBadge('ปลอดภัย')}<div class="grow small">ไม่มีสัญญาณเสี่ยง ติดตามตามแผนปกติ</div></div>
          <div class="list-row">${sevBadge('เฝ้าระวัง')}<div class="grow small">มีปัจจัยเสี่ยง ต้องติดตามใกล้ชิดและประสานครูที่ปรึกษา</div></div>
          <div class="list-row">${sevBadge('ควรพบผู้เชี่ยวชาญ')}<div class="grow small">เกินขอบเขตการให้คำปรึกษาในโรงเรียน ควรส่งต่อ</div></div></div></div>
        <div class="card"><div class="card-head"><h3>ขั้นตอนก่อนเริ่มให้คำปรึกษา</h3></div><div class="card-body"><ol style="margin:0;padding-left:20px;font-size:14px;line-height:1.7">${STEPS.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div></div>
      </div>
      <div class="card"><div class="card-head"><h3>Check-list หลังพูดคุย</h3></div><div class="card-body"><ul style="margin:0;padding-left:20px;font-size:14px;line-height:1.7">${CHECK.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div></div>
      <div class="card"><div class="card-head"><h3>โครงคำถามของการบันทึก</h3></div><div class="card-body" style="font-size:14px;display:flex;flex-direction:column;gap:10px">${TPL.map((t) => `<div><b>${esc(t.t)}</b><ul style="margin:4px 0 0;padding-left:20px">${t.f.map(([l, h]) => `<li>${esc(l)}${h ? ` <span class="muted">— ${esc(h)}</span>` : ''}</li>`).join('')}</ul></div>`).join('')}</div></div>
    </div>`;
  }

  function apptDialog(id, action) {
    const c = cases().find((x) => x.id === id);
    if (!c || !isC()) { toast('ทำได้เฉพาะครูแนะแนวและผู้ดูแลระบบ'); return; }
    const s = Store.student(c.studentId), moved = action === 'moved', miss = missedRun(c);
    dialog({ title: moved ? 'เลื่อนนัด' : 'ไม่มาตามนัด', size: 'sm', submitLabel: moved ? 'บันทึกการเลื่อนนัด' : 'บันทึกการขาดนัด',
      body: `<div><b>${esc(fullName(s))}</b> <span class="muted">${s ? klass(s) : ''}</span> · นัดเดิม ${apptText(c)}</div>
        ${!moved && miss >= 1 ? `<div class="notice warn">${icon('triangle-alert', 'i16')}<span>ครั้งนี้จะเป็นการขาดนัดครั้งที่ ${miss + 1} ติดกัน ควรประสานครูที่ปรึกษาหรือผู้ปกครอง</span></div>` : ''}
        <div class="field"><label>${moved ? 'เหตุผลที่เลื่อน' : 'หมายเหตุ'} <span class="req">*</span></label><textarea class="textarea" name="note" required maxlength="500" placeholder="${moved ? 'เช่น นักเรียนติดสอบ / ครูติดประชุม' : 'เช่น ไม่มาโรงเรียน / ลืมนัด / ติดต่อไม่ได้'}" style="min-height:70px"></textarea></div>
        <div class="field"><label>${moved ? 'วันนัดใหม่' : 'นัดใหม่ (ถ้ามี)'} ${moved ? '<span class="req">*</span>' : ''}</label><div class="appt-dt"><input class="input" type="date" name="date" min="${today()}" ${moved ? 'required' : ''}><input class="input" type="time" name="time" step="300" aria-label="เวลานัดใหม่"></div>
          ${moved ? '' : '<span class="help">เว้นว่างได้ รายการจะขึ้นว่า "ขาดนัด · รอนัดใหม่" จนกว่าจะนัดใหม่</span>'}</div>`,
      onSubmit: async (v) => {
        await Store.apptAction(id, action, v.note.trim(), v.date || null, v.time || null);
        toast(moved ? `เลื่อนนัดเป็น ${fmtDate(v.date)} แล้ว` : 'บันทึกการขาดนัดแล้ว');
        App.render();
      } });
  }

  window.CounselApp = {
    // the bell: open cases of mine whose appointment is today or overdue without an outcome
    apptDue: () => (Store.data.cases || []).filter((c) => c.owner === (Store.user() || {}).email && ['today', 'overdue'].includes(apptState(c))),
    sample, csvObjects,
    id: 'counsel', name: 'ศูนย์ให้คำปรึกษาและคุ้มครองนักเรียน', short: 'ศูนย์ให้คำปรึกษาฯ', icon: 'messages-square', rule: 'rule',
    summary, events, studentTab, openRecord, page, cases, progress, KTYPES,
    // whole case with every session, as saved (counsellors and admins only get the full content from the database)
    report(kind, id) {
      const c = (D().cases || []).find((x) => x.id === id);
      if (!c) return null;
      const para = (t) => `<div style="white-space:pre-wrap">${esc(t)}</div>`;
      const extra = c.sessions.map((ss, i) => { const tpl = tplFor(i);
        return `<h3>${esc(tpl.t.replace(' เป็นต้นไป', ''))}${i >= 3 ? ` (ครั้งที่ ${i + 1})` : ''}${ss.date ? ' · ' + fmtDate(ss.date) : ''}</h3><table class="rp-kv">${tpl.f.map(([lab], j) => ss.notes[j] ? `<tr><th>${esc(lab)}</th><td>${para(ss.notes[j])}</td></tr>` : '').join('') || '<tr><td class="muted">ไม่มีบันทึก</td></tr>'}</table>`; }).join('');
      return { title: 'รายงานการให้คำปรึกษา', secret: true, studentId: c.studentId, by: c.owner ? ownerName(c.owner) : '', extra,
        rows: [['วันที่เปิดเคส', fmtDate(c.openDate)], ['ประเภทปัญหา', (c.types || []).map((k) => esc(k + ' ' + (KMAP[k] || ''))).join('<br>')], ['ระดับความรุนแรง', esc(c.severity)],
          ['แผนการดำเนินงาน', esc(c.plan)], ['จำนวนครั้งที่พบ', String(sessionDates(c).length)], ['นัดถัดไป', c.nextAppt ? fmtDate(c.nextAppt) + (c.nextTime ? ' ' + esc(c.nextTime) + ' น.' : '') : ''], ['ผู้รับผิดชอบ', c.owner ? esc(ownerName(c.owner)) : '']],
        signs: [[c.owner ? ownerName(c.owner) : '', 'ครูผู้ให้คำปรึกษา'], ['', 'หัวหน้างานแนะแนว'], ['', 'ผู้รับรายงาน']] };
    },
    resetDraft() { draft = null; },
    // quick appointment outcomes from the overview list (counsellors and admins; checked again in the database)
    apptMeet(id) { draft = null; location.hash = '#/apps/counsel?case=' + id + '&meet=1'; },
    apptMove(id) { apptDialog(id, 'moved'); },
    apptMissed(id) { apptDialog(id, 'missed'); },
  };
})();
