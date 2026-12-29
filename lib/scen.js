// 推演（純函式，瀏覽器、測試、回測共用）：不猜方向，只列「如果…就…」。K 線 [開盤時間, 開, 高, 低, 收]，只放已收盤的。
// 規則來源：SMC 內外部結構、ICT 的 FVG 失效（IFVG）、CRT、裸 K；共同點是「影線不算，收盤才算」。
export const MS = { '1h': 36e5, '4h': 144e5, '1d': 864e5 }, OUT = 50, IN = 5; // 外部／內部轉折要後面幾根確認

export const isTw = (s) => s === 'TWII' || /^\d{4,6}[A-Z]?$/.test(s); // TWII＝加權指數
export const endOf = (t, tf, tw) => (tw ? Math.min(t + MS[tf], Math.floor(t / 864e5) * 864e5 + 198e5) : t + MS[tf]); // 台股 13:30（UTC 5:30）收盤

export function ema(B, n) { let e = B[0][4]; return B.map((b) => (e += (2 / (n + 1)) * (b[4] - e))); }

// 結構：轉折＝比後面 k 根都高（低），高低交替；收盤越過最近一個還沒被越過的轉折＝BOS，換方向＝CHoCH。
// 每根輸出 {tr 方向, H/L 最近轉折（x＝已被越過）, top/bot 那個轉折之後的最高／最低}
export function track(B, k) {
  let leg = null, tr = 0, H = null, L = null, top = null, bot = null; const s = [], marks = [];
  for (let i = 0; i < B.length; i++) {
    const b = B[i], j = i - k;
    if (top && b[2] >= top.p) top = { i, p: b[2] };
    if (bot && b[3] <= bot.p) bot = { i, p: b[3] };
    if (j >= 0) {
      let mh = -Infinity, ml = Infinity; for (let z = j + 1; z <= i; z++) { mh = Math.max(mh, B[z][2]); ml = Math.min(ml, B[z][3]); }
      const h = B[j][2] > mh, l = B[j][3] < ml, n = h === l ? leg : h ? 0 : 1;
      if (n !== leg) { if (n === 0) { H = { i: j, p: B[j][2] }; top = H; } else { L = { i: j, p: B[j][3] }; bot = L; } leg = n; }
    }
    if (H && !H.x && b[4] > H.p) { marks.push({ k: tr < 0 ? 'CHoCH' : 'BOS', up: true, i0: H.i, i1: i, p: H.p }); H = { ...H, x: 1 }; tr = 1; }
    if (L && !L.x && b[4] < L.p) { marks.push({ k: tr > 0 ? 'CHoCH' : 'BOS', up: false, i0: L.i, i1: i, p: L.p }); L = { ...L, x: 1 }; tr = -1; }
    s.push({ tr, H, L, top, bot });
  }
  return { s, marks };
}

// 跑完整段：snap[i]＝第 i 根收盤後看到的樣子。dn／up＝下面和上面最近的一關（FVG、訂單塊；都沒有就用內部高低點）
export function run(B) {
  const X = track(B, OUT), N = track(B, IN), snap = []; let a = B[0][2] - B[0][3], Z = [], m = 0;
  for (let i = 0; i < B.length; i++) {
    const b = B[i], p = B[i - 1] || b, c = b[4]; a += (Math.max(b[2], p[4]) - Math.min(b[3], p[4]) - a) / 14;
    // 收盤穿過＝失效，支撐變壓力（IFVG、Breaker）；換過又被穿過就作廢
    Z = Z.flatMap((z) => (z.up ? c >= z.lo : c <= z.hi) ? (i - z.i > 400 ? [] : [z]) : z.old ? [] : [{ ...z, up: !z.up, old: true }]);
    if (i > 1) { const w = B[i - 2]; if (b[3] - w[2] > .25 * a) Z.push({ k: 'FVG', up: true, i: i - 1, lo: w[2], hi: b[3] }); else if (w[3] - b[2] > .25 * a) Z.push({ k: 'FVG', up: false, i: i - 1, lo: b[2], hi: w[3] }); }
    for (; m < N.marks.length && N.marks[m].i1 <= i; m++) { // 訂單塊＝突破那段起漲（跌）前最後一根反向 K
      const { up, i0 } = N.marks[m]; let e = i0; for (let z = i0; z < i; z++) if (up ? B[z][3] < B[e][3] : B[z][2] > B[e][2]) e = z;
      for (let z = e; z > e - 8 && z >= 0; z--) if (up ? B[z][4] < B[z][1] : B[z][4] > B[z][1]) { const g = B[z][2] - B[z][3]; if (g > .25 * a && g < 2.5 * a && (up ? c > B[z][2] : c < B[z][3])) Z.push({ k: 'OB', up, i: z, lo: B[z][3], hi: B[z][2] }); break; }
    }
    const I = N.s[i], D = Z.filter((z) => z.up).sort((u, v) => v.hi - u.hi)[0], U = Z.filter((z) => !z.up).sort((u, v) => u.lo - v.lo)[0];
    snap.push({ i, a, E: X.s[i], I, Z, dn: D || (I.bot && { k: '低點', up: true, i: I.bot.i, lo: I.bot.p, hi: I.bot.p + .5 * a }), up: U || (I.top && { k: '高點', up: false, i: I.top.i, lo: I.top.p - .5 * a, hi: I.top.p }) });
  }
  return { snap, ext: X.marks, int: N.marks };
}

