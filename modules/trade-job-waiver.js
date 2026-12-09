// On-site client waiver for the Trade app (secureworks-backend PR #1747,
// ops-api job_waivers / submit_job_waiver).
//
// The trade picks a waiver, hands the phone to the client, the client reads
// the wording, types their name, ticks the box and signs. The server files a
// signed PDF on the job and records it. Nothing is emailed or texted.
// Nothing is queued offline: a waiver that did not reach the office must never
// look saved, so a failure is shown in words and Save is pressed again (the
// same request id is reused, so a retry never files a second copy).
//
// Rules live in the pure TradeJobWaiverCore between the sentinels so they can
// be checked without a browser (tests/unit/trade-job-waiver.test.cjs).
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TradeJobWaiver = api;
  root.TradeJobWaiverCore = api.core;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // <trade-job-waiver-core>
  var core = {};

  core.roleLabel = function (roles, value) {
    var list = Array.isArray(roles) ? roles : [];
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].value === value) return list[i].label || value;
    }
    return value || '';
  };

  // What still stops Save, in the words the trade sees. Empty means ready.
  core.missing = function (state, template) {
    var out = [];
    var name = String((state && state.signerName) || '').replace(/\s+/g, ' ').trim();
    var notes = String((state && state.notes) || '').trim();
    if (name.length < 2) out.push('the client\'s full name');
    if (template && template.requires_custom_notes && notes.length < 10) out.push('site notes saying what is being waived');
    if (!(state && state.acknowledged === true)) out.push('the tick to say they have read it');
    if (!(state && state.hasSignature === true)) out.push('a signature');
    return out;
  };

  core.missingSentence = function (list) {
    if (!list || !list.length) return '';
    if (list.length === 1) return 'Still needed: ' + list[0] + '.';
    return 'Still needed: ' + list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1] + '.';
  };

  core.body = function (jobId, requestId, template, state, signaturePng) {
    return {
      job_id: jobId,
      request_id: requestId,
      waiver_type: template.type,
      signer_name: String(state.signerName || '').replace(/\s+/g, ' ').trim(),
      signer_role: state.signerRole || 'client',
      acknowledged: state.acknowledged === true,
      custom_notes: String(state.notes || '').trim() || null,
      signature_png: signaturePng,
    };
  };

  // A refusal or failure in plain words. Never a code on its own.
  core.failureText = function (err) {
    var body = (err && err.body) || {};
    var code = body.code || (err && err.code) || '';
    var serverMsg = body.error || (err && err.message) || '';
    if (code === 'view_only') return 'Not saved. This job belongs to another crew, so it is view only.';
    if (err && err.status === 401) return 'Not saved. Your sign-in has expired. Sign in again, then press Save again.';
    if (err && err.status === 403) return 'Not saved. Only crew on this job can file a waiver on it. Ask the office to check you are on the job.';
    if (code === 'job_closed') return 'Not saved. This job is closed, so a waiver cannot be added to it.';
    if (code === 'waiver_request_conflict') return 'Not saved. Close this waiver and start it again.';
    if (!err || !err.status) return 'Not saved. Could not reach the office. Check your signal and press Save again.';
    if (err.status >= 400 && err.status < 500 && serverMsg) return 'Not saved. ' + serverMsg;
    return 'Not saved. Something went wrong at the office end. Press Save again, and call the office if it keeps happening.';
  };

  core.listFailureText = function (err) {
    if (err && err.status === 403) return 'You are not on this job, so its waivers cannot be shown.';
    if (!err || !err.status) return 'Could not reach the office to load waivers. Check your signal and try again.';
    return 'Waivers could not be loaded right now. Try again in a moment.';
  };

  core.signedLine = function (w) {
    var when = '';
    try {
      when = new Date(w.signed_at).toLocaleString('en-AU', {
        timeZone: 'Australia/Perth', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
      });
    } catch (e) { when = String(w.signed_at || ''); }
    return 'Signed by ' + (w.signer_name || 'client') + (when ? ' on ' + when : '');
  };

  core.newRequestId = function () {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
    });
  };
  // </trade-job-waiver-core>

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var CSS = '' +
    '.jw-ov{position:fixed;inset:0;z-index:9000;background:rgba(15,23,42,.45);display:flex;align-items:flex-end;justify-content:center}' +
    '.jw-sheet{background:#fff;width:100%;max-width:640px;max-height:100%;overflow:auto;border-radius:16px 16px 0 0;padding:16px 16px 28px;font-family:var(--sw-font,system-ui,sans-serif);color:var(--sw-dark,#1f2937)}' +
    '@media(min-width:700px){.jw-ov{align-items:center}.jw-sheet{border-radius:16px;max-height:92vh}}' +
    '.jw-top{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}' +
    '.jw-top h2{font-size:18px;margin:0}' +
    '.jw-x{background:none;border:none;font-size:15px;font-weight:600;color:var(--sw-mid,#475569);min-height:44px;padding:0 6px;cursor:pointer}' +
    '.jw-sub{font-size:13px;color:var(--sw-text-sec,#64748b);margin:0 0 12px}' +
    '.jw-pick{display:block;width:100%;text-align:left;background:#fff;border:1px solid var(--sw-border,#e2e8f0);border-radius:12px;padding:12px 14px;margin-bottom:8px;cursor:pointer;min-height:44px;font:inherit;color:inherit}' +
    '.jw-pick b{display:block;font-size:15px;margin-bottom:2px}' +
    '.jw-pick span{font-size:13px;color:var(--sw-text-sec,#64748b)}' +
    '.jw-done{border:1px solid var(--sw-border,#e2e8f0);border-radius:10px;padding:10px 12px;margin-bottom:8px;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:10px}' +
    '.jw-done a{white-space:nowrap;font-weight:600;color:var(--sw-mid,#334155)}' +
    '.jw-h3{font-size:13px;font-weight:700;margin:16px 0 8px;color:var(--sw-text-sec,#64748b);text-transform:uppercase;letter-spacing:.04em}' +
    '.jw-doc{border:1px solid var(--sw-border,#e2e8f0);border-radius:12px;padding:14px;background:#f8fafc}' +
    '.jw-doc h3{font-size:16px;margin:0 0 4px}' +
    '.jw-doc .jw-job{font-size:12px;color:var(--sw-text-sec,#64748b);margin-bottom:10px}' +
    '.jw-doc ol{margin:0;padding-left:20px}' +
    '.jw-doc li{font-size:14px;line-height:1.45;margin-bottom:8px}' +
    '.jw-f{display:block;font-size:13px;font-weight:600;margin:12px 0 4px}' +
    '.jw-in{display:block;width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--sw-border,#e2e8f0);border-radius:8px;font-size:16px;font-family:inherit;min-height:44px;background:#fff}' +
    'textarea.jw-in{min-height:72px;resize:vertical}' +
    '.jw-ack{display:flex;gap:10px;align-items:flex-start;margin:14px 0 4px;font-size:14px;line-height:1.4}' +
    '.jw-ack input{width:22px;height:22px;flex:0 0 auto;margin-top:1px}' +
    '.jw-pad{position:relative;border:2px dashed var(--sw-border,#cbd5e1);border-radius:10px;background:#fff;height:180px;touch-action:none}' +
    '.jw-pad canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}' +
    '.jw-pad .jw-hint{position:absolute;left:0;right:0;bottom:10px;text-align:center;font-size:12px;color:#94a3b8;pointer-events:none}' +
    '.jw-pad .jw-line{position:absolute;left:16px;right:16px;bottom:34px;border-bottom:1px solid #cbd5e1;pointer-events:none}' +
    '.jw-row{display:flex;justify-content:space-between;align-items:center;margin-top:6px}' +
    '.jw-clear{background:none;border:none;color:var(--sw-mid,#475569);font-weight:600;font-size:14px;min-height:44px;cursor:pointer;padding:0 4px}' +
    '.jw-need{font-size:13px;color:var(--sw-text-sec,#64748b);margin:12px 0 8px;min-height:18px}' +
    '.jw-err{font-size:13px;color:#b91c1c;background:#fdecea;border-radius:8px;padding:10px 12px;margin:10px 0}' +
    '.jw-save{display:block;width:100%;min-height:48px;border:none;border-radius:10px;background:var(--sw-dark,#1f2937);color:#fff;font-size:16px;font-weight:700;cursor:pointer}' +
    '.jw-save[disabled]{opacity:.45;cursor:default}' +
    '.jw-ok{text-align:center;padding:12px 4px}' +
    '.jw-ok .jw-tick{width:56px;height:56px;border-radius:50%;background:#dcfce7;color:#15803d;font-size:30px;line-height:56px;margin:8px auto 12px}' +
    '.jw-ok p{font-size:14px;color:var(--sw-text-sec,#64748b);margin:6px 0}' +
    '.jw-btn2{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 16px;border:1px solid var(--sw-border,#e2e8f0);border-radius:10px;background:#fff;font-weight:600;font-size:14px;color:inherit;text-decoration:none;margin:6px 4px;cursor:pointer}';

  function ensureCss() {
    if (document.getElementById('jwCss')) return;
    var s = document.createElement('style');
    s.id = 'jwCss';
    s.textContent = CSS;
    document.head.appendChild(s);
  }

  // A signature pad drawn with pointer events, at device resolution.
  function SigPad(canvas, onChange) {
    var ctx = canvas.getContext('2d');
    var drawing = false;
    var last = null;
    var self = this;
    self.hasStrokes = false;
    function size() {
      var r = canvas.getBoundingClientRect();
      var dpr = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#0f172a';
    }
    function pt(e) {
      var r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      drawing = true;
      last = pt(e);
      try { canvas.setPointerCapture(e.pointerId); } catch (x) {}
      ctx.beginPath();
      ctx.arc(last.x, last.y, 1.1, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drawing) return;
      e.preventDefault();
      var p = pt(e);
      ctx.beginPath();
      ctx.moveTo(last.x, last.y);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      last = p;
      if (!self.hasStrokes) { self.hasStrokes = true; onChange(); }
    });
    function end() { drawing = false; last = null; }
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('pointerleave', end);
    self.clear = function () {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      self.hasStrokes = false;
      onChange();
    };
    self.png = function () { return canvas.toDataURL('image/png'); };
    size();
  }

  var state = null;

  function close() {
    if (state && state.busy) return;
    var ov = document.getElementById('jwOverlay');
    if (ov) ov.remove();
    document.removeEventListener('keydown', onKey);
    state = null;
  }
  function onKey(e) { if (e.key === 'Escape' && state && !state.busy) close(); }

  function sheet(inner) {
    var ov = document.getElementById('jwOverlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'jwOverlay';
      ov.className = 'jw-ov';
      ov.setAttribute('role', 'dialog');
      ov.setAttribute('aria-modal', 'true');
      ov.setAttribute('aria-label', 'Client waiver');
      ov.addEventListener('click', function (e) { if (e.target === ov && state && !state.busy) close(); });
      document.body.appendChild(ov);
      document.addEventListener('keydown', onKey);
    }
    ov.innerHTML = '<div class="jw-sheet" data-jw-sheet>' + inner + '</div>';
    var x = ov.querySelector('[data-jw-close]');
    if (x) x.addEventListener('click', close);
    return ov;
  }

  function header(title, back) {
    return '<div class="jw-top">' +
      (back ? '<button class="jw-x" data-jw-back>&larr; Back</button>' : '<h2>' + esc(title) + '</h2>') +
      '<button class="jw-x" data-jw-close>Close</button></div>' +
      (back ? '<h2 style="font-size:18px;margin:0 0 6px">' + esc(title) + '</h2>' : '');
  }

  function jobLine() {
    var j = (state && state.job) || {};
    return [j.job_number, j.site_address, j.site_suburb].filter(Boolean).map(esc).join(' &middot; ');
  }

  function renderList() {
    var h = header('Client waiver');
    if (state.loading) {
      sheet(h + '<p class="jw-sub">Loading waivers&hellip;</p>');
      return;
    }
    if (state.loadError) {
      sheet(h + '<div class="jw-err">' + esc(state.loadError) + '</div><button class="jw-btn2" data-jw-retry>Try again</button>');
      document.querySelector('[data-jw-retry]').addEventListener('click', function () { load(); });
      return;
    }
    h += '<p class="jw-sub">' + jobLine() + '</p>';
    h += '<p class="jw-sub">Pick the waiver, then hand the phone to the client to read and sign. The signed copy is filed on the job. Nothing is emailed or texted.</p>';
    (state.templates || []).forEach(function (t, i) {
      h += '<button class="jw-pick" data-jw-pick="' + i + '"><b>' + esc(t.title) + '</b><span>' + esc(t.summary) + '</span></button>';
    });
    if (state.waivers && state.waivers.length) {
      h += '<div class="jw-h3">Already signed on this job</div>';
      state.waivers.forEach(function (w) {
        h += '<div class="jw-done"><div><b>' + esc(w.title) + '</b><br><span style="color:var(--sw-text-sec,#64748b)">' + esc(core.signedLine(w)) + '</span></div>' +
          (w.pdf_url ? '<a href="' + esc(w.pdf_url) + '" target="_blank" rel="noopener">Open PDF</a>' : '') + '</div>';
      });
    }
    sheet(h);
    Array.prototype.forEach.call(document.querySelectorAll('[data-jw-pick]'), function (b) {
      b.addEventListener('click', function () { startForm(state.templates[+b.getAttribute('data-jw-pick')]); });
    });
  }

  function startForm(template) {
    state.form = {
      template: template,
      requestId: core.newRequestId(),
      signerName: (state.job && state.job.client_name) || '',
      signerRole: 'client',
      notes: '',
      acknowledged: false,
      hasSignature: false,
      error: '',
    };
    renderForm();
  }

  function refreshNeed() {
    var f = state.form;
    var need = core.missing(f, f.template);
    var el = document.getElementById('jwNeed');
    if (el) el.textContent = core.missingSentence(need);
    var btn = document.getElementById('jwSave');
    if (btn) btn.disabled = need.length > 0 || state.busy;
  }

  function renderForm() {
    var f = state.form;
    var t = f.template;
    var h = header(t.title, true);
    h += '<p class="jw-sub">' + jobLine() + '</p>';
    h += '<div class="jw-doc"><h3>' + esc(t.title) + '</h3><div class="jw-job">SecureWorks Group</div><ol>';
    t.clauses.forEach(function (c) { h += '<li>' + esc(c) + '</li>'; });
    h += '</ol></div>';
    h += '<label class="jw-f" for="jwNotes">Site notes' + (t.requires_custom_notes ? ' (needed)' : ' (optional)') + '</label>';
    h += '<textarea class="jw-in" id="jwNotes" maxlength="4000" placeholder="' + esc(t.notes_placeholder) + '">' + esc(f.notes) + '</textarea>';
    h += '<label class="jw-f" for="jwName">Client&rsquo;s full name</label>';
    h += '<input class="jw-in" id="jwName" autocomplete="off" maxlength="120" value="' + esc(f.signerName) + '">';
    h += '<label class="jw-f" for="jwRole">Signing as</label><select class="jw-in" id="jwRole">';
    (state.roles || []).forEach(function (r) {
      h += '<option value="' + esc(r.value) + '"' + (r.value === f.signerRole ? ' selected' : '') + '>' + esc(r.label) + '</option>';
    });
    h += '</select>';
    h += '<label class="jw-ack"><input type="checkbox" id="jwAck"' + (f.acknowledged ? ' checked' : '') + '><span>I have read and understood this waiver and agree to it.</span></label>';
    h += '<div class="jw-f">Signature</div>';
    h += '<div class="jw-pad"><canvas id="jwPad" aria-label="Signature pad"></canvas><div class="jw-line"></div><div class="jw-hint">Sign above the line</div></div>';
    h += '<div class="jw-row"><span style="font-size:12px;color:var(--sw-text-sec,#64748b)">Signed on ' + esc(new Date().toLocaleDateString('en-AU', { timeZone: 'Australia/Perth', day: 'numeric', month: 'short', year: 'numeric' })) + '</span><button class="jw-clear" id="jwClear">Clear signature</button></div>';
    h += f.error ? '<div class="jw-err" role="alert">' + esc(f.error) + '</div>' : '';
    h += '<div class="jw-need" id="jwNeed" aria-live="polite"></div>';
    h += '<button class="jw-save" id="jwSave" disabled>' + (state.busy ? 'Saving&hellip;' : 'Save signed waiver') + '</button>';
    sheet(h);

    document.querySelector('[data-jw-back]').addEventListener('click', function () { if (!state.busy) { state.form = null; renderList(); } });
    var pad = new SigPad(document.getElementById('jwPad'), function () { f.hasSignature = pad.hasStrokes; refreshNeed(); });
    state.pad = pad;
    f.hasSignature = false;
    document.getElementById('jwClear').addEventListener('click', function () { pad.clear(); });
    document.getElementById('jwNotes').addEventListener('input', function (e) { f.notes = e.target.value; refreshNeed(); });
    document.getElementById('jwName').addEventListener('input', function (e) { f.signerName = e.target.value; refreshNeed(); });
    document.getElementById('jwRole').addEventListener('change', function (e) { f.signerRole = e.target.value; });
    document.getElementById('jwAck').addEventListener('change', function (e) { f.acknowledged = e.target.checked; refreshNeed(); });
    document.getElementById('jwSave').addEventListener('click', save);
    refreshNeed();
  }

  function save() {
    var f = state.form;
    if (state.busy || core.missing(f, f.template).length) return;
    state.busy = true;
    var btn = document.getElementById('jwSave');
    if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
    var body = core.body(state.jobId, f.requestId, f.template, f, state.pad.png());
    state.api('submit_job_waiver', null, body).then(function (res) {
      state.busy = false;
      if (!res || res.ok !== true) throw { status: 500, body: res || {} };
      state.waivers = [res.waiver].concat((state.waivers || []).filter(function (w) { return w.id !== res.waiver.id; }));
      renderDone(res);
      if (state.onSaved) { try { state.onSaved(res); } catch (e) {} }
    }).catch(function (err) {
      state.busy = false;
      var errEl = document.querySelector('.jw-err');
      var msg = core.failureText(err);
      f.error = msg;
      if (errEl) errEl.textContent = msg;
      else {
        var need = document.getElementById('jwNeed');
        if (need) {
          var d = document.createElement('div');
          d.className = 'jw-err';
          d.setAttribute('role', 'alert');
          d.textContent = msg;
          need.parentNode.insertBefore(d, need);
        }
      }
      if (btn) btn.textContent = 'Save signed waiver';
      refreshNeed();
    });
  }

  function renderDone(res) {
    var w = res.waiver || {};
    var pdf = (res.document && res.document.pdf_url) || w.pdf_url || '';
    var h = header('Client waiver');
    h += '<div class="jw-ok"><div class="jw-tick">&#10003;</div>';
    h += '<h2 style="font-size:18px;margin:0 0 6px">Signed and filed on the job</h2>';
    h += '<p>' + esc(w.title || '') + '</p><p>' + esc(core.signedLine(w)) + '</p>';
    h += '<p>The office can see it on the job. Nothing was emailed or texted.</p>';
    if (pdf) h += '<a class="jw-btn2" href="' + esc(pdf) + '" target="_blank" rel="noopener">Open the signed PDF</a>';
    h += '<button class="jw-btn2" data-jw-another>Sign another</button><button class="jw-btn2" data-jw-close>Done</button></div>';
    state.form = null;
    sheet(h);
    document.querySelector('[data-jw-another]').addEventListener('click', renderList);
  }

  function load() {
    state.loading = true;
    state.loadError = '';
    renderList();
    state.api('job_waivers', { job_id: state.jobId }).then(function (res) {
      state.loading = false;
      if (!res || res.ok !== true) throw { status: 500 };
      state.job = res.job || {};
      state.templates = res.templates || [];
      state.roles = res.signer_roles || [];
      state.waivers = res.waivers || [];
      renderList();
    }).catch(function (err) {
      state.loading = false;
      state.loadError = core.listFailureText(err);
      renderList();
    });
  }

  // opts: { jobId, api(action, params, body) -> Promise, onSaved? }
  function open(opts) {
    if (!opts || !opts.jobId || typeof opts.api !== 'function') return;
    ensureCss();
    state = { jobId: opts.jobId, api: opts.api, onSaved: opts.onSaved || null, busy: false };
    load();
  }

  function cardHtml() {
    return '<div class="detail-section" data-job-waiver style="border:1px solid var(--sw-border);border-radius:10px;padding:12px 14px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">' +
      '<div><div style="font-weight:700;font-size:14px;color:var(--sw-dark)">Client waiver</div>' +
      '<div style="font-size:12px;color:var(--sw-text-sec);margin-top:2px">Have the client read and sign a waiver on this phone. The signed copy is filed on the job.</div></div>' +
      '<button class="btn" data-open-job-waiver onclick="openJobWaiver()" style="min-height:44px;white-space:nowrap">Get it signed</button></div>';
  }

  return { core: core, open: open, close: close, cardHtml: cardHtml };
});
