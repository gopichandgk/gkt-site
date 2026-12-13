/* common.js - small helpers shared by the calculator pages (formatting, inputs, tables, CSV, share links). */
(function () {
  'use strict';
  var cfg = window.SITE_CONFIG || {};
  var CUR = cfg.currencySymbol || '₹';
  var LOCALE = cfg.locale || 'en-IN';

  function $(id) { return document.getElementById(id); }
  function num(idOrEl) {
    var el = typeof idOrEl === 'string' ? $(idOrEl) : idOrEl;
    if (!el) return NaN;
    var s = String(el.value).replace(/[,\s₹$]/g, '');
    return s === '' ? NaN : Number(s);
  }
  function nf(dp) {
    return new Intl.NumberFormat(LOCALE, { minimumFractionDigits: dp, maximumFractionDigits: dp });
  }
  function fmt(x, dp) {
    if (x === Infinity) return 'Unlimited';
    if (x === -Infinity) return 'Unlimited';
    if (!isFinite(x)) return '—';
    return nf(dp == null ? 2 : dp).format(x);
  }
  function money(x, dp) {
    if (x === Infinity || x === -Infinity) return 'Unlimited';
    if (!isFinite(x)) return '—';
    var s = fmt(Math.abs(x), dp == null ? 0 : dp);
    return (x < 0 ? '−' : '') + CUR + s;
  }
  // Compact Indian style: 1.2 L (lakh), 3.4 Cr (crore). Falls back to K/M/B for other locales.
  function compact(x) {
    if (!isFinite(x)) return '—';
    var a = Math.abs(x), sign = x < 0 ? '−' : '';
    if (LOCALE === 'en-IN') {
      if (a >= 1e7) return sign + trim(a / 1e7) + ' Cr';
      if (a >= 1e5) return sign + trim(a / 1e5) + ' L';
      if (a >= 1e3) return sign + trim(a / 1e3) + 'K';
      return sign + trim(a);
    }
    if (a >= 1e9) return sign + trim(a / 1e9) + 'B';
    if (a >= 1e6) return sign + trim(a / 1e6) + 'M';
    if (a >= 1e3) return sign + trim(a / 1e3) + 'K';
    return sign + trim(a);
  }
  function trim(v) { return String(Math.round(v * 100) / 100); }
  function compactMoney(x) { return (x < 0 ? '−' : '') + CUR + compact(Math.abs(x)); }
  function pct(x, dp) {
    if (!isFinite(x)) return '—';
    return fmt(x * 100, dp == null ? 2 : dp) + '%';
  }
  function signClass(el, x) {
    el.classList.remove('pos', 'neg');
    if (x > 0) el.classList.add('pos'); else if (x < 0) el.classList.add('neg');
  }
  function setText(id, text) { var el = $(id); if (el) el.textContent = text; return el; }
  function setError(id, msg) { var el = $(id); if (el) el.textContent = msg || ''; }

  /* Fill a <table>: headers array, rows array of arrays (strings), optional footer array. */
  function fillTable(table, headers, rows, footer) {
    table.textContent = '';
    var thead = table.createTHead(), tr = thead.insertRow();
    headers.forEach(function (h) { var th = document.createElement('th'); th.textContent = h; th.scope = 'col'; tr.appendChild(th); });
    var tb = table.createTBody();
    rows.forEach(function (r) { var row = tb.insertRow(); r.forEach(function (c) { row.insertCell().textContent = c; }); });
    if (footer) { var tf = table.createTFoot(), fr = tf.insertRow(); footer.forEach(function (c) { fr.insertCell().textContent = c; }); }
  }

  function downloadCSV(filename, rows) {
    var csv = rows.map(function (r) {
      return r.map(function (c) {
        var s = c == null ? '' : String(c);
        if (/^[=+\-@]/.test(s) && isNaN(Number(s))) s = "'" + s; // avoid spreadsheet formula injection
        return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
      }).join(',');
    }).join('\r\n');
    var blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* Share links: keep the listed inputs in the page address so a result can be bookmarked or shared. */
  function restoreState(ids) {
    var q = new URLSearchParams(location.search);
    ids.forEach(function (id) {
      var el = $(id); if (!el || !q.has(id)) return;
      if (el.type === 'checkbox') el.checked = q.get(id) === '1'; else el.value = q.get(id);
    });
  }
  function saveState(ids) {
    var q = new URLSearchParams();
    ids.forEach(function (id) {
      var el = $(id); if (!el) return;
      q.set(id, el.type === 'checkbox' ? (el.checked ? '1' : '0') : el.value);
    });
    try { history.replaceState(null, '', location.pathname + '?' + q.toString()); } catch (e) { /* file:// pages can't change the address */ }
  }
  function copyLink(btn) {
    var done = function () { var t = btn.textContent; btn.textContent = 'Link copied'; setTimeout(function () { btn.textContent = t; }, 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, function () { prompt('Copy this link:', location.href); });
    else prompt('Copy this link:', location.href);
  }

  function debounce(fn, ms) { var t; return function () { clearTimeout(t); t = setTimeout(fn, ms || 150); }; }

  /* Re-run calc whenever any input inside root changes. */
  function autoCalc(root, calc) {
    var run = debounce(calc, 120);
    root.addEventListener('input', run);
    root.addEventListener('change', run);
  }

  function segmented(container, onChange) {
    var btns = container.querySelectorAll('button');
    btns.forEach(function (b) {
      b.addEventListener('click', function () {
        btns.forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
        onChange(b.getAttribute('data-value'));
      });
    });
    var cur = container.querySelector('[aria-pressed="true"]');
    return function () { var c = container.querySelector('[aria-pressed="true"]'); return c ? c.getAttribute('data-value') : null; };
  }

  // Page-wide wiring, kept out of inline scripts so a strict Content-Security-Policy works.
  document.querySelectorAll('form').forEach(function (f) { f.addEventListener('submit', function (e) { e.preventDefault(); }); });
  var yr = document.getElementById('yr'); if (yr) yr.textContent = new Date().getFullYear();

  window.FC = { $: $, num: num, fmt: fmt, money: money, compact: compact, compactMoney: compactMoney, pct: pct,
    signClass: signClass, setText: setText, setError: setError, fillTable: fillTable, downloadCSV: downloadCSV,
    restoreState: restoreState, saveState: saveState, copyLink: copyLink, debounce: debounce, autoCalc: autoCalc,
    segmented: segmented, currency: CUR };
})();
