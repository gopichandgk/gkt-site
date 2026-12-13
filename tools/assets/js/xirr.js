(function () {
  'use strict';
  var $ = FC.$, mode = 'flows';
  var sample = [['2022-04-10', -50000], ['2022-10-03', -25000], ['2023-06-15', -25000], ['2024-01-20', 15000], ['2025-03-31', 118000]];

  function addRow(date, amount) {
    var tr = document.createElement('tr');
    var td1 = document.createElement('td'), td2 = document.createElement('td'), td3 = document.createElement('td');
    var d = document.createElement('input'); d.type = 'date'; d.value = date || ''; d.setAttribute('aria-label', 'Date');
    var a = document.createElement('input'); a.type = 'number'; a.step = 'any'; a.inputMode = 'decimal'; a.value = amount == null ? '' : amount; a.setAttribute('aria-label', 'Amount');
    var x = document.createElement('button'); x.type = 'button'; x.className = 'btn icon'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove row');
    x.addEventListener('click', function () { tr.remove(); calc(); });
    td1.appendChild(d); td2.appendChild(a); td3.appendChild(x);
    tr.appendChild(td1); tr.appendChild(td2); tr.appendChild(td3);
    $('rows').appendChild(tr);
  }
  function readFlows() {
    var out = [];
    $('rows').querySelectorAll('tr').forEach(function (tr) {
      var inp = tr.querySelectorAll('input'), dv = inp[0].value, av = FC.num(inp[1]);
      if (!dv && !isFinite(av)) return;
      out.push({ date: dv, amount: av });
    });
    return out;
  }
  function parsePaste(text) {
    var rows = [];
    text.split(/\r?\n/).forEach(function (line) {
      line = line.trim(); if (!line) return;
      var parts = /[\t;]/.test(line) ? line.split(/[\t;]+/) : [line.slice(0, line.indexOf(',')), line.slice(line.indexOf(',') + 1)];
      if (parts.length < 2) return;
      var d = FinCalc.parseDate(parts[0].replace(/"/g, '')), a = Number(String(parts[1]).replace(/[",\s₹]/g, ''));
      if (d && isFinite(a) && parts[1].trim() !== '') rows.push([FinCalc.fmtISO(d), a]);
    });
    return rows;
  }

  function calc() {
    FC.setError('err', '');
    var flows;
    try {
      if (mode === 'sip') flows = FinCalc.sipFlows(FC.num('sipAmt'), $('sipStart').value, Math.round(FC.num('sipN')), FC.num('sipVal'), $('sipDate').value);
      else flows = readFlows();
      var r = FinCalc.xirr(flows);
      var inv = 0, ret = 0, dates = [];
      flows.forEach(function (f) { if (f.amount < 0) inv -= f.amount; else ret += f.amount; dates.push(FinCalc.parseDate(f.date)); });
      FC.setText('xirr', FC.pct(r, 2)); FC.signClass($('xirr'), r);
      FC.setText('inv', FC.money(inv, 0)); FC.setText('ret', FC.money(ret, 0));
      FC.setText('gain', FC.money(ret - inv, 0)); FC.signClass($('gain'), ret - inv);
      FC.setText('absr', FC.pct(ret / inv - 1, 2) + ' absolute return');
      var min = Math.min.apply(null, dates), max = Math.max.apply(null, dates);
      FC.setText('span', flows.length + ' cash flows over ' + FC.fmt((max - min) / 86400000 / 365, 1) + ' years.');
    } catch (e) {
      FC.setError('err', e.message);
      ['xirr', 'inv', 'ret', 'gain'].forEach(function (id) { FC.setText(id, '—'); });
      FC.setText('absr', ''); FC.setText('span', '');
    }
  }

  sample.forEach(function (r) { addRow(r[0], r[1]); });
  FC.segmented($('mode'), function (v) { mode = v; $('flowsWrap').hidden = v !== 'flows'; $('sipWrap').hidden = v !== 'sip'; calc(); });
  $('add').addEventListener('click', function () { addRow('', ''); });
  $('clear').addEventListener('click', function () { $('rows').textContent = ''; addRow('', ''); addRow('', ''); calc(); });
  $('usePaste').addEventListener('click', function () {
    var rows = parsePaste($('paste').value);
    if (!rows.length) { FC.setError('err', 'No rows could be read. Put a date and an amount on each line.'); return; }
    $('rows').textContent = ''; rows.forEach(function (r) { addRow(r[0], r[1]); }); calc();
  });
  FC.autoCalc($('form'), calc);
  calc();
})();
