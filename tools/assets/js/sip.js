(function () {
  'use strict';
  var $ = FC.$;
  var modeInput = document.createElement('input'); modeInput.type = 'hidden'; modeInput.id = 'm'; modeInput.value = 'sip';
  $('form').appendChild(modeInput);
  var ids = ['m', 'sAmt', 'step', 'lAmt', 'corpus', 'wAmt', 'wStep', 'ret', 'yrs', 'inf', 'safe', 'vol'];
  FC.restoreState(ids);
  var chart = null, lastRows = null;
  var NOTES = { sip: 'Invest a fixed amount every month.', lump: 'Invest one amount once and let it grow.', swp: 'Withdraw a fixed amount every month from money you have invested.' };

  function color(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }
  function setMode(v) {
    if (!NOTES[v]) v = 'sip';
    modeInput.value = v;
    $('mode').querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-value') === v ? 'true' : 'false'); });
    document.querySelectorAll('[data-mode]').forEach(function (el) { el.hidden = el.getAttribute('data-mode') !== v; });
    FC.setText('modeNote', NOTES[v]);
  }
  setMode(modeInput.value);
  FC.segmented($('mode'), function (v) { setMode(v); calc(); });

  function optPct(id) { var x = FC.num(id); return isFinite(x) ? x / 100 : NaN; }
  function yearsText(y) { return FC.fmt(y, y % 1 ? 1 : 0) + (y === 1 ? ' year' : ' years'); }
  function duration(months) {
    var y = Math.floor(months / 12), m = months % 12, out = [];
    if (y) out.push(y + (y === 1 ? ' year' : ' years'));
    if (m) out.push(m + (m === 1 ? ' month' : ' months'));
    return out.join(' ') || '0 months';
  }
  function stat(k, v, s, cls) {
    var d = document.createElement('div'); d.className = 'stat';
    var a = document.createElement('div'); a.className = 'k'; a.textContent = k;
    var b = document.createElement('div'); b.className = 'v' + (cls ? ' ' + cls : ''); b.textContent = v;
    d.appendChild(a); d.appendChild(b);
    if (s) { var c = document.createElement('div'); c.className = 's'; c.textContent = s; d.appendChild(c); }
    return d;
  }
  function legend(series) {
    var lg = $('legend'); lg.textContent = '';
    series.forEach(function (sr) {
      var sp = document.createElement('span'), k = document.createElement('i');
      if (sr.dash) { k.className = 'dash'; k.style.borderColor = sr.color; } else k.style.background = sr.color;
      sp.appendChild(k); sp.appendChild(document.createTextNode(sr.name)); lg.appendChild(sp);
    });
  }
  function draw(series, aria) {
    var opts = { series: series, xTitle: 'Years', xFmt: function (v) { return FC.fmt(v, 0); },
      xTipFmt: function (v) { var mm = Math.round(v * 12); return mm === 0 ? 'Start' : 'After ' + duration(mm); },
      yFmt: function (v) { return FC.compact(v); }, yTipFmt: function (v) { return FC.money(v, 0); }, ariaLabel: aria };
    if (chart) chart.update(opts); else chart = FCChart.line($('chart'), opts);
    legend(series);
  }
  // Keep the chart light: at most about 240 points.
  function sample(path) {
    var stepN = Math.max(1, Math.ceil((path.length - 1) / 240)), out = [];
    for (var k = 0; k < path.length; k += stepN) out.push(k);
    if (out[out.length - 1] !== path.length - 1) out.push(path.length - 1);
    return out;
  }

  function common() {
    var r = optPct('ret'), years = FC.num('yrs'), inf = optPct('inf'), safe = optPct('safe'), vol = optPct('vol');
    if (!isFinite(r)) throw new Error('Enter the expected return.');
    if (!(years > 0)) throw new Error('Enter the period in years.');
    if (!isFinite(inf)) inf = 0;
    if (!isFinite(safe)) throw new Error('Enter the safe interest rate, for example your bank\u2019s FD rate.');
    return { r: r, years: years, inf: inf, safe: safe, vol: vol };
  }
  function riskStats(box, c) {
    var real = FinCalc.realReturn(c.r, c.inf);
    box.appendChild(stat('Return after inflation', FC.pct(real, 2), FC.pct(c.r, 1) + ' a year, less ' + FC.pct(c.inf, 1) + ' inflation', real < 0 ? 'neg' : ''));
    var ex = c.r - c.safe;
    box.appendChild(stat('Return above the safe rate', (ex >= 0 ? '+' : '\u2212') + FC.fmt(Math.abs(ex) * 100, 2) + ' pts', FC.pct(c.r, 1) + ' expected vs ' + FC.pct(c.safe, 1) + ' safe', ex < 0 ? 'neg' : ''));
    var sh = FinCalc.sharpe(c.r, c.safe, c.vol);
    if (isFinite(sh)) box.appendChild(stat('Sharpe ratio', FC.fmt(sh, 2), 'Extra return per unit of volatility (' + FC.pct(c.vol, 0) + ')'));
  }

  function calcGrowth(c, mode) {
    var o = mode === 'sip' ? { monthly: FC.num('sAmt'), stepUp: (FC.num('step') || 0) / 100 } : { lumpsum: FC.num('lAmt') };
    o.annualReturn = c.r; o.years = c.years;
    var g = FinCalc.growth(o);
    o.annualReturn = c.safe;
    var s = FinCalc.growth(o);
    var yrs = g.months / 12, today = FinCalc.todaysValue(g.futureValue, c.inf, yrs);
    FC.setText('heroK', 'Value after ' + yearsText(yrs));
    FC.setText('hero', FC.money(g.futureValue, 0));
    FC.setText('heroS', FC.money(today, 0) + ' in today\u2019s money');
    var share = g.futureValue > 0 ? Math.max(0, Math.min(1, g.invested / g.futureValue)) : 1;
    $('split').hidden = false;
    $('splitA').style.width = (share * 100).toFixed(2) + '%';
    $('splitB').style.width = ((1 - share) * 100).toFixed(2) + '%';
    var key = $('splitKey'); key.textContent = '';
    [['a', 'Invested ' + FC.compactMoney(g.invested)], ['b', (g.gain >= 0 ? 'Gain ' : 'Loss ') + FC.compactMoney(Math.abs(g.gain))]].forEach(function (p) {
      var sp = document.createElement('span'), i = document.createElement('i'); i.className = p[0]; sp.appendChild(i); sp.appendChild(document.createTextNode(p[1])); key.appendChild(sp);
    });
    $('splitKey').hidden = false;

    var box = $('stats'); box.textContent = '';
    box.appendChild(stat('Total invested', FC.money(g.invested, 0), mode === 'sip' && g.lastInstalment > FC.num('sAmt') + 0.5 ? 'Last instalment ' + FC.money(g.lastInstalment, 0) : (mode === 'sip' ? g.months + ' instalments' : 'Invested once')));
    box.appendChild(stat('Estimated gain', FC.money(g.gain, 0), FC.pct(g.gain / g.invested, 1) + ' on what you put in', g.gain < 0 ? 'neg' : 'pos'));
    box.appendChild(stat('Same plan at the safe rate', FC.money(s.futureValue, 0), (g.futureValue >= s.futureValue ? 'Your plan aims for ' + FC.money(g.futureValue - s.futureValue, 0) + ' more for taking risk' : 'The safe rate ends ' + FC.money(s.futureValue - g.futureValue, 0) + ' higher')));
    riskStats(box, c);

    var idx = sample(g.path), X = function (k) { return g.path[k].month / 12; };
    draw([
      { name: 'Expected value', color: color('--series-2'), points: idx.map(function (k) { return { x: X(k), y: g.path[k].value }; }) },
      { name: 'Amount invested', color: color('--series-1'), dash: true, points: idx.map(function (k) { return { x: X(k), y: g.path[k].invested }; }) },
      { name: 'At the safe rate', color: color('--series-3'), points: idx.map(function (k) { return { x: X(k), y: s.path[k].value }; }) },
      { name: 'In today\u2019s money', color: color('--series-4'), dash: true, points: idx.map(function (k) { return { x: X(k), y: FinCalc.todaysValue(g.path[k].value, c.inf, g.path[k].month / 12) }; }) }
    ], 'Investment value over time');

    var head = ['Year', 'Invested', 'Value', 'Gain', 'In today\u2019s money', 'At the safe rate'], rows = [], csv = [head];
    for (var m = 12; ; m += 12) {
      var mm = Math.min(m, g.months), p = g.path[mm], t = FinCalc.todaysValue(p.value, c.inf, mm / 12), sv = s.path[mm].value, label = mm % 12 ? FC.fmt(mm / 12, 1) : String(mm / 12);
      rows.push([label, FC.money(p.invested, 0), FC.money(p.value, 0), FC.money(p.value - p.invested, 0), FC.money(t, 0), FC.money(sv, 0)]);
      csv.push([label, p.invested.toFixed(2), p.value.toFixed(2), (p.value - p.invested).toFixed(2), t.toFixed(2), sv.toFixed(2)]);
      if (mm >= g.months) break;
    }
    FC.fillTable($('tbl'), head, rows);
    lastRows = csv;
  }

  function calcSwp(c) {
    var o = { corpus: FC.num('corpus'), withdrawal: FC.num('wAmt'), stepUp: (FC.num('wStep') || 0) / 100, annualReturn: c.r, years: c.years };
    var w = FinCalc.swp(o);
    o.annualReturn = c.safe;
    var s = FinCalc.swp(o);
    var yrs = w.months / 12, endM = w.path[w.path.length - 1].month;
    $('split').hidden = true; $('splitKey').hidden = true;
    if (w.ranOutAfter) {
      FC.setText('heroK', 'Your money runs out after');
      FC.setText('hero', duration(w.ranOutAfter));
      FC.setText('heroS', 'Short of the ' + yearsText(yrs) + ' you planned. Try a smaller withdrawal or increase.');
      $('hero').classList.add('neg');
    } else {
      $('hero').classList.remove('neg');
      FC.setText('heroK', 'Money left after ' + yearsText(yrs));
      FC.setText('hero', FC.money(w.finalBalance, 0));
      FC.setText('heroS', FC.money(FinCalc.todaysValue(w.finalBalance, c.inf, yrs), 0) + ' in today\u2019s money');
    }
    var box = $('stats'); box.textContent = '';
    box.appendChild(stat('Total withdrawn', FC.money(w.totalWithdrawn, 0), 'From ' + FC.money(o.corpus, 0) + ' to start'));
    var lastFull = w.path.reduce(function (mx, p) { return Math.max(mx, p.withdrawal); }, 0);
    box.appendChild(stat('Last full monthly withdrawal', FC.money(lastFull, 0), FC.money(FinCalc.todaysValue(lastFull, c.inf, endM / 12), 0) + ' in today\u2019s money'));
    box.appendChild(stat('Steady withdrawal that lasts ' + yearsText(yrs), FC.money(FinCalc.swpMaxWithdrawal(o.corpus, c.r, yrs), 0), 'A month, with no yearly increase, ending at zero'));
    box.appendChild(stat('Same plan at the safe rate', s.ranOutAfter ? 'Runs out in ' + duration(s.ranOutAfter) : FC.money(s.finalBalance, 0), s.ranOutAfter ? 'At ' + FC.pct(c.safe, 1) + ' a year' : 'Left after ' + yearsText(yrs) + ' at ' + FC.pct(c.safe, 1)));
    riskStats(box, c);

    // Pad both paths to the full period so the lines share x values.
    function at(path, k, key) { return k < path.length ? path[k][key] : (key === 'balance' ? 0 : path[path.length - 1][key]); }
    var full = []; for (var k = 0; k <= w.months; k++) full.push(k);
    var idx = sample(full), X = function (k) { return k / 12; };
    draw([
      { name: 'Money left', color: color('--series-2'), points: idx.map(function (k) { return { x: X(k), y: at(w.path, k, 'balance') }; }) },
      { name: 'Total withdrawn', color: color('--series-1'), dash: true, points: idx.map(function (k) { return { x: X(k), y: at(w.path, k, 'withdrawn') }; }) },
      { name: 'Money left at the safe rate', color: color('--series-3'), points: idx.map(function (k) { return { x: X(k), y: at(s.path, k, 'balance') }; }) },
      { name: 'Money left in today\u2019s money', color: color('--series-4'), dash: true, points: idx.map(function (k) { return { x: X(k), y: FinCalc.todaysValue(at(w.path, k, 'balance'), c.inf, k / 12) }; }) }
    ], 'Money left and total withdrawn over time');

    var head = ['Year', 'Withdrawn in the year', 'Total withdrawn', 'Money left', 'In today\u2019s money'], rows = [], csv = [head], prev = 0;
    for (var m = 12; ; m += 12) {
      var mm = Math.min(m, endM), p = w.path[mm], t = FinCalc.todaysValue(p.balance, c.inf, mm / 12), label = mm % 12 ? FC.fmt(mm / 12, 1) : String(mm / 12);
      rows.push([label, FC.money(p.withdrawn - prev, 0), FC.money(p.withdrawn, 0), FC.money(p.balance, 0), FC.money(t, 0)]);
      csv.push([label, (p.withdrawn - prev).toFixed(2), p.withdrawn.toFixed(2), p.balance.toFixed(2), t.toFixed(2)]);
      prev = p.withdrawn;
      if (mm >= endM) break;
    }
    FC.fillTable($('tbl'), head, rows);
    lastRows = csv;
  }

  function calc() {
    FC.setError('err', ''); FC.saveState(ids);
    $('hero').classList.remove('neg');
    try {
      var c = common();
      if (modeInput.value === 'swp') calcSwp(c); else calcGrowth(c, modeInput.value);
    } catch (e) {
      FC.setError('err', e.message);
      FC.setText('hero', '\u2014'); FC.setText('heroS', '');
      $('stats').textContent = ''; $('tbl').textContent = ''; lastRows = null;
      $('split').hidden = true; $('splitKey').hidden = true;
    }
  }

  $('share').addEventListener('click', function () { FC.copyLink(this); });
  $('csv').addEventListener('click', function () { if (lastRows) FC.downloadCSV(modeInput.value + '-projection.csv', lastRows); });
  FC.autoCalc($('form'), calc);
  calc();
})();
