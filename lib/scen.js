// 走勢推演（純函式，瀏覽器與測試共用）。K 線格式 [開盤時間, 開, 高, 低, 收]，只放已收盤的。
// 壓力／支撐＝最近還沒被碰到的 3ATR 轉折；四種走法的進出場規則和回測（tpl.mjs，前 50 大加密含下架、扣 0.2%）逐筆一致，改規則就要重跑回測。
export const MS = { '1h': 36e5, '4h': 144e5 };
// 歷史平均 [每次賺賠 R, 勝率 %]：[比特幣在 4H EMA200 上, 在下]
export const HIS = {
  '4h': { breakUp: [[.09, 38], [-.08, 31]], rejectDn: [[-.17, 20], [.16, 32]], breakDn: [[.04, 39], [.13, 38]], bounceUp: [[.02, 24], [-.16, 19]] },
  '1h': { breakUp: [[-.07, 35], [-.12, 33]], rejectDn: [[-.18, 20], [-.05, 24]], breakDn: [[.06, 40], [.02, 36]], bounceUp: [[-.14, 23], [-.22, 21]] },
};
const FEE = .002, id = (k, d) => (k === 'break' ? (d > 0 ? 'breakUp' : 'breakDn') : (d > 0 ? 'bounceUp' : 'rejectDn'));
const flip = (b, d) => (d > 0 ? b : [b[0], -b[1], -b[3], -b[2], -b[4]]); // 做空＝價格取負，規則只寫一份

// 進場 E、停損 S、目標 T（d 方向的座標）→ 盈虧比；停損太近太遠或盈虧比不到 1.5 就不做
export function plan(E, S, T) {
  const D = (E - S) / Math.abs(E), rr = (T - E) / (E - S);
  return D > .002 && D < .25 && rr >= 1.5 - 1e-9 && rr <= 15 ? rr : null;
}

// 跑完整段：lv[i]＝第 i 根收盤後的 {R,S,a}；fires＝每次照做的紀錄（r＝扣費後幾 R，還沒結束是 null）
export function run(B, step) {
  const lv = [], fires = [], open = [], HI = [], LO = [];
  let a = B[0][2] - B[0][3], dir = 1, ex = B[0][2], ei = 0;
  const fire = (k, d, i, S, T) => {
    if (i + 1 < B.length && B[i + 1][0] - B[i][0] !== step) return;
    const at = (q) => flip(B[q], d), E = i + 1 < B.length ? at(i + 1)[1] : at(i)[4], tg = T ?? E + 2 * (E - S), rr = plan(E, S, tg);
    if (rr == null) return;
    let x = null, q = i + 1;
    for (; q < B.length && q < i + 301; q++) {
      const y = at(q);
      if (q > i + 1 && y[1] <= S) { x = y[1]; break; }
      if (y[3] <= S) { x = S; break; }
      if (y[2] >= tg) { x = q > i + 1 ? Math.max(y[1], tg) : tg; break; }
    }
    if (x == null && q === i + 301) x = at(q - 1)[4];
    fires.push({ id: id(k, d), i, end: x == null ? null : q, entry: E * d, stop: S * d, target: tg * d, rr, r: x == null ? null : ((x - E) / Math.abs(E) - FEE) / ((E - S) / Math.abs(E)) });
  };
  for (let i = 0; i < B.length; i++) {
    const b = B[i], p = B[i - 1] || b;
    a += (Math.max(b[2], p[4]) - Math.min(b[3], p[4]) - a) / 14;
    const R0 = HI.length ? Math.min(...HI) : null, S0 = LO.length ? Math.max(...LO) : null;
    if (i) for (const d of [1, -1]) {
      const m = flip(b, d), R = d > 0 ? R0 : S0 == null ? null : -S0, S = d > 0 ? S0 : R0 == null ? null : -R0;
      if (S != null && m[3] <= S) open.push({ d, i, S, R, a, m: m[3] });
      if (R != null && m[4] > R + .25 * a) fire('break', d, i, R - a, null);
    }
    for (let z = open.length - 1; z >= 0; z--) {
      const e = open[z], m = flip(b, e.d); e.m = Math.min(e.m, m[3]);
      let end = i - e.i >= 3;
      if (m[4] < e.S - .25 * e.a) end = true;
      else if (m[4] > e.S + .5 * e.a) { if (e.R != null) fire('back', e.d, i, e.m - .25 * a, e.R); end = true; }
      if (end) open.splice(z, 1);
    }
    for (let z = HI.length - 1; z >= 0; z--) if (b[2] >= HI[z]) HI.splice(z, 1);
    for (let z = LO.length - 1; z >= 0; z--) if (b[3] <= LO[z]) LO.splice(z, 1);
    if (i) {
      const s = dir > 0 ? 2 : 3, o = dir > 0 ? 3 : 2; // 現在這段看高點或低點，反轉後改看另一邊
      if ((b[s] - ex) * dir > 0) { ex = b[s]; ei = i; }
      else if ((ex - b[4]) * dir > 3 * a) {
        (dir > 0 ? HI : LO).push(ex); dir = -dir; ex = b[o]; const from = ei + 1; ei = i;
        for (let j = from; j <= i; j++) if ((B[j][o] - ex) * dir > 0) { ex = B[j][o]; ei = j; }
      }
    }
    if (HI.length > 30) HI.shift(); if (LO.length > 30) LO.shift();
    lv.push({ R: HI.length ? Math.min(...HI) : null, S: LO.length ? Math.max(...LO) : null, a });
  }
  return { lv, fires };
}

