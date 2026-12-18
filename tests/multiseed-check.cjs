/* 多种子核验：大陆分块、城邦数量、首府与间距、河网与气候带。
 * 此处复核 v9 的历史指标。新版按各自生成设计单独验收。
 * 用法：node tests/multiseed-check.cjs [种子个数]
 * 只依赖 world-*.js，不需要 DOM，可直接复用于 G4/G5 的回归对比。 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

const root = path.resolve(__dirname, '..');
const source = ['world-terrain.js', 'world-hydrology.js', 'name-styles.js', 'world-model.js']
  .map((name) => fs.readFileSync(path.join(root, name), 'utf8')).join('\n');
const sandbox = { crypto: webcrypto };
new Function('self', source)(sandbox);
const W = sandbox.CartographerWorld;

const ALL_SEEDS = [20261202, 20261123, 1, 7, 42, 1234, 20261203, 88888, 314159, 777, 20250101, 65535];
const count = Math.max(1, Math.min(ALL_SEEDS.length, Number(process.argv[2]) || 8));
const seeds = ALL_SEEDS.slice(0, count);

const BASE = {
  generatorVersion: 9, worldName: '复核', terrainType: 'continents',
  seaLevel: 0.52, variation: 0.5, temperature: 0.5, rainfall: 0.55,
  biomeMode: 'climate', autoRivers: true, climateBelt: 'temperate'
};
/* 小档的口径与中/大档不同：小档本就该是「1 片主大陆 + 少量附属岛」，
   所以主陆占比可以接近 100%（测试里 0.97 的上限只是固定种子的实现细节），
   用「主陆 ≥50%、且没有第二块 ≥35% 的并列大陆」来判定更贴切。 */
const TIERS = [
  /* v6 补了单中心大陆场，小档主陆实测 96–100%，阈值从 0.5 收紧到 0.9 */
  { id: 'small', expectedBlocks: 1, share: 0.9, maxSecond: 0.35, maxShare: 100, range: [11, 15], capitals: 1 },
  { id: 'medium', expectedBlocks: 2, share: 0.35, maxShare: 65, range: [24, 31], capitals: 2 },
  { id: 'large', expectedBlocks: 4, share: 0.15, maxShare: 55, range: [46, 56], capitals: 4 }
];

/* 连通陆地分块，与 workshop.test.cjs 的 landBlocks 口径一致 */
function landBlocks(model) {
  const { GW, GH } = model.metrics;
  const water = model.waterType;
  const seen = new Uint8Array(GW * GH);
  const blocks = [];
  for (let start = 0; start < seen.length; start++) {
    if (seen[start] || water[start] !== 0) continue;
    const queue = [start];
    let head = 0;
    let size = 0;
    let perim = 0;
    let minX = GW, maxX = 0, minY = GH, maxY = 0;
    seen[start] = 1;
    while (head < queue.length) {
      const cell = queue[head++];
      size++;
      const x = cell % GW;
      const y = (cell / GW) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const next = [
        x > 0 ? cell - 1 : -1, x < GW - 1 ? cell + 1 : -1,
        y > 0 ? cell - GW : -1, y < GH - 1 ? cell + GW : -1
      ];
      for (const n of next) {
        if (n < 0 || water[n] !== 0) perim++;
        else if (!seen[n]) { seen[n] = 1; queue.push(n); }
      }
    }
    blocks.push({
      area: size,
      compact: perim / (2 * Math.sqrt(Math.PI * size)),
      aspect: (maxX - minX) / Math.max(1, maxY - minY)
    });
  }
  blocks.sort((a, b) => b.area - a.area);
  return {
    sizes: blocks.map((b) => b.area),
    land: blocks.reduce((a, b) => a + b.area, 0),
    blocks: blocks
  };
}

function minCityDistance(model) {
  const { GW } = model.metrics;
  const cities = model.cities;
  let min = Infinity;
  for (let i = 0; i < cities.length; i++) {
    for (let j = i + 1; j < cities.length; j++) {
      const dx = (cities[i].cell % GW) - (cities[j].cell % GW);
      const dy = ((cities[i].cell / GW) | 0) - ((cities[j].cell / GW) | 0);
      min = Math.min(min, Math.hypot(dx, dy));
    }
  }
  return min === Infinity ? 0 : min;
}

