// Operator Quality Sign-Off screen (Gate 3 of 3-Gate Closeout).
// Route: #/job/<jobId>/qa
import { html, useState } from '../lib/h.js';
import { api, friendly } from '../lib/api.js';
import { useQuery, invalidate } from '../lib/store.js';
import { useJob } from '../lib/data.js';
import { back } from '../lib/router.js';
import { jobTitle } from '../lib/model.js';
import { Page, Section, Button, Badge, Field, Skel, toast, buzz } from '../ui/kit.js';

export function OperatorQa({ jobId }) {
  const jobQ = useJob(jobId);
  const closeQ = useQuery('closeout:' + jobId, () => api('job_closeout_get', { job_id: jobId }), { ttl: 15_000 });
  const job = (jobQ.data && jobQ.data.job) || {};
  const closeout = (closeQ.data && closeQ.data.closeout) || {};
  const photos = (closeQ.data && closeQ.data.photos) || (jobQ.data && jobQ.data.media) || [];
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const clientKind = closeout.client_response_kind;
  const qaStatus = closeout.operator_qa_status || 'pending';
  const alreadyApproved = qaStatus === 'approved';

  const submit = async (decision) => {
    if (saving) return;
    if (decision === 'rectification_needed' && !note.trim()) {
      toast('Add a quick note saying what needs fixing first.', { kind: 'bad' });
      return;
    }
    setSaving(true);
    try {
      const res = await api('job_closeout_operator_qa', null, {
        job_id: jobId,
        decision,
        note: note.trim() || null,
      });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Could not save QA decision');
      invalidate('closeout:' + jobId);
      invalidate('pending-qa');
      invalidate('job:' + jobId);
      buzz(25);
      toast(decision === 'approved' ? 'Quality approved. Trade pay & final invoice unlocked.' : 'Sent back for rectification.', { kind: decision === 'approved' ? 'ok' : 'warn', ms: 5000 });
      back('/today');
    } catch (err) {
      toast(friendly(err), { kind: 'bad' });
    } finally {
      setSaving(false);
    }
  };

  const sendClientCheck = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await api('job_closeout_send_client_check', null, { job_id: jobId });
      if (!res || !res.ok) throw new Error((res && res.error) || 'Could not send client check');
      invalidate('closeout:' + jobId);
      toast('Client happy check sent.', { kind: 'ok' });
    } catch (err) {
      toast(friendly(err), { kind: 'bad' });
    } finally {
      setSaving(false);
    }
  };

  if (jobQ.loading && !jobQ.data) {
    return html`<${Page} title="Quality Sign-Off" back="Today" onBack=${() => back('/today')}><div class="block" style="display:grid;gap:12px"><${Skel} w="60%" h=${24} /><${Skel} h=${140} /></div><//>`;
  }

  return html`<${Page}
    title="Quality Sign-Off"
    sub=${jobTitle(job) || 'Finished job check'}
    back="Today"
    onBack=${() => back('/today')}
    right=${alreadyApproved ? html`<${Badge} kind="ok">QA Approved<//>` : clientKind === 'happy' ? html`<${Badge} kind="ok">Client happy<//>` : clientKind === 'needs_fix' ? html`<${Badge} kind="bad">Fix flagged<//>` : html`<${Badge} kind="hi">QA Needed<//>`}
    foot=${html`<div class="stack tight">
      <${Button} block class="big" busy=${saving} onClick=${() => submit('approved')}>
        ${alreadyApproved ? 'Update QA Approval' : 'Approve Quality & Release Pay'}
      <//>
      <${Button} block kind="line" disabled=${saving} onClick=${() => submit('rectification_needed')}>
        Send back for rectification
      <//>
    </div>`}
  >
    <div class="stack">
      <div class="block card pad">
        <div class="t-strong">${job.job_number || ''} ${job.client_name ? '· ' + job.client_name : ''}</div>
        <p class="t-small" style="margin-top:4px">${job.site_address || job.address || ''}</p>
        <p class="t-small" style="margin-top:8px;color:var(--orange);font-weight:700">
          ${alreadyApproved ? 'Quality approved. Trade pay and final invoice are released.' : 'Check the finished photos and client feedback. Approving unlocks trade pay and final invoicing.'}
        </p>
      </div>

      <${Section} label="1. Client Happy Check">
        <div class="block card pad stack tight">
          ${clientKind === 'happy'
            ? html`<div class="t-strong" style="color:var(--green)">Client confirmed happy${closeout.client_rating ? ' · ' + closeout.client_rating + '/5 stars' : ''}</div>`
            : clientKind === 'needs_fix'
            ? html`<div class="t-strong" style="color:var(--red)">Client requested a quick fix</div>`
            : html`<div class="t-small">${closeout.client_notice_sent_at ? 'Client link sent, waiting for their reply.' : 'Client check link has not been sent yet.'}</div>`}
          ${closeout.client_response_note ? html`<p class="t-small"><b>Client note:</b> ${closeout.client_response_note}</p>` : null}
          ${!clientKind ? html`<${Button} kind="line" small busy=${saving} onClick=${sendClientCheck}>${closeout.client_notice_sent_at ? 'Resend client happy link' : 'Send client happy link'}<//>` : null}
        </div>
      <//>

      <${Section} label=${`2. Finished Photos (${photos.length})`}>
        <div class="block card pad">
          ${photos.length ? html`<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px">
            ${photos.slice(0, 8).map((p) => html`<img key=${p.id} src=${p.storage_url || p.url} alt="Finished work" style="width:100%;height:124px;object-fit:cover;border-radius:10px;border:1px solid var(--line)" />`)}
          </div>` : html`<p class="t-small">No completion photos uploaded yet.</p>`}
        </div>
      <//>

      <${Section} label="3. Operator QA Note">
        <div class="block card pad">
          <${Field} label="Notes (required if sending back for rectification)">
            <textarea class="input" rows="3" placeholder="Workmanship looks spot-on, or list any rectification items..." value=${note} onInput=${(e) => setNote(e.currentTarget.value)} />
          <//>
        </div>
      <//>
    </div>
  <//>`;
}
export default OperatorQa;
