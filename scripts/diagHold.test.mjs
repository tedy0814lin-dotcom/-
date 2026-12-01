// 持股診斷純函式測試：輸入驗證、匯出匯入、診斷分支、組合摘要。
import assert from 'node:assert/strict';
import { normalizeHolding, upsertHolding, exportHoldings, parseHoldings, diagnose, summarize, flagsOf, statRow, baseRow } from '../lib/diagHold.js';
let n = 0; const t = (f) => { f(); n++; };
t(() => assert.ok(normalizeHolding({ code: '12' }).error));
t(() => assert.ok(normalizeHolding({ code: '2330', shares: -1 }).error));
t(() => assert.ok(normalizeHolding({ code: '2330', cost: 0 }).error));
t(() => assert.deepEqual(normalizeHolding({ code: ' 2330 ', shares: '1000', cost: '' }).holding, { code: '2330', shares: 1000, cost: null }));
t(() => { let l = upsertHolding([], { code: '2330', shares: 1 }).list; l = upsertHolding(l, { code: '2330', shares: 5, cost: 10 }).list; assert.equal(l.length, 1); assert.equal(l[0].shares, 5); });
t(() => { const l = [{ code: '2330', shares: 1000, cost: 1800 }]; assert.deepEqual(parseHoldings(exportHoldings(l)).list, l); });
t(() => assert.ok(parseHoldings('{bad').error));
t(() => assert.equal(parseHoldings(JSON.stringify([{ code: '2330' }, { code: 'x' }])).skipped.length, 1));
t(() => assert.deepEqual(flagsOf(1 | 16), { A: true, B: false, C: false, D: false, S: true }));
const row = (o) => ({ name: 'X', px: 100, ma200: 90, hi250: 120, mom: 0.1, near: 0.83, tScore: 0.5, tPct: 0.5, flags: 0, v20: 5000, ok: 1, ...o });
t(() => assert.equal(diagnose({ code: '1111', shares: 1, cost: null }, null, null).status, 'notfound'));
t(() => assert.equal(diagnose({ code: '1111', shares: 1, cost: null }, row({ ok: 0 }), null).status, 'outside'));
t(() => { const r = diagnose({ code: '1111', shares: 10, cost: 125 }, row({ flags: 1 }), null); assert.equal(r.status, 'ok'); assert.ok(r.flags.A); assert.equal(r.value, 1000); assert.ok(Math.abs(r.needGain - 0.25) < 1e-9); assert.ok(Math.abs(r.pnl + 0.2) < 1e-9); });
t(() => { const r = diagnose({ code: '1111', shares: 10, cost: 50 }, row(), null); assert.equal(r.needGain, 0); }); // 賺錢時不顯示回本幅度
t(() => assert.equal(diagnose({ code: '1111', shares: 1, cost: null }, row({ v20: 999 }), null).liqLow, true));
// 成本價不影響旗標與統計
t(() => { const a = diagnose({ code: '1', shares: 1, cost: 1 }, row({ flags: 1 }), null), b = diagnose({ code: '1', shares: 1, cost: 999 }, row({ flags: 1 }), null); assert.deepEqual(a.flags, b.flags); assert.equal(a.tPct, b.tPct); });
t(() => { const rs = [diagnose({ code: 'a', shares: 100, cost: null }, row({ flags: 1 }), null), diagnose({ code: 'b', shares: 100, cost: null }, row({ flags: 16 }), null)]; const sm = summarize(rs); assert.equal(sm.total, 20000); assert.equal(sm.weakShare, 0.5); assert.equal(sm.strongShare, 0.5); assert.equal(sm.warns.length, 2); });
t(() => { const sm = summarize([diagnose({ code: 'a', shares: 100, cost: null }, row(), null)]); assert.equal(sm.warns.length, 1); }); // 單檔 100% → 集中度提醒
t(() => { const s = statRow('A', 3), b = baseRow(3); assert.ok(s.ex < 0 && s.pWeak + s.pMid + s.pStrong === 100 && b.pMid + b.pWeak + b.pStrong === 100); assert.ok(statRow('S', 3).ex > 0); });
console.log('diagHold OK', n);
import { diagnose as dg2 } from '../lib/diagHold.js';
assert.equal(dgn({ code: '0050', shares: 1, cost: null }, { name: 'ETF', px: 100, ma200: 90, hi250: 120, mom: 0.1, near: 0.8, tScore: 0.5, tPct: 0.5, flags: 16, v20: 5000, ok: 1 }, null).status, 'etf');
console.log('etf OK');
import { recoverBucket, recoverRows } from '../lib/diagHold.js';
assert.equal(recoverBucket(0.05), null);                       // 太小不列
assert.equal(recoverBucket(0.0799), null); assert.equal(recoverBucket(0.08).x, 10);
assert.equal(recoverBucket(0.24).x, 20); assert.equal(recoverBucket(0.25).x, 30); assert.equal(recoverBucket(0.35).x, 30); assert.equal(recoverBucket(0.40).x, 50); assert.equal(recoverBucket(0.70).x, 50);
assert.equal(recoverBucket(1.0).x, 100); assert.equal(recoverBucket(5).x, 100); assert.ok(recoverBucket(5).beyond); assert.ok(!recoverBucket(1.2).beyond);
assert.equal(recoverBucket(0.2).exact, true); assert.equal(recoverBucket(0.40).exact, false);
{ const r = recoverRows({ A: true, B: false, C: true, D: false, S: false }, 0.2); assert.deepEqual(r.rows.map((x) => x.g), ['弱A', '全體']); // C 沒有統計，不列
  assert.equal(r.rows[0].m6.p, 28.2); assert.equal(r.rows[1].m6.p, 32.1); assert.ok(r.rows[0].m6.p < r.rows[1].m6.p); assert.equal(r.rows[0].m12.p, 44.6); assert.equal(r.rows[0].v6.p, 28.6); }
{ const r = recoverRows({ A: false, B: false, C: false, D: false, S: true }, 0.5); assert.deepEqual(r.rows.map((x) => x.g), ['強', '全體']); }
console.log('recover OK');

