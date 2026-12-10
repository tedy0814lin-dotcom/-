import assert from 'node:assert/strict';
import { arbRows, COST } from '../lib/arb.js';
const prem = [{ symbol: 'BTCUSDT', lastFundingRate: '0.0001' }, { symbol: 'XUSDT', lastFundingRate: '0.0005' }, { symbol: 'ETHUSDT', lastFundingRate: '-0.0002' }, { symbol: 'NOVOL', lastFundingRate: '0.01' }];
const tick = [{ symbol: 'BTCUSDT', quoteVolume: '9e9' }, { symbol: 'XUSDT', quoteVolume: '1e8' }, { symbol: 'ETHUSDT', quoteVolume: '5e9' }];
const r = arbRows(prem, tick);
assert.equal(r.length, 3); assert.equal(r[0].sym, 'XUSDT');
assert.ok(Math.abs(r[0].annual - 0.05 * 3 * 365) < 1e-9);          // 0.05%/8h → 54.75%/年
assert.ok(Math.abs(r[1].annual - 0.01 * 3 * 365) < 1e-9);          // BTC 10.95%/年
assert.equal(r[2].be, null);                                         // 負費率不做正向套利
assert.ok(Math.abs(r[1].be - COST / 0.03) < 1e-9);                  // 回本天數
console.log('arb 測試通過');
