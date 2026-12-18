'use strict';

// Measure the generated geometry with the production engine, independently of the UI.
const fs = require('node:fs');
const path = require('node:path');
const { createHash, webcrypto } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const modules = ['world-terrain.js', 'world-hydrology.js', 'name-styles.js', 'world-model.js'].map(read);
function loadEngine(sources = modules) {
  const self = { crypto: webcrypto };
  new Function('self', sources.join('\n'))(self);
  return self;
}
const engine = loadEngine();
const W = engine.CartographerWorld;
const landTypes = ['continents', 'archipelago', 'pangaea', 'shattered', 'inland', 'twin', 'fjords'];
const sizes = ['small', 'medium', 'large'];
const versionArg = process.argv.find((arg) => arg.startsWith('--version='))?.slice('--version='.length);
const generatorVersion = versionArg === undefined ? 9 : Number(versionArg);
if (!Number.isInteger(generatorVersion) || generatorVersion < 9 || generatorVersion > W.GENERATOR_VERSION) {
  throw new Error('Unsupported audit generator version');
}
const base = { generatorVersion, seed: 20261202, worldName: '地理审查', canvas: 'medium',
  terrainType: 'continents', seaLevel: 0.52, variation: 0.5, rainfall: 0.55, temperature: 0.5, climateBelt: 'temperate',
  autoRivers: true, biomeMode: 'climate', biomeWeights: W.DEFAULT_BIOME_WEIGHTS };
const landParam = (share) => 1 - share / 100;
const digest = (array) => createHash('sha256').update(Buffer.from(array.buffer, array.byteOffset, array.byteLength)).digest('hex').slice(0, 16);

function measureIslands(model, land) {
  const { GW: w, GH: h } = model.metrics;
  const ids = model.cellContinent;
  // Measure the visible islands, excluding micro-islets smaller than 400 cells or 0.4% of the land.
  const islands = model.continents.filter((area) => area.area >= Math.max(400, land * 0.004));
  const moments = islands.map(() => [0, 0, 0]);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const id = ids[y * w + x];
      if (id < 0 || id >= islands.length) continue;
      const island = islands[id];
      const dx = x - island.cx;
      const dy = y - island.cy;
      const m = moments[id];
      m[0] += dx * dx;
      m[1] += dx * dy;
      m[2] += dy * dy;
    }
  }
  return islands.map((island, i) => {
    const [xx, xy, yy] = moments[i].map((n) => n / island.area);
    const determinant = xx * yy - xy * xy;
    if (determinant <= 0) return { share: island.area / land, ellipse: null };
    const scale = island.area / (Math.PI * Math.sqrt(determinant));
    const rX = Math.sqrt(scale * xx);
    const rY = Math.sqrt(scale * yy);
    let overlap = 0;
    let ellipse = 0;
    for (let y = Math.floor(island.cy - rY); y <= Math.ceil(island.cy + rY); y++) {
      const dy = y - island.cy;
      for (let x = Math.floor(island.cx - rX); x <= Math.ceil(island.cx + rX); x++) {
        const dx = x - island.cx;
        if (yy * dx * dx - 2 * xy * dx * dy + xx * dy * dy > scale * determinant) continue;
        ellipse++;
        if (x >= 0 && x < w && y >= 0 && y < h && ids[y * w + x] === i) overlap++;
      }
    }
    return { share: island.area / land, ellipse: overlap / (island.area + ellipse - overlap) };
  });
}

