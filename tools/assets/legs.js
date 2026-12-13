/* legs.js - an editable table of option and futures legs, shared by the margin and payoff pages. */
(function () {
  'use strict';
  function opt(sel, value, label) { var o = document.createElement('option'); o.value = value; o.textContent = label; sel.appendChild(o); }
  function numInput(label, value, step) {
    var i = document.createElement('input'); i.type = 'number'; i.step = step || 'any'; i.inputMode = 'decimal';
    i.value = value == null ? '' : value; i.setAttribute('aria-label', label); return i;
  }

  function create(tbody, onChange) {
    function addRow(leg) {
      leg = leg || { kind: 'CE', side: 1, strike: '', premium: '', lots: 1 };
      var tr = document.createElement('tr');
      var side = document.createElement('select'); side.setAttribute('aria-label', 'Buy or sell');
      opt(side, '1', 'Buy'); opt(side, '-1', 'Sell'); side.value = String(leg.side);
      var kind = document.createElement('select'); kind.setAttribute('aria-label', 'Instrument');
      opt(kind, 'CE', 'Call (CE)'); opt(kind, 'PE', 'Put (PE)'); opt(kind, 'FUT', 'Futures'); kind.value = leg.kind;
      var strike = numInput('Strike, or futures price', leg.strike);
      var prem = numInput('Premium', leg.premium);
      var lots = numInput('Lots', leg.lots, '1'); lots.min = '1';
      var iv = numInput('Implied volatility for this leg, percent (optional)', leg.ivPct);
      iv.placeholder = 'auto';
      var rm = document.createElement('button'); rm.type = 'button'; rm.className = 'btn icon'; rm.textContent = '×'; rm.setAttribute('aria-label', 'Remove leg');
      function sync() {
        var fut = kind.value === 'FUT';
        prem.disabled = fut; iv.disabled = fut;
        if (fut) { prem.value = ''; iv.value = ''; }
        strike.placeholder = fut ? 'Futures price' : 'Strike';
      }
      kind.addEventListener('change', sync); sync();
      rm.addEventListener('click', function () { tr.remove(); onChange(); });
      [side, kind, strike, prem, lots, iv, rm].forEach(function (el) { var td = document.createElement('td'); td.appendChild(el); tr.appendChild(td); });
      tr._get = function () {
        return { kind: kind.value, side: Number(side.value), strike: FC.num(strike), premium: kind.value === 'FUT' ? 0 : FC.num(prem),
          lots: FC.num(lots), iv: FC.num(iv) > 0 ? FC.num(iv) / 100 : undefined };
      };
      tbody.appendChild(tr);
      return tr;
    }
    tbody.addEventListener('input', FC.debounce(onChange, 150));
    tbody.addEventListener('change', FC.debounce(onChange, 50));
    return {
      add: function (leg) { addRow(leg); onChange(); },
      set: function (legs) { tbody.textContent = ''; legs.forEach(addRow); onChange(); },
      // Returns legs with qty = lots x lot size. Rows left completely empty are skipped.
      get: function (lotSize) {
        var out = [];
        tbody.querySelectorAll('tr').forEach(function (tr, i) {
          var L = tr._get();
          if (!isFinite(L.strike) && !isFinite(L.premium)) return;
          L.qty = (L.lots || 0) * lotSize; L.row = i + 1;
          out.push(L);
        });
        return out;
      }
    };
  }

  /* Strike spacing that looks like a real option chain for this price. */
  function strikeStep(spot) {
    var raw = spot * 0.005, mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    return (n < 1.5 ? 1 : n < 3.5 ? 2.5 : n < 7.5 ? 5 : 10) * mag;
  }
  function roundPremium(x) { return Math.max(0.05, Math.round(x * 20) / 20); }

  /* Preset strategies priced with Black-Scholes so the example premiums are realistic. */
  function preset(name, spot, daysLeft, rate, iv) {
    var st = strikeStep(spot), atm = Math.round(spot / st) * st, T = Math.max(daysLeft, 1) / 365;
    function leg(kind, side, k, lots) {
      if (kind === 'FUT') return { kind: 'FUT', side: side, strike: Math.round(spot * 100) / 100, premium: '', lots: lots || 1 };
      return { kind: kind, side: side, strike: k, premium: roundPremium(FinCalc.bsPrice(kind, spot, k, T, rate, iv)), lots: lots || 1 };
    }
    var w = 2 * st, w2 = 4 * st;
    switch (name) {
      case 'long-call': return [leg('CE', 1, atm)];
      case 'long-put': return [leg('PE', 1, atm)];
      case 'covered-call': return [leg('FUT', 1), leg('CE', -1, atm + w)];
      case 'bull-call': return [leg('CE', 1, atm), leg('CE', -1, atm + w)];
      case 'bear-put': return [leg('PE', 1, atm), leg('PE', -1, atm - w)];
      case 'long-straddle': return [leg('CE', 1, atm), leg('PE', 1, atm)];
      case 'short-straddle': return [leg('CE', -1, atm), leg('PE', -1, atm)];
      case 'short-strangle': return [leg('CE', -1, atm + w), leg('PE', -1, atm - w)];
      case 'iron-condor': return [leg('PE', 1, atm - w2), leg('PE', -1, atm - w), leg('CE', -1, atm + w), leg('CE', 1, atm + w2)];
      case 'iron-butterfly': return [leg('PE', 1, atm - w), leg('PE', -1, atm), leg('CE', -1, atm), leg('CE', 1, atm + w)];
      case 'long-future': return [leg('FUT', 1)];
      default: return [];
    }
  }

  window.FCLegs = { create: create, preset: preset, strikeStep: strikeStep };
})();
