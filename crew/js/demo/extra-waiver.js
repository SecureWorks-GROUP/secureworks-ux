// Demo answers for the Client waiver screen (screens/waiver.js). The wording is a
// copy of tests/fixtures/job-waiver-templates.json, itself a copy of the server's
// (secureworks-backend job_waivers.ts): the live app always shows the server's.
import { registerDemo, fail } from './server.js';

const WAIVERS = {
  "templates": [
    {
      "type": "restoration_equipment",
      "title": "Restoration Equipment & Structural Drying Waiver",
      "short_label": "Drying Equipment",
      "summary": "Covers power use, operating noise, keeping equipment switched on, and drying timeframes.",
      "requires_custom_notes": false,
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
      "value": "client",
      "label": "Client"
    },
    {
      "value": "homeowner",
      "label": "Homeowner / Property Owner"
    },
    {
      "value": "tenant",
      "label": "Tenant / Occupant"
    },
    {
      "value": "authorised_representative",
      "label": "Authorised Representative"
    },
    {
      "value": "site_contact",
      "label": "Site Contact"
    }
  ]
};

registerDemo((db) => {
  db.waivers = db.waivers || [];
  const seen = new Map();
  return {
    job_waivers: (p) => {
      const j = db.job(p.job_id);
      if (!j) fail(404, { ok: false, error: 'Job not found', code: 'job_not_found' });
      return { ok: true, job: { id: j.id, job_number: j.job_number, site_address: j.site_address, site_suburb: j.site_suburb, client_name: j.client_name },
        templates: WAIVERS.templates, signer_roles: WAIVERS.signer_roles, waivers: db.waivers.filter((w) => w.job_id === j.id) };
    },
    submit_job_waiver: (p, b) => {
      const j = db.job(b.job_id);
      if (!j) fail(404, { ok: false, error: 'Job not found', code: 'job_not_found' });
      if (seen.has(b.request_id)) return { ...seen.get(b.request_id), idempotent_replay: true };
      const t = WAIVERS.templates.find((x) => x.type === b.waiver_type);
      if (!t) fail(400, { ok: false, error: 'Pick one of the waivers.', code: 'waiver_type_invalid' });
      const w = { id: 'w-' + (db.waivers.length + 1), job_id: j.id, waiver_type: t.type, title: t.title, signer_name: b.signer_name, signer_role: b.signer_role, signed_at: new Date().toISOString(), pdf_url: '' };
      db.waivers.push(w);
      const res = { ok: true, idempotent_replay: false, waiver: w, document: { id: 'd-' + w.id, pdf_url: '' }, emailed: false, sms_sent: false };
      seen.set(b.request_id, res);
      return res;
    }
  };
});
