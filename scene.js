/* scene.js — 《彩虹是个圆》的全部画面。
 * 一镜一函数，按分镜表的时间码调用。世界：C 夜曲。
 * 所有几何量来自 geo.js（真算），颜色语义全片不破例：
 *   白/暖白 = 阳光   七色 = 被分解出来的光   冰蓝 = 几何与测量
 *   金 = 关键数字与命名   玫红 = 反例（副虹）
 */
(function (G) {
'use strict';
const { W, H, clamp, lerp, seg, smooth, ss, fade, hash, rng, rgba, mix } = G.VK;
const K = G.VKit, E = G.GEO;
const D2R = Math.PI / 180;

const PAL = {
  ink:  '#F8F9F8',
  sub:  '#D9D9D8',
  en:   '#86898C',
  label:'#879399',
  gold: '#F8D893',
  goldLo:'#B09973',
  ice:  '#64E3F6',
  iceHi:'#94FDFF',
  iceLo:'#508FA6',
  rose: '#E84B75',
  sun:  '#FFF4DC',
  dim:  '#3A4550',
  ground:'#121820',
};

/* ---------- 通用小件 ---------- */
/* 字幕行（含英文） */
function subtitle(fr, t, list) { K.subs(fr, t, list, 'night'); }
/* 章节标 */
function mark(fr, t, no, zh, en, from, to) {
  K.chapterMark(fr, t, [{ t: from, no, zh, en }], to);
}
/* 一行小字（灰） */
function note(fr, str, x, y, o = {}) {
  fr.text(str, x, y, { font: o.font || 'mono', size: o.size || 19, track: o.track == null ? 2 : o.track,
    color: o.color || PAL.label, align: o.align || 'c', a: o.a == null ? 1 : o.a });
}
/* 引线 + 标签 */
function callout(fr, x1, y1, x2, y2, str, o = {}) {
  const a = o.a == null ? 1 : o.a, col = o.color || PAL.ice;
  fr.line(x1, y1, x2, y2, { w: 1, color: col, a: a * .5 });
  fr.circle(x1, y1, 2.6, { fill: col, a: a * .8 });
  fr.text(str, x2, y2 + (o.dy || -12), { font: o.font || 'mono', size: o.size || 20, track: 1.6,
    color: o.textColor || col, align: o.align || 'l', a });
}
/* 彩虹的七条色带（屏幕上的同心弧或圆环）
   mode 'arc'：一段圆弧（中心 cx,cy，半径 r，角度 a0..a1，屏幕 y 向下）
   mode 'ring'：完整圆环
   每种颜色有自己的半径（角半径不同 → 半径不同），带宽 = 该色与下一色之间的差。 */
const ORDER = E.SPECTRUM;   // red→violet
/* 圆环的半径分配：按真实角半径的比例摊在一段可见宽度上（红最外 / 紫最内）。
   副虹反过来（紫在外、红在内）。 */
function bandRadii(which, scale, rIn, rOut) {
  const list = which === 'secondary' ? ORDER.slice().reverse() : ORDER;
  const angs = list.map(s => which === 'secondary' ? s.secondary : s.primary);
  const mn = Math.min(...angs), mx = Math.max(...angs);
  const ri = rIn == null ? scale * 0.52 : rIn;
  const ro = rOut == null ? scale : rOut;
  /* 半径按序号等距排（红最外 / 紫最内，副虹反过来）。
     不用真实角半径摊：七色真实只跨 1.86°，蓝紫之间半径差仅 ~11px，
     而描边宽 15px，叠上 lighter 发光后蓝带会被烧成白色，色序读不出来。
     真实角半径仍保留在 b.ang 里，供读数标注使用。 */
  const n = list.length;
  return list.map((s, i) => ({
    s,
    ang: angs[i],
    t: (angs[i] - mn) / (mx - mn),           // 真实角半径占比（仅供标注）
    r: ro - (ro - ri) * (i / (n - 1)),
  }));
}
/* 一条彩虹带：mode 'arc' 用 fr.arc（stroke）；mode 'ring' 用 fr.circle */
function rainbow(fr, which, cx, cy, scale, o = {}) {
  const bands = bandRadii(which, scale, o.rIn, o.rOut);
  const a0 = o.a0 == null ? 0 : o.a0, a1 = o.a1 == null ? Math.PI * 2 : o.a1;
  const w = o.w || 13, alpha = o.a == null ? 1 : o.a;
  bands.forEach((b, i) => {
    const nxt = bands[i + 1];
    const col = b.s.color;
    if (o.mode === 'arc') {
      fr.arc(cx, cy, b.r, a0, a1, { color: col, w, a: alpha, add: true, glow: 10 });
    } else {
      fr.circle(cx, cy, b.r, { color: col, w, a: alpha, add: true, glow: 10 });
    }
  });
  return bands;
}
/* 彩虹带在某个角度上的内外边界（用于标注） */
function bandEdge(bands, i, dir) {
  const b = bands[i], n = bands[i + 1] || bands[i - 1];
  return dir > 0 ? (n ? n.r : b.r) : b.r;
}


/* ---------- 地面视角的七色弧（统一参数，全片不漂移） ---------- */
/* 真实几何：地面观察者看到的彩虹弧，圆心（反日点）在地平线以下，
   可见弧小于半圆，两端落到地平线以下。屏幕上做投影。 */
const ARC_OPT = { cx: W / 2, f: 900, hy: 830 };
const ARC_HS = 24;
const ARC_PHI = 1.30;
function groundArcBands() {
  const a = E.antiSolar(ARC_HS);
  return E.dispAngles('primary', 7).map(b => {
    const pts = []; const n = 60;
    for (let j = 0; j <= n; j++) {
      const phi = lerp(ARC_PHI, -ARC_PHI, j / n);
      const p = E.rainbowPoint(a, b.dispAngle, phi);
      const sp = E.sphereProject(p, ARC_OPT);
      if (sp) pts.push(sp);
    }
    return { s: b.s, dispAngle: b.dispAngle, pts };
  });
}
/* 画一条地面视角的彩虹弧；reveal 0..1 控制从左到右亮起 */
function drawGroundArc(fr, bands, o = {}) {
  const alpha = o.a == null ? 1 : o.a;
  bands.forEach((b, i) => {
    const pts = b.pts;
    if (pts.length < 2) return;
    const reveal = o.reveal == null ? 1 : clamp(o.reveal * 1.5 - i * 0.09);
    const m = Math.max(2, Math.floor(pts.length * reveal));
    const x = fr.x;
    x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha *= alpha;
    x.beginPath(); x.moveTo(pts[0][0], pts[0][1]);
    for (let j = 1; j < m; j++) x.lineTo(pts[j][0], pts[j][1]);
    x.strokeStyle = rgba(b.s.color, .82); x.lineWidth = o.w || 12; x.lineCap = 'round';
    x.shadowColor = rgba(b.s.color, .9); x.shadowBlur = 12; x.stroke(); x.restore();
  });
}

/* ---------- 一颗水珠 ---------- */
/* 带体积的水滴：球体 + 高光 + 下方一点暖光 */
function drop(fr, cx, cy, r, o = {}) {
  const a = o.a == null ? 1 : o.a;
  fr.g({ a }, () => {
    const x = fr.x;
    const g = x.createRadialGradient(cx - r * .35, cy - r * .4, r * .06, cx, cy, r * 1.08);
    g.addColorStop(0, rgba('#CDE8F5', .40));
    g.addColorStop(.45, rgba('#5C93B4', .30));
    g.addColorStop(.86, rgba('#16324A', .55));
    g.addColorStop(1, rgba('#0A1A28', .70));
    x.beginPath(); x.arc(cx, cy, r, 0, 6.2832); x.fillStyle = g; x.fill();
    x.beginPath(); x.arc(cx, cy, r, 0, 6.2832);
    x.strokeStyle = rgba('#8FD4EE', .40); x.lineWidth = 1.6; x.stroke();
    /* 高光 */
    const hg = x.createRadialGradient(cx - r * .38, cy - r * .42, 0, cx - r * .38, cy - r * .42, r * .30);
    hg.addColorStop(0, rgba('#FFFFFF', .85)); hg.addColorStop(1, rgba('#FFFFFF', 0));
    x.beginPath(); x.arc(cx - r * .38, cy - r * .42, r * .30, 0, 6.2832); x.fillStyle = hg; x.fill();
    /* 下方一点暖光（阳光透过） */
    const wg = x.createRadialGradient(cx + r * .1, cy + r * .55, 0, cx + r * .1, cy + r * .55, r * .55);
    wg.addColorStop(0, rgba(PAL.sun, .30)); wg.addColorStop(1, rgba(PAL.sun, 0));
    x.beginPath(); x.arc(cx + r * .1, cy + r * .55, r * .55, 0, 6.2832); x.fillStyle = wg; x.fill();
  });
}

/* ---------- 光线 ---------- */
function ray(fr, x1, y1, x2, y2, o = {}) {
  const a = o.a == null ? 1 : o.a, col = o.color || PAL.sun, w = o.w || 2.4;
  fr.line(x1, y1, x2, y2, { color: col, w, a, add: o.add !== false, glow: o.glow == null ? 12 : o.glow, cap: 'round' });
}
/* 光线从 A 出发画到 B（B 可为 null 表示无限延伸） */
function rayTo(fr, A, B, o = {}) {
  const dx = B ? B[0] - A[0] : o.dir[0], dy = B ? B[1] - A[1] : o.dir[1];
  const len = B ? 1 : (o.len || 900);
  const ex = B ? B[0] : A[0] + dx * len, ey = B ? B[1] : A[1] + dy * len;
  ray(fr, A[0], A[1], ex, ey, o);
  return [ex, ey];
}
/* 一段"长出来"的光线：线头带一个小光点 */
function growRay(fr, A, B, k, o = {}) {
  const x = lerp(A[0], B[0], k), y = lerp(A[1], B[1], k);
  ray(fr, A[0], A[1], x, y, o);
  if (k > .02 && k < 1) fr.glow(x, y, 13, o.color || PAL.sun, .55);
  return [x, y];
}

/* ---------- 半透明的彩虹角尺 ---------- */
/* 全片唯一的"尺子"：量出射光与太阳方向反向延长线的夹角 */
function protractor(fr, cx, cy, R, ang, o = {}) {
  const a = o.a == null ? 1 : o.a;
  const a0 = o.from == null ? 0 : o.from, a1 = o.to == null ? Math.PI * 2 : o.to;
  fr.g({ a }, () => {
    const x = fr.x;
    x.save(); x.globalAlpha *= .16;
    x.beginPath(); x.arc(cx, cy, R, a0, a1); x.arc(cx, cy, R * .72, a1, a0, true); x.closePath();
    x.fillStyle = rgba(PAL.ice, 1); x.fill();
    x.restore();
    fr.arc(cx, cy, R, a0, a1, { color: PAL.ice, w: 1.4, a: a * .55 });
    fr.arc(cx, cy, R * .72, a0, a1, { color: PAL.ice, w: 1, a: a * .3 });
    for (let i = 0; i <= 12; i++) {
      const t = a0 + (a1 - a0) * i / 12;
      const big = i % 3 === 0;
      const r0 = R * (big ? .72 : .84), r1 = R;
      fr.line(cx + Math.cos(t) * r0, cy + Math.sin(t) * r0, cx + Math.cos(t) * r1, cy + Math.sin(t) * r1,
        { color: PAL.ice, w: big ? 1.6 : 1, a: a * (big ? .5 : .3) });
    }
  });
}
/* 一条角度弧（带读数） */
function angleArc(fr, cx, cy, r, a0, a1, o = {}) {
  const a = o.a == null ? 1 : o.a;
  fr.arc(cx, cy, r, a0, a1, { color: o.color || PAL.gold, w: 2.4, a, glow: 8 });
}

/* ---------- 圆锥（42° 锥面，冰蓝） ---------- */
function cone(fr, cx, cy, halfAngle, len, o = {}) {
  const a = o.a == null ? 1 : o.a;
  const sp = Math.tan(halfAngle * D2R);
  const x = fr.x;
  x.save(); x.globalAlpha *= a * .13;
  x.beginPath(); x.moveTo(cx, cy);
  x.lineTo(cx - sp * len, cy - len); x.lineTo(cx + sp * len, cy - len); x.closePath();
  x.fillStyle = rgba(PAL.ice, 1); x.fill(); x.restore();
  /* 母线 */
  [-1, 1].forEach(s => {
    fr.line(cx, cy, cx + s * sp * len, cy - len, { color: PAL.ice, w: 1.8, a: a * .75 });
  });
  /* 底弧 */
  const n = 40;
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const u = i / n, px = cx + (u * 2 - 1) * sp * len, py = cy - len;
    if (prev) fr.line(prev[0], prev[1], px, py, { color: PAL.ice, w: 1.4, a: a * .55 });
    prev = [px, py];
  }
}

/* ---------- 地面 ---------- */
function ground(fr, hy, o = {}) {
  const a = o.a == null ? 1 : o.a, x = fr.x;
  x.save(); x.globalAlpha *= a;
  const g = x.createLinearGradient(0, hy - 40, 0, H);
  g.addColorStop(0, rgba('#141C25', .0)); g.addColorStop(.14, rgba('#0D141C', .92)); g.addColorStop(.5, rgba('#080D14', .96)); g.addColorStop(1, rgba('#04070B', 1));
  x.fillStyle = g; x.fillRect(0, hy - 40, W, H - hy + 40); x.restore();
  /* 地平线：一条略亮的边 */
  fr.line(0, hy, W, hy, { color: '#4E5F70', w: 1.3, a: a * .7 });
  fr.line(0, hy + 2, W, hy + 2, { color: '#2A3644', w: 3, a: a * .3 });
}

/* =========================================================
   分镜表（时间码来自 storyboard.md）
   ========================================================= */
const SHOTS = {};

/* ---- 1 (0.6–4.6) 下过雨的傍晚，天上挂着一道彩虹。 ---- */
SHOTS.s1 = function (fr, t) {
  const lt = t - 0.6;
  /* 湿润的傍晚：地面 + 一道七色弧从左到右亮起来 */
  const hy = ARC_OPT.hy;
  /* 反日点方向：天顶偏后，太阳在身后低处 → 虹出现在画面上方 */
  const opt = ARC_OPT;
  const a = E.antiSolar(ARC_HS);
  /* 七色带：从地面视角看是弧，圆心在画面下方远处 */
  const k = clamp(lt / 3.4);
  drawGroundArc(fr, groundArcBands(), { reveal: k });
  ground(fr, hy, { a: .9 * ss(lt, 0, 1.2) });
  /* 湿润空气的微尘 */
  const r = rng(9);
  for (let i = 0; i < 120; i++) {
    const px = r() * W, py = r() * (hy - 60), s = r();
    fr.glow(px, py, 2 + s * 5, '#9FC4DA', (.05 + s * .10) * (1 - k * .4));
  }
};

/* ---- 2 (5.0–8.6) 它是个弯的。 ---- */
SHOTS.s2 = function (fr, t) {
  const lt = t - 5.0;
  const hy = ARC_OPT.hy, opt = ARC_OPT, a = E.antiSolar(ARC_HS);
  drawGroundArc(fr, groundArcBands());
  ground(fr, hy, { a: .9 });
  /* 弧两端伸向地平线以下，被地面截断 */
  const cut = ss(lt, .2, 1.4);
  /* 弧的两端（phi = ±ARC_PHI）各伸一条虚线到地平线以下 */
  [-ARC_PHI, ARC_PHI].forEach(phi => {
    const p = E.rainbowPoint(a, 42.37 + 1.86 * 3.5, phi), sp = E.sphereProject(p, opt);
    if (!sp) return;
    const dir = phi > 0 ? -1 : 1;              // phi>0 在左侧
    fr.line(sp[0], sp[1], sp[0] + dir * 300, hy + 220, { color: PAL.ice, w: 1.1, a: .26 * cut, dash: [7, 9] });
  });
  if (lt > .55) {
    /* 标注"弧" */
    const mid = E.sphereProject(E.rainbowPoint(a, 42.37 + 1.86 * 3.5, 0), opt);
    if (mid) {
      const kk = ss(lt, .55, 1.2);
      fr.text('弧', mid[0] + 16, mid[1] - 34, { font: 'serif', size: 34, track: 6, color: PAL.sub, a: kk * .95 });
      fr.text('ARC', mid[0] + 16, mid[1] + 8, { font: 'mono', size: 16, track: 5, color: PAL.label, a: kk * .8, align: 'l' });
      fr.line(mid[0] + 6, mid[1] - 20, mid[0] - 4, mid[1] - 30, { color: PAL.label, w: 1, a: kk * .5 });
    }
  }
};

/* ---- 3 (9.0–12.4) 可你回想一下：它两头，都落到哪儿去了？ ---- */
SHOTS.s3 = function (fr, t) {
  const lt = t - 9.0;
  const hy = ARC_OPT.hy, opt = ARC_OPT, a = E.antiSolar(ARC_HS);
  drawGroundArc(fr, groundArcBands());
  ground(fr, hy, { a: .9 });
  /* 两端的延长虚线伸到地平线以下 */
  const cut = ss(lt, .1, 1.2);
  [-ARC_PHI, ARC_PHI].forEach(phi => {
    const p = E.rainbowPoint(a, 42.37 + 1.86 * 3.5, phi), sp = E.sphereProject(p, opt);
    if (!sp) return;
    const dir = phi > 0 ? -1 : 1;
    fr.line(sp[0], sp[1], sp[0] + dir * 300, hy + 240, { color: PAL.ice, w: 1.2, a: .30 * cut, dash: [8, 10] });
    fr.circle(sp[0], sp[1], 4, { color: PAL.iceHi, a: .5 * cut });
  });
  /* 一个问号浮起 */
  if (lt > .8) {
    const kk = ss(lt, .8, 1.5);
    fr.text('?', W / 2, 240, { font: 'serif', size: 120, color: PAL.gold, a: kk * .55, glow: 22 });
  }
};

/* ---- 4 (12.8–16.6) 它不是弯的。 ---- */
SHOTS.s4 = function (fr, t) {
  const lt = t - 12.8;
  const hy = ARC_OPT.hy, opt = ARC_OPT, a = E.antiSolar(ARC_HS);
  drawGroundArc(fr, groundArcBands());
  ground(fr, hy, { a: .9 });
  /* 弧停住不动，压暗一点让字出来 */
  const dim = ss(lt, .3, 1.0) * .42;
  fr.g({ a: 1 }, () => { fr.x.fillStyle = rgba('#050810', dim); fr.x.fillRect(0, 0, W, H); });
  if (lt > .5) {
    const kk = ss(lt, .5, 1.2);
    fr.text('它不是弯的', W / 2, 300, { font: 'serif', size: 84, track: 16, color: PAL.ink, a: kk, glow: 16, glowA: .3 });
  }
};

/* ---- 片名 (17.0–27.0) ---- */
SHOTS.title = function (fr, t) {
  const lt = t - 17.0;
  const dip = 1 - ss(t, 16.6, 17.4) * .0;   // 由 dip() 统一处理章间暗场
  K.titleNight(fr, lt, {
    zh: '彩虹是个圆',
    sub: '你看到的弧，只是被切掉的一半',
    en: 'THE RAINBOW IS A CIRCLE',
    size: 176, track: 46,
    a: ss(lt, 0, .35),
  });
};

/* ---- 5 (27.4–31.6) 一颗雨滴，就能造出整道彩虹。 ---- */
SHOTS.s5 = function (fr, t) {
  const lt = t - 27.4;
  const k = ss(lt, 0, .9);
  /* 从天空推进到一颗水珠 */
  const s = lerp(3.4, 1, ss(lt, 0, 2.2));
  fr.g({ s, at: [0, 0] }, () => {
    drop(fr, W / 2, 500, 190, { a: k });
  });
  /* 暖光从下方透上来 */
  fr.glow(W / 2, 560, 320, PAL.sun, .12 * k);
  if (lt > 1.0) {
    const kk = ss(lt, 1.0, 1.8);
    fr.text('一颗雨滴', W / 2, 232, { font: 'serif', size: 46, track: 12, color: PAL.sub, a: kk * .9 });
  }
};

/* ---- 6 (32.0–35.8) 阳光射进它，拐一次弯。 ---- */
/* 光路几何统一在这里算：水滴中心 (cx,cy)，半径 r，光沿 -x 方向射入（从右来） */
function rayScene(fr, t, o) {
  const { cx, cy, r, phase, n } = o;
  const path = E.dropPath(n || 1.333, !!o.secondary);
  /* 把单位球坐标映射到屏幕：入射点在左上，光从左来，沿 +x 向右进入 */
  const P = p => [cx + p[0] * r, cy + p[1] * r];
  const A = P(path.A), B = P(path.B), C = P(path.C);
  return { path, A, B, C, P };
}
SHOTS.s6 = function (fr, t) {
  const lt = t - 32.0;
  const cx = W / 2, cy = 470, r = 210;
  const { path, A, B } = rayScene(fr, t, { cx, cy, r });
  drop(fr, cx, cy, r, { a: ss(lt, 0, .6) });
  /* 平行白光从左边射入 */
  const kIn = ss(lt, .1, 1.5);
  const yA = A[1];
  [yA - 46, yA, yA + 46].forEach((y, i) => {
    const x0 = cx - 640 + i * 30;
    growRay(fr, [x0, y], [A[0] - 6, y], kIn, { w: i === 1 ? 3.2 : 1.8, a: i === 1 ? .95 : .5 });
  });
  /* 进水珠后的第一折 */
  const kRef = ss(lt, 1.3, 2.4);
  if (kRef > 0) {
    const end = growRay(fr, A, B, kRef, { w: 3.2, color: PAL.sun });
    if (kRef > .97) fr.glow(end[0], end[1], 14, PAL.sun, .6);
  }
  /* 法线（冰蓝） */
  if (lt > 1.6) {
    const kn = ss(lt, 1.6, 2.2);
    const nrm = [cx - A[0], cy - A[1]];
    const L = Math.hypot(nrm[0], nrm[1]);
    fr.line(A[0], A[1], A[0] + nrm[0] / L * 150, A[1] + nrm[1] / L * 150, { color: PAL.ice, w: 1.2, a: kn * .6, dash: [6, 7] });
    callout(fr, A[0] + nrm[0] / L * 150, A[1] + nrm[1] / L * 150, A[0] + nrm[0] / L * 150 + 90, A[1] + nrm[1] / L * 150 - 30, '折射', { a: kn });
  }
};

/* ---- 7 (36.2–40.0) 在水珠背面弹一次，再拐一次。 ---- */
SHOTS.s7 = function (fr, t) {
  const lt = t - 36.2;
  const cx = W / 2, cy = 470, r = 210;
  const { path, A, B, C } = rayScene(fr, t, { cx, cy, r });
  drop(fr, cx, cy, r, { a: 1 });
  [A[1] - 46, A[1], A[1] + 46].forEach((y, i) => {
    const x0 = cx - 640 + i * 30;
    growRay(fr, [x0, y], [A[0] - 6, y], 1, { w: i === 1 ? 3.2 : 1.8, a: i === 1 ? .95 : .5 });
  });
  growRay(fr, A, B, 1, { w: 3.2, color: PAL.sun });
  /* 背面反弹 */
  const kB = ss(lt, .1, 1.2);
  if (kB > 0) {
    const end = growRay(fr, B, C, kB, { w: 3.2, color: PAL.sun });
    if (kB > .95) {
      fr.glow(end[0], end[1], 18, PAL.sun, .7);
      /* 反弹点的示意圈 */
      fr.circle(B[0], B[1], 13, { color: PAL.sun, w: 1.4, a: .5 });
    }
  }
  /* 出射 */
  const kC = ss(lt, 1.1, 2.2);
  if (kC > 0) {
    const d = path.dOut;
    const L = 620;
    const end = [C[0] + d[0] * L * kC, C[1] + d[1] * L * kC];
    growRay(fr, C, end, 1, { w: 3.2, color: PAL.sun });
    if (kC > .95) fr.glow(end[0], end[1], 15, PAL.sun, .55);
  }
  /* 标注 */
  if (lt > .8) {
    const kn = ss(lt, .8, 1.4);
    callout(fr, B[0], B[1], B[0] + 40, B[1] + 92, '全反射', { a: kn, align: 'l' });
  }
  if (lt > 1.5) {
    const kn = ss(lt, 1.5, 2.1);
    callout(fr, C[0], C[1], C[0] + 30, C[1] + 110, '再次折射', { a: kn, align: 'l' });
  }
};

/* ---- 8 (40.4–45.0) 出来的时候，白光散了架。 ---- */
SHOTS.s8 = function (fr, t) {
  const lt = t - 40.4;
  const cx = W / 2 - 190, cy = 440, r = 210;
  const { path, A, B, C } = rayScene(fr, t, { cx, cy, r });
  drop(fr, cx, cy, r, { a: 1 });
  [A[1] - 46, A[1], A[1] + 46].forEach((y, i) => {
    growRay(fr, [cx - 640 + i * 30, y], [A[0] - 6, y], 1, { w: i === 1 ? 3.2 : 1.8, a: i === 1 ? .9 : .45 });
  });
  growRay(fr, A, B, 1, { w: 3.0, color: PAL.sun });
  growRay(fr, B, C, 1, { w: 3.0, color: PAL.sun });
  /* 七色散开：每种颜色从 C 出发，方向略有差别。
     真实的七色出射方向只差 1.865°，在 700px 长度上横向仅分开约 23px，
     屏幕上必然叠成一条白带。这里按"显示放大"把相对角差放大 K 倍让色扇读得出来，
     与地面弧用 dispAngles(K) 的做法一致；标签上的角度读数仍是真算值。 */
  const kOut = ss(lt, .2, 1.4);
  const L = 300;
  const FAN_K = 9;
  const rays = E.SPECTRUM.map(s => {
    const p = E.dropPath(s.n, false);
    const Cc = [cx + p.C[0] * r, cy + p.C[1] * r];
    return { s, Cc, ang: Math.atan2(p.dOut[1], p.dOut[0]), dOut: p.dOut };
  });
  const meanAng = rays.reduce((a, b) => a + b.ang, 0) / rays.length;
  rays.forEach((ray, i) => {
    const s = ray.s;
    const Cc = ray.Cc;
    /* 相对真实方向放大后的显示方向 */
    const a2 = meanAng + (ray.ang - meanAng) * FAN_K;
    const d = [Math.cos(a2), Math.sin(a2)];
    const kk = clamp(kOut * 1.6 - i * 0.10);
    if (kk <= 0) return;
    const end = [Cc[0] + d[0] * L * kk, Cc[1] + d[1] * L * kk];
    const x = fr.x; x.save(); x.globalCompositeOperation = 'lighter';
    x.beginPath(); x.moveTo(Cc[0], Cc[1]); x.lineTo(end[0], end[1]);
    x.strokeStyle = rgba(s.color, .85); x.lineWidth = 3.4; x.lineCap = 'round';
    x.shadowColor = rgba(s.color, .9); x.shadowBlur = 10; x.stroke(); x.restore();
    if (kk > .9) fr.glow(end[0], end[1], 11, s.color, .6);
  });
  /* 七色标签：右侧一列对照表（色块 + 色名 + 真算角度），比七条飘字更好读 */
  if (lt > 1.0) {
    const kn = ss(lt, 1.0, 1.8);
    const px = 1418, py0 = 262;
    E.SPECTRUM.forEach((s, i) => {
      const kk = clamp(kn * 1.5 - i * 0.08);
      if (kk <= 0) return;
      const yy = py0 + i * 52;
      fr.x.fillStyle = rgba(s.color, kk * .9);
      fr.x.fillRect(px, yy - 20, 46, 12);
      fr.text(s.zh, px + 60, yy - 14, { font: 'serif', size: 26, color: s.color, a: kk * .95, align: 'l' });
      fr.text(s.primary.toFixed(2) + '°', px + 118, yy - 13, { font: 'mono', size: 18, track: 1, color: PAL.gold, a: kk * .9, align: 'l' });
    });
  }
  if (lt > .4) {
    const kn = ss(lt, .4, 1.2);
    fr.text('七色', W / 2, 200, { font: 'serif', size: 40, track: 14, color: PAL.sub, a: kn * .85 });
  }
};

/* ---- 9 (45.4–49.6) 每一种颜色，拐的角度都不一样。 ---- */
/* 左右并排两把尺：左边红光 42.37°，右边紫光 40.51°。
   尺子的零点在 -x（指向太阳的方向），量的是出射光与它之间的夹角
   —— 这个夹角就是彩虹角，由 geo.js 真算出来，不是写死的数。 */
SHOTS.s9 = function (fr, t) {
  const lt = t - 45.4;
  const panels = [
    { n: 1.331, key: 'red',    zh: '红光', cx: 520,  cy: 430, r: 118, delay: 0 },
    { n: 1.344, key: 'violet', zh: '紫光', cx: 1400, cy: 430, r: 118, delay: 1.7 },
  ];
  panels.forEach(p => {
    const kp = ss(lt, p.delay, p.delay + .9);
    if (kp <= 0) return;
    const path = E.dropPath(p.n, false);
    const P = q => [p.cx + q[0] * p.r, p.cy + q[1] * p.r];
    const A = P(path.A), B = P(path.B), C = P(path.C);
    const col = E.COLORS[p.key];
    drop(fr, p.cx, p.cy, p.r, { a: kp * .95 });
    [A[1] - 30, A[1], A[1] + 30].forEach((y, i) => {
      growRay(fr, [p.cx - 330 + i * 20, y], [A[0] - 5, y], 1, { w: i === 1 ? 2.8 : 1.6, a: (i === 1 ? .9 : .45) * kp });
    });
    growRay(fr, A, B, 1, { w: 2.4, color: PAL.sun, a: .8 * kp });
    growRay(fr, B, C, 1, { w: 2.4, color: PAL.sun, a: .8 * kp });
    const d = path.dOut, L = 300;
    const x = fr.x; x.save(); x.globalCompositeOperation = 'lighter';
    x.beginPath(); x.moveTo(C[0], C[1]); x.lineTo(C[0] + d[0] * L, C[1] + d[1] * L);
    x.strokeStyle = rgba(col, .85 * kp); x.lineWidth = 3.4; x.lineCap = 'round';
    x.shadowColor = rgba(col, .9); x.shadowBlur = 11; x.stroke(); x.restore();
    fr.glow(C[0] + d[0] * L, C[1] + d[1] * L, 12, col, .55 * kp);
    /* 尺：零点在 -x，量到出射方向 */
    const a0 = Math.atan2(d[1], d[0]), a1 = Math.PI;
    protractor(fr, C[0], C[1], 96, Math.min(a0, a1), Math.max(a0, a1), { a: kp * .95 });
    /* 读数标在扇形外侧（沿角平分线再往外一截） */
    const kn = ss(lt, p.delay + .6, p.delay + 1.3);
    if (kn > 0) {
      const mid = (a0 + a1) / 2;
      const mx = C[0] + Math.cos(mid) * 168, my = C[1] + Math.sin(mid) * 168;
      fr.text(path.measured.toFixed(2) + '°', mx, my, { font: 'mono', size: 38, track: 2, color: PAL.gold, a: kn, align: 'c', glow: 12 });
      /* 标签跟在出射光末端 */
      fr.text(p.zh, C[0] + d[0] * 330, C[1] + d[1] * 330, { font: 'serif', size: 28, track: 5, color: col, a: kn * .95, align: 'c' });
    }
  });
  if (lt > 1.4) {
    const kn = ss(lt, 1.4, 2.0);
    fr.line(W / 2, 250, W / 2, 660, { color: PAL.dim, w: 1, a: kn * .5, dash: [6, 10] });
  }
};
/* ---- 10 (50.0–53.6) 所以红光，永远拐得最多。 ---- */
SHOTS.s10 = function (fr, t) {
  const lt = t - 50.0;
  const cx = W / 2, cy = 470, r = 190;
  const { path, A, B, C } = rayScene(fr, t, { cx, cy, r });
  drop(fr, cx, cy, r, { a: .95 });
  growRay(fr, A, B, 1, { w: 2.6, color: PAL.sun, a: .8 });
  growRay(fr, B, C, 1, { w: 2.6, color: PAL.sun, a: .8 });
  /* 七条出射光线，红在最外 */
  E.SPECTRUM.forEach((s, i) => {
    const p = E.dropPath(s.n, false);
    const Cc = [cx + p.C[0] * r, cy + p.C[1] * r];
    const d = p.dOut;
    const x = fr.x; x.save(); x.globalCompositeOperation = 'lighter';
    x.beginPath(); x.moveTo(Cc[0], Cc[1]);
    x.lineTo(Cc[0] + d[0] * 470, Cc[1] + d[1] * 470);
    x.strokeStyle = rgba(s.color, .78); x.lineWidth = 3.2; x.lineCap = 'round';
    x.shadowColor = rgba(s.color, .9); x.shadowBlur = 9; x.stroke(); x.restore();
  });
  if (lt > .4) {
    const kn = ss(lt, .4, 1.2);
    const red = E.dropPath(1.331, false);
    const Cr = [cx + red.C[0] * r, cy + red.C[1] * r];
    const ex = Cr[0] + red.dOut[0] * 470, ey = Cr[1] + red.dOut[1] * 470;
    callout(fr, ex, ey, ex + 30, ey - 60, '红光偏折最大', { a: kn, color: PAL.gold, textColor: PAL.gold, align: 'l', font: 'serif', size: 26 });
  }
};

/* ---- 11 (54.0–58.4) 那这些能把光送进你眼睛的水滴，都在哪儿？ ---- */
SHOTS.s11 = function (fr, t) {
  const lt = t - 54.0;
  const eyeX = W / 2, eyeY = 860;
  const half = E.PRIM_MAX;                 // 42.37°
  const kCone = ss(lt, .3, 1.4);
  /* 镜头拉远：水珠缩小 */
  const s = lerp(2.2, 1, ss(lt, 0, 1.6));
  fr.g({ s, at: [0, 0] }, () => {
    /* 天上很多水珠 */
    const r = rng(31);
    for (let i = 0; i < 130; i++) {
      const px = 120 + r() * (W - 240), py = 90 + r() * 560;
      const sz = 3 + r() * 7;
      fr.glow(px, py, sz * 2.4, '#9FD8EE', .12 + r() * .18);
    }
    /* 圆锥（冰蓝），顶点 = 眼睛 */
    if (kCone > 0) cone(fr, eyeX, eyeY, half, 640, { a: kCone });
  });
  /* 眼睛 */
  const ke = ss(lt, .1, .9);
  fr.g({ a: ke }, () => {
    fr.glow(eyeX, eyeY, 60, '#9FE8FF', .18);
    fr.ellipse(eyeX, eyeY, 34, 20, { color: PAL.iceHi, w: 2, a: .9, glow: 12 });
    fr.circle(eyeX, eyeY, 11, { fill: PAL.iceHi, a: .95 });
  });
  if (lt > .9) {
    const kn = ss(lt, .9, 1.6);
    fr.text('42° 圆锥', eyeX + 330, eyeY - 300, { font: 'serif', size: 34, track: 6, color: PAL.ice, a: kn });
    fr.text('所有能送红光进你眼的水滴', eyeX + 330, eyeY - 258, { font: 'serif', size: 20, color: PAL.label, a: kn * .9 });
  }
};

/* ---- 12 (58.8–62.6) 它们站在一个以你眼睛为顶点的锥面上。 ---- */
SHOTS.s12 = function (fr, t) {
  const lt = t - 58.8;
  const eyeX = W / 2, eyeY = 860;
  const half = E.PRIM_MAX;
  cone(fr, eyeX, eyeY, half, 640, { a: 1 });
  /* 锥面上的水滴：正好落在锥面上 */
  const r = rng(77);
  const sp = Math.tan(half * D2R);
  for (let i = 0; i < 90; i++) {
    const u = .12 + r() * .88;                   // 沿锥距
    const side = r() < .5 ? -1 : 1;
    const py = eyeY - u * 640;
    const px = eyeX + side * u * 640 * sp * (0.55 + r() * 0.45);
    const sz = 2.5 + r() * 5;
    fr.glow(px, py, sz * 2.6, '#9FD8EE', .18 + r() * .2);
  }
  fr.glow(eyeX, eyeY, 60, '#9FE8FF', .18);
  fr.ellipse(eyeX, eyeY, 34, 20, { color: PAL.iceHi, w: 2, a: .9, glow: 12 });
  fr.circle(eyeX, eyeY, 11, { fill: PAL.iceHi, a: .95 });
  /* 顶角标注 */
  const kn = ss(lt, .5, 1.2);
  if (kn > 0) {
    const sp2 = Math.tan(half * D2R);
    fr.arc(eyeX, eyeY, 170, -Math.PI / 2 - half * D2R, -Math.PI / 2 + half * D2R, { color: PAL.gold, w: 2.2, a: kn, glow: 8 });
    fr.text('顶角 84.7°', eyeX + 220, eyeY - 150, { font: 'mono', size: 26, track: 2, color: PAL.gold, a: kn, align: 'l' });
    fr.text('42.37° × 2', eyeX + 220, eyeY - 118, { font: 'mono', size: 18, color: PAL.goldLo, a: kn * .9, align: 'l' });
  }
};

/* ---- 13 (63.0–67.4) 而从这个顶点看下去—— ---- */
SHOTS.s13 = function (fr, t) {
  const lt = t - 63.0;
  const eyeX = W / 2, eyeY = 860;
  const half = E.PRIM_MAX;
  /* 镜头推向顶点：锥面收成一张圆盘 */
  const k = ss(lt, .2, 3.4);
  /* 推向顶点：不是放大整个锥，而是把视线移向顶点 —— 锥面在屏幕上收成一张圆盘。
     这里让锥的"顶点"保持在画面中央、锥身在顶点后方逐渐张开再收拢。 */
  const sc = lerp(1, 1.55, k);
  /* 缩放绕锥顶（眼睛），不能绕原点 —— 绕原点会把顶点推到 (1488,1333) 出画 */
  fr.g({ at: [eyeX, eyeY], s: sc }, () => {
    cone(fr, 0, 0, half, 640 * (1 - k * .55), { a: 1 - k * .2 });
    const r = rng(77);
    const sp = Math.tan(half * D2R);
    const L = 640 * (1 - k * .55);
    for (let i = 0; i < 90; i++) {
      const u = .12 + r() * .88, side = r() < .5 ? -1 : 1;
      const py = -u * L, px = side * u * L * sp * (0.55 + r() * 0.45);
      fr.glow(px, py, (2.5 + r() * 5) * 2.6, '#9FD8EE', .16 + r() * .18);
    }
  });
  /* 顶点上的眼睛 */
  const ke = ss(lt, 0, .8);
  fr.g({ a: ke }, () => {
    fr.glow(eyeX, eyeY, 60, '#9FE8FF', .2);
    fr.ellipse(eyeX, eyeY, 34, 20, { color: PAL.iceHi, w: 2, a: .95, glow: 14 });
    fr.circle(eyeX, eyeY, 11, { fill: PAL.iceHi, a: .98 });
  });
  if (lt > 2.4) {
    const kn = ss(lt, 2.4, 3.2);
    fr.text('从这个顶点看下去', W / 2, 210, { font: 'serif', size: 44, track: 10, color: PAL.sub, a: kn * .92 });
  }
};

/* ---- 14 (67.8–72.4) 它就是一个圆。 ★哦—— ---- */
SHOTS.s14 = function (fr, t) {
  const lt = t - 67.8;
  const cx = W / 2, cy = 500;
  const scale = 300;
  const k = ss(lt, .1, 1.5);
  /* 完整圆环，七色同心 */
  rainbow(fr, 'primary', cx, cy, scale, { mode: 'ring', a: k, w: 15 });
  /* 圆心 */
  fr.glow(cx, cy, 30, PAL.ink, .16 * k);
  /* 主虹标注 */
  const kn = ss(lt, .7, 1.4);
  if (kn > 0) {
    const bands = bandRadii('primary', scale);
    const outer = bands[0].r;
    fr.line(cx, cy, cx + outer, cy, { color: PAL.ice, w: 1.2, a: kn * .5 });
    fr.text('主虹 42°', cx + outer + 30, cy, { font: 'serif', size: 30, track: 4, color: PAL.ice, a: kn, align: 'l' });
  }
  /* 哦——：圆环缓缓亮一下 */
  if (lt > .4) {
    const kb = ss(lt, .4, 1.1);
    fr.glow(cx, cy, scale * 1.15, '#DFEEFF', .14 * kb);
    K.ripple(fr, t, 68.6, cx, cy, { r0: 60, r1: 520, dur: 1.6, color: '#DCEBFF' });
  }
  if (lt > 1.4) {
    const kn2 = ss(lt, 1.4, 2.2);
    fr.text('它就是一个圆', W / 2, 150, { font: 'serif', size: 72, track: 14, color: PAL.ink, a: kn2, glow: 18, glowA: .32 });
  }
};

/* ---- 15 (72.8–77.0) 完整的圆，直径几百米。 ---- */
SHOTS.s15 = function (fr, t) {
  const lt = t - 72.8;
  const cx = W / 2, cy = 500, scale = 300;
  const bands = bandRadii('primary', scale);
  /* 圆环缓缓转 */
  const rot = ss(lt, 0, 3.4) * .5;
  /* fr.g({at}) 是先平移再旋转，所以旋转中心是 at 本身 —— 画在 at 处即可 */
  fr.g({ rot, at: [cx, cy] }, () => {
    rainbow(fr, 'primary', 0, 0, scale, { mode: 'ring', a: .95, w: 15 });
  });
  /* 从环上量到环下：直径 */
  const km = ss(lt, .8, 2.0);
  if (km > 0) {
    const outer = bands[0].r;
    fr.line(cx - outer, cy, cx + outer, cy, { color: PAL.gold, w: 1.6, a: km * .7, dash: [10, 8] });
    /* 两端刻度 */
    [-outer, outer].forEach(dx => {
      fr.line(cx + dx, cy - 14, cx + dx, cy + 14, { color: PAL.gold, w: 2.2, a: km * .85 });
    });
    fr.text('直径 ≈ 2 × 42.37° 对应的线段', cx, cy + 46, { font: 'serif', size: 24, track: 3, color: PAL.gold, a: km, align: 'c' });
  }
  if (lt > 2.0) {
    const kn = ss(lt, 2.0, 2.8);
    fr.text('示意', cx, cy + 84, { font: 'mono', size: 18, track: 4, color: PAL.goldLo, a: kn * .9 });
  }
};

/* ---- 16 (77.4–81.6) 可我们站在地上。 ---- */
SHOTS.s16 = function (fr, t) {
  const lt = t - 77.4;
  const cx = W / 2, scale = 300;
  /* 地面视角下，彩虹圆的圆心在反日点 —— 也就是地平线以下。
     所以镜头从「从顶点看下去」的完整圆，退到地面视角时，
     圆心一路沉到地平线以下，地平线把下半吃掉。 */
  const back = ss(lt, 0, 2.8);
  const cy = lerp(500, 700, back);      // 圆心下沉
  const hy = lerp(1300, 560, back);      // 地平线压进来
  fr.g({ at: [0, 0] }, () => {
    rainbow(fr, 'primary', cx, cy, scale, { mode: 'ring', a: 1, w: 15 });
  });
  const kg = ss(lt, .4, 2.4);
  if (kg > 0) ground(fr, hy, { a: kg });
  if (lt > 2.0) {
    const kn = ss(lt, 2.0, 2.8);
    fr.text('可我们站在地上', W / 2, 150, { font: 'serif', size: 54, track: 10, color: PAL.sub, a: kn * .92 });
  }
};

/* ---- 17 (82.0–86.2) 地面以下那半圈，你永远看不见。 ---- */
SHOTS.s17 = function (fr, t) {
  const lt = t - 82.0;
  const cx = W / 2, cy = 700, scale = 300;
  const hy = 560;                        // 地平线在圆心上方 140px
  const bands = bandRadii('primary', scale);
  rainbow(fr, 'primary', cx, cy, scale, { mode: 'ring', a: 1, w: 15 });
  /* 地面把下半吃掉 */
  ground(fr, hy, { a: 1 });
  /* 被吃掉的部分用虚线示意（地平线以下的部分） */
  const kd = ss(lt, .5, 1.5);
  if (kd > 0) {
    /* 地平线与圆的交点：dy = hy - cy（负） */
    const dy = hy - cy;
    bands.forEach(b => {
      /* 地平线与圆的交点：sin(th) = dy/r。交点之间向上的一段是可见弧，
         剩下的一段在地平线以下（被地面吃掉），用虚线示意。 */
      const th = Math.asin(Math.max(-1, Math.min(1, dy / b.r)));
      const x = fr.x; x.save(); x.globalCompositeOperation = 'lighter'; x.setLineDash([9, 11]);
      x.beginPath(); x.arc(cx, cy, b.r, Math.PI * 2 + th, Math.PI * 3 - th);
      x.strokeStyle = rgba(b.s.color, .38 * kd); x.lineWidth = 12; x.stroke(); x.restore();
    });
    /* 标签放在虚线区里侧（地平线以下） */
    fr.text('地面以下', cx, cy + 150, { font: 'serif', size: 26, track: 6, color: PAL.label, a: kd * .85 });
  }
  if (lt > 1.8) {
    const kn = ss(lt, 1.8, 2.6);
    fr.text('地面以下那半圈，你永远看不见', W / 2, 210, { font: 'serif', size: 50, track: 8, color: PAL.sub, a: kn * .92 });
  }
};

/* ---- 18 (86.6–90.6) 所以每个人抬头看见的，都是同一道被切过的弧。 ---- */
SHOTS.s18 = function (fr, t) {
  const lt = t - 86.6;
  const hy = ARC_OPT.hy, opt = ARC_OPT, a = E.antiSolar(ARC_HS);
  drawGroundArc(fr, groundArcBands());
  ground(fr, hy, { a: .9 });
  const dim = ss(lt, .3, 1.0) * .35;
  fr.g({ a: 1 }, () => { fr.x.fillStyle = rgba('#050810', dim); fr.x.fillRect(0, 0, W, H); });
  if (lt > .6) {
    const kn = ss(lt, .6, 1.4);
    fr.text('每个人抬头看见的', W / 2, 250, { font: 'serif', size: 52, track: 10, color: PAL.sub, a: kn * .9 });
    fr.text('都是同一道被切过的弧', W / 2, 320, { font: 'serif', size: 52, track: 10, color: PAL.ink, a: kn, glow: 14, glowA: .25 });
  }
};

/* ---- 19 (90.8–95.0) 想看完整的圆？ ---- */
SHOTS.s19 = function (fr, t) {
  const lt = t - 90.8;
  const hy = ARC_OPT.hy, opt = ARC_OPT, a = E.antiSolar(ARC_HS);
  drawGroundArc(fr, groundArcBands(), { a: .7 });
  ground(fr, hy, { a: .9 });
  const dim = ss(lt, .3, 1.0) * .45;
  fr.g({ a: 1 }, () => { fr.x.fillStyle = rgba('#050810', dim); fr.x.fillRect(0, 0, W, H); });
  if (lt > .5) {
    const kn = ss(lt, .5, 1.2);
    fr.text('想看完整的圆', W / 2, 270, { font: 'serif', size: 76, track: 14, color: PAL.ink, a: kn, glow: 16, glowA: .3 });
    fr.text('?', W / 2 + 470, 258, { font: 'serif', size: 90, color: PAL.gold, a: kn * .7, glow: 20 });
  }
};

/* ---- 20 (95.2–99.6) 爬到山顶，或者坐飞机往下看。 ---- */
SHOTS.s20 = function (fr, t) {
  const lt = t - 95.2;
  const cx = W / 2, cy = 500, scale = 250;
  const k = ss(lt, .2, 3.2);
  const hy = lerp(560, 830, k);
  const scaleK = lerp(1, 1.12, k);
  /* 缩放要绕环心，不能绕原点 —— 绕原点会把圆心从 (cx,cy) 推到 (cx*1.12, cy*1.12)，整环偏出画面中心 */
  fr.g({ at: [cx, cy], s: scaleK }, () => {
    rainbow(fr, 'primary', 0, 0, scale, { mode: 'ring', a: 1, w: 15 });
  });
  /* 地面在后（下半掩住一小块） */
  const x = fr.x;
  x.save(); x.globalAlpha *= .95;
  const g = x.createLinearGradient(0, hy - 60, 0, H);
  g.addColorStop(0, rgba('#1A222C', 0)); g.addColorStop(.25, rgba(PAL.ground, .96)); g.addColorStop(1, rgba('#070B10', 1));
  x.fillStyle = g; x.fillRect(0, hy - 60, W, H - hy + 60); x.restore();
  fr.line(0, hy, W, hy, { color: '#3E4C58', w: 1.2, a: .5 });
  /* 上升箭头：放在圆环中央的暗洞里，不压任何色带 */
  if (lt > .4) {
    const kn = ss(lt, .4, 1.2);
    const ay = lerp(600, 545, k);
    fr.line(cx, ay + 30, cx, ay - 30, { color: PAL.ice, w: 2, a: kn * .7 });
    fr.line(cx - 12, ay - 18, cx, ay - 32, { color: PAL.ice, w: 2, a: kn * .7 });
    fr.line(cx + 12, ay - 18, cx, ay - 32, { color: PAL.ice, w: 2, a: kn * .7 });
    fr.text('升高', cx - 24, ay + 12, { font: 'serif', size: 24, track: 4, color: PAL.ice, a: kn, align: 'r' });
  }
  if (lt > 1.4) {
    const kn = ss(lt, 1.4, 2.2);
    fr.text('爬到山顶，或者坐飞机往下看', W / 2, 172, { font: 'serif', size: 46, track: 8, color: PAL.sub, a: kn * .92 });
  }
};

/* ---- 21 (99.8–104.0) 你会看见一个，完整的圈。 ---- */
SHOTS.s21 = function (fr, t) {
  const lt = t - 99.8;
  const cx = W / 2, cy = 545, scale = 300;
  const hy = 850;
  const k = ss(lt, 0, 1.2);
  rainbow(fr, 'primary', cx, cy, scale, { mode: 'ring', a: k, w: 15 });
  fr.glow(cx, cy, scale * 1.1, '#DFEEFF', .10 * k);
  /* 云海 */
  const r = rng(55);
  for (let i = 0; i < 40; i++) {
    const px = r() * W, py = hy - 40 + r() * 160, sz = 40 + r() * 90;
    fr.glow(px, py, sz, '#8FA6BC', .045 + r() * .04);
  }
  const x = fr.x;
  x.save(); x.globalAlpha *= .96;
  const g = x.createLinearGradient(0, hy - 70, 0, H);
  g.addColorStop(0, rgba('#1B2530', 0)); g.addColorStop(.3, rgba('#141C25', .97)); g.addColorStop(1, rgba('#080C11', 1));
  x.fillStyle = g; x.fillRect(0, hy - 70, W, H - hy + 70); x.restore();
  if (lt > .6) {
    const kn = ss(lt, .6, 1.4);
    fr.text('你会看见一个', W / 2, 132, { font: 'serif', size: 48, track: 10, color: PAL.sub, a: kn * .9 });
    fr.text('完整的圈', W / 2, 196, { font: 'serif', size: 62, track: 14, color: PAL.ink, a: kn, glow: 18, glowA: .3 });
  }
};

/* ---- 22 (104.2–108.4) 还有一件怪事：外面常常还套着一圈。 ---- */
SHOTS.s22 = function (fr, t) {
  const lt = t - 104.2;
  const cx = W / 2, cy = 545;
  /* 主虹 rIn 120 / rOut 230；副虹 rIn 290 / rOut 340 —— 两环间留 60px 空档，
     环顶 205px 让开标题（标题下沿 196），环底 885px 让开字幕（字幕上沿 905）。 */
  rainbow(fr, 'primary', cx, cy, 230, { mode: 'ring', a: .95, w: 13 });
  /* 副虹浮出：颜色反序（紫在外、红在内），更暗 */
  const k2 = ss(lt, .6, 2.0);
  if (k2 > 0) {
    const sec = bandRadii('secondary', 340, 290, 340);
    sec.forEach(b => {
      fr.circle(cx, cy, b.r, { color: b.s.color, w: 12, a: k2 * .34, add: true, glow: 7 });
    });
    /* 标注：从副虹外缘斜向左下引出，落在两环之外的空白处 */
    const kn = ss(lt, 1.6, 2.4);
    if (kn > 0) {
      const outer = sec[0].r;   // 副虹最外 = 紫
      const lx = cx - outer * .74, ly = cy + outer * .60;
      fr.line(lx, ly, lx - 130, ly + 70, { color: PAL.rose, w: 1.2, a: kn * .55 });
      fr.circle(lx, ly, 3, { fill: PAL.rose, a: kn * .8 });
      fr.text('副虹 51°', lx - 140, ly + 86, { font: 'serif', size: 30, track: 4, color: PAL.rose, a: kn, align: 'r' });
      fr.text('颜色反序 · 紫在外', lx - 140, ly + 122, { font: 'serif', size: 20, color: PAL.rose, a: kn * .8, align: 'r' });
    }
  }
  if (lt > .2) {
    const kn = ss(lt, .2, 1.0);
    fr.text('外面常常还套着一圈', W / 2, 190, { font: 'serif', size: 44, track: 8, color: PAL.sub, a: kn * .92 });
  }
};

/* ---- 23 (108.6–112.8) 它在雨滴里多弹了一次，颜色就倒过来了。 ---- */
SHOTS.s23 = function (fr, t) {
  const lt = t - 108.6;
  const cx = W / 2, cy = 470, r = 200;
  const path = E.dropPath(1.333, true);
  const P = p => [cx + p[0] * r, cy + p[1] * r];
  const A = P(path.A), B = P(path.B), C = P(path.C);
  const D = P(path.Pout);
  drop(fr, cx, cy, r, { a: 1 });
  /* 平行白光 */
  [A[1] - 40, A[1], A[1] + 40].forEach((y, i) => {
    growRay(fr, [cx - 620 + i * 26, y], [A[0] - 6, y], 1, { w: i === 1 ? 3 : 1.7, a: i === 1 ? .9 : .45 });
  });
  growRay(fr, A, B, 1, { w: 2.8, color: PAL.sun });
  growRay(fr, B, C, 1, { w: 2.8, color: PAL.sun });
  /* 第二次反射 */
  const k2 = ss(lt, .3, 1.2);
  if (k2 > 0) {
    const end = growRay(fr, C, D, k2, { w: 2.8, color: PAL.sun });
    if (k2 > .9) fr.glow(end[0], end[1], 15, PAL.sun, .6);
  }
  /* 出射 */
  const k3 = ss(lt, 1.1, 2.0);
  if (k3 > 0) {
    const d = path.dOut, L = 560;
    const end = [D[0] + d[0] * L * k3, D[1] + d[1] * L * k3];
    growRay(fr, D, end, 1, { w: 2.8, color: PAL.sun });
  }
  /* 两次反射的标记 */
  const kn = ss(lt, .9, 1.5);
  if (kn > 0) {
    [B, C].forEach(p => fr.circle(p[0], p[1], 12, { color: PAL.rose, w: 1.6, a: kn * .8 }));
    callout(fr, C[0], C[1], C[0] + 40, C[1] + 96, '两次反射', { a: kn, color: PAL.rose, textColor: PAL.rose, align: 'l', font: 'serif', size: 24 });
  }
  if (lt > 1.6) {
    const kn2 = ss(lt, 1.6, 2.4);
    fr.text('颜色就倒过来了', W / 2, 200, { font: 'serif', size: 46, track: 8, color: PAL.rose, a: kn2 * .92 });
  }
};

/* ---- 24 (113.0–116.8) 1637 年，笛卡尔算出了这个角度。 ---- */
SHOTS.s24 = function (fr, t) {
  const lt = t - 113.0;
  const dim = ss(lt, 0, .8) * .55;
  fr.g({ a: 1 }, () => { fr.x.fillStyle = rgba('#050810', dim); fr.x.fillRect(0, 0, W, H); });
  /* 金色大字 42° */
  const k = ss(lt, .2, 1.0);
  const kk = ss(lt, .2, 1.6);
  fr.text('42°', W / 2, 440, { font: 'latin', size: 190, track: 4, color: PAL.gold, a: kk, glow: 30, glowA: .38, align: 'c' });
  if (lt > .8) {
    const kn = ss(lt, .8, 1.5);
    fr.text('1637 年', W / 2, 600, { font: 'serif', size: 40, track: 12, color: PAL.gold, a: kn * .92 });
    fr.text('笛卡尔《方法论》附《折光学》', W / 2, 656, { font: 'serif', size: 26, track: 4, color: PAL.goldLo, a: kn * .9 });
    fr.text('DESCARTES · DISCOURS DE LA MÉTHODE · 1637', W / 2, 706, { font: 'mono', size: 15, track: 4, color: PAL.label, a: kn * .8 });
  }
};

/* ---- 25 (117.0–121.0) 1704 年，牛顿补上了颜色这一半。 ---- */
SHOTS.s25 = function (fr, t) {
  const lt = t - 117.0;
  const dim = ss(lt, 0, .8) * .5;
  fr.g({ a: 1 }, () => { fr.x.fillStyle = rgba('#050810', dim); fr.x.fillRect(0, 0, W, H); });
  /* 七色带重新亮起 */
  const k = ss(lt, .1, 1.2);
  /* 七色带：七条各占一行，从上到下按红→紫排开 */
  E.SPECTRUM.forEach((s, i) => {
    const kk = clamp(k * 1.7 - i * 0.11);
    if (kk <= 0) return;
    const y = 380 + i * 38;
    const x = fr.x; x.save(); x.globalCompositeOperation = 'lighter';
    x.beginPath(); x.moveTo(W / 2 - 560, y); x.lineTo(W / 2 + 560, y);
    x.strokeStyle = rgba(s.color, .85 * kk); x.lineWidth = 14; x.lineCap = 'butt';
    x.shadowColor = rgba(s.color, .9); x.shadowBlur = 12; x.stroke(); x.restore();
    fr.text(s.zh, W / 2 - 600, y, { font: 'serif', size: 22, color: s.color, a: kk * .9, align: 'r' });
    fr.text(s.primary.toFixed(2) + '°', W / 2 + 600, y, { font: 'mono', size: 17, color: PAL.gold, a: kk * .85, align: 'l' });
  });
  if (lt > .5) {
    const kn = ss(lt, .5, 1.3);
    fr.text('1704 年', W / 2, 232, { font: 'serif', size: 40, track: 12, color: PAL.gold, a: kn * .92 });
    fr.text('牛顿《光学》', W / 2, 286, { font: 'serif', size: 26, track: 4, color: PAL.goldLo, a: kn * .9 });
    fr.text('NEWTON · OPTICKS · 1704', W / 2, 648, { font: 'mono', size: 15, track: 4, color: PAL.label, a: kn * .8 });
  }
};

/* ---- 26 (121.2–125.4) 而你此刻头顶这道弧，就是它。 ---- */
SHOTS.s26 = function (fr, t) {
  const lt = t - 121.2;
  const hy = ARC_OPT.hy, opt = ARC_OPT, a = E.antiSolar(ARC_HS);
  const k = ss(lt, 0, 1.0);
  drawGroundArc(fr, groundArcBands(), { a: k });
  ground(fr, hy, { a: .9 * k });
  if (lt > 1.2) {
    const kn = ss(lt, 1.2, 2.0);
    fr.text('你此刻头顶这道弧', W / 2, 260, { font: 'serif', size: 48, track: 8, color: PAL.sub, a: kn * .9 });
    fr.text('就是它', W / 2, 326, { font: 'serif', size: 54, track: 12, color: PAL.gold, a: kn, glow: 16, glowA: .3 });
  }
};

/* ---- 27 (125.6–129.6) 彩虹不是弯的，是圆的。 ---- */
SHOTS.s27 = function (fr, t) {
  const lt = t - 125.6;
  const hy = ARC_OPT.hy, opt = ARC_OPT, a = E.antiSolar(ARC_HS);
  /* 弧在背后慢慢淡出 */
  const fadeOut = 1 - ss(lt, .6, 2.6);
  drawGroundArc(fr, groundArcBands(), { a: fadeOut });
  ground(fr, hy, { a: .9 * fadeOut });
  const dim = ss(lt, .2, 1.0) * .5;
  fr.g({ a: 1 }, () => { fr.x.fillStyle = rgba('#050810', dim); fr.x.fillRect(0, 0, W, H); });
  const kn = ss(lt, .6, 1.6);
  fr.text('彩虹不是弯的', W / 2, 380, { font: 'serif', size: 74, track: 14, color: PAL.sub, a: kn * .92 });
  fr.text('是圆的', W / 2, 480, { font: 'serif', size: 96, track: 20, color: PAL.ink, a: kn, glow: 24, glowA: .34 });
};

/* ---- 片尾 (130–134) ---- */
SHOTS.end = function (fr, t) {
  const lt = t - 130;
  const k = ss(lt, 0, .8);
  fr.text('彩虹是个圆', W / 2, 380, { font: 'serif', size: 64, track: 18, color: PAL.ink, a: k * .92 });
  if (lt > .5) {
    const kn = ss(lt, .5, 1.3);
    fr.text('文献线索', W / 2, 520, { font: 'mono', size: 16, track: 5, color: PAL.label, a: kn * .8 });
    fr.text('笛卡尔《方法论》附《折光学》 · 1637', W / 2, 566, { font: 'serif', size: 24, track: 3, color: PAL.goldLo, a: kn * .9 });
    fr.text('牛顿《光学》 · 1704', W / 2, 606, { font: 'serif', size: 24, track: 3, color: PAL.goldLo, a: kn * .9 });
    fr.text('沈括《梦溪笔谈》 · 1088', W / 2, 646, { font: 'serif', size: 24, track: 3, color: PAL.goldLo, a: kn * .8 });
  }
  if (lt > 1.4) {
    const kn = ss(lt, 1.4, 2.2);
    fr.text('屏上所有角度均由折射率数值求解得到', W / 2, 760, { font: 'serif', size: 19, track: 2, color: PAL.label, a: kn * .7 });
  }
};

G.SHOTS = SHOTS;
})(window);
