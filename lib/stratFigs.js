// 策略原理示意圖（純教學示意，不是真實行情）。顏色走 style.css 的 .fg-* 類別，亮暗色主題都能用。
// 每支蠟燭 [開, 收, 高, 低]，座標是畫面 y（越小越高）。
const AMD = [
  [140, 128, 124, 146], [128, 155, 124, 160], [155, 134, 130, 162], [134, 158, 128, 163], [158, 140, 135, 164], [140, 152, 132, 158], // 累積（箱體 120～165）
  [152, 160, 148, 205],                                                                                                                  // 操縱：刺破下緣掃針，收回箱內
  [160, 92, 88, 164], [92, 84, 78, 118],                                                                                                  // 位移長陽＋留下 FVG（118～148）
  [84, 100, 80, 108], [100, 128, 98, 136],                                                                                                // 回測並填補 FVG
  [128, 108, 104, 132], [108, 78, 72, 112], [78, 52, 46, 82], [52, 62, 34, 68], [62, 48, 40, 66], [48, 70, 42, 74],                        // 派發：拉升、高位上影線、轉弱
];
const X0 = 18, DX = 19, BW = 10, xs = (i) => X0 + i * DX;
const f = (n) => +n.toFixed(1);
const dot = (n, x, y) => `<g class="fg-pin"><circle cx="${x}" cy="${y}" r="9"/><text x="${x}" y="${y + 4}" text-anchor="middle">${n}</text></g>`;

export function amdFig() {
  const candles = AMD.map(([o, c, h, l], i) => {
    const x = xs(i), up = c <= o, top = Math.min(o, c), bh = Math.max(1.5, Math.abs(o - c));
    return `<g class="${up ? 'fg-u' : 'fg-d'}"><line x1="${x}" x2="${x}" y1="${h}" y2="${l}"/><rect x="${x - BW / 2}" y="${f(top)}" width="${BW}" height="${f(bh)}"/></g>`;
  }).join('');
  const bx0 = xs(0) - 12, bx1 = xs(6) + 12;
  return `<svg viewBox="0 0 360 236" class="fg" role="img" aria-label="AMD 操縱模型示意圖：累積、操縱、位移留下 FVG、回填、派發">
    <rect class="fg-box" x="${bx0}" y="120" width="${bx1 - bx0}" height="45" rx="3"/>
    <line class="fg-edge" x1="${bx0}" x2="${xs(11) + 12}" y1="165" y2="165"/><line class="fg-edge" x1="${bx0}" x2="${xs(8) + 12}" y1="120" y2="120"/>
    <rect class="fg-fvg" x="${xs(6)}" y="118" width="${xs(11) - xs(6) + 8}" height="30" rx="2"/>
    <line class="fg-stop" x1="${xs(5)}" x2="${xs(10)}" y1="210" y2="210"/>
    ${candles}
    <text class="fg-lb" x="${xs(5) + 6}" y="224">止損：掃針低點下方</text>
    <text class="fg-lb fg-lb-box" x="${bx0 + 2}" y="114">箱體（水平）</text>
    <text class="fg-lb fg-lb-fvg" x="${xs(9) + 4}" y="164">FVG 缺口</text>
    ${dot(1, xs(5) + 2, 102)}${dot(2, xs(6) - 20, 196)}${dot(3, xs(8) + 24, 66)}${dot(4, xs(11) + 8, 184)}${dot(5, xs(15) + 2, 22)}
  </svg>`;
}

export const FIGS = { amd: amdFig };