// Join the same interpolated zero-elevation segments that the map renderer draws.
function coastlineRuns(model) {
  const { CW, CH, GW, GH } = model.metrics;
  const vertices = [];
  const index = new Map();
  const links = [];
  function point(x, y) {
    x *= (GW - 1) / CW;
    y *= (GH - 1) / CH;
    const key = Math.round(x * 1e5) + '/' + Math.round(y * 1e5);
    if (index.has(key)) return index.get(key);
    const id = vertices.length;
    vertices.push([x, y]);
    links.push([]);
    index.set(key, id);
    return id;
  }
  const coast = model.coast;
  for (let k = 0; k < coast.length; k += 4) {
    const i = point(coast[k], coast[k + 1]);
    const j = point(coast[k + 2], coast[k + 3]);
    if (i !== j) { links[i].push(j); links[j].push(i); }
  }
  const visited = new Set();
  const edgeKey = (i, j) => i < j ? i * vertices.length + j : j * vertices.length + i;
  let best = null;
  let frameAligned = null;
  const frameBand = Math.round(Math.min(GW, GH) * 0.07);
  for (let first = 0; first < vertices.length; first++) {
    for (const next of links[first]) {
      if (visited.has(edgeKey(first, next))) continue;
      const line = [vertices[first]];
      let previous = first;
      let cur = next;
      while (cur !== undefined && !visited.has(edgeKey(previous, cur))) {
        visited.add(edgeKey(previous, cur));
        line.push(vertices[cur]);
        previous = cur;
        cur = links[cur].find((neighbor) => !visited.has(edgeKey(cur, neighbor)));
      }
      // Chords are tested at fixed strides. This is a lower bound on long, nearly straight stretches.
      for (const span of [420, 300, 220, 160, 120, 96, 72, 48, 32]) {
        if (line.length <= span) continue;
        for (let a = 0; a + span < line.length; a += 6) {
          const [x, y] = line[a];
          const [x2, y2] = line[a + span];
          const dx = x2 - x;
          const dy = y2 - y;
          const length = Math.hypot(dx, dy);
          if (length < 20 || length <= Math.min(best?.cells || 0, frameAligned?.cells || 0)) continue;
          let valid = true;
          let awayFromFrame = true;
          const side = Math.abs(dx) >= 4 * Math.abs(dy) ? (y < GH / 2 ? 'north' : 'south')
            : Math.abs(dy) >= 4 * Math.abs(dx) ? (x < GW / 2 ? 'west' : 'east') : null;
          let alongFrame = side !== null;
          let inlandTouches = 0;
          for (let k = a; k <= a + span; k++) {
            const [px, py] = line[k];
            const tx = px - x;
            const ty = py - y;
            const along = (dx * tx + dy * ty) / length;
            if (Math.abs(dx * ty - dy * tx) > 2 * length || along < -2 || along > length + 2) { valid = false; break; }
            if (Math.min(px, py, GW - 1 - px, GH - 1 - py) < 5) awayFromFrame = false;
            const distance = side === 'north' ? py : side === 'south' ? GH - 1 - py
              : side === 'west' ? px : GW - 1 - px;
            if (distance > frameBand) alongFrame = false;
            if (k % 5 === 0) {
              const col = Math.round(px);
              const row = Math.round(py);
              const cell = row * GW + col;
              if (model.inlandSeaFlag[cell] || model.inlandSeaFlag[cell - 1] || model.inlandSeaFlag[cell + 1] ||
                  model.inlandSeaFlag[cell - GW] || model.inlandSeaFlag[cell + GW]) inlandTouches++;
            }
          }
          if (!valid || inlandTouches >= span / 12) continue;
          const segment = { cells: length, start: [x, y], end: [x2, y2] };
          if (awayFromFrame && length > (best?.cells || 0)) best = segment;
          if (alongFrame && length > (frameAligned?.cells || 0)) frameAligned = { ...segment, side };
        }
      }
    }
  }
  return { best, frameAligned };
}

function frameLand(model) {
  const { GW: w, GH: h } = model.metrics;
  function side(length, at) {
    let cells = 0, run = 0, longest = 0;
    for (let i = 0; i < length; i++) {
      if (model.elev[at(i)] > 0) { cells++; longest = Math.max(longest, ++run); }
      else run = 0;
    }
    return { cells, longest };
  }
  return {
    north: side(w, (i) => i), south: side(w, (i) => (h - 1) * w + i),
    west: side(h, (i) => i * w), east: side(h, (i) => i * w + w - 1),
    corners: [0, w - 1, (h - 1) * w, w * h - 1].map((i) => model.elev[i] > 0)
  };
}

function mainSilhouette(model, continent = 0) {
  const { GW: w, GH: h } = model.metrics;
  const ids = model.cellContinent;
  let left = w, top = h, right = 0, bottom = 0;
  for (let i = 0; i < ids.length; i++) {
    if (ids[i] !== continent) continue;
    const x = i % w, y = Math.floor(i / w);
    left = Math.min(left, x); right = Math.max(right, x);
    top = Math.min(top, y); bottom = Math.max(bottom, y);
  }
  const size = 96;
  const fit = (size - 4) / Math.max(right - left + 1, bottom - top + 1);
  const centerX = (left + right) / 2, centerY = (top + bottom) / 2;
  const silhouette = Buffer.alloc(size * size / 8);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sx = Math.round(centerX + (x - (size - 1) / 2) / fit);
    const sy = Math.round(centerY + (y - (size - 1) / 2) / fit);
    if (sx >= 0 && sx < w && sy >= 0 && sy < h && ids[sy * w + sx] === continent) {
      const i = y * size + x;
      silhouette[i >> 3] |= 1 << (i & 7);
    }
  }
  return { size, silhouette: silhouette.toString('base64'), aspect: (right - left + 1) / (bottom - top + 1) };
}

