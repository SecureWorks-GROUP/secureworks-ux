// Demo answers for the Client waiver screen (screens/waiver.js). The wording is a
// copy of tests/fixtures/job-waiver-templates.json, itself a copy of the server's
// (secureworks-backend job_waivers.ts): the live app always shows the server's.
import { registerDemo, fail } from './server.js';

const WAIVERS = {
  "templates": [
    {
      "type": "authority_to_proceed",
      "title": "Authority to Proceed, Remove and Dispose",
      "short_label": "Authority to Proceed",
      "summary": "The insured owner authorises access, invasive drying and removal of items that cannot be saved. The insured and the technician both sign. Use it every time we do invasive drying.",
      "requires_custom_notes": false,
      "requires_technician_signature": true,
      "notes_placeholder": "Optional: rooms affected, what will be lifted or opened, items to be removed.",
      "clauses": [
        "I am the insured owner of the property, or the owner's authorised representative, and I give SecureWorks Group access to the property to carry out the restoration works for this claim.",
        "I authorise SecureWorks Group to carry out any invasive works needed to dry, remediate or restore the property, such as lifting floor coverings, removing skirting or cabinetry, and opening wall, ceiling or floor linings.",
        "I authorise SecureWorks Group to remove and dispose of any contents, fixtures or building materials that cannot be saved.",
        "I am able to give this authority and I know of nothing that prevents me from giving it. A tenant or occupant who is not the owner cannot sign this form.",
        "I understand my insurer may not yet have approved the claim, and that removing and disposing of items does not mean the claim has been accepted.",
        "A list of the items removed will be given to my insurer, and a sample of any removed carpet or floor covering will be kept to show its quality, style and colour."
      ]
    },
    {
      "type": "restoration_equipment",
      "title": "Restoration Equipment & Structural Drying Waiver",
      "short_label": "Drying Equipment",
      "summary": "Covers power use, operating noise, keeping equipment switched on, and drying timeframes.",
      "requires_custom_notes": false,
      "requires_technician_signature": false,
      "notes_placeholder": "Optional: list rooms, equipment placed, or any client requests.",
      "clauses": [
        "I authorise SecureWorks Group to install, run, and monitor structural drying and dehumidification equipment (including air movers, dehumidifiers, and cavity drying equipment) at the property.",
        "I acknowledge that drying equipment uses household mains electricity and generates continuous operating noise and warm airflow while running.",
        "I agree not to switch off, unplug, relocate, cover, or tamper with installed drying equipment without first contacting SecureWorks Group. Switching equipment off may extend drying time, require additional site visits, or affect drying results.",
        "I acknowledge that drying timeframes depend on building materials, ambient conditions, and hidden moisture, and that follow-up moisture monitoring visits are required before equipment is removed.",
        "I will take reasonable care of SecureWorks Group equipment left on site and advise the office immediately if any unit trips power, leaks, or stops operating."
      ]
    },
    {
      "type": "invasive_access",
      "title": "Invasive Access & Strip-Out Authorisation",
      "short_label": "Invasive Access",
      "summary": "Authorises removing wardrobes, carpet, skirting, or wall linings to access and dry affected areas.",
      "requires_custom_notes": false,
      "requires_technician_signature": false,
      "notes_placeholder": "Optional: describe the exact wardrobe, wall, floor covering, or fixture being accessed.",
      "clauses": [
        "I authorise SecureWorks Group to carry out invasive access, removal, or strip-out works required to inspect, dry, or make safe the affected area (such as removing built-in cabinetry or wardrobes, lifting floor coverings, removing skirting boards, or opening wall, ceiling, or floor linings).",
        "I acknowledge that removing fixed joinery, tiles, trims, floor coverings, or wall linings may cause incidental damage to adjoining paint, plaster, silicone, or older fixtures even when reasonable care is taken.",
        "I acknowledge that reinstatement, repainting, re-tiling, or replacement of removed fixtures is not included in emergency attendance or drying works unless separately quoted and approved.",
        "I acknowledge that further hidden moisture, mould, structural defects, or non-compliant building work may be uncovered once the area is opened, and any additional works will be documented and quoted separately."
      ]
    },
    {
      "type": "refusal_of_works",
      "title": "Refusal of Recommended Works / Client Direction Disclaimer",
      "short_label": "Refusal of Works",
      "summary": "Records when a client declines recommended drying, strip-out, or repair steps.",
      "requires_custom_notes": false,
      "requires_technician_signature": false,
      "notes_placeholder": "Recommended: note exactly which recommended works the client declined.",
      "clauses": [
        "SecureWorks Group has explained the recommended inspection, access, strip-out, drying, or repair works for this site and the risks of not carrying them out.",
        "By my own direction, I have instructed SecureWorks Group not to proceed with some or all of the recommended works, as recorded in the site notes below.",
        "I acknowledge that declining or delaying recommended works may lead to ongoing moisture retention, secondary water damage, swelling, structural deterioration, odour, or microbial (mould) growth.",
        "I release SecureWorks Group from responsibility for secondary damage, incomplete drying, or further deterioration arising from my decision to decline or restrict the recommended works."
      ]
    },
    {
      "type": "general_waiver",
      "title": "General On-Site Job Waiver",
      "short_label": "General Waiver",
      "summary": "For any job-specific client acknowledgement or site instruction (requires site notes).",
      "requires_custom_notes": true,
      "requires_technician_signature": false,
      "notes_placeholder": "Required: clearly describe what is being waived or authorised on site.",
      "clauses": [
        "I confirm that I am authorised to give site instructions and sign this waiver for the property named on this job.",
        "I acknowledge the site-specific conditions, access limitations, or client directions recorded in the site notes below.",
        "I authorise SecureWorks Group to proceed strictly in accordance with the recorded site notes and acknowledge that SecureWorks Group is not responsible for pre-existing defects or outcomes arising from the conditions noted below."
      ]
    }
  ],
  "signer_roles": [
    {
      "value": "insured",
      "label": "Insured property owner"
    },
    {
      "value": "authorised_representative",
      "label": "Owner's authorised representative"
    }
  ]
};

