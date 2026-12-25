// 走勢推演回歸測試：合成 K 線檢查規則；加上 K 線檔與回測輸出檔時，逐筆對回測（node scripts/scen.test.mjs <bin資料夾> <tpl_4.json> <幣...>）
import assert from 'node:assert/strict'; import fs from 'node:fs';
import { run, paths, firstUp, smc, plan, MS } from '../lib/scen.js';
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, B = []; let c = 100;
for (let i = 0; i < 1500; i++) { const o = c; c *= 1 + (rnd() - .5) * .03; B.push([i * MS['4h'], o, Math.max(o, c) * (1 + rnd() * .006), Math.min(o, c) * (1 - rnd() * .006), c]); }
const { lv, fires } = run(B, MS['4h']);
assert.ok(fires.length > 20);
for (const n of [400, 900, 1300]) assert.deepEqual(run(B.slice(0, n), MS['4h']).lv, lv.slice(0, n)); // 不偷看未來
for (const f of fires) { const g = f.id.endsWith('Up') ? 1 : -1; assert.ok(g * (f.entry - f.stop) > 0 && g * (f.target - f.entry) > 0 && f.rr >= 1.499); }
const l = lv[1200], q = B[1200][4]; if (l.R) assert.ok(l.R > q); if (l.S) assert.ok(l.S < q);
for (const p of paths(B, { R: 110, S: 90, a: 2 })) assert.ok(p.rr >= 1.499, p.id);
assert.deepEqual(paths(B, { R: null, S: null, a: 2 }), []); assert.equal(plan(100, 99.99, 110), null);
assert.equal(firstUp(100, 110, 90), .5); assert.ok(firstUp(109, 110, 90) > .9);
const m = smc(B, 900); assert.deepEqual(m, smc(B.slice(0, 900), 900)); assert.ok(m.marks.length && m.zones.every((z) => z.hi > z.lo));
// 上下顛倒的 K 線，結果也要剛好相反
const F = run(B.map((b) => [b[0], 300 - b[1], 300 - b[3], 300 - b[2], 300 - b[4]]), MS['4h']).lv.at(-1); assert.ok(Math.abs(300 - F.R - lv.at(-1).S) < 1e-6 && Math.abs(300 - F.S - lv.at(-1).R) < 1e-6);
const [dir, ref, ...coins] = process.argv.slice(2);
if (ref) {
  // 回測做空是把價格取負再跑同一套，這裡照樣做，才會逐筆一樣（只差第一段的起始方向）
  const K = { T1: 'bounceUp', 'T2追': 'breakUp' }; let ok = 0; const J = JSON.parse(fs.readFileSync(ref));
  for (const coin of coins) {
    const f = new Float64Array(new Uint8Array(fs.readFileSync(`${dir}/${coin}.bin`)).buffer), X = []; for (let i = 0; i < f.length; i += 8) X.push([...f.subarray(i, i + 5)]);
    for (const d of [1, -1]) {
      const Y = d > 0 ? X : X.map((b) => [b[0], -b[1], -b[3], -b[2], -b[4]]), my = new Map();
      for (const e of run(Y, MS['4h']).fires) { const k = e.id + (Y[e.i + 1]?.[0] ?? 0); my.set(k, [...(my.get(k) || []), e]); }
      for (const [k, dd, sym, t, r, rr] of J) if (sym === coin && dd === d && K[k]) { assert.ok((my.get(K[k] + t) || []).some((v) => (v.r == null || Math.abs(v.r - r) < 2e-4) && Math.abs(v.rr - rr) < .011), `${coin} ${k} ${d} ${t}`); ok++; }
    }
  }
  console.log('和回測逐筆一致', ok, '筆');
}
console.log('scen.test.mjs OK');
