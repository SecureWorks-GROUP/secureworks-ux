// Pre-Order Site Check ($100 operator check-in before Dispatch orders materials).
// Route: #/job/<jobId>/site-check
import { html, useEffect, useState } from '../lib/h.js';
import { api, ApiError, friendly } from '../lib/api.js';
import { invalidate, useStore } from '../lib/store.js';
import { useJob } from '../lib/data.js';
import { back, go } from '../lib/router.js';
import { jobTitle } from '../lib/model.js';
import { pickPhotos, uploadPhoto } from '../lib/upload.js';
import { Page, Section, Button, Badge, Field, Picks, toast, buzz } from '../ui/kit.js';

const CLIENT_TYPES = [
  ['homeowner', 'Homeowner'],
  ['rental', 'Rental'],
  ['insurance', 'Insurance'],
  ['strata', 'Strata'],
  ['commercial', 'Commercial'],
  ['vacant', 'Vacant'],
];

const DROP_ZONES = [
  ['left_driveway', 'Left driveway'],
  ['right_driveway', 'Right driveway'],
  ['front_verge', 'Front verge'],
  ['side_access', 'Side access'],
  ['behind_gate', 'Behind gate'],
  ['carport', 'Carport / patio'],
  ['other', 'Other'],
];

function extractScopeMaterials(scope) {
  if (!scope || typeof scope !== 'object') return [];
  if (Array.isArray(scope.lines)) {
    return scope.lines.filter((l) => l && l.description).map((l) => ({
      description: String(l.description),
      qty: l.quantity != null ? `${l.quantity}${l.unit ? ' ' + l.unit : ''}` : '',
      colour: l.colour || '',
    }));
  }
  const j = scope.job || {};
  const runs = Array.isArray(j.runs) ? j.runs : [];
  if (runs.length) {
    return runs.map((r, i) => ({
      description: `${r.name || 'Run ' + (i + 1)} (${r.length || '?'} m · ${r.sheetHeight || 1800} mm)`,
      qty: '',
      colour: j.sheetColour || j.colour || '',
    }));
  }
  return [];
}