function layout(model, land) {
  const { GW, GH } = model.metrics;
  const major = model.continents.filter((c) => c.area / land >= 0.08);
  const top4 = major.slice(0, 4);
  const centroid = top4.map((c) => [c.cx / (GW - 1), c.cy / (GH - 1)]);
  const quadrants = new Set(centroid.map(([x, y]) => (x < 0.5 ? 0 : 1) + (y < 0.5 ? 0 : 2)));
  const byQuadrant = centroid.slice().sort((a, b) => ((a[0] >= 0.5) + 2 * (a[1] >= 0.5)) - ((b[0] >= 0.5) + 2 * (b[1] >= 0.5)));
  const regular = top4.length === 4 && quadrants.size === 4 && Math.max(Math.abs(byQuadrant[0][0] - byQuadrant[2][0]),
    Math.abs(byQuadrant[1][0] - byQuadrant[3][0]), Math.abs(byQuadrant[0][1] - byQuadrant[1][1]),
    Math.abs(byQuadrant[2][1] - byQuadrant[3][1])) <= 0.12;
  return { majorCount: major.length, regular, centroids: centroid, topShares: model.continents.slice(0, 8).map((c) => c.area / land),
    ratio4: top4.length === 4 ? top4[0].area / top4[3].area : null };
}

function measureSeaPassage(model, main) {
  const { GW: width, GH: height, cellKm } = model.metrics;
  const { basin, passage } = model.continentPlan;
  const mainIds = new Set(main.map((body) => body.id));
  const cos = Math.cos(passage.angle), sin = Math.sin(passage.angle);
  const step = 1 / Math.max(width, height);
  const left = new Set(), right = new Set();
  let narrow = Infinity, blocked = 0, sampled = 0, mouth = null;
  const fits = (x, y) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
  const cellAt = (x, y) => Math.round(y * (height - 1)) * width + Math.round(x * (width - 1));
  for (let along = 0; along < 2; along += step) {
    const curve = passage.bend * Math.sin(along * passage.bendFrequency);
    const x = basin.x + along * cos - curve * sin;
    const y = basin.y + along * sin + curve * cos;
    if (!fits(x, y)) {
      mouth = [Math.max(0, Math.min(1, x)), Math.max(0, Math.min(1, y))];
      break;
    }
    const cell = cellAt(x, y);
    sampled++;
    if (model.waterType[cell] !== 1 || model.inlandSeaFlag[cell]) blocked++;
    narrow = Math.min(narrow, Math.max(0, model.waterDist[cell]));
    if (sampled % 5 !== 0) continue;
    for (const [direction, shores] of [[-1, left], [1, right]]) {
      for (let offset = step; offset < 0.30; offset += step * 2) {
        const px = x - direction * offset * sin, py = y + direction * offset * cos;
        if (!fits(px, py)) break;
        const id = model.cellContinent[cellAt(px, py)];
        if (id < 0 || !mainIds.has(id)) continue;
        shores.add(id);
        break;
      }
    }
  }
  return { mouth, blocked, sampled, clearanceCells: narrow, clearanceKm: narrow * cellKm,
    leftBankIds: [...left], rightBankIds: [...right] };
}

