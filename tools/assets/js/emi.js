(function () {
  'use strict';
  var $ = FC.$, ids = ['amt', 'rate', 'ten', 'unit', 'extra', 'start'], chart = null, last = null, view = 'y';
  FC.restoreState(ids);
  function color(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function monthLabel(iso) { var p = iso.split('-'); return MONTHS[+p[1] - 1] + ' ' + p[0]; }

  function calc() {
    FC.setError('err', ''); FC.saveState(ids);
    try {
      var P = FC.num('amt'), rate = FC.num('rate') / 100, t = FC.num('ten'), n = $('unit').value === 'y' ? Math.round(t * 12) : Math.round(t);
      var extra = FC.num('extra') || 0, start = $('start').value ? $('start').value + '-01' : null;
      if (!isFinite(rate)) throw new Error('Enter the interest rate.');
      if (n > 600) throw new Error('Tenure can be at most 50 years.');
      var base = FinCalc.amortization(P, rate, n, 0, start);
      var r = extra > 0 ? FinCalc.amortization(P, rate, n, extra, start) : base;
      last = { r: r, start: start };
      FC.setText('emi', FC.money(r.emi, 0));
      FC.setText('int', FC.money(r.totalInterest, 0));
      FC.setText('intShare', FC.pct(r.totalInterest / r.totalPaid, 1) + ' of everything you pay');
      FC.setText('tot', FC.money(r.totalPaid, 0));
      $('saveStat').hidden = !(extra > 0);
      if (extra > 0) {
        FC.setText('saved', FC.money(base.totalInterest - r.totalInterest, 0));
        var m = base.months - r.months;
        FC.setText('savedS', 'in interest, and the loan ends ' + (m >= 12 ? FC.fmt(Math.floor(m / 12), 0) + (Math.floor(m / 12) === 1 ? ' year ' : ' years ') : '') + (m % 12 ? (m % 12) + (m % 12 === 1 ? ' month ' : ' months ') : '') + 'sooner');
      }
      // Balance chart, by year.
      var xs = [0], b1 = [P], b2 = [P];
      for (var i = 0; i < base.rows.length; i++) {
        xs.push((i + 1) / 12); b1.push(base.rows[i].closing); b2.push(i < r.rows.length ? r.rows[i].closing : 0);
      }
      var series = [{ name: extra > 0 ? 'Balance with extra payments' : 'Loan balance', color: color('--series-1'), points: xs.map(function (x, k) { return { x: x, y: extra > 0 ? b2[k] : b1[k] }; }) }];
      if (extra > 0) series.push({ name: 'Balance without', color: color('--series-2'), dash: true, points: xs.map(function (x, k) { return { x: x, y: b1[k] }; }) });
      var opts = { series: series, xTitle: 'Years', xFmt: function (v) { return FC.fmt(v, 0); },
        xTipFmt: function (v) { var mm = Math.round(v * 12); return mm === 0 ? 'Start' : 'After ' + mm + ' months'; },
        yFmt: function (v) { return FC.compact(v); }, yTipFmt: function (v) { return FC.money(v, 0); }, ariaLabel: 'Loan balance over time' };
      if (chart) chart.update(opts); else chart = FCChart.line($('chart'), opts);
      var lg = $('legend'); lg.textContent = '';
      if (series.length > 1) series.forEach(function (sr) {
        var sp = document.createElement('span'), k = document.createElement('i');
        if (sr.dash) { k.className = 'dash'; k.style.borderColor = sr.color; } else k.style.background = sr.color;
        sp.appendChild(k); sp.appendChild(document.createTextNode(sr.name)); lg.appendChild(sp);
      });
      table();
    } catch (e) {
      FC.setError('err', e.message);
      ['emi', 'int', 'tot'].forEach(function (id) { FC.setText(id, '—'); }); FC.setText('intShare', '');
      $('tbl').textContent = ''; last = null;
    }
  }

  function table() {
    if (!last) return;
    var r = last.r, pre = r.totalPrepayment > 0;
    var head = [view === 'y' ? 'Year' : 'Month', 'Opening balance', 'EMI paid', 'Interest', 'Principal'].concat(pre ? ['Extra payment'] : []).concat(['Closing balance']);
    var src = view === 'y' ? r.years : r.rows;
    var rows = src.map(function (x) {
      var label = view === 'y' ? (last.start ? 'Year ' + x.year + ' (to ' + monthLabel(r.rows[Math.min(x.year * 12, r.rows.length) - 1].date) + ')' : 'Year ' + x.year)
        : (x.date ? monthLabel(x.date) : String(x.month));
      return [label, FC.money(x.opening, 0), FC.money(x.payment, 0), FC.money(x.interest, 0), FC.money(x.principal, 0)]
        .concat(pre ? [FC.money(x.prepayment, 0)] : []).concat([FC.money(x.closing, 0)]);
    });
    var principalTotal = r.rows.reduce(function (s, x) { return s + x.principal; }, 0);
    FC.fillTable($('tbl'), head, rows, ['Total', '', FC.money(r.totalInterest + principalTotal, 0), FC.money(r.totalInterest, 0), FC.money(principalTotal, 0)]
      .concat(pre ? [FC.money(r.totalPrepayment, 0)] : []).concat(['']));
  }

  FC.segmented($('view'), function (v) { view = v; table(); });
  $('share').addEventListener('click', function () { FC.copyLink(this); });
  $('csv').addEventListener('click', function () {
    if (!last) return;
    var rows = [['Month', 'Date', 'Opening balance', 'EMI paid', 'Interest', 'Principal', 'Extra payment', 'Closing balance']];
    last.r.rows.forEach(function (x) {
      rows.push([x.month, x.date || '', x.opening.toFixed(2), x.payment.toFixed(2), x.interest.toFixed(2), x.principal.toFixed(2), x.prepayment.toFixed(2), x.closing.toFixed(2)]);
    });
    FC.downloadCSV('emi-schedule.csv', rows);
  });
  FC.autoCalc($('form'), calc);
  calc();
})();
