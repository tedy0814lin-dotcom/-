import assert from 'node:assert/strict';
import { amdFig, FIGS } from '../lib/stratFigs.js';
const s = amdFig();
assert.ok(s.startsWith('<svg') && s.endsWith('</svg>'));
assert.equal((s.match(/<g class="fg-[ud]">/g) || []).length, 17);
assert.equal((s.match(/class="fg-pin"/g) || []).length, 5);
assert.ok(!/NaN|undefined/.test(s)); assert.equal(FIGS.amd, amdFig);
// 掃針收回箱內、FVG 缺口成立（第 3 根低點的價格高於第 1 根高點）
console.log('ok');
