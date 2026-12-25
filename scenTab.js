// 走勢推演頁：選幣 → 自動標 SMC、壓力支撐，畫出四種後續走法的進場／停損／目標；可以倒回以前看準不準。規則與歷史數字在 lib/scen.js
import { run, paths, smc, ema, firstUp, HIS, MS } from '/lib/scen.js';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const px = (v) => (v == null ? '—' : v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: v >= 10000 ? 0 : 1 }) : v >= 1 ? v.toFixed(v >= 100 ? 2 : 3) : v.toPrecision(4));
const rTxt = (r) => (r < 0 ? '−' : '+') + Math.abs(r).toFixed(2) + 'R', pad = (n) => String(n).padStart(2, '0');
const tm = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const NAME = { breakUp: '突破做多', rejectDn: '被打回做空', breakDn: '跌破做空', bounceUp: '撐住做多' }, TF = { '4h': '4 小時', '1h': '1 小時' }, KEEP = 700;
const norm = (s) => s.toUpperCase().replace(/[-/ ]|\.P$/g, '').replace(/USDT?$/, '');

async function bars(s, tf) {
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
  const st = { sym: /^[A-Z0-9]{1,24}$/.test(P.sym) ? P.sym : 'BTC', tf: MS[P.tf] ? P.tf : '4h', smc: P.smc !== false, recent: Array.isArray(P.recent) ? P.recent.filter((x) => /^[A-Z0-9]{1,24}$/.test(x)).slice(0, 4) : [], back: 0, sel: null, d: null, at: 0, seq: 0 };
  const save = () => { try { localStorage.setItem('wr_scen', JSON.stringify({ sym: st.sym, tf: st.tf, smc: st.smc, recent: st.recent })); } catch {} };
  const q = (s) => el.querySelector(s);

  async function load() {
    const my = ++st.seq, { sym, tf } = st; st.busy = true; q('#sn-msg').textContent = `正在抓 ${sym}…`; q('#sn-msg').className = 'status';
    try {
      const [a, b] = await Promise.all([bars(sym, tf), sym === 'BTC' && tf === '4h' ? null : bars('BTC', '4h')]);
      if (my !== st.seq) return;
      const now = Date.now(), done = (x, w) => x.filter((k) => k[0] + w <= now), B = done(a.B, MS[tf]), C = done((b || a).B, MS['4h']);
      if (B.length < 120 || C.length < 200) throw new Error(`${sym} 的 K 線太少，還不能推演`);
      const e = ema(C, 200);
      st.d = { sym, tf, src: a.src, B, live: a.B.at(-1)[4], btc: C.map((k, i) => [k[0] + MS['4h'], k[4] > e[i] ? 0 : 1]), ...run(B, MS[tf]) };
      st.at = now; st.back = 0; st.sel = null; st.recent = [sym, ...st.recent.filter((x) => x !== sym)].slice(0, 4); save(); shell(); view();
    } catch (e) { if (my === st.seq) { st.at = Date.now(); q('#sn-msg').textContent = e.message; q('#sn-msg').className = 'status err'; } }
    if (my === st.seq) st.busy = false;
  }

  function shell() {
    const L = [...new Set([st.sym, 'BTC', 'ETH', 'SOL', ...st.recent])], d = st.d;
    el.innerHTML = `<form class="toolbar" id="sn-f"><input class="search" id="sn-q" placeholder="輸入幣名，例如 SOL" aria-label="幣名" autocomplete="off" autocapitalize="characters"><button class="refresh">推演</button></form>
      <div class="chips" role="group" aria-label="幣和週期">${Object.entries(TF).map(([k, n]) => `<button type="button" class="chip" data-tf="${k}" aria-pressed="${k === st.tf}">${n}</button>`).join('')}<span class="chip-sep">幣</span>${L.map((s) => `<button type="button" class="chip" data-s="${s}" aria-pressed="${s === st.sym}">${s}</button>`).join('')}</div>
      <div class="status" id="sn-msg" role="status"></div>
      ${d ? `<section class="panel"><div class="sn-head"><h3 id="sn-t"></h3><button type="button" class="chip" id="sn-smc" aria-pressed="${st.smc}">SMC</button></div><div id="sn-cv"></div>
      <label class="sn-back"><span id="sn-bt"></span><input type="range" id="sn-b" min="0" max="${Math.min(KEEP, d.B.length - 250)}" value="0"></label><p id="sn-after" class="sn-after" hidden></p>
      <div class="sn-ps" id="sn-ps"></div><div id="sn-one" aria-live="polite"></div></section>
      <details class="guide"><summary>這些數字怎麼來的</summary><p class="small muted">壓力、支撐是最近還沒被碰到的大轉折。歷史平均用成交額前 50 大加密貨幣，含已下架，4 小時線 2017 到 2026 年、1 小時線 2020 到 2026 年，扣 0.2% 成本。小幣沒有另外測。四種走法都沒有在兩個週期同時及格，只能當方向參考。R 是一次願意虧的錢。</p><p class="small muted">SMC 標記幫你看懂位置，單獨拿來進場沒有比隨便挑準。藍色是訂單塊，紫色是 FVG 缺口，黃線是還沒掃的高低點。</p><p class="small muted">這是劇本，不是預測。條件沒出現就不做，每一單都要放停損。</p></details>` : ''}`;
  }

  // 第 n 根收盤後看到的樣子；倒回時後面的 K 線只拿來對答案
  function view() {
    const d = st.d; if (!d) return; const N = d.B.length, n = N - st.back, L = d.lv[n - 1], c = d.B[n - 1][4], now = st.back ? c : d.live, end = d.B[n - 1][0] + MS[d.tf];
    const bt = d.btc.filter((x) => x[0] <= end).at(-1), w = bt ? bt[1] : d.btc[0][1], his = HIS[d.tf], ps = paths(d.B, L).map((p) => ({ ...p, h: his[p.id][w], hot: d.fires.find((f) => f.id === p.id && f.i === n - 1) }));
    const best = [...ps].filter((p) => p.rr != null).sort((a, b) => !!b.hot - !!a.hot || b.h[0] - a.h[0])[0], one = ps.find((p) => p.id === st.sel) || best || ps[0];
    q('#sn-t').textContent = `${d.sym} ${px(now)}`;
    q('#sn-msg').textContent = `比特幣在 200 均線${w ? '下，做空' : '上，做多'}比較順　${d.src}　${tm(st.back ? end : st.at)}`;
    q('#sn-bt').textContent = st.back ? `倒回 ${st.back} 根（${tm(end)}）` : '往右拉，倒回以前看準不準';
    q('#sn-cv').innerHTML = chart(d, n, L, one, now);
    q('#sn-ps').innerHTML = ['breakUp', 'rejectDn', 'breakDn', 'bounceUp'].map((k) => ps.find((p) => p.id === k)).map((p) => p ? `<button type="button" data-p="${p.id}" class="${p.d > 0 ? 'up' : 'down'}" aria-pressed="${p === one}"><b>${NAME[p.id]}</b><span>${p.rr == null ? '這次不做' : p.hot ? '剛成立' : `過去 ${rTxt(p.h[0])}`}</span></button>` : '').join('');
    q('#sn-one').innerHTML = one ? detail(d, one, L, now, w) : `<p>${L.R == null && L.S == null ? '最近沒有明顯的壓力和支撐，先不推演。' : ''}</p>`;
    const A = q('#sn-after'), f = d.fires.filter((x) => x.i >= n && x.i < n + 40)[0]; A.hidden = !st.back;
    if (st.back) A.textContent = !f ? `後來：${Math.min(40, st.back)} 根內沒有一種走法成立。` : `後來：第 ${f.i - n + 1} 根${NAME[f.id]}成立，${f.r == null ? '還沒結束' : `${f.r > 0 ? '賺' : '虧'} ${rTxt(f.r)}`}。`;
  }

  function detail(d, p, L, now, w) {
    const up = p.d > 0, br = p.id.startsWith('break'), t = TF[d.tf], a = up ? '高於' : '低於', H = p.hot, E = H?.entry ?? p.entry, S = H?.stop ?? p.stop, T = H?.target ?? p.target;
    const past = d.fires.filter((f) => f.id === p.id && f.r != null).slice(-6).map((f) => rTxt(f.r)).join('、');
    const both = L.R != null && L.S != null && now < L.R && now > L.S, f = both ? Math.round(firstUp(now, L.R, L.S) * 100) : 0;
    return `<h3 class="${up ? 'up' : 'down'}">${{ breakUp: '站上壓力', rejectDn: '碰到壓力', breakDn: '跌破支撐', bounceUp: '碰到支撐' }[p.id]} ${px(p.lv)}，${NAME[p.id]}</h3>
      ${p.rr == null ? `<p>${p.target == null ? `對面沒有${up ? '壓力' : '支撐'}可以當目標，這次不做。` : '停損和目標的距離不划算，這次不做。'}</p>` : `<div class="sn-px"><div><span>進場約</span><b class="num">${px(E)}</b></div><div><span>停損</span><b class="num">${px(S)}</b></div><div><span>目標</span><b class="num">${px(T)}</b></div></div>
      <dl class="sn-dl"><dt>等什麼</dt><dd>${H ? '條件剛成立，價格沒跑遠才進。' : br ? `${t}收盤${a} ${px(p.entry)}` : `碰到 ${px(p.lv)} 後，3 根內收盤${a} ${px(p.entry)}`}</dd>
      ${br ? '' : `<dt>取消</dt><dd>${t}收盤${up ? '低於' : '高於'} ${px(p.cancel)}</dd><dt>停損</dt><dd>如果${up ? '殺更低' : '衝更高'}才收回，停損放那個${up ? '低點下面' : '高點上面'}一點</dd>`}
      <dt>盈虧比</dt><dd>${(H?.rr ?? p.rr).toFixed(1)} 倍</dd>`}
      ${p.rr == null ? '<dl class="sn-dl">' : ''}<dt>過去</dt><dd>比特幣在 200 均線${w ? '下' : '上'}時，100 次約贏 ${p.h[1]} 次，平均 ${rTxt(p.h[0])}${p.h[0] <= 0 ? '，照做是虧的' : ''}</dd>
      ${past ? `<dt>這個幣</dt><dd>最近幾次：${past}</dd>` : ''}${both ? `<dt>先到哪</dt><dd>先碰壓力 ${px(L.R)} 約 ${f}%，先碰支撐 ${px(L.S)} 約 ${100 - f}%</dd>` : ''}</dl>`;
  }

  function chart(d, n, L, p, now) {
    const W = Math.max(300, q('#sn-cv').clientWidth || 340), H = Math.round(Math.min(460, Math.max(300, W * .62))), ax = 58, step = W < 600 ? 3.2 : 6, x0 = Math.round((W - ax) * .66), xe = W - ax - 8, m = Math.min(n, Math.floor(x0 / step)), s = n - m;
    const X = (i) => x0 - (n - i - .5) * step, see = d.B.slice(s, n), fut = d.B.slice(n, n + Math.floor((xe - x0) / step)), near = (v) => v != null && Math.abs(v - now) < 10 * L.a;
    const lv = [...(p && p.rr != null ? [p.lv, p.entry, p.stop, p.target] : []), ...[L.R, L.S].filter(near), now];
    let lo = Math.min(...see.map((b) => b[3]), ...fut.map((b) => b[3]), ...lv), hi = Math.max(...see.map((b) => b[2]), ...fut.map((b) => b[2]), ...lv); const g = (hi - lo) * .05; lo -= g; hi += g;
    const Y = (v) => (1 - (v - lo) / (hi - lo)) * (H - 4) + 2, f = (v) => v.toFixed(1), tags = [];
    const line = (x1, x2, v, col, dash = '', wd = 1) => `<line x1="${f(x1)}" x2="${f(x2)}" y1="${f(Y(v))}" y2="${f(Y(v))}" stroke="${col}" stroke-width="${wd}"${dash && ` stroke-dasharray="${dash}"`}/>`;
    const cs = (a, i0) => a.map((b, k) => { const x = X(i0 + k), c = `var(--${b[4] >= b[1] ? 'up' : 'down'})`; return `<path d="M${f(x)} ${f(Y(b[2]))}V${f(Y(b[3]))}" stroke="${c}"/><rect x="${f(x - step * .36)}" y="${f(Y(Math.max(b[1], b[4])))}" width="${f(step * .72)}" height="${f(Math.max(1, Math.abs(Y(b[1]) - Y(b[4]))))}" fill="${c}"/>`; }).join('');
    let o = '';
    if (st.smc) {
      const z = smc(d.B, n), pick = (a, key) => [a.filter((v) => key(v) > now).sort((u, v) => key(u) - key(v))[0], a.filter((v) => key(v) <= now).sort((u, v) => key(v) - key(u))[0]].filter(Boolean);
      for (const k of ['OB', 'FVG']) for (const v of pick(z.zones.filter((v) => v.k === k), (v) => (v.lo + v.hi) / 2)) if (v.hi > lo && v.lo < hi) { const xa = Math.max(0, X(v.i)), col = k === 'OB' ? 'var(--sn-ob)' : 'var(--sn-fv)'; o += `<rect x="${f(xa)}" y="${f(Y(v.hi))}" width="${f(x0 - xa)}" height="${f(Math.max(2, Y(v.lo) - Y(v.hi)))}" fill="${col}" fill-opacity=".2" stroke="${col}" stroke-opacity=".7"/>`; }
      for (const v of pick(z.liq.filter((v) => v.p !== L.R && v.p !== L.S), (v) => v.p)) if (v.p > lo && v.p < hi) o += line(Math.max(0, X(v.i)), x0, v.p, 'var(--sn-lq)', '2 4', 1.4);
      for (const v of z.marks.slice(-3)) if (X(v.i1) > 30) { const xa = Math.max(0, X(v.i0)), xb = X(v.i1), c = `var(--${v.up ? 'up' : 'down'})`; o += line(xa, xb, v.p, c) + `<text x="${f(Math.min(xb, x0 - 4))}" y="${f(Y(v.p) + (v.up ? -4 : 12))}" text-anchor="end" fill="${c}">${v.k}</text>`; }
    }
    for (const [v, t] of [[L.R, '壓力'], [L.S, '支撐']]) if (v != null && v > lo && v < hi) { o += line(0, W - ax, v, 'var(--fg)', '', 1.2) + `<text x="4" y="${f(Y(v) + (t === '壓力' ? -4 : 13))}" fill="var(--fg)" font-weight="700">${t}</text>`; tags.push([v, 'var(--fg)', 'var(--bg)']); }
    o += cs(see, s) + (fut.length ? `<g opacity=".45">${cs(fut, n)}</g>` : '');
    tags.push([now, 'var(--muted)', 'var(--bg)']);
    if (p && p.rr != null) {
      const c = `var(--${p.d > 0 ? 'up' : 'down'})`, E = p.entry, k = p.d * L.a, pts = p.hot ? [now, p.target] : p.id.startsWith('break') ? [now, E + .5 * k, p.lv + .05 * k, p.target] : [now, p.lv, E, E - .3 * k, p.target], at = (i) => x0 + (xe - x0) * (i / (pts.length - 1)), xy = pts.map((v, i) => [at(i), Y(v)]);
      o += line(x0, xe, E, 'var(--accent)', '5 4', 1.4) + line(x0, xe, p.stop, 'var(--sn-st)', '5 4', 1.4) + line(x0, xe, p.target, c, '5 4', 1.4);
      const [u, v] = xy.slice(-2), r = Math.atan2(v[1] - u[1], v[0] - u[0]), wing = [2.6, -2.6].map((q) => `${f(v[0] + 11 * Math.cos(r + q))} ${f(v[1] + 11 * Math.sin(r + q))}`);
      o += `<path d="M${xy.map((z) => z.map(f).join(' ')).join('L')}" fill="none" stroke="${c}" stroke-width="2.6" stroke-linejoin="round"/><path d="M${f(v[0])} ${f(v[1])}L${wing.join('L')}Z" fill="${c}"/><circle cx="${x0}" cy="${f(Y(now))}" r="4" fill="var(--fg)"/>`;
      tags.push([E, 'var(--accent)', 'var(--accent-ink)'], [p.stop, 'var(--sn-st)', '#fff'], [p.target, c, 'var(--bg)']);
    }
    const uniq = tags.reverse().filter((t, i) => tags.findIndex((u) => u[0] === t[0]) === i).sort((a, b) => b[0] - a[0]); let last = -99; const T = uniq.map((t) => { last = Math.max(Y(t[0]) - 8, last + 17, 0); return [last, ...t]; }), over = T.length ? T.at(-1)[0] + 17 - H : 0;
    if (over > 0) for (let i = T.length - 1, lim = H - 17; i >= 0; i--, lim -= 17) T[i][0] = Math.min(T[i][0], lim);
    o += T.map(([y, v, bg, fg]) => `<rect x="${W - ax + 1}" y="${f(y)}" width="${ax - 1}" height="16" rx="2" fill="${bg}"/><text x="${W - 4}" y="${f(y + 12)}" text-anchor="end" fill="${fg}" class="num">${px(v)}</text>`).join('');
    return `<svg class="sn-svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(d.sym)} ${TF[d.tf]}走勢與推演路徑">${o}</svg>`;
  }

  const go = (o) => { Object.assign(st, o); shell(); if (st.d && (st.d.sym !== st.sym || st.d.tf !== st.tf)) { st.d = null; shell(); } load(); };
  el.addEventListener('submit', (e) => { e.preventDefault(); const s = norm(q('#sn-q').value.trim()) || st.sym; if (!/^[A-Z0-9]{1,24}$/.test(s)) { q('#sn-msg').textContent = '幣名只能用英文和數字'; q('#sn-msg').className = 'status err'; return; } go({ sym: s }); });
  el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const { s, tf, p } = b.dataset; if (s) go({ sym: s }); else if (tf) go({ tf }); else if (p) { st.sel = p; view(); } else if (b.id === 'sn-smc') { st.smc = !st.smc; b.setAttribute('aria-pressed', String(st.smc)); save(); view(); } });
  el.addEventListener('input', (e) => { if (e.target.id === 'sn-b') { st.back = +e.target.value; st.sel = null; view(); } });
  window.addEventListener('resize', () => { if (!el.hidden && st.d) view(); });
  return { open() { if (!el.firstChild) shell(); if (st.busy) return; if (Date.now() - st.at > 6e4 && !st.back) load(); else if (st.d) view(); }, load };
}
