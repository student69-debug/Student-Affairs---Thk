/* ประกาศในหน้าแรก (user, 24 Dec 2026: "ลิงค์ให้ครูเท่านั้น ใช้ในระบบ เพิ่มการ์ดประกาศในหน้าแรก")
   Staff only (RLS on life_news); admins write (life_news_save). A file is downloaded with the reader's own sign-in and shown from a
   blob: address that exists only in this tab, so there is no link that works for anybody else. */
(function () {
  const { esc, icon, toast, dialog } = UI;
  const BUCKET = 'life-news', MAX = 15728640;
  const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
  const check = ({ data, error }) => { if (error) throw new Error(error.message); return data; };
  const extOf = (n) => { const e = (String(n).split('.').pop() || '').toLowerCase(); return e === 'jpeg' ? 'jpg' : e; };
  const today = () => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10); // Bangkok
  const canWrite = () => Store.isAdmin() && !Store.readOnly();
  let rows = null, at = 0; const shown = new Set();

  const later = (r) => new Date(r.at) > new Date(); // scheduled: only admins receive it
  const live = (r) => !r.hidden && !later(r) && (!r.until || r.until >= today());
  const waits = (r) => !r.hidden && later(r);
  const bkk = (t) => new Date(new Date(t).getTime() + 7 * 36e5).toISOString().slice(0, 16); // for datetime-local
  function item(r) {
    const adm = canWrite();
    return `<article class="an-item${live(r) || waits(r) ? '' : ' an-off'}" data-an="${esc(r.id)}">
      <div class="an-h"><b>${esc(r.title)}</b>${live(r) ? '' : ` <span class="badge ${waits(r) ? 'b-info' : 'b-neutral'}">${r.hidden ? 'ซ่อนอยู่' : later(r) ? 'ตั้งเวลาไว้ ' + esc(UI.fmtDate(r.at, true)) : 'หมดเวลาแสดง'}</span>`}</div>
      <div class="muted small">${esc(UI.fmtDate(r.at))} · ${esc(r.by_name)}${adm && r.until ? ` · แสดงถึง ${esc(UI.fmtDate(r.until))}` : ''}${adm && r.notified_at ? ` · แจ้งเตือนล่าสุด ${esc(UI.fmtDate(r.notified_at, true))}` : ''}</div>
      ${r.body ? `<p class="an-b">${esc(r.body)}</p>` : ''}
      ${(r.files || []).map((f, i) => { const see = ['pdf', 'jpg', 'png'].includes(extOf(f.p));
        return `<div class="an-f"><span class="an-n">${icon('paperclip', 'i16')} ${esc(f.n)}</span><span class="an-a">${see ? `<button type="button" class="btn blue" data-an-see="${i}">${icon('eye', 'i16')}ดู</button>` : ''}<button type="button" class="btn green" data-an-get="${i}">${icon('download', 'i16')}ดาวน์โหลด</button></span></div>`; }).join('')}
      ${r.url && /^https:\/\//.test(r.url) ? `<div class="an-a"><a class="btn primary" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer" data-an-link>${icon('external-link', 'i16')}เปิดลิงก์</a></div>` : ''}
      ${adm ? `<div class="an-a no-print">${live(r) ? `<button type="button" class="btn amber" data-an-push>${icon('bell-ring', 'i16')}แจ้งเตือนครูอีกครั้ง</button>` : ''}${r.popup ? `<button type="button" class="btn green" data-an-prev>${icon('eye', 'i16')}ดูตัวอย่างที่เด้ง</button>` : ''}<button type="button" class="btn blue" data-an-who>${icon('users', 'i16')}ใครเปิดแล้ว</button><button type="button" class="btn ghost" data-an-edit>${icon('pencil', 'i16')}แก้ไข</button><button type="button" class="btn ghost" data-an-hide>${icon(r.hidden ? 'eye' : 'eye-off', 'i16')}${r.hidden ? 'แสดงอีกครั้ง' : 'ซ่อน'}</button></div>` : ''}</article>`;
  }
  function cardHtml() {
    const list = (rows || []).filter(live), wait = canWrite() ? (rows || []).filter(waits) : [], off = canWrite() ? (rows || []).filter((r) => !live(r) && !waits(r)) : [];
    if (!rows || (!list.length && !canWrite())) return '';
    return `<div class="card-head"><h3>${icon('megaphone', 'i16')} ประกาศ</h3>${canWrite() ? `<button type="button" class="btn primary" data-an-new>${icon('plus', 'i16')}ลงประกาศ</button>` : ''}</div>
      <div class="card-body">${wait.map(item).join('')}${list.length ? list.slice(0, 3).map(item).join('') : wait.length ? '' : '<p class="muted">ยังไม่มีประกาศ</p>'}
      ${list.length > 3 ? `<details class="an-more"><summary>ประกาศก่อนหน้า (${list.length - 3})</summary>${list.slice(3).map(item).join('')}</details>` : ''}
      ${off.length ? `<details class="an-more"><summary>ซ่อนอยู่ / หมดเวลาแสดง (${off.length})</summary>${off.map(item).join('')}</details>` : ''}</div>`;
  }
  const homeCard = () => { const h = cardHtml(); return `<div class="card an-card" id="ann-card" ${h ? '' : 'hidden'}>${h}</div>`; };
  function draw() { const el = document.getElementById('ann-card'); if (!el) return; const h = cardHtml(); el.innerHTML = h; el.hidden = !h; UI.refreshIcons(); }
  async function homeAfter() {
    const el = document.getElementById('ann-card'); if (!el) return;
    el.addEventListener('click', onClick);
    if (rows && Date.now() - at < 60000) return; // redraws of the home page do not ask again
    try { rows = check(await Store.sb.from('life_news').select('id,title,body,url,files,until,hidden,by_name,at,updated_at,notified_at,notify_due,popup').order('at', { ascending: false }).limit(50)) || []; at = Date.now(); draw(); setTimeout(popNext, 300); } catch (e) { console.warn('announce', e.message); }
  }
  // a news item marked เด้งกลางจอ: once per person (this device remembers, the server knows about the others)
  const GREET = /ปีใหม่|สวัสดี|ยินดี|อวยพร|happy/i;
  const popHtml = (r) => { const g = GREET.test(r.title); return `<div class="cf info an-pop" role="alertdialog" aria-modal="true" aria-labelledby="an-pop-t"><div class="cf-ic">${icon(g ? 'party-popper' : 'megaphone')}</div>
    <h3 id="an-pop-t">${esc(r.title)}</h3><div class="cf-msg" tabindex="0">${esc(r.body)}</div>${(r.files || []).length || r.url ? '<p class="muted small">ไฟล์ / ลิงก์อยู่ในการ์ดประกาศ หน้าแรก</p>' : ''}
    <div class="cf-foot"><button type="button" class="btn primary" data-yes>${g ? 'ขอบคุณ' : 'รับทราบ'}</button></div></div>`; };
  const busy = () => document.querySelector('.cf-scrim') || document.body.classList.contains('modal-open');
  function pop(r, onClose) {
    const box = document.createElement('div'); box.className = 'cf-scrim'; box.innerHTML = popHtml(r);
    document.body.appendChild(box); document.body.classList.add('modal-open');
    const b = box.querySelector('[data-yes]');
    const done = () => { document.removeEventListener('keydown', onKey, true); box.remove(); document.body.classList.remove('modal-open'); if (onClose) onClose(); };
    const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); done(); } else if (e.key === 'Tab') { e.preventDefault(); b.focus(); } };
    document.addEventListener('keydown', onKey, true); b.addEventListener('click', done);
    UI.refreshIcons(); setTimeout(() => b.focus(), 30);
  }
  async function popNext() {
    if (!document.getElementById('ann-card') || busy()) return;
    const key = 'news-pop:' + Store.profile.id; let seen = []; try { seen = JSON.parse(localStorage.getItem(key) || '[]'); } catch (e) { /* private mode */ }
    const r = (rows || []).find((x) => x.popup && live(x) && !shown.has(x.id) && !seen.includes(x.id)); if (!r) return;
    const keep = () => { shown.add(r.id); try { localStorage.setItem(key, JSON.stringify([...seen, r.id].slice(-50))); } catch (e) { /* private mode */ } };
    try { if (check(await Store.sb.rpc('life_news_seen', { p_id: r.id })) === true) { keep(); popNext(); return; } } catch (e) { return; }
    if (busy() || !document.getElementById('ann-card')) return;
    pop(r, () => { keep(); Store.sb.rpc('life_news_open', { p_id: r.id }).then(({ error }) => { if (error) console.warn('announce open', error.message); }); setTimeout(popNext, 300); });
  }
  const reload = async () => { at = 0; const el = document.getElementById('ann-card'); if (el) { el.removeEventListener('click', onClick); await homeAfter(); } };

  // the type comes from our own list, never from the stored file: nothing opened here can run as a page of this site
  const fetchFile = async (f) => { const b = check(await Store.sb.storage.from(BUCKET).download(f.p)); return URL.createObjectURL(new Blob([b], { type: TYPES[extOf(f.p)] || 'application/octet-stream' })); };
  async function openFile(f, save) {
    const pdf = !save && extOf(f.p) === 'pdf', w = pdf ? window.open('', '_blank') : null; // inside the tap, or the browser blocks it
    try {
      const url = await fetchFile(f);
      if (pdf && w) w.location.href = url;
      else if (!save && !pdf) dialog({ title: f.n, body: `<div><img class="photo-full" src="${url}" alt="${esc(f.n)}"></div>`, footer: '<button type="button" class="btn ghost" data-close>ปิด</button>' });
      else { const a = document.createElement('a'); a.href = url; a.download = f.n; document.body.appendChild(a); a.click(); a.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 600000);
    } catch (e) { if (w) w.close(); toast('เปิดไฟล์ไม่สำเร็จ ลองอีกครั้ง', 'error'); }
  }
  async function onClick(e) {
    if (e.target.closest('[data-an-new]')) { form(null); return; }
    const box = e.target.closest('[data-an]'), r = box && (rows || []).find((x) => x.id === box.dataset.an); if (!r) return;
    const see = e.target.closest('[data-an-see]'), get = e.target.closest('[data-an-get]');
    if (see || get || e.target.closest('[data-an-link]')) Store.sb.rpc('life_news_open', { p_id: r.id }).then(({ error }) => { if (error) console.warn('announce open', error.message); }); // for the admin's list, never in the way
    if (see || get) { const b = see || get; b.disabled = true; await openFile(r.files[Number(see ? see.dataset.anSee : get.dataset.anGet)], !!get); b.disabled = false; return; }
    if (e.target.closest('[data-an-edit]')) { form(r); return; }
    if (e.target.closest('[data-an-prev]')) { pop(r); return; }
    if (e.target.closest('[data-an-who]')) { who(r); return; }
    if (e.target.closest('[data-an-push]')) {
      if (!await UI.confirm(`ส่งแจ้งเตือน "${r.title}" ถึงครูและบุคลากรทุกคนอีกครั้ง?`, { title: 'แจ้งเตือนครูอีกครั้ง', ok: 'ส่งแจ้งเตือน', tone: 'info' })) return;
      try { const n = check(await Store.sb.rpc('life_news_notify', { p_id: r.id })); toast(`ส่งแจ้งเตือนแล้ว ${n} คน`, 'success'); } catch (x) { toast(x.message, 'error'); }
      reload(); return;
    }
    if (e.target.closest('[data-an-hide]')) {
      if (!r.hidden && !await UI.confirm(`ซ่อนประกาศ "${r.title}"? ครูจะไม่เห็นประกาศและเปิดไฟล์แนบไม่ได้ แสดงอีกครั้งได้ทุกเมื่อ`, { title: 'ซ่อนประกาศ', ok: 'ซ่อน', tone: 'warn' })) return;
      try { check(await Store.sb.rpc('life_news_save', { p: { ...r, seen: r.updated_at, hidden: !r.hidden } })); toast(r.hidden ? 'แสดงประกาศแล้ว' : 'ซ่อนประกาศแล้ว', 'success'); } catch (x) { toast(x.message, 'error'); }
      reload();
    }
  }
  // who pressed the link / a file (admin only: life_news_opens refuses everybody else)
  async function who(r) {
    let all; try { all = check(await Store.sb.rpc('life_news_opens', { p_id: r.id })) || []; } catch (x) { toast(x.message, 'error'); return; }
    dialog({ title: 'ใครเปิดแล้ว', body: `<p><b>${esc(r.title)}</b></p><input class="input" id="an-q" placeholder="ค้นหาชื่อครู" aria-label="ค้นหาชื่อครู" style="flex:none;height:44px"><div id="an-who"></div>
      <p class="muted small">นับเมื่อกดปุ่ม เปิดลิงก์ / ดู / ดาวน์โหลด ในประกาศ หรือปิดประกาศที่เด้งกลางจอ เริ่มเก็บ 24 ธ.ค. 2569 · ไม่รู้ว่าเปิดใน Google Drive สำเร็จหรือไม่</p>`, footer: '<button type="button" class="btn ghost" data-close>ปิด</button>' });
    const q = document.getElementById('an-q');
    q.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.preventDefault(); });
    const list = () => { document.getElementById('an-who').innerHTML = whoHtml(all, q.value); };
    q.addEventListener('input', list); list();
  }
  function whoHtml(all, q) {
    const t = (q || '').trim().toLowerCase(), f = all.filter((x) => !t || String(x.name).toLowerCase().includes(t)), yes = f.filter((x) => x.n), no = f.filter((x) => !x.n);
    return `<details class="an-more" open><summary><b>เปิดแล้ว ${yes.length} คน</b></summary>${yes.map((x) => `<div class="an-p"><span>${esc(x.name)}</span><span class="muted small">${esc(UI.fmtDate(x.last, true))}${x.n > 1 ? ` · ${Number(x.n)} ครั้ง` : ''}</span></div>`).join('') || '<p class="muted">ยังไม่มี</p>'}</details>
      <details class="an-more" ${t ? 'open' : ''}><summary><b>ยังไม่เปิด ${no.length} คน</b></summary>${no.map((x) => `<div class="an-p"><span>${esc(x.name)}</span></div>`).join('') || '<p class="muted">ไม่มี</p>'}</details>`;
  }
  function form(r) {
    const id = r ? r.id : crypto.randomUUID(), old = r ? r.files || [] : [];
    const d = dialog({ title: r ? 'แก้ไขประกาศ' : 'ลงประกาศ', submitLabel: r ? 'บันทึก' : 'ลงประกาศ',
      body: `<div class="field"><label>หัวข้อ <span class="req">*</span></label><input class="input" name="title" required minlength="2" maxlength="150" value="${esc(r ? r.title : '')}"></div>
        <div class="field"><label>รายละเอียด</label><textarea class="textarea" name="body" rows="4" maxlength="3000">${esc(r ? r.body : '')}</textarea></div>
        ${old.length ? `<div class="field"><label>ไฟล์ที่แนบไว้ (เอาติ๊กออก = ลบออกจากประกาศ)</label>${old.map((f, i) => `<label class="pl-choice"><input type="checkbox" name="keep${i}" checked> <span>${esc(f.n)}</span></label>`).join('')}</div>` : ''}
        <div class="field"><label>แนบไฟล์ (ครูเท่านั้นที่เปิดได้ ไม่มีลิงก์ให้ส่งต่อ)</label><input class="input lf-file" type="file" id="an-files" multiple accept="${Object.keys(TYPES).map((x) => '.' + x).join(',')},.jpeg"><div class="muted small">PDF รูปภาพ Word Excel PowerPoint รวมไม่เกิน 5 ไฟล์ ไฟล์ละไม่เกิน 15 MB</div></div>
        <div class="field"><label>ลิงก์ภายนอก (ไม่บังคับ)</label><input class="input" type="url" name="url" maxlength="500" placeholder="https://" value="${esc((r && r.url) || '')}"><div class="muted small">ลิงก์ภายนอกคัดลอกส่งต่อได้ ระบบนี้กันให้ไม่ได้ · ถ้าเป็น Google Drive ให้ตั้งการแชร์เป็น "จำกัด" หรือแนบเป็นไฟล์แทน</div></div>
        ${!r || r.notify_due ? `<div class="field"><label>ตั้งเวลาประกาศ (เว้นว่าง = ประกาศทันที)</label><input class="input" type="datetime-local" step="300" name="send_at" value="${r ? esc(bkk(r.at)) : ''}"><div class="muted small">ครูยังไม่เห็นจนกว่าจะถึงเวลา แล้วระบบแจ้งเตือนครูทุกคนเอง</div></div>` : ''}
        <div class="field"><label>แสดงถึงวันที่ (เว้นว่าง = ไม่มีกำหนด)</label><input class="input" type="date" name="until" min="${today()}" value="${esc((r && r.until) || '')}"></div>
        <label class="pl-choice"><input type="checkbox" name="popup" ${r && r.popup ? 'checked' : ''}> <span>เด้งกลางจอเมื่อครูเปิดระบบ (คนละ 1 ครั้ง)</span></label>
        ${r ? '' : '<label class="pl-choice"><input type="checkbox" name="notify" checked> <span>แจ้งเตือนครูทุกคน</span></label>'}`,
      onSubmit: async (v) => {
        const files = [...d.form.querySelector('#an-files').files], keep = old.filter((f, i) => d.form.elements['keep' + i].checked);
        const bad = v.title.trim().length < 2 ? 'ใส่หัวข้อประกาศ' : keep.length + files.length > 5 ? 'แนบได้รวมไม่เกิน 5 ไฟล์' : files.some((f) => !TYPES[extOf(f.name)]) ? 'แนบได้เฉพาะ PDF รูปภาพ Word Excel PowerPoint'
          : files.some((f) => f.size > MAX) ? 'ไฟล์ใหญ่เกิน 15 MB' : v.url.trim() && !/^https:\/\/\S+$/.test(v.url.trim()) ? 'ลิงก์ต้องขึ้นต้นด้วย https://'
          : d.form.elements.popup.checked && !v.until ? 'ประกาศที่เด้งกลางจอต้องใส่ แสดงถึงวันที่' : v.send_at && new Date(v.send_at + ':00+07:00') <= new Date() ? 'เวลาที่ตั้งต้องเป็นเวลาข้างหน้า' : '';
        if (bad) { toast(bad, 'error'); return false; }
        try {
          const added = [];
          for (const [i, f] of files.entries()) { const x = extOf(f.name), p = `${id}/${Date.now()}-${i}.${x}`; check(await Store.sb.storage.from(BUCKET).upload(p, new Blob([f], { type: TYPES[x] }), { contentType: TYPES[x] })); added.push({ p, n: f.name.slice(-150) }); }
          check(await Store.sb.rpc('life_news_save', { p: { id, title: v.title.trim(), body: v.body.trim(), url: v.url.trim(), files: [...keep, ...added], until: v.until, popup: d.form.elements.popup.checked, ...(v.send_at === undefined ? {} : { send_at: v.send_at ? v.send_at + ':00+07:00' : '' }), hidden: !!(r && r.hidden), notify: !r && d.form.elements.notify.checked, seen: r ? r.updated_at : null } }));
        } catch (e) { toast(e.message, 'error'); return false; }
        d.close(); toast(v.send_at ? 'ตั้งเวลาประกาศแล้ว ระบบจะแจ้งเตือนครูเอง' : r ? 'บันทึกประกาศแล้ว' : 'ลงประกาศแล้ว', 'success'); reload(); return false; // the 15-minute job copies new files to Drive
      } });
  }
  window.Announce = { homeCard, homeAfter, _test: { cardHtml, whoHtml, popHtml, set: (x) => { rows = x; } } };
})();
