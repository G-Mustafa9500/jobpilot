// Runs INSIDE the job-application page (injected by apply.js). Plain browser JavaScript.
//
// Rules this script follows, on purpose:
//  - It only fills fields it can identify with confidence (name, email, phone, links, cover letter, a few
//    yes/no questions the user has answered in advance).
//  - It never ticks consent / agreement / terms boxes and never answers legal questions.
//  - It never touches demographic (EEO) questions.
//  - Anything it is unsure about is reported as "remaining" for the person to do.
//  - It never clicks a captcha. It only reports whether one is visible.
(function () {
  "use strict";
  if (window.__jp) return;

  var txt = function (s) { return String(s || "").replace(/\s+/g, " ").trim(); };

  function visible(el) {
    if (!el || !el.getBoundingClientRect) return false;
    var r = el.getBoundingClientRect();
    var s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && (r.width > 0 || r.height > 0);
  }

  function controlsIn(root) {
    return root.querySelectorAll("input, select, textarea").length;
  }

  function labelOf(el) {
    var t = "";
    if (el.labels && el.labels.length) t = Array.prototype.map.call(el.labels, function (l) { return l.innerText; }).join(" ");
    if (!t && el.id) {
      var byFor = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (byFor) t = byFor.innerText;
    }
    if (!t) t = el.getAttribute("aria-label") || "";
    if (!t && el.getAttribute("aria-labelledby")) {
      t = el.getAttribute("aria-labelledby").split(" ").map(function (i) {
        var n = document.getElementById(i);
        return n ? n.innerText : "";
      }).join(" ");
    }
    if (!t) {
      var wrap = el.closest("label");
      if (wrap) t = wrap.innerText;
    }
    if (!t) {
      // Walk up to the nearest small container (a few controls at most) and use its label/legend.
      var node = el.parentElement;
      for (var i = 0; i < 4 && node; i++, node = node.parentElement) {
        if (controlsIn(node) > 6) break;
        var l = node.querySelector("label, legend, .application-label, [class*='label']");
        if (l && txt(l.innerText)) { t = l.innerText; break; }
      }
    }
    if (!t) t = el.placeholder || el.name || el.id || "";
    return txt(t);
  }

  function groupLabel(radio) {
    var fs = radio.closest("fieldset");
    if (fs) { var lg = fs.querySelector("legend"); if (lg && txt(lg.innerText)) return txt(lg.innerText); }
    var node = radio.parentElement;
    for (var i = 0; i < 5 && node; i++, node = node.parentElement) {
      var l = node.querySelector("legend, label.group-label, .application-label, [class*='question'], [class*='label']");
      if (l && txt(l.innerText) && !l.contains(radio)) return txt(l.innerText);
    }
    return txt(radio.name);
  }

  function isRequired(el, label) {
    return !!(el.required || el.getAttribute("aria-required") === "true" || /\*\s*$/.test(label) || /\(required\)/i.test(label));
  }

  function setText(el, value) {
    var proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    el.focus();
    setter.call(el, value);          // React ignores a plain `el.value = x`
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  var CONSENT = /agree|consent|acknowledg|arbitrat|terms|privacy|certify|i have read|i accept|gdpr|data processing/i;
  var DEMOGRAPHIC = /gender|race|ethnic|veteran|disabilit|pronoun|sexual orientation|hispanic|transgender/i;

  function classify(el, label) {
    var key = (label + " " + (el.name || "") + " " + (el.id || "") + " " + (el.getAttribute("autocomplete") || "")).toLowerCase();
    var type = (el.type || "").toLowerCase();

    if (type === "file") {
      if (/resume|cv|curriculum/.test(key)) return "resume";
      return "skip";
    }
    if (type === "checkbox") return CONSENT.test(label) ? "consent" : "skip";
    if (DEMOGRAPHIC.test(label)) return "demographic";
    if (CONSENT.test(label)) return "consent";

    if (type === "email" || /e-?mail/.test(key)) return "email";
    if (type === "tel") return "phone";
    if (/phone|mobile|\bcell\b/.test(key)) return "phone";
    if (/first.?name|given.?name|forename/.test(key)) return "first";
    if (/last.?name|family.?name|surname/.test(key)) return "last";
    if (/linkedin/.test(key)) return "linkedin";
    if (/github/.test(key)) return "github";
    if (/website|portfolio|personal (site|url)|\burl\b/.test(key) && !/company|employer/.test(key)) return "website";
    if (/cover.?letter/.test(key) || (/additional information/.test(key) && /(^|\.)lever\.co$/i.test(location.hostname))) return "cover";
    if (/^\s*country\b|country of residence/i.test(label)) return "country";
    if (/(current|present|most recent) (company|employer|organi[sz]ation)|^\s*company( name)?\s*\*?\s*$|^\s*employer\b/i.test(label)) return "company";
    if (/(^|\b)(full|legal|your)?\s*name\b/.test(txt(label).toLowerCase()) &&
        !/company|organi[sz]ation|employer|school|university|user|reference|manager/.test(key)) return "full";
    if (/current location|\bcity\b|where are you (based|located)/.test(key)) return "city";
    if (/sponsor/.test(key)) return "sponsorship";
    if (/authori[sz]ed to work|legally (authori[sz]ed|eligible)|right to work|work authori[sz]ation/.test(key)) return "workAuth";
    if (/relocat/.test(key)) return "relocate";
    return "other";
  }

  function pickYesNo(el, answer) {
    // `answer` is "yes" or "no". Returns true if the control was set.
    var want = answer === "yes" ? /^\s*yes\b/i : /^\s*no\b/i;
    if (el.tagName === "SELECT") {
      for (var i = 0; i < el.options.length; i++) {
        if (want.test(el.options[i].text)) {
          el.value = el.options[i].value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          return true;
        }
      }
      return false;
    }
    if (el.type === "radio" && el.name) {
      var group = document.querySelectorAll('input[type="radio"][name="' + CSS.escape(el.name) + '"]');
      for (var j = 0; j < group.length; j++) {
        var lab = labelOf(group[j]);
        if (want.test(lab) || want.test(group[j].value)) { group[j].click(); return true; }
      }
      return false;
    }
    if (el.type === "text" && el.getAttribute("role") !== "combobox") { setText(el, answer === "yes" ? "Yes" : "No"); return true; }
    return false;
  }

  function comboControl(el) { return el.closest("[class*='control']") || el.parentElement; }
  // True only when the dropdown itself shows a chosen value (looked up inside its own control box).
  function hasComboValue(el) {
    var c = comboControl(el);
    return !!(c && c.querySelector("[class*='singleValue'], [class*='single-value'], [class*='multiValue'], [class*='multi-value']"));
  }

  // React-select style dropdowns: typing does nothing. Open the menu and click the option.
  // Succeeds only if the control then really displays a value; otherwise reports false (left for the person).
  function pickCombo(el, want) {
    return new Promise(function (resolve) {
      var control = comboControl(el);
      el.focus();
      control.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
      var tries = 0;
      (function look() {
        var opts = document.querySelectorAll("[role='option'], [class*='select__option']");
        for (var i = 0; i < opts.length; i++) {
          if (opts[i].closest(".iti")) continue;           // phone-country picker is not a form answer
          if (want.test(txt(opts[i].innerText))) {
            opts[i].dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
            opts[i].click();
            return setTimeout(function () { resolve(hasComboValue(el)); }, 250);
          }
        }
        if (++tries > 8) {
          el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
          return resolve(false);
        }
        if (tries === 3) el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", keyCode: 40, bubbles: true }));
        setTimeout(look, 120);
      })();
    });
  }

  function isCombo(el) { return el.getAttribute("role") === "combobox"; }
  function yesNoRe(a) { return a === "yes" ? /^\s*yes\b/i : /^\s*no\b/i; }
  function escRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  var easyMode = false;   // LinkedIn Easy Apply: the form is the open dialog, not a page <form>
  function dialogRoot() {
    var d = document.querySelectorAll("[role='dialog'], .jobs-easy-apply-modal");
    for (var i = 0; i < d.length; i++) if (visible(d[i]) && controlsIn(d[i]) + d[i].querySelectorAll("button").length > 0) return d[i];
    return null;
  }

  function formRoot() {
    if (easyMode) { var dr = dialogRoot(); if (dr) return dr; }
    return document.querySelector("form#application-form, form#application_form, form.application-form, form[action*='apply'], form") || document.body;
  }

  function candidates() {
    var all = formRoot().querySelectorAll("input, select, textarea");
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var el = all[i], type = (el.type || "").toLowerCase();
      if (/^(hidden|submit|button|reset|image|search)$/.test(type)) continue;
      if (type !== "file" && !visible(el)) continue;           // file inputs are usually hidden behind a button
      if (el.disabled || el.readOnly) continue;
      var label = labelOf(el);
      // React-select renders an extra unlabeled, required-looking input per dropdown. Ignore those clones.
      if (!label && !el.name && !el.id && !el.placeholder) continue;
      out.push({ el: el, label: label });
    }
    return out;
  }

  function captchaState() {
    var hc = document.querySelector(".h-captcha, iframe[src*='hcaptcha.com']");
    if (hc) {
      var holder = hc.closest(".h-captcha") || hc;
      if (holder.getAttribute && holder.getAttribute("data-size") === "invisible") return "invisible";
      if (visible(hc)) return "visible";
    }
    var rc = document.querySelector("iframe[src*='recaptcha'][src*='anchor'], .g-recaptcha");
    if (rc) {
      if (rc.closest(".grecaptcha-badge") || document.querySelector(".grecaptcha-badge")) return "invisible";
      var box = rc.closest(".g-recaptcha") || rc;
      if (box.getAttribute && box.getAttribute("data-size") === "invisible") return "invisible";
      if (visible(rc)) return "visible";
    }
    if (document.querySelector("[data-sitekey], iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='turnstile']")) return "invisible";
    return "none";
  }

  function scan() {
    // Required things that are still empty. Never reports optional fields.
    var remaining = [], seen = {};
    var add = function (label, why) {
      var k = label + "|" + why;
      if (!seen[k]) { seen[k] = 1; remaining.push({ label: label || "(unnamed question)", why: why }); }
    };
    var radiosDone = {};
    candidates().forEach(function (c) {
      var el = c.el, type = (el.type || "").toLowerCase(), label = c.label;
      var kind = classify(el, label);
      if (kind === "demographic") return;
      if (type === "radio") {
        if (!el.name || radiosDone[el.name]) return;
        radiosDone[el.name] = 1;
        var group = document.querySelectorAll('input[type="radio"][name="' + CSS.escape(el.name) + '"]');
        var anyChecked = Array.prototype.some.call(group, function (r) { return r.checked; });
        var gl = groupLabel(el);
        var req = Array.prototype.some.call(group, function (r) { return r.required; }) || /\*\s*$/.test(gl);
        if (req && !anyChecked) add(gl, "needs your answer");
        return;
      }
      if (type === "checkbox") {
        if (isRequired(el, label) && !el.checked) add(label, CONSENT.test(label) ? "needs your agreement" : "needs your tick");
        return;
      }
      if (type === "file") {
        if (kind === "resume" && !easyMode && !(el.files && el.files.length)) add("Resume/CV", "not attached");
        return;
      }
      if (!isRequired(el, label)) return;
      var empty = el.tagName === "SELECT" ? (!el.value) : !txt(el.value);
      if (el.getAttribute("role") === "combobox") empty = !hasComboValue(el) && !txt(el.value);
      if (empty) add(label, kind === "consent" ? "needs your agreement" : "needs your answer");
    });
    return { remaining: remaining, captcha: captchaState() };
  }

  async function fill(D) {
    var filled = [], radiosDone = {};
    var note = function (label, as) { filled.push({ label: label, as: as }); };
    var full = (D.firstName + " " + D.lastName).trim();
    var resumeMarked = false;
    var list = candidates();

    for (var n = 0; n < list.length; n++) {
      var el = list[n].el, label = list[n].label, kind = classify(el, label), type = (el.type || "").toLowerCase();

      if (type === "radio") {
        if (!el.name || radiosDone[el.name]) continue;
        radiosDone[el.name] = 1;
        var k2 = classify(el, groupLabel(el));
        var ans = k2 === "sponsorship" ? D.sponsorship : k2 === "workAuth" ? D.workAuth : k2 === "relocate" ? D.relocate : "";
        if ((ans === "yes" || ans === "no") && pickYesNo(el, ans)) note(groupLabel(el), ans);
        continue;
      }
      if (kind === "resume") {
        if (!resumeMarked) { el.setAttribute("data-jp-resume", "1"); resumeMarked = true; }
        continue;
      }
      if (kind === "consent" || kind === "demographic" || kind === "skip" || type === "checkbox") continue;

      // Dropdowns: only ever set by really choosing an option. A value we merely typed would not count.
      if (isCombo(el)) {
        if (kind === "sponsorship" || kind === "workAuth" || kind === "relocate") {
          var a2 = D[kind];
          if ((a2 === "yes" || a2 === "no") && !hasComboValue(el) && await pickCombo(el, yesNoRe(a2))) note(label, a2);
        } else if (kind === "country" && D.country && !hasComboValue(el)) {
          if (await pickCombo(el, new RegExp("^\\s*" + escRe(D.country), "i"))) note(label, D.country);
        }
        continue;
      }
      if (el.tagName === "SELECT") {
        var a3 = kind === "sponsorship" || kind === "workAuth" || kind === "relocate" ? D[kind] : "";
        if ((a3 === "yes" || a3 === "no") && !el.value && pickYesNo(el, a3)) note(label, a3);
        continue;
      }

      var value = "";
      switch (kind) {
        case "email": value = D.email; break;
        case "phone": value = D.phone; break;
        case "first": value = D.firstName; break;
        case "last": value = D.lastName; break;
        case "full": value = full; break;
        case "linkedin": value = D.linkedin; break;
        case "github": value = D.github; break;
        case "website": value = D.website; break;
        case "city": value = D.city; break;
        case "company": value = D.currentCompany; break;
        case "cover": value = D.coverLetter; break;
        case "sponsorship": case "workAuth": case "relocate": {
          var a4 = D[kind];
          if ((a4 === "yes" || a4 === "no") && pickYesNo(el, a4)) note(label, a4);
          continue;
        }
        default: continue;
      }
      if (!value || txt(el.value)) continue;           // nothing to enter, or never overwrite what is already there
      setText(el, value);
      note(label, kind === "cover" ? "cover letter" : kind === "full" ? "full name" : kind);
    }

    var s = scan();
    return { filled: filled, remaining: s.remaining, captcha: s.captcha, resumeMarked: resumeMarked };
  }

  // ── Open questions: collected, answered elsewhere (AI), then written back by id ──────────────
  var DECLINE = /decline|prefer not|don.?t wish|do not wish|not to (say|answer|disclose|identify)|rather not/i;

  function comboOptions(el) {
    return new Promise(function (resolve) {
      var control = comboControl(el);
      el.focus();
      control.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0 }));
      setTimeout(function () {
        var names = [];
        document.querySelectorAll("[role='option'], [class*='select__option']").forEach(function (o) {
          if (!o.closest(".iti") && txt(o.innerText)) names.push(txt(o.innerText));
        });
        el.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        resolve(names.slice(0, 80));
      }, 350);
    });
  }

  async function questions() {
    var out = [], n = 0, radiosDone = {};
    var list = candidates();
    for (var k = 0; k < list.length; k++) {
      var el = list[k].el, label = list[k].label, type = (el.type || "").toLowerCase();
      var kind = classify(el, label);
      if (kind === "consent" || kind === "demographic" || kind === "resume" || type === "checkbox" || type === "file") continue;
      var q = null, req = isRequired(el, label);
      if (type === "radio") {
        if (!el.name || radiosDone[el.name]) continue;
        radiosDone[el.name] = 1;
        var group = document.querySelectorAll('input[type="radio"][name="' + CSS.escape(el.name) + '"]');
        if (Array.prototype.some.call(group, function (r) { return r.checked; })) continue;
        var gl = groupLabel(el);
        if (DEMOGRAPHIC.test(gl) || CONSENT.test(gl)) continue;
        if (!(Array.prototype.some.call(group, function (r) { return r.required; }) || /\*\s*$/.test(gl))) continue;
        q = { label: gl, type: "choice", options: Array.prototype.map.call(group, function (r) { return labelOf(r); }) };
      } else {
        if (!req) continue;
        if (el.tagName === "SELECT") {
          if (el.value) continue;
          q = { label: label, type: "choice", options: Array.prototype.map.call(el.options, function (o) { return txt(o.text); }).filter(function (t) { return t && !/^(select|choose|please select|--)/i.test(t); }) };
        } else if (isCombo(el)) {
          if (hasComboValue(el)) continue;
          q = { label: label, type: "choice", options: await comboOptions(el) };
        } else {
          if (txt(el.value)) continue;
          q = { label: label, type: el.tagName === "TEXTAREA" ? "textarea" : "text" };
        }
      }
      if (!q || !q.label) continue;
      n++; q.id = "q" + n;
      el.setAttribute("data-jp-q", q.id);
      out.push(q);
    }
    return out.slice(0, 25);
  }

  async function applyAnswers(map) {
    var done = [];
    var ids = Object.keys(map || {});
    for (var k = 0; k < ids.length; k++) {
      var id = ids[k], val = String(map[id] || ""), el = document.querySelector('[data-jp-q="' + id + '"]');
      if (!el || !val) continue;
      var type = (el.type || "").toLowerCase(), ok = false;
      if (type === "radio") {
        var group = document.querySelectorAll('input[type="radio"][name="' + CSS.escape(el.name) + '"]');
        for (var g = 0; g < group.length; g++) if (labelOf(group[g]) === val) { group[g].click(); ok = true; break; }
      } else if (el.tagName === "SELECT") {
        for (var o = 0; o < el.options.length; o++) if (txt(el.options[o].text) === val) {
          el.value = el.options[o].value;
          el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));
          ok = true; break;
        }
      } else if (isCombo(el)) {
        ok = await pickCombo(el, new RegExp("^\s*" + escRe(val) + "\s*$", "i"));
      } else {
        setText(el, val); ok = true;
      }
      if (ok) done.push({ label: type === "radio" ? groupLabel(el) : labelOf(el), as: type === "radio" || el.tagName === "SELECT" || isCombo(el) ? val : "answer written" });
    }
    return done;
  }

  // Required demographic questions: choose the "decline to answer" option when the form offers one.
  async function declineDemographics() {
    var done = [], radiosDone = {};
    var list = candidates();
    for (var k = 0; k < list.length; k++) {
      var el = list[k].el, label = list[k].label, type = (el.type || "").toLowerCase();
      if (type === "radio") {
        if (!el.name || radiosDone[el.name]) continue;
        radiosDone[el.name] = 1;
        var gl = groupLabel(el);
        if (!DEMOGRAPHIC.test(gl)) continue;
        var group = document.querySelectorAll('input[type="radio"][name="' + CSS.escape(el.name) + '"]');
        if (Array.prototype.some.call(group, function (r) { return r.checked; })) continue;
        for (var g = 0; g < group.length; g++) if (DECLINE.test(labelOf(group[g]))) { group[g].click(); done.push({ label: gl, as: "declined to answer" }); break; }
      } else if (DEMOGRAPHIC.test(label) && isRequired(el, label)) {
        if (el.tagName === "SELECT" && !el.value) {
          for (var o = 0; o < el.options.length; o++) if (DECLINE.test(el.options[o].text)) {
            el.value = el.options[o].value; el.dispatchEvent(new Event("change", { bubbles: true }));
            done.push({ label: label, as: "declined to answer" }); break;
          }
        } else if (isCombo(el) && !hasComboValue(el)) {
          if (await pickCombo(el, DECLINE)) done.push({ label: label, as: "declined to answer" });
        }
      }
    }
    return done;
  }

  // Opt-in: tick the consent / agreement boxes the form requires. Returns what was ticked.
  function tickConsents() {
    var done = [];
    candidates().forEach(function (c) {
      var el = c.el;
      if ((el.type || "").toLowerCase() !== "checkbox" || el.checked) return;
      if (CONSENT.test(c.label) && isRequired(el, c.label)) { el.click(); done.push({ label: c.label, as: "agreed" }); }
    });
    return done;
  }

  // reCAPTCHA / hCaptcha fill a hidden response field once a person has solved the challenge.
  function captchaSolved() {
    var f = document.querySelectorAll("textarea[name*='captcha-response'], input[name*='captcha-response'], textarea#g-recaptcha-response");
    for (var i = 0; i < f.length; i++) if (txt(f[i].value)) return true;
    return false;
  }

  // ── LinkedIn Easy Apply (multi-step dialog) ──────────────────────────────────────────────
  function easyOpen() {
    var b = document.querySelectorAll("button, a");
    for (var i = 0; i < b.length; i++) {
      var t = txt(b[i].innerText || b[i].getAttribute("aria-label") || "");
      if (/^easy apply\b/i.test(t) && visible(b[i])) { b[i].click(); easyMode = true; return true; }
    }
    return false;
  }
  function easyAdvance() {
    var dr = dialogRoot(); if (!dr) return "";
    var order = [["submit", /submit application/i], ["review", /review/i], ["next", /^(next|continue)\b|continue to next step/i]];
    var btns = dr.querySelectorAll("button");
    for (var o = 0; o < order.length; o++) {
      for (var i = 0; i < btns.length; i++) {
        var t = txt(btns[i].innerText) + " " + (btns[i].getAttribute("aria-label") || "");
        if (order[o][1].test(t) && visible(btns[i]) && !btns[i].disabled) return order[o][0] + ":" + i;
      }
    }
    return "";
  }
  function easyClick(spec) {
    var dr = dialogRoot(); if (!dr) return false;
    var idx = +String(spec).split(":")[1], b = dr.querySelectorAll("button")[idx];
    if (!b) return false; b.click(); return true;
  }
  function easySent() {
    return /application (was )?sent|your application was sent|application submitted/i.test(txt(document.body ? document.body.innerText : ""));
  }
  function easyErrors() {
    var dr = dialogRoot(); if (!dr) return 0;
    return dr.querySelectorAll("[aria-invalid='true'], [class*='error' i]:not(:empty), .artdeco-inline-feedback--error").length;
  }
  function easyOpenNow() { return !!dialogRoot(); }

  function findSubmit() {
    var root = formRoot();
    var btns = root.querySelectorAll("button, input[type='submit'], a.postings-btn");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i], t = txt(b.innerText || b.value || "").toLowerCase();
      if (!visible(b) || b.disabled) continue;
      if ((b.type === "submit" || /submit|send application|apply/.test(t)) && !/cancel|back|attach|dropbox|google drive|manually/.test(t)) return b;
    }
    return null;
  }

  function submitted() {
    var body = txt(document.body ? document.body.innerText : "").toLowerCase();
    return /thank you for (applying|your application|your interest)|application (has been )?(submitted|received)|we('| ha)ve received your application|your application was (sent|submitted)/.test(body) ||
           /confirmation|\/thanks|submitted/i.test(location.pathname + location.search);
  }

  function submit() {
    var b = findSubmit();
    if (!b) return false;
    b.click();
    return true;
  }

  function hasForm() {
    return candidates().length >= 3;
  }

  // The job page's own "Apply" link to the company site (decodes LinkedIn's /safety/go redirect).
  function applyHref() {
    var links = document.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var a = links[i], label = txt(a.innerText || a.getAttribute("aria-label") || "");
      if (!/^apply( now| on (the )?company (site|website))?$/i.test(label) && !/greenhouse\.io|lever\.co/i.test(a.href)) continue;
      if (/easy apply/i.test(label)) continue;
      try {
        var u = new URL(a.href, location.href);
        var inner = u.searchParams.get("url") || u.searchParams.get("u");
        if (inner && /^https?:/i.test(inner)) return inner;
        if (u.protocol === "http:" || u.protocol === "https:") return u.href;
      } catch (e) { /* bad link */ }
    }
    return "";
  }

  function isEasyApply() {
    var b = document.querySelectorAll("button, a");
    for (var i = 0; i < b.length; i++) if (/^easy apply$/i.test(txt(b[i].innerText)) && visible(b[i])) return true;
    return false;
  }

  // Click a plain "Apply" button (not Easy Apply). Used when the page has no direct link.
  function clickApply() {
    var b = document.querySelectorAll("button, [role='button']");
    for (var i = 0; i < b.length; i++) {
      var t = txt(b[i].innerText || b[i].getAttribute("aria-label") || "");
      if (/^apply( now| on (the )?company (site|website))?$/i.test(t) && visible(b[i]) && !b[i].disabled) { b[i].click(); return true; }
    }
    return false;
  }

  window.__jp = { easyOpen: easyOpen, easyAdvance: easyAdvance, easyClick: easyClick, easySent: easySent, easyErrors: easyErrors, easyOpenNow: easyOpenNow, captchaSolved: captchaSolved, questions: questions, applyAnswers: applyAnswers, declineDemographics: declineDemographics, tickConsents: tickConsents, fill: fill, scan: scan, submit: submit, submitted: submitted, hasForm: hasForm, applyHref: applyHref, isEasyApply: isEasyApply, clickApply: clickApply, captchaState: captchaState };
})();
