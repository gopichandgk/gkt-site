(function () {
  'use strict';
  var $ = FC.$, ready = false, chart = null;
  var legs = FCLegs.create($('legs'), function () { if (ready) calc(); });
  function color(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function settings() {
    return { spot: FC.num('spot'), lot: FC.num('lot'), days: FC.num('days'), iv: FC.num('iv') / 100, rate: (FC.num('rate') || 0) / 100, range: FC.num('range') };
  }
  function clear() {
    ['maxp', 'maxl', 'be', 'net', 'rr', 'today'].forEach(function (id) { FC.setText(id, '—'); });
    FC.setText('netS', ''); $('tbl').textContent = '';
  }

  function calc() {
    FC.setError('err', '');
    var s = settings(), list;
    try {
      if (!(s.spot > 0)) throw new Error('Enter the underlying price.');
      if (!(s.lot > 0)) throw new Error('Enter the lot size.');
      list = legs.get(s.lot);
      list.forEach(function (L) { if (!(L.lots > 0)) throw new Error('Leg ' + L.row + ' needs at least one lot.'); });
      var st = FinCalc.strategyStats(list);
      var hasToday = s.iv > 0 && s.days > 0;
      FC.setText('maxp', FC.money(st.maxProfit, 0)); FC.signClass($('maxp'), st.maxProfit);
      FC.setText('maxl', FC.money(st.maxLoss, 0)); FC.signClass($('maxl'), st.maxLoss);
      FC.setText('be', st.breakevens.length ? st.breakevens.map(function (b) { return FC.fmt(b, 2); }).join(' and ') : 'None');
      FC.setText('net', FC.money(Math.abs(st.netPremium), 0));
      FC.setText('netS', st.netPremium > 0 ? 'You receive this' : st.netPremium < 0 ? 'You pay this' : '');
      FC.setText('rr', isFinite(st.riskReward) ? FC.fmt(st.riskReward, 2) + ' : 1' : '—');
      var todayNow = hasToday ? FinCalc.valueToday(list, s.spot, s.days, s.rate, s.iv) : NaN;
      FC.setText('today', hasToday ? FC.money(todayNow, 0) : 'Add IV and days');
      FC.signClass($('today'), todayNow);

      // Price grid: the chosen range around spot, widened to include strikes and breakevens, with strikes as exact points.
      var pct = (s.range > 0 ? s.range : 8) / 100, lo = s.spot * (1 - pct), hi = s.spot * (1 + pct);
      list.forEach(function (L) { lo = Math.min(lo, L.strike * 0.98); hi = Math.max(hi, L.strike * 1.02); });
      st.breakevens.forEach(function (b) { if (b > 0) { lo = Math.min(lo, b * 0.98); hi = Math.max(hi, b * 1.02); } });
      lo = Math.max(lo, 0);
      var xs = [], n = 300;
      for (var i = 0; i <= n; i++) xs.push(lo + (hi - lo) * i / n);
      list.forEach(function (L) { if (L.strike > lo && L.strike < hi) xs.push(L.strike); });
      st.breakevens.forEach(function (b) { if (b > lo && b < hi) xs.push(b); });
      xs.push(s.spot);
      xs = xs.sort(function (a, b) { return a - b; }).filter(function (v, k, a) { return k === 0 || v - a[k - 1] > 1e-9; });
      var series = [{ name: 'At expiry', color: color('--series-1'), points: xs.map(function (x) { return { x: x, y: FinCalc.payoff(list, x) }; }) }];
      if (hasToday) series.push({ name: 'Today (' + s.days + ' days left)', color: color('--series-2'), dash: true,
        points: xs.map(function (x) { return { x: x, y: FinCalc.valueToday(list, x, s.days, s.rate, s.iv) }; }) });
      var opts = { series: series, profitShade: true, xTitle: 'Underlying price at expiry',
        xFmt: function (v) { return FC.fmt(v, 0); }, xTipFmt: function (v) { return 'Price ' + FC.fmt(v, 2); },
        yFmt: function (v) { return FC.compact(v); }, yTipFmt: function (v) { return FC.money(v, 0); },
        refLines: [{ x: s.spot, label: 'Now ' + FC.fmt(s.spot, 0) }],
        ariaLabel: 'Profit and loss chart of the strategy across underlying prices' };
      if (chart) chart.update(opts); else chart = FCChart.line($('chart'), opts);
      var lg = $('legend'); lg.textContent = '';
      series.forEach(function (sr) {
        var sp = document.createElement('span'), k = document.createElement('i');
        if (sr.dash) { k.className = 'dash'; k.style.borderColor = sr.color; } else k.style.background = sr.color;
        sp.appendChild(k); sp.appendChild(document.createTextNode(sr.name)); lg.appendChild(sp);
      });

      // Table at key prices.
      var keys = [{ p: s.spot, label: 'Current price' }];
      [-1, -0.5, 0.5, 1].forEach(function (f) { keys.push({ p: s.spot * (1 + f * pct), label: (f > 0 ? '+' : '−') + FC.fmt(Math.abs(f * pct * 100), 1) + '%' }); });
      list.forEach(function (L) { if (L.kind !== 'FUT') keys.push({ p: L.strike, label: 'Strike ' + FC.fmt(L.strike, 0) }); });
      st.breakevens.forEach(function (b) { keys.push({ p: b, label: 'Breakeven' }); });
      keys.sort(function (a, b) { return a.p - b.p; });
      var seen = {}, rows = [];
      keys.forEach(function (k) {
        var key = k.p.toFixed(2); if (seen[key]) { seen[key][0] += ', ' + k.label; return; }
        var row = [k.label, FC.fmt(k.p, 2), FC.money(FinCalc.payoff(list, k.p), 0)];
        if (hasToday) row.push(FC.money(FinCalc.valueToday(list, k.p, s.days, s.rate, s.iv), 0));
        seen[key] = row; rows.push(row);
      });
      FC.fillTable($('tbl'), ['Level', 'Price', 'At expiry'].concat(hasToday ? ['Today'] : []), rows);
    } catch (e) { FC.setError('err', e.message); clear(); }
  }

  $('presets').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-p]'); if (!b) return;
    var s = settings();
    if (!(s.spot > 0) || !(s.iv > 0)) { FC.setError('err', 'Enter the underlying price and volatility first.'); return; }
    legs.set(FCLegs.preset(b.getAttribute('data-p'), s.spot, s.days, s.rate, s.iv));
  });
  $('add').addEventListener('click', function () { legs.add({ kind: 'CE', side: 1, strike: '', premium: '', lots: 1 }); });
  FC.autoCalc($('settings'), calc);
  var s0 = settings();
  legs.set(FCLegs.preset('iron-condor', s0.spot, s0.days, s0.rate, s0.iv));
  ready = true;
  calc();
})();
