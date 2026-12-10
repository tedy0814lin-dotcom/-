// 資金費率套利頁：現貨買入＋永續做空，收多方付的費率（市場中性）。資料來自 /api/arb（成交額前 25 名）。
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export function createArbTab({ api, el }) {
  const st = { loading: false, error: '', data: null };
  async function load() {
    if (st.loading) return;
    st.loading = true; st.error = ''; render();
    try { st.data = await api('/api/arb'); } catch (e) { st.error = `更新失敗：${e.message}`; } finally { st.loading = false; render(); }
  }
  function render() {
    if (!el.isConnected) return;
    const d = st.data;
    const rows = d ? d.rows.map((r) => `<tr><td><b>${esc(r.sym.replace(/USDT$/, ''))}</b></td><td class="n num">${r.funding.toFixed(4)}%</td>
      <td class="n num" style="color:var(${r.annual >= 10 ? '--up,#2ea043' : r.annual < 0 ? '--down,#e5484d' : '--muted,#888'})">${r.annual.toFixed(1)}%</td>
      <td class="n num">${r.be == null ? '—' : r.be.toFixed(1) + ' 天'}</td><td class="n num">${(r.vol / 1e8).toFixed(1)} 億</td></tr>`).join('') : '';
    el.innerHTML = `<div class="toolbar"><div class="status" style="width:auto;flex:1">${d ? `更新 ${esc(d.asOf.slice(0, 16).replace('T', ' '))} UTC・BingX 成交額前 25 名` : '資金費率套利（觀察用）'}</div>
      <button class="refresh" id="ar-refresh" type="button" ${st.loading ? 'disabled' : ''}>${st.loading ? '更新中…' : '重新整理'}</button></div>
      ${st.error ? `<div class="status err">${esc(st.error)}</div>` : ''}
      ${d ? `<section class="panel"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>幣</th><th class="n">費率／8h</th><th class="n">年化</th><th class="n">回本</th><th class="n">24h 成交</th></tr></thead><tbody>${rows}</tbody></table></div></section>` : ''}
      <section class="panel"><p class="muted small"><b>做法</b>：現貨買入＋永續等值做空，費率為正時空方收錢、價格漲跌互相抵銷。回本＝開平倉成本約 0.30% 除以每天收到的費率。</p>
      <p class="muted small"><b>我們的回測（2023-01～2026-11）</b>：BTC 平均費率年化 2023 約 8%、2024 約 12%、2025 約 5%、2026 前半約 1%、近 6 個月約 5.5%（ETH 約 3.7%）；收益逐年下降，且 2026 年多次轉負、換倉成本會吃掉大部分。籌碼面方向訊號（持倉量、大戶多空比等）大規模回測全數失敗；費率收益是唯一有來源的籌碼類收益，但目前只有個位數。</p>
      <p class="muted small"><b>風險</b>：年化以每 8 小時結算估算，部分合約結算週期不同；高年化幣常是投機熱門幣，費率隨時翻負、永續端有爆倉風險（需預留保證金）、現貨可能買不到或借不到。尚未回測個別小幣，僅供觀察。</p></section>`;
    el.querySelector('#ar-refresh')?.addEventListener('click', () => load());
  }
  return { load, render, get loaded() { return !!st.data; }, get loading() { return st.loading; } };
}