/* 中/大图十字切海后的中心—外侧水深差；小图中心常是陆地，不做判定 */
function trenchGap(model) {
  const { GW, GH } = model.metrics;
  let center = 0, centerN = 0, off = 0, offN = 0;
  for (let y = 0; y < GH; y++) {
    if (Math.abs(y - GH / 2) < GH * 0.12) continue;
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      if (model.waterType[i] === 0) continue;
      const dx = Math.abs(x - GW / 2);
      if (dx < 2) { center += model.elev[i]; centerN++; }
      else if (dx > GW * 0.08 && dx < GW * 0.12) { off += model.elev[i]; offN++; }
    }
  }
  if (!centerN || !offN) return 0;
  return Math.abs(center / centerN - off / offN);
}

const problems = [];
const rows = [];
for (const tier of TIERS) {
  for (const seed of seeds) {
    const t0 = Date.now();
    const model = W.buildWorld({ ...BASE, seed, canvas: tier.id });
    const ms = Date.now() - t0;
    const blocks = landBlocks(model);
    const big = blocks.sizes.filter((n) => n / blocks.land >= tier.share);
    const maxShare = Math.round((blocks.sizes[0] / blocks.land) * 100);
    const secondShare = Math.round(((blocks.sizes[1] || 0) / blocks.land) * 100);
    const top3 = blocks.sizes.slice(0, 3).map((n) => Math.round((n / blocks.land) * 100) + '%').join('/');
    const cities = model.cities;
    const rivers = model.rivers.length;
    const named = (model.riverNames || []).length;
    let landCells = 0;
    let plateauCells = 0;
    const tones = {};
    for (let i = 0; i < model.elev.length; i++) {
      if (model.waterType[i] !== 0) continue;
      landCells++;
      if (model.plateauMask[i]) plateauCells++;
      const tone = W.terrainToneAt(model, i);
      tones[tone] = (tones[tone] || 0) + 1;
    }
    const share = (key) => (tones[key] || 0) / landCells;
    const snow = share('snow');
    const mountain = share('mountain') + share('peak');
    const hill = share('hill');
    const desert = share('desert');
    const plateau = plateauCells / landCells;
    const budget = Math.max(2, Math.min(12, Math.round((model.landFraction || 0) * model.metrics.GW * model.metrics.GH / 22000)));
    const eligible = (model.riverNetworks || []).filter((net) => net.maxOrder >= 3 && net.outletType !== 'edge').length;
    const gap = trenchGap(model);
    const aspects = blocks.blocks.slice(0, 4).map((b) => b.aspect);
    const aspectSpread = aspects.length ? Math.max(...aspects) - Math.min(...aspects) : 0;
    let tMin = 1;
    let tMax = 0;
    for (let i = 0; i < model.temp.length; i++) {
      if (model.temp[i] < tMin) tMin = model.temp[i];
      if (model.temp[i] > tMax) tMax = model.temp[i];
    }
    const tempRange = tMin.toFixed(2) + '-' + tMax.toFixed(2);
    const capitals = cities.filter((c) => c.tier === 2).length;
    const coastal = cities.filter((c) => c.coastal).length;
    const occupied = new Set(cities.map((c) => c.continent)).size;
    const dMin = Math.round(minCityDistance(model) * 10) / 10;

    const issues = [];
    if (big.length !== tier.expectedBlocks) issues.push(`大块 ${big.length}/${tier.expectedBlocks}`);
    if (maxShare > tier.maxShare) issues.push(`最大陆 ${maxShare}%`);
    if (tier.maxSecond !== undefined && secondShare >= tier.maxSecond * 100) {
      issues.push(`并列次大陆 ${secondShare}%`);
    }
    if (cities.length < tier.range[0] || cities.length > tier.range[1]) {
      issues.push(`城邦 ${cities.length} 越界 ${tier.range.join('-')}`);
    }
    if (capitals !== tier.capitals) issues.push(`首府 ${capitals}/${tier.capitals}`);
    if (occupied < tier.expectedBlocks) issues.push(`有城大陆 ${occupied}/${tier.expectedBlocks}`);
    if (dMin < 5) issues.push(`最近城距 ${dMin}`);
    if (!rivers) issues.push('默认开启的自动河流未生成');
    if (!named) issues.push('大河未命名');
    if (!model.riverProximity) issues.push('河谷距离场缺失');
    if (tMax > 0.85) issues.push(`温带温度越界 ${tempRange}`);
    if (snow > 0.09) issues.push(`雪原 ${(snow * 100).toFixed(1)}%`);
    if (mountain + snow > 0.16) issues.push(`山地+雪原 ${((mountain + snow) * 100).toFixed(1)}%`);
    if (hill > 0.24) issues.push(`丘陵 ${(hill * 100).toFixed(1)}%`);
    if (desert < 0.02 || desert > 0.22) issues.push(`荒漠 ${(desert * 100).toFixed(1)}%`);
    if (plateau > 0.28) issues.push(`高原 ${(plateau * 100).toFixed(1)}%`);
    if (model.riverDensity < 0.034 || model.riverDensity > 0.036) {
      issues.push(`河格 ${(model.riverDensity * 100).toFixed(2)}%`);
    }
    if (named !== Math.min(budget, eligible)) {
      issues.push(`命名 ${named}/${budget} 合格 ${eligible}`);
    }
    if (tier.id !== 'small' && gap > 0.35) issues.push(`峡差 ${gap.toFixed(2)}`);
    if (tier.id === 'large' && aspectSpread < 0.10) issues.push(`长宽比趋同 ${aspectSpread.toFixed(2)}`);
    if (blocks.blocks[0] && blocks.blocks[0].compact < 1.2) issues.push('大陆过于接近圆形');
    if (issues.length) problems.push({ tier: tier.id, seed, issues });

    rows.push([
      tier.id.padEnd(6),       String(seed).padEnd(9), String(big.length).padEnd(4),
      top3.padEnd(12), String(cities.length).padEnd(5), String(capitals).padEnd(4),
      String(rivers).padEnd(5), (named + '/' + budget).padEnd(7), tempRange.padEnd(10),
      (coastal + '/' + cities.length).padEnd(8), String(occupied).padEnd(6),
      String(dMin).padEnd(6),
      [snow, desert, hill, plateau].map((v) => (v * 100).toFixed(1)).join('/').padEnd(19),
      (model.riverDensity * 100).toFixed(2).padEnd(6),
      gap.toFixed(2).padEnd(5), aspectSpread.toFixed(2).padEnd(5),
      (ms + 'ms').padEnd(7), issues.join('；') || 'OK'
    ].join(' '));
  }
}