function riverGeometry(model, land, includePaths) {
  const { GW: w, GH: h } = model.metrics;
  const horizontal = new Int32Array(w * h);
  const vertical = new Int32Array(w * h);
  const drawn = new Uint8Array(w * h);
  const byLand = new Uint32Array(model.continents.length);
  const mountain = engine.CartographerTerrain.CODES.mountain;
  let uphill = 0;
  let highestUphill = 0;
  let straight = 0;
  let offGridStep = 0;
  let diagonalSteps = 0;
  let edges = 0;
  let landOceanOutlets = 0;
  let mismatchedNetworks = 0;
  let disconnectedConfluences = 0;
  for (const [r, river] of model.rivers.entries()) {
    const run = river.cells;
    const outlet = run.at(-1);
    if (river.outletType === 'ocean' && outlet % w > 0 && outlet % w < w - 1 && outlet >= w && outlet < w * (h - 1) &&
        [outlet - 1, outlet + 1, outlet - w, outlet + w].every((cell) => model.waterType[cell] !== 1)) landOceanOutlets++;
    const next = model.rivers[river.outReach];
    if (next && river.networkId !== next.networkId) mismatchedNetworks++;
    if (next && outlet !== next.cells[0]) disconnectedConfluences++;
    let last = 0;
    let streak = 0;
    for (let i = 0; i < run.length; i++) {
      const cell = run[i];
      if (!drawn[cell] && model.cellContinent[cell] >= 0) {
        drawn[cell] = 1;
        byLand[model.cellContinent[cell]]++;
      }
      if (!i) continue;
      const before = run[i - 1];
      const delta = cell - before;
      const axis = Math.abs(delta) === 1 ? horizontal : Math.abs(delta) === w ? vertical : null;
      if (axis) axis[Math.min(cell, before)] = Math.sign(delta) * (r + 1);
      else if (Math.abs(cell % w - before % w) === 1 && Math.abs(Math.floor(cell / w) - Math.floor(before / w)) === 1) diagonalSteps++;
      else offGridStep++;
      const rise = model.elev[cell] - model.elev[before];
      if (rise > 0.01) uphill++;
      highestUphill = Math.max(highestUphill, rise);
      streak = delta === last ? streak + 1 : 1;
      last = delta;
      straight = Math.max(straight, streak);
      edges++;
    }
  }
  let parallel = null;
  let mountainParallel = null;
  function checkPair(axis, offset, step, limit, end, axisName) {
    let length = 0;
    let lastA = 0;
    let lastB = 0;
    let mountainRun = 0;
    for (let i = end; i < limit; i += step) {
      const a = axis[i];
      const b = axis[i + offset];
      if (!a || !b || a === b || Math.sign(a) !== Math.sign(b)) length = 0;
      else length = a === lastA && b === lastB ? length + 1 : 1;
      lastA = a;
      lastB = b;
      if (length > (parallel?.cells || 0)) {
        parallel = { cells: length, distance: axisName === 'horizontal' ? offset / w : offset,
          axis: axisName, reaches: [Math.abs(a) - 1, Math.abs(b) - 1], start: i - step * (length - 1) };
      }
      const bothMountain = model.landClasses[i] === mountain && model.landClasses[i + offset] === mountain;
      mountainRun = !length || !bothMountain ? 0 : length === 1 ? 1 : mountainRun + 1;
      if (mountainRun > (mountainParallel?.cells || 0)) {
        mountainParallel = { cells: mountainRun, distance: axisName === 'horizontal' ? offset / w : offset,
          axis: axisName, reaches: [Math.abs(a) - 1, Math.abs(b) - 1], start: i - step * (mountainRun - 1) };
      }
    }
  }
  for (let offset = 1; offset <= 3; offset++) {
    for (let y = 0; y < h - offset; y++) checkPair(horizontal, offset * w, 1, y * w + w - 1, y * w, 'horizontal');
    for (let x = 0; x < w - offset; x++) checkPair(vertical, offset, w, (h - 1) * w + x, x, 'vertical');
  }
  let densest = null;
  let mountainDensest = null;
  // Overlapping 25×25-cell windows, at 12-cell intervals and with at least half their area on land.
  const size = 25;
  for (let y = 0; y <= h - size; y += 12) {
    for (let x = 0; x <= w - size; x += 12) {
      let waterLines = 0;
      let sampleLand = 0;
      let mountains = 0;
      let mountainLines = 0;
      for (let dy = 0; dy < size; dy++) {
        const start = (y + dy) * w + x;
        for (let i = start; i < start + size; i++) {
          if (model.elev[i] > 0) { sampleLand++; waterLines += drawn[i]; }
          if (model.landClasses[i] === mountain) { mountains++; mountainLines += drawn[i]; }
        }
      }
      if (sampleLand < size * size / 2 || waterLines === 0) continue;
      const share = waterLines / sampleLand;
      if (share > (densest?.share || 0)) densest = { x, y, size, share, waterLines, sampleLand };
      if (mountains >= 40 && mountainLines / mountains > (mountainDensest?.share || 0)) {
        mountainDensest = { x, y, size, share: mountainLines / mountains, mountainLines, mountains };
      }
    }
  }
  const tracedCells = byLand.reduce((sum, cells) => sum + cells, 0);
  const result = { rivers: model.rivers.length, highestUphill, uphill, straight, parallel, densest, offGridStep, diagonalSteps, edges,
    mountainParallel, mountainDensest, landOceanOutlets, mismatchedNetworks, disconnectedConfluences,
    actualDensity: tracedCells / land, density: model.riverDensity || 0, byLand: [...byLand.slice(0, 8)],
    majorWithoutRivers: model.continents.filter((c) => c.area >= 0.06 * land && !byLand[c.id]).length };
  if (includePaths) result.paths = model.rivers.map((r) => r.cells);
  return result;
}

