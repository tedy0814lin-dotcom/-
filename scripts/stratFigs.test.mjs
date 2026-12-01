// 策略原理圖：結構檢查（蠟燭數、標號數、沒有 NaN／undefined）
import assert from 'node:assert/strict';
import { amdFig, csFig, vgFig, fpFig, FIGS } from '../lib/stratFigs.js';
const n = (s, re) => (s.match(re) || []).length, K = /<g class="fg-[ud]">/g, P = /class="fg-pin"/g;
const a = amdFig(); assert.equal(n(a, K), 17 + 19); assert.equal(n(a, P), 5 + 4); assert.equal(n(a, /<svg /g), 2); assert.ok(a.includes('data-fgv="15m" hidden'));
for (const [fn, k, p] of [[csFig, 15, 5], [vgFig, 14, 5], [fpFig, 9, 4]]) { const s = fn(); assert.equal(n(s, K), k); assert.equal(n(s, P), p); }
for (const k of ['amd', 'cs', 'vg', 'fp']) assert.ok(!/NaN|undefined/.test(FIGS[k]()), k);
console.log('stratFigs OK');
