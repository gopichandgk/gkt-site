/* chart.js - a small dependency-free SVG line chart with a crosshair tooltip.
 * FCChart.line(container, {
 *   series: [{ name, color, dash, points: [{x, y}] }],   // all series share the same x values
 *   xFmt, yFmt, xTitle, yTitle, height,
 *   profitShade: true,           // shade series[0] green above zero and red below
 *   refLines: [{ x, label }]     // dashed vertical reference lines (e.g. spot price, breakevens)
 * })
 */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  var uid = 0;

  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function niceStep(range, count) {
    var raw = range / Math.max(count, 1), mag = Math.pow(10, Math.floor(Math.log10(raw))), n = raw / mag;
    return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
  }
  function ticks(min, max, count) {
    if (min === max) { min -= 1; max += 1; }
    var step = niceStep(max - min, count), start = Math.ceil(min / step) * step, out = [];
    for (var v = start; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : v);
    return out;
  }
  function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  function line(container, opts) {
    var state = { opts: opts };
    container.classList.add('chart');
    container.textContent = '';
    var tip = document.createElement('div'); tip.className = 'tip'; tip.setAttribute('role', 'status');
    var host = document.createElement('div');
    container.appendChild(host); container.appendChild(tip);

    function render() {
      var o = state.opts, W = Math.max(container.clientWidth || 600, 280), H = o.height || (W < 520 ? 260 : 340);
      var m = { l: 64, r: 16, t: 14, b: o.xTitle ? 46 : 30 };
      if (W < 520) m.l = 52;
      host.textContent = '';
      var all = [];
      o.series.forEach(function (s) { s.points.forEach(function (p) { if (isFinite(p.y)) all.push(p); }); });
      if (!all.length) return;
      var xs = o.series[0].points.map(function (p) { return p.x; });
      var xmin = xs[0], xmax = xs[xs.length - 1];
      var ymin = Math.min.apply(null, all.map(function (p) { return p.y; }));
      var ymax = Math.max.apply(null, all.map(function (p) { return p.y; }));
      if (o.profitShade) { ymin = Math.min(ymin, 0); ymax = Math.max(ymax, 0); }
      var pad = (ymax - ymin) * 0.08 || Math.abs(ymax) * 0.1 || 1;
      ymin -= pad; ymax += pad;
      var yt = ticks(ymin, ymax, H < 300 ? 4 : 6), xt = ticks(xmin, xmax, W < 520 ? 4 : 7);
      var X = function (v) { return m.l + (v - xmin) / (xmax - xmin || 1) * (W - m.l - m.r); };
      var Y = function (v) { return m.t + (ymax - v) / (ymax - ymin || 1) * (H - m.t - m.b); };
      var svg = el('svg', { viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'img', 'aria-label': o.ariaLabel || 'Chart', tabindex: 0 }, host);
      var id = 'c' + (++uid);
      var grid = css('--grid'), axis = css('--axis'), text2 = css('--text-2');

      yt.forEach(function (v) {
        if (v < ymin || v > ymax) return;
        el('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), stroke: v === 0 ? axis : grid, 'stroke-width': 1 }, svg);
        var t = el('text', { x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end', 'font-size': 11.5, fill: text2 }, svg);
        t.textContent = (o.yFmt || String)(v);
      });
      xt.forEach(function (v) {
        if (v < xmin || v > xmax) return;
        var t = el('text', { x: X(v), y: H - m.b + 18, 'text-anchor': 'middle', 'font-size': 11.5, fill: text2 }, svg);
        t.textContent = (o.xFmt || String)(v);
      });
      el('line', { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b, stroke: axis, 'stroke-width': 1 }, svg);
      if (o.xTitle) { var xtl = el('text', { x: (m.l + W - m.r) / 2, y: H - 8, 'text-anchor': 'middle', 'font-size': 12, fill: text2 }, svg); xtl.textContent = o.xTitle; }

      var d = function (pts) {
        var s = '', started = false;
        pts.forEach(function (p) { if (!isFinite(p.y)) { started = false; return; } s += (started ? 'L' : 'M') + X(p.x).toFixed(2) + ',' + Y(p.y).toFixed(2); started = true; });
        return s;
      };

      if (o.profitShade) {
        var p0 = o.series[0].points, z = Y(0);
        var area = 'M' + X(p0[0].x) + ',' + z + d(p0).replace(/^M/, 'L') + 'L' + X(p0[p0.length - 1].x) + ',' + z + 'Z';
        var defs = el('defs', {}, svg);
        var cu = el('clipPath', { id: id + 'u' }, defs); el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: Math.max(z - m.t, 0) }, cu);
        var cd = el('clipPath', { id: id + 'd' }, defs); el('rect', { x: m.l, y: z, width: W - m.l - m.r, height: Math.max(H - m.b - z, 0) }, cd);
        el('path', { d: area, fill: css('--good-fill'), 'clip-path': 'url(#' + id + 'u)' }, svg);
        el('path', { d: area, fill: css('--bad-fill'), 'clip-path': 'url(#' + id + 'd)' }, svg);
      }

      (o.refLines || []).forEach(function (r) {
        if (r.x < xmin || r.x > xmax) return;
        el('line', { x1: X(r.x), x2: X(r.x), y1: m.t, y2: H - m.b, stroke: text2, 'stroke-width': 1.5, 'stroke-dasharray': '6 4', opacity: 0.7 }, svg);
        if (r.label) {
          var lt = el('text', { x: X(r.x) + 4, y: m.t + 11, 'font-size': 11, fill: text2 }, svg);
          lt.textContent = r.label;
        }
      });

      o.series.forEach(function (s) {
        el('path', { d: d(s.points), fill: 'none', stroke: s.color, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', 'stroke-dasharray': s.dash ? '5 4' : null }, svg);
      });

      // Hover / keyboard layer
      var cross = el('line', { y1: m.t, y2: H - m.b, stroke: text2, 'stroke-width': 1, visibility: 'hidden' }, svg);
      var dots = o.series.map(function (s) { return el('circle', { r: 4.5, fill: s.color, stroke: css('--surface'), 'stroke-width': 2, visibility: 'hidden' }, svg); });
      var hit = el('rect', { x: m.l, y: m.t, width: W - m.l - m.r, height: H - m.t - m.b, fill: 'transparent' }, svg);
      var idx = -1;
      function show(i) {
        idx = Math.max(0, Math.min(xs.length - 1, i));
        var x = xs[idx], px = X(x);
        cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', 'visible');
        tip.textContent = '';
        var head = document.createElement('div'); head.className = 'tx'; head.textContent = (o.xTipFmt || o.xFmt || String)(x); tip.appendChild(head);
        o.series.forEach(function (s, k) {
          var y = s.points[idx].y;
          if (isFinite(y)) { dots[k].setAttribute('cx', px); dots[k].setAttribute('cy', Y(y)); dots[k].setAttribute('visibility', 'visible'); }
          else dots[k].setAttribute('visibility', 'hidden');
          var row = document.createElement('div'); row.className = 'row';
          var key = document.createElement('span'); key.className = 'key'; key.style.background = s.color;
          var val = document.createElement('span'); val.className = 'val'; val.textContent = (o.yTipFmt || o.yFmt || String)(y);
          var nm = document.createElement('span'); nm.className = 'muted'; nm.textContent = s.name;
          row.appendChild(key); row.appendChild(val); row.appendChild(nm); tip.appendChild(row);
        });
        tip.style.display = 'block';
        var tw = tip.offsetWidth, left = px + 14;
        if (left + tw > W) left = px - tw - 14;
        tip.style.left = Math.max(0, left) + 'px'; tip.style.top = m.t + 'px';
      }
      function hide() { cross.setAttribute('visibility', 'hidden'); dots.forEach(function (c) { c.setAttribute('visibility', 'hidden'); }); tip.style.display = 'none'; }
      function nearest(clientX) {
        var r = svg.getBoundingClientRect(), x = (clientX - r.left) * (W / r.width);
        var v = xmin + (x - m.l) / (W - m.l - m.r) * (xmax - xmin), best = 0, bd = Infinity;
        for (var i = 0; i < xs.length; i++) { var dd = Math.abs(xs[i] - v); if (dd < bd) { bd = dd; best = i; } }
        return best;
      }
      hit.addEventListener('pointermove', function (e) { show(nearest(e.clientX)); });
      hit.addEventListener('pointerdown', function (e) { show(nearest(e.clientX)); });
      hit.addEventListener('pointerleave', hide);
      svg.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') { show(idx < 0 ? 0 : idx + Math.max(1, Math.round(xs.length / 50))); e.preventDefault(); }
        else if (e.key === 'ArrowLeft') { show(idx < 0 ? xs.length - 1 : idx - Math.max(1, Math.round(xs.length / 50))); e.preventDefault(); }
        else if (e.key === 'Escape') hide();
      });
      svg.addEventListener('blur', hide);
    }

    render();
    if (window.ResizeObserver) {
      var lastW = container.clientWidth;
      new ResizeObserver(function () { if (Math.abs(container.clientWidth - lastW) > 4) { lastW = container.clientWidth; render(); } }).observe(container);
    }
    return { update: function (newOpts) { state.opts = newOpts; render(); } };
  }

  window.FCChart = { line: line };
})();