function testCase(group, changes, label) {
  const recipe = { ...base, ...changes };
  const start = performance.now();
  const model = W.runOperation('generate', recipe);
  const ms = Math.round(performance.now() - start);
  const { GW, GH } = model.metrics;
  const land = model.areaStats.land;
  const mid = Math.floor(GH / 2) * GW + Math.floor(GW / 2);
  const towns = model.cities;
  const gallery = process.argv.includes('--samples') && group === 'gallery';
  const topology = generatorVersion >= 10 || ['continents', 'pangaea', 'twin'].includes(recipe.terrainType);
  const shore = topology ? coastlineRuns(model) : null;
  let sumElev = 0, sumTemp = 0, sumMoist = 0, zeroTemp = 0, heightMax = 0;
  const tones = {};
  for (let i = 0; i < model.elev.length; i++) {
    if (model.elev[i] <= 0) continue;
    const e = model.elev[i];
    heightMax = Math.max(heightMax, e);
    sumElev += e;
    sumTemp += model.temp[i];
    sumMoist += model.moist[i];
    if (model.temp[i] === 0) zeroTemp++;
    const tone = W.terrainToneAt(model, i);
    tones[tone] = (tones[tone] || 0) + 1;
  }
  const result = { group, label, recipe, ms, landShare: land / model.elev.length, midWater: model.waterType[mid],
    centralSea: Boolean(model.inlandSeaFlag[mid]), inlandSeaShare: model.inlandSeaFlag.reduce((a, b) => a + b, 0) / model.elev.length,
    landHash: digest(model.elev), maskHash: digest(model.waterType), tempHash: digest(model.temp), moistHash: digest(model.moist),
    climate: { avgElevation: sumElev / land, heightMax, temp: sumTemp / land, moist: sumMoist / land, zeroTemp: zeroTemp / land,
      classes: Object.fromEntries(Object.entries(model.areaStats.counts).map(([key, cells]) => [key, cells / land])), tones },
    layout: layout(model, land), coast: shore?.best || null, frameCoast: shore?.frameAligned || null,
    plannedGeography: generatorVersion >= 11 ? model.continentPlan : undefined,
    landTarget: model.landTarget,
    frameLand: frameLand(model), cellKm: model.metrics.cellKm,
    minorLandBodies: model.continents.filter((c) => c.area * model.metrics.cellKm ** 2 >= 50000 && c.id > 0 && c.area < land * 0.08)
      .map((c) => c.area * model.metrics.cellKm ** 2),
    islands: recipe.terrainType === 'archipelago' ? measureIslands(model, land) : [],
    villages: { count: towns.length, capitals: towns.filter((c) => c.tier === 2).length,
      coast: towns.filter((c) => c.coastal).length, wet: towns.filter((c) => model.elev[c.cell] <= 0).length,
      inlandNamedPort: towns.filter((c) => /港$/.test(c.name) && !c.coastal).length,
      inlandPortFar: towns.filter((c) => /港$/.test(c.name) && model.oceanDistance[c.cell] > 10).length,
      repeated: towns.length - new Set(towns.map((c) => c.name)).size },
    water: riverGeometry(model, land, gallery), saltLakes: model.saltLakes?.length || 0 };
  if (group === 'silhouettes' || (group === 'holdout' && recipe.terrainType === 'pangaea')) {
    result.outline = mainSilhouette(model);
  }
  if (generatorVersion >= 11 && ((recipe.terrainType === 'continents' &&
      recipe.seaLevel === 0.52 && ['continents', 'matrix'].includes(group)) ||
      (generatorVersion >= 12 && model.continentPlan.passage))) {
    const main = model.continents.filter((continent) => continent.area >= land * 0.08);
    const plan = model.continentPlan;
    const basinCell = (plan.basin && Math.round(plan.basin.y * (GH - 1)) * GW + Math.round(plan.basin.x * (GW - 1)));
    result.geographyEvidence = {
      outlines: recipe.seaLevel === 0.52 && recipe.terrainType === 'continents'
        ? main.map((body) => mainSilhouette(model, body.id)) : [],
      basinAtPlannedCenter: basinCell === undefined ? null
        : model.waterType[basinCell] === 0 ? 'land' : model.inlandSeaFlag[basinCell] ? 'enclosed-sea' : 'water',
      survivingShelfIslands: (plan.islands || []).filter((island) => {
        const id = model.cellContinent[island.y * GW + island.x];
        return id >= 0 && model.continents[id].area < land * 0.08;
      }).length,
      ...(plan.passage ? { passage: measureSeaPassage(model, main) } : {})
    };
  }
  if (gallery) {
    const toneNames = ['water', 'lake', ...Object.keys(tones).filter((name) => name !== 'water' && name !== 'lake')];
    const code = new Map(toneNames.map((tone, i) => [tone, i]));
    const biome = Uint8Array.from(model.elev, (_, i) => code.get(W.terrainToneAt(model, i)) || 0);
    result.image = { GW, GH, terrain: Buffer.from(biome).toString('base64'), toneNames };
  }
  return result;
}

