(function () {
  'use strict';
  var $ = FC.$;
  var modeInput = document.createElement('input'); modeInput.type = 'hidden'; modeInput.id = 'm'; modeInput.value = 'years';
  $('form').appendChild(modeInput);
  var ids = ['start', 'end', 'years', 'd1', 'd2', 'm', 'fvStart', 'fvRate', 'fvYears'];
  FC.restoreState(ids);
  function setMode(v) {
    modeInput.value = v;
    $('mode').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-value') === v ? 'true' : 'false'); });
    $('yearsWrap').hidden = v !== 'years'; $('datesWrap').hidden = v !== 'dates';
  }
  setMode(modeInput.value === 'dates' ? 'dates' : 'years');
  FC.segmented($('mode'), function (v) { setMode(v); calc(); });

  function calc() {
    FC.setError('err', ''); FC.saveState(ids);
    var s = FC.num('start'), e = FC.num('end'), years;
    try {
      if (modeInput.value === 'dates') {
        var a = FinCalc.parseDate($('d1').value), b = FinCalc.parseDate($('d2').value);
        if (!a || !b) throw new Error('Enter both dates.');
        if (b <= a) throw new Error('The end date must be after the start date.');
        years = FinCalc.yearsFromDates(a, b);
      } else years = FC.num('years');
      var r = FinCalc.cagr(s, e, years);
      FC.setText('cagr', FC.pct(r, 2));
      FC.signClass($('cagr'), r);
      FC.setText('period', 'Over ' + FC.fmt(years, 2) + ' years');
      FC.setText('abs', FC.pct(e / s - 1, 2));
      FC.setText('mult', FC.fmt(e / s, 2) + '×');
      var rows = [], full = Math.floor(years);
      rows.push(['Start', FC.money(s, 0)]);
      var step = full > 30 ? Math.ceil(full / 30) : 1;
      for (var y = step; y <= full; y += step) rows.push(['Year ' + y, FC.money(FinCalc.futureValue(s, r, y), 0)]);
      if (years !== full) rows.push(['Year ' + FC.fmt(years, 2), FC.money(e, 0)]);
      FC.fillTable($('tbl'), ['After', 'Value'], rows);
    } catch (err) {
      FC.setError('err', err.message);
      ['cagr', 'abs', 'mult'].forEach(function (id) { FC.setText(id, '—'); });
      FC.setText('period', '');
    }
    fv();
  }
  function fv() {
    var a = FC.num('fvStart'), r = FC.num('fvRate') / 100, y = FC.num('fvYears');
    if (!(a > 0) || !isFinite(r) || !(y >= 0)) { FC.setText('fv', '—'); FC.setText('fvGain', ''); return; }
    var v = FinCalc.futureValue(a, r, y);
    FC.setText('fv', FC.money(v, 0));
    FC.setText('fvGain', FC.money(v - a, 0) + ' gain, ' + FC.fmt(v / a, 2) + '× your money');
  }
  $('share').addEventListener('click', function () { FC.copyLink(this); });
  FC.autoCalc($('form'), calc);
  FC.autoCalc($('fvCard'), calc);
  calc();
})();
