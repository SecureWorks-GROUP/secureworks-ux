// Client waiver: the client reads and signs a waiver, either on the trade's
// phone or from a link the trade sends them, and the server files the signed
// PDF on the job (ops-api job_waivers, submit_job_waiver, create_waiver_link,
// cancel_waiver_link; secureworks-backend job_waivers.ts). The client's link
// page is sign-waiver.html at the root of this site.
// Route: #/job/<jobId>/waiver
//
// The wording shown is the server's; the app never words a waiver itself.
// Nothing is emailed or texted by the server and nothing is queued: a waiver
// that did not reach the office must never look saved, so a failure is shown
// in words and the button is pressed again. A retry reuses the same request
// id, so the server files one copy. A link goes out only through the phone's
// own Messages or share sheet, so the trade sees and sends it.
import { html, useState } from '../lib/h.js';
import { api } from '../lib/api.js';
import { useQuery, invalidate } from '../lib/store.js';
import { back, go } from '../lib/router.js';
import { Page, Section, Button, Field, KV, Skel, LoadError, toast, buzz, ask } from '../ui/kit.js';
import { CheckRow } from '../ui/report-kit.js';
import { DoneScreen, SigPad, uuid } from '../ui/paybits.js';

// <crew-waiver-core>
/** What still stops Save, in the words the trade sees. Empty means ready. */
export function waiverMissing(f, template) {
  const out = [];
  if (String(f.name || '').replace(/\s+/g, ' ').trim().length < 2) out.push('the client\'s full name');
  if (template && template.requires_custom_notes && String(f.notes || '').trim().length < 10) out.push('site notes saying what is being waived');
  if (f.ack !== true) out.push('the tick to say they have read it');
  if (!f.sig) out.push('the client\'s signature');
  if (template && template.requires_technician_signature && !f.techSig) out.push('your signature');
  return out;
}
/** What still stops Make the link. Empty means ready. */
export function waiverLinkMissing(f, template) {
  const out = [];
  if (template && template.requires_custom_notes && String(f.notes || '').trim().length < 10) out.push('site notes saying what is being waived');
  if (template && template.requires_technician_signature && !f.techSig) out.push('your signature');
  return out;
}
/** An sms: link that opens Messages with the text filled in. */
export function waiverSmsHref(phone, text) {
  const to = String(phone || '').replace(/[^0-9+]/g, '');
  return 'sms:' + to + '?&body=' + encodeURIComponent(String(text || ''));
}
export function waiverLinkLine(l) {
  let when = '';
  try { when = new Date(l.created_at).toLocaleString('en-AU', { timeZone: 'Australia/Perth', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }); } catch { when = ''; }
  if (l.status === 'signed') return 'Signed from the link';
  if (l.status === 'expired') return 'Link expired. Make a new one.';
  return 'Waiting for the client' + (when ? ' (link made ' + when + ')' : '');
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
  if (code === 'signer_not_authorised') return 'Not saved. Only the insured owner or their authorised representative can sign. A tenant cannot.';
  if (code === 'technician_signature_required') return 'Not saved. This form needs your signature too.';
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
  const [made, setMade] = useState(null);
  const toJob = () => back('/job/' + jobId);
  const data = q.data || {};
  const job = data.job || {};
  const where = [job.job_number, job.site_address, job.site_suburb].filter(Boolean).join(' · ');
  const reload = () => { invalidate('waivers:' + jobId); invalidate('job:' + jobId); };
  const again = () => { setDone(null); setMade(null); setForm(null); };

  if (done) {
    const w = done.waiver || {};
    const pdf = (done.document && done.document.pdf_url) || w.pdf_url || '';
    return html`<${DoneScreen} bar="Client waiver" title="Signed and filed on the job" lead=${`${w.title || 'Waiver'}. ${waiverSignedLine(w)}.`}
      foot=${html`<${Button} block class="big" onClick=${() => go('/job/' + jobId, { replace: true })}>Back to the job<//>`}>
      <p class="t-small" style="text-align:center">The office can see it on the job. Nothing was emailed or texted.</p>
      <div class="stack tight" style="width:100%">
        ${pdf ? html`<a class="btn line block" data-waiver-pdf href=${pdf} target="_blank" rel="noopener">Open the signed PDF</a>` : null}
        <${Button} kind="line" block onClick=${again}>Sign another<//>
      </div>
    <//>`;
  }

  if (made) return html`<${LinkReady} made=${made} phone=${made.client_phone || job.client_phone || ''} onDone=${() => go('/job/' + jobId, { replace: true })} onAnother=${again} />`;

  if (!q.data) {
    if (q.error) return html`<${Page} title="Client waiver" back="Job" onBack=${toJob}><${LoadError} error=${q.error} onRetry=${q.refetch} what="the waivers" /><//>`;
    return html`<${Page} title="Client waiver" back="Job" onBack=${toJob}><div class="block" style="display:grid;gap:12px"><${Skel} w="60%" h=${24} /><${Skel} h=${80} /><${Skel} h=${80} /></div><//>`;
  }

  if (form) return html`<${WaiverForm} jobId=${jobId} where=${where} roles=${data.signer_roles || []} f=${form} setF=${setForm}
    onBack=${() => { if (form.busy) return; if (form.mode) setForm((c) => ({ ...c, mode: null, error: '' })); else setForm(null); }}
    onSaved=${(res) => { reload(); setDone(res); buzz([10, 40, 10]); }}
    onLink=${(res) => { reload(); setMade(res); buzz([10, 40, 10]); }} />`;

  const templates = data.templates || [];
  const signed = data.waivers || [];
  const links = (data.links || []).filter((l) => l.status === 'pending' || l.status === 'expired');
  const titleOf = (type) => (templates.find((t) => t.type === type) || {}).title || 'Waiver';
  const roles = data.signer_roles || [];
  const start = (t) => { buzz(6); setForm({ template: t, mode: null, requestId: uuid(), name: job.client_name || '', role: (roles[0] && roles[0].value) || 'insured', notes: '', ack: false, sig: null, techSig: null, error: '', busy: false }); };
  return html`<${Page} title="Client waiver" back="Job" onBack=${toJob}>
    <div class="block" style="padding-top:16px">
      ${where ? html`<p class="t-small" data-waiver-where>${where}</p>` : null}
      <p class="t-small" style="margin-top:6px">Pick the form. The client signs it here on your phone, or you send them a link to sign on theirs. The signed copy is filed on the job.</p>
    </div>
    <${Section} label="Pick a form">
      <div class="block card">
        ${templates.map((t, i) => html`<button type="button" class="item" key=${t.type} data-waiver-pick=${i} onClick=${() => start(t)}>
          <span class="main"><b>${t.title}</b><span class="sub">${t.summary}</span></span><span class="side" aria-hidden="true">›</span>
        </button>`)}
      </div>
    <//>
    ${links.length ? html`<${Section} label="Links sent, not signed yet">
      <div class="block stack tight" data-waiver-links>
        ${links.map((l) => html`<${PendingLink} key=${l.id} link=${l} title=${titleOf(l.waiver_type)} jobId=${jobId} onChanged=${reload} />`)}
      </div>
    <//>` : null}
    ${signed.length ? html`<${Section} label="Already signed on this job">
      <div class="block card">
        ${signed.map((w) => html`<${KV} key=${w.id} k=${w.title} v=${waiverSignedLine(w) + (w.signed_via === 'link' ? ' (by link)' : '')} onClick=${w.pdf_url ? () => window.open(w.pdf_url, '_blank', 'noopener') : null} />`)}
      </div>
    <//>` : null}
  <//>`;
}