function compareFjords() {
  const rule = generatorVersion >= 11 ? '0.24 * (1 - smoothstep(0.16, 0.44, Math.hypot(dx, dy)))'
    : 'h -= smoothstep(0.62, 0.98, fj) * 0.24;';
  if (!modules[3].includes(rule)) throw new Error('The audited fjord formula changed');
  const ablated = loadEngine([...modules.slice(0, 3), modules[3].replace(rule, generatorVersion >= 11 ? '0' : 'h -= 0;')]).CartographerWorld;
  return [2, 7, 42, 20261202, 314159, 4294967295].map((seed) => {
    const recipe = { ...base, seed, canvas: 'small', terrainType: 'fjords', autoRivers: false };
    const a = W.buildWorld(recipe);
    const b = ablated.buildWorld(recipe);
    let maskDiff = 0;
    let elevDiff = 0;
    let maxDelta = 0;
    for (let i = 0; i < a.elev.length; i++) {
      if (a.waterType[i] !== b.waterType[i]) maskDiff++;
      if (a.elev[i] !== b.elev[i]) elevDiff++;
      maxDelta = Math.max(maxDelta, Math.abs(a.elev[i] - b.elev[i]));
    }
    return { seed, maskDiff, elevDiff, maxDelta, cells: a.elev.length };
  });
}

function compareSeaPassages() {
  const rule = 'return { angle, width, radius, bend:';
  if (!modules[3].includes(rule)) throw new Error('The shared sea-passage formula changed');
  const widened = loadEngine([...modules.slice(0, 3),
    modules[3].replace(rule, 'return { angle, width: width * 1.5, radius, bend:')]).CartographerWorld;
  return [['medium', 73], ['large', 314159]].map(([canvas, seed]) => {
    const recipe = { ...base, seed, canvas, autoRivers: false };
    const original = W.buildWorld(recipe);
    const expanded = widened.buildWorld(recipe);
    const samePlan = JSON.stringify(original.continentPlan.basin) === JSON.stringify(expanded.continentPlan.basin);
    let changedCoastCells = 0, changedWetDepth = 0;
    for (let i = 0; i < original.elev.length; i++) {
      if ((original.elev[i] > 0) !== (expanded.elev[i] > 0)) changedCoastCells++;
      if (original.elev[i] < 0 && expanded.elev[i] < 0 && Math.abs(original.elev[i] - expanded.elev[i]) > 0.03) changedWetDepth++;
    }
    const describe = (map) => {
      const main = map.continents.filter((body) => body.area >= map.areaStats.land * 0.08);
      return { passage: measureSeaPassage(map, main), islands: map.continentPlan.islands.map(({ x, y, coastOf }) => [x, y, coastOf]) };
    };
    return { seed, canvas, samePlan, changedCoastCells, changedWetDepth, original: describe(original), expanded: describe(expanded) };
  });
}

function compareArchipelagoEdges() {
  const rule = 'h *= 0.4 + 0.6 * fall;';
  if (!modules[3].includes(rule)) throw new Error('The audited edge rule changed');
  const alternate = loadEngine([...modules.slice(0, 3), modules[3].replace(rule, 'if (h > 0) ' + rule)]).CartographerWorld;
  function edges(model) {
    const { GW: w, GH: h } = model.metrics;
    const share = (size, at) => {
      let land = 0;
      for (let i = 0; i < size; i++) if (model.elev[at(i)] > 0) land++;
      return land / size;
    };
    return {
      north: share(w, (i) => i), south: share(w, (i) => (h - 1) * w + i),
      west: share(h, (i) => i * w), east: share(h, (i) => i * w + w - 1)
    };
  }
  return [42, 20261202].flatMap((seed) => [48, 62, 75].map((land) => {
    const recipe = { ...base, seed, terrainType: 'archipelago', seaLevel: landParam(land), autoRivers: false };
    return { seed, land, original: edges(W.buildWorld(recipe)), negativeUntouched: edges(alternate.buildWorld(recipe)) };
  }));
}

