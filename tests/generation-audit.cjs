'use strict';

// Node-only review. Output is a measurement, not a pass/fail verdict.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, webcrypto } = require('node:crypto');
const modules = ['world-terrain.js', 'world-hydrology.js', 'name-styles.js', 'world-model.js'];
const sandbox = { crypto: webcrypto };
new Function('self', modules.map((name) => fs.readFileSync(path.join(__dirname, '..', name), 'utf8')).join('\n'))(sandbox);
const world = sandbox.CartographerWorld;
const { SOURCE_KINDS } = sandbox.CartographerHydrology;
const base = { generatorVersion: 9, worldName: '审查样本', terrainType: 'continents',
  seaLevel: 0.52, variation: 0.5, temperature: 0.5, rainfall: 0.55, climateBelt: 'temperate',
  biomeMode: 'climate', autoRivers: true, seed: 20261202, canvas: 'large' };
const tiers = ['small', 'medium', 'large'];
const seeds = [2, 3, 9, 17, 73, 251, 481, 1024, 4096, 16384, 123456789, 4294967295];

function edges(cell, width, height) {
  const x = cell % width;
  const y = Math.floor(cell / width);
  return [x > 0 ? cell - 1 : -1, x < width - 1 ? cell + 1 : -1,
    y > 0 ? cell - width : -1, y < height - 1 ? cell + width : -1];
}

function measure(worldMap, recipe, group, milliseconds) {
  const { GW: width, GH: height } = worldMap.metrics;
  const land = worldMap.areaStats.land;
  const landPercent = 100 * land / (width * height);
  const major = worldMap.continents.filter((c) => c.area >= 0.06 * land);
  const composition = major.map((c) => ({ land: 100 * c.area / land, cells: 0, rivers: 0, cities: 0, mountains: 0 }));
  const cells = new Set();
  const fakeOcean = [];
  let crossNetwork = 0;
  let nonMeeting = 0;
  let longestStraight = 0;
  let headwaters = 0;
  let nonRainSources = 0;
  for (const river of worldMap.rivers) {
    const cid = worldMap.cellContinent[river.cells[0]];
    const local = composition[cid];
    if (local) local.rivers++;
    let prevDelta = 0;
    let straight = 0;
    river.cells.forEach((cell, i) => {
      cells.add(cell);
      if (local) local.cells++;
      if (i === 0) return;
      const delta = cell - river.cells[i - 1];
      straight = delta === prevDelta ? straight + 1 : 1;
      prevDelta = delta;
      longestStraight = Math.max(longestStraight, straight);
    });
    const source = SOURCE_KINDS[river.sourceKind];
    if (source && source !== 'confluence') {
      headwaters++;
      if (source !== 'rain') nonRainSources++;
    }
    const downstream = worldMap.rivers[river.outReach];
    if (downstream) {
      if (river.networkId !== downstream.networkId) crossNetwork++;
      if (river.cells.at(-1) !== downstream.cells[0]) nonMeeting++;
    }
    if (river.outletType === 'ocean') {
      const cell = river.cells.at(-1);
      const adjacent = edges(cell, width, height);
      if (adjacent.every((i) => i >= 0 && worldMap.waterType[i] !== 1)) fakeOcean.push(cell);
    }
  }
  for (let i = 0; i < worldMap.landClasses.length; i++) {
    if (worldMap.landClasses[i] === sandbox.CartographerTerrain.CODES.mountain && composition[worldMap.cellContinent[i]]) {
      composition[worldMap.cellContinent[i]].mountains++;
    }
  }
  for (const city of worldMap.cities) if (composition[city.continent]) composition[city.continent].cities++;
  const metrics = {
    group, seed: recipe.seed, canvas: recipe.canvas, shape: recipe.terrainType, climate: recipe.climateBelt,
    landInput: 100 * (1 - recipe.seaLevel), landPercent, rainfall: recipe.rainfall, relief: recipe.variation,
    largestLand: 100 * worldMap.continents[0].area / land, major: composition,
    landBodies1Percent: worldMap.continents.filter((c) => c.area >= 0.01 * land).length,
    inlandSeaCells: worldMap.inlandSeaFlag.reduce((sum, cell) => sum + cell, 0),
    cities: worldMap.cities.length, capitals: worldMap.cities.filter((c) => c.tier === 2).length,
    riverReaches: worldMap.rivers.length, riverDensity: (worldMap.riverDensity ?? 0) * 100, tracedCoverage: 100 * cells.size / land,
    higherOrderShare: worldMap.rivers.filter((r) => r.order >= 3).length / Math.max(1, worldMap.rivers.length),
    falseOcean: fakeOcean.length, crossNetwork, nonMeeting, longestStraight, headwaters, nonRainSources,
    named: worldMap.riverNames?.length ?? 0, confluenceNetworks: (worldMap.riverNetworks || []).filter((n) => n.outletType === 'confluence').length,
    mountain: 100 * worldMap.areaStats.counts.mountain / land, hill: 100 * worldMap.areaStats.counts.hill / land,
    plateau: 100 * worldMap.areaStats.counts.plateau / land, forest: 100 * worldMap.areaStats.counts.forest / land,
    desert: 100 * worldMap.areaStats.counts.desert / land,
    elevationHash: createHash('sha256').update(Buffer.from(worldMap.elev.buffer)).digest('hex').slice(0, 12), milliseconds
  };
  if (group === 'visual' && process.argv.includes('--geometry')) {
    metrics.geometry = { width, height, mapWidth: worldMap.metrics.CW, mapHeight: worldMap.metrics.CH,
      landClasses: Buffer.from(worldMap.landClasses).toString('base64'), falseOcean: fakeOcean,
      rivers: worldMap.rivers.map((r) => r.cells) };
  }
  return metrics;
}

function sample(group, changes) {
  const recipe = { ...base, ...changes };
  const start = performance.now();
  const map = world.buildWorld(recipe);
  return measure(map, recipe, group, Math.round(performance.now() - start));
}

const shapes = ['continents', 'archipelago', 'pangaea', 'shattered', 'inland', 'twin', 'fjords'];
function readTemplates() {
  const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
  const definitions = source.match(/const MAP_TEMPLATES = (\[[\s\S]*?\n  \]);/);
  if (!definitions) throw new Error('Cannot locate MAP_TEMPLATES in app.js');
  return new Function('return ' + definitions[1])();
}

const scenarios = process.argv.includes('--templates') ? readTemplates().flatMap((template) => {
  return [7, 42, 20261202].map((seed) => ({ template: template.id, ...sample('template', {
    ...template.params, seed, biomeWeights: { ...world.DEFAULT_BIOME_WEIGHTS, ...template.weights }
  }) }));
}) : [
  sample('visual', {}),
  ...tiers.flatMap((canvas) => seeds.map((seed) => sample('holdout', { canvas, seed }))),
  ...shapes.flatMap((terrainType) => [7, 42, 20261202].map((seed) => sample('shapes', { terrainType, seed, canvas: 'medium' }))),
  ...[0.22, 0.75].flatMap((land) => ['medium', 'large'].map((canvas) => sample('land-control', { canvas, seaLevel: 1 - land }))),
  ...[0, 0.25, 0.4, 0.55, 0.75, 1].map((rainfall) => sample('rain-control', { canvas: 'small', rainfall })),
  ...[0, 0.5, 1].map((variation) => sample('relief-control', { canvas: 'small', variation })),
  ...['temperate', 'tropical', 'polar', 'full'].map((climateBelt) => sample('climate-control', { canvas: 'small', climateBelt }))
];
console.log(JSON.stringify({ generatorVersion: base.generatorVersion, scenarios }));
