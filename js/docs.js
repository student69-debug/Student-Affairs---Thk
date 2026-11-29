/* Finished official forms → PDF in Google Drive (user, 29 Nov 2026: "เอกสาร … ทำเหมือนการเก็บรูปภาพ … ไม่อยากให้ระบบหนัก", then
   "Yes, save to Drive"). The browser of the person who finishes the form draws it (the same HTML as the print view), makes a PDF,
   puts it in the private bucket "documents" for a moment, drive-sync copies it to the app's Drive folder, then the bucket copy is
   deleted, so the system keeps nothing extra. The database allows the upload only for a finished form the person may read.
   ปค.22 (leave) → ขออนุญาตออกนอกโรงเรียน/<year>/<ม.x/y>/<student>_<date>_ปค22_<no>-<year>.pdf
   ปค.03 (inquiry) → พฤติกรรม / ตัดคะแนน/<year>/<ม.x/y>/<student>_<date>_ปค03_<id>.pdf   (sending again replaces the file) */
(function () {
  const LIBS = ['https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js', 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js'];
  const load = (src) => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(new Error('โหลดตัวสร้าง PDF ไม่ได้')); document.head.appendChild(s); });
  async function libs() {
    if (!window.html2canvas) await load(LIBS[0]);
    if (!window.jspdf) await load(LIBS[1]);
  }
  const loaded = (root) => Promise.all([...root.querySelectorAll('img')].map((i) => (i.complete && i.naturalWidth) || !i.getAttribute('src') ? 0
    : new Promise((r) => { i.onload = i.onerror = r; setTimeout(r, 8000); })));

  // the form's HTML (+ how to fill its pictures) for a finished record, or null when it is not finished / not visible
  function source(kind, id) {
    if (kind === 'leave' && window.LeaveApp) {
      const x = (Store.data.leave || []).find((y) => y.id === id);
      if (!x || !['approved', 'out', 'returned'].includes(x.status)) return null;
      const r = LeaveApp.report('pass', id);
      return { html: r.html, fill: r.after, landscape: true };
    }
    if (kind === 'inquiry' && window.Inquiry) {
      const x = Inquiry.list().find((y) => y.id === id);
      if (!x || x.status !== 'done') return null;
      return { html: Inquiry.pk03(x, Store.student(x.student_id)), fill: (root) => UI.hydratePhotos(root), landscape: false };
    }
    return null;
  }

  async function toPdf(src) {
    await libs();
    const stage = document.createElement('div');
    stage.className = 'pdf-stage';
    stage.style.cssText = `position:fixed;left:-20000px;top:0;background:#fff;width:${src.landscape ? '297mm' : '210mm'}`;
    stage.innerHTML = src.html;
    document.body.appendChild(stage);
    try {
      if (src.fill) await src.fill(stage);
      await loaded(stage);
      const canvas = await window.html2canvas(stage, { scale: 2, useCORS: true, backgroundColor: '#ffffff', logging: false });
      const pdf = new window.jspdf.jsPDF({ orientation: src.landscape ? 'l' : 'p', unit: 'mm', format: 'a4', compress: true });
      const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
      const pagePx = Math.floor((canvas.width * ph) / pw); // canvas pixels that fit on one page
      for (let y = 0, n = 0; y < canvas.height; y += pagePx, n++) {
        const part = document.createElement('canvas');
        part.width = canvas.width; part.height = Math.min(pagePx, canvas.height - y);
        part.getContext('2d').drawImage(canvas, 0, y, canvas.width, part.height, 0, 0, canvas.width, part.height);
        if (n) pdf.addPage();
        pdf.addImage(part.toDataURL('image/jpeg', 0.85), 'JPEG', 0, 0, pw, (part.height * pw) / canvas.width);
      }
      return pdf.output('blob');
    } finally { stage.remove(); }
  }

  // make, send, clean up; resolves to true when the Drive copy exists. Never throws into a save that already succeeded.
  async function archive(kind, id, { quiet = false } = {}) {
    const src = source(kind, id);
    if (!src) { if (!quiet) UI.toast('ส่งได้เฉพาะเอกสารที่อนุมัติ / เสร็จสิ้นแล้ว'); return false; }
    try {
      const ok = await Store.saveDocument(`${kind}/${id}.pdf`, await toPdf(src));
      if (!quiet || !ok) UI.toast(ok ? 'เก็บเอกสาร PDF ลง Google Drive แล้ว' : 'เก็บเอกสารลง Google Drive ไม่สำเร็จ · กดส่งใหม่ได้ที่ปุ่ม ส่งเข้า Drive');
      return ok;
    } catch (e) {
      UI.toast('ทำไฟล์ PDF ไม่สำเร็จ: ' + e.message + ' · กดส่งใหม่ได้ที่ปุ่ม ส่งเข้า Drive');
      return false;
    }
  }
  const button = (kind, id) => `<button class="icon-btn" title="ส่งเอกสาร PDF เข้า Google Drive (ส่งซ้ำ = แทนไฟล์เดิม)" data-action="doc-drive" data-kind="${UI.esc(kind)}" data-id="${UI.esc(id)}">${UI.icon('cloud-upload', 'i16')}</button>`;

  window.Docs = { archive, button, _test: { source } };
})();