export function SiteCheck({ jobId }) {
  const user = useStore((s) => s.user);
  const q = useJob(jobId);
  const data = q.data || {};
  const job = data.job || {};
  const plan = data.delivery_plan || {};
  const check = data.site_check || {};
  const photos = (data.media || []).filter((m) => m && m.storage_url && m.media_type !== 'video');
  const scopeItems = extractScopeMaterials(job.scope_json);

  const [initDone, setInitDone] = useState(false);
  const [materialsOk, setMaterialsOk] = useState(true);
  const [materialsNotes, setMaterialsNotes] = useState('');
  const [measurementsNotes, setMeasurementsNotes] = useState('');
  const [clientType, setClientType] = useState('homeowner');
  const [dropZone, setDropZone] = useState('left_driveway');
  const [dropZoneNote, setDropZoneNote] = useState('');
  const [accessNotes, setAccessNotes] = useState('');
  const [atl, setAtl] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [pmName, setPmName] = useState('');
  const [pmEmail, setPmEmail] = useState('');
  const [dropPhotoPath, setDropPhotoPath] = useState('');
  const [dropPhotoUrl, setDropPhotoUrl] = useState('');
  const [pinX, setPinX] = useState(50);
  const [pinY, setPinY] = useState(55);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (initDone || !data.job) return;
    setClientType(plan.client_type || 'homeowner');
    setDropZone(plan.drop_zone || 'left_driveway');
    setDropZoneNote(plan.drop_zone_note || '');
    setAccessNotes(plan.access_notes || '');
    setAtl(Boolean(plan.authority_to_leave));
    setContactName(plan.site_contact_name || job.client_name || '');
    setContactPhone(plan.site_contact_phone || job.client_phone || '');
    setPmName(plan.pm_name || '');
    setPmEmail(plan.pm_email || '');
    setMaterialsNotes(check.materials_notes || '');
    setMeasurementsNotes(check.measurements_notes || '');
    if (plan.drop_photo_path) {
      setDropPhotoPath(plan.drop_photo_path);
      const match = photos.find((p) => p.storage_path === plan.drop_photo_path || p.storage_url === plan.drop_photo_path);
      if (match) setDropPhotoUrl(match.storage_url);
      else if (/^(https?:|\/|data:)/i.test(plan.drop_photo_path)) setDropPhotoUrl(plan.drop_photo_path);
      else if (photos.length) setDropPhotoUrl(photos[0].storage_url);
    }
    if (plan.drop_photo_pin_x != null) setPinX(Number(plan.drop_photo_pin_x));
    if (plan.drop_photo_pin_y != null) setPinY(Number(plan.drop_photo_pin_y));
    if (!plan.drop_photo_path && photos.length) {
      setDropPhotoUrl(photos[0].storage_url);
      setDropPhotoPath(photos[0].storage_path || photos[0].storage_url);
    }
    setInitDone(true);
  }, [data.job, initDone]);

  const addDropPhoto = async () => {
    const files = await pickPhotos({ multiple: false, camera: true });
    if (!files.length) return;
    setUploading(true);
    try {
      const r = await uploadPhoto(jobId, files[0], { phase: 'before', label: 'Drop zone' });
      const path = r.storagePath || r.storage_path || r.url || '';
      if (path) setDropPhotoPath(path);
      if (r.url || r.previewUrl) setDropPhotoUrl(r.url || r.previewUrl);
      toast('Drop zone photo added. Tap the photo to place the DROP HERE pin.', { kind: 'ok' });
    } catch (err) {
      toast(friendly(err), { kind: 'bad' });
    }
    setUploading(false);
  };

  const placePin = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(10, Math.min(95, ((e.clientY - rect.top) / rect.height) * 100));
    setPinX(Math.round(x));
    setPinY(Math.round(y));
    buzz(5);
  };

  const submit = async (status) => {
    setSaving(true);
    try {
      const res = await api('dispatch_v2_complete_site_check', null, {
        job_id: jobId,
        status,
        materials_verified: status === 'passed' ? materialsOk : false,
        materials_notes: materialsNotes.trim() || null,
        drop_zone_verified: Boolean(dropZone),
        measurements_notes: measurementsNotes.trim() || null,
        delivery_plan: {
          client_type: clientType,
          drop_zone: dropZone,
          drop_zone_note: dropZoneNote.trim() || null,
          access_notes: accessNotes.trim() || null,
          authority_to_leave: atl,
          site_contact_name: contactName.trim() || null,
          site_contact_phone: contactPhone.trim() || null,
          pm_name: pmName.trim() || null,
          pm_email: pmEmail.trim() || null,
          ...(dropPhotoPath ? { drop_photo_path: dropPhotoPath, drop_photo_pin_x: pinX, drop_photo_pin_y: pinY } : {}),
        },
      });
      invalidate('job:' + jobId);
      invalidate('sitechecks');
      invalidate('hours:');
      buzz(12);
      if (status === 'passed') {
        const msg = res.already_credited
          ? 'Site check updated and ready for Dispatch.'
          : 'Approved for Dispatch! $100 added to your weekly pay.';
        toast(msg, { kind: 'ok', ms: 5000 });
      } else {
        toast('Flagged for variation. Office has been notified.', { kind: 'warn', ms: 5000 });
      }
      go('/job/' + jobId, { replace: true });
    } catch (err) {
      toast(err instanceof ApiError ? friendly(err) : 'Could not save site check.', { kind: 'bad' });
    }
    setSaving(false);
  };

  const needsPm = ['rental', 'insurance', 'strata', 'commercial'].includes(clientType);
  const alreadyPassed = check.status === 'passed';

  return html`<${Page}
    title="Pre-Order Site Check"
    sub=${jobTitle(job) || 'Job check-up'}
    back="Job"
    onBack=${() => back('/job/' + jobId)}
    right=${alreadyPassed ? html`<${Badge} kind="ok">Approved<//>` : html`<${Badge} kind="hi">$100<//>`}
    foot=${html`<div class="stack tight">
      <${Button} block class="big" busy=${saving} onClick=${() => submit('passed')}>
        ${alreadyPassed ? 'Update site check' : 'Approve & Send to Dispatch ($100)'}
      <//>
      ${!alreadyPassed ? html`<${Button} block kind="line" disabled=${saving} onClick=${() => submit('variation_needed')}>
        Hold: variation needed before ordering
      <//>` : null}
    </div>`}
  >
    <div class="stack">
      <div class="block card pad">
        <div class="t-strong">${job.job_number || ''} ${job.client_name ? '· ' + job.client_name : ''}</div>
        <p class="t-small" style="margin-top:4px">${job.site_address || job.address || ''}</p>
        <p class="t-small" style="margin-top:8px;color:var(--orange);font-weight:700">
          ${alreadyPassed ? 'Approved for Dispatch. $100 credit logged.' : 'Confirm materials and drop zone on site. Approving sends this straight to Shaun and adds $100 to your weekly invoice.'}
        </p>
      </div>

      <${Section} label="1. Materials from Scope Engine">
        <div class="block card pad stack tight">
          ${scopeItems.length ? html`<ul style="margin:0;padding-left:18px;font-size:14px;display:grid;gap:6px">
            ${scopeItems.slice(0, 14).map((it, idx) => html`<li key=${idx}><b>${it.description}</b>${it.qty ? ' · ' + it.qty : ''}${it.colour ? ' (' + it.colour + ')' : ''}</li>`)}
          </ul>` : html`<p class="t-small">No pre-filled scope lines yet — note any confirmed measurements or materials below.</p>`}
          <label style="display:flex;align-items:center;gap:10px;padding-top:8px;font-weight:700;font-size:14px">
            <input type="checkbox" checked=${materialsOk} onChange=${(e) => setMaterialsOk(e.currentTarget.checked)} style="width:20px;height:20px;accent-color:var(--orange)" />
            <span>Checked measurements & happy to order</span>
          </label>
          <${Field} label="Material tweaks or extras for Shaun">
            <textarea class="input" rows="2" placeholder="Any length changes, colour tweaks, extra posts or flashings..." value=${materialsNotes} onInput=${(e) => setMaterialsNotes(e.currentTarget.value)} />
          <//>
          <${Field} label="Site & measurement notes">
            <textarea class="input" rows="2" placeholder="Heights, fall, obstructions, underground services..." value=${measurementsNotes} onInput=${(e) => setMeasurementsNotes(e.currentTarget.value)} />
          <//>
        </div>
      <//>

      <${Section} label="2. Client Type & Site Contact">
        <div class="block card pad stack tight">
          <${Field} label="Client type"><${Picks} value=${clientType} options=${CLIENT_TYPES} onChange=${setClientType} /><//>
          <div class="grid2">
            <${Field} label=${clientType === 'rental' ? 'Tenant name' : 'On-site contact'}>
              <input class="input" type="text" value=${contactName} placeholder="Name for driver" onInput=${(e) => setContactName(e.currentTarget.value)} />
            <//>
            <${Field} label="On-site mobile">
              <input class="input" type="tel" value=${contactPhone} placeholder="04.." onInput=${(e) => setContactPhone(e.currentTarget.value)} />
            <//>
          </div>
          ${needsPm ? html`<div class="grid2">
            <${Field} label=${clientType === 'rental' ? 'Property manager' : 'Manager / Assessor'}>
              <input class="input" type="text" value=${pmName} placeholder="Name" onInput=${(e) => setPmName(e.currentTarget.value)} />
            <//>
            <${Field} label="Manager email">
              <input class="input" type="email" value=${pmEmail} placeholder="email@company.com.au" onInput=${(e) => setPmEmail(e.currentTarget.value)} />
            <//>
          </div>` : null}
        </div>
      <//>

      <${Section} label="3. Material Drop Zone & Photo Pin">
        <div class="block card pad stack tight">
          <${Field} label="Where should the truck unload?"><${Picks} value=${dropZone} options=${DROP_ZONES} onChange=${setDropZone} /><//>
          <${Field} label="Drop zone instructions">
            <input class="input" type="text" value=${dropZoneNote} placeholder="e.g. Stack left of driveway, keep roller door clear" onInput=${(e) => setDropZoneNote(e.currentTarget.value)} />
          <//>
          <${Field} label="Truck access / gate code / powerlines">
            <input class="input" type="text" value=${accessNotes} placeholder="e.g. Narrow street, gate code 4421, call 30m prior" onInput=${(e) => setAccessNotes(e.currentTarget.value)} />
          <//>
          <label style="display:flex;align-items:center;gap:10px;font-weight:600;font-size:14px">
            <input type="checkbox" checked=${atl} onChange=${(e) => setAtl(e.currentTarget.checked)} style="width:20px;height:20px;accent-color:var(--orange)" />
            <span>Authority to Leave (okay to unload if unattended)</span>
          </label>
          ${dropPhotoUrl ? html`<div>
            <p class="t-small" style="margin-bottom:6px">Tap anywhere on the photo to move the <b>DROP HERE</b> pin:</p>
            <div onClick=${placePin} style="position:relative;border-radius:12px;overflow:hidden;border:1px solid var(--line);cursor:crosshair;">
              <img src=${dropPhotoUrl} alt="Drop zone" style="display:block;width:100%;max-height:260px;object-fit:cover;" />
              <div style=${`position:absolute;left:${pinX}%;top:${pinY}%;transform:translate(-50%,-100%);background:#F15A29;color:#fff;font-weight:800;font-size:11px;padding:4px 9px;border-radius:999px;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.35);pointer-events:none;white-space:nowrap;`}>DROP HERE</div>
            </div>
          </div>` : null}
          <${Button} kind="line" busy=${uploading} onClick=${addDropPhoto}>
            ${dropPhotoUrl ? 'Take new drop-zone photo' : 'Snap drop-zone photo'}
          <//>
        </div>
      <//>
    </div>
  <//>`;
}
