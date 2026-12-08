/* เมนู "สำรวจ" (user, 8 Dec 2026) — แบบสำรวจชั่วคราวเฉพาะกิจกรรม เช่น "Child Day & TK Music"
   ผู้ดูแลสร้าง / เปิด / ปิดแบบสำรวจ (ชื่อ ประกาศ ตัวเลือก 1 ข้อ ข้อกำหนดที่ต้องกดรับทราบ)
   ครูที่ปรึกษาตอบห้องละ 1 คำตอบ (ชื่อครู + ห้องจากระบบ) แก้ได้จนกว่าปิด · ผลสรุปตามตัวเลือก / ระดับ + ส่งออก Excel
   เมนูขึ้นเฉพาะช่วงที่มีแบบสำรวจเปิดอยู่ (ผู้ดูแลเห็นเสมอ) · ทุกสิทธิ์ตรวจในฐานข้อมูล (poll_save / poll_answer, RLS) */
(function () {
  const { esc, fmtDate, icon, empty, toast, dialog } = UI;
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const base = '#/apps/poll';
  let polls = [], answers = [], loaded = false, loading = null;
  const me = () => (Store.user() || {}).id;
  const isOpen = (p) => p.status === 'open' && (!p.closes_at || new Date(p.closes_at) > new Date());
  const open = () => polls.filter(isOpen);
  const recent = (p) => p.status !== 'draft' && Date.now() - new Date(p.updated_at || p.created_at).getTime() < 30 * 864e5;
  const rooms = () => Store.myRooms().map((t) => ({ grade: Number(t.grade), room: Number(t.room) }));
  const ansOf = (p, g, r) => answers.find((a) => a.poll_id === p.id && a.grade === g && a.room === r);
  const label = (p, id) => ((p.choices || []).find((c) => c.id === id) || {}).label || id;
  const when = (t) => (t ? new Date(t).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const STATUS = { draft: ['ร่าง (ยังไม่เปิด)', 'b-neutral'], open: ['เปิดรับคำตอบ', 'b-success'], closed: ['ปิดแล้ว', 'b-neutral'] };
  const badge = (p) => { const [l, c] = !isOpen(p) && p.status === 'open' ? ['เลยวันปิดแล้ว', 'b-warning'] : STATUS[p.status]; return `<span class="badge ${c}">${l}</span>`; };

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try {
        polls = check(await Store.sb.from('polls').select('*').order('created_at', { ascending: false }).limit(50)) || [];
        const ids = polls.filter((p) => p.status !== 'draft').map((p) => p.id);
        answers = ids.length ? check(await Store.sb.from('poll_answers').select('*').in('poll_id', ids)) || [] : [];
        loaded = true;
      } finally { loading = null; }
    })();
    return loading;
  }
  // the bell: own rooms that have not answered an open survey
  const forMe = () => open().flatMap((p) => rooms().filter((t) => !ansOf(p, t.grade, t.room)).map((t) => ({ poll: p, ...t })));
  // the menu: admin always; others while a survey is open (summary roles also 30 days after it closed)
  const show = () => Store.isAdmin() || open().length > 0 || (Store.readsAll() && polls.some(recent));

  // counts per choice and per grade, and the rooms (studying students) with no answer
  function summary(p, ans, allRooms) {
    const mine = ans.filter((a) => a.poll_id === p.id);
    const byChoice = Object.fromEntries((p.choices || []).map((c) => [c.id, 0]));
    const byGrade = {};
    allRooms.forEach((t) => { byGrade[t.grade] = byGrade[t.grade] || Object.fromEntries([...Object.keys(byChoice), '_none'].map((k) => [k, 0])); });
    mine.forEach((a) => { if (a.choice in byChoice) byChoice[a.choice]++; });
    const missing = [];
    allRooms.forEach((t) => {
      const a = mine.find((x) => x.grade === t.grade && x.room === t.room);
      if (!a) { missing.push(t); byGrade[t.grade]._none++; } else if (a.choice in byGrade[t.grade]) byGrade[t.grade][a.choice]++;
    });
    return { byChoice, byGrade, missing, answered: mine.length, total: allRooms.length };
  }
  const allRooms = () => {
    const m = new Map();
    Store.activeStudents().forEach((s) => { const k = s.grade + '/' + s.room; if (!m.has(k)) m.set(k, { grade: Number(s.grade), room: Number(s.room) }); });
    return [...m.values()].sort((a, b) => a.grade - b.grade || a.room - b.room);
  };
  const advisorOf = (g, r) => { const s = Store.activeStudents().find((x) => Number(x.grade) === g && Number(x.room) === r); return (s && s.advisor) || ''; };

  // ---- teacher: one form per own room ----
  function answerCard(p) {
    const rs = rooms();
    const head = `<div class="card-head"><h3>${icon('clipboard-list')} ${esc(p.title)}</h3>${badge(p)}</div>`;
    const info = `${p.event_date ? `<p><b>วันจัดกิจกรรม:</b> ${fmtDate(p.event_date)}</p>` : ''}${p.closes_at ? `<p class="muted">ตอบได้ถึง ${esc(when(p.closes_at))}</p>` : ''}
      ${p.notice ? `<div class="notice warn">${icon('megaphone', 'i16')}<span>${esc(p.notice)}</span></div>` : ''}`;
    if (!rs.length) return `<div class="card">${head}<div class="card-body">${info}${empty('แบบสำรวจนี้ให้ครูที่ปรึกษาตอบแทนห้อง · บัญชีนี้ยังไม่มีห้องที่ปรึกษา (ผู้ดูแลกำหนดที่ ทะเบียนครู)', 'info')}</div></div>`;
    const forms = rs.map((t) => {
      const a = ansOf(p, t.grade, t.room), ro = !isOpen(p) || Store.readOnly();
      const rules = (p.rules || []).length ? `<div class="pl-rules"><b>ข้อกำหนด (อ่านและกดรับทราบ)</b><ol>${p.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>
        <label class="pl-ack"><input type="checkbox" name="ack" ${a && a.ack ? 'checked' : ''} ${ro ? 'disabled' : ''}> อ่านและรับทราบข้อกำหนดแล้ว</label></div>` : '';
      return `<form class="pl-form" data-poll="${esc(p.id)}" data-g="${t.grade}" data-r="${t.room}">
        <div class="pl-room"><b>ห้อง ม.${t.grade}/${t.room}</b> · ผู้ตอบ: ${esc((Store.user() || {}).name || '')}
          ${a ? `<span class="badge b-success">ตอบแล้ว</span> <span class="muted small">${esc(a.by_name || '')} · ${esc(when(a.at))}</span>` : '<span class="badge b-warning">ยังไม่ตอบ</span>'}</div>
        <div class="pl-choices"><div class="muted small">รายการสำรวจ (เลือกเพียง 1 รายการ)</div>${(p.choices || []).map((c, i) => `<label class="pl-choice"><input type="radio" name="choice" value="${esc(c.id)}" ${a && a.choice === c.id ? 'checked' : ''} ${ro ? 'disabled' : ''} required> <span>${i + 1}. ${esc(c.label)}</span></label>`).join('')}</div>
        ${rules}
        ${ro ? '' : `<div class="form-actions"><button class="btn primary" type="submit">${icon('send', 'i16')}${a ? 'บันทึกการแก้ไข' : 'ส่งแบบสำรวจ'}</button></div>`}
      </form>`;
    }).join('');
    return `<div class="card">${head}<div class="card-body">${info}${forms}</div></div>`;
  }
  function bindAnswer(root) {
    root.querySelectorAll('form.pl-form').forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const p = polls.find((x) => x.id === f.dataset.poll), ch = f.querySelector('[name=choice]:checked'), ack = f.querySelector('[name=ack]');
      if (!ch) { toast('กรุณาเลือก 1 รายการ', 'error'); return; }
      if (ack && !ack.checked) { toast('กรุณาอ่านข้อกำหนดและกดรับทราบก่อนส่ง', 'error'); ack.focus(); return; }
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true;
      try {
        check(await Store.sb.rpc('poll_answer', { p_poll: p.id, p_grade: Number(f.dataset.g), p_room: Number(f.dataset.r), p_choice: ch.value, p_ack: !!(ack && ack.checked) }));
        toast(`ส่งแบบสำรวจห้อง ม.${f.dataset.g}/${f.dataset.r} แล้ว`);
        await load(); App.render();
      } catch (err) { toast(err.message, 'error'); btn.disabled = false; }
    }));
  }

  // ---- summary ----
  function summaryHtml(p) {
    const ar = allRooms(), s = summary(p, answers, ar), ch = p.choices || [];
    const cards = `<div class="grid g5">${ch.map((c, i) => Apps.stat('circle-check', `${i + 1}. ${c.label}`, s.byChoice[c.id], 'ห้อง', ['', 'green', 'amber', 'red'][i % 4], '')).join('')}
      ${Apps.stat('clock', 'ยังไม่ตอบ', s.missing.length, 'ห้อง', 'red', `ตอบแล้ว ${s.answered} จาก ${s.total} ห้อง`)}</div>`;
    const grades = Object.keys(s.byGrade).sort();
    const table = `<div class="tbl-wrap"><table class="tbl" data-no-page><thead><tr><th>ระดับชั้น</th>${ch.map((c, i) => `<th>${i + 1}. ${esc(c.label)}</th>`).join('')}<th>ยังไม่ตอบ</th><th>รวม</th></tr></thead><tbody>
      ${grades.map((g) => { const r = s.byGrade[g]; return `<tr><td>ม.${g}</td>${ch.map((c) => `<td>${r[c.id]}</td>`).join('')}<td>${r._none}</td><td>${Object.values(r).reduce((x, y) => x + y, 0)}</td></tr>`; }).join('')}
      <tr><th>รวม</th>${ch.map((c) => `<th>${s.byChoice[c.id]}</th>`).join('')}<th>${s.missing.length}</th><th>${s.total}</th></tr></tbody></table></div>`;
    const miss = s.missing.length ? `<details class="pl-miss"><summary>ห้องที่ยังไม่ตอบ ${s.missing.length} ห้อง</summary><div class="tbl-wrap"><table class="tbl"><thead><tr><th>ห้อง</th><th>ครูที่ปรึกษา (ตามทะเบียน)</th></tr></thead><tbody>
      ${s.missing.map((t) => `<tr><td>ม.${t.grade}/${t.room}</td><td>${esc(advisorOf(t.grade, t.room))}</td></tr>`).join('')}</tbody></table></div></details>` : '<div class="notice success">ทุกห้องตอบครบแล้ว</div>';
    const rows = answers.filter((a) => a.poll_id === p.id).sort((a, b) => a.grade - b.grade || a.room - b.room);
    const list = `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>ห้อง</th><th>รายการที่เลือก</th><th>ครูที่ตอบ</th><th>เวลา</th></tr></thead><tbody>
      ${rows.map((a) => `<tr><td>ม.${a.grade}/${a.room}</td><td>${esc(label(p, a.choice))}</td><td>${esc(a.by_name || '')}</td><td>${esc(when(a.at))}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">ยังไม่มีคำตอบ</td></tr>'}</tbody></table></div>`;
    return `<div class="card"><div class="card-head"><h3>${icon('chart-bar')} ${esc(p.title)}</h3>${badge(p)}</div><div class="card-body">
      ${p.event_date ? `<p>วันจัดกิจกรรม ${fmtDate(p.event_date)}</p>` : ''}${cards}
      <div class="form-actions" style="justify-content:flex-start"><button class="btn green" data-pl-xlsx="${esc(p.id)}">${icon('file-spreadsheet', 'i16')}ส่งออก Excel</button></div>
      <h4>สรุปตามระดับชั้น (จำนวนห้อง)</h4>${table}${miss}<h4>คำตอบรายห้อง</h4>${list}</div></div>`;
  }
  async function exportXlsx(p) {
    const X = await UI.loadXlsx(), ar = allRooms(), s = summary(p, answers, ar), ch = p.choices || [];
    const rows = [['ระดับชั้น', 'ห้อง', 'รายการที่เลือก', 'ครูที่ตอบ', 'เวลาที่ตอบ', 'รับทราบข้อกำหนด', 'ครูที่ปรึกษา (ตามทะเบียน)']];
    ar.forEach((t) => { const a = ansOf(p, t.grade, t.room); rows.push([`ม.${t.grade}`, `ม.${t.grade}/${t.room}`, a ? label(p, a.choice) : 'ยังไม่ตอบ', a ? a.by_name || '' : '', a ? when(a.at) : '', a ? (a.ack ? 'รับทราบ' : '-') : '', advisorOf(t.grade, t.room)]); });
    const sum = [['ระดับชั้น', ...ch.map((c) => c.label), 'ยังไม่ตอบ', 'รวม']];
    Object.keys(s.byGrade).sort().forEach((g) => { const r = s.byGrade[g]; sum.push([`ม.${g}`, ...ch.map((c) => r[c.id]), r._none, Object.values(r).reduce((x, y) => x + y, 0)]); });
    sum.push(['รวม', ...ch.map((c) => s.byChoice[c.id]), s.missing.length, s.total]);
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(rows), 'คำตอบ');
    X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(sum), 'สรุป');
    X.writeFile(wb, `สำรวจ-${(p.event_date || new Date().toISOString().slice(0, 10))}.xlsx`);
  }

  // ---- admin: create / edit / open / close ----
  function editDialog(p) {
    const locked = !!p && answers.some((a) => a.poll_id === p.id);
    const local = (t) => (t ? new Date(new Date(t).getTime() + 7 * 36e5).toISOString().slice(0, 16) : '');
    const { form } = dialog({ title: p ? 'แก้ไขแบบสำรวจ' : 'สร้างแบบสำรวจ', size: 'lg', submitLabel: 'บันทึก', body: `<div class="form-grid">
      <div class="field full"><label>ชื่อกิจกรรม / หัวข้อสำรวจ <span class="req">*</span></label><input class="input" name="title" maxlength="200" required value="${esc(p ? p.title : '')}"></div>
      <div class="field full"><label>ประกาศสำคัญ</label><textarea class="input" name="notice" rows="2" maxlength="2000">${esc(p ? p.notice || '' : '')}</textarea></div>
      <div class="field"><label>วันจัดกิจกรรม</label><input class="input" type="date" name="event_date" value="${esc(p ? p.event_date || '' : '')}"></div>
      <div class="field"><label>ปิดรับคำตอบ (ไม่ใส่ = ปิดเอง)</label><input class="input" type="datetime-local" name="closes_at" value="${esc(local(p && p.closes_at))}"></div>
      <div class="field full"><label>รายการให้เลือก (บรรทัดละ 1 รายการ, 2–10 รายการ) <span class="req">*</span></label><textarea class="input" name="choices" rows="4" ${locked ? 'readonly' : ''}>${esc(p ? p.choices.map((c) => c.label).join('\n') : '')}</textarea>${locked ? '<div class="muted small">มีห้องตอบแล้ว แก้รายการไม่ได้</div>' : ''}</div>
      <div class="field full"><label>ข้อกำหนดที่ครูต้องกดรับทราบ (บรรทัดละ 1 ข้อ, ไม่ใส่ก็ได้)</label><textarea class="input" name="rules" rows="4">${esc(p ? (p.rules || []).join('\n') : '')}</textarea></div></div>`,
      onSubmit: async (fd) => {
        const lines = (k) => String(fd[k] || '').split('\n').map((x) => x.trim()).filter(Boolean);
        const labels = lines('choices'), used = new Set();
        const choices = locked ? p.choices : labels.map((l, i) => { let id = (p && p.choices[i] && p.choices[i].label === l && p.choices[i].id) || 'c' + (i + 1); while (used.has(id)) id += 'x'; used.add(id); return { id, label: l }; });
        if (choices.length < 2 || choices.length > 10) throw new Error('รายการให้เลือกต้องมี 2–10 รายการ');
        const ca = fd.closes_at;
        check(await Store.sb.rpc('poll_save', { p: { id: p ? p.id : null, title: fd.title, notice: fd.notice, event_date: fd.event_date,
          closes_at: ca ? ca + ':00+07:00' : null, choices, rules: lines('rules'), status: p ? p.status : 'draft' } }));
        await load(); setTimeout(() => App.render(), 0);
      } });
    return form;
  }
  async function setStatus(p, status) {
    const text = status === 'open' ? (p.opened_at ? 'เปิดรับคำตอบอีกครั้ง?' : 'เปิดแบบสำรวจนี้? ระบบจะแจ้งเตือนครูที่ปรึกษาทุกคน และเมนู "สำรวจ" จะขึ้นให้ครูเห็น') : 'ปิดแบบสำรวจนี้? ครูจะส่ง / แก้คำตอบไม่ได้อีก (ผลยังดูได้)';
    if (!(await UI.confirm(text, { title: status === 'open' ? 'เปิดแบบสำรวจ' : 'ปิดแบบสำรวจ', ok: status === 'open' ? 'เปิด' : 'ปิด', tone: status === 'open' ? 'info' : 'warn' }))) return;
    try {
      check(await Store.sb.rpc('poll_save', { p: { ...p, status } }));
      toast(status === 'open' ? 'เปิดแบบสำรวจแล้ว' : 'ปิดแบบสำรวจแล้ว'); await load(); App.render();
    } catch (e) { toast(e.message, 'error'); }
  }
  function manageHtml() {
    return `<div class="page-head acts-only"><div class="actions"><button class="btn primary" data-pl-new>${icon('plus', 'i16')}สร้างแบบสำรวจ</button></div></div>
      <div class="card"><div class="card-body"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>แบบสำรวจ</th><th>วันจัดกิจกรรม</th><th>สถานะ</th><th>ตอบแล้ว</th><th></th></tr></thead><tbody>
      ${polls.map((p) => `<tr><td>${esc(p.title)}</td><td>${p.event_date ? fmtDate(p.event_date) : '-'}</td><td>${badge(p)}</td><td>${answers.filter((a) => a.poll_id === p.id).length} ห้อง</td>
        <td><div class="row-acts"><button class="btn blue sm" data-pl-edit="${esc(p.id)}">${icon('pencil', 'i16')}แก้ไข</button>
        ${p.status === 'open' ? `<button class="btn amber sm" data-pl-st="closed" data-id="${esc(p.id)}">${icon('lock', 'i16')}ปิด</button>` : `<button class="btn green sm" data-pl-st="open" data-id="${esc(p.id)}">${icon('play', 'i16')}เปิด</button>`}
        ${p.status !== 'draft' ? `<a class="btn ghost sm" href="${base}?tab=summary&poll=${esc(p.id)}">${icon('chart-bar', 'i16')}ผลสรุป</a>` : ''}</div></td></tr>`).join('') || '<tr><td colspan="5" class="muted">ยังไม่มีแบบสำรวจ</td></tr>'}
      </tbody></table></div><p class="muted small">แบบสำรวจไม่ลบ ปิดแล้วเก็บเป็นประวัติ · เมนู "สำรวจ" ขึ้นให้ครูเห็นเฉพาะตอนมีแบบสำรวจเปิดอยู่</p></div></div>`;
  }

  const tabsBar = (tabs, cur) => `<div class="tabs no-print">${tabs.map(([k, l]) => `<button data-action="go" data-href="${base}?tab=${k}" class="${k === cur ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const app = {
    id: 'poll', name: 'สำรวจ', short: 'สำรวจ', icon: 'clipboard-list', rule: '', staffOnly: true, show,
    list: () => [], events: () => [], studentTab: () => '', summary: () => ({ big: '', label: '', badge: '', rows: [] }),
    report: () => null,
    page(q) {
      if (!loaded) return { title: this.name, html: `<div class="card card-body muted">${icon('loader', 'i16')} กำลังโหลด…</div>`, after: () => load().then(() => App.render()).catch((e) => toast(e.message, 'error')) };
      const sum = Store.readsAll(), admin = Store.isAdmin();
      const tabs = [['answer', `ตอบแบบสำรวจ${forMe().length ? ` (${forMe().length})` : ''}`], ...(sum ? [['summary', 'ผลสรุป']] : []), ...(admin ? [['manage', 'จัดการแบบสำรวจ']] : [])];
      const tab = tabs.some(([k]) => k === q.tab) ? q.tab : (rooms().length || !sum ? 'answer' : 'summary');
      let html;
      if (tab === 'answer') html = open().map(answerCard).join('') || `<div class="card">${empty('ตอนนี้ไม่มีแบบสำรวจที่เปิดอยู่', 'clipboard-list')}</div>`;
      else if (tab === 'summary') {
        const list = polls.filter((p) => p.status !== 'draft'), p = list.find((x) => x.id === q.poll) || list[0];
        html = p ? `${list.length > 1 ? `<div class="toolbar"><select class="input" id="pl-pick">${list.map((x) => `<option value="${esc(x.id)}" ${x === p ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></div>` : ''}${summaryHtml(p)}`
          : `<div class="card">${empty('ยังไม่มีแบบสำรวจที่เปิดใช้', 'chart-bar')}</div>`;
      } else html = manageHtml();
      return { title: this.name, html: tabsBar(tabs, tab) + html,
        after: () => {
          const root = document.getElementById('content');
          bindAnswer(root);
          const pick = root.querySelector('#pl-pick'); if (pick) pick.addEventListener('change', () => { location.hash = `${base}?tab=summary&poll=${pick.value}`; });
          root.querySelectorAll('[data-pl-xlsx]').forEach((b) => b.addEventListener('click', () => exportXlsx(polls.find((x) => x.id === b.dataset.plXlsx)).catch((e) => toast(e.message, 'error'))));
          const nb = root.querySelector('[data-pl-new]'); if (nb) nb.addEventListener('click', () => editDialog(null));
          root.querySelectorAll('[data-pl-edit]').forEach((b) => b.addEventListener('click', () => editDialog(polls.find((x) => x.id === b.dataset.plEdit))));
          root.querySelectorAll('[data-pl-st]').forEach((b) => b.addEventListener('click', () => setStatus(polls.find((x) => x.id === b.dataset.id), b.dataset.plSt)));
        } };
    },
  };
  window.PollApp = { load, forMe, show, loaded: () => loaded, _test: { summary, set: (p, a) => { polls = p; answers = a; loaded = true; } } };
  Apps.all.push(app);
})();
