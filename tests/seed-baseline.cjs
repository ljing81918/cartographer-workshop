'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const engine = ['world-terrain.js', 'world-hydrology.js', 'world-model.js']
  .map((name) => fs.readFileSync(path.join(root, name), 'utf8')).join('\n');
const self = {};
new Function('self', engine)(self);
const world = self.CartographerWorld;
const recipe = {
  generatorVersion: 3, seed: 20261123, worldName: '固定种子基线', terrainType: 'continents', seaLevel: 0.52,
  variation: 0.5, temperature: 0.5, rainfall: 0.55, cityCount: 14, biomeMode: 'climate',
  biomeWeights: world.DEFAULT_BIOME_WEIGHTS, autoRivers: true
};
const shapes = ['continents', 'archipelago', 'pangaea', 'shattered', 'inland', 'twin', 'fjords'];

function quantiles(samples, probabilities) {
  samples.sort((a, b) => a - b);
  return probabilities.map((p) => Number(samples[Math.floor((samples.length - 1) * p)].toFixed(6)));
}

function measure(params) {
  const model = world.runOperation('generate', params);
  const { elev, areaStats } = model;
  const heights = [];
  const slopes = [];
  for (let i = 0; i < elev.length; i++) {
    if (elev[i] <= 0) continue;
    heights.push(elev[i]);
    if (i % world.GW + 1 < world.GW && i + world.GW < elev.length && elev[i + 1] > 0 && elev[i + world.GW] > 0) {
      slopes.push(Math.hypot(elev[i + 1] - elev[i], elev[i + world.GW] - elev[i]));
    }
  }
  const outlets = { ocean: 0, lake: 0, edge: 0, confluence: 0 };
  for (const river of model.rivers) outlets[river.outlet]++;
  const digest = crypto.createHash('sha256');
  for (const field of [elev, model.waterType, model.landClasses]) {
    digest.update(Buffer.from(field.buffer, field.byteOffset, field.byteLength));
  }
  digest.update(JSON.stringify(model.rivers.map((river) => [river.startCell, river.endCell, river.points])));
  return {
    seed: params.seed, terrainType: params.terrainType, variation: params.variation, rainfall: params.rainfall,
    land: areaStats.land, ocean: areaStats.ocean, lake: areaStats.lake, biomes: { ...areaStats.counts },
    elevationP10P50P90: quantiles(heights, [0.1, 0.5, 0.9]),
    slopeP50P90: quantiles(slopes, [0.5, 0.9]), cities: model.cities.length, rivers: model.rivers.length,
    outlets, terrainAndRiversSha256: digest.digest('hex')
  };
}

const mapRecipes = [20261123, 1, 42].flatMap((seed) => shapes.map((terrainType) => ({ ...recipe, seed, terrainType })));
const variants = [{ variation: 0 }, { variation: 1 }, { rainfall: 0.35 }, { rainfall: 0.65 }];
const samples = [...mapRecipes, ...variants.map((change) => ({ ...recipe, ...change }))].map(measure);
const snapshot = { grid: [world.GW, world.GH], recipe: { ...recipe, biomeWeights: { ...recipe.biomeWeights } }, samples };
const file = path.join(__dirname, 'fixtures', 'seed-baseline.json');
if (process.argv.includes('--record')) fs.writeFileSync(file, JSON.stringify(snapshot, null, 2) + '\n');
else assert.deepEqual(snapshot, JSON.parse(fs.readFileSync(file, 'utf8')));
console.log(`${samples.length} fixed-seed recipes ${process.argv.includes('--record') ? 'recorded' : 'verified'}`);