function auditEntryPoints() {
  const harness = read('tests/workshop.test.cjs').replace("const { test } = require('node:test');", 'const test = () => {};');
  const { createWorkshop } = new Function('require', '__dirname', harness + '\nreturn { createWorkshop };')(require, __dirname);
  const recipe = { ...base, canvas: 'small' };
  const counts = (map) => ({ rivers: map.rivers.length, names: map.rivers.filter((r) => r.name).length,
    orders: map.rivers.filter((r) => r.order !== undefined).length, outlets: map.rivers.filter((r) => r.outletType).length });
  const tab = createWorkshop({ start: false });
  tab.api.buildInitialWorld(recipe);
  const original = counts(tab.api.model);
  tab.api.rerollVariant();
  const variant = counts(tab.api.model);
  tab.api.undo();
  const undoVariant = counts(tab.api.model);
  tab.api.applyPatch({ x: 790, y: 480, width: 45, height: 52 });
  const localPatch = counts(tab.api.model);
  function archiveRoundTrip(rainfall) {
    const salts = createWorkshop({ start: false });
    salts.api.buildInitialWorld({ ...recipe, rainfall, autoRivers: false });
    const values = (map) => ({
      saltLakes: map.saltLakes?.length || 0, rivers: map.rivers.length, eastWestKm: map.metrics.widthKm,
      elevation: digest(map.elev), temperature: digest(map.temp), moisture: digest(map.moist), landClasses: digest(map.landClasses)
    });
    const before = values(salts.api.model);
    salts.api.applyMapData(JSON.parse(JSON.stringify(salts.api.serializeMap())));
    const after = values(salts.api.model);
    return { before, after };
  }
  const savedDefault = archiveRoundTrip(recipe.rainfall);
  const savedDry = archiveRoundTrip(0);
  let cancelCount = 0;
  const cancel = createWorkshop({ start: false, confirm() { cancelCount++; return false; } });
  cancel.api.buildInitialWorld(recipe);
  cancel.api.applyGenerationInputs(recipe);
  cancel.api.addMarkerAt(800, 500);
  const beforeCancel = { name: cancel.api.model.worldName, style: cancel.api.state.style, seed: cancel.control('seedInput').value };
  cancel.api.applyTemplate('classroom');
  cancel.runTimers(30);
  const afterCancel = { name: cancel.api.model.worldName, style: cancel.api.state.style, seed: cancel.control('seedInput').value };
  return { original, variant, undoVariant, localPatch,
    saltWithoutRivers: [savedDefault.before.saltLakes, savedDefault.after.saltLakes],
    archiveWithoutRivers: { default: savedDefault, dry: savedDry },
    templateCancellation: { cancelCount, beforeCancel, afterCancel } };
}

