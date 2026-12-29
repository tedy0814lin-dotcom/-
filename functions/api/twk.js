// GET /api/twk?s=2330&i=1d → 登入後，代抓台股 K 線（走勢推演用；Yahoo 不讓別的網站的瀏覽器直接抓）。Yahoo 沒回就用 FinMind 日線頂替
import { currentUser, json } from '../../cf/auth.js';
const RANGE = { '1d': '5y', '1h': '2y' }, ok = (b) => b.every((v) => v > 0);

export function yahoo(j, i) {
  const r = j.chart.result[0], q = r.indicators.quote[0], M = new Map();
  r.timestamp.forEach((t, k) => { // 日線一天一根；1 小時線只留整點（盤中最後一筆是即時價，不是 K 棒）
    const at = i === '1d' ? Math.floor(t / 86400) * 864e5 + 36e5 : t * 1e3, b = [at, q.open[k], q.high[k], q.low[k], q.close[k]];
    if (at % 36e5 === 0 && ok(b)) M.set(at, b);
  });
  return { src: 'Yahoo', now: r.meta.regularMarketPrice, at: r.meta.regularMarketTime * 1e3, bars: [...M.values()].slice(-1000) };
}

export function finmind(j) {
  const B = j.data.map((x) => [Date.parse(x.date + 'T01:00:00Z'), x.open, x.max, x.min, x.close]).filter(ok);
  let k = 0; B.forEach((b, i) => { if (i && Math.abs(b[1] / B[i - 1][4] - 1) > .15) k = i; }); // 沒還原分割：跳超過 15% 之前的不要
  return { src: 'FinMind', now: B.at(-1)[4], at: B.at(-1)[0] + 162e5, bars: B.slice(k).slice(-1000) };
}

export async function onRequestGet({ request, env }) {
  if (!(await currentUser(env, request))) return json({ error: '請先登入' }, 401);
  const q = new URL(request.url).searchParams, s = q.get('s') || '', i = q.get('i') || '';
  if (!(s === 'TWII' || /^\d{4,6}[A-Z]?$/.test(s)) || !RANGE[i]) return json({ error: '股票代號或週期不對' }, 400);
  const get = (u) => fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (whale-radar)' }, signal: AbortSignal.timeout(9000) });
  let miss = 0;
  try {
    const L = s === 'TWII' ? ['%5ETWII'] : [s + '.TW', s + '.TWO'];
    for (const y of L) {
      const r = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${y}?interval=${i}&range=${RANGE[i]}`);
      if (r.ok) { const o = yahoo(await r.json(), i); if (o.bars.length) return json(o); }
      if (r.ok || r.status === 404) miss++;
    }
    if (miss === L.length) return json({ error: `找不到股票 ${s}` }, 404);
  } catch (e) { console.log('yahoo', e.message); }
  if (i !== '1d') return json({ error: 'Yahoo 現在沒回，1 小時線先看不到，改看日線' }, 502);
  try { return json(finmind(await (await get(`https://api.finmindtrade.com/api/v4/data?dataset=TaiwanStockPrice&data_id=${s === 'TWII' ? 'TAIEX' : s}&start_date=${new Date(Date.now() - 1500 * 864e5).toISOString().slice(0, 10)}`)).json())); }
  catch { return json({ error: 'Yahoo 和 FinMind 現在都沒回，等一下再試' }, 502); }
}
