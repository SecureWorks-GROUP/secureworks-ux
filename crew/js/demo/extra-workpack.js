// Demo answer for ops-api my_installer_work_pack (secureworks-backend
// docs/installer-work-pack-v1.md): a small text PDF Blob for a fencing job the
// demo trade is on. `db.workPackRefuse = { status, code }` makes the next
// answers refuse, for the bad-path checks. Made-up figures only.
import { registerDemo, fail } from './server.js';

function pdfBlob(lines) {
  const esc = (s) => String(s).replace(/[\\()]/g, (c) => '\\' + c).replace(/[^\x20-\x7e]/g, '?');
  const ops = ['BT /F1 11 Tf 14 TL 40 800 Td'];
  lines.forEach((l) => ops.push(`(${esc(l)}) '`));
  ops.push('ET');
  const stream = ops.join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let out = '%PDF-1.4\n';
  const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + at.map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Blob([out], { type: 'application/pdf' });
}

registerDemo((db) => ({
  my_installer_work_pack(p) {
    const me = db.me;
    if (!me || !me.id) fail(401, { code: 'login_required' });
    if (db.workPackRefuse) fail(db.workPackRefuse.status, { code: db.workPackRefuse.code });
    const job = (db.jobs || []).find((j) => j.id === p.job_id);
    if (!job) fail(404, { code: 'job_not_found' });
    if (job.type !== 'fencing') fail(409, { code: 'job_type_unsupported' });
    return pdfBlob([
      'Installer work pack',
      `${job.job_number} / ${String(job.client_name || '').split(' ').slice(-1)[0]}`,
      'Labour allocated: $795.75',
      'Total for the whole crew named below.'
    ]);
  }
}));
