(function () {
  'use strict';
  var $ = FC.$, ids = ['fcf0', 'y1', 'g1', 'y2', 'g2', 'wacc', 'tg', 'mul', 'debt', 'shares', 'price', 'mid', 'tv'];
  var tvInput = document.createElement('input'); tvInput.type = 'hidden'; tvInput.id = 'tv'; tvInput.value = 'gordon';
  $('form').appendChild(tvInput);
  FC.restoreState(ids);
  var modeBtns = $('tvMode').querySelectorAll('button');
  function setMode(v) {
    tvInput.value = v;
    modeBtns.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-value') === v ? 'true' : 'false'); });
    $('tgWrap').hidden = v !== 'gordon'; $('mulWrap').hidden = v !== 'multiple';
  }
  setMode(tvInput.value === 'multiple' ? 'multiple' : 'gordon');
  FC.segmented($('tvMode'), function (v) { setMode(v); calc(); });

  var last = null;
  function inputs(overrides) {
    var o = {
      fcf0: FC.num('fcf0'), years1: FC.num('y1') || 0, growth1: FC.num('g1') / 100, years2: FC.num('y2') || 0,
      growth2: (FC.num('g2') || 0) / 100, discountRate: FC.num('wacc') / 100, terminalMethod: tvInput.value,
      terminalGrowth: (FC.num('tg') || 0) / 100, exitMultiple: FC.num('mul') || 0, netDebt: FC.num('debt') || 0,
      shares: FC.num('shares'), price: FC.num('price'), midYear: $('mid').checked
    };
    for (var k in overrides) o[k] = overrides[k];
    return o;
  }

  function calc() {
    FC.setError('err', '');
    FC.saveState(ids);
    var o = inputs({}), r;
    if (!isFinite(o.growth1)) o.growth1 = 0;
    try { r = FinCalc.dcf(o); } catch (e) { FC.setError('err', e.message); return; }
    last = { o: o, r: r };
    var hasShares = o.shares > 0;
    FC.setText('ps', hasShares ? FC.fmt(r.perShare, 2) : 'Add shares');
    var up = $('upside');
    if (hasShares && o.price > 0) {
      up.textContent = (r.upside >= 0 ? FC.pct(r.upside, 1) + ' above' : FC.pct(-r.upside, 1) + ' below') + ' the price of ' + FC.fmt(o.price, 2);
      FC.signClass(up, r.upside);
    } else { up.textContent = ''; }
    FC.setText('eq', FC.fmt(r.equityValue, 0));
    FC.setText('ev', FC.fmt(r.enterpriseValue, 0));
    FC.setText('tvshare', FC.pct(r.terminalShare, 1));
    var rows = r.rows.map(function (x) { return ['Year ' + x.year, FC.pct(x.growth, 1), FC.fmt(x.fcf, 0), FC.fmt(x.discountFactor, 4), FC.fmt(x.pv, 0)]; });
    rows.push(['Terminal value', '', FC.fmt(r.terminalValue, 0), FC.fmt(r.pvTerminal / r.terminalValue, 4), FC.fmt(r.pvTerminal, 0)]);
    FC.fillTable($('tbl'), ['Year', 'Growth', 'Free cash flow', 'Discount factor', 'Present value'], rows,
      ['Enterprise value', '', '', '', FC.fmt(r.enterpriseValue, 0)]);
    sensitivity(o);
  }

  function sensitivity(o) {
    var rates = [-2, -1, 0, 1, 2].map(function (d) { return o.discountRate + d / 100; });
    var gordon = o.terminalMethod === 'gordon';
    var cols = gordon ? [-1, -0.5, 0, 0.5, 1].map(function (d) { return o.terminalGrowth + d / 100; })
      : [-4, -2, 0, 2, 4].map(function (d) { return o.exitMultiple + d; });
    var per = o.shares > 0;
    $('sensNote').textContent = (per ? 'Value per share' : 'Equity value') + ' as the discount rate (rows) and ' +
      (gordon ? 'terminal growth' : 'exit multiple') + ' (columns) change. The middle cell is your case.';
    var headers = ['Discount rate'].concat(cols.map(function (c) { return gordon ? FC.pct(c, 1) : FC.fmt(c, 1) + '×'; }));
    var rows = rates.map(function (rate) {
      return [FC.pct(rate, 1)].concat(cols.map(function (c) {
        try {
          var over = { discountRate: rate }; if (gordon) over.terminalGrowth = c; else over.exitMultiple = c;
          var x = FinCalc.dcf(inputs(over)), v = per ? x.perShare : x.equityValue;
          return FC.fmt(v, per ? 2 : 0);
        } catch (e) { return 'n/a'; }
      }));
    });
    FC.fillTable($('sens'), headers, rows);
    var mid = $('sens').tBodies[0].rows[2].cells[3]; mid.style.fontWeight = '700';
  }

  $('share').addEventListener('click', function () { FC.copyLink(this); });
  $('csv').addEventListener('click', function () {
    if (!last) return;
    var rows = [['Year', 'Growth %', 'Free cash flow', 'Discount factor', 'Present value']];
    last.r.rows.forEach(function (x) { rows.push([x.year, (x.growth * 100).toFixed(2), x.fcf.toFixed(2), x.discountFactor.toFixed(6), x.pv.toFixed(2)]); });
    rows.push(['Terminal', '', last.r.terminalValue.toFixed(2), '', last.r.pvTerminal.toFixed(2)]);
    rows.push(['Enterprise value', '', '', '', last.r.enterpriseValue.toFixed(2)]);
    rows.push(['Equity value', '', '', '', last.r.equityValue.toFixed(2)]);
    if (isFinite(last.r.perShare)) rows.push(['Value per share', '', '', '', last.r.perShare.toFixed(2)]);
    FC.downloadCSV('dcf-valuation.csv', rows);
  });
  FC.autoCalc($('form'), calc);
  calc();
})();