// 四種走法的價位（第 i 根收盤後看）
export function paths(B, { R, S, a }) {
  const out = [], add = (k, d, L, T) => {
    if (L == null) return;
    const l = L * d, g = k === 'break' ? l + .25 * a : l + .5 * a, st = k === 'break' ? l - a : l - .25 * a, tg = k === 'break' ? g + 2 * (g - st) : T == null ? null : T * d;
    const rr = tg == null ? null : plan(g, st, tg);
    out.push({ id: id(k, d), d, lv: L, entry: g * d, stop: st * d, target: tg == null ? null : tg * d, rr, cancel: k === 'break' ? null : (l - .25 * a) * d });
  };
  add('break', 1, R); add('back', -1, R, S); add('break', -1, S); add('back', 1, S, R);
  return out;
}
// 先碰到壓力的機率：27 萬個位置校正過，幾乎就是看離哪邊近
export const firstUp = (c, R, S) => Math.min(.98, Math.max(.02, .5 + 1.12 * ((c - S) / (R - S) - .5)));

export function ema(B, n) { let e = B[0][4]; return B.map((b) => (e += (2 / (n + 1)) * (b[4] - e))); }

// SMC 標記（只看第 n 根以前）：轉折＝左右各 3 根沒超過；收盤越過才算 BOS／CHoCH；訂單塊＝突破前最後一根反向 K；FVG＝三根 K 的缺口還沒補的部分
export function smc(B, n) {
  let hi = null, lo = null, tr = 0; const marks = [], zones = [], liq = [];
  const cut = (z, b) => { // 被碰掉的部分
    if (z.k === 'OB') return z.up ? b[4] >= z.lo : b[4] <= z.hi;
    if (z.up) z.hi = Math.min(z.hi, b[3]); else z.lo = Math.max(z.lo, b[2]);
    return z.hi > z.lo;
  };
  for (let i = 6; i < n; i++) {
    const j = i - 3, b = B[i]; let ph = true, pl = true;
    for (let k = j - 3; k <= i; k++) { if (B[k][2] > B[j][2]) ph = false; if (B[k][3] < B[j][3]) pl = false; }
    for (let z = zones.length - 1; z >= 0; z--) if (!cut(zones[z], b)) zones.splice(z, 1);
    for (let z = liq.length - 1; z >= 0; z--) if (liq[z].up ? b[2] > liq[z].p : b[3] < liq[z].p) liq.splice(z, 1);
    if (ph) { hi = { i: j, p: B[j][2] }; if (Math.max(...B.slice(j + 1, i + 1).map((x) => x[2])) <= hi.p) liq.push({ up: true, ...hi }); }
    if (pl) { lo = { i: j, p: B[j][3] }; if (Math.min(...B.slice(j + 1, i + 1).map((x) => x[3])) >= lo.p) liq.push({ up: false, ...lo }); }
    for (const up of [true, false]) {
      const v = up ? hi : lo; if (!v || (up ? b[4] <= v.p : b[4] >= v.p)) continue;
      marks.push({ k: tr === (up ? 1 : -1) ? 'BOS' : 'CHoCH', up, i0: v.i, i1: i, p: v.p });
      let m = v.i; for (let z = v.i; z < i; z++) if (up ? B[z][3] < B[m][3] : B[z][2] > B[m][2]) m = z;
      for (let z = m; z > m - 8 && z >= 0; z--) if (up ? B[z][4] < B[z][1] : B[z][4] > B[z][1]) { zones.push({ k: 'OB', up, i: z, lo: B[z][3], hi: B[z][2] }); break; }
      if (up) hi = null; else lo = null; tr = up ? 1 : -1;
    }
    const w = B[i - 2]; if (b[3] > w[2]) zones.push({ k: 'FVG', up: true, i: i - 1, lo: w[2], hi: b[3] }); else if (b[2] < w[3]) zones.push({ k: 'FVG', up: false, i: i - 1, lo: b[2], hi: w[3] });
  }
  return { marks, zones, liq, trend: tr };
}