// 做空＝價格取負再照做多的規則算，規則只寫一份
const zoneOf = (z, d) => (d > 0 ? { ...z } : { ...z, lo: -z.hi, hi: -z.lo });
const lvl = (s, d) => { const h = d > 0 ? s.I.H : s.I.L, t = d > 0 ? s.I.top : s.I.bot; return d * (h && !h.x ? h.p : t.p); }; // 內部要站上的高點

// 往 d 方向走的劇本：依序要過的關。每關 {id, p 要收盤越過的價, z 區域, trade:{entry, stop, t:[{p, rr 幾倍}]}}
export function story(s, d) {
  if (!s.E.top || !s.E.bot || !s.I.top || !s.I.bot || !s.dn || !s.up) return null;
  const base = zoneOf(d > 0 ? s.dn : s.up, d), cap = zoneOf(d > 0 ? s.up : s.dn, d), ext = d * (d > 0 ? s.E.top.p : s.E.bot.p), K = lvl(s, d), g = .25 * s.a, out = [];
  const mk = (entry, stop, ts) => { const r = entry - stop, t = ts.filter((v) => v > entry); return r / Math.abs(entry) < .002 || !t.length ? null : { entry: entry * d, stop: stop * d, t: t.map((v) => ({ p: v * d, rr: (v - entry) / r })) }; };
  const up = [cap.lo, ext].sort((u, v) => u - v);
  out.push({ id: 'hold', p: base.lo * d, z: d > 0 ? s.dn : s.up, trade: mk(base.hi, base.lo - g, up) });
  const mid = []; if (K < ext && K > base.hi) mid.push({ id: 'int', v: K, p: K * d, flip: s.I.tr !== d });
  if (cap.hi < ext && cap.hi > base.hi) mid.push({ id: 'cap', v: cap.hi, p: cap.hi * d, z: d > 0 ? s.up : s.dn, trade: mk(cap.hi, cap.lo - g, [ext]) });
  out.push(...mid.sort((u, v) => u.v - v.v), { id: 'ext', p: ext * d, flip: s.E.tr !== d });
  return out;
}

// 劇本之後真的怎麼走：依時間列出過了哪些關；到外部高低點就停
export function after(B, s, max = 100) {
  const out = [], seen = new Set(), add = (i, id, d) => { if (!seen.has(id + d)) { seen.add(id + d); out.push({ n: i - s.i, id, d }); } }, t = {};
  for (let i = s.i + 1; i < B.length && i <= s.i + max; i++) for (const d of [1, -1]) {
    const lo = d > 0 ? B[i][3] : -B[i][2], hi = d > 0 ? B[i][2] : -B[i][3], c = B[i][4] * d, z = zoneOf(d > 0 ? s.dn : s.up, d), ext = d * (d > 0 ? s.E.top.p : s.E.bot.p);
    if (lo <= z.hi && t[d] !== 2) t[d] = 1;
    if (c < z.lo) { add(i, 'fail', d); t[d] = 2; } else if (t[d] === 1 && c > z.hi) add(i, 'hold', d);
    if (c > lvl(s, d)) add(i, 'int', d);
    if (c > ext) { add(i, 'ext', d); return out; } if (hi > ext) add(i, 'sweep', d);
  }
  return out;
}

// 剛收的這根：裸 K 與 CRT。兩邊都給條件，不下結論
export function lastBar(B, n) {
  const [, o, h, l, c] = B[n - 1], [, po, ph, pl, pc] = B[n - 2], r = h - l, out = []; if (!(r > 0)) return out;
  if (h <= ph && l >= pl) out.push({ k: 'inside', hi: ph, lo: pl });
  if (l < pl && h <= ph && c > pl) out.push({ k: 'crt', d: 1, t: ph, x: l }); else if (h > ph && l >= pl && c < ph) out.push({ k: 'crt', d: -1, t: pl, x: h });
  if (Math.min(o, c) - l >= r * 2 / 3) out.push({ k: 'pin', d: 1, e: Math.max(o, c), x: l }); else if (h - Math.max(o, c) >= r * 2 / 3) out.push({ k: 'pin', d: -1, e: Math.min(o, c), x: h });
  if (Math.abs(c - o) > Math.abs(pc - po) && (c - o) * (pc - po) < 0 && Math.max(o, c) >= Math.max(po, pc) && Math.min(o, c) <= Math.min(po, pc)) out.push(c > o ? { k: 'eng', d: 1, e: h, x: l } : { k: 'eng', d: -1, e: l, x: h });
  return out;
}
