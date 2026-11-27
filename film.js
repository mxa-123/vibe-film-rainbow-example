/* film.js — 《彩虹是个圆》主控：时间轴 + 字幕 + 音效事件表。
 * 世界：C 夜曲。片长 134 秒，30fps。
 */
(function (G) {
'use strict';
const { W, H, clamp, lerp, ss, seg, smooth, fade } = G.VK;
const K = G.VKit, S = G.SHOTS, E = G.GEO;

/* ---------- 字幕表（{词}=金，{!词}=红） ---------- */
const SUBS = [
  { a: 0.6,  b: 4.6,  zh: '下过雨的傍晚，天上挂着一道彩虹。', en: 'After the rain, an evening rainbow.' },
  { a: 5.0,  b: 8.6,  zh: '它是个弯的。', en: 'It is curved.' },
  { a: 9.0,  b: 12.4, zh: '可你回想一下：它两头，都落到哪儿去了？', en: 'But where do its two ends go?' },
  { a: 12.8, b: 16.6, zh: '它不是弯的。', en: 'It is not curved.' },
  { a: 27.4, b: 31.6, zh: '一颗雨滴，就能造出整道彩虹。', en: 'One raindrop makes the whole rainbow.' },
  { a: 32.0, b: 35.8, zh: '阳光射进它，拐一次弯。', en: 'Sunlight enters, and bends.' },
  { a: 36.2, b: 40.0, zh: '在水珠背面弹一次，再拐一次。', en: 'Bounces once inside, bends again.' },
  { a: 40.4, b: 45.0, zh: '出来的时候，白光散了架。', en: 'Coming out, the white light falls apart.' },
  { a: 45.4, b: 49.6, zh: '每一种颜色，拐的角度都不一样。', en: 'Every colour bends by a different angle.' },
  { a: 50.0, b: 53.6, zh: '所以{红光}，永远拐得最多。', en: 'So red always bends the most.' },
  { a: 54.0, b: 58.4, zh: '那这些能把光送进你眼睛的水滴，都在哪儿？', en: 'So where are the drops that can send light to your eye?' },
  { a: 58.8, b: 62.6, zh: '它们站在一个以你眼睛为顶点的锥面上。', en: 'They stand on a cone whose vertex is your eye.' },
  { a: 63.0, b: 67.4, zh: '而从这个顶点看下去——', en: 'And looking down from that vertex—' },
  { a: 67.8, b: 72.4, zh: '它就是一个圆。', en: 'It is a circle.' },
  { a: 72.8, b: 77.0, zh: '完整的圆，直径几百米。', en: 'A complete circle, hundreds of metres across.' },
  { a: 77.4, b: 81.6, zh: '可我们站在地上。', en: 'But we stand on the ground.' },
  { a: 82.0, b: 86.2, zh: '地面以下那半圈，你永远看不见。', en: 'The half below the ground, you never see.' },
  { a: 86.6, b: 90.6, zh: '所以每个人抬头看见的，都是同一道被切过的弧。', en: 'So everyone sees the same cut arc.' },
  { a: 90.8, b: 95.0, zh: '想看完整的圆？', en: 'Want to see the whole circle?' },
  { a: 95.2, b: 99.6, zh: '爬到山顶，或者坐飞机往下看。', en: 'Climb a mountain, or look down from a plane.' },
  { a: 99.8, b: 104.0, zh: '你会看见一个，完整的圈。', en: 'You will see a complete ring.' },
  { a: 104.2, b: 108.4, zh: '还有一件怪事：外面常常还套着一圈。', en: 'And oddly, there is often another ring outside.' },
  { a: 108.6, b: 112.8, zh: '它在雨滴里多弹了一次，颜色就倒过来了。', en: 'It bounces once more inside, so the colours reverse.' },
  { a: 113.0, b: 116.8, zh: '1637 年，笛卡尔算出了这个角度。', en: 'In 1637 Descartes calculated this angle.' },
  { a: 117.0, b: 121.0, zh: '1704 年，牛顿补上了颜色这一半。', en: 'In 1704 Newton supplied the colours.' },
  { a: 121.2, b: 125.4, zh: '而你此刻头顶这道弧，就是它。', en: 'And the arc above you right now is it.' },
  { a: 125.6, b: 129.6, zh: '彩虹不是弯的，是{圆}的。', en: 'A rainbow is not curved. It is round.' },
];

/* ---------- 时间轴：每一镜的起止 ---------- */
const TL = [
  { t: 0.6,  fn: 's1' },    { t: 5.0,  fn: 's2' },    { t: 9.0,  fn: 's3' },
  { t: 12.8, fn: 's4' },    { t: 17.0, fn: 'title' },  { t: 27.4, fn: 's5' },
  { t: 32.0, fn: 's6' },    { t: 36.2, fn: 's7' },    { t: 40.4, fn: 's8' },
  { t: 45.4, fn: 's9' },    { t: 50.0, fn: 's10' },   { t: 54.0, fn: 's11' },
  { t: 58.8, fn: 's12' },   { t: 63.0, fn: 's13' },   { t: 67.8, fn: 's14' },
  { t: 72.8, fn: 's15' },   { t: 77.4, fn: 's16' },   { t: 82.0, fn: 's17' },
  { t: 86.6, fn: 's18' },   { t: 90.8, fn: 's19' },   { t: 95.2, fn: 's20' },
  { t: 99.8, fn: 's21' },   { t: 104.2, fn: 's22' },  { t: 108.6, fn: 's23' },
  { t: 113.0, fn: 's24' },  { t: 117.0, fn: 's25' },  { t: 121.2, fn: 's26' },
  { t: 125.6, fn: 's27' },  { t: 130.0, fn: 'end' },
];
const DUR = 134;

/* 章节标（C 夜曲常驻元素）：现在是第几章 */
const CHAPTERS = [
  { t: 0.6,   no: '01', zh: '见', en: 'SEE' },
  { t: 27.4,  no: '02', zh: '珠', en: 'DROP' },
  { t: 54.0,  no: '03', zh: '锥', en: 'CONE' },
  { t: 90.8,  no: '04', zh: '全', en: 'WHOLE' },
  { t: 104.2, no: '05', zh: '霓', en: 'SECOND' },
];

/* 章节之间的"暗一下" */
const DIPS = [16.6, 27.0, 53.6, 90.4, 103.8, 129.7];

function draw(fr, t) {
  /* 找到当前镜头 */
  let cur = TL[0], next = null;
  for (let i = 0; i < TL.length; i++) {
    if (t >= TL[i].t) { cur = TL[i]; next = TL[i + 1] || null; }
  }
  /* 淡入淡出：新镜头长出来，旧镜头淡出（重叠 0.5s） */
  const end = next ? next.t : DUR;
  const inK = ss(t, cur.t, cur.t + .55);
  const outK = next ? 1 - ss(t, end - .5, end) : 1;
  const k = Math.min(inK, outK);
  if (k > 0) {
    fr.g({ a: k }, () => S[cur.fn](fr, t));
  }
  /* 字幕 */
  K.subs(fr, t, SUBS, 'night');
  /* 章节标 */
  let ci = -1;
  for (let i = 0; i < CHAPTERS.length; i++) if (t >= CHAPTERS[i].t) ci = i;
  if (ci >= 0) {
    const nx = CHAPTERS[ci + 1] ? CHAPTERS[ci + 1].t : DUR;
    K.chapterMark(fr, t, [CHAPTERS[ci]], nx);
  }
  /* 章间暗场 */
  const dk = K.dips(t, DIPS, .5);
  if (dk < 1) {
    fr.g({ a: 1 }, () => { fr.x.fillStyle = 'rgba(0,0,0,' + (1 - dk).toFixed(4) + ')'; fr.x.fillRect(0, 0, W, H); });
  }
  /* 音效事件：render.py --events 收集 fr.sfx，按 (时刻, 名字) 去重 */
  const tbl = window.__sfxTable ? window.__sfxTable() : null;
  if (tbl) for (const [w, n, p] of tbl) fr.sfx(w, n, p);
}

/* ---------- 音效事件（给 engine/audio.py 合成） ---------- */
function sfxTable() {
  const ev = [];
  const add = (when, name, p) => ev.push([when, name, p || {}]);
  /* 每章开头一记和弦 */
  add(0.6, 'chord', { root: 0 });
  add(27.4, 'chord', { root: 0 });
  add(54.0, 'chord', { root: 5 });
  add(90.8, 'chord', { root: 0 });
  add(104.2, 'chord', { root: -2 });
  /* 提问处上滑音 */
  add(9.0, 'rise', { dur: 1.4 });
  add(63.0, 'rise', { dur: 1.6 });
  add(90.8, 'rise', { dur: 1.4 });
  /* 闪白 / 落地 */
  add(17.0, 'bloom', { root: 0 });
  add(67.8, 'bloom', { root: 7 });
  add(99.8, 'bloom', { root: 0 });
  /* 重音 */
  add(12.8, 'thud', {});
  add(40.4, 'stamp', {});
  add(67.8, 'thud', {});
  add(125.6, 'stamp', {});
  /* 光点：光路转折处的嗒声 */
  add(33.4, 'tock', { pitch: 3 });
  add(37.6, 'tock', { pitch: 5 });
  add(41.8, 'tock', { pitch: 7 });
  add(46.4, 'shimmer', {});
  add(58.8, 'tock', { pitch: 2 });
  add(113.0, 'soft', {});
  add(117.0, 'shimmer', {});
  add(130.0, 'chord', { root: 0 });
  /* 定理落地后的 2 秒彻底静音 */
  add(68.6, 'hush', { dur: 2.4 });
  return ev;
}

/* ---------- 出片 ---------- */
G.VK.film({
  dur: DUR,
  fps: 30,
  theme: 'night',
  grain: .045,
  bloom: 1,
  meta: {
    root: 0,
    drone: .9,
    noise: [],
    silence: [],
  },
  draw,
});

/* 音效事件表：render.py 的 events() 只跑 draw；这里把表挂到 window，
   由外部采集脚本读取后写进 audio/events.json。 */
window.__sfxTable = sfxTable;
})(window);
