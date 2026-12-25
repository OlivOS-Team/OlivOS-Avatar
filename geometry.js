/* Shared geometry for the interactive debug page.
 * Mirrors components_v2.py / base_hex.py exactly.  All coordinates are in the
 * 44 x 44 avatar space unless noted.
 */
const GEO = (function () {
  const SIZE = 44;
  const R = 14.344;
  const T = R * 0.2391;
  const S = R * 0.1897;
  const L = R * (1 + Math.sqrt(3) * 0.2391 - 2 * 0.1897);
  const H6 = R * Math.sqrt(3) / 2;
  const C = [22.0, 22.0];
  const GAP = R * 0.08947;
  const ALONG = GAP / 0.8660254;
  // Far enough past the border that the slanted far end face is completely
  // outside even for square (non-rounded) corners, including oblique exits.
  const OVER = 6.5;
  const L_ALONG_CUT = GAP / 0.8660254;
  const K = T / Math.sqrt(3);
  const LCUT = T / 0.8660254;
  const ANGLES = [0, 60, 120, 180, 240, 300];
  const CORE_EDGE = { 1: 2, 2: 1, 3: 0, 4: 5, 5: 4, 6: 3 };
  const CORE_NAMES = {
    1: '右下', 2: '右上', 3: '顶', 4: '左上', 5: '左下', 6: '底',
  };

  function unit(dx, dy) {
    const l = Math.hypot(dx, dy);
    return [dx / l, dy / l];
  }

  function rotate(p, deg, cx, cy) {
    const a = (deg * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    const dx = p[0] - cx, dy = p[1] - cy;
    return [cx + dx * ca - dy * sa, cy + dx * sa + dy * ca];
  }

  function edgeData(i) {
    const verts = [];
    for (let k = 0; k < 6; k++) {
      const a = (60 * k * Math.PI) / 180;
      verts.push([C[0] + R * Math.cos(a), C[1] + R * Math.sin(a)]);
    }
    const A = verts[(i + 4) % 6];
    const B = verts[(i + 5) % 6];
    const dx = B[0] - A[0], dy = B[1] - A[1];
    const len = Math.hypot(dx, dy);
    const u = [dx / len, dy / len];
    const n = [dy / len, -dx / len];
    const mid = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2];
    return { A, B, u, n, mid, angle: ANGLES[i] };
  }

  function stripPoly(cx, cy, angleDeg, length, thickness, wideUp) {
    const t = thickness;
    const k = t / Math.sqrt(3);
    const Ln = Math.max(length, 2 * k + 0.5);
    let local = [
      [-Ln / 2, t / 2],
      [Ln / 2, t / 2],
      [Ln / 2 - k, -t / 2],
      [-Ln / 2 + k, -t / 2],
    ];
    if (wideUp) local = local.map((p) => [p[0], -p[1]]);
    const a = (angleDeg * Math.PI) / 180;
    const ca = Math.cos(a), sa = Math.sin(a);
    return local.map((p) => [
      cx + p[0] * ca - p[1] * sa,
      cy + p[0] * sa + p[1] * ca,
    ]);
  }

  function edgeStrip(mid, angleDeg, length, thickness, normal, baseOutward) {
    const a = (angleDeg * Math.PI) / 180;
    const off = [
      -Math.sin(a) * thickness / 2,
      Math.cos(a) * thickness / 2,
    ];
    const dot = off[0] * normal[0] + off[1] * normal[1];
    const wideUp = (dot > 0) !== baseOutward;
    return stripPoly(mid[0], mid[1], angleDeg, length, thickness, wideUp);
  }

  function ringStrip(i) {
    const e = edgeData(i);
    const center = [e.mid[0] + e.u[0] * S, e.mid[1] + e.u[1] * S];
    return edgeStrip(center, e.angle, L, T, e.n, false);
  }

  function ringPolys() {
    const out = [];
    for (let i = 0; i < 6; i++) out.push(ringStrip(i));
    return out;
  }

  function borderDistance(p, d) {
    let best = null;
    const candidates = [
      [0, 0], [SIZE, 0], [0, 1], [SIZE, 1],
    ];
    for (const [val, idx] of candidates) {
      const dv = d[idx];
      if (Math.abs(dv) < 1e-9) continue;
      const t = (val - p[idx]) / dv;
      if (t > 0 && (best === null || t < best)) best = t;
    }
    return best === null ? 0 : best;
  }

  function extend(start, dir, n, angle, baseOutward) {
    const d = borderDistance(start, dir);
    const length = d + OVER + 0.5;
    const center = [
      start[0] + dir[0] * length / 2,
      start[1] + dir[1] * length / 2,
    ];
    return edgeStrip(center, angle, length, T, n, baseOutward);
  }

  function forward(core) {
    const e = edgeData(CORE_EDGE[core]);
    const ax = S + L / 2 - T / Math.sqrt(3);
    const start = [e.mid[0] + e.u[0] * ax, e.mid[1] + e.u[1] * ax];
    return extend(start, e.u, e.n, e.angle, true);
  }

  function reverse(core) {
    const e = edgeData(CORE_EDGE[core]);
    const ax = S - L / 2 + T / Math.sqrt(3) - GAP / 0.8660254;
    const start = [e.mid[0] + e.u[0] * ax, e.mid[1] + e.u[1] * ax];
    return extend(start, [-e.u[0], -e.u[1]], e.n, e.angle, true);
  }

  function turn(core) {
    const eIdx = CORE_EDGE[core];
    const e = edgeData(eIdx);
    const r = ringStrip(eIdx);
    const Bc = r[2]; // outer side corner at +u end
    const P = [Bc[0] + e.u[0] * ALONG, Bc[1] + e.u[1] * ALONG];
    const Q = [P[0] + e.u[0] * LCUT, P[1] + e.u[1] * LCUT];
    const prev = edgeData((eIdx + 1) % 6);
    const ext = prev.u;
    const Llong = borderDistance(P, ext) + OVER + 0.5;
    return [
      P,
      Q,
      [Q[0] + ext[0] * Llong, Q[1] + ext[1] * Llong],
      [P[0] + ext[0] * Llong, P[1] + ext[1] * Llong],
    ];
  }

  function component(cls, core) {
    if (cls === 1) return forward(core);
    if (cls === 2) return reverse(core);
    if (cls === 3) return turn(core);
    throw new Error('bad class ' + cls);
  }

  function offsetConvex(poly, dist) {
    const n = poly.length;
    let cx = 0, cy = 0;
    for (const p of poly) { cx += p[0]; cy += p[1]; }
    cx /= n; cy /= n;
    const lines = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const ln = Math.hypot(dx, dy);
      dx /= ln; dy /= ln;
      let nx = dy, ny = -dx;
      const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      if (nx * (mx - cx) + ny * (my - cy) < 0) { nx = -nx; ny = -ny; }
      lines.push([[a[0] + nx * dist, a[1] + ny * dist], [dx, dy]]);
    }
    const pts = [];
    for (let i = 0; i < n; i++) {
      const [p1, d1] = lines[(i - 1 + n) % n];
      const [p2, d2] = lines[i];
      const den = d1[0] * d2[1] - d1[1] * d2[0];
      if (Math.abs(den) < 1e-9) { pts.push(p2); continue; }
      const t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den;
      pts.push([p1[0] + d1[0] * t, p1[1] + d1[1] * t]);
    }
    return pts;
  }

  function polysOverlap(p1, p2, margin) {
    margin = margin || 0;
    for (const poly of [p1, p2]) {
      const n = poly.length;
      for (let i = 0; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n];
        let nx = b[1] - a[1], ny = a[0] - b[0];
        const ln = Math.hypot(nx, ny);
        if (ln < 1e-9) continue;
        nx /= ln; ny /= ln;
        let amin = Infinity, amax = -Infinity, bmin = Infinity, bmax = -Infinity;
        for (const q of p1) {
          const v = q[0] * nx + q[1] * ny;
          if (v < amin) amin = v;
          if (v > amax) amax = v;
        }
        for (const q of p2) {
          const v = q[0] * nx + q[1] * ny;
          if (v < bmin) bmin = v;
          if (v > bmax) bmax = v;
        }
        if (amax + margin <= bmin || bmax + margin <= amin) return false;
      }
    }
    return true;
  }

  function segDist(p1, p2, q1, q2) {
    function ptSeg(p, a, b) {
      const abx = b[0] - a[0], aby = b[1] - a[1];
      const apx = p[0] - a[0], apy = p[1] - a[1];
      const den = abx * abx + aby * aby;
      const t = den === 0 ? 0 : Math.max(0, Math.min(1, (apx * abx + apy * aby) / den));
      return Math.hypot(p[0] - (a[0] + abx * t), p[1] - (a[1] + aby * t));
    }
    function ccw(a, b, c) {
      return (c[1] - a[1]) * (b[0] - a[0]) - (b[1] - a[1]) * (c[0] - a[0]);
    }
    const d1 = ccw(p1, p2, q1), d2 = ccw(p1, p2, q2);
    const d3 = ccw(q1, q2, p1), d4 = ccw(q1, q2, p2);
    if (((d1 > 0) !== (d2 > 0)) && ((d3 > 0) !== (d4 > 0))) return 0;
    return Math.min(
      ptSeg(p1, q1, q2), ptSeg(p2, q1, q2),
      ptSeg(q1, p1, p2), ptSeg(q2, p1, p2),
    );
  }

  function polyDist(A, B) {
    let best = Infinity;
    for (let i = 0; i < A.length; i++) {
      for (let j = 0; j < B.length; j++) {
        const d = segDist(A[i], A[(i + 1) % A.length], B[j], B[(j + 1) % B.length]);
        if (d < best) best = d;
      }
    }
    return best;
  }

  function isOutOfBounds(poly) {
    for (const p of poly) {
      if (p[0] < 0 || p[0] > SIZE || p[1] < 0 || p[1] > SIZE) return true;
    }
    return false;
  }

  return {
    SIZE, R, T, S, L, H6, C, GAP, ALONG, OVER, ANGLES, CORE_EDGE, CORE_NAMES,
    unit, edgeData, stripPoly, edgeStrip, ringStrip, ringPolys,
    borderDistance, extend, forward, reverse, turn, component,
    offsetConvex, polysOverlap, segDist, polyDist, isOutOfBounds,
  };
})();

if (typeof module !== 'undefined') module.exports = GEO;