function PendingLink({ link, title, jobId, onChanged }) {
  const [busy, setBusy] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link.url); toast('Link copied'); } catch { toast('Could not copy. Press and hold the link to copy it.', { kind: 'bad' }); }
  };
  const stop = async () => {
    const yes = await ask({ title: 'Stop this link?', body: 'The client will no longer be able to sign from it.', yes: 'Stop the link', danger: true });
    if (!yes) return;
    setBusy(true);
    try { await api('cancel_waiver_link', null, { link_id: link.id }); toast('Link stopped'); onChanged(); } catch (err) { toast(waiverFailure(err).replace('Not saved.', 'Not stopped.'), { kind: 'bad' }); }
    setBusy(false);
  };
  return html`<div class="card pad" data-waiver-link=${link.id}>
    <b>${title}</b>
    <p class="t-small" style="margin-top:2px">${waiverLinkLine(link)}</p>
    ${link.url ? html`<div class="row" style="gap:8px;margin-top:10px">
      <${Button} kind="line" small onClick=${copy}>Copy link<//>
      <${Button} kind="line" small busy=${busy} onClick=${stop}>Stop<//>
    </div>` : null}
  </div>`;
}

function LinkReady({ made, phone, onDone, onAnother }) {
  const link = made.link || {};
  const text = made.message_text || link.url || '';
  let until = '';
  try { until = new Date(link.expires_at).toLocaleDateString('en-AU', { timeZone: 'Australia/Perth', weekday: 'short', day: 'numeric', month: 'short' }); } catch { until = ''; }
  const share = async () => {
    try {
      if (navigator.share) { await navigator.share({ title: 'Please sign', text }); return; }
      await navigator.clipboard.writeText(text);
      toast('Message copied. Paste it into a text or email.');
    } catch { /* closed the share sheet */ }
  };
  return html`<${DoneScreen} bar="Client waiver" title="Link ready to send" lead=${'Send it to the client. When they sign, the signed copy is filed on the job by itself.'}
    foot=${html`<${Button} block class="big" onClick=${onDone}>Back to the job<//>`}>
    <div class="card pad" style="width:100%;text-align:left" data-waiver-message><p class="t-small" style="white-space:pre-wrap">${text}</p></div>
    ${until ? html`<p class="t-small" style="text-align:center">The link works until ${until}. Nothing has been sent yet.</p>` : null}
    <div class="stack tight" style="width:100%">
      <a class="btn block" data-waiver-sms href=${waiverSmsHref(phone, text)}>${phone ? 'Text it to ' + phone : 'Text it to the client'}</a>
      <${Button} kind="line" block onClick=${share}>Share another way<//>
      <${Button} kind="line" block onClick=${onAnother}>Do another form<//>
    </div>
  <//>`;
}

