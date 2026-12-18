/*
 * fincalc.js - finance formulas used by the calculator pages.
 * Pure functions, no DOM. Works in the browser (window.FinCalc) and in Node (require).
 * All rates are decimals (0.12 = 12%) unless a parameter name says "Pct".
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FinCalc = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DAY_MS = 86400000;

  function isNum(x) { return typeof x === 'number' && isFinite(x); }
  function fail(msg) { throw new Error(msg); }

  /* ---------- dates ---------- */

  // Parse "YYYY-MM-DD" as a UTC date so results don't depend on the viewer's time zone.
  function parseDate(s) {
    if (s instanceof Date) return new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), s.getUTCDate()));
    var m = /^\s*(\d{4})-(\d{1,2})-(\d{1,2})\s*$/.exec(String(s));
    if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    // Also accept DD/MM/YYYY and DD-MM-YYYY, the usual Indian formats.
    m = /^\s*(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})\s*$/.exec(String(s));
    if (m) return new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return null;
  }
  function daysBetween(a, b) { return Math.round((b - a) / DAY_MS); }
  function addMonths(d, n) {
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
    var last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m, Math.min(day, last)));
  }
  function fmtISO(d) { return d.toISOString().slice(0, 10); }

  /* ---------- CAGR ---------- */

  function cagr(start, end, years) {
    if (!(start > 0)) fail('Starting value must be greater than zero.');
    if (!(end >= 0)) fail('Ending value cannot be negative.');
    if (!(years > 0)) fail('The period must be longer than zero.');
    return Math.pow(end / start, 1 / years) - 1;
  }
  function futureValue(start, rate, years) { return start * Math.pow(1 + rate, years); }
  function yearsFromDates(d1, d2) { return daysBetween(d1, d2) / 365; }

  /* ---------- XNPV / XIRR (same day-count as Excel: actual/365) ---------- */

  function normaliseFlows(flows) {
    var out = flows.map(function (f) {
      var d = parseDate(f.date);
      if (!d) fail('Every row needs a valid date.');
      if (!isNum(f.amount)) fail('Every row needs an amount.');
      return { date: d, amount: f.amount };
    });
    if (out.length < 2) fail('Enter at least two cash flows.');
    var hasPos = out.some(function (f) { return f.amount > 0; });
    var hasNeg = out.some(function (f) { return f.amount < 0; });
    if (!hasPos || !hasNeg) fail('You need at least one investment (negative) and one return (positive).');
    return out;
  }

  function xnpv(rate, flows) {
    var f = normaliseFlows(flows), d0 = f[0].date, s = 0;
    for (var i = 0; i < f.length; i++) s += f[i].amount / Math.pow(1 + rate, daysBetween(d0, f[i].date) / 365);
    return s;
  }

  function xirr(flows, guess) {
    var f = normaliseFlows(flows);
    // Excel measures time from the first flow listed; use the earliest date so row order doesn't matter.
    var d0 = f.reduce(function (m, x) { return x.date < m ? x.date : m; }, f[0].date);
    var t = f.map(function (x) { return daysBetween(d0, x.date) / 365; });
    var a = f.map(function (x) { return x.amount; });
    function npv(r) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i] / Math.pow(1 + r, t[i]); return s; }
    function dnpv(r) { var s = 0; for (var i = 0; i < a.length; i++) s -= t[i] * a[i] / Math.pow(1 + r, t[i] + 1); return s; }

    // Newton's method first.
    var r = isNum(guess) ? guess : 0.1;
    for (var k = 0; k < 100; k++) {
      var v = npv(r), dv = dnpv(r);
      if (!isNum(v) || !isNum(dv) || dv === 0) break;
      var next = r - v / dv;
      if (next <= -0.999999) next = (r - 0.999999) / 2;
      if (Math.abs(next - r) < 1e-12) { r = next; if (Math.abs(npv(r)) < 1e-6 * Math.max(1, maxAbs(a))) return r; break; }
      r = next;
    }
    // Fall back to bisection on the first bracket that changes sign.
    var grid = [-0.9999, -0.99, -0.9, -0.75, -0.5, -0.25, -0.1, 0, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.5, 2, 3, 5, 10, 25, 100, 1000, 10000];
    for (var i = 0; i < grid.length - 1; i++) {
      var lo = grid[i], hi = grid[i + 1], flo = npv(lo), fhi = npv(hi);
      if (!isNum(flo) || !isNum(fhi)) continue;
      if (flo === 0) return lo;
      if (flo * fhi < 0) {
        for (var j = 0; j < 300; j++) {
          var mid = (lo + hi) / 2, fm = npv(mid);
          if (fm === 0 || (hi - lo) / 2 < 1e-13) return mid;
          if (fm * flo < 0) { hi = mid; } else { lo = mid; flo = fm; }
        }
        return (lo + hi) / 2;
      }
    }
    fail('No rate makes these cash flows balance. Check the signs and dates.');
  }
  function maxAbs(arr) { return arr.reduce(function (m, x) { return Math.max(m, Math.abs(x)); }, 0); }

  // Monthly SIP cash flows: an investment each month, then the current value on valueDate.
  function sipFlows(amount, startDate, months, currentValue, valueDate) {
    var d = parseDate(startDate), vd = parseDate(valueDate);
    if (!d || !vd) fail('Enter valid dates.');
    if (!(amount > 0) || !(months >= 1)) fail('Enter the monthly amount and the number of instalments.');
    var out = [];
    for (var i = 0; i < months; i++) out.push({ date: fmtISO(addMonths(d, i)), amount: -amount });
    out.push({ date: fmtISO(vd), amount: currentValue });
    return out;
  }

  /* ---------- SIP, SWP and lumpsum growth ---------- */

  // Monthly rate that compounds to the given yearly rate, so 12% a year stays 12% a year (the CAGR and XIRR meaning).
  function monthlyRate(annual) {
    if (!(annual > -1)) fail('The yearly return must be above -100%.');
    return Math.pow(1 + annual, 1 / 12) - 1;
  }
  // Return after inflation (Fisher): (1 + nominal) / (1 + inflation) - 1.
  function realReturn(nominal, inflation) { return (1 + nominal) / (1 + inflation) - 1; }
  // A future amount expressed in today's money.
  function todaysValue(amount, inflation, years) { return amount / Math.pow(1 + inflation, years); }
  // Sharpe ratio: return above the safe rate for each unit of yearly volatility.
  function sharpe(ret, safeRate, volatility) { return volatility > 0 ? (ret - safeRate) / volatility : NaN; }

  function checkPlan(o) {
    var n = Math.round((o.years || 0) * 12);
    if (!(n >= 1)) fail('Enter how many years, at least one month.');
    if (n > 1200) fail('The period can be at most 100 years.');
    return n;
  }

  /*
   * Growth of regular monthly investments and/or a one-time amount.
   * o: monthly (paid at the start of each month), lumpsum (invested at the start), annualReturn,
   *    years, stepUp (yearly rise in the monthly amount, e.g. 0.1 for 10%).
   * path[m] is the position after m months: { month, invested, value }.
   */
  function growth(o) {
    var n = checkPlan(o), i = monthlyRate(o.annualReturn), sip = o.monthly || 0, lump = o.lumpsum || 0, step = o.stepUp || 0;
    if (sip < 0 || lump < 0) fail('Amounts cannot be negative.');
    if (!(sip > 0) && !(lump > 0)) fail('Enter an amount to invest.');
    if (!(step > -1)) fail('The yearly step-up must be above -100%.');
    var value = lump, invested = lump, path = [{ month: 0, invested: invested, value: value }], instalment = sip;
    for (var m = 0; m < n; m++) {
      if (m > 0 && m % 12 === 0) instalment *= 1 + step;
      value += instalment; invested += instalment;
      value *= 1 + i;
      path.push({ month: m + 1, invested: invested, value: value });
    }
    return { months: n, monthlyRate: i, futureValue: value, invested: invested, gain: value - invested,
      lastInstalment: sip > 0 ? instalment : 0, path: path };
  }

  /*
   * Systematic withdrawal plan: the corpus earns the return and a withdrawal comes out at the end of each month.
   * o: corpus, withdrawal (first monthly withdrawal), annualReturn, years, stepUp (yearly rise in the withdrawal).
   * Stops early if the money runs out; the last withdrawal is then whatever was left.
   */
  function swp(o) {
    var n = checkPlan(o), i = monthlyRate(o.annualReturn), step = o.stepUp || 0;
    if (!(o.corpus > 0)) fail('Enter the amount you start with.');
    if (!(o.withdrawal > 0)) fail('Enter the monthly withdrawal.');
    if (!(step > -1)) fail('The yearly increase must be above -100%.');
    var bal = o.corpus, w = o.withdrawal, total = 0, path = [{ month: 0, balance: bal, withdrawn: 0, withdrawal: 0 }], ranOut = null, last = 0;
    for (var m = 0; m < n; m++) {
      if (m > 0 && m % 12 === 0) w *= 1 + step;
      bal *= 1 + i;
      var take = Math.min(w, bal);
      bal -= take; total += take; last = take;
      if (bal < 1e-6) bal = 0;
      path.push({ month: m + 1, balance: bal, withdrawn: total, withdrawal: take });
      if (bal === 0) { ranOut = m + 1; break; }
    }
    return { months: n, monthlyRate: i, finalBalance: bal, totalWithdrawn: total, ranOutAfter: ranOut, lastWithdrawal: last, path: path };
  }

  // The level monthly withdrawal (end of month) that uses up the corpus in exactly `years`.
  function swpMaxWithdrawal(corpus, annualReturn, years) {
    var n = Math.round(years * 12), i = monthlyRate(annualReturn);
    if (!(corpus > 0) || !(n >= 1)) fail('Enter the amount and the period.');
    if (Math.abs(i) < 1e-12) return corpus / n;
    var p = Math.pow(1 + i, n);
    return corpus * i * p / (p - 1);
  }

  /* ---------- DCF ---------- */

  /*
   * opts: fcf0 (latest annual free cash flow), years1, growth1, years2, growth2,
   *       discountRate, terminalMethod ('gordon' | 'multiple'), terminalGrowth, exitMultiple,
   *       netDebt (debt minus cash), shares, price (optional), midYear (bool)
   */
  function dcf(o) {
    var y1 = Math.round(o.years1 || 0), y2 = Math.round(o.years2 || 0), n = y1 + y2;
    if (!isNum(o.fcf0)) fail('Enter the latest free cash flow.');
    if (n < 1 || n > 50) fail('The forecast must be between 1 and 50 years.');
    if (!(o.discountRate > -1)) fail('Enter a discount rate.');
    var method = o.terminalMethod || 'gordon';
    if (method === 'gordon' && !(o.discountRate > o.terminalGrowth)) fail('The discount rate must be higher than the terminal growth rate.');
    var rows = [], fcf = o.fcf0, sumPV = 0;
    for (var t = 1; t <= n; t++) {
      var g = t <= y1 ? o.growth1 : o.growth2;
      fcf = fcf * (1 + g);
      var tt = o.midYear ? t - 0.5 : t;
      var df = 1 / Math.pow(1 + o.discountRate, tt);
      var pv = fcf * df;
      sumPV += pv;
      rows.push({ year: t, growth: g, fcf: fcf, discountFactor: df, pv: pv });
    }
    var tv = method === 'gordon'
      ? fcf * (1 + o.terminalGrowth) / (o.discountRate - o.terminalGrowth)
      : fcf * o.exitMultiple;
    var pvTV = tv / Math.pow(1 + o.discountRate, n);
    var ev = sumPV + pvTV;
    var equity = ev - (o.netDebt || 0);
    var res = { rows: rows, sumPV: sumPV, terminalValue: tv, pvTerminal: pvTV, enterpriseValue: ev,
      equityValue: equity, terminalShare: ev !== 0 ? pvTV / ev : NaN };
    if (o.shares > 0) {
      res.perShare = equity / o.shares;
      if (o.price > 0) {
        res.upside = res.perShare / o.price - 1;
        res.marginOfSafety = res.perShare > 0 ? 1 - o.price / res.perShare : NaN;
      }
    }
    return res;
  }

  /* ---------- EMI and amortisation ---------- */

  function emi(principal, annualRate, months) {
    if (!(principal > 0)) fail('Enter the loan amount.');
    if (!(months >= 1)) fail('Enter the loan tenure.');
    if (!(annualRate >= 0)) fail('The interest rate cannot be negative.');
    var r = annualRate / 12;
    if (r === 0) return principal / months;
    var p = Math.pow(1 + r, months);
    return principal * r * p / (p - 1);
  }

  /* Monthly schedule. extraMonthly is an optional prepayment paid with every EMI. */
  function amortization(principal, annualRate, months, extraMonthly, startDate) {
    var e = emi(principal, annualRate, months), r = annualRate / 12, extra = extraMonthly > 0 ? extraMonthly : 0;
    var bal = principal, rows = [], totalInterest = 0, totalExtra = 0;
    var start = startDate ? parseDate(startDate) : null;
    for (var m = 1; m <= months && bal > 1e-9; m++) {
      var interest = bal * r;
      var princ = Math.min(e - interest, bal);
      var pre = Math.min(extra, bal - princ);
      var opening = bal;
      bal = bal - princ - pre;
      if (bal < 1e-7) bal = 0;
      totalInterest += interest; totalExtra += pre;
      rows.push({ month: m, date: start ? fmtISO(addMonths(start, m - 1)) : null, opening: opening,
        payment: interest + princ, interest: interest, principal: princ, prepayment: pre, closing: bal });
    }
    var years = [];
    rows.forEach(function (row) {
      var yi = Math.ceil(row.month / 12) - 1;
      if (!years[yi]) years[yi] = { year: yi + 1, opening: row.opening, payment: 0, interest: 0, principal: 0, prepayment: 0, closing: 0 };
      var y = years[yi];
      y.payment += row.payment; y.interest += row.interest; y.principal += row.principal; y.prepayment += row.prepayment; y.closing = row.closing;
    });
    return { emi: e, rows: rows, years: years, months: rows.length, totalInterest: totalInterest,
      totalPrepayment: totalExtra, totalPaid: principal + totalInterest };
  }

  /* ---------- Black-Scholes ---------- */

  // Standard normal CDF from a Chebyshev fit of erfc (Numerical Recipes erfcc), fractional error below 1.2e-7.
  function normCdf(x) {
    var z = Math.abs(x) / Math.SQRT2;
    var t = 1 / (1 + 0.5 * z);
    var r = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 +
      t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 +
      t * (-0.82215223 + t * 0.17087277)))))))));
    var cdf = 1 - 0.5 * r;
    return x >= 0 ? cdf : 1 - cdf;
  }

  /* type 'CE' (call) or 'PE' (put); T in years; r, sigma, q as decimals. */
  function bsPrice(type, S, K, T, r, sigma, q) {
    q = q || 0;
    if (!(S > 0) || !(K > 0)) return NaN;
    if (!(T > 0) || !(sigma > 0)) {
      return type === 'CE' ? Math.max(S - K, 0) : Math.max(K - S, 0);
    }
    var sq = sigma * Math.sqrt(T);
    var d1 = (Math.log(S / K) + (r - q + sigma * sigma / 2) * T) / sq, d2 = d1 - sq;
    if (type === 'CE') return S * Math.exp(-q * T) * normCdf(d1) - K * Math.exp(-r * T) * normCdf(d2);
    return K * Math.exp(-r * T) * normCdf(-d2) - S * Math.exp(-q * T) * normCdf(-d1);
  }

  /* ---------- Option strategies ----------
   * leg: { kind: 'CE' | 'PE' | 'FUT', side: 1 (buy) | -1 (sell), strike, premium, qty }
   * For FUT, "strike" is the entry price and premium is ignored.
   */
  function legPayoff(leg, S) {
    var q = leg.side * leg.qty;
    if (leg.kind === 'FUT') return q * (S - leg.strike);
    var intrinsic = leg.kind === 'CE' ? Math.max(S - leg.strike, 0) : Math.max(leg.strike - S, 0);
    return q * (intrinsic - leg.premium);
  }
  function payoff(legs, S) { var s = 0; for (var i = 0; i < legs.length; i++) s += legPayoff(legs[i], S); return s; }

  /* Profit or loss today (before expiry) using Black-Scholes; daysLeft is calendar days. */
  function valueToday(legs, S, daysLeft, r, sigma) {
    var T = Math.max(daysLeft, 0) / 365, s = 0;
    for (var i = 0; i < legs.length; i++) {
      var L = legs[i], q = L.side * L.qty;
      if (L.kind === 'FUT') { s += q * (S - L.strike); continue; }
      var iv = L.iv > 0 ? L.iv : sigma;
      s += q * (bsPrice(L.kind, S, L.strike, T, r, iv) - L.premium);
    }
    return s;
  }

  function validateLegs(legs) {
    if (!legs.length) fail('Add at least one leg.');
    legs.forEach(function (L, i) {
      if (!(L.strike > 0)) fail('Leg ' + (i + 1) + ' needs a strike or entry price above zero.');
      if (!(L.qty > 0)) fail('Leg ' + (i + 1) + ' needs a quantity above zero.');
      if (L.kind !== 'FUT' && !(L.premium >= 0)) fail('Leg ' + (i + 1) + ' needs a premium of zero or more.');
    });
  }

  /* Exact expiry statistics: the payoff is piecewise linear with kinks at the strikes. */
  function strategyStats(legs) {
    validateLegs(legs);
    var pts = [0];
    legs.forEach(function (L) { if (L.kind !== 'FUT') pts.push(L.strike); });
    pts = pts.filter(function (v, i, a) { return a.indexOf(v) === i; }).sort(function (a, b) { return a - b; });
    var vals = pts.map(function (p) { return payoff(legs, p); });
    var last = pts[pts.length - 1];
    var slopeRight = payoff(legs, last + 1) - payoff(legs, last);
    var eps = 1e-9;
    var maxProfit = slopeRight > eps ? Infinity : Math.max.apply(null, vals);
    var maxLoss = slopeRight < -eps ? -Infinity : Math.min.apply(null, vals);
    var be = [];
    function push(x) { x = Math.round(x * 100) / 100; if (x >= 0 && be.every(function (b) { return Math.abs(b - x) > 0.005; })) be.push(x); }
    for (var i = 0; i < pts.length - 1; i++) {
      var a = vals[i], b = vals[i + 1];
      if (a === 0 && i > 0) push(pts[i]);
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) push(pts[i] + (pts[i + 1] - pts[i]) * (-a / (b - a)));
    }
    var vl = vals[vals.length - 1];
    if (vl === 0 && pts.length > 1) push(last);
    if (Math.abs(slopeRight) > eps) { var x = last - vl / slopeRight; if (x > last) push(x); }
    be.sort(function (a, b) { return a - b; });
    var netPremium = legs.reduce(function (s, L) { return L.kind === 'FUT' ? s : s - L.side * L.premium * L.qty; }, 0);
    return { maxProfit: maxProfit, maxLoss: maxLoss, breakevens: be, netPremium: netPremium,
      riskReward: isFinite(maxProfit) && isFinite(maxLoss) && maxLoss < 0 ? maxProfit / -maxLoss : NaN };
  }

  /* ---------- F&O margin estimate (SPAN-style scenario scan) ----------
   * p: { spot, daysLeft, rate, iv (decimal), priceScanPct, volScanPts, extremeMultiple, extremeCover,
   *      exposurePct, legs: [{ kind, side, strike, premium, qty }] }
   * For FUT legs, strike is the futures price traded.
   */
  var SCENARIOS = (function () {
    var s = [], moves = [0, 1 / 3, -1 / 3, 2 / 3, -2 / 3, 1, -1];
    moves.forEach(function (m) { s.push({ move: m, vol: 1, weight: 1 }); s.push({ move: m, vol: -1, weight: 1 }); });
    s.push({ move: 'X+', vol: 0, weight: 0 }); s.push({ move: 'X-', vol: 0, weight: 0 });
    return s;
  })();

  function marginEstimate(p) {
    validateLegs(p.legs);
    if (!(p.spot > 0)) fail('Enter the underlying price.');
    if (!(p.priceScanPct > 0)) fail('Enter the price scan range.');
    var T = Math.max(p.daysLeft || 0, 0) / 365, r = p.rate || 0;
    var scan = p.priceScanPct / 100, volScan = (p.volScanPts || 0) / 100;
    var xMult = p.extremeMultiple > 0 ? p.extremeMultiple : 2, xCover = p.extremeCover >= 0 ? p.extremeCover / 100 : 0.35;
    function legValue(L, S, sig, tt) {
      if (L.kind === 'FUT') return S;
      return bsPrice(L.kind, S, L.strike, tt, r, Math.max(sig, 0.0001));
    }
    function portValue(S, dv) {
      var s = 0;
      p.legs.forEach(function (L) { s += L.side * L.qty * legValue(L, S, (L.iv > 0 ? L.iv : p.iv) + dv, T); });
      return s;
    }
    var base = portValue(p.spot, 0);
    var results = SCENARIOS.map(function (sc, i) {
      var move, cover = 1, dv = sc.vol * volScan;
      if (sc.move === 'X+') { move = xMult * scan; cover = xCover; }
      else if (sc.move === 'X-') { move = -xMult * scan; cover = xCover; }
      else move = sc.move * scan;
      var S = p.spot * (1 + move);
      var pnl = (portValue(S, dv) - base) * cover;
      return { n: i + 1, priceMove: move, volChange: dv, price: S, pnl: pnl, loss: -pnl };
    });
    var worst = results.reduce(function (m, x) { return x.loss > m.loss ? x : m; }, results[0]);
    var scanRisk = Math.max(0, worst.loss);
    var longOptionValue = 0, shortOptionValue = 0, premiumPaid = 0, premiumReceived = 0, exposureBase = 0;
    p.legs.forEach(function (L) {
      if (L.kind === 'FUT') { exposureBase += L.strike * L.qty; return; }
      var v = L.qty * legValue(L, p.spot, L.iv > 0 ? L.iv : p.iv, T);
      if (L.side > 0) { longOptionValue += v; premiumPaid += L.qty * L.premium; }
      else { shortOptionValue += v; exposureBase += p.spot * L.qty; premiumReceived += L.qty * L.premium; }
    });
    // SPAN's rule: requirement = scan risk - net option value (long option value minus short option value).
    // Bought options are paid for in full, so they count as cover; sold options add their current value.
    var netOptionValue = longOptionValue - shortOptionValue;
    var spanEstimate = Math.max(0, scanRisk - netOptionValue);
    var exposure = exposureBase * (p.exposurePct || 0) / 100;
    var margin = spanEstimate + exposure;
    return { scenarios: results, worst: worst, scanRisk: scanRisk, longOptionValue: longOptionValue, shortOptionValue: shortOptionValue,
      netOptionValue: netOptionValue, span: spanEstimate, exposure: exposure, exposureBase: exposureBase, margin: margin,
      premiumPaid: premiumPaid, premiumReceived: premiumReceived,
      // Own cash needed if the broker credits premium received toward margin.
      fundsNeeded: Math.max(0, margin + premiumPaid - premiumReceived) };
  }

  return {
    parseDate: parseDate, addMonths: addMonths, fmtISO: fmtISO, daysBetween: daysBetween,
    cagr: cagr, futureValue: futureValue, yearsFromDates: yearsFromDates,
    xnpv: xnpv, xirr: xirr, sipFlows: sipFlows,
    monthlyRate: monthlyRate, realReturn: realReturn, todaysValue: todaysValue, sharpe: sharpe,
    growth: growth, swp: swp, swpMaxWithdrawal: swpMaxWithdrawal,
    dcf: dcf,
    emi: emi, amortization: amortization,
    normCdf: normCdf, bsPrice: bsPrice,
    legPayoff: legPayoff, payoff: payoff, valueToday: valueToday, strategyStats: strategyStats,
    marginEstimate: marginEstimate, SCENARIOS: SCENARIOS
  };
});
