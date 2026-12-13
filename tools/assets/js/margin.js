(function () {
  'use strict';
  var $ = FC.$, ready = false;
  var legs = FCLegs.create($('legs'), function () { if (ready) calc(); });

  function settings() {
    return { spot: FC.num('spot'), lot: FC.num('lot'), daysLeft: FC.num('days'), iv: FC.num('iv') / 100, rate: (FC.num('rate') || 0) / 100,
      priceScanPct: FC.num('scan'), volScanPts: FC.num('vscan') || 0, exposurePct: FC.num('expo') || 0,
      extremeMultiple: FC.num('xmult'), extremeCover: FC.num('xcover') };
  }
  function run(s, list) {
    return FinCalc.marginEstimate({ spot: s.spot, daysLeft: s.daysLeft, rate: s.rate, iv: s.iv, priceScanPct: s.priceScanPct,
      volScanPts: s.volScanPts, exposurePct: s.exposurePct, extremeMultiple: s.extremeMultiple, extremeCover: s.extremeCover, legs: list });
  }
  function clear() {
    ['total', 'span', 'exposure', 'paid', 'recd', 'funds'].forEach(function (id) { FC.setText(id, '—'); });
    ['hedge', 'worst', 'expBase'].forEach(function (id) { FC.setText(id, ''); });
    $('scen').textContent = '';
  }

  function calc() {
    FC.setError('err', '');
    var s = settings(), list;
    try {
      if (!(s.lot > 0)) throw new Error('Enter the lot size.');
      if (!(s.iv > 0)) throw new Error('Enter the implied volatility.');
      list = legs.get(s.lot);
      list.forEach(function (L) { if (!(L.lots > 0)) throw new Error('Leg ' + L.row + ' needs at least one lot.'); });
      var r = run(s, list);
      FC.setText('total', FC.money(r.margin, 0));
      FC.setText('span', FC.money(r.span, 0));
      FC.setText('exposure', FC.money(r.exposure, 0));
      FC.setText('expBase', r.exposureBase > 0 ? 'On ' + FC.compactMoney(r.exposureBase) + ' notional' : 'No futures or sold options');
      FC.setText('paid', FC.money(r.premiumPaid, 0));
      FC.setText('recd', FC.money(r.premiumReceived, 0));
      FC.setText('funds', FC.money(r.fundsNeeded, 0));
      var w = r.worst;
      FC.setText('worst', r.scanRisk > 0 ? 'Worst case: price ' + FC.pct(w.priceMove, 1) + ', volatility ' + (w.volChange > 0 ? 'up' : w.volChange < 0 ? 'down' : 'unchanged') : '');
      // Hedge benefit: margin if each leg stood alone, minus margin for the combined position.
      if (list.length > 1) {
        var alone = list.reduce(function (sum, L) { return sum + run(s, [L]).margin; }, 0);
        FC.setText('hedge', alone - r.margin > 1 ? 'Hedge benefit ' + FC.money(alone - r.margin, 0) + ' against ' + FC.money(alone, 0) + ' for the legs on their own' : '');
      } else FC.setText('hedge', '');
      var rows = r.scenarios.map(function (x) {
        var extreme = x.n > 14;
        return [String(x.n), (extreme ? 'Extreme ' : '') + (x.priceMove === 0 ? 'Unchanged' : FC.pct(x.priceMove, 1)), FC.fmt(x.price, 2),
          extreme ? 'Unchanged' : (x.volChange > 0 ? '+' : '−') + FC.fmt(Math.abs(x.volChange) * 100, 1) + ' pts', FC.money(x.pnl, 0)];
      });
      FC.fillTable($('scen'), ['#', 'Price move', 'Price', 'Volatility', 'Profit or loss'], rows);
      var tb = $('scen').tBodies[0];
      r.scenarios.forEach(function (x, i) {
        var cell = tb.rows[i].cells[4]; FC.signClass(cell, x.pnl);
        if (x === w && r.scanRisk > 0) { tb.rows[i].style.fontWeight = '700'; }
      });
    } catch (e) { FC.setError('err', e.message); clear(); }
  }

  $('add').addEventListener('click', function () { legs.add({ kind: 'CE', side: -1, strike: '', premium: '', lots: 1 }); });
  $('preset').addEventListener('change', function () {
    var s = settings(); if (!this.value) return;
    if (!(s.spot > 0) || !(s.iv > 0)) { FC.setError('err', 'Enter the underlying price and volatility first.'); this.value = ''; return; }
    legs.set(FCLegs.preset(this.value, s.spot, s.daysLeft, s.rate, s.iv));
    this.value = '';
  });
  FC.autoCalc($('settings').parentNode, calc);
  var s0 = settings(), st = FCLegs.strikeStep(s0.spot), atm = Math.round(s0.spot / st) * st;
  legs.set([
    { kind: 'CE', side: -1, strike: atm, premium: Math.round(FinCalc.bsPrice('CE', s0.spot, atm, s0.daysLeft / 365, s0.rate, s0.iv) * 20) / 20, lots: 1 },
    { kind: 'CE', side: 1, strike: atm + 4 * st, premium: Math.round(FinCalc.bsPrice('CE', s0.spot, atm + 4 * st, s0.daysLeft / 365, s0.rate, s0.iv) * 20) / 20, lots: 1 }
  ]);
  ready = true;
  calc();
})();
