/* geo.js — 《彩虹是个圆》的全部数学。
 * 屏上每一个数字都从这里算出来，不写死：
 *   - 各色光的主虹/副虹角（由折射率数值求极值）
 *   - 雨滴内的真实光路折点（折射 → 内部反射 → 再折射）
 *   - 天球到屏幕的投影（地平线视角看弧 / 顶点视角看圆，同一套公式）
 */
(function (G) {
'use strict';
const { W, H, clamp, lerp, rgba, mix } = G.VK;
const D2R = Math.PI / 180, R2D = 180 / Math.PI;

/* ---------- 1. 彩虹角：由折射率求总偏向角的极值 ---------- */
/* 总偏向 D = 180° + 2α − 4β（主虹，一次内部反射），β = arcsin(sinα/n)。
   对 α 求极值得 sin²α = (4 − n²)/3；副虹（两次反射）D = 360° + 2α − 6β，
   极值得 sin²α = (9 − n²)/8。两者都由解析式给出，再与数值扫描互相校验。 */
function rainbowAngle(n, secondary) {
  const s2 = secondary ? (9 - n * n) / 8 : (4 - n * n) / 3;
  const alpha = Math.asin(Math.sqrt(clamp(s2, 0, 1)));
  const beta = Math.asin(Math.sin(alpha) / n);
  const dev = secondary ? (2 * Math.PI + 2 * alpha - 6 * beta) : (Math.PI + 2 * alpha - 4 * beta);
  const deg = dev * R2D;
  return secondary ? deg - 180 : 180 - deg;
}
/* 数值扫描校验（开发时用；片子里不依赖） */
function rainbowAngleScan(n, secondary) {
  let best = null;
  for (let i = 1; i < 200000; i++) {
    const a = i * (Math.PI / 2) / 200000, b = Math.asin(Math.sin(a) / n);
    const dev = secondary ? (2 * Math.PI + 2 * a - 6 * b) : (Math.PI + 2 * a - 4 * b);
    if (best === null || dev < best) best = dev;
  }
  const deg = best * R2D;
  return secondary ? deg - 180 : 180 - deg;
}

/* 七色（牛顿七色：红橙黄绿青蓝紫）；n 取标准空气中的水 refr index 区间 */
const SPECTRUM = [
  { key: 'red',    zh: '红', n: 1.3310 },
  { key: 'orange', zh: '橙', n: 1.3330 },
  { key: 'yellow', zh: '黄', n: 1.3370 },
  { key: 'green',  zh: '绿', n: 1.3400 },
  { key: 'cyan',   zh: '青', n: 1.3415 },
  { key: 'blue',   zh: '蓝', n: 1.3430 },
  { key: 'violet', zh: '紫', n: 1.3440 },
];
const COLORS = {
  red:    '#FF4B3E',
  orange: '#FF9130',
  yellow: '#FFD84A',
  green:  '#4FD97F',
  cyan:   '#2FD3C6',
  blue:   '#4A96F0',
  violet: '#9A6BE8',
};
SPECTRUM.forEach(s => {
  s.primary = rainbowAngle(s.n, false);
  s.secondary = rainbowAngle(s.n, true);
  s.color = COLORS[s.key];
});
const PRIM_MIN = Math.min(...SPECTRUM.map(s => s.primary));      // 紫：40.51°
const PRIM_MAX = Math.max(...SPECTRUM.map(s => s.primary));      // 红：42.37°
const SEC_MIN = Math.min(...SPECTRUM.map(s => s.secondary));     // 红：50.37°
const SEC_MAX = Math.max(...SPECTRUM.map(s => s.secondary));     // 紫：53.73°
const PRIM_SPAN = PRIM_MAX - PRIM_MIN;
const SEC_SPAN = SEC_MAX - SEC_MIN;

/* ---------- 2. 雨滴内的光路（单位球截面） ---------- */
/* 坐标系：雨滴中心在原点，半径 1；屏幕坐标 y 向下。
   阳光沿 +x 水平射入（d0 = (1,0)），入射点在雨滴左上（A 在 -x 一侧偏上）。
   路径：入射折射 → 背面内部反射 → 再次折射出射。
   出射方向 d_out 与「指向太阳的方向」(−x) 的夹角 = 彩虹角。 */
function refractIn(d, nrm, nidx) {
  const cosi = -(d[0] * nrm[0] + d[1] * nrm[1]);
  const sinr = Math.sqrt(Math.max(0, 1 - cosi * cosi)) / nidx;
  const cosr = Math.sqrt(Math.max(0, 1 - sinr * sinr));
  const l = Math.hypot(d[0] + cosi * nrm[0], d[1] + cosi * nrm[1]);
  const t = [(d[0] + cosi * nrm[0]) / l, (d[1] + cosi * nrm[1]) / l];
  return [cosr * nrm[0] + sinr * t[0], cosr * nrm[1] + sinr * t[1]];
}
function refractOut(d, nrm, nidx) {
  const cosi = clamp(d[0] * nrm[0] + d[1] * nrm[1], -1, 1);
  const sinr = Math.min(1, nidx * Math.sqrt(Math.max(0, 1 - cosi * cosi)));
  const cosr = Math.sqrt(Math.max(0, 1 - sinr * sinr));
  const l = Math.hypot(d[0] - cosi * nrm[0], d[1] - cosi * nrm[1]);
  const t = [(d[0] - cosi * nrm[0]) / l, (d[1] - cosi * nrm[1]) / l];
  return [cosr * nrm[0] + sinr * t[0], cosr * nrm[1] + sinr * t[1]];
}
function dropPath(n, secondary) {
  const s2 = secondary ? (9 - n * n) / 8 : (4 - n * n) / 3;
  const alpha = Math.asin(Math.sqrt(clamp(s2, 0, 1)));
  const A = [-Math.cos(alpha), -Math.sin(alpha)];          // 入射点（左上）
  const d0 = [1, 0];
  const d1 = refractIn(d0, [-A[0], -A[1]], n);            // 折射入内
  const hit = (P, d) => { const b = -2 * (P[0] * d[0] + P[1] * d[1]); return [P[0] + b * d[0], P[1] + b * d[1]]; };
  const refl = (d, P) => { const k = d[0] * P[0] + d[1] * P[1]; return [d[0] - 2 * k * P[0], d[1] - 2 * k * P[1]]; };
  const B = hit(A, d1);
  const d2 = refl(d1, B);
  const C = hit(B, d2);
  let dIn = d2, Pout = C;
  if (secondary) {
    const d3 = refl(d2, C);
    const D = hit(C, d3);
    dIn = d3; Pout = D;
  }
  const dOut = refractOut(dIn, Pout, n);
  /* 彩虹角 = 出射方向与「指向太阳」(−x) 的夹角 */
  const cosang = clamp(-dOut[0], -1, 1);
  const measured = Math.acos(cosang) * R2D;
  return { A, B, C, Pout, dIn, dOut, alpha: alpha * R2D, measured, analytic: rainbowAngle(n, secondary) };
}

/* ---------- 3. 天球 → 屏幕 ---------- */
/* 世界系：x 右，y 上，z 前（朝观察者视线方向）。
   太阳在身后仰角 hs → 太阳方向 s = (0, sin hs, −cos hs)；反日点 a = −s。
   彩虹是以 a 为轴心、角半径 Rr 的圆（天球上），地面视角看到它在地平线以上的一段弧。
   投影用 gnomonic（把视线方向所在的平面映到屏幕），当视线正对圆心时它正好是一个圆。 */
function sphereProject(p, opt) {
  if (p[2] <= 0.02) return null;
  return [opt.cx + opt.f * p[0] / p[2], opt.hy - opt.f * p[1] / p[2]];
}
function antiSolar(hsDeg) {
  const hs = hsDeg * D2R;
  return [0, -Math.sin(hs), Math.cos(hs)];
}
/* 彩虹圆上一点：与反日点夹角 Rr，方位参数 phi（0 = 最高处，向两侧展开） */
function rainbowPoint(a, Rr, phi) {
  const up = [0, 1, 0];
  const d = up[0] * a[0] + up[1] * a[1] + up[2] * a[2];
  let w = [up[0] - d * a[0], up[1] - d * a[1], up[2] - d * a[2]];
  const wl = Math.hypot(w[0], w[1], w[2]); w = [w[0] / wl, w[1] / wl, w[2] / wl];
  /* u = a × w */
  const u = [a[1] * w[2] - a[2] * w[1], a[2] * w[0] - a[0] * w[2], a[0] * w[1] - a[1] * w[0]];
  const c = Math.cos(Rr * D2R), s = Math.sin(Rr * D2R);
  const cp = Math.cos(phi), sp = Math.sin(phi);
  return [
    a[0] * c + (w[0] * cp + u[0] * sp) * s,
    a[1] * c + (w[1] * cp + u[1] * sp) * s,
    a[2] * c + (w[2] * cp + u[2] * sp) * s,
  ];
}
/* 显示用的角半径：真实七色只跨 1.86°，画在屏幕上会叠成一条白带。
   这里把「相对中间色的偏差」放大 K 倍，让七色分得开；
   屏上标注的角度仍然是真值（尺子那一镜量的是真值）。 */
function dispAngles(which, K) {
  const list = which === 'secondary' ? SPECTRUM.slice().reverse() : SPECTRUM;
  const angs = list.map(s => which === 'secondary' ? s.secondary : s.primary);
  const mean = angs.reduce((a, b) => a + b, 0) / angs.length;
  return list.map((s, i) => ({
    s,
    trueAngle: angs[i],
    dispAngle: mean + (angs[i] - mean) * K,
  }));
}
/* 一条彩虹色带的屏幕折线：给定角半径 Rr，扫 phi，返回 [{x,y,elev}] */
function rainbowBand(Rr, hsDeg, opt, phiFrom, phiTo, n) {
  const a = antiSolar(hsDeg), out = [];
  for (let i = 0; i <= n; i++) {
    const phi = lerp(phiFrom, phiTo, i / n);
    const p = rainbowPoint(a, Rr, phi);
    const sp = sphereProject(p, opt);
    if (!sp) { out.push(null); continue; }
    const elev = Math.asin(clamp(p[1], -1, 1)) * R2D;
    out.push({ x: sp[0], y: sp[1], elev });
  }
  return out;
}

/* ---------- 4. 圆环（顶点视角看到的完整圆） ---------- */
/* gnomonic 下，以视线为轴的圆锥截面就是圆；半径 = f·tan(Rr)。 */
function ringRadii(f, fromDeg, toDeg, n) {
  const arr = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const ang = lerp(fromDeg, toDeg, t);
    arr.push({ ang, r: f * Math.tan(ang * D2R) });
  }
  return arr;
}

G.GEO = {
  rainbowAngle, rainbowAngleScan, SPECTRUM, COLORS,
  PRIM_MIN, PRIM_MAX, SEC_MIN, SEC_MAX, PRIM_SPAN, SEC_SPAN,
  dropPath, antiSolar, rainbowPoint, rainbowBand, sphereProject, ringRadii, dispAngles,
  D2R, R2D,
};
})(window);