function run() {
  if (process.argv.includes('--probes')) {
    return { generator: base.generatorVersion, edgeControl: generatorVersion === 9 ? compareArchipelagoEdges() : [],
      fjordAblation: compareFjords(), operations: auditEntryPoints(),
      ...(generatorVersion >= 12 ? { passageAblation: compareSeaPassages() } : {}) };
  }
  const coverage = [];
  const add = (group, changes, label) => coverage.push([group, changes, label]);
  for (const terrainType of landTypes) for (const canvas of sizes) for (const share of [22, 36, 48, 62, 75]) {
    for (const seed of [42, 20261202]) add('matrix', { terrainType, canvas, seed, seaLevel: landParam(share) });
  }
  const holdout = [2, 3, 5, 7, 9, 17, 73, 251, 481, 1024, 4096, 314159, 123456789, 4294967295];
  for (const seed of holdout) {
    for (const canvas of ['medium', 'large']) add('continents', { canvas, seed });
    add('islands', { canvas: 'medium', terrainType: 'archipelago', seed, seaLevel: 0.64 });
  }
  if (generatorVersion >= 10) for (const seed of [42, 20261202, ...holdout]) {
    for (const terrainType of ['pangaea', 'continents']) {
      add('silhouettes', { canvas: 'small', seed, terrainType, autoRivers: false });
    }
  }
  if (generatorVersion >= 12) {
    // Distinct from the seeds used in the v11 comparisons.
    const independent = [859, 2401, 60617, 131071, 611953, 987654321];
    if (generatorVersion >= 13) independent.push(3329, 7919, 16381, 57203, 220827, 732431, 1829107, 2294497, 51720411, 709571933);
    for (const seed of independent) {
      for (const canvas of sizes) {
        add('holdout', { canvas, seed });
        if (generatorVersion >= 13 || canvas === 'small') add('holdout', { canvas, seed, terrainType: 'pangaea', autoRivers: false });
      }
    }
    for (const [terrainType, seed, share] of [['continents', 42, 55], ['continents', 20261202, 60],
      ['inland', 20261202, 55], ['shattered', 20261202, 60]]) {
      add('shore-match', { canvas: 'large', seed, terrainType, seaLevel: landParam(share) });
    }
  }
  for (const climateBelt of ['temperate', 'tropical', 'polar', 'full']) for (const rainfall of [0, 0.55, 1]) {
    for (const temperature of [0, 0.5, 1]) add('climate', { canvas: 'small', climateBelt, rainfall, temperature });
  }
  for (const variation of [0, 0.25, 0.5, 0.75, 1]) add('relief', { canvas: 'small', variation });
  for (const [label, biomeWeights] of [['mix', W.DEFAULT_BIOME_WEIGHTS], ['only-wetland', { swamp: 60 }],
    ['only-plateau', { plateau: 60 }], ['only-forest', { forest: 60 }], ['all-zero', {}]]) {
    const cleared = Object.fromEntries(Object.keys(W.DEFAULT_BIOME_WEIGHTS).map((key) => [key, 0]));
    add('ratio', { canvas: 'small', biomeMode: 'ratio', biomeWeights: { ...cleared, ...biomeWeights } }, label);
  }
  for (const rainfall of [0, 0.55, 1]) for (const autoRivers of [false, true]) {
    add('river-switch', { canvas: 'small', terrainType: 'archipelago', seaLevel: 0.64, rainfall, autoRivers });
  }
  const templateCode = read('app.js').match(/const MAP_TEMPLATES = (\[[\s\S]*?\n  \]);/);
  if (!templateCode) throw new Error('Cannot find the template definitions');
  for (const template of new Function('return ' + templateCode[1])()) {
    const params = generatorVersion < 11 && template.id === 'novel'
      ? { ...template.params, terrainType: 'continents', continents: 'auto' } : template.params;
    add('templates', { ...params, biomeWeights: { ...W.DEFAULT_BIOME_WEIGHTS, ...template.weights } }, template.id);
  }
  if (process.argv.includes('--samples')) {
    const islands = { terrainType: 'archipelago', seaLevel: 0.64 };
    for (const canvas of sizes) add('gallery', { ...islands, canvas, seed: 42 }, 'isles-' + canvas);
    for (const seed of [2, 17, 42, 20261202]) add('gallery', { canvas: 'large', seed }, 'world-' + seed);
    for (const terrainType of landTypes) add('gallery', { terrainType, seed: 20261202 }, 'shape-' + terrainType);
    add('gallery', { canvas: 'large', seaLevel: 0.25 }, 'straight-coast');
    add('gallery', { canvas: 'medium', seed: 7 }, 'parallel-rivers');
    add('gallery', { canvas: 'small', climateBelt: 'polar', temperature: 0, rainfall: 0 }, 'polar-dry');
    add('gallery', { canvas: 'small', climateBelt: 'tropical', temperature: 1, rainfall: 1 }, 'tropical-wet');
  }
  const focus = process.argv.find((arg) => arg.startsWith('--group='))?.slice('--group='.length).split(',');
  const tier = process.argv.find((arg) => arg.startsWith('--size='))?.slice('--size='.length);
  const form = process.argv.find((arg) => arg.startsWith('--terrain='))?.slice('--terrain='.length).split(',');
  return { generator: base.generatorVersion, cases: coverage.filter(([group, changes]) =>
    (!focus || focus.includes(group)) && (!tier || (changes.canvas || base.canvas) === tier) &&
    (!form || form.includes(changes.terrainType || base.terrainType)))
    .map(([group, changes, label]) => testCase(group, changes, label)), fjordAblation: !focus ? compareFjords() : [] };
}

if (require.main === module) console.log(JSON.stringify(run()));
