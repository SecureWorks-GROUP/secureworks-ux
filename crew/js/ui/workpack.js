// The installer work pack on a fencing job (#/job/<id>, Details). One press
// reads ops-api `my_installer_work_pack?job_id=<id>&format=pdf`
// (secureworks-backend docs/installer-work-pack-v1.md) and saves the PDF from a
// Blob inside the app, like the year pay summary. The server decides everything
// on it: the crew's total, the gate box, who is on the crew. The app sends only
// the job. A refusal or a failed read is said in words and nothing is saved.
// Behind the server switch trade_installer_work_pack_v1: while it is off the
// server answers `installer_work_pack_off` and the row says so.
import { html, useState } from '../lib/h.js';
import { apiBlob, previewing } from '../lib/api.js';
import { KV, toast, buzz } from './kit.js';

/** Words for a press that did not end in a file. */
export function workPackError(err) {
  if (!err) return 'Could not open the work pack. Try again.';
  if (err.offline) return 'No signal. Check your connection and try again.';
  if (err.name === 'AbortError') return 'That took too long. Try again.';
  switch (err.code) {
    case 'installer_work_pack_off': return 'Work packs are not switched on yet.';
    case 'not_allocated': return 'You are not on this job.';
    case 'job_type_unsupported':
    case 'scope_empty': return 'There is no work pack for this job.';
    case 'rate_card_missing': return 'The work pack is not set up yet. Ask the office.';
    case 'preview_read_only': return 'Open it as the trade to get the work pack.';
    default: return 'Could not open the work pack. Try again.';
  }
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** The "Work pack" row on a fencing job's Details card. */
export function WorkPackRow({ jobId, job }) {
  const [busy, setBusy] = useState(false);
  if (previewing()) return null;
  const name = `Work pack ${String((job && job.job_number) || 'job').replace(/[^A-Za-z0-9-]+/g, '')}.pdf`;
  const get = async () => {
    if (busy) return;
    setBusy(true); buzz(5);
    try {
      const blob = await apiBlob('my_installer_work_pack', { job_id: jobId, format: 'pdf' });
      saveBlob(blob, name);
      toast('Work pack saved. Look in your downloads.', { kind: 'ok' });
    } catch (err) {
      toast(workPackError(err), { kind: 'bad' });
    } finally {
      setBusy(false);
    }
  };
  return html`<${KV} k="Work pack" v=${busy ? 'Opening' : 'Crew total, fence and delivery (PDF)'} onClick=${get} nav />`;
}