const LINK_PAGE = 'https://secureworks-group.github.io/secureworks-ux/sign-waiver.html';

registerDemo((db) => {
  db.waivers = db.waivers || [];
  db.waiverLinks = db.waiverLinks || [];
  const seen = new Map();
  const linkSeen = new Map();
  const tech = (t) => Boolean(t && t.requires_technician_signature);
  return {
    job_waivers: (p) => {
      const j = db.job(p.job_id);
      if (!j) fail(404, { ok: false, error: 'Job not found', code: 'job_not_found' });
      return { ok: true, job: { id: j.id, job_number: j.job_number, site_address: j.site_address, site_suburb: j.site_suburb, client_name: j.client_name, client_phone: j.client_phone || '0400 000 000' },
        templates: WAIVERS.templates, signer_roles: WAIVERS.signer_roles,
        waivers: db.waivers.filter((w) => w.job_id === j.id),
        links: db.waiverLinks.filter((l) => l.job_id === j.id && l.status !== 'cancelled') };
    },
    submit_job_waiver: (p, b) => {
      const j = db.job(b.job_id);
      if (!j) fail(404, { ok: false, error: 'Job not found', code: 'job_not_found' });
      if (seen.has(b.request_id)) return { ...seen.get(b.request_id), idempotent_replay: true };
      const t = WAIVERS.templates.find((x) => x.type === b.waiver_type);
      if (!t) fail(400, { ok: false, error: 'Pick one of the waivers.', code: 'waiver_type_invalid' });
      if (b.signer_role === 'tenant' || b.signer_role === 'site_contact') fail(400, { ok: false, error: 'A tenant cannot sign this.', code: 'signer_not_authorised' });
      if (tech(t) && !b.technician_signature_png) fail(400, { ok: false, error: 'Your signature is needed too.', code: 'technician_signature_required' });
      const w = { id: 'w-' + (db.waivers.length + 1), job_id: j.id, waiver_type: t.type, title: t.title, signer_name: b.signer_name, signer_role: b.signer_role, signed_via: 'in_person', signed_at: new Date().toISOString(), pdf_url: '' };
      db.waivers.push(w);
      const res = { ok: true, idempotent_replay: false, waiver: w, document: { id: 'd-' + w.id, pdf_url: '' }, emailed: false, sms_sent: false };
      seen.set(b.request_id, res);
      return res;
    },
    create_waiver_link: (p, b) => {
      const j = db.job(b.job_id);
      if (!j) fail(404, { ok: false, error: 'Job not found', code: 'job_not_found' });
      if (linkSeen.has(b.request_id)) return { ...linkSeen.get(b.request_id), idempotent_replay: true };
      const t = WAIVERS.templates.find((x) => x.type === b.waiver_type);
      if (!t) fail(400, { ok: false, error: 'Pick one of the waivers.', code: 'waiver_type_invalid' });
      if (tech(t) && !b.technician_signature_png) fail(400, { ok: false, error: 'Your signature is needed too.', code: 'technician_signature_required' });
      const n = db.waiverLinks.length + 1;
      const token = 'demo' + String(n).padStart(4, '0') + 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
      const expires = new Date(Date.now() + 7 * 86400000).toISOString();
      const link = { id: 'l-' + n, job_id: j.id, waiver_type: t.type, title: t.title, status: 'pending', created_at: new Date().toISOString(), expires_at: expires, url: LINK_PAGE + '?t=' + token };
      db.waiverLinks.push(link);
      const first = String(j.client_name || '').trim().split(/\s+/)[0] || 'there';
      const res = { ok: true, idempotent_replay: false, link,
        message_text: 'Hi ' + first + ", it's Jean from SecureWorks Group. Please read and sign the " + t.title + ' for ' + (j.site_address || 'the property') + ' here: ' + link.url,
        client_phone: j.client_phone || '0400 000 000', sms_sent: false, emailed: false };
      linkSeen.set(b.request_id, res);
      return res;
    },
    cancel_waiver_link: (p, b) => {
      const l = db.waiverLinks.find((x) => x.id === b.link_id);
      if (!l) fail(404, { ok: false, error: 'Link not found', code: 'link_not_found' });
      if (l.status !== 'pending') fail(409, { ok: false, error: 'That link has already been used.', code: 'link_not_pending' });
      l.status = 'cancelled';
      return { ok: true, link: { ...l, url: null } };
    }
  };
});
