/* แอปย่อย — ทุกแอปใช้ "รหัสนักเรียน" อ้างอิงข้อมูลกลาง มีการ์ดสรุป และส่งเหตุการณ์ลงไทม์ไลน์
   การเพิ่มแอปใหม่: เพิ่ม object ลงใน APPS แล้วจะขึ้นในเมนูและหน้านักเรียนรายคนเอง */
(function () {
  const { esc, fmtDate, icon, signed, fullName, klass, meter, scoreLevel, screenBadge, empty, studentField, parseStudent, parseMyStudent, dialog, toast, localInput } = UI;
  const D = () => Store.data;
  const sLink = (id) => { const s = Store.student(id); return s ? `<a href="#/student/${esc(s.id)}">${esc(fullName(s))}</a> <span class="muted small">${klass(s)}</span>` : esc(id); };
  const byDate = (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0);
  // index rows by studentId; cached per array, so a refreshed table rebuilds automatically
  const groups = new WeakMap();
  const group = (arr) => { let m = groups.get(arr); if (!m) { m = new Map(); arr.forEach((x) => { const l = m.get(x.studentId); if (l) l.push(x); else m.set(x.studentId, [x]); }); groups.set(arr, m); } return m; };
  const of = (arr, sid) => group(arr).get(sid) || [];
  // behaviour rules follow the school regulation (ข้อ 50 หมวด 1–10, ข้อ 53 เพิ่มคะแนน); inactive ones stay only for old records
  const activeRules = () => D().behavior.rules.filter((r) => r.active !== false);
  const ruleCat = (r) => r.category || (r.restore ? 'กิจกรรมคืนคะแนน' : r.points < 0 ? 'ตัดคะแนน (อื่น ๆ)' : 'เพิ่มคะแนน (อื่น ๆ)');
  const ruleGroups = (rules) => { const m = new Map(); rules.forEach((r) => { const k = ruleCat(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }); return [...m]; };
  const ruleLabel = (r) => `${r.code ? r.code + ' ' : ''}${r.name} (${signed(r.points)})`;
  const ruleInfo = (r) => (r ? [r.level && r.level !== 'ดุลยพินิจ' ? 'ความผิดระดับ' + r.level : '', r.note].filter(Boolean).join(' · ') : '');
  const LEVEL_BADGE = { 'เบา': 'b-neutral', 'กลาง': 'b-warning', 'หนัก': 'b-danger', 'ดุลยพินิจ': 'b-info' };
  const LIMIT = 300;
  const more = (n, what) => (n > LIMIT ? `<div class="card-body muted small" style="border-top:1px solid var(--ink-200)">แสดง ${LIMIT} จาก ${n.toLocaleString()} ${what} — ใช้หน้าค้นหาหรือรายงานเพื่อดูรายคน</div>` : '');
  const trashCount = (app) => ((Store.data.appTrash || {})[app] || []).length;
  const trashLabel = (app) => `ที่ลบไว้ (30 วัน)${trashCount(app) ? ' · ' + trashCount(app) : ''}`;
  function trashView(app, what) {
    if (!Store.binOk(app)) return `<div class="notice">${icon('lock', 'i16')}<span>บทบาทของคุณไม่มีสิทธิ์ดูและกู้คืนข้อมูลของแอปนี้ที่ลบไว้ — ผู้ดูแลระบบเปิดสิทธิ์ได้ที่ ตั้งค่า → จัดการแอป → สิทธิ์กู้คืนข้อมูลที่ลบ</span></div>`;
    const list = (Store.data.appTrash || {})[app] || [];
    const daysLeft = (d) => Math.max(0, Math.ceil((new Date(d) - Date.now()) / 864e5));
    return `<div class="notice">${icon('archive-restore', 'i16')}<span>${what}ที่ถูกลบจะเก็บไว้ที่นี่ <b>30 วัน</b> กู้คืนได้ระหว่างนี้ เมื่อครบกำหนด ระบบจะลบถาวรอัตโนมัติ (ทุกคืน) · ${Store.isAdmin() ? 'ผู้ดูแลระบบเห็นรายการที่ลบทั้งหมดของแอปนี้' : 'คุณเห็นรายการของนักเรียนในขอบเขตของคุณ และรายการที่คุณบันทึกหรือลบเอง'} · ทุกการลบและกู้คืนถูกบันทึกในประวัติ</span></div>
      <div class="card"><div class="card-head"><h3>${what}ที่ลบไว้</h3><span class="muted small">${list.length} รายการ</span></div>
      ${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>นักเรียน</th><th>รายการ</th><th>บันทึกเมื่อ / โดย</th><th>ลบโดย</th><th>ลบเมื่อ</th><th>ลบถาวร</th><th></th></tr></thead><tbody>${list.map((t) => { const n = daysLeft(t.purgeAt);
        return `<tr><td>${Store.student(t.studentId) ? Apps.sLink(t.studentId) : esc(t.studentId || '—')}</td><td>${esc(t.label)}</td><td>${t.itemAt ? fmtDate(t.itemAt) : '—'}<div class="muted small">${esc(t.itemBy || '')}</div></td><td>${esc(t.by || '—')}</td><td>${fmtDate(t.deletedAt, true)}</td><td>${fmtDate(t.purgeAt)} <span class="badge ${n <= 3 ? 'b-danger' : n <= 7 ? 'b-warning' : 'b-neutral'}">เหลือ ${n} วัน</span></td>
        <td style="text-align:right"><button class="btn secondary sm" data-action="item-restore" data-app="${app}" data-id="${esc(t.id)}">${icon('rotate-ccw', 'i16')}กู้คืน</button></td></tr>`; }).join('')}</tbody></table></div>` : empty('ไม่มีรายการที่ถูกลบ', 'archive')}</div>`;
  }
  const tabsBar = (tabs0, cur, base) => { const app = (base.match(/^#\/apps\/([\w-]+)/) || [])[1]; const tabs = app && !tabs0.some(([k]) => k === 'trash') ? tabs0.concat([['trash', trashLabel(app)]]) : tabs0; return `<div class="tabs no-print">${tabs.map(([k, l]) => `<button data-action="go" data-href="${base}?tab=${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`; };

  /* การ์ดค้นหาแบบเดียวกันทุกแอป: ระดับชั้น · ประเภท · ตั้งแต่วันที่ · ถึงวันที่ → เปิดผลในแท็บรายการของแอป */
  const optList = (list, sel) => list.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(sel ?? '') ? 'selected' : ''}>${esc(l)}</option>`).join('');
  // only the grades this person may see in the app (homeroom teachers: own rooms' grades; grade heads: own grades);
  // the database decides what rows come back anyway — this keeps the dropdown from offering grades with nothing to show
  const scopeAll = (app) => { const r = Store.user() && Store.user().role; return Store.readsAll() || (r === 'inspector' && ['behavior', 'drugs', 'nurse'].includes(app)); };
  // centre / nurse-room teachers reach every student of their grades (admin-chosen) or the whole school, not only own rooms (18 Dec 2026)
  const scopeStudents = (app) => app === 'counsel' && Store.counselStaff() ? Store.counselStudents()
    : app === 'nurse' && Store.nurseStaff() ? Store.nurseStudents()
    : Store.activeStudents().filter((s) => scopeAll(app) || s.mine || (app === 'behavior' && s.taught));
  const scopeGrades = (app) => [...new Set(scopeStudents(app).map((s) => String(s.grade)))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
  const gradeOpts = (sel = '', app = 'behavior') => '<option value="">ทุกระดับชั้น</option>' + optList(scopeGrades(app).map((g) => [g, 'ม.' + g]), sel);
  // nothing to choose (user, 24 Nov 2026: "ครูที่ปรึกษา ม.1/2 ก็เห็นแค่นี้พอ ไม่ต้องให้เลือก"): one grade or none in scope →
  // the picker is replaced by a fixed label of the rooms / grade the person looks after; returns '' when there is a choice
  const gradeLock = (app = 'behavior') => {
    if (scopeAll(app)) return '';
    const grades = scopeGrades(app);
    if (grades.length > 1) return '';
    if (!grades.length) return 'ยังไม่มีห้องที่ดูแล';
    if ((Store.user().role === 'grade_head' && Store.myGrades().map(String).includes(grades[0])) || (app === 'counsel' && Store.counselStaff())) return 'ม.' + grades[0] + ' (ทั้งระดับ)';
    const rooms = [...new Set(scopeStudents(app).map((s) => Number(s.room)))].sort((a, b) => a - b);
    return rooms.map((r) => 'ม.' + grades[0] + '/' + r).join(', ');
  };
  function searchCard({ id, title, hint = 'ดูว่ามีกี่ราย ใครบ้าง', typeLabel, typeHtml, q = {} }) {
    // homeroom teachers see only their own rooms: no search card in any app (user, 2 Dec 2026); nurse-room / counselling teachers keep theirs
    if (Store.user().role === 'teacher' && !(id === 'nurse' && Store.nurseStaff()) && !(id === 'counsel' && Store.counselStaff())) return '';
    const lock = gradeLock(id);
    return `<form class="card bsearch no-print" data-search="${id}"><div class="card-head"><h3>${icon('search', 'i16')} ${esc(title)}</h3><span class="muted small">${esc(hint)}</span></div>
      <div class="card-body bsearch-row">
        ${lock ? `<div class="field"><label>ห้องที่ดูแล</label><div class="input static-val" title="${esc(lock)}">${esc(lock)}</div><input type="hidden" name="grade" value=""></div>`
          : `<div class="field"><label>ระดับชั้น</label><select class="select" name="grade">${gradeOpts(q.grade, id)}</select></div>`}
        <div class="field grow"><label>${esc(typeLabel)}</label><select class="select" name="type">${typeHtml}</select></div>
        <div class="field"><label>ตั้งแต่วันที่</label><input class="input" type="date" name="from" value="${esc(q.from || '')}"></div>
        <div class="field"><label>ถึงวันที่</label><input class="input" type="date" name="to" value="${esc(q.to || '')}"></div>
        <button class="btn primary" type="submit">${icon('search', 'i16')}ค้นหา</button>
      </div></form>`;
  }
  /* a ห้อง select beside a grade select (search cards and list toolbars of every app, user 27 Nov 2026): rooms of the chosen
     grade among the students this person may see; changing it re-runs the list (the toolbars listen to 'input' on the grade) */
  const roomOf = (gradeEl) => { const f = gradeEl && gradeEl.closest('.field'); const r = f ? f.nextElementSibling && f.nextElementSibling.querySelector('select[name=room]') : gradeEl && gradeEl.nextElementSibling; return r && r.name === 'room' ? r : null; };
  function attachRoom(gradeEl) {
    if (!gradeEl || gradeEl.tagName !== 'SELECT' || gradeEl.hidden || gradeEl.dataset.roomed) return;
    gradeEl.dataset.roomed = '1';
    const r = document.createElement('select');
    r.className = 'select'; r.name = 'room'; r.setAttribute('aria-label', 'ห้อง');
    const fill = (keep) => {
      const g = gradeEl.value, rooms = [...new Set((Store.directory || Store.activeStudents()).filter((s) => s.status === 'studying' && String(s.grade) === g).map((s) => Number(s.room)))].sort((a, b) => a - b);
      r.innerHTML = '<option value="">ทุกห้อง</option>' + rooms.map((x) => `<option value="${x}" ${String(keep) === String(x) ? 'selected' : ''}>ม.${esc(g)}/${x}</option>`).join('');
      r.disabled = !g;
    };
    fill(new URLSearchParams((App.hash().split('?')[1] || '')).get('room') || '');
    const field = gradeEl.closest('.field');
    if (field) { const f = document.createElement('div'); f.className = 'field'; f.innerHTML = '<label>ห้อง</label>'; f.appendChild(r); field.after(f); }
    else gradeEl.after(r);
    gradeEl.addEventListener('change', () => { fill(''); gradeEl.dispatchEvent(new Event('input', { bubbles: true })); });
    r.addEventListener('change', () => gradeEl.dispatchEvent(new Event('input', { bubbles: true })));
  }
  const attachRooms = (root) => (root || document).querySelectorAll('form[data-search] select[name=grade], select#bf-grade, select#cf-grade, select#dr-grade, select#nv-grade').forEach(attachRoom);
  // '' or the chosen room of the grade select with this id
  const roomVal = (gradeId) => { const r = roomOf(document.getElementById(gradeId)); return r ? r.value : ''; };
  // go(values) → hash; empty values are left out of the address
  function bindSearch(id, go) {
    const f = document.querySelector(`form[data-search="${id}"]`);
    if (!f) return;
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      if (f.from.value && f.to.value && f.from.value > f.to.value) { toast('วันที่เริ่มต้องไม่หลังวันที่สิ้นสุด'); return; }
      const v = {}; ['grade', 'type', 'from', 'to'].forEach((k) => { v[k] = f[k].value; });
      const room = f.grade.value && f.room ? f.room.value : '', h = go(v);
      location.hash = room ? h + (h.includes('?') ? '&' : '?') + 'room=' + encodeURIComponent(room) : h;
    });
  }
  const hashOf = (base, o) => base + '?' + new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();

  // the date must belong to the chosen term (mirror of private.behavior_term_error); '' = fine. at = datetime-local value
  function termDateError(term, at) {
    const day = String(at || '').slice(0, 10), terms = Store.s.terms || {}, t = terms[term];
    if (!day) return 'กรุณาระบุวันที่ / เวลาที่เกิดเหตุ';
    if (term !== Store.termKey()) return t && day >= t.start && day <= t.end ? '' : 'วันที่เกิดเหตุต้องอยู่ในภาคเรียน ' + term;
    const other = Object.keys(terms).find((k) => k !== term && day >= terms[k].start && day <= terms[k].end);
    if (other) return `วันที่เกิดเหตุอยู่ในภาคเรียน ${other} ไม่ใช่ ${term}`;
    return t && day < t.start ? 'วันที่เกิดเหตุอยู่ก่อนวันเริ่มภาคเรียน ' + term : '';
  }

  /* ================= พฤติกรรม / ตัดคะแนน ================= */
  const behavior = {
    id: 'behavior', name: 'พฤติกรรม / ตัดคะแนน', short: 'พฤติกรรม', icon: 'clipboard-pen', rule: 'rule-red',
    // "เหตุการณ์ 14 พ.ย. 2569 · 12:20 น. · โรงอาหาร · ผู้ก่อเหตุ · ร่วมกับ ..." for records that belong to a multi-student incident
    report(kind, id) {
      const r = (D().behavior.records || []).find((x) => x.id === id);
      if (!r) return null;
      const rule = (D().behavior.rules || []).find((x) => x.id === r.ruleId);
      return { title: 'รายงานพฤติกรรมนักเรียน', studentId: r.studentId, by: r.by, rows: [
        ['วันที่ / เวลา', fmtDate(r.at, true)], ['ภาคเรียน', esc(r.term)], ['รายการ', esc(r.title) + (rule && rule.code ? ` <span class="muted">(ระเบียบข้อ ${esc(rule.code)})</span>` : '')],
        ['คะแนน', signed(r.points)], ['เหตุการณ์', this.incidentLine(r)], ['หมายเหตุ', esc(r.note)], ['ผู้บันทึก', esc(r.by)],
        ['คะแนนความประพฤติภาคเรียนนี้', String(this.score(r.studentId))]] };
    },
    incidentLine(r, html = true) {
      if (!r.incidentId) return '';
      const inc = (D().behavior.incidents || []).find((x) => x.id === r.incidentId);
      const others = (D().behavior.people || []).filter((p) => p.incidentId === r.incidentId && p.studentId !== r.studentId);
      const who = others.map((p) => { const s = Store.student(p.studentId); const n = s ? fullName(s) + ' ' + klass(s) : p.studentId;
        return html ? `<a href="#/student/${esc(p.studentId)}">${esc(n)}</a> (${esc(p.involvement || '')})` : n + ' (' + (p.involvement || '') + ')'; });
      const parts = ['เหตุการณ์ ' + fmtDate(inc ? inc.at : r.at, true)];
      if (inc && inc.place) parts.push(html ? esc(inc.place) : inc.place);
      if (r.involvement) parts.push(html ? `<b>${esc(r.involvement)}</b>` : r.involvement);
      if (who.length) parts.push('ร่วมกับ ' + who.join(', '));
      return html ? `<div class="inc-line">${icon('users', 'i16')}<span>${parts.join(' · ')}</span></div>` : parts.join(' · ');
    },
    records(sid) { const t = Store.termKey(); return (sid ? of(D().behavior.records, sid) : D().behavior.records).filter((r) => r.term === t).sort(byDate); },
    score(sid) { return Store.s.baseScore + this.records(sid).reduce((a, r) => a + Number(r.points), 0); },
    summary(sid) {
      const sc = this.score(sid), lv = scoreLevel(sc), last = this.records(sid)[0];
      return { big: `${sc}<small>/${Store.s.baseScore}</small>`, badge: `<span class="badge ${lv.cls}">${lv.label}</span>`, label: 'คะแนนพฤติกรรมคงเหลือ',
        rows: [['รายการล่าสุด', last ? `${esc(last.title)} (${signed(last.points)})` : 'ไม่มี']], extra: meter(sc) };
    },
    events(sid) {
      return this.records(sid).map((r) => ({ app: 'behavior', at: r.at, studentId: r.studentId, by: r.by, dot: r.points >= 0 ? 'behavior pos' : 'behavior', ic: r.points >= 0 ? 'plus' : 'minus',
        title: `${esc(r.title)} <span class="${r.points >= 0 ? 'pts-pos' : 'pts-neg'}">${signed(r.points)}</span>${r.involvement ? ` <span class="badge b-danger">${esc(r.involvement)}</span>` : ''}`,
        note: [r.incidentId ? this.incidentLine(r, false) : '', r.note].filter(Boolean).join(' · ') }));
    },
    studentTab(sid) {
      const rec = this.records(sid);
      return `<div class="card-body" style="display:flex;gap:16px;align-items:center;flex-wrap:wrap;border-bottom:1px solid var(--ink-200)">
          <div style="flex:1;min-width:220px">${meter(this.score(sid))}</div></div>
        ${rec.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่</th><th>รายการ</th><th class="num">คะแนน</th><th>หมายเหตุ</th><th>ผู้บันทึก</th><th class="no-print"></th></tr></thead><tbody>
        ${rec.map((r) => `<tr><td>${fmtDate(r.at, true)}</td><td>${esc(r.title)}${this.incidentLine(r)}</td><td class="num ${r.points >= 0 ? 'pts-pos' : 'pts-neg'}">${signed(r.points)}</td><td class="muted">${esc(r.note) || '—'}</td><td>${esc(r.by)}</td><td class="no-print">${reportBtn('behavior', 'record', r.id)}</td></tr>`).join('')}
        </tbody></table></div>` : empty('ยังไม่มีบันทึกพฤติกรรมในภาคเรียนนี้')}`;
    },
    openRecord(sid, restoreOnly = false) {
      const past = Store.pastTerms();
      // deductions and merits are chosen apart (user, 27 Nov 2026), points are the rule's own (locked; only the discretion rule is typed)
      const all = activeRules().filter((r) => (restoreOnly ? r.restore : true));
      const ofKind = (k) => all.filter((r) => (k === 'plus' ? r.points > 0 : r.points < 0));
      const rules = restoreOnly ? all : ofKind('minus');
      const opt = (list) => list.map((r) => `<option value="${esc(r.id)}" data-p="${r.points}" data-info="${esc(ruleInfo(r))}">${esc(ruleLabel(r))}</option>`).join('');
      const options = (list) => ruleGroups(list).map(([cat, l]) => `<optgroup label="${esc(cat)}">${opt(l)}</optgroup>`).join('');
      const d = dialog({
        title: restoreOnly ? 'บันทึกกิจกรรมคืนคะแนน' : 'บันทึกพฤติกรรม', accent: true, submitLabel: 'ยืนยันการบันทึก', submitClass: 'accent',
        body: `<div class="form-grid">${studentField('student', sid, false, Store.behPick())}
          ${restoreOnly ? '' : `<div class="field full"><label>ประเภท <span class="req">*</span></label><div class="kind-pick" role="radiogroup" aria-label="ประเภทพฤติกรรม">
            <label class="kind minus"><input type="radio" name="kind" value="minus" checked>${icon('minus-circle', 'i16')}ตัดคะแนน <small>(${ofKind('minus').length} ข้อ)</small></label>
            <label class="kind plus"><input type="radio" name="kind" value="plus">${icon('plus-circle', 'i16')}เพิ่มคะแนน / ความดี <small>(${ofKind('plus').length} ข้อ)</small></label></div></div>`}
          <div class="field full"><label>พฤติกรรม <span class="req">*</span></label><select class="select" name="rule" required>${options(rules)}</select>
            <span class="help" data-rule-info>${esc(ruleInfo(rules[0]))}</span></div>
          <div class="field"><label>คะแนน <span class="req">*</span></label><input class="input mono" type="number" name="points" required value="${rules[0] ? rules[0].points : 0}"><span class="help" data-pts-help></span></div>
          <div class="field"><label>วันที่ / เวลาที่เกิดเหตุ</label><input class="input" type="datetime-local" name="at" required value="${localInput()}"></div>
          ${past.length ? `<div class="field full"><label>ภาคเรียน</label><select class="select" name="term">${optList([[Store.termKey(), Store.termKey() + ' (ปัจจุบัน)']].concat(past.map((k) => [k, k + ' (ย้อนหลัง)'])), Store.termKey())}</select><span class="help" data-term-info></span></div>` : ''}
          ${restoreOnly ? '' : `<label class="full inc-toggle"><input type="checkbox" name="multi"> <span><b>เหตุการณ์ที่มีนักเรียนหลายคน</b> (เช่น ทะเลาะวิวาท) — ลงผู้ก่อเหตุและผู้ร่วมกระทำพร้อมกัน</span></label>
          <div class="full inc-box" hidden>
            <div class="field"><label>บทบาทของนักเรียนคนแรก</label><select class="select" name="role0"><option>ผู้ก่อเหตุ</option><option>ผู้ร่วมกระทำ</option></select></div>
            <div class="field"><label>สถานที่เกิดเหตุ</label><input class="input" name="place" placeholder="เช่น โรงอาหาร หน้าห้อง ม.3/4"></div>
            <div class="inc-people"></div>
            <button type="button" class="btn secondary sm" data-inc="add" style="align-self:flex-start">${icon('user-plus', 'i16')}เพิ่มนักเรียนที่เกี่ยวข้อง</button>
          </div>`}
          <div class="field full"><label>หมายเหตุ / รายละเอียด</label><textarea class="textarea" name="note" placeholder="บันทึกตามข้อเท็จจริง เช่น มาถึง 08:10 น."></textarea></div></div>
          <div class="notice">${icon('info', 'i16')}<span>บันทึกจะแจ้งไปยังครูที่ปรึกษาโดยอัตโนมัติ</span></div>`,
        onSubmit: async (v, form) => {
          const id = parseStudent(v.student);
          if (!id) { toast('ไม่พบรหัสนักเรียน กรุณาเลือกจากรายการ'); return false; }
          const rule = D().behavior.rules.find((r) => r.id === v.rule);
          const term = v.term || Store.termKey(), isPast = term !== Store.termKey();
          const bad = termDateError(term, v.at);
          if (bad) { toast(bad, 'error'); return false; }
          if (v.multi) {
            const people = [{ studentId: id, involvement: v.role0, points: Number(v.points) }];
            for (const row of form.querySelectorAll('.inc-row')) {
              const raw = row.querySelector('[data-f=sid]').value.trim();
              if (!raw) continue;
              const sid = parseStudent(raw);
              if (!sid) { toast('ไม่พบนักเรียน: ' + raw); return false; }
              if (people.some((p) => p.studentId === sid)) { toast('มีชื่อซ้ำ: ' + fullName(Store.student(sid))); return false; }
              people.push({ studentId: sid, involvement: row.querySelector('[data-f=role]').value, points: Number(row.querySelector('[data-f=pts]').value || 0) });
            }
            if (people.length < 2) { toast('เพิ่มนักเรียนที่เกี่ยวข้องอย่างน้อย 1 คน หรือยกเลิกการเลือก "เหตุการณ์ที่มีนักเรียนหลายคน"'); return false; }
            const at = new Date(v.at || Date.now()).toISOString();
            await Store.recordIncident({ at, place: (v.place || '').trim(), detail: v.note.trim(), rule, people, term });
            toast(`บันทึกเหตุการณ์แล้ว · ${rule.name} · ${people.length} คน (${people.map((p) => p.involvement).filter((x, i, a) => a.indexOf(x) === i).join(' / ')})`);
            App.render();
            return;
          }
          const before = this.score(id);
          await Store.add('records', { studentId: id, ruleId: rule.id, title: rule.name, points: Number(v.points), note: v.note.trim(), at: new Date(v.at || Date.now()).toISOString(), term });
          const after = this.score(id), p = Number(v.points);
          toast(`บันทึกเรียบร้อยแล้ว · ${p < 0 ? 'ตัดคะแนน ' + Math.abs(p) : 'เพิ่มคะแนน ' + p} · ${fullName(Store.student(id))}${isPast ? ` · ภาคเรียน ${term} (คะแนนภาคเรียนปัจจุบันเท่าเดิม)` : Store.student(id).mine ? ' · คงเหลือ ' + after : ''}`);
          if (Store.student(id).mine && before >= Store.s.alertBelow && after < Store.s.alertBelow) setTimeout(() => toast(`คะแนนต่ำกว่า ${Store.s.alertBelow} — ถึงเกณฑ์เชิญผู้ปกครองทำทัณฑ์บน (ข้อ 51.4)`), 400);
          App.render();
        },
      });
      const sel = d.form.rule, pts = d.form.points;
      if (d.form.term) {
        const now = d.form.at.value, info = d.form.querySelector('[data-term-info]');
        d.form.term.addEventListener('change', () => {
          const k = d.form.term.value, isPast = k !== Store.termKey(), t = Store.s.terms[k] || {};
          d.form.at.min = t.start ? t.start + 'T00:00' : '';
          d.form.at.max = isPast ? t.end + 'T23:59' : '';
          d.form.at.value = isPast ? '' : now; // an earlier term needs its own date
          info.textContent = isPast ? `เลือกวันที่ระหว่าง ${fmtDate(t.start)} – ${fmtDate(t.end)} · ไม่กระทบคะแนนภาคเรียนปัจจุบัน` : '';
        });
      }
      // same limits as the database: keep the rule's sign, may reduce but not exceed it (discretion rules up to 100)
      // database: points = the rule's points; the discretion rule (committee) keeps its sign, up to 100
      const curRule = () => D().behavior.rules.find((x) => x.id === sel.value);
      const free = () => { const r = curRule(); return !!r && r.level === 'ดุลยพินิจ'; };
      const limits = () => { const r = curRule(); if (!r) return [-100, 100]; if (!free()) return [r.points, r.points]; return r.points < 0 ? [-100, -1] : [1, 100]; };
      const applyLimits = (inp) => { const [mn, mx] = limits(); inp.min = mn; inp.max = mx; inp.readOnly = !free(); inp.classList.toggle('locked', !free());
        inp.title = free() ? `คะแนน ${mn} ถึง ${mx}` : 'คะแนนตามระเบียบ แก้ไม่ได้';
        const h = inp.parentElement.querySelector('[data-pts-help]'); if (h) h.textContent = free() ? 'ดุลยพินิจของคณะกรรมการ · ใส่ได้ไม่เกิน 100 คะแนน' : 'คะแนนตามระเบียบ (ล็อกไว้ แก้ไม่ได้)'; };
      applyLimits(pts);
      const multi = d.form.multi, box = d.form.querySelector('.inc-box'), list = d.form.querySelector('.inc-people');
      const addRow = () => {
        const row = document.createElement('div');
        row.className = 'inc-row';
        row.innerHTML = `<input class="input" data-f="sid" list="dl-students" placeholder="พิมพ์รหัสหรือชื่อนักเรียน" autocomplete="off">
          <select class="select" data-f="role"><option>ผู้ก่อเหตุ</option><option>ผู้ร่วมกระทำ</option></select>
          <input class="input mono" type="number" data-f="pts" value="${pts.value}" min="${pts.min}" max="${pts.max}">
          <button type="button" class="icon-btn" data-inc="del" title="เอาออก">${icon('x', 'i16')}</button>`;
        list.appendChild(row);
        applyLimits(row.querySelector('[data-f=pts]'));
        UI.refreshIcons();
        row.querySelector('[data-f=sid]').focus();
      };
      const setMulti = (onOff) => { if (!multi) return; multi.checked = onOff; box.hidden = !onOff; if (onOff && !list.children.length) addRow(); };
      sel.addEventListener('change', () => {
        pts.value = sel.selectedOptions[0].dataset.p;
        d.form.querySelector('[data-rule-info]').textContent = sel.selectedOptions[0].dataset.info || '';
        applyLimits(pts);
        list && list.querySelectorAll('[data-f=pts]').forEach((x) => { x.value = pts.value; applyLimits(x); });
        if (/ทะเลาะ|วิวาท/.test(sel.selectedOptions[0].textContent)) setMulti(true); // fights usually involve more than one student
      });
      // switching ตัดคะแนน / เพิ่มคะแนน refills the rule list with that kind only
      d.form.querySelectorAll('input[name=kind]').forEach((k) => k.addEventListener('change', () => {
        sel.innerHTML = options(ofKind(k.value)); sel.dispatchEvent(new Event('change'));
        d.form.classList.toggle('kind-plus', k.value === 'plus');
      }));
      if (multi) {
        multi.addEventListener('change', () => setMulti(multi.checked));
        d.form.addEventListener('click', (e) => {
          const b = e.target.closest('[data-inc]');
          if (!b) return;
          if (b.dataset.inc === 'add') addRow(); else b.closest('.inc-row').remove();
        });
      }
    },
    page(q) {
      const tab = q.tab || 'overview';
      const base = '#/apps/behavior';
      let body = '';
      let extra = null; // a tab's own loader (ปค.03 list)
      // summary cards stay on top of every tab (app standard, like the care app); each opens its list below
      const list = (Store.user().role === 'inspector' ? Store.activeStudents() : Store.myStudents()).map((s) => ({ s, sc: this.score(s.id) })).sort((a, b) => a.sc - b.sc);
      const isHi = (x) => x.sc < Store.s.alertBelow, isW = (x) => x.sc >= Store.s.alertBelow && x.sc < Store.s.warnBelow;
      const hi = list.filter(isHi).length, w = list.filter(isW).length;
      let dash = ''; // overview charts sit between the cards and the search (user, 3 Dec 2026)
      const top = `<div class="grid g3">
          ${stat('users', 'นักเรียนทั้งหมด', list.length, 'คน', '', '', base + '?level=all&go=score-list')}
          ${stat('triangle-alert', 'เฝ้าระวัง', w, 'คน', 'amber', `คะแนน ${Store.s.alertBelow}–${Store.s.warnBelow - 1}`, base + '?level=watch&go=score-list')}
          ${stat('siren', 'เสี่ยงสูง', hi, 'คน', 'red', `ต่ำกว่า ${Store.s.alertBelow} → เชิญผู้ปกครองทำทัณฑ์บน`, base + '?level=high&go=score-list')}</div>`, srch = this.searchCard(q);
      dash = this.dashHtml(list.map((x) => x.s)); // charts on every tab (user, 3 Dec 2026)
      const cards = top + dash + srch;
      if (tab === 'overview') {
        const lvl = { watch: ['เฝ้าระวัง', isW], high: ['เสี่ยงสูง', isHi] }[q.level];
        const shown = lvl ? list.filter(lvl[1]) : list;
        body = `
          <div class="card" id="score-list"><div class="card-head"><h3>คะแนนคงเหลือรายคน (น้อยไปมาก)${lvl ? ' · ' + lvl[0] : ''}</h3>${lvl ? `<span class="muted small">${shown.length.toLocaleString()} คน · <a href="${base}?level=all&go=score-list">แสดงทุกคน</a></span>` : ''}</div><div class="tbl-wrap"><table class="tbl"><thead><tr><th>รหัส</th><th>ชื่อ – นามสกุล</th><th>ชั้น</th><th>คะแนน</th><th>สถานะ</th><th class="num">รายการ</th></tr></thead><tbody>
          ${shown.length ? '' : `<tr><td colspan="6">${empty('ไม่มีนักเรียนในกลุ่มนี้', 'smile')}</td></tr>`}${shown.slice(0, LIMIT).map(({ s, sc }) => { const lv = scoreLevel(sc); return `<tr class="clickable" data-action="go" data-href="#/student/${esc(s.id)}"><td class="mono">${esc(s.id)}</td><td>${esc(fullName(s))}</td><td>${klass(s)}</td><td>${meter(sc)}</td><td><span class="badge ${lv.cls}">${lv.label}</span></td><td class="num">${this.records(s.id).length}</td></tr>`; }).join('')}
          </tbody></table></div>${more(shown.length, 'คน (เรียงจากคะแนนน้อยสุด)')}</div>`;
      } else if (tab === 'records') {
        return { title: this.name, actions: `${window.Inquiry && !Store.readOnly() ? `<button class="btn primary" data-action="inquiry-new">${icon('file-pen-line')}เปิดสอบสวน ปค.03</button>` : ''}${window.Pk04 && Pk04.canFile() ? `<button class="btn accent" data-action="pk04-new">${icon('file-plus')}กรอกแบบ ปค.04</button>` : ''}`,
          html: cards + tabsBar([['overview', 'ภาพรวมคะแนน'], ['records', 'รายการบันทึก'], ['inquiry', 'สอบสวน (ปค.03)'], ...(window.Pk04 ? [['pk04', 'แบบบันทึกพฤติกรรม (ปค.04)'], ['adjust', 'การดำเนินการเพื่อปรับเปลี่ยนพฤติกรรม']] : []), ['rules', 'ตารางพฤติกรรม'], ['threshold', 'เกณฑ์แจ้งเตือน'], ['restore', 'กิจกรรมคืนคะแนน']], tab, base) + this.recordsSearch(q),
          after: () => { this.bindSearchCard(); this.bindRecordsSearch(); } };
      } else if (tab === 'rules') {
        const admin = Store.user().role === 'admin';
        const all = D().behavior.rules, rules = activeRules(), old = all.filter((r) => r.active === false);
        const row = (r) => `<tr${r.active === false ? ' class="muted"' : ''}><td class="mono small" style="white-space:nowrap">${esc(r.code || '—')}</td><td>${esc(r.name)}${r.note ? `<div class="small" style="color:var(--red-700)">${esc(r.note)}</div>` : ''}</td>
          <td>${r.level ? `<span class="badge ${LEVEL_BADGE[r.level] || 'b-neutral'}">${esc(r.level)}</span>` : r.restore ? '<span class="badge b-info">คืนคะแนน</span>' : r.points < 0 ? '' : '<span class="badge b-success">เพิ่มคะแนน</span>'}</td>
          <td class="num ${r.points >= 0 ? 'pts-pos' : 'pts-neg'}">${signed(r.points)}</td>
          <td style="text-align:right">${admin ? `<button class="icon-btn" title="แก้ไข" data-action="behavior-rule" data-id="${esc(r.id)}">${icon('pencil', 'i16')}</button>` : ''}</td></tr>`;
        const head = '<thead><tr><th style="width:72px">ข้อ</th><th>พฤติกรรม</th><th style="width:110px">ระดับความผิด</th><th class="num" style="width:70px">คะแนน</th><th style="width:44px"></th></tr></thead>';
        const nNeg = rules.filter((r) => r.points < 0).length, nPos = rules.filter((r) => r.points > 0 && !r.restore).length;
        body = `<div class="card"><div class="card-head"><div><h3>ตารางพฤติกรรมและคะแนนมาตรฐาน</h3><div class="muted small">ตามระเบียบโรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม (ประกาศ 20 ก.พ. 2569) · ตัดคะแนน ${nNeg} ข้อ (ข้อ 50) · เพิ่มคะแนน ${nPos} ข้อ (ข้อ 53)</div></div>${admin ? `<button class="btn secondary sm" data-action="behavior-rule">${icon('plus', 'i16')}เพิ่มพฤติกรรม</button>` : ''}</div>
          <div class="tbl-wrap"><table class="tbl rule-tbl">${head}
          ${ruleGroups(rules).map(([cat, list]) => `<tbody><tr class="rule-cat"><th colspan="5">${esc(cat)} <span class="muted small">· ${list.length} ข้อ</span></th></tr>${list.map(row).join('')}</tbody>`).join('')}
          </table></div>
          ${old.length ? `<details class="card-body" style="border-top:1px solid var(--ink-200)"><summary class="small muted" style="cursor:pointer">รายการเดิมที่ไม่ใช้แล้ว ${old.length} รายการ (ซ่อนจากหน้าบันทึก · บันทึกเก่ายังแสดงตามเดิม)</summary><div class="tbl-wrap" style="margin-top:8px"><table class="tbl">${head}<tbody>${old.map(row).join('')}</tbody></table></div></details>` : ''}</div>`;
      } else if (tab === 'threshold') {
        const s = Store.s;
        body = `<form class="card" data-form="threshold" style="max-width:640px"><div class="card-head"><h3>คะแนนตั้งต้นและเกณฑ์แจ้งเตือน</h3></div><div class="card-body"><div class="form-grid">
          <div class="field full"><label>คะแนนตั้งต้นต่อภาคเรียน</label><input class="input mono" type="number" name="baseScore" value="${s.baseScore}" min="1"></div>
          <div class="field"><label>เฝ้าระวัง เมื่อต่ำกว่า</label><input class="input mono" type="number" name="warnBelow" value="${s.warnBelow}"><span class="help">ข้อ 51.1: ถูกตัดรวม 20 คะแนน (เหลือ 80) → หนังสือแจ้งผู้ปกครอง · ใส่ 81 จึงนับคนที่ได้ 80 พอดีด้วย</span></div>
          <div class="field"><label>เสี่ยงสูง เมื่อต่ำกว่า</label><input class="input mono" type="number" name="alertBelow" value="${s.alertBelow}"><span class="help">ข้อ 51.4: ต่ำกว่า 60 → เชิญผู้ปกครองทำทัณฑ์บน</span></div>
          </div></div><div class="dialog-foot"><button class="btn primary" type="submit">บันทึกเกณฑ์</button></div></form>`;
      } else if (tab === 'inquiry' && window.Inquiry) {
        body = Inquiry.html(); extra = () => Inquiry.after();
      } else if ((tab === 'pk04' || tab === 'adjust') && window.Pk04) {
        body = Pk04.html(tab); extra = () => Pk04.after();
      } else if (tab === 'trash') {
        body = trashView('behavior', 'บันทึกพฤติกรรม');
      } else if (tab === 'restore') {
        const ids = D().behavior.rules.filter((r) => r.restore).map((r) => r.id);
        const rec = this.records().filter((r) => ids.includes(r.ruleId));
        body = `<div class="card"><div class="card-head"><h3>กิจกรรมคืนคะแนน</h3><button class="btn primary sm" data-action="behavior-restore">${icon('plus', 'i16')}บันทึกคืนคะแนน</button></div>
          ${rec.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่</th><th>นักเรียน</th><th>กิจกรรม</th><th class="num">คะแนน</th><th>ผู้บันทึก</th></tr></thead><tbody>
          ${rec.map((r) => `<tr><td>${fmtDate(r.at)}</td><td>${sLink(r.studentId)}</td><td>${esc(r.title)}${r.note ? `<div class="muted small">${esc(r.note)}</div>` : ''}</td><td class="num pts-pos">${signed(r.points)}</td><td>${esc(r.by)}</td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มีกิจกรรมคืนคะแนน', 'heart-handshake')}</div>`;
      }
      return { title: this.name, actions: `${window.Inquiry && !Store.readOnly() ? `<button class="btn primary" data-action="inquiry-new">${icon('file-pen-line')}เปิดสอบสวน ปค.03</button>` : ''}${window.Pk04 && Pk04.canFile() ? `<button class="btn accent" data-action="pk04-new">${icon('file-plus')}กรอกแบบ ปค.04</button>` : ''}`,
        html: cards + tabsBar([['overview', 'ภาพรวมคะแนน'], ['records', 'รายการบันทึก'], ['inquiry', 'สอบสวน (ปค.03)'], ...(window.Pk04 ? [['pk04', 'แบบบันทึกพฤติกรรม (ปค.04)'], ['adjust', 'การดำเนินการเพื่อปรับเปลี่ยนพฤติกรรม']] : []), ['rules', 'ตารางพฤติกรรม'], ['threshold', 'เกณฑ์แจ้งเตือน'], ['restore', 'กิจกรรมคืนคะแนน']], tab, base) + body,
        after: () => { this.bindSearchCard(); if (extra) extra(); } };
    },
    // รายการบันทึก: กรองตามประเภทพฤติกรรม ภาคเรียน ชั้น ช่วงวันที่ และชื่อ/รหัส — ดูได้ทั้งรายรายการและสรุปรายคน
    // พฤติกรรมแบบเดียวกับหน้าบันทึก: ตัดคะแนน / เพิ่มคะแนน (+ ชื่อที่มีในบันทึกเก่าแต่ไม่อยู่ในตาราง)
    typeOptions(selected = '') {
      const rules = activeRules(), names = new Set(rules.map((r) => r.name));
      const opt = (name, label) => `<option value="${esc(name)}" ${name === selected ? 'selected' : ''}>${esc(label)}</option>`;
      const other = [...new Set(D().behavior.records.map((r) => r.title).filter((x) => x && !names.has(x)))].sort((a, b) => a.localeCompare(b, 'th'));
      return '<option value="">ทุกพฤติกรรม</option>'
        + ruleGroups(rules).map(([cat, list]) => `<optgroup label="${esc(cat)}">${list.map((r) => opt(r.name, ruleLabel(r))).join('')}</optgroup>`).join('')
        + (other.length ? `<optgroup label="อื่น ๆ (จากบันทึกเดิม)">${other.map((x) => opt(x, x)).join('')}</optgroup>` : '');
    },
    gradeOptions(selected = '', app = 'behavior') { return gradeOpts(selected, app); },
    // การ์ดค้นหาบนหน้าแรก → เปิดผลในแท็บรายการบันทึก (สรุปรายคน)
    // สรุปภาพรวมของแอป (ตามสิทธิ์ผู้ใช้)
    dashHtml(students) {
      const C = window.Charts, term = Store.termKey(), ids = new Set(students.map((s) => s.id));
      const rec = this.records().filter((r) => ids.has(r.studentId)), cur = rec.filter((r) => r.term === term);
      const neg = cur.filter((r) => Number(r.points) < 0);
      const lv = C.byGrade(students, (l) => { const v = { ok: 0, watch: 0, high: 0 }; l.forEach((s) => { v[scoreLevel(this.score(s.id)).key]++; }); return { v }; });
      const perGrade = C.byGrade(students, (l) => { const g = new Set(l.map((s) => s.id)); return { v: neg.filter((r) => g.has(r.studentId)).length }; });
      return C.dash('สรุปภาพรวม', `${esc(Store.user().role === 'inspector' || Store.readsAll() ? 'นักเรียนทั้งโรงเรียน' : Store.myScopeText() || 'นักเรียนในความดูแล')} · ภาคเรียน ${esc(term)} · บันทึก ${cur.length.toLocaleString()} รายการ`, [
        C.chartCard('ระดับคะแนนพฤติกรรม', `เฝ้าระวังต่ำกว่า ${Store.s.warnBelow} · เสี่ยงสูงต่ำกว่า ${Store.s.alertBelow}`, C.stack(lv, [{ k: 'ok', l: 'ปกติ', c: 'var(--green-600)' }, { k: 'watch', l: 'เฝ้าระวัง', c: 'var(--amber-500)' }, { k: 'high', l: 'เสี่ยงสูง', c: 'var(--red-700)' }])),
        C.chartCard('สัดส่วนนักเรียนตามระดับคะแนน', `${students.length.toLocaleString()} คน`, C.donut([['ok', 'ปกติ', 'var(--green-600)'], ['watch', 'เฝ้าระวัง', 'var(--amber-500)'], ['high', 'เสี่ยงสูง', 'var(--red-700)']].map(([k, l, c]) => ({ l, c, v: lv.reduce((a, r) => a + r.v[k], 0) })), { center: 'คน', unit: 'คน' })),
        C.chartCard('การบันทึก 8 สัปดาห์ล่าสุด', 'จำนวนรายการต่อสัปดาห์', C.weekly(rec, (r) => r.at, [{ k: 'neg', l: 'หักคะแนน', c: 'var(--red-600)', test: (r) => Number(r.points) < 0 }, { k: 'pos', l: 'เพิ่มคะแนน', c: 'var(--green-600)' }]), '#/apps/behavior?tab=records'),
        C.chartCard('พฤติกรรมที่ถูกหักคะแนนบ่อย', `ภาคเรียน ${esc(term)} · 8 อันดับแรก`, C.hbars(C.topCounts(neg.map((r) => r.title)), { color: 'var(--red-600)', empty: 'ภาคเรียนนี้ยังไม่มีการหักคะแนน' }), '#/apps/behavior?tab=records'),
        C.chartCard('การหักคะแนนแยกตามระดับชั้น', `ภาคเรียน ${esc(term)} · จำนวนรายการ`, C.vbars(perGrade, { unit: 'รายการ', color: 'var(--red-600)' })),
      ]);
    },
    searchCard(q = {}) {
      return searchCard({ id: 'behavior', title: 'ค้นหาประวัติพฤติกรรม', typeLabel: 'พฤติกรรม', typeHtml: this.typeOptions(q.type || ''), q });
    },
    bindSearchCard() {
      bindSearch('behavior', (v) => hashOf('#/apps/behavior', { tab: 'records', view: 'people', grade: v.grade, type: v.type, from: v.from, to: v.to }));
    },
    recordsSearch(q) {
      const all = D().behavior.records, cur = Store.termKey(), dated = !!(q.from || q.to);
      const terms = [...new Set(all.map((r) => r.term).filter(Boolean))].sort().reverse();
      if (!terms.includes(cur)) terms.unshift(cur);
      return `<div class="card"><div class="toolbar no-print bf-bar">
          <input class="input grow" id="bf-q" placeholder="ค้นหาชื่อ / รหัสนักเรียน" value="${esc(q.q || '')}">
          <select class="select" id="bf-title" aria-label="ประเภทพฤติกรรม">${this.typeOptions(q.type || '')}</select>
          <select class="select" id="bf-term" aria-label="ภาคเรียน"><option value="">ทุกภาคเรียน (ย้อนหลังทั้งหมด)</option>${terms.map((x) => `<option value="${esc(x)}" ${x === cur && !dated ? 'selected' : ''}>ภาคเรียน ${esc(x)}${x === cur ? ' (ปัจจุบัน)' : ''}</option>`).join('')}</select>
          <select class="select" id="bf-grade" aria-label="ระดับชั้น" ${Apps.gradeLock('behavior') ? 'hidden' : ''}>${this.gradeOptions(q.grade || '')}</select>
          <span class="bf-dates"><input class="input" type="date" id="bf-from" title="ตั้งแต่วันที่" aria-label="ตั้งแต่วันที่" value="${esc(q.from || '')}"><span class="muted">–</span><input class="input" type="date" id="bf-to" title="ถึงวันที่" aria-label="ถึงวันที่" value="${esc(q.to || '')}"></span>
          <select class="select" id="bf-view" aria-label="รูปแบบการแสดง"><option value="list">แสดงรายรายการ</option><option value="people" ${q.view === 'people' ? 'selected' : ''}>สรุปรายคน</option></select>
        </div><div id="bf-out"></div></div>`;
    },
    bindRecordsSearch() {
      const $ = (id) => document.getElementById(id);
      if (!$('bf-out')) return;
      const draw = () => {
        const tq = $('bf-q').value.trim().toLowerCase(), title = $('bf-title').value, term = $('bf-term').value, grade = $('bf-grade').value, room = roomVal('bf-grade'), from = $('bf-from').value, to = $('bf-to').value, view = $('bf-view').value;
        const rec = D().behavior.records.filter((r) => {
          if (title && r.title !== title) return false;
          if (term && r.term !== term) return false;
          const day = String(r.at || '').slice(0, 10);
          if (from && day < from) return false;
          if (to && day > to) return false;
          if (grade || tq) {
            const s = Store.student(r.studentId);
            if (grade && (!s || String(s.grade) !== grade)) return false;
            if (grade && room && String(s.room) !== room) return false;
            if (tq && !(String(r.studentId).includes(tq) || (s && fullName(s).toLowerCase().includes(tq)))) return false;
          }
          return true;
        }).sort(byDate);
        const people = new Map();
        rec.forEach((r) => { const p = people.get(r.studentId) || { id: r.studentId, n: 0, pts: 0, last: r.at }; p.n++; p.pts += Number(r.points) || 0; if (r.at > p.last) p.last = r.at; people.set(r.studentId, p); });
        const head = `<div class="card-body bf-sum"><b>${rec.length.toLocaleString()}</b> รายการ · <b>${people.size.toLocaleString()}</b> คน${title ? ` · ${esc(title)}` : ''}${term ? ` · ภาคเรียน ${esc(term)}` : ' · ทุกภาคเรียน'}</div>`;
        let body;
        if (!rec.length) body = empty('ไม่พบรายการตามเงื่อนไขที่เลือก', 'search-x');
        else if (view === 'people') {
          const ppl = [...people.values()].sort((x, y) => y.n - x.n || x.pts - y.pts);
          body = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>รหัส</th><th>ชื่อ – นามสกุล</th><th>ชั้น</th><th class="num">จำนวนครั้ง</th><th class="num">คะแนนรวม</th><th>ล่าสุด</th></tr></thead><tbody>
            ${ppl.slice(0, LIMIT).map((p) => { const s = Store.student(p.id); return `<tr class="clickable" data-action="go" data-href="#/student/${esc(p.id)}"><td class="mono">${esc(p.id)}</td><td>${s ? esc(fullName(s)) : '—'}</td><td>${s ? klass(s) : ''}</td><td class="num">${p.n}</td><td class="num ${p.pts >= 0 ? 'pts-pos' : 'pts-neg'}">${signed(p.pts)}</td><td>${fmtDate(p.last)}</td></tr>`; }).join('')}
            </tbody></table></div>${more(ppl.length, 'คน')}`;
        } else {
          body = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>วันที่</th><th>นักเรียน</th><th>รายการ</th><th class="num">คะแนน</th><th>ผู้บันทึก</th><th></th></tr></thead><tbody>
            ${rec.slice(0, LIMIT).map((r) => `<tr><td>${fmtDate(r.at, true)}</td><td>${sLink(r.studentId)}</td><td>${esc(r.title)}${r.note ? `<div class="muted small">${esc(r.note)}</div>` : ''}${this.incidentLine(r)}</td><td class="num ${r.points >= 0 ? 'pts-pos' : 'pts-neg'}">${signed(r.points)}</td><td>${esc(r.by)}</td>
            <td style="white-space:nowrap">${reportBtn('behavior', 'record', r.id)}${Store.isAdmin() || r.byUser === Store.user().id ? `<button class="icon-btn" title="ลบรายการ" data-action="behavior-del" data-id="${esc(r.id)}">${icon('trash-2', 'i16')}</button>` : ''}</td></tr>`).join('')}
            </tbody></table></div>${more(rec.length, 'รายการล่าสุด')}`;
        }
        $('bf-out').innerHTML = head + body;
        UI.refreshIcons();
      };
      ['bf-q', 'bf-title', 'bf-term', 'bf-grade', 'bf-from', 'bf-to', 'bf-view'].forEach((id) => $(id).addEventListener('input', draw));
      draw();
    },
    ruleDialog(id) {
      const r = D().behavior.rules.find((x) => x.id === id);
      const cats = [...new Set(D().behavior.rules.map(ruleCat))];
      dialog({ title: r ? 'แก้ไขพฤติกรรม' : 'เพิ่มพฤติกรรม',
        body: `<div class="form-grid">
          <div class="field full"><label>ชื่อพฤติกรรม <span class="req">*</span></label><textarea class="textarea" name="name" required rows="2">${esc(r ? r.name : '')}</textarea></div>
          <div class="field full"><label>หมวด</label><input class="input" name="category" list="dl-rule-cats" value="${esc(r ? r.category || '' : '')}" placeholder="เช่น หมวด 7 การมาเรียน การเข้าเรียนและการเข้าร่วมกิจกรรม"><datalist id="dl-rule-cats">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist></div>
          <div class="field"><label>ข้อในระเบียบ</label><input class="input mono" name="code" value="${esc(r ? r.code || '' : '')}" placeholder="เช่น 50.7.1"></div>
          <div class="field"><label>ระดับความผิด</label><select class="select" name="level">${optList([['', '— ไม่ระบุ —'], ['เบา', 'เบา'], ['กลาง', 'กลาง'], ['หนัก', 'หนัก'], ['ดุลยพินิจ', 'ดุลยพินิจของคณะกรรมการ']], r ? r.level || '' : '')}</select></div>
          <div class="field"><label>คะแนนมาตรฐาน <span class="req">*</span></label><input class="input mono" type="number" name="points" required value="${r ? r.points : -5}"><span class="help">ติดลบ = ตัดคะแนน, บวก = เพิ่มคะแนน</span></div>
          <div class="field"><label>หมายเหตุ</label><input class="input" name="note" value="${esc(r ? r.note || '' : '')}" placeholder="เช่น ทำทัณฑ์บน"></div>
          <label class="full" style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" name="restore" ${r && r.restore ? 'checked' : ''}> เป็นกิจกรรมคืนคะแนน</label>
          <label class="full" style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" name="active" ${!r || r.active !== false ? 'checked' : ''}> ใช้งานอยู่ (เอาออก = ซ่อนจากหน้าบันทึก แต่บันทึกเก่ายังอยู่)</label></div>`,
        onSubmit: async (v) => {
          const obj = { name: v.name.trim().replace(/\s+/g, ' '), points: Number(v.points), restore: !!v.restore, active: !!v.active,
            category: v.category.trim() || null, code: v.code.trim() || null, level: v.level || null, note: v.note.trim() || null };
          if (r) await Store.update('rules', r.id, obj);
          else await Store.add('rules', { id: 'c' + Date.now().toString(36), sort: Math.max(0, ...D().behavior.rules.filter((x) => x.sort < 900).map((x) => x.sort || 0)) + 1, ...obj });
          toast('บันทึกตารางพฤติกรรมแล้ว'); App.render();
        } });
    },
  };

  /* ให้คำปรึกษา: ระบบเคสอยู่ใน counsel.js (window.CounselApp) */

  /* ================= ดูแลช่วยเหลือนักเรียน ================= */
  /* แบบสรุปการเยี่ยมบ้าน (school form, user 26 Nov 2026): items 2–18 ticked per student, counted per room */
  const FAMILY = { warm: 'ครอบครัวอบอุ่น', broken: 'ครอบครัวแตกแยก' };
  const VFLAGS = [['parents_dead', 4, 'บิดาและมารดาเสียชีวิต'], ['parent_dead', 5, 'บิดาหรือมารดาเสียชีวิต'], ['divorced', 6, 'บิดาและมารดาเลิกร้างกัน'], ['not_with_parents', 7, 'ไม่ได้อาศัยอยู่กับบิดาและมารดาของตนเอง'],
    ['study', 8, 'เสี่ยงหรือมีปัญหาเรื่องการเรียน'], ['health', 9, 'มีปัญหาด้านสุขภาพ'], ['drug', 10, 'เสี่ยงด้านการใช้สารเสพติด'], ['violence', 11, 'เสี่ยงด้านการใช้ความรุนแรง'], ['travel', 12, 'เสี่ยงด้านการเดินทางมาเรียน'],
    ['sex', 13, 'เสี่ยงด้านเพศ'], ['game', 14, 'เสี่ยงด้านการติดเกม'], ['risk_other', 15, 'เสี่ยงด้านอื่น ๆ'], ['economy', 16, 'มีปัญหาด้านเศรษฐกิจ'], ['problem_other', 17, 'มีปัญหาด้านอื่น ๆ'], ['urgent', 18, 'ต้องได้รับความช่วยเหลือเร่งด่วน']];
  const VFLAG = Object.fromEntries(VFLAGS.map(([k, , l]) => [k, l]));
  const VGROUPS = [['บิดา มารดา และที่อยู่อาศัย', ['parents_dead', 'parent_dead', 'divorced', 'not_with_parents']], ['ความเสี่ยง / ปัญหา', ['study', 'health', 'drug', 'violence', 'travel', 'sex', 'game', 'risk_other', 'economy', 'problem_other']], ['การช่วยเหลือ', ['urgent']]];
  // choices of the 6-step visit form (common OBEC home-visit form wording; Claude's choice, edit freely)
  const VISIT_DETAIL = {
    opts: {
      informantRel: ['บิดา', 'มารดา', 'ปู่ / ย่า / ตา / ยาย', 'ญาติ', 'ผู้ปกครองอื่น', 'นักเรียน'],
      income: ['ต่ำกว่า 5,000', '5,000 – 10,000', '10,001 – 20,000', '20,001 – 40,000', 'มากกว่า 40,000'],
      livesWith: ['บิดาและมารดา', 'บิดา', 'มารดา', 'ปู่ / ย่า / ตา / ยาย', 'ญาติ', 'ผู้อื่น / หอพัก'],
      relation: ['อบอุ่น', 'ปกติ', 'มีความขัดแย้ง', 'แยกกันอยู่'],
      houseType: ['บ้านเดี่ยว', 'ทาวน์เฮาส์ / ตึกแถว', 'บ้านเช่า / ห้องเช่า', 'หอพัก', 'บ้านญาติ', 'อื่น ๆ'],
      ownership: ['ของตนเอง', 'เช่า', 'อาศัยผู้อื่น', 'อื่น ๆ'],
      environment: ['ดี', 'พอใช้', 'ควรปรับปรุง'], clean: ['สะอาด', 'พอใช้', 'ควรปรับปรุง'],
      safety: ['ปลอดภัย', 'ค่อนข้างปลอดภัย', 'ไม่ปลอดภัย'], utilities: ['มีครบ', 'มีบางส่วน', 'ไม่มี'],
      studySpace: ['มีเป็นสัดส่วน', 'มีแต่ไม่เหมาะสม', 'ไม่มี'],
      travel: ['เดิน', 'จักรยาน', 'รถจักรยานยนต์', 'รถยนต์ส่วนตัว', 'รถรับส่งนักเรียน', 'รถโดยสารประจำทาง', 'อื่น ๆ'],
      homework: ['ทำสม่ำเสมอ', 'ทำบางครั้ง', 'ไม่ค่อยทำ'],
    },
    needs: ['ทุนการศึกษา', 'อุปกรณ์การเรียน', 'อาหาร', 'เครื่องแบบนักเรียน', 'ที่อยู่อาศัย', 'สุขภาพ', 'การเดินทาง', 'คำปรึกษา'],
    // labels in the order they print; keep = copied into the next visit's form
    labels: [['time', 'เวลา'], ['informant', 'ผู้ให้ข้อมูล'], ['informantRel', 'ความสัมพันธ์กับนักเรียน'], ['father', 'บิดา'], ['mother', 'มารดา'], ['guardian', 'ผู้ปกครอง'], ['guardianJob', 'อาชีพผู้ปกครอง'], ['members', 'สมาชิกในครอบครัว (คน)'], ['income', 'รายได้ครอบครัว (บาท / เดือน)'], ['livesWith', 'นักเรียนอาศัยอยู่กับ'], ['relation', 'ความสัมพันธ์ในครอบครัว'], ['expense', 'ภาระค่าใช้จ่าย'], ['needs', 'ความต้องการช่วยเหลือ'],
      ['houseType', 'ลักษณะที่อยู่อาศัย'], ['ownership', 'กรรมสิทธิ์'], ['environment', 'สภาพแวดล้อม'], ['clean', 'ความสะอาด'], ['safety', 'ความปลอดภัย'], ['utilities', 'น้ำประปาและไฟฟ้า'], ['studySpace', 'พื้นที่ทำการบ้าน'], ['houseNote', 'ที่อยู่อาศัย (เพิ่มเติม)'],
      ['distanceKm', 'ระยะทางบ้าน–โรงเรียน (กม.)'], ['travel', 'วิธีเดินทาง'], ['travelBy', 'ผู้รับผิดชอบการเดินทาง'], ['behaviorHome', 'พฤติกรรมเมื่ออยู่บ้าน'], ['freeTime', 'การใช้เวลาว่าง'], ['homework', 'การทำการบ้าน'], ['health', 'สุขภาพและความเป็นอยู่'], ['problems', 'ปัญหาและความต้องการช่วยเหลือ']],
    keep: ['father', 'mother', 'guardian', 'guardianJob', 'members', 'income', 'livesWith', 'relation', 'houseType', 'ownership', 'utilities', 'travel', 'travelBy'],
  };
  // every d_* field of the form → one object (empty answers left out), checkbox d_needs → array
  function visitDetailOf(form) {
    const o = {};
    VISIT_DETAIL.labels.forEach(([k]) => {
      if (k === 'needs') { const n = [...form.querySelectorAll('[name=d_needs]:checked')].map((c) => c.value); if (n.length) o.needs = n; return; }
      const el = form.elements['d_' + k]; const v = el ? String(el.value || '').trim().slice(0, 1000) : '';
      if (v) o[k] = (k === 'members' || k === 'distanceKm') ? Number(v) : v;
    });
    return o;
  }
  const visitDetailRows = (x) => VISIT_DETAIL.labels.filter(([k]) => x.detail && x.detail[k] != null && x.detail[k] !== '').map(([k, l]) => [l, esc(Array.isArray(x.detail[k]) ? x.detail[k].join(', ') : String(x.detail[k]))]);
  // straight-line km from the pinned home to the school (1 decimal), null when either point is missing
  function homeKm(id) {
    const h = (D().care.homes || []).find((x) => x.studentId === id), sc = Store.s.schoolLoc;
    if (!h || !sc) return null;
    const R = 6371, r = (x) => x * Math.PI / 180, dLa = r(sc.lat - h.lat), dLo = r(sc.lng - h.lng);
    const a = Math.sin(dLa / 2) ** 2 + Math.cos(r(h.lat)) * Math.cos(r(sc.lat)) * Math.sin(dLo / 2) ** 2;
    return Math.round(2 * R * Math.asin(Math.sqrt(a)) * 10) / 10;
  }
  const ROOM_Q = [['uses', '19. ท่านนำข้อมูลการเยี่ยมบ้านนี้ไปใช้ประโยชน์อย่างไรบ้าง'], ['parentCare', '20. ผู้ปกครองได้แสดงความห่วงใยที่มีต่อนักเรียนอย่างไรบ้าง'], ['obstacles', '21. ปัญหา / อุปสรรค ในการเยี่ยมบ้านนักเรียน'], ['suggestions', '22. ความคิดเห็นและข้อเสนอแนะในการเยี่ยมบ้านนักเรียน']];
  const visitTags = (x) => [x.family && `<span class="badge ${x.family === 'broken' ? 'b-warning' : 'b-success'}">${FAMILY[x.family]}</span>`,
    ...(x.flags || []).map((k) => `<span class="badge ${k === 'urgent' ? 'b-danger' : 'b-neutral'}">${esc(VFLAG[k] || k)}${k === 'risk_other' && x.otherRisk ? ': ' + esc(x.otherRisk) : k === 'problem_other' && x.otherProblem ? ': ' + esc(x.otherProblem) : ''}</span>`)].filter(Boolean).join(' ');
  const HSYMS = ['ปวดศีรษะ', 'ไข้', 'ปวดท้อง', 'ปวดประจำเดือน', 'เป็นลม/หน้ามืด', 'บาดแผล/อุบัติเหตุ', 'ผื่นแพ้', 'หอบหืด', 'คลื่นไส้/อาเจียน'];
  const care = {
    id: 'care', name: 'ดูแลช่วยเหลือนักเรียน', short: 'ดูแลช่วยเหลือ', icon: 'hand-heart', rule: 'rule',
    c: () => D().care,
    latestScreen(sid) { return of(this.c().screenings, sid).slice().sort(byDate)[0]; },
    latestVisit(sid) { return of(this.c().visits, sid).slice().sort(byDate)[0]; },
    summary(sid) {
      const s = this.latestScreen(sid), v = this.latestVisit(sid);
      return { big: s ? `<span class="badge ${UI.SCREEN[s.result][1]}" style="height:30px;font-size:16px;padding:0 14px">${UI.SCREEN[s.result][0]}</span>` :'<span class="muted" style="font-size:18px">ยังไม่คัดกรอง</span>', label: 'ผลคัดกรองล่าสุด', badge: '',
        rows: [['คัดกรอง', s ? `${esc(s.tool)} · ${fmtDate(s.at)}` : '—'], ['เยี่ยมบ้านล่าสุด', v ? fmtDate(v.at) : '—']] };
    },
    events(sid) {
      const f = (x) => !sid || x.studentId === sid;
      const ev = [];
      this.c().screenings.filter(f).forEach((x) => ev.push({ app: 'care', at: x.at, studentId: x.studentId, by: x.by, dot: 'care', ic: 'clipboard-check', title: `คัดกรอง ${esc(x.tool)} · ${screenBadge(x.result)}`, note: x.note }));
      this.c().visits.filter(f).forEach((x) => ev.push({ app: 'care', at: x.at, studentId: x.studentId, by: x.by, dot: 'care', ic: 'house', title: 'เยี่ยมบ้าน', note: x.note }));
      this.c().referrals.filter(f).forEach((x) => ev.push({ app: 'care', at: x.at, studentId: x.studentId, by: '', dot: 'care', ic: 'share-2', title: `ส่งต่อ${x.type === 'internal' ? 'ภายใน' : 'ภายนอก'} → ${esc(x.to)}`, note: x.note }));
      (this.c().health || []).filter(f).forEach((x) => ev.push({ app: 'care', at: x.date + 'T10:00:00', studentId: x.studentId, by: x.by, dot: 'care', ic: 'thermometer', title: `บันทึกสุขภาพ · ${esc(x.symptom)}${x.referred ? ' <span class="badge b-warning">ส่งต่อ</span>' : ''}`, note: [x.detail, x.action && 'การดูแล: ' + x.action].filter(Boolean).join(' · ') }));
      return ev;
    },
    report(kind, id) {
      const c = this.c(), RES = { normal: 'ปกติ', risk: 'เสี่ยง', problem: 'มีปัญหา' };
      if (kind === 'health') { const x = (c.health || []).find((y) => y.id === id); return x && { title: 'รายงานบันทึกสุขภาพนักเรียน', secret: true, studentId: x.studentId, by: x.by,
        rows: [['วันที่', fmtDate(x.date)], ['อาการ', esc(x.symptom)], ['รายละเอียด', esc(x.detail)], ['การดูแล', esc(x.action)], ['ส่งต่อ', x.referred ? 'ส่งต่อ' : 'ไม่ได้ส่งต่อ'], ['ผู้บันทึก', esc(x.by)]] }; }
      if (kind === 'screen') { const x = c.screenings.find((y) => y.id === id); return x && { title: 'รายงานผลการคัดกรองนักเรียน', secret: true, studentId: x.studentId, by: x.by,
        rows: [['วันที่', fmtDate(x.at)], ['เครื่องมือ', esc(x.tool)], ['ผลการคัดกรอง', esc(RES[x.result] || x.result)], ['หมายเหตุ', esc(x.note)], ['ผู้ประเมิน', esc(x.by)]] }; }
      if (kind === 'visit') { const x = c.visits.find((y) => y.id === id); return x && { title: 'รายงานการเยี่ยมบ้านนักเรียน', secret: true, studentId: x.studentId, by: x.by,
        rows: [['วันที่', fmtDate(x.at)], ['ผู้เยี่ยม', esc(x.by)], ['สภาพครอบครัว', esc(FAMILY[x.family] || '')], ['สภาพ / ความเสี่ยงที่พบ', (x.flags || []).map((k) => esc(VFLAG[k] || k) + (k === 'risk_other' && x.otherRisk ? ': ' + esc(x.otherRisk) : k === 'problem_other' && x.otherProblem ? ': ' + esc(x.otherProblem) : '')).join('<br>')], ...visitDetailRows(x), ['สรุปผลการเยี่ยม', esc(x.note)], ['รูปถ่าย', [x.photo, ...(x.photos || [])].filter(Boolean).map((p) => UI.picImg('visit-photos', p, 'alt="รูปเยี่ยมบ้าน" style="max-width:260px;max-height:200px;margin:0 6px 6px 0"')).join('')]] }; }
      if (kind === 'referral') { const x = c.referrals.find((y) => y.id === id); return x && { title: 'แบบส่งต่อนักเรียน', secret: true, studentId: x.studentId,
        rows: [['วันที่', fmtDate(x.at)], ['ประเภท', x.type === 'internal' ? 'ส่งต่อภายใน' : 'ส่งต่อภายนอก'], ['ส่งต่อไปยัง', esc(x.to)], ['เหตุผล / ข้อมูลที่ส่งต่อ', esc(x.note)]],
        signs: [['', 'ผู้ส่งต่อ'], [(Store.student(x.studentId) || {}).advisor, 'ครูที่ปรึกษา'], ['', 'ผู้รับการส่งต่อ']] }; }
      return null;
    },
    tables(sid, flt = {}) {
      const inGrade = (x) => { const s = Store.student(x.studentId) || {}; return (!flt.grade || String(s.grade) === String(flt.grade)) && (!flt.grade || !flt.room || String(s.room) === String(flt.room)); };
      const inDate = (d) => { d = String(d || '').slice(0, 10); return (!flt.from || d >= flt.from) && (!flt.to || d <= flt.to); };
      const f = (x) => (!sid || x.studentId === sid) && inGrade(x) && (x.date !== undefined ? inDate(x.date) : x.at !== undefined ? inDate(x.at) : true);
      const st = !sid;
      // result = only each student's latest screening with that result (what the care cards count)
      const sc = this.c().screenings.filter(f).filter((x) => !flt.result || (x.result === flt.result && this.latestScreen(x.studentId) === x)).sort(byDate), vi = this.c().visits.filter(f).sort(byDate), ne = this.c().needs.filter(f), rf = this.c().referrals.filter(f).sort(byDate);
      const hl = (this.c().health || []).filter(f).sort((p, q) => (p.date < q.date ? 1 : p.date > q.date ? -1 : 0));
      const canDel = (x) => Store.isAdmin() || x.byUser === Store.user().id;
      this._n = { health: hl.length, screen: sc.length, visit: vi.length, needs: ne.length, referral: rf.length };
      return {
        health: hl.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>${st ? '<th>นักเรียน</th>' : ''}<th>วันที่</th><th>อาการ</th><th>รายละเอียด</th><th>การดูแล</th><th>ส่งต่อ</th><th>ผู้บันทึก</th><th></th></tr></thead><tbody>${hl.slice(0, LIMIT).map((x) => `<tr>${st ? `<td>${sLink(x.studentId)}</td>` : ''}<td>${fmtDate(x.date)}</td><td>${esc(x.symptom)}</td><td class="muted">${esc(x.detail) || '—'}</td><td>${esc(x.action) || '—'}</td><td>${x.referred ? '<span class="badge b-warning">ส่งต่อ</span>' : '—'}</td><td>${esc(x.by)}</td><td style="white-space:nowrap">${reportBtn('care', 'health', x.id)}${canDel(x) ? `<button class="icon-btn" title="ลบ" data-action="care-health-del" data-id="${esc(x.id)}">${icon('trash-2', 'i16')}</button>` : ''}</td></tr>`).join('')}</tbody></table></div>${more(hl.length, 'รายการ')}` : empty('ยังไม่มีบันทึกสุขภาพ', 'thermometer'),
        screen: sc.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>${st ? '<th>นักเรียน</th>' : ''}<th>วันที่</th><th>เครื่องมือ</th><th>ผล</th><th>ผู้ประเมิน</th><th>หมายเหตุ</th><th class="no-print"></th></tr></thead><tbody>${sc.slice(0, LIMIT).map((x) => `<tr>${st ? `<td>${sLink(x.studentId)}</td>` : ''}<td>${fmtDate(x.at)}</td><td>${esc(x.tool)}</td><td>${screenBadge(x.result)}</td><td>${esc(x.by)}</td>${x.noteCut ? `<td class="muted" data-snote="${esc(x.id)}">กำลังโหลด…</td>` : `<td class="muted">${esc(x.note) || '—'}</td>`}<td class="no-print">${reportBtn('care', 'screen', x.id)}</td></tr>`).join('')}</tbody></table></div>${more(sc.length, 'รายการ')}` : empty('ยังไม่มีผลคัดกรอง', 'clipboard-check'),
        visit: vi.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>${st ? '<th>นักเรียน</th>' : ''}<th>วันที่</th><th>ผู้เยี่ยม</th><th>สภาพครอบครัว / ความเสี่ยง</th><th>บันทึก</th><th>รูป</th><th class="no-print"></th></tr></thead><tbody>${vi.slice(0, LIMIT).map((x) => `<tr>${st ? `<td>${sLink(x.studentId)}</td>` : ''}<td>${fmtDate(x.at)}</td><td>${esc(x.by)}</td><td><div class="chips">${visitTags(x) || '<span class="muted">—</span>'}</div></td><td>${esc(x.note)}</td><td>${x.photo ? UI.picImg('visit-photos', x.photo, 'alt="รูปเยี่ยมบ้าน" style="width:56px;height:42px;object-fit:cover;border-radius:4px"') + ((x.photos || []).length ? ` <span class="muted small">+${x.photos.length}</span>` : '') : '<span class="muted">—</span>'}</td><td class="no-print">${reportBtn('care', 'visit', x.id)}</td></tr>`).join('')}</tbody></table></div>${more(vi.length, 'รายการ')}` : empty('ยังไม่มีบันทึกเยี่ยมบ้าน', 'house'),
        needs: ne.length ? `<div class="list">${ne.map((x) => `<div class="list-row"><span class="badge ${x.kind === 'สุขภาพ' ? 'b-info' : 'b-warning'}">${esc(x.kind)}</span><div class="grow">${st ? `<div class="t">${sLink(x.studentId)}</div>` : ''}<div>${esc(x.text)}</div></div></div>`).join('')}</div>` : empty('ไม่มีข้อมูลความต้องการพิเศษ / สุขภาพ', 'heart-pulse'),
        referral: rf.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>${st ? '<th>นักเรียน</th>' : ''}<th>วันที่</th><th>ประเภท</th><th>ส่งต่อไปยัง</th><th>เหตุผล</th><th class="no-print"></th></tr></thead><tbody>${rf.slice(0, LIMIT).map((x) => `<tr>${st ? `<td>${sLink(x.studentId)}</td>` : ''}<td>${fmtDate(x.at)}</td><td>${x.type === 'internal' ? '<span class="badge b-info">ภายใน</span>' : '<span class="badge b-warning">ภายนอก</span>'}</td><td>${esc(x.to)}</td><td>${esc(x.note)}</td><td class="no-print">${reportBtn('care', 'referral', x.id)}</td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มีการส่งต่อ', 'share-2'),
      };
    },
    dashHtml() {
      const C = window.Charts, st = Store.myStudents(), ids = new Set(st.map((s) => s.id)), c = this.c();
      const scr = C.byGrade(st, (l) => { const v = { normal: 0, risk: 0, problem: 0, none: 0 }; l.forEach((s) => { const x = this.latestScreen(s.id); v[x && v[x.result] !== undefined ? x.result : 'none']++; }); return { v }; });
      const vis = C.byGrade(st, (l) => ({ a: l.filter((s) => this.latestVisit(s.id)).length, b: l.length }));
      const done = vis.reduce((a, x) => a + x.a, 0);
      const health = (c.health || []).filter((x) => ids.has(x.studentId)), ref = c.referrals.filter((x) => ids.has(x.studentId));
      const d90 = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
      return C.dash('สรุปภาพรวม', `${esc(Store.readsAll() ? 'นักเรียนทั้งโรงเรียน' : Store.myScopeText() || 'นักเรียนในความดูแล')} · ${st.length.toLocaleString()} คน`, [
        C.chartCard('ผลคัดกรองล่าสุด', 'นับผลล่าสุดของแต่ละคน', C.stack(scr, [{ k: 'normal', l: 'ปกติ', c: 'var(--green-600)' }, { k: 'risk', l: 'เสี่ยง', c: 'var(--amber-500)' }, { k: 'problem', l: 'มีปัญหา', c: 'var(--red-700)' }, { k: 'none', l: 'ยังไม่คัดกรอง', c: 'var(--ink-200)' }]), '#/apps/care?tab=screen'),
        C.chartCard('การเยี่ยมบ้าน', `เยี่ยมแล้ว ${done.toLocaleString()} จาก ${st.length.toLocaleString()} คน (${C.pct(done, st.length)}%)`, C.progressRows(vis), '#/apps/care?tab=visit'),
        C.chartCard('บันทึกสุขภาพ 8 สัปดาห์ล่าสุด', `จำนวนครั้งต่อสัปดาห์ · ส่งต่อ ${health.filter((x) => x.referred).length} ครั้ง (ทั้งหมด)`, C.weekly(health, (x) => x.date + 'T10:00:00', [{ k: 'ref', l: 'ส่งต่อ', c: 'var(--amber-500)', test: (x) => x.referred }, { k: 'n', l: 'ดูแลที่ห้องพยาบาล', c: 'var(--blue-600)' }], 'ครั้ง'), '#/apps/care?tab=health'),
        C.chartCard('อาการที่พบบ่อย', '90 วันล่าสุด · 8 อันดับแรก', C.hbars(C.topCounts(health.filter((x) => x.date >= d90).map((x) => x.symptom)), { unit: 'ครั้ง', color: 'var(--blue-600)', empty: 'ยังไม่มีบันทึกสุขภาพใน 90 วัน' }), '#/apps/care?tab=health'),
        C.chartCard('การส่งต่อ', 'ทั้งหมด แยกภายใน / ภายนอก', C.donut([{ l: 'ส่งต่อภายใน', c: 'var(--blue-600)', v: ref.filter((r) => r.type === 'internal').length }, { l: 'ส่งต่อภายนอก', c: 'var(--amber-500)', v: ref.filter((r) => r.type !== 'internal').length }], { center: 'ครั้ง', unit: 'ครั้ง' }), '#/apps/care?tab=referral'),
      ]);
    },
    studentTab(sid) {
      const t = this.tables(sid);
      const btn = (a, l) => `<button class="btn secondary sm" data-action="${a}" data-student="${sid}">${icon('plus', 'i16')}${l}</button>`;
      return `<div class="card-body no-print" style="border-bottom:1px solid var(--ink-200)"><div class="actions">${btn('care-screen', 'คัดกรอง')}${btn('care-visit', 'เยี่ยมบ้าน')}${btn('care-health', 'บันทึกสุขภาพ')}${btn('care-need', 'ความต้องการพิเศษ')}${btn('care-referral', 'ส่งต่อ')}</div></div>
        <div class="card-body"><h4 style="font-size:15px;margin-bottom:6px">ผลคัดกรอง</h4></div>${t.screen}
        <div class="card-body"><h4 style="font-size:15px">เยี่ยมบ้าน</h4></div>${t.visit}
        <div class="card-body"><h4 style="font-size:15px">บันทึกสุขภาพ</h4></div>${t.health}
        <div class="card-body"><h4 style="font-size:15px">ความต้องการพิเศษ / สุขภาพ</h4></div>${t.needs}
        <div class="card-body"><h4 style="font-size:15px">การส่งต่อ</h4></div>${t.referral}`;
    },
    async save(kind, sid, obj, msg) {
      const id = parseMyStudent(sid);
      if (!id) { toast('ไม่พบรหัสนักเรียน หรือไม่ได้อยู่ในห้อง/ระดับชั้นที่คุณดูแล'); return false; }
      await Store.add(kind, { studentId: id, ...obj });
      toast(msg + ' · ' + fullName(Store.student(id))); App.render();
    },
    openScreen(sid) {
      dialog({ title: 'บันทึกผลคัดกรอง', body: `<div class="form-grid">${studentField('student', sid, true)}
        <div class="field"><label>เครื่องมือ</label><select class="select" name="tool"><option>SDQ</option><option>EQ</option><option>แบบประเมินความเครียด (ST-5)</option><option>แบบคัดกรองโรงเรียน</option></select></div>
        <div class="field"><label>วันที่ประเมิน</label><input class="input" type="date" name="at" value="${localInput().slice(0, 10)}"></div>
        <div class="field full"><label>ผลการคัดกรอง <span class="req">*</span></label><div class="radio-row"><label><input type="radio" name="result" value="normal" checked> ปกติ</label><label><input type="radio" name="result" value="risk"> เสี่ยง</label><label><input type="radio" name="result" value="problem"> มีปัญหา</label></div></div>
        <div class="field full"><label>หมายเหตุ</label><textarea class="textarea" name="note"></textarea></div></div>`,
        onSubmit: (v) => this.save('screenings', v.student, { at: new Date(v.at + 'T13:00').toISOString(), tool: v.tool, result: v.result, by: Store.user().name, note: v.note.trim() }, 'บันทึกผลคัดกรองแล้ว') });
    },
    // บันทึกเยี่ยมบ้าน 6 ขั้น (user, 11 Dec 2026, video 777.mp4): answers of steps 1–4 in visits.detail (jsonb), several photos;
    // step 5 keeps family + the ticks the school summary (items 2–18) counts
    openVisit(sid, prev) {
      const VD = VISIT_DETAIL, sel = (k) => `<select class="select" name="d_${k}"><option value="">- เลือก -</option>${VD.opts[k].map((o) => `<option>${esc(o)}</option>`).join('')}</select>`;
      const txt = (k, l, ph = '') => `<div class="field"><label>${l}</label><input class="input" name="d_${k}" maxlength="200" placeholder="${esc(ph)}"></div>`;
      const ta = (k, l, ph = '') => `<div class="field full"><label>${l}</label><textarea class="textarea" name="d_${k}" maxlength="1000" style="min-height:64px" placeholder="${esc(ph)}"></textarea></div>`;
      const pick = (k, l) => `<div class="field"><label>${l}</label>${sel(k)}</div>`;
      const STEPS = ['ข้อมูลทั่วไป', 'ครอบครัว', 'ที่อยู่อาศัย', 'การเดินทาง / พฤติกรรม', 'สรุปผล', 'รูปภาพ'];
      const now = new Date(Date.now() + 7 * 3600e3).toISOString().slice(11, 16);
      const body = `<div class="vw-steps" role="tablist">${STEPS.map((l, i) => `<button type="button" class="vw-step" role="tab" data-go="${i}"><b>${i + 1}</b><span>${l}</span></button>`).join('')}</div>
        <section class="form-grid vw-sec" data-sec="0">${studentField('student', sid, true)}
          <div class="field"><label>วันที่เยี่ยมบ้าน <span class="req">*</span></label><input class="input" type="date" name="at" required value="${localInput().slice(0, 10)}"></div>
          <div class="field"><label>เวลา</label><input class="input" type="time" name="d_time" value="${now}"></div>
          <div class="field"><label>ครูผู้เยี่ยมบ้าน</label><input class="input" value="${esc(Store.user().name)}" disabled></div>
          ${txt('informant', 'ชื่อผู้ให้ข้อมูล')}${pick('informantRel', 'ความสัมพันธ์กับนักเรียน')}</section>
        <section class="form-grid vw-sec" data-sec="1" hidden>
          ${txt('father', 'ชื่อบิดา')}${txt('mother', 'ชื่อมารดา')}${txt('guardian', 'ชื่อผู้ปกครอง')}${txt('guardianJob', 'อาชีพผู้ปกครอง')}
          <div class="field"><label>จำนวนสมาชิกในครอบครัว (คน)</label><input class="input" type="number" name="d_members" min="1" max="30" inputmode="numeric"></div>
          ${pick('income', 'รายได้ครอบครัวโดยประมาณ (บาท / เดือน)')}${pick('livesWith', 'นักเรียนอาศัยอยู่กับ')}${pick('relation', 'ความสัมพันธ์ภายในครอบครัว')}
          ${txt('expense', 'ภาระค่าใช้จ่าย', 'เช่น หนี้สิน ค่าเช่า ผู้ป่วยในบ้าน')}
          <div class="field full"><label>สภาพครอบครัว (สรุปข้อ 2–3) <span class="req">*</span></label><div class="radio-row">${Object.entries(FAMILY).map(([k, l]) => `<label><input type="radio" name="family" value="${k}" required> ${l}</label>`).join('')}</div></div>
          <div class="field full"><label>ความต้องการช่วยเหลือ <span class="muted small">(ติ๊กได้หลายข้อ)</span></label><div class="vf-grid">${VD.needs.map((n) => `<label class="check"><input type="checkbox" name="d_needs" value="${esc(n)}"> ${esc(n)}</label>`).join('')}</div></div></section>
        <section class="form-grid vw-sec" data-sec="2" hidden>
          ${pick('houseType', 'ลักษณะที่อยู่อาศัย')}${pick('ownership', 'กรรมสิทธิ์ที่อยู่อาศัย')}${pick('environment', 'สภาพแวดล้อม')}
          ${pick('clean', 'ความสะอาด')}${pick('safety', 'ความปลอดภัย')}${pick('utilities', 'น้ำประปาและไฟฟ้า')}${pick('studySpace', 'พื้นที่พักผ่อนและทำการบ้าน')}
          ${ta('houseNote', 'รายละเอียดเพิ่มเติม')}</section>
        <section class="form-grid vw-sec" data-sec="3" hidden>
          <div class="field"><label>ระยะทางบ้าน–โรงเรียน (กม.)</label><input class="input" type="number" name="d_distanceKm" min="0" max="500" step="0.1" inputmode="decimal"><div class="muted small" data-vw-dist></div></div>
          ${pick('travel', 'วิธีเดินทางมาโรงเรียน')}${txt('travelBy', 'ผู้รับผิดชอบการเดินทาง', 'เช่น บิดาขับรถมาส่ง')}
          ${txt('behaviorHome', 'พฤติกรรมเมื่ออยู่บ้าน')}${txt('freeTime', 'การใช้เวลาว่าง')}${pick('homework', 'การทำการบ้าน')}
          ${ta('health', 'สุขภาพและความเป็นอยู่')}${ta('problems', 'ปัญหาและความต้องการช่วยเหลือ')}</section>
        <section class="form-grid vw-sec" data-sec="4" hidden>
          ${VGROUPS.map(([g, keys]) => `<div class="field full"><label>${g} <span class="muted small">(ติ๊กทุกข้อที่พบ)</span></label><div class="vf-grid">${keys.map((k) => `<label class="check"><input type="checkbox" name="vf" value="${k}"> ${esc(VFLAG[k])}</label>`).join('')}</div></div>`).join('')}
          <div class="field"><label>เสี่ยงด้านอื่น ๆ (ระบุ)</label><input class="input" name="otherRisk" maxlength="300"></div>
          <div class="field"><label>ปัญหาด้านอื่น ๆ (ระบุ)</label><input class="input" name="otherProblem" maxlength="300"></div>
          <div class="field full"><label>สรุปผลการเยี่ยมบ้าน <span class="req">*</span></label><textarea class="textarea" name="note" required maxlength="3000" placeholder="สิ่งที่พบ ความเป็นอยู่ ผู้ปกครองที่พบ ข้อเสนอแนะ"></textarea></div></section>
        <section class="form-grid vw-sec" data-sec="5" hidden>
          <div class="field full"><label>รูปภาพ / หลักฐาน (ไม่เกิน 10 รูป)</label><input class="input" type="file" name="photoFiles" accept="image/*" multiple style="padding-top:6px">
            <div class="vw-thumbs" data-vw-thumbs></div><div class="muted small">รูปย่อให้เล็กลงก่อนส่ง และเก็บสำเนาลง Google Drive ของโรงเรียน</div></div></section>
`;
      // back / next sit in the fixed footer (always visible), save works from any step
      const footer = `<button type="button" class="btn ghost" data-close>ยกเลิก</button><span class="vw-nav"><button type="button" class="btn ghost" data-vw="prev">${icon('chevron-left', 'i16')}ก่อนหน้า</button><button type="button" class="btn blue" data-vw="next">ถัดไป${icon('chevron-right', 'i16')}</button></span><button type="submit" class="btn green">บันทึกเยี่ยมบ้าน</button>`;
      const d = dialog({ title: 'บันทึกการเยี่ยมบ้าน', size: 'lg', submitLabel: 'บันทึกเยี่ยมบ้าน', body, footer, // its step buttons say ก่อนหน้า / ถัดไป so they are not mixed up with ย้อนกลับ (undo)
        onSubmit: (v, form) => {
          const id = parseMyStudent(v.student);
          if (!id) { toast('ไม่พบรหัสนักเรียน หรือไม่ได้อยู่ในห้อง/ระดับชั้นที่คุณดูแล'); return false; }
          const files = [...form.photoFiles.files].slice(0, 10);
          const flags = [...form.querySelectorAll('input[name=vf]:checked')].map((i) => i.value);
          if (v.otherRisk.trim() && !flags.includes('risk_other')) flags.push('risk_other');
          if (v.otherProblem.trim() && !flags.includes('problem_other')) flags.push('problem_other');
          const detail = visitDetailOf(form);
          // shrink → private bucket visit-photos one by one (the row keeps only the paths) → copy each to Google Drive
          return files.reduce((p, f) => p.then((acc) => UI.shrinkImage(f, 1024, 0.75).then((b) => Store.uploadVisitPhoto(id, b)).then((path) => [...acc, path])), Promise.resolve([]))
            .then((paths) => Promise.resolve(this.save('visits', id, { at: new Date(v.at + 'T' + (detail.time || '15:00') + ':00+07:00').toISOString(), by: Store.user().name, note: v.note.trim(),
              photo: paths[0] || '', photos: paths.slice(1), family: v.family, flags, otherRisk: v.otherRisk.trim(), otherProblem: v.otherProblem.trim(), detail }, 'บันทึกเยี่ยมบ้านแล้ว'))
              .then((r) => { if (r !== false) paths.forEach((x) => Store.driveSync('visit-photos', x)); return r; }));
        } });
      const form = d.form;
      let cur = 0;
      const secs = [...form.querySelectorAll('.vw-sec')], tabs = [...form.querySelectorAll('.vw-step')];
      const show = (n) => {
        cur = Math.max(0, Math.min(secs.length - 1, n));
        secs.forEach((x, i) => { x.hidden = i !== cur; });
        tabs.forEach((t, i) => { t.classList.toggle('on', i === cur); t.classList.toggle('done', i < cur); t.setAttribute('aria-selected', i === cur ? 'true' : 'false'); });
        form.querySelector('[data-vw=prev]').disabled = cur === 0; form.querySelector('[data-vw=next]').hidden = cur === secs.length - 1;
        const b = form.querySelector('.dialog-body'); if (b) b.scrollTop = 0;
      };
      tabs.forEach((t) => t.addEventListener('click', () => show(Number(t.dataset.go))));
      form.querySelector('[data-vw=prev]').addEventListener('click', () => show(cur - 1));
      form.querySelector('[data-vw=next]').addEventListener('click', () => show(cur + 1));
      // a required field on a hidden step: open that step so the browser can point at it
      form.addEventListener('invalid', (e) => { const sec = e.target.closest('.vw-sec'); if (sec && sec.hidden) show(Number(sec.dataset.sec)); }, true);
      // prefill from the student's latest visit (family data rarely changes), then from the registry; never over what was typed
      const fill = () => {
        const id = parseMyStudent(form.student.value); if (!id) return;
        const s = Store.student(id) || {}, last = prev || of(this.c().visits, id).sort(byDate).find((x) => x.detail) || {};
        const old = last.detail || {}, base = { father: s.father, mother: s.mother, guardian: s.guardian };
        VD.keep.forEach((k) => { const el = form.elements['d_' + k]; if (el && !el.value && (old[k] || base[k])) el.value = old[k] || base[k]; });
        if (Array.isArray(old.needs)) form.querySelectorAll('[name=d_needs]').forEach((c) => { if (old.needs.includes(c.value)) c.checked = true; });
        const km = homeKm(id), box = form.querySelector('[data-vw-dist]');
        if (km != null) { box.textContent = `ระยะทางเส้นตรงจากพิกัดบ้าน (โดยประมาณ) ${km} กม.`; if (!form.d_distanceKm.value) form.d_distanceKm.value = km; } else box.textContent = 'ยังไม่มีพิกัดบ้าน หรือยังไม่ได้ตั้งตำแหน่งโรงเรียน · กรอกเองได้';
      };
      form.student.addEventListener('change', fill); fill();
      const thumbs = form.querySelector('[data-vw-thumbs]');
      form.photoFiles.addEventListener('change', () => {
        const fs = [...form.photoFiles.files];
        if (fs.length > 10) toast('เลือกได้ไม่เกิน 10 รูป · ใช้ 10 รูปแรก');
        thumbs.innerHTML = fs.slice(0, 10).map((f) => `<img alt="" src="${esc(URL.createObjectURL(f))}">`).join('');
      });
      show(0);
    },
    openHealth(sid) {
      dialog({ title: 'บันทึกสุขภาพ', body: `<div class="form-grid">${studentField('student', sid, true)}
        <div class="field"><label>วันที่</label><input class="input" type="date" name="date" value="${localInput().slice(0, 10)}"></div>
        <div class="field"><label>อาการ <span class="req">*</span></label><input class="input" name="symptom" list="dl-hsym" required placeholder="เลือกหรือพิมพ์อาการ"><datalist id="dl-hsym">${HSYMS.map((s) => `<option value="${s}"></option>`).join('')}</datalist></div>
        <div class="field full"><label>รายละเอียด</label><textarea class="textarea" name="detail" placeholder="อาการ เวลา สิ่งที่สังเกต"></textarea></div>
        <div class="field full"><label>การดูแลที่ให้</label><textarea class="textarea" name="action" style="min-height:64px" placeholder="เช่น ให้ยา พักห้องพยาบาล โทรแจ้งผู้ปกครอง"></textarea></div>
        <label class="full" style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" name="referred"> ส่งต่อโรงพยาบาล / ผู้ปกครองรับกลับ</label></div>`,
        onSubmit: (v) => this.save('health', v.student, { date: v.date || localInput().slice(0, 10), symptom: v.symptom.trim(), referred: !!v.referred, detail: v.detail.trim(), action: v.action.trim() }, 'บันทึกสุขภาพแล้ว') });
    },
    openNeed(sid) {
      dialog({ title: 'ข้อมูลความต้องการพิเศษ / สุขภาพ', body: `<div class="form-grid">${studentField('student', sid, true)}
        <div class="field full"><label>ประเภท</label><select class="select" name="kind"><option>สุขภาพ</option><option>ความต้องการพิเศษ</option></select></div>
        <div class="field full"><label>รายละเอียด <span class="req">*</span></label><textarea class="textarea" name="text" required></textarea></div></div>`,
        onSubmit: (v) => this.save('needs', v.student, { kind: v.kind, text: v.text.trim() }, 'บันทึกข้อมูลแล้ว') });
    },
    openReferral(sid) {
      dialog({ title: 'บันทึกการส่งต่อ', body: `<div class="form-grid">${studentField('student', sid, true)}
        <div class="field"><label>ประเภท</label><select class="select" name="type"><option value="internal">ภายใน</option><option value="external">ภายนอก</option></select></div>
        <div class="field"><label>วันที่</label><input class="input" type="date" name="at" value="${localInput().slice(0, 10)}"></div>
        <div class="field full"><label>ส่งต่อไปยัง <span class="req">*</span></label><input class="input" name="to" required placeholder="เช่น งานแนะแนว, โรงพยาบาลคลองหลวง"></div>
        <div class="field full"><label>เหตุผล</label><textarea class="textarea" name="note"></textarea></div></div>`,
        onSubmit: (v) => this.save('referrals', v.student, { type: v.type, at: new Date(v.at + 'T11:00').toISOString(), to: v.to.trim(), note: v.note.trim() }, 'บันทึกการส่งต่อแล้ว') });
    },
    page(q) {
      const tab = q.tab || 'overview';
      const RES = { normal: 'ปกติ', risk: 'เสี่ยง', problem: 'มีปัญหา' };
      const flt = { grade: q.grade || '', room: q.grade && /^\d+$/.test(q.room || '') ? q.room : '', from: q.from || '', to: q.to || '', result: tab === 'screen' && RES[q.result] ? q.result : '' }, filtered = !!(flt.grade || flt.from || flt.to || flt.result);
      const t = this.tables(undefined, flt), n = this._n;
      const KINDS = [['screen', 'คัดกรอง'], ['visit', 'เยี่ยมบ้าน'], ['health', 'บันทึกสุขภาพ'], ['needs', 'ความต้องการพิเศษ / สุขภาพ'], ['referral', 'การส่งต่อ']];
      // all 5 record buttons on every tab (11 Dec 2026, user: one button whose name changed per tab looked odd)
      const ADD = [['care-screen', 'บันทึกผลคัดกรอง', 'primary', 'clipboard-check'], ['care-visit', 'บันทึกเยี่ยมบ้าน', 'blue', 'house'], ['care-health', 'บันทึกสุขภาพ', 'green', 'thermometer'], ['care-need', 'ความต้องการพิเศษ', 'amber', 'heart-handshake'], ['care-referral', 'บันทึกการส่งต่อ', 'accent', 'send']];
      const latest = Store.myStudents().map((s) => this.latestScreen(s.id)).filter(Boolean);
      const cnt = (r) => latest.filter((x) => x.result === r).length;
      const titles = { screen: 'ผลคัดกรองทั้งหมด', visit: 'บันทึกเยี่ยมบ้าน', health: 'บันทึกสุขภาพ', needs: 'ความต้องการพิเศษ / สุขภาพ', referral: 'การส่งต่อ' };
      return { title: this.name, actions: Store.readOnly() ? '' : ADD.map(([a, l, c, ic]) => `<button class="btn ${c}" data-action="${a}">${icon(ic)}${l}</button>`).join('') + (window.HomeMap ? HomeMap.topActions(tab === 'visit' && !filtered ? this.visitPick(q) : null) : ''),
        html: `<div class="grid g3">${[['smile', 'normal', 'green'], ['triangle-alert', 'risk', 'amber'], ['siren', 'problem', 'red']].map(([ic, r, tone]) => stat(ic, RES[r], cnt(r), 'คน', tone, 'ผลคัดกรองล่าสุด', '#/apps/care?tab=screen&result=' + r)).join('')}</div>` + this.dashHtml() + searchCard({ id: 'care', title: 'ค้นหาบันทึกดูแลช่วยเหลือ', hint: 'ความต้องการพิเศษไม่มีวันที่ — กรองได้เฉพาะระดับชั้น', typeLabel: 'ประเภทบันทึก', typeHtml: optList(KINDS, tab), q: flt }) +
          tabsBar([['overview', 'ภาพรวม'], ['screen', 'คัดกรอง'], ['visit', 'เยี่ยมบ้าน'], ['health', 'บันทึกสุขภาพ'], ['needs', 'ความต้องการพิเศษ / สุขภาพ'], ['referral', 'การส่งต่อ'], ['vreport', 'รายงานเยี่ยมบ้าน'], ['vgallery', 'คลังรูปภาพ'], ['survey', 'แบบประเมินออนไลน์']], tab, '#/apps/care') +
          (tab === 'vreport' && window.VisitReport ? VisitReport.html(q) : tab === 'vgallery' && window.VisitReport ? VisitReport.galleryHtml(q) : tab === 'survey' ? this.surveyHtml(q) : tab === 'visit' && !filtered ? this.roomSummaryHtml(q) + `<div class="card"><div class="card-head"><h3>${titles.visit}</h3></div>${t.visit}</div>` : tab === 'trash' ? trashView('care', 'บันทึกสุขภาพ') : (tab === 'overview' ? '' : `<div class="card"><div class="card-head"><h3>${flt.result ? 'ผลคัดกรองล่าสุด: ' + RES[flt.result] : titles[tab]}</h3>${filtered ? `<span class="muted small"><b>${(n[tab] || 0).toLocaleString()}</b> ${flt.result ? 'คน' : 'รายการ'}${[flt.grade && 'ม.' + esc(flt.grade) + (flt.room ? '/' + esc(flt.room) : ''), (flt.from || flt.to) && `${flt.from ? fmtDate(flt.from) : '…'} – ${flt.to ? fmtDate(flt.to) : '…'}`].filter(Boolean).map((x) => ' · ' + x).join('')} · <a href="#/apps/care?tab=${tab}">ล้างการค้นหา</a></span>` : ''}</div>${t[tab]}</div>`)),
        after: () => {
          bindSearch('care', (v) => hashOf('#/apps/care', { tab: v.type, grade: v.grade, from: v.from, to: v.to }));
          const sel = document.getElementById('vr-room');
          if (sel) sel.addEventListener('change', () => { location.hash = hashOf('#/apps/care', { tab: 'visit', vroom: sel.value }); });
          if (window.HomeMap) HomeMap.mount(document);
          if (tab === 'vreport' && window.VisitReport) VisitReport.bind(document, q);
          if (tab === 'vgallery' && window.VisitReport) VisitReport.bindGallery(document, q);
        } };
    },
    /* ---- สรุปการเยี่ยมบ้านประจำห้อง (แบบฟอร์มของโรงเรียน): items 1–18 counted from the registry and each student's latest visit this year ---- */
    visitYear() { return Number(Store.s.year); },
    flagLabel(k) { return VFLAG[k] || (k === 'urgent' ? 'ต้องช่วยเหลือเร่งด่วน' : k); },
    VD: VISIT_DETAIL, detailRows: (x) => visitDetailRows(x), familyLabel: (k) => FAMILY[k] || '',
    yearRange(year) {
      const t = Store.s.terms || {}, a = t['1/' + year], b = t['2/' + year];
      return [(a && a.start) || `${year - 544}-05-01`, (b && b.end) || `${year - 543}-04-30`];
    },
    summaryRooms() {
      // who sees which rooms: everyone who reads all grades sees every room; otherwise the rooms they may also answer for
      const all = new Map(); Store.activeStudents().forEach((s) => all.set(s.grade * 100 + s.room, [s.grade, s.room]));
      const own = new Set(this.surveyRooms().map(([g, r]) => g * 100 + r));
      return [...all.entries()].filter(([k]) => Store.readsAll() || own.has(k)).sort((a, b) => a[0] - b[0]).map(([k, v]) => ({ grade: v[0], room: v[1], edit: own.has(k) }));
    },
    roomCounts(grade, room, year) {
      const [from, to] = this.yearRange(year);
      const st = Store.activeStudents().filter((s) => Number(s.grade) === Number(grade) && Number(s.room) === Number(room));
      const latest = (sid) => of(this.c().visits, sid).filter((v) => { const d = String(v.at).slice(0, 10); return d >= from && d <= to; }).sort(byDate)[0];
      const rows = st.map((s) => ({ s, v: latest(s.id) }));
      const sex = (s) => (window.Pages && Pages.sexOf ? Pages.sexOf(s) : '');
      const n = { total: st.length, m: st.filter((s) => sex(s) === 'm').length, f: st.filter((s) => sex(s) === 'f').length, visited: rows.filter((x) => x.v).length, who: {} };
      const add = (k, s) => (n.who[k] = n.who[k] || []).push(s);
      rows.forEach(({ s, v }) => { if (!v) return; if (v.family) add(v.family, s); (v.flags || []).forEach((k) => add(k, s)); });
      return n;
    },
    visitPick(q, rooms = this.summaryRooms()) { return rooms.find((r) => `${r.grade}/${r.room}` === q.vroom) || rooms.find((r) => r.edit) || rooms[0]; },
    roomSummaryHtml(q) {
      const rooms = this.summaryRooms(), year = Number(q.year) || this.visitYear();
      if (!rooms.length) return '';
      const pick = this.visitPick(q, rooms);
      const n = this.roomCounts(pick.grade, pick.room, year), cnt = (k) => (n.who[k] || []).length;
      const names = (k) => (n.who[k] || []).length ? `<details><summary class="muted small">รายชื่อ</summary><div class="small">${n.who[k].map((s) => sLink(s.id)).join('<br>')}</div></details>` : '';
      const ans = (D().care.visitRooms || []).find((x) => x.year === year && x.grade === pick.grade && x.room === pick.room) || {};
      const row = (no, label, v, extra = '') => `<tr><td class="mono">${no}</td><td>${label}${extra}</td><td style="text-align:right"><b>${v}</b></td></tr>`;
      const roomOpts = rooms.map((r) => `<option value="${r.grade}/${r.room}" ${r === pick ? 'selected' : ''}>ม.${r.grade}/${r.room}</option>`).join('');
      return (window.HomeMap ? HomeMap.schoolHtml(q) + HomeMap.html(pick, q) : '') + `<div class="card" id="vr-card"><div class="card-head"><h3>สรุปการเยี่ยมบ้านนักเรียน ปีการศึกษา ${year}</h3>
          <div class="actions"><select class="select" id="vr-room" aria-label="เลือกห้อง" style="width:auto">${roomOpts}</select>
          <button class="btn ghost sm" data-action="care-room-print" data-room="${pick.grade}/${pick.room}" data-year="${year}">${icon('printer', 'i16')}พิมพ์</button>
          ${Store.readsAll() ? `<button class="btn ghost sm" data-action="care-room-csv" data-year="${year}">${icon('download', 'i16')}ทุกห้อง (CSV)</button>` : ''}</div></div>
        <div class="card-body"><div class="notice">${icon('info', 'i16')}<span>ข้อ 1 นับจากทะเบียน ข้อ 2–18 นับจากการเยี่ยมบ้านครั้งล่าสุดของนักเรียนแต่ละคนในปีการศึกษานี้ (ติ๊กในปุ่ม "เยี่ยมบ้าน") · เยี่ยมแล้ว <b>${n.visited}</b> จาก ${n.total} คน</span></div></div>
        <div class="tbl-wrap"><table class="tbl"><thead><tr><th>ข้อ</th><th>รายการ</th><th style="text-align:right">จำนวน (คน)</th></tr></thead><tbody>
          ${row('1', 'จำนวนนักเรียนทั้งหมด', n.total)}${row('1.1', 'นักเรียนชาย', n.m)}${row('1.2', 'นักเรียนหญิง', n.f)}
          ${row('2', 'สภาพครอบครัวมีความอบอุ่น', cnt('warm'), names('warm'))}${row('3', 'สภาพครอบครัวมีความแตกแยก', cnt('broken'), names('broken'))}
          ${VFLAGS.map(([k, no, l]) => row(no, l, cnt(k), names(k))).join('')}</tbody></table></div>
        <div class="card-body"><div class="actions" style="justify-content:space-between"><h4 style="font-size:15px;margin:0">ข้อ 19–22 (ครูที่ปรึกษาตอบห้องละครั้ง)</h4>
          ${pick.edit ? `<button class="btn secondary sm" data-action="care-room-edit" data-room="${pick.grade}/${pick.room}" data-year="${year}">${icon('pencil', 'i16')}${ans.id ? 'แก้ไขคำตอบ' : 'ตอบข้อ 19–22'}</button>` : ''}</div>
          ${ROOM_Q.map(([k, l]) => `<div style="margin-top:10px"><div class="small"><b>${l}</b></div><div style="white-space:pre-wrap">${esc(ans[k]) || '<span class="muted">ยังไม่ได้ตอบ</span>'}</div></div>`).join('')}
          ${ans.by ? `<div class="muted small" style="margin-top:8px">บันทึกโดย ${esc(ans.by)} · ${fmtDate(ans.updatedAt, true)}</div>` : ''}</div></div>`;
    },
    roomEdit(room, year) {
      const [g, r] = room.split('/').map(Number), y = Number(year);
      const ans = (D().care.visitRooms || []).find((x) => x.year === y && x.grade === g && x.room === r) || {};
      dialog({ title: `สรุปการเยี่ยมบ้าน ม.${g}/${r} · ข้อ 19–22`, body: `<div class="form-grid">${ROOM_Q.map(([k, l]) => `<div class="field full"><label>${l} <span class="req">*</span></label><textarea class="textarea" name="${k}" maxlength="3000" required placeholder="ตอบเป็นข้อ ๆ">${esc(ans[k] || '')}</textarea></div>`).join('')}</div>`,
        onSubmit: async (v) => { await Store.saveVisitRoom({ year: y, grade: g, room: r, uses: v.uses.trim(), parent_care: v.parentCare.trim(), obstacles: v.obstacles.trim(), suggestions: v.suggestions.trim() }); toast('บันทึกแล้ว'); App.render(); } });
    },
    roomReport(room, year) {
      const [g, r] = room.split('/').map(Number), y = Number(year), n = this.roomCounts(g, r, y), cnt = (k) => String((n.who[k] || []).length);
      const ans = (D().care.visitRooms || []).find((x) => x.year === y && x.grade === g && x.room === r) || {};
      Apps.showReport({ title: `สรุปการเยี่ยมบ้านนักเรียน ปีการศึกษา ${y} · ม.${g}/${r}`,
        rows: [['ระดับชั้น / ห้อง', `ม.${g}/${r}`], ['เยี่ยมแล้ว', `${n.visited} จาก ${n.total} คน`], ['1. จำนวนนักเรียนทั้งหมด', String(n.total)], ['1.1 นักเรียนชาย', String(n.m)], ['1.2 นักเรียนหญิง', String(n.f)],
          ['2. สภาพครอบครัวมีความอบอุ่น', cnt('warm')], ['3. สภาพครอบครัวมีความแตกแยก', cnt('broken')], ...VFLAGS.map(([k, no, l]) => [`${no}. ${l}`, cnt(k)]),
          ...ROOM_Q.map(([k, l]) => [l, esc(ans[k] || '')])],
        signs: [['', 'ครูที่ปรึกษา'], ['', 'หัวหน้าระดับ'], ['', 'ผู้รับรายงาน']] });
    },
    roomCSV(year) {
      const y = Number(year), head = ['ระดับชั้น', 'ห้อง', 'เยี่ยมแล้ว', '1 ทั้งหมด', '1.1 ชาย', '1.2 หญิง', '2 อบอุ่น', '3 แตกแยก', ...VFLAGS.map(([, no, l]) => `${no} ${l}`), ...ROOM_Q.map(([, l]) => l)];
      const out = this.summaryRooms().map(({ grade, room }) => { const n = this.roomCounts(grade, room, y), c = (k) => (n.who[k] || []).length;
        const ans = (D().care.visitRooms || []).find((x) => x.year === y && x.grade === grade && x.room === room) || {};
        return [grade, room, n.visited, n.total, n.m, n.f, c('warm'), c('broken'), ...VFLAGS.map(([k]) => c(k)), ...ROOM_Q.map(([k]) => ans[k] || '')]; });
      const cell = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
      UI.download(`สรุปการเยี่ยมบ้าน ${y}.csv`, [head, ...out].map((r) => r.map(cell).join(',')).join('\n'));
    },
    /* ---- แบบประเมินตนเองออนไลน์: ครูเปิดรอบให้ห้อง นักเรียนกรอกผ่าน survey.html (ไม่ต้องเข้าระบบ) ผลลงแท็บคัดกรองอัตโนมัติ ---- */
    surveyRooms() {
      const role = Store.user().role, all = new Map();
      Store.activeStudents().forEach((s) => all.set(s.grade * 100 + s.room, [s.grade, s.room]));
      const ok = ([g, r]) => Store.seesAll() || (role === 'grade_head' && Store.myGrades().includes(g)) || Store.myRooms().some((t) => Number(t.grade) === g && Number(t.room) === r);
      return [...all.values()].filter(ok).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    },
    surveyLink: (code) => location.origin + location.pathname.replace(/[^/]*$/, '') + 'survey.html?c=' + encodeURIComponent(code),
    surveyHtml(q) {
      const rooms = this.surveyRooms(), RES = { normal: 'ปกติ', risk: 'เสี่ยง', problem: 'มีปัญหา' };
      const rounds = (D().surveyRounds || []).slice().sort((a, b) => (a.opensAt < b.opensAt ? 1 : -1));
      const resp = D().surveyResponses || [];
      const open = (x) => !x.closed && new Date(x.closesAt) > new Date();
      const size = (x) => Store.activeStudents().filter((s) => s.grade === x.grade && s.room === x.room).length;
      const cur = rounds.find((x) => x.id === q.round) || rounds[0];
      const list = cur ? resp.filter((r) => r.roundId === cur.id).sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.score - a.score) : [];
      const badge = (r) => `<span class="badge ${r === 'problem' ? 'b-danger' : r === 'risk' ? 'b-warning' : 'b-success'}">${RES[r]}</span>`;
      return `<div class="card"><div class="card-head"><h3>เปิดแบบประเมินให้ห้อง</h3><span class="muted small">แบบประเมินตนเองด้านสุขภาวะ 12 ข้อ (ของโรงเรียนเอง ไม่ใช่ SDQ) · นักเรียนใช้รหัสนักเรียน + เลขบัตร 4 ตัวท้าย</span></div>
        ${rooms.length ? `<div class="card-body toolbar no-print"><select class="select" id="sv-room" aria-label="ห้อง">${rooms.map(([g, r]) => `<option value="${g}/${r}">ม.${g}/${r}</option>`).join('')}</select>
          <select class="select" id="sv-hours" aria-label="เปิดนาน"><option value="1">เปิด 1 ชั่วโมง</option><option value="2" selected>เปิด 2 ชั่วโมง</option><option value="24">เปิด 1 วัน</option><option value="72">เปิด 3 วัน</option></select>
          <button class="btn primary" data-action="survey-open">${icon('qr-code')}เปิดรอบใหม่</button></div>` : `<div class="card-body muted">เปิดได้เฉพาะครูที่ปรึกษา (ห้องตัวเอง) หัวหน้าระดับ (ระดับตัวเอง) ครูแนะแนว และผู้ดูแลระบบ</div>`}</div>
        <div class="card"><div class="card-head"><h3>รอบที่เปิด</h3><button class="btn ghost sm" data-action="survey-refresh">${icon('refresh-cw', 'i16')}โหลดผลล่าสุด</button></div>
        ${rounds.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>ห้อง</th><th>รหัส</th><th>เปิดถึง</th><th class="num">ตอบแล้ว</th><th>ผู้เปิด</th><th></th></tr></thead><tbody>
          ${rounds.slice(0, 50).map((x) => `<tr${cur && x.id === cur.id ? ' class="on"' : ''}><td>ม.${x.grade}/${x.room}</td><td class="mono">${esc(x.code)}</td><td>${fmtDate(x.closesAt, true)} ${open(x) ? '<span class="badge b-success">เปิดอยู่</span>' : '<span class="badge b-neutral">ปิดแล้ว</span>'}</td>
            <td class="num">${resp.filter((r) => r.roundId === x.id).length} / ${size(x)}</td><td>${esc(x.by)}</td>
            <td style="text-align:right;white-space:nowrap"><a class="btn ghost sm" href="#/apps/care?tab=survey&round=${esc(x.id)}">ดูผล</a>${open(x) ? `<button class="btn secondary sm" data-action="survey-qr" data-id="${esc(x.id)}">${icon('qr-code', 'i16')}QR / ลิงก์</button><button class="btn ghost sm" data-action="survey-close" data-id="${esc(x.id)}">ปิดรอบ</button>` : ''}</td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มีรอบแบบประเมิน', 'qr-code')}</div>
        ${cur ? `<div class="card" id="sv-result"><div class="card-head"><h3>ผล ม.${cur.grade}/${cur.room} · ${fmtDate(cur.opensAt)}</h3><span class="muted small">ตอบ ${list.length} / ${size(cur)} คน · ด่วน ${list.filter((r) => r.urgent).length} · อยากคุยกับครู ${list.filter((r) => r.wantsHelp).length}</span></div>
          ${list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>นักเรียน</th><th class="num">คะแนน</th><th>ผล</th><th>ต้องดูแล</th><th>ข้อความถึงครู</th></tr></thead><tbody>
          ${list.map((r) => `<tr><td>${sLink(r.studentId)}</td><td class="num">${r.score}/30</td><td>${badge(r.result)}</td><td>${r.urgent ? '<span class="badge b-danger">ด่วน: คิดทำร้ายตัวเอง</span> ' : ''}${r.wantsHelp ? '<span class="badge b-info">อยากคุยกับครู</span>' : r.urgent ? '' : '—'}</td><td class="small">${esc(r.message) || '—'}</td></tr>`).join('')}</tbody></table></div>` : empty('ยังไม่มีนักเรียนตอบ', 'inbox')}
          <div class="card-body muted small" style="border-top:1px solid var(--ink-200)">ผลแต่ละคนลงแท็บ "คัดกรอง" อัตโนมัติ (เครื่องมือ "แบบประเมินตนเอง") · เกณฑ์: 0–8 ปกติ, 9–15 เสี่ยง, 16 ขึ้นไป หรือตอบว่าเคยคิดทำร้ายตัวเอง = มีปัญหา · เป็นแบบคัดกรองเบื้องต้น ไม่ใช่การวินิจฉัย นักเรียนที่ขึ้น "ด่วน" ให้ครูแนะแนวพูดคุยโดยเร็ว</div></div>` : ''}`;
    },
    async openQr(id) {
      const x = (D().surveyRounds || []).find((r) => r.id === id);
      if (!x) return;
      const link = this.surveyLink(x.code);
      const d = dialog({ title: `แบบประเมิน ม.${x.grade}/${x.room}`, footer: '<button type="button" class="btn ghost" data-close>ปิด</button>',
        body: `<div style="text-align:center"><div id="sv-qr" style="display:inline-block;background:#fff;padding:8px">กำลังสร้าง QR…</div>
          <div style="font:700 28px var(--font-display);letter-spacing:4px;margin:8px 0" class="mono">${esc(x.code)}</div>
          <div class="small" style="word-break:break-all">${esc(link)}</div>
          <button type="button" class="btn secondary sm" id="sv-copy" style="margin-top:8px">${icon('copy', 'i16')}คัดลอกลิงก์</button>
          <p class="muted small">เปิดถึง ${fmtDate(x.closesAt, true)} · นักเรียนใช้รหัสนักเรียน + เลขบัตรประชาชน 4 ตัวท้าย · ตอบได้คนละครั้ง</p></div>` });
      d.form.querySelector('#sv-copy').addEventListener('click', () => navigator.clipboard.writeText(link).then(() => toast('คัดลอกลิงก์แล้ว')));
      try {
        if (!window.qrcode) await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js'; s.onload = ok; s.onerror = () => no(new Error('โหลดตัวสร้าง QR ไม่ได้')); document.head.appendChild(s); });
        const qr = window.qrcode(0, 'M'); qr.addData(link); qr.make();
        d.form.querySelector('#sv-qr').innerHTML = qr.createSvgTag({ cellSize: 6, margin: 2, scalable: false });
      } catch (e) { d.form.querySelector('#sv-qr').textContent = e.message + ' — ใช้ลิงก์ด้านล่างแทน'; }
    },
  };

  function stat(ic, label, val, unit, tone, hint = '', href = '') {
    const tag = href ? 'a' : 'div';
    // highlight the card whose list is on screen now (same address, ignoring the scroll target go=)
    const noGo = (h) => h.replace(/([?&])go=[^&]*&?/, '$1').replace(/[?&]$/, '');
    const here = href && noGo(href).includes('?') && noGo(decodeURI(App.hash())) === noGo(decodeURI(href));
    return `<${tag} class="card stat${href ? ' link' : ''}${here ? ' on' : ''}"${href ? ` href="${href}"` : ''}><div class="lbl"><span class="ic ${tone}">${icon(ic)}</span>${esc(label)}</div><div class="val">${val}<small> ${unit}</small></div>${hint ? `<div class="hint">${esc(hint)}</div>` : ''}</${tag}>`;
  }

  // a filter changed on the page itself: put it in the address (without re-rendering) and move the card highlight
  function markStats(href) {
    const noGo = (h) => h.replace(/([?&])go=[^&]*&?/, '$1').replace(/[?&]$/, '');
    if (noGo(decodeURI(App.hash())) !== href) App.setRoute(href);
    document.querySelectorAll('#content a.stat.link').forEach((a) => a.classList.toggle('on', href.includes('?') && noGo(decodeURI(a.getAttribute('href'))) === href));
  }

  const ALL = [care, window.CounselApp, behavior];
  /* ---- one case / record on paper: every app gives app.report(kind, id) → { title, secret, studentId, rows: [[label, html]], extra, by } ---- */
  const reportBtn = (app, kind, id) => `<button type="button" class="icon-btn no-print" title="รายงาน / พิมพ์" aria-label="รายงาน / พิมพ์" data-action="report" data-app="${esc(app)}" data-kind="${esc(kind)}" data-id="${esc(id)}">${icon('printer', 'i16')}</button>`;
  // values in rows are HTML the app already escaped; empty values are left out
  function reportSheet(r) {
    if (r.html) return r.html; // an app with its own official form (e.g. ปค.22)
    const s = Store.student(r.studentId) || { id: r.studentId, first: '', last: '', prefix: '' };
    const kv = (rows) => `<table class="rp-kv">${rows.filter(([, v]) => v !== '' && v !== null && v !== undefined).map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</table>`;
    const signs = r.signs || [[r.by, 'ผู้รายงาน'], [s.advisor, 'ครูที่ปรึกษา'], ['', 'ผู้รับรายงาน']];
    return `<div class="rp">
      <div class="rp-head"><img src="img/logo.png" alt=""><div><b>โรงเรียนธรรมศาสตร์คลองหลวงวิทยาคม</b><div>กลุ่มบริหารกิจการนักเรียน</div></div>${r.secret ? '<span class="rp-secret">เอกสารลับ</span>' : ''}</div>
      <h2>${esc(r.title)}</h2>
      <h3>ข้อมูลนักเรียน</h3>${kv([['ชื่อ – นามสกุล', esc(fullName(s)) || esc(s.id)], ['รหัสนักเรียน', esc(s.id)], ['ชั้น', s.grade ? `${klass(s)} เลขที่ ${esc(s.no)}` : ''], ['ครูที่ปรึกษา', esc(s.advisor)]])}
      <h3>รายละเอียด</h3>${kv(r.rows)}
      ${r.extra || ''}
      <div class="rp-sign">${signs.map(([n, role]) => `<div>ลงชื่อ ..........................................<br>( ${n ? esc(n) : '..........................................'} )<br>${esc(role)}</div>`).join('')}</div>
      <p class="rp-foot">พิมพ์เมื่อ ${fmtDate(new Date().toISOString(), true)} โดย ${esc(Store.user().name)}${r.secret ? ' · ข้อมูลส่วนบุคคล ใช้เฉพาะผู้เกี่ยวข้อง ห้ามเผยแพร่' : ''}</p></div>`;
  }
  function openReport(appId, kind, id) {
    const a = ALL.find((x) => x.id === appId), r = a && a.report ? a.report(kind, id) : null;
    if (!r) { toast('ไม่พบรายการ หรือคุณไม่มีสิทธิ์ดู'); return; }
    showReport(r);
  }
  // preview + print of a report object (also used by the parent page, which builds its own)
  function showReport(r) {
    const html = reportSheet(r);
    const d = dialog({ title: 'รายงาน · ' + r.title, size: 'lg', submitLabel: 'พิมพ์ / บันทึกเป็น PDF', cancelLabel: 'ปิด',
      body: `<p class="muted small" style="margin:0">ตรวจข้อมูลก่อนพิมพ์ · ส่งต่อเป็นไฟล์: ในหน้าต่างพิมพ์เลือก "บันทึกเป็น PDF"</p><div class="rp-preview">${html}</div>`,
      onSubmit: () => {
        // print what the preview shows (signature pictures filled in after opening), at paper size
        printHtml(d.form.querySelector('.rp-preview').innerHTML);
        return false;
      } });
    fitSheet(d.form);
    UI.hydratePhotos(d.form); // pictures kept in private buckets (visit photos, ปค.03 signatures)
    if (r.after) r.after(d.form);
  }
  // a wide sheet (A4 landscape) is shrunk to the dialog's width so a phone shows the whole page without sideways scrolling
  // print one sheet alone (#print-sheet), the rest of the page hidden (case reports, รายงานสารสนเทศ)
  function printHtml(html) {
    let el = document.getElementById('print-sheet');
    if (!el) { el = document.createElement('div'); el.id = 'print-sheet'; document.body.appendChild(el); }
    el.innerHTML = html;
    el.querySelectorAll('[style*="zoom"]').forEach((z) => { z.style.zoom = ''; });
    document.body.classList.add('printing-sheet');
    const done = () => { document.body.classList.remove('printing-sheet'); el.innerHTML = ''; removeEventListener('afterprint', done); };
    addEventListener('afterprint', done);
    window.print();
  }
  function fitSheet(root) {
    root.querySelectorAll('.rp-preview > .pk22, .fit-sheet').forEach((el) => {
      const box = el.parentElement, w = el.scrollWidth;
      el.style.zoom = '';
      if (w > box.clientWidth) el.style.zoom = Math.max(0.3, (box.clientWidth - 2) / w).toFixed(3);
    });
  }

  window.Apps = {
    all: ALL, reportBtn, reportSheet, openReport, showReport, printHtml, fitSheet,
    get: (id) => ALL.find((a) => a.id === id),
    enabled: () => ALL.filter((a) => Store.s.apps[a.id] !== false && Store.appOk(a.id) && (!a.show || a.show())), // show(): an app for one group only (ของหายได้คืน = ห้องปกครอง)
    events: (sid) => window.Apps.enabled().flatMap((a) => a.events(sid)).sort(byDate),
    stat, markStats, sLink, tabsBar, trashView, searchCard, bindSearch, attachRooms, roomVal, hashOf, optList, gradeOpts, gradeLock,
  };
})();
