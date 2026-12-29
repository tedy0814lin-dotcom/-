// 推演頁：不猜方向。看外部、內部結構，把「走多」和「走空」各要過哪些關都列出來；可以倒回以前看後來走哪條。規則在 lib/scen.js
import { run, story, after, lastBar, ema, isTw, endOf } from '/lib/scen.js';
import { staticApi } from '/static.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let twPx = null; // 台股價位照升降單位顯示
const twFmt = (s) => (v) => { const k = s === 'TWII' ? 1 : s.startsWith('00') ? (v < 50 ? .01 : .05) : v < 10 ? .01 : v < 50 ? .05 : v < 100 ? .1 : v < 500 ? .5 : v < 1000 ? 1 : 5, n = k < .1 ? 2 : k < 1 ? 1 : 0; return (Math.round(v / k) * k).toLocaleString('en-US', { minimumFractionDigits: n, maximumFractionDigits: n }); };
const px = (v) => (v == null ? '—' : twPx ? twPx(v) : v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: v >= 10000 ? 0 : 1 }) : v >= 1 ? v.toFixed(v >= 100 ? 2 : 3) : v.toPrecision(4));
const pad = (n) => String(n).padStart(2, '0');
const tm = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const ZN = { FVG: 'FVG', OB: '訂單塊' }, zn = (z) => (z.old ? '失效過的 ' : '') + (ZN[z.k] || `內部${z.k}`), TF = { '1d': '日線', '4h': '4 小時', '1h': '1 小時' }, KEEP = 700;
const tfFor = (s, tf) => (tf === '1h' ? '1h' : isTw(s) ? '1d' : '4h'), BASE = { crypto: ['BTC', 'ETH', 'SOL'], tw: ['TWII', '2330', '0050'] }, ALIAS = { 大盤: 'TWII', 加權: 'TWII', 加權指數: 'TWII', 正2: '00631L' };
const norm = (s) => s.toUpperCase().replace(/[-/ ]|\.P$|\.TWO?$/g, '').replace(/USDT?$/, '');

let names; // 代號 → 股名，跟市場掃描同一份快照
const twNames = () => (names ||= staticApi('/api/twstock').then((j) => new Map(j.rows.map((r) => [r.code, r.name]))).catch(() => { names = null; return new Map(); }));
async function findTw(t) {
  if (ALIAS[t]) return ALIAS[t];
  const L = [...await twNames()].filter(([, n]) => n.includes(t)).sort((a, b) => a[1].length - b[1].length); return L[0]?.[0];
}

