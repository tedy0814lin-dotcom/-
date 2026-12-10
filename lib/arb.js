// 資金費率套利：現貨買入＋永續做空，收多方付的費率。純計算，方便測試。
// shortcut: 假設每 8 小時結算一次（每天 3 次）；少數合約是 1／4 小時，年化會高估或低估，上線後再補結算週期。
export const COST = 0.30; // 現貨＋永續各開平一次、含滑價，約 0.30%（單邊 0.075%）
export function arbRows(prem, tick, top = 25) {
  const vol = new Map(tick.map((t) => [t.symbol, +t.quoteVolume]));
  return prem.filter((p) => vol.has(p.symbol) && Number.isFinite(+p.lastFundingRate))
    .map((p) => { const f = +p.lastFundingRate * 100; return { sym: p.symbol, funding: f, annual: f * 3 * 365, vol: vol.get(p.symbol), be: f > 0 ? COST / (f * 3) : null }; })
    .sort((a, b) => b.vol - a.vol).slice(0, top).sort((a, b) => b.annual - a.annual);
}