function HowToSign({ t, where, onBack, pick }) {
  return html`<${Page} title="Client waiver" back="Forms" onBack=${onBack}>
    <div class="block" style="padding-top:16px">
      <h2 class="t-title" style="font-size:18px;line-height:24px">${t.title}</h2>
      ${where ? html`<p class="t-small" style="margin-top:4px">${where}</p>` : null}
      ${t.requires_technician_signature ? html`<p class="t-small" style="margin-top:8px">You sign this one too.</p>` : null}
    </div>
    <${Section} label="How will the client sign?">
      <div class="block card">
        <button type="button" class="item" data-waiver-mode="here" onClick=${() => pick('here')}>
          <span class="main"><b>Sign here now</b><span class="sub">Hand your phone to the client to read and sign.</span></span><span class="side" aria-hidden="true">›</span>
        </button>
        <button type="button" class="item" data-waiver-mode="link" onClick=${() => pick('link')}>
          <span class="main"><b>Send the client a link</b><span class="sub">They read and sign on their own phone. You text them the link.</span></span><span class="side" aria-hidden="true">›</span>
        </button>
      </div>
    <//>
  <//>`;
}

function WaiverForm({ jobId, where, roles, f, setF, onBack, onSaved, onLink }) {
  const t = f.template;
  const set = (patch) => setF((c) => ({ ...c, ...patch }));
  if (!f.mode) return html`<${HowToSign} t=${t} where=${where} onBack=${onBack} pick=${(mode) => { buzz(6); set({ mode, error: '' }); }} />`;
  const linkMode = f.mode === 'link';
  const need = linkMode ? waiverLinkMissing(f, t) : waiverMissing(f, t);
  const today = new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Perth', day: 'numeric', month: 'short', year: 'numeric' });
  const notes = String(f.notes || '').trim() || null;
  const save = async () => {
    if (f.busy || need.length) return;
    set({ busy: true, error: '' });
    try {
      const res = linkMode
        ? await api('create_waiver_link', null, {
          job_id: jobId, request_id: f.requestId, waiver_type: t.type, custom_notes: notes, technician_signature_png: f.techSig || null,
        })
        : await api('submit_job_waiver', null, {
          job_id: jobId, request_id: f.requestId, waiver_type: t.type,
          signer_name: String(f.name).replace(/\s+/g, ' ').trim(), signer_role: f.role || 'insured',
          acknowledged: f.ack === true, custom_notes: notes, signature_png: f.sig, technician_signature_png: f.techSig || null,
        });
      if (!res || res.ok !== true) throw Object.assign(new Error('Not saved'), { status: 500, body: res || {} });
      set({ busy: false });
      (linkMode ? onLink : onSaved)(res);
    } catch (err) {
      const words = waiverFailure(err);
      set({ busy: false, error: linkMode ? words.replace(/^Not saved\./, 'Link not made.').replace('press Save again', 'press Make the link again').replace('Press Save again', 'Press Make the link again') : words });
      toast(linkMode ? 'Link not made' : 'Not saved', { kind: 'bad' });
    }
  };
  const label = linkMode ? 'Make the link' : 'Save signed form';
  const foot = html`${f.error ? html`<p class="rp-footnote warn" role="alert" data-waiver-error>${f.error}</p>` : need.length ? html`<p class="rp-footnote" data-waiver-need>${waiverNeedLine(need)}</p>` : null}
    <${Button} block class="big" busy=${f.busy} disabled=${need.length > 0} data-waiver-save onClick=${save}>${label}<//>`;
  const techPad = t.requires_technician_signature
    ? html`<${Field} label="You sign here (technician)" hint=${linkMode ? 'Goes on the form with the client\'s signature' : 'Signed on ' + today}><div data-waiver-techsig><${SigPad} onChange=${(png) => set({ techSig: png, error: '' })} /></div><//>`
    : null;
  return html`<${Page} title="Client waiver" back="Back" onBack=${onBack} foot=${foot}>
    <div class="block" style="padding-top:16px">
      <h2 class="t-title" style="font-size:18px;line-height:24px">${t.title}</h2>
      ${where ? html`<p class="t-small" style="margin-top:4px">${where} · SecureWorks Group</p>` : null}
      ${linkMode ? html`<p class="t-small" style="margin-top:8px">The client reads this on their own phone and signs it there.</p>` : null}
    </div>
    <${Section} label=${linkMode ? 'What the client will read' : 'Please read'}>
      <div class="block card pad" data-waiver-wording>
        <ol style="margin:0;padding-left:20px;list-style:decimal;display:grid;gap:10px;font-size:14.5px;line-height:21px">${(t.clauses || []).map((c, i) => html`<li key=${i}>${c}</li>`)}</ol>
      </div>
    <//>
    <div class="block stack" style="margin-top:20px">
      <${Field} label=${t.requires_custom_notes ? 'Site notes (needed)' : 'Site notes (optional)'}><textarea class="input" rows="3" maxlength="4000" placeholder=${t.notes_placeholder || ''} value=${f.notes} data-waiver-notes onInput=${(e) => set({ notes: e.currentTarget.value, error: '' })} /><//>
      ${linkMode ? techPad : html`
        <${Field} label="Client's full name"><input class="input" autocomplete="off" maxlength="120" value=${f.name} data-waiver-name onInput=${(e) => set({ name: e.currentTarget.value, error: '' })} /><//>
        <${Field} label="Signing as" hint="Only the insured owner or their representative can sign. Not a tenant."><select class="input" value=${f.role} data-waiver-role onChange=${(e) => set({ role: e.currentTarget.value })}>${roles.map((r) => html`<option value=${r.value} key=${r.value}>${r.label}</option>`)}</select><//>
        <div class="card rp-rows" data-waiver-ack><${CheckRow} checked=${f.ack} label="I have read and understood this form and agree to it." onChange=${(v) => set({ ack: v, error: '' })} /></div>
        <${Field} label="Client signs here with a finger" hint=${'Signed on ' + today}><div data-waiver-sig><${SigPad} onChange=${(png) => set({ sig: png, error: '' })} /></div><//>
        ${techPad}
      `}
    </div>
  <//>`;
}
