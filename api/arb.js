// GET /api/arb → 成交額前 25 名永續合約的資金費率與年化（套利參考）
import { requireUser, getJSON } from './_lib.js';
import { arbRows } from '../lib/arb.js';

const BN = 'https://fapi.binance.com';
let cache = null;

export default async function handler(req, res) {
  if (!requireUser(req, res)) return;
  res.setHeader('Cache-Control', 'private, no-store');
  try {
    if (!cache || Date.now() - cache.at > 5 * 60e3) {
      const [prem, tick] = await Promise.all([getJSON(`${BN}/fapi/v1/premiumIndex`), getJSON(`${BN}/fapi/v1/ticker/24hr`)]);
      cache = { at: Date.now(), data: { asOf: new Date().toISOString(), rows: arbRows(prem, tick) } };
    }
    res.status(200).json(cache.data);
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
}
