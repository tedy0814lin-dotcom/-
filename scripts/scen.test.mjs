// 推演回歸測試：合成 K 線檢查規則
import assert from 'node:assert/strict';
import { run, story, after, lastBar, track, MS } from '../lib/scen.js';
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, B = []; let c = 100;
for (let i = 0; i < 1500; i++) { const o = c; c *= 1 + (rnd() - .5) * .03; B.push([i * MS['4h'], o, Math.max(o, c) * (1 + rnd() * .006), Math.min(o, c) * (1 - rnd() * .006), c]); }
const { snap, ext, int } = run(B); assert.ok(ext.length > 3 && int.length > 3 * ext.length);
for (const n of [400, 900, 1300]) assert.deepEqual(run(B.slice(0, n)).snap, snap.slice(0, n)); // 不偷看未來
for (const q of snap.slice(300)) {
  const v = B[q.i][4]; assert.ok(q.dn.lo <= v && q.up.hi >= v); // 失效的區域不會還留在原本那邊
  for (const d of [1, -1]) { const S = story(q, d); assert.equal(S[0].id, 'hold'); assert.equal(S.at(-1).id, 'ext'); for (const { trade: t } of S) if (t) { assert.ok(d * (t.entry - t.stop) > 0); for (const x of t.t) assert.ok(d * (x.p - t.entry) > 0 && x.rr > 0); } }
}
// 上下顛倒的 K 線，多的劇本要剛好變成空的劇本
const F = run(B.map((b) => [b[0], 300 - b[1], 300 - b[3], 300 - b[2], 300 - b[4]])).snap;
for (const i of [500, 900, 1499]) { const u = story(snap[i], 1), v = story(F[i], -1); assert.deepEqual(u.map((x) => x.id), v.map((x) => x.id)); u.forEach((x, j) => assert.ok(Math.abs(300 - v[j].p - x.p) < 1e-6)); }
// FVG：影線穿過不算，收盤穿過才失效並變成壓力
const flat = Array.from({ length: 60 }, (_, i) => [i, 100, 101, 99, 100]), gap = [...flat, [60, 100, 106, 100, 106], [61, 106, 108, 104, 107]], z = (x) => run([...gap, ...x]).snap.at(-1).Z.find((v) => v.k === 'FVG' && v.i === 60);
assert.deepEqual([z([]).lo, z([]).hi, z([]).up], [101, 104, true]);
assert.equal(z([[62, 107, 107, 100, 103]]).up, true); assert.equal(z([[62, 107, 107, 100, 100.5]]).up, false); assert.equal(z([[62, 107, 107, 100, 100.5], [63, 100.5, 106, 100, 105]]), undefined);
for (const i of [600, 1000]) { const A = after(B, snap[i]); assert.ok(A.every((x, j) => !j || x.n >= A[j - 1].n)); }
assert.deepEqual(lastBar([[0, 100, 110, 90, 105], [1, 95, 97, 85, 96]], 2).map((x) => x.k + (x.d ?? '')), ['crt1', 'pin1']);
assert.deepEqual(lastBar([[0, 100, 110, 90, 105], [1, 104, 106, 95, 100]], 2).map((x) => x.k), ['inside']);
assert.equal(track(B.slice(0, 3), 5).s.length, 3);
console.log('scen.test.mjs OK');
// 台股：收盤時間、代號、資料整理
import { isTw, endOf } from '../lib/scen.js';
import { yahoo, finmind } from '../functions/api/twk.js';
const u = (s) => Date.parse(s);
assert.ok(['2330', '0050', '00631L', '006208', 'TWII'].every(isTw)); assert.ok(!['BTC', '1000PEPE', '1INCH', '4', 'SKYAI'].some(isTw));
assert.equal(endOf(u('2026-12-28T01:00Z'), '1d', true), u('2026-12-28T05:30Z')); assert.equal(endOf(u('2026-12-28T05:00Z'), '1h', true), u('2026-12-28T05:30Z')); assert.equal(endOf(u('2026-12-28T02:00Z'), '1h', true), u('2026-12-28T03:00Z')); assert.equal(endOf(0, '4h'), MS['4h']);
const Y = (ts, c) => ({ chart: { result: [{ meta: { regularMarketPrice: 9, regularMarketTime: 5 }, timestamp: ts.map((x) => u(x) / 1e3), indicators: { quote: [{ open: c, high: c, low: c, close: c }] } }] } });
assert.deepEqual(yahoo(Y(['2026-12-29T01:00Z', '2026-12-29T02:00Z', '2026-12-29T03:45Z'], [1, null, 3]), '1h').bars, [[u('2026-12-29T01:00Z'), 1, 1, 1, 1]]);
assert.deepEqual(yahoo(Y(['2026-12-28T01:00Z', '2026-12-29T01:00Z', '2026-12-29T05:30Z'], [1, 2, 3]), '1d').bars.map((b) => b[4]), [1, 3]);
assert.equal(finmind({ data: [['2025-06-10', 188], ['2025-06-18', 47], ['2025-06-19', 48]].map(([date, c]) => ({ date, open: c, max: c, min: c, close: c })) }).bars.length, 2);
console.log('scen.test.mjs 台股 OK');
