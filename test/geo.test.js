/* 数学内核自检：三条独立路径必须互相吻合。
 * 运行：node test/geo.test.js
 * 退出码 0 = 全部通过。
 */
'use strict';
const path = require('path');
global.window = global;
global.VK = {
  clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  lerp: (a, b, t) => a + (b - a) * t,
};
require(path.join(__dirname, '..', 'geo.js'));
const E = global.GEO;

let failed = 0;
function check(name, got, want, tol) {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: got ${got.toFixed(4)}, want ${want.toFixed(4)} (±${tol})`);
}

/* 1. 主虹 / 副虹的锚点值（文献共识：42° / 51°） */
check('主虹角 红 (n=1.331)', E.rainbowAngle(1.3310, false), 42.370, 0.01);
check('主虹角 紫 (n=1.344)', E.rainbowAngle(1.3440, false), 40.505, 0.01);
check('副虹角 红 (n=1.331)', E.rainbowAngle(1.3310, true), 50.365, 0.01);
check('副虹角 紫 (n=1.344)', E.rainbowAngle(1.3440, true), 53.733, 0.01);

/* 2. 解析式 == 数值扫描 */
for (const s of E.SPECTRUM) {
  const scan = E.rainbowAngleScan(s.n, false);
  check(`解析 vs 数值扫描 主虹 ${s.zh}`, s.primary, scan, 0.005);
  const scan2 = E.rainbowAngleScan(s.n, true);
  check(`解析 vs 数值扫描 副虹 ${s.zh}`, s.secondary, scan2, 0.005);
}

/* 3. 解析式 == 光路实测（追一条真实光路量出射角） */
for (const s of E.SPECTRUM) {
  const p = E.dropPath(s.n, false);
  const measured = Math.acos(-p.dOut[0]) * 180 / Math.PI;   // 出射方向与太阳反向延长线的夹角
  check(`解析 vs 光路实测 主虹 ${s.zh}`, s.primary, measured, 0.01);
}

/* 4. 物理不变式 */
{
  const reds = E.SPECTRUM.map(s => s.primary);
  const violets = E.SPECTRUM.map(s => s.primary);
  const ok = Math.max(...reds) > Math.min(...violets);
  console.log(`${ok ? 'PASS' : 'FAIL'}  折射率越大彩虹角越小（红在外紫在内）`);
  if (!ok) failed++;

  const prim = E.SPECTRUM.map(s => s.primary);
  const sec = E.SPECTRUM.map(s => s.secondary);
  const ok2 = Math.min(...sec) > Math.max(...prim);
  console.log(`${ok2 ? 'PASS' : 'FAIL'}  副虹角半径整体大于主虹`);
  if (!ok2) failed++;

  const ok3 = Math.abs(E.PRIM_SPAN - 1.865) < 0.02;
  console.log(`${ok3 ? 'PASS' : 'FAIL'}  主虹七色角跨度 = ${E.PRIM_SPAN.toFixed(3)}°（约 1.87°）`);
  if (!ok3) failed++;
}

/* 5. 牛顿七色齐全（红橙黄绿青蓝紫） */
{
  const want = ['红', '橙', '黄', '绿', '青', '蓝', '紫'];
  const got = E.SPECTRUM.map(s => s.zh);
  const ok = want.length === got.length && want.every((w, i) => got[i] === w);
  console.log(`${ok ? 'PASS' : 'FAIL'}  七色序列 = ${got.join('')}`);
  if (!ok) failed++;
}

console.log(failed === 0 ? '\n全部通过。' : `\n${failed} 项未通过。`);
process.exit(failed === 0 ? 0 : 1);
