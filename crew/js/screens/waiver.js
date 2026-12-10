// Client waiver: the client reads and signs a waiver on the trade's phone, and
// the server files the signed PDF on the job (ops-api job_waivers and
// submit_job_waiver, secureworks-backend job_waivers.ts).
// Route: #/job/<jobId>/waiver
//
// The wording shown is the server's; the app never words a waiver itself.
// Nothing is emailed, texted or queued: a waiver that did not reach the office
// must never look saved, so a failure is shown in words and Save is pressed
// again. A retry reuses the same request id, so the server files one copy.
import { html, useState } from '../lib/h.js';
import { api } from '../lib/api.js';
import { useQuery, invalidate } from '../lib/store.js';
import { back, go } from '../lib/router.js';
import { Page, Section, Button, Field, KV, Skel, LoadError, toast, buzz } from '../ui/kit.js';
import { CheckRow } from '../ui/report-kit.js';
import { DoneScreen, SigPad, uuid } from '../ui/paybits.js';

// <crew-waiver-core>
/** What still stops Save, in the words the trade sees. Empty means ready. */
export function waiverMissing(f, template) {
  const out = [];
  if (String(f.name || '').replace(/\s+/g, ' ').trim().length < 2) out.push('the client\'s full name');
  if (template && template.requires_custom_notes && String(f.notes || '').trim().length < 10) out.push('site notes saying what is being waived');
  if (f.ack !== true) out.push('the tick to say they have read it');
  if (!f.sig) out.push('a signature');
  return out;
}
export function waiverNeedLine(list) {
  if (!list.length) return '';
  return 'Still needed: ' + (list.length === 1 ? list[0] : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]) + '.';
}
/** A refusal or failure in plain words, never a code on its own. */
export function waiverFailure(err) {
  const b = (err && err.body) || {};
  const code = b.code || (err && err.code) || '';
  if (err && err.offline) return 'Not saved. No signal. Check your connection and press Save again.';
  if (code === 'preview_read_only') return 'Not saved. You are viewing as a trade, so nothing can be saved.';
  if (err && err.status === 401) return 'Not saved. Your sign-in has expired. Sign in again, then press Save again.';
  if (err && err.status === 403) return 'Not saved. Only crew on this job can file a waiver on it. Ask the office to check you are on the job.';
  if (code === 'job_closed') return 'Not saved. This job is closed, so a waiver cannot be added to it.';
  if (code === 'waiver_request_conflict') return 'Not saved. Go back and start this waiver again.';
  const msg = b.error || b.userMessage || (err && err.message) || '';
  if (err && err.status >= 400 && err.status < 500 && msg) return 'Not saved. ' + msg;
  return 'Not saved. Something went wrong at the office end. Press Save again, and call the office if it keeps happening.';
}
export function waiverSignedLine(w) {
  let when = '';
  try { when = new Date(w.signed_at).toLocaleString('en-AU', { timeZone: 'Australia/Perth', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { when = ''; }
  return 'Signed by ' + (w.signer_name || 'the client') + (when ? ' on ' + when : '');
}
// </crew-waiver-core>

export function Waiver({ jobId }) {
  const q = useQuery('waivers:' + jobId, () => api('job_waivers', { job_id: jobId }), { ttl: 30000 });
  const [form, setForm] = useState(null);
  const [done, setDone] = useState(null);
  const toJob = () => back('/job/' + jobId);
  const data = q.data || {};
  const job = data.job || {};
  const where = [job.job_number, job.site_address, job.site_suburb].filter(Boolean).join(' · ');

  if (done) {
    const w = done.waiver || {};
    const pdf = (done.document && done.document.pdf_url) || w.pdf_url || '';
    return html`<${DoneScreen} bar="Client waiver" title="Signed and filed on the job" lead=${`${w.title || 'Waiver'}. ${waiverSignedLine(w)}.`}
      foot=${html`<${Button} block class="big" onClick=${() => go('/job/' + jobId, { replace: true })}>Back to the job<//>`}>
      <p class="t-small" style="text-align:center">The office can see it on the job. Nothing was emailed or texted.</p>
      <div class="stack tight" style="width:100%">
        ${pdf ? html`<a class="btn line block" data-waiver-pdf href=${pdf} target="_blank" rel="noopener">Open the signed PDF</a>` : null}
        <${Button} kind="line" block onClick=${() => { setDone(null); setForm(null); }}>Sign another<//>
      </div>
    <//>`;
  }

  if (!q.data) {
    if (q.error) return html`<${Page} title="Client waiver" back="Job" onBack=${toJob}><${LoadError} error=${q.error} onRetry=${q.refetch} what="the waivers" /><//>`;
    return html`<${Page} title="Client waiver" back="Job" onBack=${toJob}><div class="block" style="display:grid;gap:12px"><${Skel} w="60%" h=${24} /><${Skel} h=${80} /><${Skel} h=${80} /></div><//>`;
  }

  if (form) return html`<${WaiverForm} jobId=${jobId} where=${where} roles=${data.signer_roles || []} f=${form} setF=${setForm}
    onBack=${() => { if (!form.busy) setForm(null); }} onSaved=${(res) => { invalidate('waivers:' + jobId); invalidate('job:' + jobId); setDone(res); buzz([10, 40, 10]); }} />`;

  const templates = data.templates || [];
  const signed = data.waivers || [];
  const start = (t) => { buzz(6); setForm({ template: t, requestId: uuid(), name: job.client_name || '', role: 'client', notes: '', ack: false, sig: null, error: '', busy: false }); };
  return html`<${Page} title="Client waiver" back="Job" onBack=${toJob}>
    <div class="block" style="padding-top:16px">
      ${where ? html`<p class="t-small" data-waiver-where>${where}</p>` : null}
      <p class="t-small" style="margin-top:6px">Pick the waiver, then hand the phone to the client to read and sign. The signed copy is filed on the job. Nothing is emailed or texted.</p>
    </div>
    <${Section} label="Pick a waiver">
      <div class="block card">
        ${templates.map((t, i) => html`<button type="button" class="item" key=${t.type} data-waiver-pick=${i} onClick=${() => start(t)}>
          <span class="main"><b>${t.title}</b><span class="sub">${t.summary}</span></span><span class="side" aria-hidden="true">›</span>
        </button>`)}
      </div>
    <//>
    ${signed.length ? html`<${Section} label="Already signed on this job">
      <div class="block card">
        ${signed.map((w) => html`<${KV} key=${w.id} k=${w.title} v=${waiverSignedLine(w)} onClick=${w.pdf_url ? () => window.open(w.pdf_url, '_blank', 'noopener') : null} />`)}
      </div>
    <//>` : null}
  <//>`;
}

function WaiverForm({ jobId, where, roles, f, setF, onBack, onSaved }) {
  const t = f.template;
  const set = (patch) => setF((c) => ({ ...c, ...patch }));
  const need = waiverMissing(f, t);
  const today = new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Perth', day: 'numeric', month: 'short', year: 'numeric' });
  const save = async () => {
    if (f.busy || need.length) return;
    set({ busy: true, error: '' });
    try {
      const res = await api('submit_job_waiver', null, {
        job_id: jobId, request_id: f.requestId, waiver_type: t.type,
        signer_name: String(f.name).replace(/\s+/g, ' ').trim(), signer_role: f.role || 'client',
        acknowledged: f.ack === true, custom_notes: String(f.notes || '').trim() || null, signature_png: f.sig,
      });
      if (!res || res.ok !== true) throw Object.assign(new Error('Not saved'), { status: 500, body: res || {} });
      set({ busy: false });
      onSaved(res);
    } catch (err) {
      set({ busy: false, error: waiverFailure(err) });
      toast('Not saved', { kind: 'bad' });
    }
  };
  const foot = html`${f.error ? html`<p class="rp-footnote warn" role="alert" data-waiver-error>${f.error}</p>` : need.length ? html`<p class="rp-footnote" data-waiver-need>${waiverNeedLine(need)}</p>` : null}
    <${Button} block class="big" busy=${f.busy} disabled=${need.length > 0} data-waiver-save onClick=${save}>Save signed waiver<//>`;
  return html`<${Page} title="Client waiver" back="Waivers" onBack=${onBack} foot=${foot}>
    <div class="block" style="padding-top:16px">
      <h2 class="t-title" style="font-size:18px;line-height:24px">${t.title}</h2>
      ${where ? html`<p class="t-small" style="margin-top:4px">${where} · SecureWorks Group</p>` : null}
    </div>
    <${Section} label="Please read">
      <div class="block card pad" data-waiver-wording>
        <ol style="margin:0;padding-left:20px;list-style:decimal;display:grid;gap:10px;font-size:14.5px;line-height:21px">${(t.clauses || []).map((c, i) => html`<li key=${i}>${c}</li>`)}</ol>
      </div>
    <//>
    <div class="block stack" style="margin-top:20px">
      <${Field} label=${t.requires_custom_notes ? 'Site notes (needed)' : 'Site notes (optional)'}><textarea class="input" rows="3" maxlength="4000" placeholder=${t.notes_placeholder || ''} value=${f.notes} data-waiver-notes onInput=${(e) => set({ notes: e.currentTarget.value, error: '' })} /><//>
      <${Field} label="Client's full name"><input class="input" autocomplete="off" maxlength="120" value=${f.name} data-waiver-name onInput=${(e) => set({ name: e.currentTarget.value, error: '' })} /><//>
      <${Field} label="Signing as"><select class="input" value=${f.role} data-waiver-role onChange=${(e) => set({ role: e.currentTarget.value })}>${roles.map((r) => html`<option value=${r.value} key=${r.value}>${r.label}</option>`)}</select><//>
      <div class="card rp-rows" data-waiver-ack><${CheckRow} checked=${f.ack} label="I have read and understood this waiver and agree to it." onChange=${(v) => set({ ack: v, error: '' })} /></div>
      <${Field} label="Client signs here with a finger" hint=${'Signed on ' + today}><div data-waiver-sig><${SigPad} onChange=${(png) => set({ sig: png, error: '' })} /></div><//>
    </div>
  <//>`;
}
