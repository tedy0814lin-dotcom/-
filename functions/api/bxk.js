// GET /api/bxk?s=BTC&i=4h → 登入後，代抓 BingX 永續 K 線（走勢推演用；BingX 不讓別的網站的瀏覽器直接抓）
import { currentUser, json } from '../../cf/auth.js';

export async function onRequestGet({ request, env }) {
  if (!(await currentUser(env, request))) return json({ error: '請先登入' }, 401);
  const q = new URL(request.url).searchParams, s = q.get('s') || '', i = q.get('i') || '';
  if (!/^[A-Z0-9]{1,24}$/.test(s) || !['1h', '4h'].includes(i)) return json({ error: '幣名或週期不對' }, 400);
  let r;
  try { r = await fetch(`https://open-api.bingx.com/openApi/swap/v3/quote/klines?symbol=${s}-USDT&interval=${i}&limit=1000`, { headers: { 'User-Agent': 'Mozilla/5.0 (whale-radar)' }, signal: AbortSignal.timeout(9000) }); }
  catch (e) { return json({ error: '抓不到 BingX：' + e.message }, 502); }
  return new Response(r.body, { status: r.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, max-age=20' } });
}