const header = [
  '档位'.padEnd(6), '种子'.padEnd(9), '大块'.padEnd(4), '前三陆块'.padEnd(12),
  '城邦'.padEnd(5), '首府'.padEnd(4), '河网'.padEnd(5), '命名'.padEnd(7), '温度'.padEnd(10),
  '沿海'.padEnd(8), '有城大陆'.padEnd(6),
  '近距'.padEnd(6), '雪/荒/丘/原'.padEnd(19), '河格%'.padEnd(6),
  '峡差'.padEnd(5), '长宽差'.padEnd(5), '耗时'.padEnd(7), '结论'
].join(' ');
console.log(header);
console.log('-'.repeat(header.length + 12));
console.log(rows.join('\n'));
console.log('\n合计 ' + rows.length + ' 次生成，问题 ' + problems.length + ' 项');
if (problems.length) {
  for (const p of problems) console.log('  ! ' + p.tier + ' / ' + p.seed + '：' + p.issues.join('；'));
  process.exitCode = 1;
} else {
  console.log('PASS：三档在所有种子下均满足大陆分块、城邦区间与首府、每大陆有城、蓝噪声间距、温带温度带、河先于城，以及雪原/荒漠/丘陵/高原、河格覆盖、命名名额、海峡水深与大陆长宽比验收。');
}