async function bars(s, tf) {
  if (isTw(s)) {
    const r = await fetch(`/api/twk?s=${s}&i=${tf}`, { credentials: 'same-origin' }); if (r.status === 401) { location.replace('/login'); throw new Error('請重新登入'); }
    const j = await r.json(); if (!r.ok) throw new Error(j.error); return { src: `${j.src}${j.src === 'Yahoo' ? '，晚約 20 分鐘' : ' 日線'}`, B: j.bars, now: j.now, at: j.at };
  }
  let why;
  try {
    const r = await fetch(`/api/bxk?s=${s}&i=${tf}`, { credentials: 'same-origin' });
    if (r.status === 401) { location.replace('/login'); throw new Error('請重新登入'); }
    const j = await r.json(); if (!r.ok || j.code !== 0 || !j.data?.length) throw new Error(j.error || j.msg || '沒有資料');
    return { src: 'BingX 合約', B: j.data.map((x) => [+x.time, +x.open, +x.high, +x.low, +x.close]).sort((a, b) => a[0] - b[0]) };
  } catch (e) { why = e.message; }
  const r = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=${tf}&limit=1000`).catch(() => null);
  if (!r?.ok) throw new Error(`找不到 ${s} 的 K 線（${why}）`);
  return { src: '幣安現貨', B: (await r.json()).map((k) => k.slice(0, 5).map(Number)) };
}

export function createScenTab({ el }) {
  let P = {}; try { P = JSON.parse(localStorage.getItem('wr_scen') || '{}') || {}; } catch {}
  const st = { sym: /^[A-Z0-9]{1,24}$/.test(P.sym) ? P.sym : 'BTC', tf: P.tf, smc: P.smc !== false, recent: Array.isArray(P.recent) ? P.recent.filter((x) => /^[A-Z0-9]{1,24}$/.test(x)).slice(0, 8) : [], back: 0, d: null, at: 0, seq: 0 };
  st.tf = tfFor(st.sym, st.tf);
  const save = () => { try { localStorage.setItem('wr_scen', JSON.stringify({ sym: st.sym, tf: st.tf, smc: st.smc, recent: st.recent })); } catch {} };
  const q = (s) => el.querySelector(s);

  async function load() {
    const my = ++st.seq, { sym, tf } = st, tw = isTw(sym), ref = tw ? ['TWII', '1d'] : ['BTC', '4h']; st.busy = true; q('#sn-msg').textContent = `正在抓 ${sym === 'TWII' ? '大盤' : sym}…`; q('#sn-msg').className = 'status';
    try {
      const same = sym === ref[0] && tf === ref[1], [a, b, nm] = await Promise.all([bars(sym, tf), same ? null : bars(...ref).catch((e) => { if (!tw) throw e; }), tw ? twNames() : null]);
      if (my !== st.seq) return;
      const now = Date.now(), done = (x, w) => x.filter((k) => endOf(k[0], w, tw) + (tw ? 15e5 : 0) <= now), B = done(a.B, tf), C = done((same ? a : b)?.B || [], ref[1]); // 台股資料晚 20 分鐘，收盤多等 25 分鐘
      if (B.length < 260 || (!tw && C.length < 200)) throw new Error(`${sym} 的 K 線太少，還不能推演`);
      const e = C.length < 200 ? [] : ema(C, 200);
      st.d = { sym, tf, tw, name: sym === 'TWII' ? '大盤' : `${sym} ${nm?.get(sym) || ''}`.trim(), src: a.src, B, at: a.at || now, live: a.now ?? a.B.at(-1)[4], btc: e.map((v, i) => [endOf(C[i][0], ref[1], tw), C[i][4] > v ? 0 : 1]), ...run(B) };
      st.at = now; st.back = 0; st.recent = [sym, ...st.recent.filter((x) => x !== sym)].slice(0, 8); save(); shell(); view();
    } catch (e) { if (my === st.seq) { st.at = Date.now(); q('#sn-msg').textContent = e.message; q('#sn-msg').className = 'status err'; } }
    if (my === st.seq) st.busy = false;
  }

  function shell() {
    const tw = isTw(st.sym), L = [...new Set([st.sym, ...BASE[tw ? 'tw' : 'crypto'], ...st.recent.filter((x) => isTw(x) === tw).slice(0, 4)])], d = st.d;
    el.innerHTML = `<form class="toolbar" id="sn-f"><input class="search" id="sn-q" placeholder="輸入 SOL、2330 或台積電" aria-label="幣名、股票代號或股名" autocomplete="off" autocapitalize="characters"><button class="refresh">推演</button></form>
      <div class="chips" role="group" aria-label="市場、週期和標的">${[['crypto', '加密'], ['tw', '台股']].map(([k, n]) => `<button type="button" class="chip" data-m="${k}" aria-pressed="${(k === 'tw') === tw}">${n}</button>`).join('')}<span class="chip-sep"></span>${[tw ? '1d' : '4h', '1h'].map((k) => `<button type="button" class="chip" data-tf="${k}" aria-pressed="${k === st.tf}">${TF[k]}</button>`).join('')}<span class="chip-sep"></span>${L.map((s) => `<button type="button" class="chip" data-s="${s}" aria-pressed="${s === st.sym}">${s === 'TWII' ? '大盤' : s}</button>`).join('')}</div>
      <div class="status" id="sn-msg" role="status"></div>
      ${d ? `<section class="panel"><div class="sn-head"><h3 id="sn-t"></h3><button type="button" class="chip" id="sn-smc" aria-pressed="${st.smc}">SMC</button></div><div id="sn-cv"></div>
      <label class="sn-back"><span id="sn-bt"></span><input type="range" id="sn-b" min="0" max="${Math.min(KEEP, d.B.length - 250)}" value="0"></label><p id="sn-after" class="sn-after" hidden></p><p id="sn-now" class="sn-now"></p>
      <p id="sn-bar" class="small" hidden></p></section>
      <div class="sn-two" id="sn-two" aria-live="polite"></div>
      <details class="guide"><summary>這些規則哪裡來的</summary>
      <p class="small muted">外部結構是大的高低點（前後約 50 根），內部結構是裡面的小高低點（約 5 根）。只看收盤，影線穿過不算。收盤越過前一個轉折是 BOS，方向反過來是 CHoCH。</p>
      <p class="small muted">FVG 是三根 K 中間的缺口，訂單塊是急漲或急跌前最後一根反向 K。回來守住就還有效；收盤穿過就失效，支撐變壓力、壓力變支撐。這是 SMC 和 ICT 的講法，內外部分層的想法跟 ICT 的老師 Larry Williams 的短、中、長期高低點一樣。CRT 是掃過前一根的高低點又收回，看另一邊。長影線、吞噬、包在前一根裡面是裸 K。</p>
      <p class="small muted">${d.tw ? '台股成交額前 100 名的日線回測（2008 年起，沒有含下市股，1 小時線沒測）：碰到這些區域約 70% 守住、30% 失效。但守住就做多、失效就做空，扣成本後每單約虧 0.09～0.15R，跟隨便進場差不多（R 是一次願意虧的錢）。所以這頁用來看走到哪一關、錯了在哪裡停損，不能當勝率。</p><p class="small muted">走空那邊，不能放空的股票就當成手上持股該出場的位置。台股有漲跌停和跳空，停損可能成交在更差的價。K 線沒有還原除權息，除息缺口不是真的 FVG。' : `前 50 大幣的回測（含已下架，4 小時線 2017 年起、1 小時線 2020 年起）：碰到這些區域約 75% 守住、25% 失效。但守住就做多、失效就做空，扣手續費後 4 小時線每單約虧 0.03～0.07R，1 小時線約虧 0.10～0.16R，跟隨便進場差不多（R 是一次願意虧的錢）。所以這頁用來看走到哪一關、錯了在哪裡停損，不能當勝率。每一單都要放停損。`}</p></details>` : ''}`;
  }

  // 第 n 根收盤後看到的樣子；倒回時後面的 K 線只拿來對答案
  function view() {
    const d = st.d; if (!d) return; const N = d.B.length, n = N - st.back, q0 = d.snap[n - 1], now = st.back ? d.B[n - 1][4] : d.live, end = endOf(d.B[n - 1][0], d.tf, d.tw), { E, I } = q0, when = d.tf === '1d' ? tm(end).split(' ')[0] : tm(end); twPx = d.tw ? twFmt(d.sym) : null;
    const S = [story(q0, 1), story(q0, -1)], w = d.btc.filter((x) => x[0] <= end).at(-1)?.[1], dir = (t) => (t > 0 ? '多' : t < 0 ? '空' : '還沒成形');
    q('#sn-t').textContent = `${d.name} ${px(now)}`;
    q('#sn-msg').textContent = `${d.src}　${st.back ? when : tm(d.at)}${w == null ? '' : `　${d.tw ? '大盤在 200 日線' : '比特幣在 200 均線'}${w ? '下' : '上'}`}`;
    q('#sn-bt').textContent = st.back ? `倒回 ${st.back} 根（${when}）` : '往右拉，倒回以前看後來走哪條';
    q('#sn-cv').innerHTML = chart(d, n, q0, S, now);
    const A = q('#sn-after'), bar = q('#sn-bar'), L = lastBar(d.B, n); A.hidden = !st.back;
    if (S.some((x) => !x)) { q('#sn-now').textContent = '高低點還不夠，先不推演。'; q('#sn-two').innerHTML = ''; bar.hidden = true; A.hidden = true; return; }
    const pos = Math.round((now - E.bot.p) / (E.top.p - E.bot.p) * 100), say = E.tr === I.tr ? `內部跟著外部走。先看回來時${I.tr > 0 ? '下面' : '上面'}那關守不守得住。` : E.tr > 0 ? '大方向往上，裡面正在回調。看下面那關守不守得住。' : '大方向往下，裡面正在反彈。看上面那關過不過得去。';
    q('#sn-now').innerHTML = `<b>外部<i class="${E.tr > 0 ? 'up' : 'down'}">${dir(E.tr)}</i>　內部<i class="${I.tr > 0 ? 'up' : 'down'}">${dir(I.tr)}</i></b><span>${E.tr && I.tr ? say : ''}${pos >= 0 && pos <= 100 ? `現在在外部高低點之間的 ${pos}%，${pos >= 50 ? '偏貴' : '偏便宜'}。` : ''}</span>`;
    bar.hidden = !L.length; bar.textContent = L.length ? '剛收的這根：' + L.map(barTxt).join('') : '';
    q('#sn-two').innerHTML = card(S[0], 1, now) + card(S[1], -1, now);
    if (st.back) { const f = after(d.B, q0).slice(0, 7), T = { hold: ['守住支撐區', '在壓力區被打回'], fail: ['跌破支撐區', '站上壓力區'], int: ['內部往上過高', '內部往下破低'], sweep: ['影線掃過外部前高', '影線掃過外部前低'], ext: ['站上外部前高', '跌破外部前低'] }; A.textContent = f.length ? '後來：' + f.map((x) => `第 ${x.n} 根${T[x.id][x.d > 0 ? 0 : 1]}`).join(' → ') + '。' : `後來：${Math.min(100, st.back)} 根內沒有過任何一關。`; }
  }

  const barTxt = (x) => ({
    inside: () => `包在前一根裡面，站上 ${px(x.hi)} 看多，跌破 ${px(x.lo)} 看空。`,
    crt: () => `掃過前一根${x.d > 0 ? '低' : '高'}點又收回（CRT），看${x.d > 0 ? '上' : '下'}面 ${px(x.t)}；收盤${x.d > 0 ? '跌破' : '站上'} ${px(x.x)} 作廢。`,
    pin: () => `長${x.d > 0 ? '下' : '上'}影線，${x.d > 0 ? '站上' : '跌破'} ${px(x.e)} 才算，${x.d > 0 ? '跌破' : '站上'} ${px(x.x)} 作廢。`,
    eng: () => `${x.d > 0 ? '多' : '空'}頭吞噬，${x.d > 0 ? '站上' : '跌破'} ${px(x.e)} 才算，${x.d > 0 ? '跌破' : '站上'} ${px(x.x)} 作廢。`,
  })[x.k]();

  function card(S, d, now) {
    const up = d > 0, over = up ? '站上' : '跌破', under = up ? '跌破' : '站上', me = up ? '多' : '空', it = up ? '空' : '多', far = up ? '高' : '低';
    const rows = S.map((x) => {
      const z = x.z && `${zn(x.z)} ${px(x.z.lo)}～${px(x.z.hi)}`, inz = x.z && now >= x.z.lo && now <= x.z.hi;
      const [a, b] = { hold: () => [`${inz ? '現在就在' : up ? '回到' : '漲到'} ${z}，收盤${up ? '守住' : '過不去'}`, `有效，可以做${me}。收盤${under} ${px(x.p)} 就失效，換看走${it}。`],
        int: () => [`收盤${over} ${px(x.p)}`, `${x.flip ? `內部轉${me}（CHoCH）` : `內部繼續往${up ? '上' : '下'}（BOS）`}。之後回踩不${under}前一個${up ? '低' : '高'}點，才算走穩。`],
        cap: () => [`收盤${over} ${z}`, `這塊失效，${up ? '壓力變支撐' : '支撐變壓力'}。回來${up ? '守住' : '過不去'}可以再做${me}。`],
        ext: () => [`到外部前${far} ${px(x.p)}`, `收盤${over}，外部${x.flip ? `也轉${me}` : `繼續往${up ? '上' : '下'}`}。只有影線過去又收回，是掃流動性，換看走${it}。`] }[x.id]();
      const t = x.trade; return `<li><b>${a}</b><span>${b}</span>${t ? `<div class="sn-px"><div><span>進場約</span><b class="num">${px(t.entry)}</b></div><div><span>停損</span><b class="num">${px(t.stop)}</b></div>${t.t.map((v, i) => `<div><span>目標${t.t.length > 1 ? i + 1 : ''} ${v.rr.toFixed(1)}倍</span><b class="num">${px(v.p)}</b></div>`).join('')}</div>${t.t.at(-1).rr < 1.5 ? '<span>目標太近，不划算，這裡先不做。</span>' : ''}` : ''}</li>`;
    }).join('');
    return `<section class="panel sn-card ${up ? 'up' : 'down'}"><h3>走${me}的話，會依序看到</h3><ol>${rows}</ol></section>`;
  }

  function chart(d, n, q0, S, now) {
    const W = Math.max(300, q('#sn-cv').clientWidth || 340), H = Math.round(Math.min(480, Math.max(340, W * .62))), ax = 64, step = W < 600 ? 3.2 : 6, x0 = Math.round((W - ax) * .6), xe = W - ax - 10, m = Math.min(n, Math.floor(x0 / step)), s = n - m;
    const X = (i) => x0 - (n - i - .5) * step, see = d.B.slice(s, n), fut = d.B.slice(n, n + Math.floor((xe - x0) / step)), a = q0.a, { E } = q0, ok = S.every(Boolean), key = ok ? [q0.dn, q0.up] : [];
    const lv = [now, ...key.flatMap((z) => [z.lo, z.hi]), ...(ok ? [E.top.p, E.bot.p] : [])];
    let lo = Math.min(...see.map((b) => b[3]), ...fut.map((b) => b[3]), ...lv), hi = Math.max(...see.map((b) => b[2]), ...fut.map((b) => b[2]), ...lv); const g = (hi - lo) * .06; lo -= g; hi += g;
    const Y = (v) => (1 - (v - lo) / (hi - lo)) * (H - 4) + 2, f = (v) => v.toFixed(1), tags = [];
    const line = (x1, x2, v, col, dash = '', wd = 1) => `<line x1="${f(x1)}" x2="${f(x2)}" y1="${f(Y(v))}" y2="${f(Y(v))}" stroke="${col}" stroke-width="${wd}"${dash && ` stroke-dasharray="${dash}"`}/>`;
    const cs = (a, i0) => a.map((b, k) => { const x = X(i0 + k), c = `var(--${b[4] >= b[1] ? 'up' : 'down'})`; return `<path d="M${f(x)} ${f(Y(b[2]))}V${f(Y(b[3]))}" stroke="${c}"/><rect x="${f(x - step * .36)}" y="${f(Y(Math.max(b[1], b[4])))}" width="${f(step * .72)}" height="${f(Math.max(1, Math.abs(Y(b[1]) - Y(b[4]))))}" fill="${c}"/>`; }).join('');
    const box = (z, op, x2) => { const xa = Math.max(0, X(z.i)), col = z.k === 'OB' ? 'var(--sn-ob)' : z.k === 'FVG' ? 'var(--sn-fv)' : 'var(--sn-lq)'; return `<rect x="${f(xa)}" y="${f(Y(z.hi))}" width="${f(Math.max(4, x2 - xa))}" height="${f(Math.max(2, Y(z.lo) - Y(z.hi)))}" fill="${col}" fill-opacity="${op}" stroke="${col}" stroke-opacity="${op * 2.4}"/>`; };
    const mark = (v, dash) => { const xa = Math.max(0, X(v.i0)), xb = X(v.i1), c = `var(--${v.up ? 'up' : 'down'})`; return xb < 30 ? '' : line(xa, xb, v.p, c, dash, dash ? 1 : 1.6) + `<text x="${f(Math.min(xb, x0 - 4))}" y="${f(Y(v.p) + (v.up ? -4 : 12))}" text-anchor="end" fill="${c}"${dash ? ' opacity=".8"' : ' font-weight="700"'}>${v.k}</text>`; };
    let o = '';
    if (st.smc) {
      for (const up of [true, false]) o += q0.Z.filter((z) => z.up === up && !key.some((k) => k.i === z.i && k.k === z.k) && z.hi > lo && z.lo < hi).sort((u, v) => (up ? v.hi - u.hi : u.lo - v.lo)).slice(0, 2).map((z) => box(z, .1, x0)).join('');
      o += d.int.filter((v) => v.i1 < n && v.i1 >= s).slice(-3).map((v) => mark(v, '3 3')).join('') + d.ext.filter((v) => v.i1 < n && v.i1 >= s).slice(-2).map((v) => mark(v, '')).join('');
    }
    if (ok) {
      o += key.map((z) => box(z, .26, xe)).join('');
      for (const [v, t, dy] of [[E.top.p, '外部前高', -5], [E.bot.p, '外部前低', 14]]) { o += line(0, W - ax, v, 'var(--fg)', '', 1.2) + `<text x="4" y="${f(Y(v) + dy)}" fill="var(--fg)" font-weight="700">${t}</text>`; tags.push([v, 'var(--fg)', 'var(--bg)']); }
      for (const z of key) tags.push([z === q0.dn ? z.lo : z.hi, 'var(--accent)', 'var(--accent-ink)']);
    }
    o += cs(see, s) + (fut.length ? `<g opacity=".4">${cs(fut, n)}</g>` : '');
    if (ok) for (const dr of [1, -1]) {
      // 走法路徑：先回那一關，再一關一關過（過了會回踩），最後到外部高低點
      const c = `var(--${dr > 0 ? 'up' : 'down'})`, T = S[dr > 0 ? 0 : 1], pts = [[now]], z = T[0].z, near = (dr > 0 ? z.hi : -z.lo), v0 = now * dr;
      if (v0 > near + .3 * a) pts.push([(z.lo + z.hi) / 2, 1]); else pts[0][1] = 1;
      const far = T.at(-1).p * dr - .3 * a, pk = (v) => Math.min(v + .6 * a, far) * dr; let last = -Infinity; T.slice(1, -1).forEach((x, i) => { const v = x.p * dr; if (v - last < .8 * a) { pts.at(-2)[1] += `-${i + 2}`; pts.at(-2)[0] = pk(v); return; } last = v; pts.push([pk(v), i + 2], [(v - .15 * a) * dr]); });
      pts.push([T.at(-1).p, T.length]);
      const xy = pts.map(([v], i) => [x0 + (xe - x0) * (i / (pts.length - 1)), Y(v)]), [u, v] = xy.slice(-2), r = Math.atan2(v[1] - u[1], v[0] - u[0]), wing = [2.6, -2.6].map((q) => `${f(v[0] + 10 * Math.cos(r + q))} ${f(v[1] + 10 * Math.sin(r + q))}`);
      o += `<path d="M${xy.map((z) => z.map(f).join(' ')).join('L')}" fill="none" stroke="${c}" stroke-width="2.4" stroke-linejoin="round"/><path d="M${f(v[0])} ${f(v[1])}L${wing.join('L')}Z" fill="${c}"/>`;
      pts.forEach((p, i) => { if (!p[1]) return; const y = Math.min(H - 9, Math.max(9, xy[i][1] + (i && i < pts.length - 1 ? 0 : i ? 14 * dr : -16 * dr))); o += `<ellipse cx="${f(xy[i][0])}" cy="${f(y)}" rx="${7.5 + 3 * (String(p[1]).length - 1)}" ry="7.5" fill="${c}"/><text x="${f(xy[i][0])}" y="${f(y + 3.8)}" text-anchor="middle" fill="var(--bg)" font-weight="700">${p[1]}</text>`; });
    }
    o += `<circle cx="${x0}" cy="${f(Y(now))}" r="4" fill="var(--fg)"/>`; tags.push([now, 'var(--muted)', 'var(--bg)']);
    const uniq = tags.reverse().filter((t, i) => tags.findIndex((u) => u[0] === t[0]) === i).sort((a, b) => b[0] - a[0]); let last = -99; const T = uniq.map((t) => { last = Math.max(Y(t[0]) - 8, last + 17, 0); return [last, ...t]; }), over = T.length ? T.at(-1)[0] + 17 - H : 0;
    if (over > 0) for (let i = T.length - 1, lim = H - 17; i >= 0; i--, lim -= 17) T[i][0] = Math.min(T[i][0], lim);
    o += T.map(([y, v, bg, fg]) => `<rect x="${W - ax + 1}" y="${f(y)}" width="${ax - 1}" height="16" rx="2" fill="${bg}"/><text x="${W - 4}" y="${f(y + 12)}" text-anchor="end" fill="${fg}" class="num">${px(v)}</text>`).join('');
    return `<svg class="sn-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(d.name)} ${TF[d.tf]}走勢，綠線是走多要過的關，紅線是走空要過的關">${o}</svg>`;
  }

  const go = (o) => { Object.assign(st, o); st.tf = tfFor(st.sym, st.tf); shell(); if (st.d && (st.d.sym !== st.sym || st.d.tf !== st.tf)) { st.d = null; shell(); } load(); };
  el.addEventListener('submit', async (e) => { e.preventDefault(); const t = q('#sn-q').value.trim(), s = (/[^\x00-\x7f]/.test(t) ? await findTw(t) : norm(t) || st.sym) || ''; if (!/^[A-Z0-9]{1,24}$/.test(s)) { q('#sn-msg').textContent = `找不到「${t}」，改用代號試試`; q('#sn-msg').className = 'status err'; return; } go({ sym: s }); });
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const { s, tf, m } = b.dataset; if (m) { if ((m === 'tw') !== isTw(st.sym)) go({ sym: st.recent.find((x) => isTw(x) === (m === 'tw')) || BASE[m][0] }); } else if (s) go({ sym: s }); else if (tf) go({ tf }); else if (b.id === 'sn-smc') { st.smc = !st.smc; b.setAttribute('aria-pressed', String(st.smc)); save(); view(); } });
  el.addEventListener('input', (e) => { if (e.target.id === 'sn-b') { st.back = +e.target.value; view(); } });
  window.addEventListener('resize', () => { if (!el.hidden && st.d) view(); });
  return { open() { if (!el.firstChild) shell(); if (st.busy) return; if (Date.now() - st.at > 6e4 && !st.back) load(); else if (st.d) view(); }, load };
}
