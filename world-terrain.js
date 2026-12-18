(function (global) {
  'use strict';

  const KEYS = [null, 'mountain', 'swamp', 'desert', 'forest', 'grass', 'hill', 'plateau', 'unassigned'];
  const CODES = Object.fromEntries(KEYS.slice(1).map(function (key, i) { return [key, i + 1]; }));
  const ALLOCATION_ORDER = ['plateau', 'mountain', 'swamp', 'hill', 'desert', 'forest', 'grass'];
  const RATIO_CONSTRAINTS = {
    plateau: function (e, slope, moist, plateau) { return plateau && e >= 0.06; },
    mountain: function (e) { return e >= 0.3; },
    hill: function (e) { return e >= 0.045; },
    swamp: wetlandEligible
  };

  function slopeField(elevation, width, height) {
    const slopes = new Float32Array(elevation.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (elevation[i] <= 0) continue;
        const west = Math.max(0, elevation[i - (x > 0 ? 1 : 0)]);
        const east = Math.max(0, elevation[i + (x < width - 1 ? 1 : 0)]);
        const north = Math.max(0, elevation[i - (y > 0 ? width : 0)]);
        const south = Math.max(0, elevation[i + (y < height - 1 ? width : 0)]);
        slopes[i] = Math.hypot(east - west, south - north) * 0.5;
      }
    }
    return slopes;
  }

  function landform(elevation, slope, plateau) {
    if (plateau && elevation >= 0.06) return CODES.plateau;
    if (elevation >= 0.71 || (elevation >= 0.34 && slope > 0.045)) return CODES.mountain;
    if (elevation >= 0.43 || (elevation >= 0.08 && slope > 0.024)) return CODES.hill;
    return 0;
  }

  function geographicLandform(elevation, slope, plateau) {
    if (plateau && elevation >= 0.06) return CODES.plateau;
    if (elevation >= 0.59 || (elevation >= 0.51 && slope >= 0.037)) return CODES.mountain;
    if (elevation >= 0.33 || (elevation >= 0.22 && slope >= 0.023)) return CODES.hill;
    return 0;
  }

  function wetlandEligible(elevation, slope, moisture) {
    return elevation <= 0.19 && slope <= 0.028 && moisture >= 0.52;
  }

  function vegetation(elevation, slope, temperature, moisture) {
    if (wetlandEligible(elevation, slope, moisture) && moisture >= 0.73 && temperature >= 0.23) return CODES.swamp;
    if (moisture < 0.36 + 0.10 * (temperature - 0.5)) return CODES.desert;
    if (moisture >= 0.54 + 0.09 * (0.5 - temperature)) return CODES.forest;
    return CODES.grass;
  }

  function ratioTargets(count, weights) {
    const total = ALLOCATION_ORDER.reduce(function (sum, key) { return sum + weights[key]; }, 0);
    const targets = ALLOCATION_ORDER.map(function (key) {
      const fraction = total > 0 ? weights[key] * count / total : 0;
      return { key: key, count: Math.floor(fraction), remainder: fraction % 1 };
    });
    if (total > 0) {
      const remaining = count - targets.reduce(function (sum, entry) { return sum + entry.count; }, 0);
      const ranked = targets.slice().sort(function (a, b) { return b.remainder - a.remainder; });
      for (let i = 0; i < remaining; i++) ranked[i].count++;
    }
    return targets;
  }

  function allocateTerrain(fields, slopes, land, weights) {
    const { elev, temp, moist, plateauMask } = fields;
    const classes = new Uint8Array(elev.length);
    function rank(key, i) {
      const e = elev[i];
      const slope = slopes[i];
      const eligible = RATIO_CONSTRAINTS[key];
      if (eligible && !eligible(e, slope, moist[i], plateauMask[i])) return -Infinity;
      switch (key) {
        case 'plateau': return e;
        case 'mountain': return e + 2.5 * slope;
        case 'hill': return e + 2 * slope;
        case 'swamp': return moist[i] - e;
        case 'desert': return 1 - moist[i] + 0.1 * temp[i];
        case 'forest': return moist[i] + 0.05 * temp[i];
        default: return 1 - Math.abs(moist[i] - 0.51);
      }
    }
    for (const target of ratioTargets(land.length, weights)) {
      if (target.count === 0) continue;
      const choices = [];
      for (const i of land) {
        if (classes[i]) continue;
        const score = rank(target.key, i);
        if (Number.isFinite(score)) choices.push({ cell: i, score: score });
      }
      choices.sort(function (a, b) { return b.score - a.score || a.cell - b.cell; });
      const code = CODES[target.key];
      for (let k = 0; k < Math.min(target.count, choices.length); k++) classes[choices[k].cell] = code;
    }
    for (const i of land) if (!classes[i]) classes[i] = CODES.unassigned;
    return classes;
  }

  function terrainFields(model, width, height) {
    const { elev, temp, moist, plateauMask, biomeMode, biomeWeights, forced } = model;
    const version = (model.generation && model.generation.generatorVersion) || 9;
    const scaledGeography = version >= 10 && biomeMode === 'climate';
    const classifyLandform = scaledGeography ? geographicLandform : landform;
    const slopes = slopeField(elev, width, height);
    const land = [];
    const landforms = new Uint8Array(elev.length);
    const cover = new Uint8Array(elev.length);
    const classes = new Uint8Array(elev.length);
    const capacity = { plateau: 0, mountain: 0, hill: 0, swamp: 0 };
    const constraints = biomeMode === 'ratio' ? Object.entries(RATIO_CONSTRAINTS) : [];
    for (let i = 0; i < elev.length; i++) {
      if (elev[i] <= 0) continue;
      land.push(i);
      landforms[i] = classifyLandform(elev[i], slopes[i], plateauMask[i]);
      cover[i] = vegetation(elev[i], slopes[i], temp[i], moist[i]);
      for (const [key, eligible] of constraints) {
        if (eligible(elev[i], slopes[i], moist[i], plateauMask[i])) capacity[key]++;
      }
    }
    const ratios = biomeMode === 'ratio'
      ? model.ratioClasses || allocateTerrain(model, slopes, land, biomeWeights) : null;

    /* v9 气候模式：地表大类不再套固定高程/坡度阈值，而是：
       - 山地取"高程 + 坡度"得分最高的约 10%，丘陵取剩余中的约 22%；
       - 荒漠先于丘陵判定，让干旱平地/缓坡真的成为荒漠；
       - 其余按湿度分成森林与草原。
       这样降水、湿度会真正改变地貌构成，而不是只改变低地植被。 */
    if (version === 9 && biomeMode === 'climate') {
      const score = new Float32Array(elev.length);
      for (const i of land) score[i] = elev[i] + 2.0 * slopes[i];
      const byScore = land.slice().sort(function (a, b) {
        return score[b] - score[a] || a - b;
      });
      const mountainCount = Math.max(1, Math.round(land.length * 0.10));
      const mountainSet = new Uint8Array(elev.length);
      for (let k = 0; k < Math.min(mountainCount, byScore.length); k++) mountainSet[byScore[k]] = 1;
      const hillTarget = Math.round(land.length * 0.22);
      const remaining = [];
      const dryPool = [];
      for (const i of land) {
        if (forced[i]) { classes[i] = forced[i]; continue; }
        if (plateauMask && plateauMask[i]) { classes[i] = CODES.plateau; continue; }
        if (mountainSet[i]) { classes[i] = CODES.mountain; continue; }
        const e = elev[i];
        const m = moist[i];
        const s = slopes[i];
        const t = temp[i];
        if (wetlandEligible(e, s, m) && m >= 0.73 && t >= 0.23) {
          classes[i] = CODES.swamp;
          continue;
        }
        remaining.push(i);
        if (e < 0.78 && s < 0.065 && m < 0.50) dryPool.push(i);
        const dryCut = 0.35 + 0.05 * (t - 0.5);
        if (m < dryCut && s < 0.065 && e < 0.78) {
          classes[i] = CODES.desert;
        }
      }
      /* 默认气候下至少保留一小片荒漠：从最干的缓坡地里补足下限，
         避免某些种子因为整体偏湿而完全看不到荒漠。 */
      let desertCount = 0;
      for (const i of remaining) if (classes[i] === CODES.desert) desertCount++;
      const minDesertShare = (model.rainfall || 0.55) > 0.70 ? 0.015 : 0.04;
      const minDesert = Math.round(land.length * minDesertShare);
      if (desertCount < minDesert) {
        dryPool.sort(function (a, b) { return moist[a] - moist[b] || a - b; });
        for (let k = 0; k < dryPool.length && desertCount < minDesert; k++) {
          const i = dryPool[k];
          if (classes[i] === 0) {
            classes[i] = CODES.desert;
            desertCount++;
          }
        }
      }
      const rest = [];
      for (const i of remaining) if (!classes[i]) rest.push(i);
      rest.sort(function (a, b) { return score[b] - score[a] || a - b; });
      const hillTake = Math.min(hillTarget, rest.length);
      for (let k = 0; k < hillTake; k++) classes[rest[k]] = CODES.hill;
      for (let k = hillTake; k < rest.length; k++) {
        const i = rest[k];
        classes[i] = moist[i] >= 0.52 ? CODES.forest : CODES.grass;
      }
      const th = model.biomeThresholds || (model.biomeThresholds = {});
      th.mountainMin = 0.71;
      th.hillMin = 0.43;
      th.desertMax = 0.35;
      th.grassMax = 0.52;
      th.swampElevMax = 0.19;
      th.swampMoistMin = 0.73;
      return { slopes, landforms, cover, classes, ratios: null, capacity };
    }

    for (const i of land) {
      const dryFoothill = scaledGeography && landforms[i] === CODES.hill && cover[i] === CODES.desert && elev[i] < 0.39;
      const natural = dryFoothill ? cover[i] : landforms[i] || cover[i];
      // 已有的配额分布作为基底保留。新填出的陆地先按气候分类，再检查是否允许该类。
      const addedLand = ratios && !biomeWeights[KEYS[natural]] ? CODES.unassigned : natural;
      classes[i] = forced[i] || (ratios ? ratios[i] || addedLand : natural);
    }
    return { slopes, landforms, cover, classes, ratios, capacity };
  }

  global.CartographerTerrain = { KEYS, CODES, terrainFields };
})(typeof window === 'undefined' ? self : window);
