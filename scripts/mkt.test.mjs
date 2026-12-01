// 大盤 45 日 EMA 濾網回歸測試：JS（lib/diagTw.js mktState，只給最近 500 根＝patall 抓的 2 年）對 Python（用 2004 起完整歷史）在 2024-01～2026-11 每 7 個交易日逐一比對，另加邊界情形。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mktState } from '../lib/diagTw.js';
const V = JSON.parse(fs.readFileSync(new URL('./mkt_vectors.json', import.meta.url)));
const all = V.bars.map(([d, c]) => ({ d, c }));
let nCash = 0;
for (const k of V.cases) {
  const w = all.filter((b) => b.d <= k.d).slice(-500), s = mktState(w);
  assert.ok(s && s.asof === k.d, k.d + ' 有輸出');
  assert.ok(Math.abs(s.ema - k.ema) <= 1e-3 * k.ema, `${k.d} EMA py ${k.ema} js ${s.ema}`);
  assert.equal(s.hold, k.hold, `${k.d} 持有／空手`);
  if (k.since) assert.equal(s.since?.d, k.since, `${k.d} 最近一次切換日`);
  if (!s.hold) nCash++;
}
// 邊界：不足 250 根、壞值略過、一路上漲＝持有、急跌＝空手且之後回到 EMA 之上＝持有、跌不到 3% 不賣
const mk = (n, f) => Array.from({ length: n }, (_, i) => ({ d: new Date(Date.parse('2025-01-01') + i * 864e5).toISOString().slice(0, 10), c: f(i) }));
assert.equal(mktState(mk(100, () => 100)), null); assert.equal(mktState([]), null);
let s = mktState(mk(400, (i) => 100 + i)); assert.ok(s.hold && s.since === null && s.gap > 0, '一路上漲＝持有');
s = mktState([...mk(400, (i) => 100 + i), ...mk(30, (i) => 500 - i * 8).map((b, i) => ({ ...b, d: new Date(Date.parse('2026-02-05') + i * 864e5).toISOString().slice(0, 10) }))]); assert.ok(!s.hold && s.since, '急跌＝空手');
const flat = mk(400, (i) => 100 + i); flat.push({ d: '2026-02-05', c: flat[399].c * 0.985 }); assert.ok(mktState(flat).hold, '只跌 1.5% 不賣');
assert.ok(mktState([...mk(400, (i) => 100 + i), null, { d: 'x', c: 5 }, { d: '2026-02-05', c: NaN }]).hold, '壞值略過');
console.log(`mkt.test OK：${V.cases.length} 個日期對 Python（含 ${nCash} 個空手日）＋邊界案例`);