{ const l = [{ code: '2330', shares: 1, cost: null }]; assert.equal(parseHoldings(exportHoldings(l, 250000)).cash, 250000); assert.equal(parseHoldings(exportHoldings(l)).cash, 0); assert.equal(parseHoldings(JSON.stringify([{ code: '2330' }])).cash, 0); assert.equal(parseHoldings(JSON.stringify({ holdings: [{ code: '2330' }], cash: -5 })).cash, 0); console.log('cash OK'); }

// 總本金與總損益
{ const rs = [diagnose({ code: 'a', shares: 100, cost: 120 }, row({ px: 100 }), null), diagnose({ code: 'b', shares: 50, cost: 80 }, row({ px: 100 }), null), diagnose({ code: 'c', shares: 10, cost: null }, row({ px: 100 }), null)];
  const t = summarize(rs).totals; assert.equal(t.value, 16000); assert.equal(t.cost, 100 * 120 + 50 * 80); assert.equal(t.pnl, (100 * 100 - 12000) + (50 * 100 - 4000)); assert.ok(Math.abs(t.pnlPct - (-1000 / 16000)) < 1e-12);
  assert.equal(t.nHeld, 3); assert.equal(t.nWithCost, 2); assert.ok(Math.abs(t.costShare - 15000 / 16000) < 1e-12);
  const none = summarize([diagnose({ code: 'a', shares: 100, cost: null }, row({ px: 100 }), null)]).totals; assert.equal(none.pnl, null); assert.equal(none.pnlPct, null); assert.equal(none.cost, 0); assert.equal(none.value, 10000);
  const nf = summarize([diagnose({ code: 'x', shares: 5, cost: 9 }, null, null), diagnose({ code: '0050', shares: 5, cost: 9 }, row(), null)]).totals; assert.equal(nf.nHeld, 0); // 找不到、ETF 不計入
  console.log('totals OK'); }
// 減損 70% 目標價（純算術）
import { lossCut, diagnose as dgn, summarize as smz } from '../lib/diagHold.js';
{
  const c = lossCut(50, 100); assert.ok(Math.abs(c.px - 85) < 1e-9 && Math.abs(c.need - 0.7) < 1e-9);   // 虧 50%：目標價 85、需再漲 70%
  assert.equal(lossCut(100, 80), null); assert.equal(lossCut(100, 100), null); assert.equal(lossCut(0, 10), null);
  const r = dgn({ code: '1111', shares: 10, cost: 100 }, { px: 50, ok: true, v20: 5000, flags: 0, name: 'x', tPct: .5, tScore: .5, ma200: 55, hi250: 90, mom: -.1, near: .55 }, null);
  assert.ok(Math.abs(r.cut.px - 85) < 1e-9); assert.ok(Math.abs(r.cut.need - 0.7 * r.needGain) < 1e-9);
  const w = dgn({ code: '1111', shares: 10, cost: 40 }, { px: 50, ok: true, v20: 5000, flags: 0, name: 'x', tPct: .5, tScore: .5, ma200: 55, hi250: 90, mom: -.1, near: .55 }, null); assert.equal(w.cut, undefined); // 賺錢不顯示
  const t = smz([r]).totals.cut; assert.ok(Math.abs(t.need - 1) < 1e-9 && Math.abs(t.need70 - 0.7) < 1e-9);                    // 組合：成本 1000、市值 500
  assert.equal(smz([w]).totals.cut, null);
  // 使用者實際數字：市值 2,789,338、成本 4,203,686 → 回本 +50.7%、減損 70% +35.5%
  const u = smz([{ status: 'ok', shares: 1, px: 2789338, cost: 4203686, value: 2789338, flags: {} }]).totals.cut;
  assert.ok(Math.abs(u.need - 0.5070) < 5e-4 && Math.abs(u.need70 - 0.3549) < 5e-4, JSON.stringify(u));
  console.log('lossCut OK');
}
