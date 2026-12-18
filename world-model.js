(function (global) {
  'use strict';

  /* 画布尺寸：小（现状）/ 中 / 大 三档，画布与网格严格保持 0.3 格/像素
   * （480/1600 = 300/1000）。三档都必须满足这个比例，否则符号密度、
   * 字号相对大小与海岸线精度会一起变形。
   * widthKm 保留给 v1–v9 配方与无配方导入。v10 在生成时另行确定实际地理范围。 */
  const CANVAS_PRESETS = {
    small: { id: 'small', name: '小', width: 1600, height: 1000, grid: [480, 300], widthKm: 2400 },
    medium: { id: 'medium', name: '中', width: 2400, height: 1500, grid: [720, 450], widthKm: 3600 },
    large: { id: 'large', name: '大', width: 3200, height: 2000, grid: [960, 600], widthKm: 4800 }
  };
  const CANVAS_KEYS = ['small', 'medium', 'large'];
  const CANVAS_MIN_WIDTH = 960;
  const CANVAS_MAX_WIDTH = 4000;
  const CELLS_PER_PIXEL = 0.3;
  const ASPECT_RATIO = 0.625;
  const KM_PER_PIXEL = 1.5;
  /* 大陆数按档位：小 1 片、中 2 片、大 4 片。只作用于"大陆与海洋"，
   * 其余地形（双子、内海、群岛…）是结构固定的形态，不套这个数。 */
  const CONTINENT_COUNTS = { small: 1, medium: 2, large: 4 };
  /* G3 气候带：base + 纬度×amp。默认温带，全带保留给需要极地—赤道全谱的幻想世界。 */
  const CLIMATE_BELTS = {
    temperate: { base: 0.34, amp: 0.38 },
    full: { base: 0.18, amp: 0.72 },
    tropical: { base: 0.62, amp: 0.25 },
    polar: { base: 0.06, amp: 0.30 }
  };
  const CLIMATE_BELT_KEYS = ['temperate', 'full', 'tropical', 'polar'];
  /* G3 边缘衰减：四周强制成海的宽带，档位越大越窄，避免大图四片大陆被切角。 */
  const EDGE_FALLOFF = { small: 0.07, medium: 0.05, large: 0.03 };
  /* G3 水体分级：不触边但面积超过图幅 1.5% 的水域视为内海，而非淡水湖。 */
  const INLAND_SEA_SHARE = 0.015;

  let CW = CANVAS_PRESETS.small.width;   // 画布宽（随地图尺寸变化）
  let CH = CANVAS_PRESETS.small.height;  // 画布高
  let GW = CANVAS_PRESETS.small.grid[0]; // 地形网格宽
  let GH = CANVAS_PRESETS.small.grid[1]; // 地形网格高
  /* v4：多大陆场、群岛多岛心、默认东西宽度。
   * v5：城邦规划器（大陆识别 + 宜居度 + 蓝噪声选址 + 每大陆 1 首府）。
   * v6：G3 体检修正——小档单中心大陆场、气候带、距离归一、水体分级、
   *     边缘衰减按档位、河流先于城邦。
   * v7：G4 河网机制——产流场、源头分类、reach + Strahler 河序、湖泊吞吐、
   *     内流盐湖、大河命名。
   * v8：G5 收尾——climate 下高原 shaping 减弱并与高程/干旱挂钩、
   *     <12 格碎片区域并入同类邻区。旧配方（v1–v7）仍按原公式逐字节复现。 */
  const GENERATOR_VERSION = 13;
  const WORLD_RANGES = {
    small: { widthKm: 5600, centerLatitude: 42, description: '大洋洲／欧洲量级' },
    medium: { widthKm: 10400, centerLatitude: 33, description: '非洲／美洲量级' },
    large: { widthKm: 20500, centerLatitude: 11, description: '亚非欧美合计量级' }
  };
  const MOUNTAIN_SYSTEM_AREA_KM2 = 2200000;
  const terrainEngine = global.CartographerTerrain;
  const hydrology = global.CartographerHydrology;
  let localIdSequence = 0;

  function createLocalId() {
    return global.crypto?.randomUUID?.() ||
      Date.now().toString(36) + '-' + (++localIdSequence) + '-' + Math.random().toString(36).slice(2);
  }

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  /* 把地理影响半径从公里换算成格。旧配方继续使用 5 km/格。 */
  function distanceCells(model, km) {
    const metrics = model.metrics || currentMetrics();
    const cellKm = Number(metrics.cellKm) > 0
      ? metrics.cellKm : KM_PER_PIXEL / CELLS_PER_PIXEL;
    return Math.max(1, Math.round(km / cellKm));
  }

  function resolveClimateBelt(belt, version) {
    if (version < 6) return null;              // 旧配方沿用"整图从极地到赤道"
    return CLIMATE_BELTS[belt] ? belt : 'temperate';
  }

  /* ---------- 画布尺寸 ---------- */

  function canvasPreset(id) {
    return CANVAS_PRESETS[id] ? { ...CANVAS_PRESETS[id] } : null;
  }

  /* 接受四种写法：档位 id、{ preset }、{ width, height }、{ CW, CH }（旧 metrics）。
   * 一律按 16:10 与 0.3 格/像素归一，避免出现窄边或网格错位。 */
  function normalizeCanvas(input) {
    if (typeof input === 'string' && CANVAS_PRESETS[input]) return canvasPreset(input);
    if (input && typeof input === 'object') {
      if (typeof input.preset === 'string' && CANVAS_PRESETS[input.preset]) {
        if (input.preset !== 'custom') return canvasPreset(input.preset);
      }
      if (input.metrics && typeof input.metrics === 'object') return normalizeCanvas({
        width: input.metrics.CW, height: input.metrics.CH
      });
      if (input.canvas !== undefined) return normalizeCanvas(input.canvas);
      let width = Number(input.width !== undefined ? input.width : input.CW);
      if (!Number.isFinite(width) || width <= 0) return canvasPreset('small');
      width = clamp(Math.round(width), CANVAS_MIN_WIDTH, CANVAS_MAX_WIDTH);
      const height = Math.round(width * ASPECT_RATIO);
      return {
        id: 'custom', name: '自定义', width: width, height: height,
        grid: [Math.round(width * CELLS_PER_PIXEL), Math.round(height * CELLS_PER_PIXEL)],
        widthKm: Math.round(width * KM_PER_PIXEL)
      };
    }
    return canvasPreset('small');
  }

  function currentMetrics() {
    const preset = CANVAS_KEYS.find(function (id) { return CANVAS_PRESETS[id].width === CW; });
    const entry = preset ? CANVAS_PRESETS[preset] : null;
    return {
      CW: CW, CH: CH, GW: GW, GH: GH, k: CW / CANVAS_PRESETS.small.width,
      preset: preset || 'custom',
      widthKm: entry ? entry.widthKm : Math.round(CW * KM_PER_PIXEL),
      cellKm: entry ? entry.widthKm / entry.grid[0] : KM_PER_PIXEL / CELLS_PER_PIXEL
    };
  }

  function generationMetrics(metrics, version = GENERATOR_VERSION) {
    if (version < 10) return metrics;
    const range = WORLD_RANGES[metrics.preset];
    const widthKm = range?.widthKm ?? Math.round(WORLD_RANGES.small.widthKm * metrics.k ** 1.85);
    return { ...metrics, widthKm, cellKm: widthKm / metrics.GW };
  }

  /* 切换活动画布尺寸；所有按尺寸计算的模块都以这次调用为准 */
  function setCanvas(input) {
    const canvas = normalizeCanvas(input);
    CW = canvas.width;
    CH = canvas.height;
    GW = canvas.grid[0];
    GH = canvas.grid[1];
    return currentMetrics();
  }
  const lerp = (a, b, t) => a + (b - a) * t;

  function smoothstep(a, b, x) {
    const t = clamp((x - a) / ((b - a) || 1e-6), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hash2(ix, iy, seed) {
    let h = Math.imul(ix | 0, 374761393) ^ Math.imul(iy | 0, 668265263) ^ Math.imul(seed | 0, 362437);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }

  function vnoise(x, y, seed) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2(x0, y0, seed);
    const b = hash2(x0 + 1, y0, seed);
    const c = hash2(x0, y0 + 1, seed);
    const d = hash2(x0 + 1, y0 + 1, seed);
    const ab = a + (b - a) * ux;
    const cd = c + (d - c) * ux;
    return ab + (cd - ab) * uy;
  }

  function fbm(x, y, seed, octaves, gain, lacunarity) {
    gain = gain === undefined ? 0.5 : gain;
    lacunarity = lacunarity === undefined ? 2.03 : lacunarity;
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * vnoise(x * freq, y * freq, seed + i * 101);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  function ridged(x, y, seed, octaves) {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      const n = 1 - Math.abs(vnoise(x * freq, y * freq, seed + i * 57) * 2 - 1);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      freq *= 2.07;
    }
    return sum / norm;
  }

  const NAME_A = ['Ael', 'Aer', 'Aur', 'Bael', 'Bry', 'Cael', 'Dorn', 'Eld', 'Fen', 'Gal', 'Glen', 'Haer', 'Ith', 'Kael', 'Kor', 'Lor', 'Mael', 'Mir', 'Mor', 'Nym', 'Or', 'Rav', 'Sael', 'Syl', 'Thal', 'Tor', 'Ul', 'Vael', 'Wyn', 'Yl', 'Zar'];
  const NAME_B = ['a', 'e', 'i', 'o', 'u', 'ae', 'ia', 'ei', 'ou', 'y', 'io'];
  const NAME_C = ['dor', 'gard', 'heim', 'land', 'mere', 'moor', 'reth', 'ria', 'shire', 'thal', 'vale', 'wyn', 'fell', 'reach', 'haven', 'mark', 'spire', 'fall', 'wood', 'garde', 'stead', 'wick', 'bourne', 'holt', 'ryne'];

  const ZH_CITY_PREFIX = ['青', '白', '黑', '赤', '金', '银', '霜', '云', '雾', '风', '雷', '石', '铁', '松', '柏', '枫', '柳', '龙', '鹰', '狼', '鹿', '星', '月', '潮', '汐', '雪', '火', '冰', '沙', '碧', '翠', '玉', '影', '光', '暮', '晨', '古', '远', '幽', '荒', '苍', '玄', '绯', '紫', '琉'];
  const ZH_CITY_MID = ['', '', '', '云', '风', '林', '山', '河', '湖', '岩', '谷', '原', '崖', '泉', '川', '岭', '海'];
  const ZH_CITY_SUFFIX = {
    2: ['城', '都', '京', '王城', '港', '堡', '关'],
    1: ['城', '镇', '堡', '港', '关', '塞', '邑'],
    0: ['村', '庄', '屯', '寨', '渡', '口', '桥', '谷', '坡']
  };
  const ZH_LAND_PREFIX = ['青', '幽', '古', '霜', '雾', '龙', '月', '星', '风', '赤', '碧', '翠', '荒', '远', '暮', '晨'];
  const ZH_LAND_SUFFIX = ['丘', '林', '湖', '峰', '谷', '渡', '泉', '原', '崖', '洞穴', '遗迹', '石阵'];

  function makeWorldName(rng) {
    const a = NAME_A[(rng() * NAME_A.length) | 0];
    if (rng() < 0.16) return a + "'" + NAME_C[(rng() * NAME_C.length) | 0];
    const b = rng() < 0.58 ? NAME_B[(rng() * NAME_B.length) | 0] : '';
    return a + b + NAME_C[(rng() * NAME_C.length) | 0];
  }

  function makeTownName(rng, used, tier, allowPort = true) {
    const level = tier === 2 ? 2 : tier === 1 ? 1 : 0;
    const suffixes = allowPort ? ZH_CITY_SUFFIX[level] : ZH_CITY_SUFFIX[level].filter((suffix) => suffix !== '港');
    for (let i = 0; i < 80; i++) {
      const a = ZH_CITY_PREFIX[(rng() * ZH_CITY_PREFIX.length) | 0];
      const b = ZH_CITY_MID[(rng() * ZH_CITY_MID.length) | 0];
      const c = suffixes[(rng() * suffixes.length) | 0];
      const name = a + b + c;
      if (!used.has(name)) {
        used.add(name);
        return name;
      }
    }
    return '无名之地';
  }

  function makeLandmarkName(rng, used) {
    for (let i = 0; i < 80; i++) {
      const a = ZH_LAND_PREFIX[(rng() * ZH_LAND_PREFIX.length) | 0];
      const b = rng() < 0.4 ? ZH_CITY_MID[(rng() * ZH_CITY_MID.length) | 0] : '';
      const c = ZH_LAND_SUFFIX[(rng() * ZH_LAND_SUFFIX.length) | 0];
      const name = a + b + c;
      if (!used.has(name)) {
        used.add(name);
        return name;
      }
    }
    return '无名地标';
  }

  const DEFAULT_BIOME_WEIGHTS = { mountain: 18, hill: 12, plateau: 8, forest: 25, grass: 30, desert: 10, swamp: 5 };
  const GLYPH_DENSITY_MIN = 0.05;
  const GLYPH_DENSITY_MAX = 2.5;

  /* 显式地貌覆盖：区域转换后即使权重为 0 也保持目标地貌 */
  const FORCED_TYPES = { mountain: 1, swamp: 2, desert: 3, forest: 4, grass: 5, hill: 6, plateau: 7 };
  const FORCED_KEYS = [null, 'mountain', 'swamp', 'desert', 'forest', 'grass', 'hill', 'plateau'];

  function largestRemainderPct(values, target) {
    target = target || 100;
    let total = 0;
    for (let i = 0; i < values.length; i++) total += values[i];
    if (total <= 0) return values.map(function () { return 0; });
    const raw = values.map(function (v) { return v / total * target; });
    const out = raw.map(Math.floor);
    let rest = target;
    for (let i = 0; i < out.length; i++) rest -= out[i];
    const order = raw.map(function (v, i) {
      return { i: i, frac: v - Math.floor(v) };
    }).sort(function (a, b) { return b.frac - a.frac; });
    for (let k = 0; k < rest; k++) out[order[k % order.length].i]++;
    return out;
  }

  function defaultBiomeThresholds() {
    return {
      mountainMin: 0.48,
      hillMin: -1,
      desertMax: 0.3,
      grassMax: 0.6,
      swampElevMax: 0.055,
      swampMoistMin: 0.7
    };
  }

  function computeBiomeThresholds(elev, moist, weights, plateauMask) {
    const th = defaultBiomeThresholds();
    const wm = Math.max(0, weights && weights.mountain || 0);
    const wh = Math.max(0, weights && weights.hill || 0);
    const wp = Math.max(0, weights && weights.plateau || 0);
    const wf = Math.max(0, weights && weights.forest || 0);
    const wg = Math.max(0, weights && weights.grass || 0);
    const wd = Math.max(0, weights && weights.desert || 0);
    const ws = Math.max(0, weights && weights.swamp || 0);
    const total = wm + wh + wp + wf + wg + wd + ws;
    if (total <= 0) return th;
    /* 高原是独立台地，不参与其余地貌的高程分位；其余权重按非高原陆地归一化 */
    const restScale = Math.max(1e-6, total - wp);
    const wmE = wm / restScale;
    const whE = wh / restScale;
    const wfE = wf / restScale;
    const wgE = wg / restScale;
    const wdE = wd / restScale;
    const wsE = ws / restScale;

    const land = [];
    for (let i = 0; i < elev.length; i++) {
      if (elev[i] > 0 && (!plateauMask || !plateauMask[i])) land.push(i);
    }
    if (!land.length) return th;

    const byElev = land.slice().sort(function (a, b) { return elev[b] - elev[a]; });
    const mountainCount = Math.round(land.length * wmE);
    th.mountainMin = mountainCount > 0 ? elev[byElev[Math.min(mountainCount, land.length - 1)]] : 2;
    const rest = byElev.slice(mountainCount);
    if (!rest.length) return th;

    const restTotal = wfE + wgE + wdE + wsE + whE || 1;
    let remaining = rest;
    const swampWant = Math.round(rest.length * (wsE / restTotal));
    if (swampWant > 0) {
      const byElevAsc = rest.slice().sort(function (a, b) { return elev[a] - elev[b]; });
      const lowCount = Math.max(1, Math.round(rest.length * 0.45));
      const low = byElevAsc.slice(0, lowCount);
      th.swampElevMax = elev[low[low.length - 1]];
      low.sort(function (a, b) { return moist[b] - moist[a]; });
      const pick = Math.min(swampWant, low.length);
      th.swampMoistMin = moist[low[pick - 1]];
      const swampSet = new Set(low.slice(0, pick));
      remaining = rest.filter(function (i) { return !swampSet.has(i); });
    } else {
      th.swampMoistMin = 2;
    }
    if (!remaining.length) return th;

    const afterSwampTotal = wfE + wgE + wdE + whE || 1;
    const hillWant = Math.round(remaining.length * (whE / afterSwampTotal));
    if (hillWant > 0) {
      const byElevDesc = remaining.slice().sort(function (a, b) { return elev[b] - elev[a]; });
      th.hillMin = elev[byElevDesc[Math.min(hillWant, byElevDesc.length) - 1]];
      const hillSet = new Set(byElevDesc.slice(0, hillWant));
      remaining = remaining.filter(function (i) { return !hillSet.has(i); });
    } else {
      th.hillMin = -1;
    }
    if (!remaining.length) return th;

    const dryTotal = wfE + wgE + wdE;
    if (dryTotal <= 0) {
      th.desertMax = -1;
      th.grassMax = 2;
      return th;
    }
    const byMoist = remaining.slice().sort(function (a, b) { return moist[a] - moist[b]; });
    const desertWant = Math.round(byMoist.length * (wdE / dryTotal));
    const grassWant = Math.round(byMoist.length * (wgE / dryTotal));
    th.desertMax = desertWant > 0 ? moist[byMoist[Math.min(desertWant, byMoist.length) - 1]] : -1;
    const grassEnd = Math.min(byMoist.length - 1, desertWant + grassWant - 1);
    th.grassMax = grassWant > 0 && grassEnd >= 0 ? moist[byMoist[grassEnd]] : th.desertMax;
    if (th.grassMax < th.desertMax) th.grassMax = th.desertMax;
    return th;
  }

  function biomeKey(e, t, m, th) {
    th = th || defaultBiomeThresholds();
    if (e <= 0) return 'water';
    if (e < 0.012) return 'beach';
    const peakMin = Math.min(1.05, th.mountainMin + 0.25);
    if (e > peakMin) return 'peak';
    if (e > th.mountainMin) return 'mountain';
    if (e <= th.swampElevMax && m >= th.swampMoistMin) return 'swamp';
    if (th.hillMin > 0 && e > th.hillMin) return 'hill';
    if (m < th.desertMax) return 'desert';
    if (m < th.grassMax) return 'grass';
    return 'forest';
  }

  /* 温度只影响同一大类的色调（雪原/苔原/雨林/针叶林等），保证统计口径与地貌大类一致 */
  function biomeTone(key, t, m, th, version) {
    th = th || defaultBiomeThresholds();
    version = version || 8;
    if (key === 'mountain') {
      /* v9：雪线收紧，只给真正的高寒山顶留雪，避免整片山地变白 */
      return version >= 9 ? (t < 0.08 ? 'snow' : 'mountain') : (t < 0.2 ? 'snow' : 'mountain');
    }
    /* 丘陵固定使用专属橄榄色，不再借用苔原色，避免与荒漠/荒原混淆 */
    if (key === 'hill') return 'hill';
    if (key === 'plateau') return 'plateau';
    if (key === 'desert') {
      /* v9：荒漠不再被低温一律改成苔原，只有极冷处才让位 */
      if (version >= 9) return t < 0.16 ? 'tundra' : 'desert';
      if (th.desertMax <= 0) return 'desert';
      return t < 0.34 ? 'tundra' : m < th.desertMax * 0.55 ? 'desert' : 'steppe';
    }
    if (key === 'grass') {
      if (version >= 9) return t < 0.12 ? 'snow' : t < 0.32 ? 'tundra' : t > 0.66 ? 'savanna' : 'grass';
      return t < 0.19 ? 'snow' : t < 0.32 ? 'tundra' : t > 0.66 ? 'savanna' : 'grass';
    }
    if (key === 'forest') return t < 0.3 ? 'taiga' : t > 0.68 ? 'rainforest' : 'forest';
    return key;
  }

  /* ================================================================
   * 世界构建
   * ================================================================ */
  function computeShoreDistance(elev) {
    const N = GW * GH;
    const dist = new Int16Array(N);
    const queue = new Int32Array(N);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < N; i++) {
      if (elev[i] <= 0) {
        dist[i] = 0;
        queue[tail++] = i;
      } else {
        dist[i] = -1;
      }
    }
    while (head < tail) {
      const c = queue[head++];
      const cx = c % GW;
      const cy = (c / GW) | 0;
      const nd = dist[c] + 1;
      if (cx > 0 && dist[c - 1] < 0) { dist[c - 1] = nd; queue[tail++] = c - 1; }
      if (cx < GW - 1 && dist[c + 1] < 0) { dist[c + 1] = nd; queue[tail++] = c + 1; }
      if (cy > 0 && dist[c - GW] < 0) { dist[c - GW] = nd; queue[tail++] = c - GW; }
      if (cy < GH - 1 && dist[c + GW] < 0) { dist[c + GW] = nd; queue[tail++] = c + GW; }
    }
    return dist;
  }

  function computeWaterDistance(elev, ownership, nearest) {
    const N = GW * GH;
    const dist = new Int16Array(N);
    const queue = new Int32Array(N);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < N; i++) {
      if (elev[i] > 0) {
        dist[i] = 0;
        if (nearest) nearest[i] = ownership[i];
        queue[tail++] = i;
      } else {
        dist[i] = -1;
      }
    }
    while (head < tail) {
      const c = queue[head++];
      const cx = c % GW;
      const cy = (c / GW) | 0;
      const nd = dist[c] + 1;
      if (cx > 0 && dist[c - 1] < 0) { dist[c - 1] = nd; queue[tail++] = c - 1; if (nearest) nearest[c - 1] = nearest[c]; }
      if (cx < GW - 1 && dist[c + 1] < 0) { dist[c + 1] = nd; queue[tail++] = c + 1; if (nearest) nearest[c + 1] = nearest[c]; }
      if (cy > 0 && dist[c - GW] < 0) { dist[c - GW] = nd; queue[tail++] = c - GW; if (nearest) nearest[c - GW] = nearest[c]; }
      if (cy < GH - 1 && dist[c + GW] < 0) { dist[c + GW] = nd; queue[tail++] = c + GW; if (nearest) nearest[c + GW] = nearest[c]; }
    }
    return dist;
  }

  /* ================================================================
   * 地貌区域：海、湖、山脉、森林、荒漠、草原、沼泽
   * ================================================================ */
  const REGION_LABELS = {
    mountain: '山脉',
    hill: '丘陵',
    plateau: '高原',
    forest: '森林',
    desert: '荒漠',
    grass: '草原',
    swamp: '沼泽',
    unassigned: '未分配陆地',
    ocean: '海洋',
    lake: '湖泊'
  };

  const REGION_PARAMS = {
    mountain: [
      { key: 'density', label: '山脉密度', min: 0.2, max: 1.8, step: 0.05 },
      { key: 'height', label: '山体高度', min: 0.5, max: 1.8, step: 0.05 }
    ],
    hill: [
      { key: 'density', label: '丘陵密度', min: 0.2, max: 1.8, step: 0.05 },
      { key: 'relief', label: '起伏程度', min: 0.4, max: 1.6, step: 0.05 }
    ],
    plateau: [
      { key: 'density', label: '高原密度', min: 0.2, max: 1.8, step: 0.05 },
      { key: 'height', label: '台面高度', min: 0.5, max: 1.6, step: 0.05 }
    ],
    forest: [
      { key: 'density', label: '林木密度', min: 0.2, max: 1.8, step: 0.05 },
      { key: 'size', label: '树木大小', min: 0.6, max: 1.6, step: 0.05 }
    ],
    desert: [
      { key: 'aridity', label: '干旱程度', min: 0.2, max: 1.8, step: 0.05 },
      { key: 'dune', label: '沙丘密度', min: 0, max: 1.8, step: 0.05 }
    ],
    grass: [
      { key: 'density', label: '草木密度', min: 0, max: 1.8, step: 0.05 },
      { key: 'lush', label: '丰茂程度', min: 0.4, max: 1.6, step: 0.05 }
    ],
    swamp: [
      { key: 'wetness', label: '沼泽湿度', min: 0.3, max: 1.8, step: 0.05 },
      { key: 'reeds', label: '芦苇密度', min: 0, max: 1.8, step: 0.05 }
    ],
    unassigned: [],
    ocean: [{ key: 'depth', label: '海洋深度', min: 0.5, max: 1.6, step: 0.05 }],
    lake: [{ key: 'depth', label: '湖泊深度', min: 0.5, max: 1.6, step: 0.05 }]
  };

  function defaultRegionParams(type) {
    const params = {};
    const defs = REGION_PARAMS[type] || [];
    for (let i = 0; i < defs.length; i++) params[defs[i].key] = 1;
    return params;
  }

  function identifyRegion(region, cell) {
    if (!region.uid) {
      region.uid = createLocalId();
      region.anchor = cell ?? region.cells[0];
    }
    return region.uid;
  }

  function getRegionSettings(regions) {
    return regions.filter(function (region) { return region.uid; }).map(function (region) {
      return {
        uid: region.uid, cell: region.anchor, type: region.type,
        name: region.name, params: { ...region.params }
      };
    });
  }

  function restoreRegionSettings(model, settings) {
    for (const saved of settings) {
      const region = model.regions[model.cellRegion[saved.cell]];
      if (!region || region.type !== saved.type || region.uid) continue;
      const custom = saved.uid || saved.name || Object.values(saved.params).some(function (value) { return value !== 1; });
      if (!custom) continue;
      region.uid = saved.uid || createLocalId();
      region.anchor = saved.cell;
      region.name = saved.name;
      region.params = { ...saved.params };
    }
  }

  function transferRegionSettings(oldGrid, oldRegions, grid, regions) {
    const overlaps = new Map();
    for (let i = 0; i < grid.length; i++) {
      const oldId = oldGrid[i];
      if (!oldRegions[oldId]?.uid) continue;
      let counts = overlaps.get(oldId);
      if (!counts) overlaps.set(oldId, counts = new Map());
      const rid = grid[i];
      counts.set(rid, (counts.get(rid) || 0) + 1);
    }

    const assignments = new Map();
    let merges = 0;
    for (const [oldId, counts] of overlaps) {
      const old = oldRegions[oldId];
      const anchorRegion = grid[old.anchor];
      let target = anchorRegion;
      if (regions[anchorRegion]?.type !== old.type) {
        // 原地貌仍存在时，优先保留重叠面积最大的同类区域。
        target = -1;
        let bestScore = -1;
        for (const [rid, count] of counts) {
          const score = count + (regions[rid].type === old.type ? grid.length : 0);
          if (score > bestScore) {
            target = rid;
            bestScore = score;
          }
        }
      }
      const count = counts.get(target);
      const previous = assignments.get(target);
      if (previous) merges++;
      if (!previous || count > previous.count) assignments.set(target, { old: old, count: count });
    }
    for (const [rid, { old }] of assignments) {
      const region = regions[rid];
      region.uid = old.uid;
      region.anchor = grid[old.anchor] === rid ? old.anchor : region.cells[0];
      region.name = old.name;
      if (region.type === old.type) region.params = { ...old.params };
    }
    return merges;
  }

  function classifyLand(e, t, m, th) {
    th = th || defaultBiomeThresholds();
    if (e > th.mountainMin) return 1;
    if (e <= th.swampElevMax && m >= th.swampMoistMin) return 2;
    if (th.hillMin > 0 && e > th.hillMin) return 6;
    if (m < th.desertMax) return 3;
    if (m < th.grassMax) return 5;
    return 4;
  }

  function segmentRegions(model, savedSettings) {
    const N = GW * GH;
    const elev = model.elev;
    const temp = model.temp;
    const moist = model.moist;
    const oceanFlag = model.oceanFlag;
    const forced = model.forced;
    const fields = model.biomeMode === 'climate' || model.biomeMode === 'ratio'
      ? terrainEngine.terrainFields(model, GW, GH) : null;
    const cls = fields ? fields.classes : new Int8Array(N);
    if (!fields) {
      for (let i = 0; i < N; i++) {
        if (elev[i] > 0) cls[i] = forced && forced[i] > 0 ? forced[i] : classifyLand(elev[i], temp[i], moist[i], model.biomeThresholds);
      }
    }
    model.terrainFields = fields;
    model.ratioClasses = fields?.ratios;
    model.landClasses = cls;

    /* 区分海洋、内海与湖泊：与图框相连、由海洋笔强制标记，
       或 v6 起"不触边但面积 ≥ 图幅 1.5%"的大水域算海（中央内海不再被当成淡水湖）。 */
    const waterVersion = model.generation?.generatorVersion ?? GENERATOR_VERSION;
    const waterType = new Uint8Array(N);
    const inlandSeaFlag = new Uint8Array(N);
    const seen = new Uint8Array(N);
    const queue = new Int32Array(N);
    const inlandSeaMin = Math.round(N * INLAND_SEA_SHARE);
    for (let s = 0; s < N; s++) {
      if (cls[s] !== 0 || seen[s]) continue;
      let head = 0;
      let tail = 0;
      queue[tail++] = s;
      seen[s] = 1;
      let touchesBorder = false;
      let forcedOcean = false;
      let forcedLake = false;
      while (head < tail) {
        const c = queue[head++];
        const cx = c % GW;
        const cy = (c / GW) | 0;
        if ((cx === 0 || cy === 0 || cx === GW - 1 || cy === GH - 1) && !model.lakeEdges?.[c]) touchesBorder = true;
        if (model.lakeEdges?.[c]) forcedLake = true;
        if (oceanFlag && oceanFlag[c]) forcedOcean = true;
        if (cx > 0 && !seen[c - 1] && cls[c - 1] === 0) { seen[c - 1] = 1; queue[tail++] = c - 1; }
        if (cx < GW - 1 && !seen[c + 1] && cls[c + 1] === 0) { seen[c + 1] = 1; queue[tail++] = c + 1; }
        if (cy > 0 && !seen[c - GW] && cls[c - GW] === 0) { seen[c - GW] = 1; queue[tail++] = c - GW; }
        if (cy < GH - 1 && !seen[c + GW] && cls[c + GW] === 0) { seen[c + GW] = 1; queue[tail++] = c + GW; }
      }
      const bigInland = waterVersion >= 6 && !forcedLake && tail >= inlandSeaMin;
      const isOcean = touchesBorder || forcedOcean || bigInland;
      if (bigInland && !touchesBorder && !forcedOcean) {
        for (let k = 0; k < tail; k++) inlandSeaFlag[queue[k]] = 1;
      }
      for (let k = 0; k < tail; k++) waterType[queue[k]] = isOcean ? 1 : 2;
    }

    const keyOf = function (i) {
      return cls[i] === 0 ? 100 + waterType[i] : cls[i];
    };

    const oldGrid = model.cellRegion;
    const oldRegions = model.regions;
    const grid = new Int32Array(N);
    grid.fill(-1);
    let regions = [];
    const localQueue = new Int32Array(N);
    const TYPE_NAMES = terrainEngine.KEYS;

    for (let s = 0; s < N; s++) {
      if (grid[s] !== -1) continue;
      const key = keyOf(s);
      const type = cls[s] === 0 ? (waterType[s] === 1 ? 'ocean' : 'lake') : TYPE_NAMES[cls[s]];
      const rid = regions.length;
      let head = 0;
      let tail = 0;
      localQueue[tail++] = s;
      grid[s] = rid;
      const cells = [];
      while (head < tail) {
        const c = localQueue[head++];
        cells.push(c);
        const cx = c % GW;
        const cy = (c / GW) | 0;
        if (cx > 0) {
          const j = c - 1;
          if (grid[j] === -1 && keyOf(j) === key) { grid[j] = rid; localQueue[tail++] = j; }
        }
        if (cx < GW - 1) {
          const j = c + 1;
          if (grid[j] === -1 && keyOf(j) === key) { grid[j] = rid; localQueue[tail++] = j; }
        }
        if (cy > 0) {
          const j = c - GW;
          if (grid[j] === -1 && keyOf(j) === key) { grid[j] = rid; localQueue[tail++] = j; }
        }
        if (cy < GH - 1) {
          const j = c + GW;
          if (grid[j] === -1 && keyOf(j) === key) { grid[j] = rid; localQueue[tail++] = j; }
        }
      }
      const region = {
        id: rid,
        type: type,
        cells: cells,
        area: cells.length,
        name: '',
        params: defaultRegionParams(type)
      };
      if (inlandSeaFlag[s]) region.inlandSea = true;
      regions.push(region);
    }

    /* v8：把 <12 格的陆地碎片并入同类型面积最大的邻区，减少 2700+ 个碎块带来的符号/图例噪声。
       水域保持原样，避免内海与湖泊被跨类型吞并。 */
    if (waterVersion >= 8) {
      const absorbed = new Map();
      for (const region of regions) {
        if (region.area >= 12 || !region.cells.length || cls[region.cells[0]] === 0) continue;
        const counts = new Map();
        for (const c of region.cells) {
          const cx = c % GW;
          const cy = (c / GW) | 0;
          const neighbors = [
            cx > 0 ? c - 1 : -1, cx < GW - 1 ? c + 1 : -1,
            cy > 0 ? c - GW : -1, cy < GH - 1 ? c + GW : -1
          ];
          for (const n of neighbors) {
            if (n < 0) continue;
            const other = grid[n];
            if (other < 0 || other === region.id || absorbed.has(other)) continue;
            const target = regions[other];
            if (!target || target.type !== region.type || target.area < region.area) continue;
            counts.set(other, (counts.get(other) || 0) + 1);
          }
        }
        if (!counts.size) continue;
        let best = -1;
        let bestCount = 0;
        for (const [id, count] of counts) if (count > bestCount) { best = id; bestCount = count; }
        const target = regions[best];
        for (const c of region.cells) {
          grid[c] = best;
          target.cells.push(c);
        }
        target.area += region.area;
        absorbed.set(region.id, best);
      }
      if (absorbed.size) {
        const kept = regions.filter(function (region) { return !absorbed.has(region.id); });
        const remap = new Int32Array(regions.length);
        kept.forEach(function (region, index) { remap[region.id] = index; region.id = index; });
        for (let i = 0; i < N; i++) if (grid[i] >= 0) grid[i] = remap[grid[i]];
        regions = kept;
      }
    }

    model.cellRegion = grid;
    model.regions = regions;
    model.waterType = waterType;
    model.inlandSeaFlag = inlandSeaFlag;
    if (savedSettings !== undefined) {
      restoreRegionSettings(model, savedSettings);
      return 0;
    }
    return oldGrid && oldRegions ? transferRegionSettings(oldGrid, oldRegions, grid, regions) : 0;
  }

  function buildFeatureGlyphs(model) {
    const elev = model.elev;
    const seed = model.seed >>> 0;
    const sx = CW / (GW - 1);
    const sy = CH / (GH - 1);
    const mountains = [];
    const hills = [];
    const plateaus = [];
    const forests = [];
    const dunes = [];
    const tufts = [];
    const reeds = [];
    const pools = [];
    const limit = 3800;
    const cellDensity = model.glyphDensity;
    /* 单元格符号密度：稠密笔/稀疏笔在此基础上放大或缩小出现概率 */
    const glyphProb = function (i, base) {
      const d = cellDensity ? cellDensity[i] : 1;
      return clamp(base * (d === undefined ? 1 : d), 0, 1);
    };

    /* 区域按最小格序、格按索引升序遍历：局部重算后框外的符号位置保持稳定，
       否则区域顺序一变，接近上限的那批符号会在框外整片增减。 */
    const orderedRegions = model.regions.slice().sort(function (a, b) {
      const ka = a.cells.length ? a.cells[0] : 0;
      const kb = b.cells.length ? b.cells[0] : 0;
      return ka - kb;
    });

    for (let r = 0; r < orderedRegions.length; r++) {
      const region = orderedRegions[r];
      if (region.area < 10) continue;
      const params = region.params;
      const cells = region.cells.length > 1
        ? region.cells.slice().sort(function (a, b) { return a - b; })
        : region.cells;

      if (region.type === 'mountain') {
        const baseProb = clamp(0.36 * params.density, 0, 0.75);
        for (let k = 0; k < cells.length && mountains.length < limit; k++) {
          const i = cells[k];
          const gx = i % GW;
          const gy = (i / GW) | 0;
          if (gx % 3 !== 0 || gy % 3 !== 0) continue;
          const e = elev[i];
          if (e < 0.46) continue;
          if (hash2(gx, gy, seed + 77) > glyphProb(i, baseProb)) continue;
          const jx = (hash2(gx, gy, seed + 11) - 0.5) * 2.0;
          const jy = (hash2(gx, gy, seed + 12) - 0.5) * 2.0;
          mountains.push({
            x: (gx + jx) * sx,
            y: (gy + jy) * sy,
            size: (6 + smoothstep(0.46, 0.97, e) * 9 + hash2(gx, gy, seed + 31) * 3) * clamp(params.height, 0.5, 1.8),
            snow: e > 0.8 || params.height > 1.35
          });
        }
      } else if (region.type === 'hill') {
        const baseProb = clamp(0.28 * params.density, 0, 0.62);
        const reliefScale = clamp(params.relief, 0.4, 1.6);
        for (let k = 0; k < cells.length && hills.length < 2800; k++) {
          const i = cells[k];
          const gx = i % GW;
          const gy = (i / GW) | 0;
          if (gx % 3 !== 0 || gy % 3 !== 0) continue;
          if (elev[i] < 0.02) continue;
          if (hash2(gx, gy, seed + 811) > glyphProb(i, baseProb)) continue;
          const jx = (hash2(gx, gy, seed + 43) - 0.5) * 2.0;
          const jy = (hash2(gx, gy, seed + 47) - 0.5) * 2.0;
          hills.push({
            x: (gx + jx) * sx,
            y: (gy + jy) * sy,
            size: (4.5 + hash2(gx, gy, seed + 53) * 3.2) * reliefScale
          });
        }
      } else if (region.type === 'plateau') {
        const baseProb = clamp(0.26 * params.density, 0, 0.62);
        const heightScale = clamp(params.height, 0.5, 1.6);
        for (let k = 0; k < cells.length && plateaus.length < 2200; k++) {
          const i = cells[k];
          const gx = i % GW;
          const gy = (i / GW) | 0;
          if (gx % 4 !== 0 || gy % 4 !== 0) continue;
          if (elev[i] < 0.03) continue;
          if (hash2(gx, gy, seed + 1201) > glyphProb(i, baseProb)) continue;
          const jx = (hash2(gx, gy, seed + 97) - 0.5) * 2.4;
          const jy = (hash2(gx, gy, seed + 101) - 0.5) * 2.4;
          plateaus.push({
            x: (gx + jx) * sx,
            y: (gy + jy) * sy,
            size: (4.5 + hash2(gx, gy, seed + 103) * 2.6) * heightScale
          });
        }
      } else if (region.type === 'forest') {
        const baseProb = clamp(0.5 * params.density, 0, 0.9);
        const sizeScale = clamp(params.size, 0.6, 1.6);
        for (let k = 0; k < cells.length && forests.length < limit; k++) {
          const i = cells[k];
          const gx = i % GW;
          const gy = (i / GW) | 0;
          if (gx % 3 !== 0 || gy % 3 !== 0) continue;
          if (elev[i] < 0.02) continue;
          if (hash2(gx, gy, seed + 991) > glyphProb(i, baseProb)) continue;
          const jx = (hash2(gx, gy, seed + 17) - 0.5) * 1.8;
          const jy = (hash2(gx, gy, seed + 19) - 0.5) * 1.8;
          forests.push({
            x: (gx + jx) * sx,
            y: (gy + jy) * sy,
            size: (2.4 + hash2(gx, gy, seed + 41) * 1.8) * sizeScale
          });
        }
      } else if (region.type === 'desert') {
        const baseProb = clamp(0.38 * params.dune, 0, 0.85);
        for (let k = 0; k < cells.length && dunes.length < 1800; k++) {
          const i = cells[k];
          const gx = i % GW;
          const gy = (i / GW) | 0;
          if (gx % 4 !== 0 || gy % 4 !== 0) continue;
          if (hash2(gx, gy, seed + 613) > glyphProb(i, baseProb)) continue;
          const jx = (hash2(gx, gy, seed + 23) - 0.5) * 2.2;
          const jy = (hash2(gx, gy, seed + 29) - 0.5) * 2.2;
          dunes.push({
            x: (gx + jx) * sx,
            y: (gy + jy) * sy,
            size: 5 + hash2(gx, gy, seed + 37) * 4
          });
        }
      } else if (region.type === 'grass') {
        const baseProb = clamp(0.42 * params.density, 0, 0.85);
        for (let k = 0; k < cells.length && tufts.length < 2600; k++) {
          const i = cells[k];
          const gx = i % GW;
          const gy = (i / GW) | 0;
          if (gx % 5 !== 0 || gy % 5 !== 0) continue;
          if (hash2(gx, gy, seed + 733) > glyphProb(i, baseProb)) continue;
          const jx = (hash2(gx, gy, seed + 43) - 0.5) * 2.4;
          const jy = (hash2(gx, gy, seed + 47) - 0.5) * 2.4;
          tufts.push({
            x: (gx + jx) * sx,
            y: (gy + jy) * sy,
            size: 2.6 + hash2(gx, gy, seed + 53) * 1.8
          });
        }
      } else if (region.type === 'swamp') {
        const baseProb = clamp(0.45 * params.reeds, 0, 0.85);
        for (let k = 0; k < cells.length && reeds.length < 1800; k++) {
          const i = cells[k];
          const gx = i % GW;
          const gy = (i / GW) | 0;
          if (gx % 4 !== 0 || gy % 4 !== 0) continue;
          if (hash2(gx, gy, seed + 877) > glyphProb(i, baseProb)) continue;
          const jx = (hash2(gx, gy, seed + 59) - 0.5) * 2.2;
          const jy = (hash2(gx, gy, seed + 61) - 0.5) * 2.2;
          reeds.push({
            x: (gx + jx) * sx,
            y: (gy + jy) * sy,
            size: 3 + hash2(gx, gy, seed + 67) * 2
          });
        }
        const basePoolProb = clamp(0.34 * params.wetness, 0, 0.8);
        for (let k = 0; k < cells.length && pools.length < 1200; k++) {
          const i = cells[k];
          const gx = i % GW;
          const gy = (i / GW) | 0;
          if (gx % 5 !== 0 || gy % 5 !== 0) continue;
          if (hash2(gx, gy, seed + 919) > glyphProb(i, basePoolProb)) continue;
          const jx = (hash2(gx, gy, seed + 71) - 0.5) * 2.6;
          const jy = (hash2(gx, gy, seed + 73) - 0.5) * 2.6;
          pools.push({
            x: (gx + jx) * sx,
            y: (gy + jy) * sy,
            rx: 3 + hash2(gx, gy, seed + 79) * 5,
            ry: 1.6 + hash2(gx, gy, seed + 83) * 2.4
          });
        }
      }
    }

    model.mountains = mountains;
    model.hills = hills;
    model.plateaus = plateaus;
    model.forests = forests;
    model.dunes = dunes;
    model.tufts = tufts;
    model.reeds = reeds;
    model.pools = pools;
    model.glyphRevision = (model.glyphRevision || 0) + 1;
  }

  function regionDistanceField(model, types) {
    const N = GW * GH;
    const dist = new Int16Array(N);
    const queue = new Int32Array(N);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < N; i++) {
      const rid = model.cellRegion ? model.cellRegion[i] : -1;
      const r = rid >= 0 ? model.regions[rid] : null;
      if (r && types.indexOf(r.type) >= 0) {
        dist[i] = 0;
        queue[tail++] = i;
      } else {
        dist[i] = -1;
      }
    }
    while (head < tail) {
      const c = queue[head++];
      const cx = c % GW;
      const cy = (c / GW) | 0;
      const nd = dist[c] + 1;
      if (cx > 0 && dist[c - 1] < 0) { dist[c - 1] = nd; queue[tail++] = c - 1; }
      if (cx < GW - 1 && dist[c + 1] < 0) { dist[c + 1] = nd; queue[tail++] = c + 1; }
      if (cy > 0 && dist[c - GW] < 0) { dist[c - GW] = nd; queue[tail++] = c - GW; }
      if (cy < GH - 1 && dist[c + GW] < 0) { dist[c + GW] = nd; queue[tail++] = c + GW; }
    }
    return dist;
  }

  function updateCitySite(map, city) {
    const cell = cellIndexAt(city.x, city.y);
    city.cell = cell;
    city.flooded = map.elev[cell] <= 0;
    city.coastal = !city.flooded && map.oceanDistance[cell] >= 0 &&
      map.oceanDistance[cell] <= distanceCells(map, 15);
    city.nearLake = !city.flooded && map.lakeDistance[cell] >= 0 &&
      map.lakeDistance[cell] <= distanceCells(map, 30);
    if (map.cellContinent && map.cellContinent[cell] >= 0) city.continent = map.cellContinent[cell];
  }

  function computeCitySlots(model, count, seed, reserved = []) {
    if (!count) return [];
    const rng = mulberry32(seed >>> 0);
    const lakeDist = model.lakeDistance;
    const oceanDist = model.oceanDistance;
    const candidates = [];

    for (let gy = 8; gy < GH - 8; gy += 3) {
      for (let gx = 8; gx < GW - 8; gx += 3) {
        const i = gy * GW + gx;
        const e = model.elev[i];
        if (e < 0.02 || e > 0.34) continue;
        const rid = model.cellRegion[i];
        const region = rid >= 0 ? model.regions[rid] : null;
        if (!region) continue;
        const t = region.type;
        if (t === 'mountain' || t === 'desert' || t === 'swamp' || t === 'ocean' || t === 'lake') continue;

        let minE = 1;
        let maxE = -1;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const ee = model.elev[(gy + dy) * GW + gx + dx];
            if (ee < minE) minE = ee;
            if (ee > maxE) maxE = ee;
          }
        }
        const rough = maxE - minE;
        if (rough > 0.2) continue;
        if (reserved.some(function (city) {
          return Math.hypot(city.x - gx / (GW - 1) * CW, city.y - gy / (GH - 1) * CH) < 18;
        })) continue;

        const coastal = oceanDist[i] >= 0 && oceanDist[i] <= 3;
        const fresh = lakeDist[i] >= 0 && lakeDist[i] <= 6;
        const biomeScore = t === 'grass' ? 1 : t === 'forest' ? 0.82 : 0.7;
        const flat = clamp(1 - rough / 0.2, 0, 1);
        const regionScore = clamp(region.area / 600, 0, 1);
        const score = 0.32 * rng()
          + 0.22 * biomeScore
          + 0.18 * (fresh ? 1 : 0)
          + 0.1 * (coastal ? 1 : 0)
          + 0.12 * flat
          + 0.08 * regionScore;
        candidates.push({ gx: gx, gy: gy, i: i, score: score, coastal: coastal, used: false });
      }
    }
    candidates.sort(function (a, b) { return b.score - a.score; });

    const slots = [];
    const picked = [];
    const coastalQuota = Math.max(1, Math.round(count * 0.3));
    let coastalCount = 0;

    const farEnough = function (c, minD) {
      for (let k = 0; k < picked.length; k++) {
        const dx = picked[k].gx - c.gx;
        const dy = picked[k].gy - c.gy;
        if (dx * dx + dy * dy < minD * minD) return false;
      }
      return true;
    };

    const radii = [26, 20, 14, 9, 6];
    for (let ri = 0; ri < radii.length && slots.length < count; ri++) {
      const minD = radii[ri];
      const allowOverflow = ri >= radii.length - 2;
      for (let pass = 0; pass < 2 && slots.length < count; pass++) {
        for (let k = 0; k < candidates.length && slots.length < count; k++) {
          const c = candidates[k];
          if (c.used) continue;
          if (pass === 0 && !c.coastal) continue;
          if (c.coastal && !allowOverflow && coastalCount >= coastalQuota) continue;
          if (!farEnough(c, minD)) continue;
          c.used = true;
          picked.push(c);
          if (c.coastal) coastalCount++;
          slots.push({
            x: (c.gx / (GW - 1)) * CW,
            y: (c.gy / (GH - 1)) * CH,
            cell: c.i,
            coastal: c.coastal,
            score: c.score
          });
        }
      }
    }
    slots.sort(function (a, b) { return b.score - a.score; });
    return slots;
  }

  const CONTOUR_EDGES = {
    1: [[3, 2]],
    2: [[2, 1]],
    3: [[3, 1]],
    4: [[0, 1]],
    5: [[3, 0], [2, 1]],
    6: [[0, 2]],
    7: [[3, 0]],
    8: [[3, 0]],
    9: [[0, 2]],
    10: [[3, 2], [0, 1]],
    11: [[0, 1]],
    12: [[3, 1]],
    13: [[2, 1]],
    14: [[3, 2]]
  };

  function traceContours(elev, threshold, segments) {
    const sx = CW / (GW - 1);
    const sy = CH / (GH - 1);
    function edgeXY(edge, va, vb, vc, vd, gx, gy) {
      let t;
      if (edge === 0) { t = va / (va - vb); return [gx + t, gy]; }
      if (edge === 1) { t = vb / (vb - vc); return [gx + 1, gy + t]; }
      if (edge === 2) { t = vd / (vd - vc); return [gx + t, gy + 1]; }
      t = va / (va - vd);
      return [gx, gy + t];
    }

    for (let gy = 0; gy < GH - 1; gy++) {
      for (let gx = 0; gx < GW - 1; gx++) {
        const va = elev[gy * GW + gx] - threshold;
        const vb = elev[gy * GW + gx + 1] - threshold;
        const vc = elev[(gy + 1) * GW + gx + 1] - threshold;
        const vd = elev[(gy + 1) * GW + gx] - threshold;
        const idx = (va > 0 ? 8 : 0) | (vb > 0 ? 4 : 0) | (vc > 0 ? 2 : 0) | (vd > 0 ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        const pairs = CONTOUR_EDGES[idx];
        if (!pairs) continue;
        for (let p = 0; p < pairs.length; p++) {
          const a = edgeXY(pairs[p][0], va, vb, vc, vd, gx, gy);
          const b = edgeXY(pairs[p][1], va, vb, vc, vd, gx, gy);
          segments.push(a[0] * sx, a[1] * sy, b[0] * sx, b[1] * sy);
        }
      }
    }
  }

  function deriveFeatures(model, regionSettings) {
    const N = GW * GH;
    const elev = model.elev;
    const temp = model.temp;
    const moist = model.moist;

    const merges = segmentRegions(model, regionSettings);
    model.hydroSignature = (model.generation?.generatorVersion ?? GENERATOR_VERSION) >= 7
      ? hydrology.drainageSignatureV2(elev, moist, temp, model.oceanFlag, model.lakeEdges)
      : hydrology.drainageSignature(elev, moist, model.oceanFlag, model.lakeEdges);
    model.oceanDistance = regionDistanceField(model, ['ocean']);
    model.lakeDistance = regionDistanceField(model, ['lake']);
    for (const city of model.cities) updateCitySite(model, city);

    /* 山体阴影 */
    const shade = new Float32Array(N);
    for (let gy = 1; gy < GH - 1; gy++) {
      for (let gx = 1; gx < GW - 1; gx++) {
        const i = gy * GW + gx;
        const dx = elev[i - 1] - elev[i + 1];
        const dy = elev[i - GW] - elev[i + GW];
        shade[i] = clamp(0.5 + (dx + dy) * 5.5, 0.12, 0.95);
      }
    }

    /* 区域地貌符号（山脉/森林/沙丘/草丛/芦苇） */
    buildFeatureGlyphs(model);

    const segments = [];
    traceContours(elev, 0, segments);

    let landCount = 0;
    for (let i = 0; i < N; i++) if (elev[i] > 0) landCount++;

    model.shade = shade;
    model.coast = segments;
    model.landFraction = landCount / N;
    if (model.generation?.generatorVersion >= 11) markSaltLakes(model);
    model.areaStats = summarizeAreas(model, landCount);
    model.terrainRevision = (model.terrainRevision || 0) + 1;
    return merges;
  }

  function terrainToneAt(map, cell) {
    const e = map.elev[cell];
    const version = (map.generation && map.generation.generatorVersion) || GENERATOR_VERSION;
    const key = terrainEngine.KEYS[map.landClasses[cell]];
    if (!key) return map.waterType[cell] === 2 ? 'lake' : 'water';
    if (!map.forced[cell] && e < 0.012 && map.oceanDistance[cell] >= 0 && map.oceanDistance[cell] <= 2) return 'beach';
    if (key === 'mountain' && map.temp[cell] >= 0.2 && e > map.biomeThresholds.mountainMin + 0.25) return 'peak';
    if (version >= 9 && key === 'mountain' && map.temp[cell] < 0.08 && e > 0.75) return 'snow';
    return biomeTone(key, map.temp[cell], map.moist[cell], map.biomeThresholds, version);
  }

  function summarizeAreas(map, land) {
    const counts = { mountain: 0, hill: 0, plateau: 0, forest: 0, grass: 0, swamp: 0, desert: 0, unassigned: 0 };
    let lake = 0;
    let lakeCount = 0;
    let saltLake = 0;
    let saltLakeCount = 0;
    let ocean = 0;
    for (const region of map.regions) {
      if (region.type === 'lake') {
        lake += region.area;
        lakeCount++;
        if (region.salt) {
          saltLake += region.area;
          saltLakeCount++;
        }
      } else if (region.type === 'ocean') {
        ocean += region.area;
      } else {
        counts[region.type] += region.area;
      }
    }
    let shore = 0;
    let snow = 0;
    for (let i = 0; i < map.elev.length; i++) {
      if (!map.landClasses[i]) continue;
      const tone = terrainToneAt(map, i);
      if (tone === 'beach') shore++;
      if (tone === 'snow') snow++;
    }
    return { land, ocean, lake, lakeCount, saltLake, saltLakeCount, counts, shore, snow };
  }

  /* 可选：按高程与湿度自动布置河流（默认不在生成时启用） */
  function hydrologyFields(map, version) {
    const metrics = map.metrics || generationMetrics(currentMetrics(), version);
    return {
      width: metrics.GW, height: metrics.GH, canvasWidth: metrics.CW, canvasHeight: metrics.CH,
      cellKm: metrics.cellKm, elevation: map.elev, moisture: map.moist, temperature: map.temp,
      waterType: map.waterType, cellRegion: map.cellRegion, regions: map.regions,
      islandTerritories: version >= 13 && map.terrainType === 'archipelago' ? identifyContinents(map) : null
    };
  }

  function generateRivers(map, legacy = false) {
    const version = map.generation?.generatorVersion ?? map.generatorVersion ?? GENERATOR_VERSION;
    if (version >= 7 && !legacy) {
      /* v7：新河网一次返回 reach、河网、盐湖；盐湖标记直接写回 region */
      const fields = hydrologyFields(map, version);
      const result = version >= 11 ? hydrology.buildConnectedHydrology(fields, {
        balanceWater: version >= 12, spaceTributaries: version >= 13
      })
        : hydrology.buildHydrology(fields, { refillBudget: version >= 9 });
      map.riverNetworks = result.networks;
      map.saltLakes = result.saltLakes;
      map.riverDensity = result.density;
      /* 盐湖标记是在河流分析里写回 region 的，面积统计要跟着刷新 */
      if (map.areaStats && map.landFraction) {
        map.areaStats = summarizeAreas(map, Math.round(map.landFraction * GW * GH));
      }
      return result.rivers;
    }
    if (version < 3 || legacy) return generateLegacyRivers(map);
    return hydrology.riverNetwork({
      width: GW, height: GH, canvasWidth: CW, canvasHeight: CH,
      elevation: map.elev, moisture: map.moist, waterType: map.waterType
    });
  }

  function populateAutomaticRivers(map) {
    map.rivers = generateRivers(map);
    map.riverSignature = map.hydroSignature;
    /* v6 起重算河流也要同步刷新河谷距离场，城邦规划器才能吃到淡水加成 */
    if ((map.generation?.generatorVersion ?? GENERATOR_VERSION) >= 6) {
      map.riverProximity = rasterizeRivers(map);
    }
  }

  function riversNeedRebuild(map) {
    return (map.rivers.length > 0 || map.riverSignature !== undefined) &&
      map.riverSignature !== map.hydroSignature;
  }

  function generateLegacyRivers(m) {
    const N = GW * GH;
    const elev = m.elev;
    const moist = m.moist;
    const sx = CW / (GW - 1);
    const sy = CH / (GH - 1);
    const order = [];
    for (let i = 0; i < N; i++) if (elev[i] > 0.004) order.push(i);
    if (!order.length) return [];
    order.sort(function (a, b) { return elev[b] - elev[a]; });

    const downhill = new Int32Array(N);
    downhill.fill(-1);
    for (let k = 0; k < order.length; k++) {
      const i = order[k];
      const gx = i % GW;
      const gy = (i / GW) | 0;
      let best = -1;
      let bestE = elev[i];
      for (let dy = -1; dy <= 1; dy++) {
        const yy = gy + dy;
        if (yy < 0 || yy >= GH) continue;
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const xx = gx + dx;
          if (xx < 0 || xx >= GW) continue;
          const j = yy * GW + xx;
          if (elev[j] < bestE - 1e-5) {
            bestE = elev[j];
            best = j;
          }
        }
      }
      downhill[i] = best;
    }

    const flow = new Float32Array(N);
    for (let k = 0; k < order.length; k++) {
      const i = order[k];
      flow[i] += 0.5 + moist[i] * 0.9;
      const d = downhill[i];
      if (d >= 0) flow[d] += flow[i];
    }

    const used = new Uint8Array(N);
    const target = clamp(Math.round(order.length / 1200), 4, 18);
    const sources = order.slice().sort(function (a, b) { return flow[b] - flow[a]; });
    const rivers = [];
    for (let s = 0; s < sources.length && rivers.length < target; s++) {
      const src = sources[s];
      if (used[src]) continue;
      if (flow[src] < 8) break;
      const cells = [src];
      let cur = src;
      let guard = 0;
      while (guard++ < 1400) {
        const next = downhill[cur];
        if (next < 0 || used[next]) break;
        cells.push(next);
        if (elev[next] <= 0) break;
        cur = next;
      }
      const last = cells[cells.length - 1];
      if (cells.length < 10 || elev[last] > 0) continue;
      for (let k = 0; k < cells.length; k++) used[cells[k]] = 1;
      const maxFlow = flow[src] || 1;
      const step = cells.length > 80 ? 3 : cells.length > 30 ? 2 : 1;
      const points = [];
      for (let k = 0; k < cells.length; k += step) {
        const c = cells[k];
        points.push({
          x: (c % GW) * sx,
          y: ((c / GW) | 0) * sy,
          w: 0.6 + clamp(Math.sqrt(flow[c] / maxFlow) * 2.6, 0, 2.8)
        });
      }
      points.push({
        x: (last % GW) * sx,
        y: ((last / GW) | 0) * sy,
        w: 0.6 + clamp(Math.sqrt(flow[last] / maxFlow) * 2.8, 0, 2.8)
      });
      if (points.length >= 2) rivers.push({ points: points, scale: 1, derived: true });
    }
    return rivers;
  }

  /* ---------- 大陆场 ----------
   * 三档大陆数 1 / 2 / 4。override 接受 'auto' 或具体数字（模板用）。
   * 非"大陆与海洋"的地形结构固定，不参与这里的换算。 */
  function resolveContinentCount(terrain, presetId, override) {
    if (terrain !== 'continents') return 0;
    if (override !== undefined && override !== null && override !== 'auto') {
      const n = Math.round(Number(override));
      if (Number.isFinite(n) && n > 0) return clamp(n, 1, 6);
    }
    return CONTINENT_COUNTS[presetId] || 1;
  }

  /* 多大陆高程场：显式放大陆中心，并在大陆之间压出深海。
   * 只调噪声频率无效（实测最大陆仍占 93.6%），必须让"大陆之间是负高程"。 */
  function continentField(opts) {
    const seed = opts.seed;
    const count = opts.count;
    const version = opts.version || 8;
    if (count <= 0) return null;
    /* v4/v5 的单大陆档没有大陆场（纯噪声成形），某些种子会裂成两块并列陆地。
       v6 起补一个与中/大档同构的单中心椭圆场；opts.single 由版本控制，旧配方返回 null。 */
    if (count === 1 && !opts.single) return null;
    const centers = [];
    const ring = opts.jitter === undefined
      ? (version >= 9 ? (count >= 4 ? 0.030 : 0.032) : 0.028)
      : opts.jitter;
    if (count === 1) {
      centers.push({ x: 0.5, y: 0.5, ax: 1, ay: 1, r: version >= 9 ? 0.45 : 0.44, band: false });
    } else if (count === 2) {
      /* 两块竖长大陆，中间留海峡；形状交给域扭曲，不用直边条带 */
      centers.push({ x: 0.255, y: 0.5, ax: 0.245, ay: 0.46, r: 1, band: true });
      centers.push({ x: 0.745, y: 0.5, ax: 0.245, ay: 0.46, r: 1, band: true });
    } else {
      const cols = count === 4 ? 2 : Math.ceil(Math.sqrt(count));
      const rows = Math.ceil(count / cols);
      for (let ci = 0; ci < count; ci++) {
        const jx = (hash2(ci * 17 + 3, 11, seed + 401) - 0.5) * ring * 2;
        const jy = (hash2(ci * 13 + 7, 23, seed + 733) - 0.5) * ring * 2;
        const r = version >= 9
          ? 0.26 + (hash2(ci * 29 + 5, 31, seed + 911) - 0.5) * 0.02
          : 0.25 + (hash2(ci * 29 + 5, 31, seed + 911) - 0.5) * 0.04;
        centers.push({
          x: ((ci % cols) + 0.5) / cols + jx,
          y: (Math.floor(ci / cols) + 0.5) / rows + jy,
          ax: 1, ay: 1, r: r,
          band: false
        });
      }
    }
    /* v9：每片大陆独立的轴向、长宽比与扭曲相位，避免每次都长成同一枚椭圆 */
    if (version >= 9) {
      const spread = count >= 4 ? 0.24 : 0.28;
      for (let ci = 0; ci < centers.length; ci++) {
        const c = centers[ci];
        c.sx = 0.88 + hash2(ci * 7 + 1, 3, seed + 1201) * spread;
        c.sy = 0.88 + hash2(ci * 7 + 3, 5, seed + 1301) * spread;
        c.angle = (hash2(ci * 7 + 5, 7, seed + 1409) - 0.5) * 0.60;
        c.phase = Math.round(hash2(ci * 7 + 7, 11, seed + 1511) * 1200);
      }
    }
    return {
      count: count,
      layout: count === 1 ? 'single' : count === 2 ? 'twin' : 'grid',
      shapeVersion: version >= 9 ? 9 : 8,
      centers: centers
    };
  }

  function continentHeight(x, y, seed, plan) {
    const modern = plan.shapeVersion >= 9;
    /* 域扭曲：把坐标本身揉开，圆/椭圆才会长成不规则大陆，而不是同心蛋 */
    const wx2 = x + (fbm(x * 2.6 + 4.1, y * 2.6 + 1.7, seed + 353, 4) - 0.5) * 0.20;
    const wy2 = y + (fbm(x * 2.6 + 9.3, y * 2.6 + 6.4, seed + 587, 4) - 0.5) * 0.20;
    const warp = (fbm(x * 4.7 + 11.7, y * 4.7 + 2.9, seed + 617, 4) - 0.5) * 0.10 +
      (fbm(x * 9.3 + 3.3, y * 9.3 + 9.4, seed + 269, 3) - 0.5) * 0.04;
    let cont = 0;
    /* 海岸细碎度：高频噪声直接扰动距离，幅度按大陆半径缩放 */
    const coast = (fbm(x * 8.6 + 3.1, y * 8.6 + 7.7, seed + 617, 5) - 0.5) * 2;
    for (const c of plan.centers) {
      let dx = (wx2 - c.x) / c.ax;
      let dy = (wy2 - c.y) / c.ay;
      let d;
      if (modern) {
        /* 每片大陆独立的轴向与长宽比 */
        const ca = Math.cos(c.angle || 0);
        const sa = Math.sin(c.angle || 0);
        const rx = dx * ca + dy * sa;
        const ry = -dx * sa + dy * ca;
        dx = rx / (c.sx || 1);
        dy = ry / (c.sy || 1);
        d = Math.sqrt(dx * dx + dy * dy);
        const cs = seed + (c.phase || 0);
        const coastM = (fbm(x * 8.6 + 3.1, y * 8.6 + 7.7, cs + 617, 5) - 0.5) * 2;
        const bay = (fbm(x * 3.4 + 9.1, y * 3.4 + 4.7, cs + 1201, 3) - 0.5) * 2;
        const warpM = (fbm(x * 4.7 + 11.7, y * 4.7 + 2.9, cs + 617, 4) - 0.5) * 0.10 +
          (fbm(x * 9.3 + 3.3, y * 9.3 + 9.4, cs + 269, 3) - 0.5) * 0.04;
        d += coastM * c.r * 0.18 + bay * c.r * (plan.count === 1 ? 0.05 : 0.07) +
          warpM * (plan.layout === 'twin' ? 0.55 : 0.70);
      } else {
        d = Math.sqrt(dx * dx + dy * dy) + coast * c.r * 0.16 +
          warp * (plan.layout === 'twin' ? 0.45 : 0.60);
      }
      cont = Math.max(cont, 1 - smoothstep(c.r * 0.55, c.r, d));
    }
    /* 海岸退离图框：避免大陆被画布边缘切成直角 */
    const frame = smoothstep(0.0, 0.09, Math.min(x, 1 - x, y, 1 - y));
    let shaped = cont * (0.18 + 0.82 * frame);
    /* 大陆之间留海峡：中档竖切一刀，大档再横切一刀。
       v8 及以前用 -1.2 的深沟，水色会出现十字暗带；
       v9 改为把大陆掩膜平滑压到 0，只切出浅海峡，不再制造深海槽。 */
    if (plan.count >= 2) {
      const wobX = (fbm(y * 3.1 + 7.7, 3.3, seed + 991, 3) - 0.5) * (modern ? 0.12 : 0.06);
      if (modern) {
        const w = 0.028 + 0.016 * fbm(y * 1.9 + 2.1, 5.5, seed + 1237, 3);
        const mask = 1 - smoothstep(0, w, Math.abs(x - 0.5 - wobX));
        shaped *= 1 - 0.97 * mask;
      } else {
        shaped -= 1.2 * (1 - smoothstep(0.0, 0.055, Math.abs(x - 0.5 - wobX)));
      }
    }
    if (plan.count >= 4) {
      const wobY = (fbm(x * 3.1 + 3.3, 9.1, seed + 887, 3) - 0.5) * (modern ? 0.12 : 0.06);
      if (modern) {
        const w = 0.028 + 0.016 * fbm(x * 1.9 + 7.1, 4.7, seed + 1237, 3);
        const mask = 1 - smoothstep(0, w, Math.abs(y - 0.5 - wobY));
        shaped *= 1 - 0.97 * mask;
      } else {
        shaped -= 1.2 * (1 - smoothstep(0.0, 0.055, Math.abs(y - 0.5 - wobY)));
      }
    }
    return shaped;
  }

  /* v9：在分位数切海之后，沿海峡中心把仍然露出水面的格子压成浅水。
     只在 v9 与多大陆布局生效；只改陆地格，不改变外海深度，避免出现深海暗带。 */
  function carveModernChannels(elev, plan, seed) {
    if (!plan || plan.shapeVersion < 9 || plan.count < 2) return;
    for (let gy = 0; gy < GH; gy++) {
      const y = gy / (GH - 1);
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx;
        if (elev[i] <= 0) continue;
        const x = gx / (GW - 1);
        let cut = false;
        if (plan.count >= 2) {
          const wobX = (fbm(y * 3.1 + 7.7, 3.3, seed + 991, 3) - 0.5) * 0.12;
          const w = 0.028 + 0.016 * fbm(y * 1.9 + 2.1, 5.5, seed + 1237, 3);
          if (Math.abs(x - 0.5 - wobX) < w) cut = true;
        }
        if (plan.count >= 4) {
          const wobY = (fbm(x * 3.1 + 3.3, 9.1, seed + 887, 3) - 0.5) * 0.12;
          const w = 0.028 + 0.016 * fbm(x * 1.9 + 7.1, 4.7, seed + 1237, 3);
          if (Math.abs(y - 0.5 - wobY) < w) cut = true;
        }
        if (cut) elev[i] = -0.025 - hash2(gx, gy, seed + 1777) * 0.015;
      }
    }
  }

  /* ---------- 大陆识别与城邦规划 ----------
   * v5 起城邦不再由"数量滑块 + 排名分级"决定，而是：
   * 大陆连通块 → 宜居度场 H → 总数 H/3600 → 按容量分配额 → 加权蓝噪声选址 → 每大陆 1 首府。
   * 河流在城邦之后生成，因此本期 H 只吃到湖泊与海岸；G3 把河流提前后再补河序加成。 */

  const HABITABLE_BASE = {
    grass: 1.0, forest: 0.82, hill: 0.62, plateau: 0.38,
    swamp: 0.16, desert: 0.10, mountain: 0.06
  };
  const H_PER_SETTLEMENT = 3400;
  /* 档位兜底区间：地形贫瘠/富饶会让 H 总量差出四成，但"世界图该有多少城邦"应稳定 */
  const SETTLEMENT_RANGE = { small: [11, 15], medium: [24, 31], large: [46, 56] };

  function identifyContinents(model) {
    const N = GW * GH;
    const water = model.waterType;
    const ofCell = new Int16Array(N).fill(-1);
    const list = [];
    const stack = [];
    for (let start = 0; start < N; start++) {
      if (water[start] !== 0 || ofCell[start] !== -1) continue;
      const id = list.length;
      let area = 0;
      let sumX = 0;
      let sumY = 0;
      let coastal = false;
      stack.length = 0;
      stack.push(start);
      ofCell[start] = id;
      while (stack.length) {
        const cell = stack.pop();
        const x = cell % GW;
        const y = (cell / GW) | 0;
        area++;
        sumX += x;
        sumY += y;
        if (x === 0 || y === 0 || x === GW - 1 || y === GH - 1) coastal = true;
        const neighbors = [
          x > 0 ? cell - 1 : -1, x < GW - 1 ? cell + 1 : -1,
          y > 0 ? cell - GW : -1, y < GH - 1 ? cell + GW : -1
        ];
        for (let k = 0; k < 4; k++) {
          const next = neighbors[k];
          if (next < 0) continue;
          if (water[next] !== 0) { coastal = true; continue; }
          if (ofCell[next] !== -1) continue;
          ofCell[next] = id;
          stack.push(next);
        }
      }
      list.push({ id: id, area: area, cx: sumX / area, cy: sumY / area, coastal: coastal });
    }
    /* 按面积降序重编号，保证"大陆 0"永远是主大陆 */
    const order = list.map(function (c, i) { return i; }).sort(function (a, b) {
      return list[b].area - list[a].area || a - b;
    });
    const remap = new Int16Array(list.length);
    order.forEach(function (oldId, newId) { remap[oldId] = newId; });
    const sorted = order.map(function (oldId) { return list[oldId]; });
    sorted.forEach(function (c, i) { c.id = i; });
    for (let i = 0; i < N; i++) if (ofCell[i] >= 0) ofCell[i] = remap[ofCell[i]];
    return { list: sorted, ofCell: ofCell };
  }

  /* G3：把河网栅格化后做两次距离变换，让宜居度吃到"沿河谷"的淡水加成。
     真正的 Strahler 河序要到 G4 才有，这里用河段宽度近似分大河 / 小河。 */
  function bfsDistance(mask) {
    const N = GW * GH;
    const dist = new Int16Array(N).fill(-1);
    const queue = new Int32Array(N);
    let head = 0;
    let tail = 0;
    for (let i = 0; i < N; i++) if (mask[i]) { dist[i] = 0; queue[tail++] = i; }
    while (head < tail) {
      const c = queue[head++];
      const cx = c % GW;
      const cy = (c / GW) | 0;
      const nd = dist[c] + 1;
      if (cx > 0 && dist[c - 1] < 0) { dist[c - 1] = nd; queue[tail++] = c - 1; }
      if (cx < GW - 1 && dist[c + 1] < 0) { dist[c + 1] = nd; queue[tail++] = c + 1; }
      if (cy > 0 && dist[c - GW] < 0) { dist[c - GW] = nd; queue[tail++] = c - GW; }
      if (cy < GH - 1 && dist[c + GW] < 0) { dist[c + GW] = nd; queue[tail++] = c + GW; }
    }
    return dist;
  }

  function rasterizeRivers(model) {
    const N = GW * GH;
    const major = new Uint8Array(N);
    const minor = new Uint8Array(N);
    const sx = (GW - 1) / Math.max(1, CW - 1);
    const sy = (GH - 1) / Math.max(1, CH - 1);
    const toCell = function (point) {
      return {
        gx: clamp(Math.round(point.x * sx), 0, GW - 1),
        gy: clamp(Math.round(point.y * sy), 0, GH - 1)
      };
    };
    for (const river of model.rivers) {
      const pts = river.points || [];
      for (let k = 0; k < pts.length; k++) {
        const a = toCell(pts[k]);
        const b = k + 1 < pts.length ? toCell(pts[k + 1]) : a;
        const steps = Math.max(1, Math.abs(b.gx - a.gx), Math.abs(b.gy - a.gy));
        /* v7 用真正的 Strahler 河序；v6 及以前沿用河段宽度近似 */
        const target = river.order !== undefined
          ? (river.order >= 3 ? major : minor)
          : (pts[k].w || 0) >= 2.2 ? major : minor;
        for (let s = 0; s <= steps; s++) {
          const t = s / steps;
          const gx = clamp(Math.round(a.gx + (b.gx - a.gx) * t), 0, GW - 1);
          const gy = clamp(Math.round(a.gy + (b.gy - a.gy) * t), 0, GH - 1);
          target[gy * GW + gx] = 1;
        }
      }
    }
    return { major: bfsDistance(major), minor: bfsDistance(minor) };
  }

  function computeHabitable(model) {
    const N = GW * GH;
    const H = new Float32Array(N);
    const regions = model.regions;
    const lakeCells = distanceCells(model, 30);
    const coastCells = distanceCells(model, 15);
    const majorCells = distanceCells(model, 20);
    const minorCells = distanceCells(model, 30);
    const prox = model.riverProximity;
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx;
        if (model.waterType[i] !== 0) continue;
        const rid = model.cellRegion[i];
        const type = rid >= 0 ? regions[rid].type : 'grass';
        let h = HABITABLE_BASE[type] || 0.4;
        if (h <= 0) continue;
        /* 淡水加成取湖泊与河流中较强的一项，避免同一格叠出 +0.6 */
        let fresh = model.lakeDistance[i] >= 0 && model.lakeDistance[i] <= lakeCells ? 0.25 : 0;
        if (prox) {
          if (prox.major[i] >= 0 && prox.major[i] <= majorCells) fresh = Math.max(fresh, 0.35);
          else if (prox.minor[i] >= 0 && prox.minor[i] <= minorCells) fresh = Math.max(fresh, 0.20);
        }
        h += fresh;
        if (model.oceanDistance[i] >= 0 && model.oceanDistance[i] <= coastCells) h += 0.15;
        if (gx > 0 && gx < GW - 1 && gy > 0 && gy < GH - 1) {
          const e = model.elev[i];
          const rough = Math.max(
            Math.abs(e - model.elev[i - 1]), Math.abs(e - model.elev[i + 1]),
            Math.abs(e - model.elev[i - GW]), Math.abs(e - model.elev[i + GW])
          );
          if (rough > 0.18) h *= 0.6;
        }
        if (model.temp[i] < 0.15 || model.moist[i] < 0.12) h *= 0.5;
        H[i] = Math.min(1.4, h);
      }
    }
    return H;
  }

  function allocateSettlementQuotas(total, continents, active, habitSum, cellArea) {
    const quota = new Int16Array(continents.length);
    if (!active.length) return quota;
    /* 每片陆地先占 1 个（总数不足时优先给容量大的），再按 H 总量比例分配余量 */
    const order = active.slice().sort(function (a, b) {
      return habitSum[b.id] - habitSum[a.id] || b.area - a.area || a.id - b.id;
    });
    let rest = total;
    for (const c of order) {
      if (rest <= 0) break;
      quota[c.id] = 1;
      rest--;
    }
    const capacity = continents.map((land) => cellArea ? Math.max(1, Math.floor(land.area * cellArea / 50000)) : 18);
    while (rest > 0) {
      let best = -1;
      let bestScore = -1;
      for (const c of active) {
        if (quota[c.id] >= capacity[c.id]) continue;
        const score = (habitSum[c.id] + 1) / (quota[c.id] + 1);
        if (score > bestScore) { bestScore = score; best = c.id; }
      }
      if (best < 0) break;
      quota[best]++;
      rest--;
    }
    return quota;
  }

  function planSettlements(model, options = {}) {
    const N = GW * GH;
    const geo = options.continents || identifyContinents(model);
    const continents = geo.list;
    const ofCell = geo.ofCell;
    const H = options.habitable || model.habitable || computeHabitable(model);
    const density = clamp(Number(options.density) || 1, 0.5, 2);
    const seed = (options.seed === undefined ? model.seed : options.seed) >>> 0;
    const reserved = options.reserved || [];

    const habitSum = new Float32Array(continents.length);
    let habitTotal = 0;
    let landArea = 0;
    for (let i = 0; i < N; i++) {
      const cid = ofCell[i];
      if (cid < 0) continue;
      habitSum[cid] += H[i];
      habitTotal += H[i];
      landArea++;
    }
    const active = continents.filter(function (c) {
      return c.area >= Math.max(30, landArea * 0.005);
    });
    if (!active.length) return [];
    const presetId = (model.metrics && model.metrics.preset) || currentMetrics().preset;
    const range = SETTLEMENT_RANGE[presetId] || [8, 60];
    const base = clamp(Math.round(habitTotal / H_PER_SETTLEMENT), range[0], range[1]);
    const total = clamp(Math.round(base * density), 8, 60);
    const cellArea = model.generation?.generatorVersion >= 10 ? (model.metrics || currentMetrics()).cellKm ** 2 : 0;
    const quota = allocateSettlementQuotas(total, continents, active, habitSum, cellArea);

    /* 候选：每 2 格一个，H ≥ 0.3 */
    const coastCells = distanceCells(model, 15);
    const byContinent = new Map();
    for (let gy = 2; gy < GH - 2; gy += 2) {
      for (let gx = 2; gx < GW - 2; gx += 2) {
        const i = gy * GW + gx;
        if (model.waterType[i] !== 0) continue;
        const h = H[i];
        if (h < 0.3) continue;
        const cid = ofCell[i];
        if (cid < 0 || quota[cid] <= 0) continue;
        const x = gx / (GW - 1) * CW;
        const y = gy / (GH - 1) * CH;
        if (reserved.some(function (city) {
          return Math.hypot(city.x - x, city.y - y) < 18;
        })) continue;
        const coastal = model.oceanDistance[i] >= 0 && model.oceanDistance[i] <= coastCells;
        const weight = h * (1 + (coastal ? 0.2 : 0)) * (0.9 + 0.2 * hash2(i, 7, seed));
        /* 加权无放回抽样（指数竞赛）：按权重总量分配，而不是逐个取最高分——
           否则海岸线的高分点会把名额吃光，内陆一个城都没有 */
        const u = Math.min(0.999999, Math.max(1e-6, hash2(i, 11, seed)));
        const key = -Math.log(1 - u) / (weight * weight);
        const list = byContinent.get(cid) || [];
        list.push({
          cell: i, gx: gx, gy: gy, x: x, y: y, h: h, coastal: coastal,
          continent: cid, weight: weight, key: key
        });
        byContinent.set(cid, list);
      }
    }

    const distance = function (a, b) {
      return Math.hypot(a.gx - b.gx, a.gy - b.gy);
    };
    const picked = [];
    for (const c of active) {
      const pool = (byContinent.get(c.id) || []).sort(function (a, b) {
        return a.key - b.key || a.cell - b.cell;
      });
      if (!pool.length) continue;
      const want = Math.min(quota[c.id], pool.length);
      let dMin = Math.max(5, 0.6 * Math.sqrt(c.area / Math.max(1, want)));
      const local = [];
      for (let round = 0; round < 4 && local.length < want; round++) {
        for (const cand of pool) {
          if (local.length >= want) break;
          if (local.some(function (p) { return distance(p, cand) < dMin; })) continue;
          local.push(cand);
        }
        dMin = Math.max(4, dMin * 0.85);
      }
      /* 兜底补齐：地形太碎时放宽到 2 格，保证配额落实 */
      for (const cand of pool) {
        if (local.length >= want) break;
        if (local.some(function (p) { return distance(p, cand) < 2; })) continue;
        local.push(cand);
      }
      /* 沿海保底：每片有海岸的大陆至少一个港口型城址 */
      if (c.coastal && !local.some(function (p) { return p.coastal; })) {
        const best = pool.find(function (p) {
          return p.coastal && local.indexOf(p) < 0 &&
            local.every(function (q) { return distance(q, p) >= Math.max(4, dMin * 0.7); });
        });
        if (best) {
          if (local.length < want) local.push(best);
          else {
            let worst = -1;
            for (let k = 0; k < local.length; k++) {
              if (local[k].coastal) continue;
              if (worst < 0 || local[k].weight < local[worst].weight) worst = k;
            }
            if (worst >= 0) local[worst] = best;
          }
        }
      }
      /* 大区域保底：占大陆 8% 以上、尚无城址的地貌区域补一个（配额有余时） */
      if (local.length < want) {
        const seen = new Set(local.map(function (p) { return model.cellRegion[p.cell]; }));
        for (let r = 0; r < model.regions.length && local.length < want; r++) {
          const region = model.regions[r];
          if (region.type === 'ocean' || region.type === 'lake') continue;
          if (region.area < c.area * 0.08 || seen.has(r)) continue;
          const best = pool.find(function (p) {
            return model.cellRegion[p.cell] === r && local.indexOf(p) < 0;
          });
          if (best) { local.push(best); seen.add(r); }
        }
      }
      picked.push.apply(picked, local);
    }
    if (!picked.length) return [];

    /* 分级：大岛/大陆各 1 首府（最多 4 个），其余按分数前 35% 为城市 */
    const maxDist = function (c) {
      return Math.max(6, Math.sqrt(c.area) * 0.5);
    };
    for (const slot of picked) {
      const c = continents[slot.continent];
      const centrality = 1 - clamp(Math.hypot(slot.gx - c.cx, slot.gy - c.cy) / maxDist(c), 0, 1);
      /* 河口/汇流点附近的城址更适合做首府；G4 有真正的河网节点后会替换这一近似 */
      const prox = model.riverProximity;
      const riverBoost = prox && prox.major[slot.cell] >= 0 && prox.major[slot.cell] <= 2 ? 0.10 : 0;
      slot.score = 0.40 * (slot.h / 1.4) + 0.20 * (slot.coastal ? 1 : 0) +
        0.15 * centrality + riverBoost;
      slot.tier = 0;
    }
    /* 首府只给真正的大陆：占陆地 6% 以上，且名额按档位大陆数封顶（小 1 / 中 2 / 大 4）。
       单中心地形在某些种子下会裂出 2–3 块 >6% 的陆块，若只按"最多 4"会冒出多余首府；
       群岛等非大陆形态由调用方传 4，保留"最大四座岛各一"的既有结果。 */
    const capitalCap = clamp(Math.round(Number(options.capitalCap) || 4), 1, 4);
    const major = active
      .filter(function (c) { return c.area >= landArea * 0.06; })
      .sort(function (a, b) { return b.area - a.area || a.id - b.id; })
      .slice(0, capitalCap);
    const capitals = major.length ? major : [active.slice().sort(function (a, b) { return b.area - a.area; })[0]];
    for (const c of capitals) {
      const local = picked.filter(function (s) { return s.continent === c.id; });
      if (!local.length) continue;
      local.sort(function (a, b) { return b.score - a.score || a.cell - b.cell; });
      local[0].tier = 2;
    }
    for (const c of active) {
      const local = picked.filter(function (s) { return s.continent === c.id; });
      if (local.length < 2) continue;
      local.sort(function (a, b) { return b.score - a.score || a.cell - b.cell; });
      const rest = local.filter(function (s) { return s.tier !== 2; });
      const cityCount = Math.max(0, Math.round(rest.length * 0.35));
      for (let k = 0; k < cityCount; k++) rest[k].tier = 1;
    }
    picked.sort(function (a, b) {
      return a.continent - b.continent || b.tier - a.tier || b.score - a.score || a.cell - b.cell;
    });
    return picked.map(function (slot) {
      return {
        x: slot.x, y: slot.y, cell: slot.cell, coastal: slot.coastal,
        continent: slot.continent, tier: slot.tier, score: slot.score
      };
    });
  }

  /* G4 河网签名：出口格 + 河序 + 流量分位。重算河流后按签名复用旧名，
     只存名称不存坐标，改画布或裁子图后仍能对上。 */
  function riverSignature(net) {
    const q = clamp(Math.round((net.discharge || 0) / 10), 0, 9999);
    return (net.outletCell || 0) + ':' + net.maxOrder + ':' + q;
  }

  /* G4：盐湖标记不写盘，加载存档时按同一启发式（封闭、干旱、面积 >50 格）重算 */
  function markSaltLakes(map) {
    const version = map.generation?.generatorVersion ?? map.generatorVersion;
    if (version >= 11) {
      map.saltLakes = hydrology.classifyLakes(hydrologyFields(map, version)).filter((lake) => lake.salt);
      return map.saltLakes;
    }
    const lakes = [];
    let moistSum = 0;
    let landCells = 0;
    for (let i = 0; i < map.elev.length; i++) {
      if (map.elev[i] <= 0) continue;
      moistSum += map.moist[i];
      landCells++;
    }
    /* 与 buildHydrology 同口径：用全图陆地平均湿度判气候干旱 */
    const globalMoist = landCells ? moistSum / landCells : 0.5;
    for (const region of map.regions) {
      if (region.type !== 'lake') continue;
      let minShore = Infinity;
      let sumShore = 0;
      let sumMoist = 0;
      let count = 0;
      const rim = new Set();
      for (const c of region.cells) {
        const x = c % GW;
        const y = (c / GW) | 0;
        const neighbors = [
          x > 0 ? c - 1 : -1, x < GW - 1 ? c + 1 : -1,
          y > 0 ? c - GW : -1, y < GH - 1 ? c + GW : -1
        ];
        for (const n of neighbors) {
          if (n < 0 || map.elev[n] <= 0 || map.waterType[n] !== 0) continue;
          rim.add(n);
          sumShore += map.elev[n];
          sumMoist += map.moist[n];
          count++;
          if (map.elev[n] < minShore) minShore = map.elev[n];
        }
      }
      const salt = count > 0 && region.area > 50 &&
        (sumShore / count - minShore) <= 0.08 && globalMoist < 0.45;
      region.salt = salt;
      region.rim = Array.from(rim);
      if (salt) lakes.push({ regionId: region.id, area: region.area, cells: region.cells, rim: region.rim });
    }
    map.saltLakes = lakes;
    return lakes;
  }

  function nameRivers(model, rng, used, styleId, saved) {
    const naming = global.CartographerNames;
    const networks = model.riverNetworks || [];
    if (!naming || !networks.length) return [];
    const landCells = Math.round((model.landFraction || 0.4) * GW * GH);
    const budget = clamp(Math.round(landCells / 22000), 2, 12);
    const bySig = new Map((saved || []).map(function (entry) { return [entry.sig, entry.name]; }));
    /* 汇入其他河网的支流河网也参与命名——现实里支流同样有名字；
       只有出图这种异常终点不命名。 */
    const candidates = networks.filter(function (net) {
      return net.maxOrder >= 3 && net.outletType !== 'edge';
    });
    if (!candidates.length) return [];
    candidates.sort(function (a, b) { return (b.discharge || 0) - (a.discharge || 0); });
    const picked = [];
    const seen = new Set();
    /* 每片大陆先保底一条，避免某片大陆完全没有水系名 */
    for (const net of candidates) {
      if (picked.length >= budget) break;
      const stem = model.rivers[net.mainstem];
      if (!stem?.cells?.length) continue;
      const cid = model.cellContinent ? model.cellContinent[stem.cells[0]] : -1;
      if (cid >= 0 && !seen.has(cid)) { picked.push(net); seen.add(cid); }
    }
    for (const net of candidates) {
      if (picked.length >= budget) break;
      if (picked.indexOf(net) < 0) picked.push(net);
    }
    const records = [];
    for (const net of picked) {
      const sig = riverSignature(net);
      let name = bySig.get(sig);
      if (!name || used.has(name)) name = naming.make(styleId || 'classic', 'river', rng, used);
      net.name = name;
      const stem = model.rivers[net.mainstem];
      if (stem) {
        stem.name = name;
        stem.nameAnchor = net.nameAnchor;
      }
      records.push({ sig: sig, name: name });
    }
    model.riverNames = records;
    return picked;
  }

  /* v9：高原改由地理条件决定——高程较高（0.60–0.82）、局部起伏小（≤0.024）、
     气候偏干（按基础湿度噪声与海岸距离的代理值 <0.37），经低频“台地区”掩膜
     切成斑块，且要成片（≥2 个候选邻格）。面积随种子与地形自然变化，可为 0。
     不再保证固定 3.8% 配额。这里刻意不读取降雨滑块：降雨只改变植被，
     不应改动高程/地貌骨架。 */
  function shapeGeographicPlateaus(elev, mask, seed, coastBand, extent = 1, scaled = false) {
    const N = GW * GH;
    const dist = computeShoreDistance(elev);
    const cand = new Uint8Array(N);
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx;
        const e = elev[i];
        if (scaled ? e < 0.40 || e > 0.54 : e < 0.60 || e > 0.82) continue;
        let relief = 0;
        if (gx > 0) relief = Math.max(relief, Math.abs(e - elev[i - 1]));
        if (gx < GW - 1) relief = Math.max(relief, Math.abs(e - elev[i + 1]));
        if (gy > 0) relief = Math.max(relief, Math.abs(e - elev[i - GW]));
        if (gy < GH - 1) relief = Math.max(relief, Math.abs(e - elev[i + GW]));
        if (relief > 0.024) continue;
        const x = gx / (GW - 1) * extent;
        const y = gy / (GH - 1) * extent;
        const seaNear = Math.exp(-Math.max(0, dist[i]) / coastBand);
        const m = fbm(x * 3.1 + 7.3, y * 3.1 + 91.7, seed + 317, 4) * 0.6 + 0.1 +
          seaNear * 0.18 - Math.max(0, e - 0.55) * 0.3;
        if (m >= (scaled ? 0.48 : 0.37)) continue;
        /* 低频“台地区”掩膜：把连片高地切成若干块台地，避免半块大陆都变成紫色 */
        if (fbm(x * 2.0 + 17.3, y * 2.0 + 13.7, seed + 977, 3) < 0.52) continue;
        cand[i] = 1;
      }
    }
    let count = 0;
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx;
        if (!cand[i]) continue;
        let support = 0;
        if (gx > 0 && cand[i - 1]) support++;
        if (gx < GW - 1 && cand[i + 1]) support++;
        if (gy > 0 && cand[i - GW]) support++;
        if (gy < GH - 1 && cand[i + GW]) support++;
        if (support >= 2) { mask[i] = 1; count++; }
      }
    }
    if (!count) return 0;
    let flat = blurField(elev);
    flat = blurField(flat);
    flat = blurField(flat);
    flat = blurField(flat);
    for (let i = 0; i < N; i++) {
      if (mask[i]) elev[i] = clamp(flat[i] + 0.015, 0.06, 0.96);
    }
    /* 台地边缘做一圈过渡，保留陡坡但不出现生硬断崖 */
    for (let i = 0; i < N; i++) {
      if (!mask[i]) continue;
      const gx = i % GW;
      const gy = (i / GW) | 0;
      if (gx > 0 && elev[i - 1] > 0 && !mask[i - 1]) elev[i - 1] = clamp(elev[i - 1] * 0.72 + flat[i - 1] * 0.28, 0.02, 1);
      if (gx < GW - 1 && elev[i + 1] > 0 && !mask[i + 1]) elev[i + 1] = clamp(elev[i + 1] * 0.72 + flat[i + 1] * 0.28, 0.02, 1);
      if (gy > 0 && elev[i - GW] > 0 && !mask[i - GW]) elev[i - GW] = clamp(elev[i - GW] * 0.72 + flat[i - GW] * 0.28, 0.02, 1);
      if (gy < GH - 1 && elev[i + GW] > 0 && !mask[i + GW]) elev[i + GW] = clamp(elev[i + GW] * 0.72 + flat[i + GW] * 0.28, 0.02, 1);
    }
    return count;
  }

  function planMountainSystems(land, shore, elev, seed, cellKm, rangeScale) {
    const candidates = land.list.map(() => []);
    const step = Math.max(1, Math.round(60 / cellKm));
    for (let y = 0; y < GH; y += step) {
      for (let x = 0; x < GW; x += step) {
        const i = y * GW + x;
        if (shore[i] * cellKm < 85 * rangeScale) continue;
        const suitability = smoothstep(85, 220, shore[i] * cellKm / rangeScale) * 0.48 +
          elev[i] * 0.15 + hash2(x, y, seed + 9067) * 0.43;
        candidates[land.ofCell[i]].push({ x, y, suitability });
      }
    }
    const systems = [];
    for (const continent of land.list) {
      const area = continent.area * cellKm * cellKm;
      if (area < 180000) continue;
      const variation = 0.87 + 0.26 * hash2(continent.area, continent.id, seed + 3209);
      const count = clamp(Math.round(variation * (area / MOUNTAIN_SYSTEM_AREA_KM2) ** 0.76), 1, 36);
      const separation = Math.sqrt(area / count) * 0.64 / cellKm;
      const separationSquared = separation * separation;
      const local = [];
      for (let n = 0; n < count; n++) {
        let best;
        let score = -Infinity;
        for (const candidate of candidates[continent.id]) {
          const nearest = local.reduce((min, p) =>
            Math.min(min, (p.x - candidate.x) ** 2 + (p.y - candidate.y) ** 2), Infinity);
          if (nearest < separationSquared) continue;
          const value = candidate.suitability + 0.23 * smoothstep(separation, separation * 2, Math.sqrt(nearest));
          if (value > score) { score = value; best = candidate; }
        }
        if (!best) break;
        const rng = mulberry32(seed ^ ((best.y * GW + best.x) + 19891));
        const tectonicTrend = fbm(best.x * cellKm / 2800 + 1.6, best.y * cellKm / 2800 + 8, seed + 603, 2);
        const angle = tectonicTrend * 2.6 * Math.PI + (rng() - 0.5) * 1.1;
        const room = Math.min(1, Math.sqrt(area) / (720 * rangeScale));
        const length = (215 + 255 * rng() ** 1.35) * rangeScale * room / cellKm;
        const width = (91 + 73 * rng() ** 1.2) * rangeScale * Math.sqrt(room) / cellKm;
        local.push({
          ...best, continent: continent.id, cos: Math.cos(angle), sin: Math.sin(angle),
          length, width, bend: length * (0.07 + rng() * 0.29), phase: rng() * Math.PI * 2,
          uplift: 0.59 + rng() * 0.08, taper: (rng() - 0.5) * 0.44
        });
      }
      systems.push(...local);
    }
    return systems;
  }

  function buildScaledRelief(elev, seed, metrics, extent) {
    const { cellKm, widthKm } = metrics;
    const rangeScale = 1.95 * (widthKm / WORLD_RANGES.small.widthKm) ** 0.36;
    const regionalScale = widthKm / (extent * CANVAS_PRESETS.small.widthKm);
    const shore = computeShoreDistance(elev);
    const land = identifyContinents({ waterType: Uint8Array.from(elev, (height) => height <= 0 ? 1 : 0) });
    const systems = planMountainSystems(land, shore, elev, seed, cellKm, rangeScale);
    const uplift = new Float32Array(elev.length);
    for (const system of systems) {
      const { x, y, continent, cos, sin, length, width, bend, phase, taper } = system;
      const reach = Math.ceil(length * 1.6 + width * 1.9 + bend);
      for (let gy = Math.max(0, y - reach); gy <= Math.min(GH - 1, y + reach); gy++) {
        const dy = gy - y;
        for (let gx = Math.max(0, x - reach); gx <= Math.min(GW - 1, x + reach); gx++) {
          const i = gy * GW + gx;
          if (land.ofCell[i] !== continent) continue;
          const dx = gx - x;
          const along = (dx * cos + dy * sin) / length;
          if (Math.abs(along) >= 1.6) continue;
          const spine = bend * (0.7 * Math.sin(2.5 * along + phase) + 0.3 * Math.sin(6 * along + phase));
          const localWidth = width * (1 + 0.20 * Math.cos(4 * along - phase) + taper * along);
          const across = (dy * cos - dx * sin - spine) / localWidth;
          const distance = Math.hypot(along, across);
          const core = 1 - smoothstep(0.20, 1.02, distance);
          const foothill = 1 - smoothstep(0.55, 1.60, distance);
          const crest = 0.94 + 0.06 * Math.cos(13 * along + phase);
          uplift[i] = Math.max(uplift[i], system.uplift * core * crest + 0.115 * foothill);
        }
      }
    }
    for (let y = 0; y < GH; y++) {
      for (let x = 0; x < GW; x++) {
        const i = y * GW + x;
        if (shore[i] <= 1) continue;
        const east = x * cellKm / regionalScale;
        const north = y * cellKm / regionalScale;
        const lowland = fbm(east / 475 + 17, north / 475 + 5.4, seed + 471, 4);
        const upland = fbm(east / 860 + 9.7, north / 860 + 13, seed + 139, 3);
        const base = 0.07 + 0.27 * lowland + 0.07 * elev[i] + 0.23 * smoothstep(0.55, 0.81, upland);
        const detail = (fbm(east / 145 + 2.1, north / 145 + 22, seed + 881, 3) - 0.5) * (0.045 + 0.075 * uplift[i]);
        const coastBlend = smoothstep(cellKm, 110 * rangeScale, shore[i] * cellKm);
        elev[i] = lerp(elev[i], clamp(base + uplift[i] + detail, 0.012, 1), coastBlend);
      }
    }
    return land;
  }

  function rainShadow(elev, cellKm, seed) {
    const shadow = new Float32Array(elev.length);
    const decay = Math.exp(-cellKm / 380);
    const eastward = hash2(6, 29, seed + 8807) >= 0.5;
    for (let y = 0; y < GH; y++) {
      let barrier = 0;
      for (let run = 0; run < GW; run++) {
        const x = eastward ? run : GW - 1 - run;
        const i = y * GW + x;
        if (elev[i] <= 0) { barrier = 0; continue; }
        const height = Math.max(0, elev[i] - 0.36);
        shadow[i] = Math.max(0, barrier - height) * 0.33;
        barrier = Math.max(height, barrier * decay);
      }
    }
    return shadow;
  }

  function maritimeRain(elev, cellKm, seed, centerLatitude, spanLatitude) {
    const modifier = new Float32Array(elev.length);
    const reliefMemory = Math.exp(-cellKm / 430);
    const waterRecovery = Math.exp(-cellKm / 210);
    const offset = (hash2(6, 29, seed + 8807) - 0.5) * 6;
    for (let y = 0; y < GH; y++) {
      const latitude = Math.abs(centerLatitude + (0.5 - y / (GH - 1)) * spanLatitude + offset);
      const westerly = smoothstep(23, 37, latitude) * (1 - smoothstep(58, 76, latitude));
      for (const direction of [-1, 1]) {
        const weight = direction === 1 ? westerly : 1 - westerly;
        if (!weight) continue;
        let barrier = 0, marineAir = 1, lastHeight = 0;
        for (let run = 0; run < GW; run++) {
          const x = direction === 1 ? run : GW - 1 - run;
          const cell = y * GW + x;
          if (elev[cell] <= 0) {
            barrier *= waterRecovery;
            marineAir = 1 - (1 - marineAir) * waterRecovery;
            lastHeight = 0;
            continue;
          }
          const height = Math.max(0, elev[cell] - 0.29);
          const upslope = Math.max(0, height - lastHeight);
          modifier[cell] += weight * (Math.max(0, barrier - height) * 0.35 -
            Math.min(0.11, upslope * 0.58) * (0.35 + 0.65 * marineAir));
          barrier = Math.max(height, barrier * reliefMemory);
          marineAir *= Math.exp(-cellKm / 1900);
          lastHeight = height;
        }
      }
    }
    return modifier;
  }

  function buildScaledArchipelago(seed, cellKm, landShare, basin, variedShore = false) {
    const uplifts = new Float32Array(GW * GH);
    const frameArea = GW * GH * cellKm * cellKm;
    const smallArea = WORLD_RANGES.small.widthKm ** 2 * ASPECT_RATIO;
    const count = clamp(Math.round(15 * (frameArea / smallArea) ** 0.55), 6, 84);
    const separation = Math.sqrt(frameArea / count) * 0.73 / cellKm;
    const margin = Math.round(Math.min(GW, GH) * 0.07);
    const radius = Math.sqrt(frameArea * landShare / (Math.PI * count)) / cellKm;
    const rng = mulberry32(seed ^ 0x6ab2dcef);
    const islands = [];
    for (let attempt = 0; attempt < count * 90 && islands.length < count; attempt++) {
      const x = margin + rng() * (GW - margin * 2);
      const y = margin + rng() * (GH - margin * 2);
      if (basin && attempt < count * 45) {
        const dx = x / GW - basin.x, dy = y / GH - basin.y;
        const cross = dx * Math.sin(basin.angle) - dy * Math.cos(basin.angle);
        const along = dx * Math.cos(basin.angle) + dy * Math.sin(basin.angle);
        const ridge = 0.18 * Math.cos(along * 5.2 + basin.angle);
        if (Math.abs(cross - ridge) > 0.14 && Math.abs(cross + ridge) > 0.12 && rng() < 0.65) continue;
      }
      if (islands.some((island) => Math.hypot(x - island.x, y - island.y) < separation)) continue;
      const size = radius * (0.56 + 0.75 * rng() ** 0.7);
      const axis = 1.05 + 0.63 * rng();
      const bearing = rng() * Math.PI * 2;
      const along = basin ? (x / GW - basin.x) * Math.cos(basin.angle) + (y / GH - basin.y) * Math.sin(basin.angle) : 0;
      const angle = variedShore ? basin.angle + Math.atan(-0.94 * Math.sin(along * 5.2 + basin.angle)) + 0.52 * Math.sin(bearing) : bearing;
      islands.push({ x, y, length: size * axis, width: size / axis,
        cos: Math.cos(angle), sin: Math.sin(angle), phase: rng() * Math.PI * 2, peak: 0.82 + 0.20 * rng() });
    }
    for (const island of islands) {
      const { x, y, length, width, cos, sin, phase, peak } = island;
      const reach = length * 1.55;
      for (let gy = Math.max(0, Math.floor(y - reach)); gy <= Math.min(GH - 1, y + reach); gy++) {
        for (let gx = Math.max(0, Math.floor(x - reach)); gx <= Math.min(GW - 1, x + reach); gx++) {
          const dx = gx - x;
          const dy = gy - y;
          const along = (dx * cos + dy * sin) / length;
          const across = (dy * cos - dx * sin) / width;
          const d = Math.hypot(along, across);
          if (d > 1.55) continue;
          const theta = Math.atan2(across, along);
          const shore = variedShore
            ? 1 + 0.27 * Math.cos(3 * theta + phase) + 0.13 * Math.sin(5 * theta - phase) + 0.10 * Math.sin(theta + phase)
            : 1 + 0.20 * Math.cos(3 * theta + phase) + 0.11 * Math.sin(5 * theta - phase);
          const i = gy * GW + gx;
          uplifts[i] = Math.max(uplifts[i], peak * (1 - smoothstep(0.24, shore * 1.12, d)));
        }
      }
    }
    return uplifts;
  }

  function planWorldMargins(seed, count, terrain) {
    const rng = mulberry32(seed ^ 0xf847a109);
    const angle = rng() * Math.PI * 2;
    const kind = count < 2 ? 'outer-ocean' : ['rift', 'marginal-sea', 'open-basin'][Math.floor(rng() * 3)];
    const basin = { kind, angle,
      x: 0.5 + (rng() - 0.5) * (count > 1 ? 0.20 : 0.12),
      y: 0.5 + (rng() - 0.5) * (count > 1 ? 0.16 : 0.12) };
    const centers = [];
    for (let i = 0; i < count; i++) {
      const direction = angle + i * Math.PI * 2 / count + (rng() - 0.5) * (count < 3 ? 0.28 : 0.74);
      const distance = (count === 2 ? 0.217 : count > 4 ? 0.275 : 0.28) + (rng() - 0.5) * 0.12;
      const orientation = direction + (rng() - 0.5) * Math.PI * 1.18;
      const profile = count === 1 ? Math.floor(rng() * 4) : (i + (seed % 4)) % 4;
      centers.push({
        x: count === 1 ? basin.x : clamp(basin.x + Math.cos(direction) * distance, 0.15, 0.85),
        y: count === 1 ? basin.y : clamp(basin.y + Math.sin(direction) * distance * 0.94, 0.14, 0.86),
        weight: Math.exp((rng() - 0.5) * (count === 2 ? 2.05 : 2.54)),
        cos: Math.cos(orientation), sin: Math.sin(orientation), phase: rng() * Math.PI * 2,
        profile, axis: [0.94, 0.57, 0.81, 0.72][profile] + rng() * 0.12
      });
    }
    const weight = centers.reduce((sum, center) => sum + center.weight, 0);
    for (const center of centers) center.share = 0.30 / count + 0.70 * center.weight / weight;
    if (count === 2) {
      const dominantShare = 0.53 + rng() ** 0.79 * 0.23;
      const dominant = centers[0].share >= centers[1].share ? 0 : 1;
      centers[dominant].share = dominantShare;
      centers[1 - dominant].share = 1 - dominantShare;
    }
    return { layout: terrain === 'inland' ? 'inland-basin' : basin.kind, basin, centers };
  }

  function continentalScore(x, y, center) {
    const dx = x - center.x, dy = (y - center.y) * 0.91;
    const along = dx * center.cos + dy * center.sin;
    const across = (-dx * center.sin + dy * center.cos) / center.axis;
    const theta = Math.atan2(across, along) + center.phase;
    const profile = center.profile;
    const waves = profile === 0 ? 0.07 * Math.cos(3 * theta) + 0.11 * Math.sin(theta)
      : profile === 1 ? 0.17 * Math.cos(theta) + 0.15 * Math.cos(3 * theta)
        : profile === 2 ? 0.34 * Math.cos(3 * theta) + 0.12 * Math.sin(2 * theta)
          : 0.33 * Math.sin(2 * theta) + 0.21 * Math.cos(4 * theta);
    return -Math.hypot(along, across) / (1 + waves);
  }

  function planSeaPassage(basin, centers, weights) {
    const bearings = centers.map((center) => Math.atan2(center.y - basin.y, center.x - basin.x)).sort((a, b) => a - b);
    let widest = 0, angle = 0;
    for (let i = 0; i < bearings.length; i++) {
      const start = bearings[i];
      const end = bearings[i + 1] ?? bearings[0] + Math.PI * 2;
      if (end - start <= widest) continue;
      widest = end - start;
      angle = (start + end) / 2;
    }
    if (weights && centers.length === 2) {
      const [a, b] = centers;
      // The strait follows the boundary of the two continental shelves.
      const dx = b.x - a.x, dy = (b.y - a.y) * 0.88;
      const offset = (weights[0] - weights[1]) / 2 - dx * (basin.x - (a.x + b.x) / 2) - dy * (basin.y - (a.y + b.y) / 2);
      const norm = dx * dx + dy * dy;
      basin.x += offset * dx / norm;
      basin.y += offset * dy / norm;
      const axis = Math.atan2(dx, -dy);
      angle = Math.cos(axis - angle) >= 0 ? axis : axis + Math.PI;
    }
    const width = basin.kind === 'rift' ? 0.020 : basin.kind === 'marginal-sea' ? 0.032 : 0.047;
    const radius = basin.kind === 'open-basin' ? 0.115 : basin.kind === 'marginal-sea' ? 0.084 : 0.062;
    return { angle, width, radius, bend: 0.044 * Math.sin(basin.angle + angle), bendFrequency: 8.4 };
  }

  function outlineScore(x, y, center) {
    const dx = x - center.x, dy = (y - center.y) * 0.92;
    const along = dx * center.cos + dy * center.sin;
    const across = -dx * center.sin + dy * center.cos;
    const side = Math.sin(center.phase) >= 0 ? 1 : -1;
    if (center.profile === 0) {
      const arc = across - side * (0.08 * Math.sin(along * 6.8) + along * along * 0.84);
      return -Math.hypot(along * 0.87, arc * (1.94 + center.axis * 0.17));
    }
    if (center.profile === 1) {
      const left = Math.hypot((along + 0.14) * 1.14, (across + side * 0.064) * 1.93);
      const right = Math.hypot((along - 0.15) * 1.53, (across - side * 0.09) * 1.42);
      return -Math.min(left, right) + 0.052 * (1 - smoothstep(0.05, 0.20, Math.abs(along)));
    }
    const bearing = Math.atan2(across, along) + center.phase;
    const spread = center.profile === 2
      ? 1 + 0.36 * Math.cos(3 * bearing) + 0.19 * Math.sin(bearing)
      : 1 + 0.33 * Math.sin(2 * bearing) + 0.32 * Math.cos(4 * bearing);
    return -Math.hypot(along, across / center.axis) / spread;
  }

  function rankCoastalCells(groups, score) {
    const bits = new Int32Array(score.buffer, score.byteOffset, score.length);
    const bins = new Uint32Array(256);
    const keys = Uint32Array.from(bits, (value) => value < 0 ? value : ~value ^ 0x80000000);
    return groups.map((group) => {
      let order = Uint32Array.from(group);
      let scratch = new Uint32Array(order.length);
      for (let shift = 0; shift < 32; shift += 8) {
        bins.fill(0);
        for (const cell of order) bins[(keys[cell] >>> shift) & 255]++;
        let offset = 0;
        for (let i = 0; i < bins.length; i++) {
          const count = bins[i];
          bins[i] = offset;
          offset += count;
        }
        for (const cell of order) scratch[bins[(keys[cell] >>> shift) & 255]++] = cell;
        [order, scratch] = [scratch, order];
      }
      return order;
    });
  }

  function addShelfIslands(elev, ownership, available, plan, seed, budget, connectedSeas) {
    if (!budget) return [];
    const nearest = connectedSeas ? new Int8Array(elev.length) : null;
    const shore = computeWaterDistance(elev, ownership, nearest);
    const rng = mulberry32(seed ^ 0x3129fd65);
    const count = plan.centers.length;
    const clusterSize = count === 1 ? 4 : 2;
    const islandSizes = Array.from({ length: count * clusterSize }, () => 0.34 + rng() ** 1.4);
    const total = islandSizes.reduce((sum, size) => sum + size, 0);
    const islands = [];
    for (let k = 0; k < islandSizes.length; k++) {
      const owner = k % count;
      const margin = plan.centers[owner];
      const capacity = Math.floor(budget * islandSizes[k] / total);
      const radius = Math.sqrt(capacity / Math.PI);
      if (radius < 3) continue;
      const away = Math.atan2(margin.y - plan.basin.y, margin.x - plan.basin.x);
      const theta = away + (k / count - 1) * 0.83 + (rng() - 0.5) * 0.37;
      let cx = -1, cy = -1, highest = -Infinity;
      for (let y = 4; y < GH - 4; y += 3) for (let x = 4; x < GW - 4; x += 3) {
        const cell = y * GW + x;
        if (!available[cell] || (nearest ? nearest[cell] : ownership[cell]) !== owner ||
            shore[cell] < radius * 1.6 + 3 || shore[cell] > radius * 2.8 + 18) continue;
        const angle = Math.atan2(y / (GH - 1) - margin.y, x / (GW - 1) - margin.x);
        if (islands.some((island) => Math.hypot(island.x - x, island.y - y) < radius + island.radius + 8)) continue;
        const score = Math.cos(angle - theta) * 0.64 + hash2(x, y, seed + 231 * k) * 0.25;
        if (score > highest) { highest = score; cx = x; cy = y; }
      }
      if (cx < 0) continue;
      const angle = theta + 0.74;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const axis = 1.05 + rng() * 0.54;
      const reach = Math.ceil(radius * 2.3);
      const candidates = [];
      for (let y = Math.max(0, cy - reach); y <= Math.min(GH - 1, cy + reach); y++) {
        for (let x = Math.max(0, cx - reach); x <= Math.min(GW - 1, cx + reach); x++) {
          const cell = y * GW + x;
          if (!available[cell] || elev[cell] > 0 || shore[cell] < 4) continue;
          const dx = (x - cx) / radius, dy = (y - cy) / radius;
          const xx = (dx * cos + dy * sin) / axis, yy = (dy * cos - dx * sin) * axis;
          const a = Math.atan2(yy, xx);
          const score = Math.hypot(xx, yy) / (1 + 0.19 * Math.cos(a * 3 + theta) + 0.11 * Math.sin(a * 5));
          if (score < 1.24) candidates.push({ cell, score });
        }
      }
      candidates.sort((a, b) => a.score - b.score);
      for (const item of candidates.slice(0, capacity)) elev[item.cell] = 0.045 + Math.max(0, 1 - item.score) * 0.26;
      if (candidates.length) islands.push({ x: cx, y: cy, radius, coastOf: owner, relation: 'continental-shelf' });
    }
    return islands;
  }

  function buildLinkedGeography(seed, terrain, count, requested, version) {
    const connectedSeas = version >= 12;
    const structuredMargins = version >= 13;
    const plan = planWorldMargins(seed, count, terrain);
    const ownership = new Int8Array(GW * GH).fill(-1);
    const available = new Uint8Array(ownership.length);
    const score = new Float32Array(ownership.length);
    const elev = new Float32Array(ownership.length).fill(-0.1);
    const groups = plan.centers.map(() => []);
    const { basin } = plan;
    const angle = basin.angle;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const weights = plan.centers.map((center) => (count === 2 ? 0.044 : 0.027) * Math.log(center.share * count));
    const passage = connectedSeas && count > 1 ? planSeaPassage(basin, plan.centers, structuredMargins ? weights : null) : null;
    const seaCos = passage ? Math.cos(passage.angle) : 0;
    const seaSin = passage ? Math.sin(passage.angle) : 0;
    const edgeCoordinate = (u, v, wx, wy) => {
      const edge = Math.min(u, v, 1 - u, 1 - v);
      if (!connectedSeas) return edge;
      const unevenness = Math.sin(17 * u + angle) * Math.sin(19 * v - angle);
      const shelf = structuredMargins ? 0.012 * Math.sin(29 * u + 11 * v + angle) * Math.sin(9 * u - 27 * v) : 0;
      return edge + (wx - wy) * 0.039 + unevenness * (structuredMargins ? 0.035 : 0.020) + shelf;
    };
    function seaDistance(u, v, chop) {
      const dx = u - basin.x, dy = v - basin.y;
      const forward = dx * seaCos + dy * seaSin;
      const side = -dx * seaSin + dy * seaCos;
      const centerline = passage.bend * Math.sin(forward * passage.bendFrequency);
      const width = passage.width * (1 + 0.21 * Math.sin(13 * forward + angle) + chop * 0.46);
      const channel = forward >= 0 ? Math.abs(side - centerline) / width : Infinity;
      return Math.min(channel, Math.hypot(dx * 0.91, dy) / passage.radius);
    }
    for (let y = 1; y < GH - 1; y++) for (let x = 1; x < GW - 1; x++) {
      const u = x / (GW - 1), v = y / (GH - 1);
      const i = y * GW + x;
      if (structuredMargins && Math.min(u, v, 1 - u, 1 - v) < 0.027) continue;
      const wx = fbm(u * 3.2 + 41.2, v * 3.2 + 28, seed + 61, 3) - 0.5;
      const wy = fbm(u * 3.2 + 10.1, v * 3.2 + 83, seed + 62, 3) - 0.5;
      const warp = structuredMargins ? 0.24 : 0.15;
      const X = u + wx * warp, Y = v + wy * warp;
      const edge = edgeCoordinate(u, v, wx, wy);
      if (edge < 0.017 + (wx + 0.5) * 0.038) continue;

      let owner = 0, near = Infinity, other = Infinity;
      for (let j = 0; j < count; j++) {
        const center = plan.centers[j];
        const d = (X - center.x) ** 2 + (Y - center.y) ** 2 * 0.88 - weights[j];
        if (d < near) { other = near; near = d; owner = j; }
        else if (d < other) other = d;
      }
      ownership[i] = owner;
      const dx = X - basin.x, dy = Y - basin.y;
      const along = dx * cos + dy * sin, across = -dx * sin + dy * cos;
      const sideMargin = 0.004 + 0.012 * (wx + 0.5);
      const curvedAxis = across - 0.057 * Math.sin(along * 12 + angle) - 0.048 * wy;
      const basinWidth = basin.kind === 'rift' ? 0.044 : basin.kind === 'open-basin' ? 0.138 : 0.091;
      const basinDistance = passage ? seaDistance(u, v, wx) : Math.hypot(along / 0.34, curvedAxis / basinWidth);
      const gulf = count > 1 && basinDistance < (passage ? 1 : 0.53);
      const inland = terrain === 'inland' && Math.hypot(along / (0.174 + wx * 0.05), curvedAxis / (0.120 + wy * 0.05)) < 1;
      if (gulf || inland || other - near < sideMargin) continue;

      const center = plan.centers[owner];
      const coast = fbm(u * 15 + 19, v * 15 + 7, seed + 403 + owner * 97, 3) - 0.5;
      const shoreBuffer = 0.035 + (wy + 0.5) * 0.039;
      const border = (1 - smoothstep(shoreBuffer, 0.20, edge)) * (connectedSeas ? 0.35 : 0.28);
      const channel = (1 - smoothstep(sideMargin, sideMargin + 0.069 + 0.036 * (coast + 0.5), other - near)) * 0.22;
      const ocean = count > 1 ? (1 - smoothstep(passage ? 1 : 0.50, passage ? 2.4 : 1.44, basinDistance)) * 0.24 : 0;
      /* 一块大陆也有成因不同的长半岛和深湾。每个种子的湾口和陆缘走向各自变化。 */
      const inletWidth = 0.049 + center.profile * 0.017;
      const inlet = terrain === 'pangaea' && center.profile !== 0
        ? smoothstep(0.095, 0.24, along) * (1 - smoothstep(inletWidth * 0.37, inletWidth, Math.abs(curvedAxis))) * 0.34 : 0;
      const structure = connectedSeas && terrain !== 'inland' ? outlineScore(X, Y, center) : continentalScore(X, Y, center);
      const indent = structuredMargins && terrain === 'shattered'
        ? 0.14 * (1 - smoothstep(0.015, 0.10, Math.abs(fbm(X * 6, Y * 5, seed + 618, 3) - 0.5))) : 0;
      const coastalScore = structure + coast * 0.144 - border - channel - ocean - inlet - indent;
      const fjord = terrain === 'fjords' ? Math.abs(fbm(X * 6 + 41.2, Y * 6 + 19.7, seed + 613, 3) - 0.5) : 1;
      score[i] = coastalScore - (1 - smoothstep(0.028, 0.070, fjord)) *
        0.24 * (1 - smoothstep(0.16, 0.44, Math.hypot(dx, dy)));
      available[i] = 1;
      groups[owner].push(i);
    }
    const wanted = Math.round(elev.length * requested);
    const islandBudget = Math.round(wanted * (terrain === 'continents' ? 0.052 : terrain === 'twin' ? 0.026 : 0));
    const demand = count === 1 ? [wanted - islandBudget]
      : plan.centers.map((center) => Math.round((wanted - islandBudget) * center.share));
    const quota = groups.map((group, i) => Math.min(group.length, demand[i]));
    let remaining = wanted - islandBudget - quota.reduce((sum, n) => sum + n, 0);
    while (remaining > 0) {
      const extra = groups.map((group, i) => group.length - quota[i]);
      const capacity = extra.reduce((sum, n) => sum + n, 0);
      if (!capacity) break;
      for (let j = 0; j < count && remaining > 0; j++) {
        if (!extra[j]) continue;
        const increment = Math.min(extra[j], remaining, Math.max(1, Math.floor(remaining * extra[j] / capacity)));
        quota[j] += increment;
        remaining -= increment;
      }
    }
    const ranked = connectedSeas ? rankCoastalCells(groups, score) : groups.map((group) => group.sort((a, b) => score[b] - score[a]));
    for (let j = 0; j < count; j++) {
      const group = ranked[j];
      if (!quota[j]) continue;
      const low = score[group[quota[j] - 1]], high = score[group[0]];
      const span = Math.max(0.025, high - low);
      for (let k = 0; k < group.length; k++) {
        const cell = group[k];
        const value = (score[cell] - low) / span;
        elev[cell] = k < quota[j] ? 0.012 + clamp(value, 0, 1) * 0.72 : -0.012 + Math.max(-0.47, value);
      }
    }
    const islands = addShelfIslands(elev, ownership, available, plan, seed, islandBudget, connectedSeas);
    const landCells = elev.reduce((sum, height) => sum + Number(height > 0), 0);
    let deficit = Math.min(islandBudget, Math.max(0, wanted - landCells));
    while (deficit) {
      let filled = 0;
      for (let j = 0; j < count && deficit; j++) {
        const share = Math.max(1, Math.round(deficit * plan.centers[j].share));
        for (let added = 0; added < share && quota[j] < ranked[j].length && deficit;) {
          const cell = ranked[j][quota[j]++];
          if (elev[cell] > 0) continue;
          elev[cell] = 0.012;
          deficit--;
          added++;
          filled++;
        }
      }
      if (!filled) break;
    }
    const distance = computeWaterDistance(elev);
    const centroids = plan.centers.map(() => ({ x: 0, y: 0, n: 0 }));
    for (let i = 0; i < elev.length; i++) {
      if (elev[i] <= 0) elev[i] = -0.018 - smoothstep(1, Math.min(GW, GH) * 0.19, distance[i]) * 0.82;
      else if (ownership[i] >= 0) {
        const block = centroids[ownership[i]];
        block.x += (i % GW) / (GW - 1);
        block.y += Math.floor(i / GW) / (GH - 1);
        block.n++;
      }
    }
    return { elev, plan: { ...plan, count, islands, ...(passage ? { passage } : {}),
      centroids: centroids.map(({ x, y, n }) => n ? { x: x / n, y: y / n } : null) } };
  }

  function longestFrameAlignedShore(elev) {
    const band = Math.round(Math.min(GW, GH) * 0.072);
    const threshold = Math.round(band * 0.22);
    function check(length, at) {
      let longest = 0, run = 0, low = 0, high = 0;
      for (let i = 0; i < length; i++) {
        let offset = 1;
        while (offset <= band && elev[at(i, offset)] <= 0) offset++;
        if (offset > band) { run = 0; continue; }
        if (!run || Math.max(high, offset) - Math.min(low, offset) > threshold) {
          run = 0;
          low = high = offset;
        }
        low = Math.min(low, offset);
        high = Math.max(high, offset);
        longest = Math.max(longest, ++run);
      }
      return longest / length;
    }
    return Math.max(check(GW, (x, y) => y * GW + x), check(GW, (x, y) => (GH - 1 - y) * GW + x),
      check(GH, (y, x) => y * GW + x), check(GH, (y, x) => y * GW + GW - 1 - x));
  }

  function resolveLinkedGeography(seed, terrain, count, requested, version) {
    let best = null;
    let bestScore = Infinity;
    const joined = version >= 12;
    const target = joined ? Math.min(requested, landShareCeiling(terrain)) : requested;
    for (let attempt = 0; attempt < (joined ? 3 : 5); attempt++) {
      const capacity = !joined && target > 0.60 ? Math.max(0.55, target - attempt * 0.050)
        : joined && target > 0.53 ? target - attempt * 0.025 : target;
      const nextSeed = target > (joined ? 0.53 : 0.60) ? seed : (seed + 307639 * attempt) >>> 0;
      const candidate = buildLinkedGeography(nextSeed, terrain, count, capacity, version);
      const aligned = longestFrameAlignedShore(candidate.elev);
      const checkSmallLandBudget = version >= 13 && count > 1 && target < 0.31 && ['continents', 'twin'].includes(terrain);
      const spans = checkSmallLandBudget ? identifyContinents({ waterType: Uint8Array.from(candidate.elev, (height) => height > 0 ? 0 : 1) }).list : null;
      const counted = spans ? spans.filter((land) => land.area >= candidate.elev.length * capacity * 0.08).length : count;
      const splitPenalty = Math.abs(counted - count) * 0.28;
      const corners = candidate.plan.centroids.filter(Boolean).sort((a, b) =>
        (Number(a.x >= 0.5) + 2 * Number(a.y >= 0.5)) - (Number(b.x >= 0.5) + 2 * Number(b.y >= 0.5)));
      const square = count === 4 && corners.length === 4 &&
        new Set(corners.map((point) => Number(point.x >= 0.5) + 2 * Number(point.y >= 0.5))).size === 4 &&
        Math.max(Math.abs(corners[0].x - corners[2].x), Math.abs(corners[1].x - corners[3].x),
          Math.abs(corners[0].y - corners[1].y), Math.abs(corners[2].y - corners[3].y)) < 0.12;
      const symmetry = square && hash2(seed, 13, 8101) > 0.23 ? 0.18 : 0;
      const score = aligned + symmetry + splitPenalty + (target - capacity) * 0.28;
      if (aligned < 0.16 && !symmetry && !splitPenalty) return candidate;
      if (score < bestScore) { best = candidate; bestScore = score; }
    }
    return best;
  }

  function landShareCeiling(terrain) {
    return terrain === 'archipelago' ? 0.44 : terrain === 'inland' ? 0.56 : 0.60;
  }

  function finalizeIslandCoast(raw, target) {
    const field = blurField(raw);
    const size = field.length;
    for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++) {
      const u = x / (GW - 1), v = y / (GH - 1);
      /* The printable sea margin is wider than the decorative frame. */
      if (Math.min(u, v, 1 - u, 1 - v) < 0.027) field[y * GW + x] = -1;
    }
    const sorted = field.slice().sort();
    const index = (share) => clamp(Math.round(size * (1 - share)), 1, size - 2);
    function isSeparated(cut) {
      const mask = Uint8Array.from(field, (height) => height > sorted[cut] ? 0 : 1);
      const land = size - cut;
      const { list } = identifyContinents({ waterType: mask });
      return list[0]?.area <= land * 0.48 && list.filter((body) => body.area >= land * 0.026).length >= 3;
    }
    let cut = index(target);
    if (!isSeparated(cut)) {
      let crowded = cut;
      let open = index(Math.min(0.22, target));
      if (isSeparated(open)) {
        for (let i = 0; i < 5; i++) {
          const middle = (crowded + open) >> 1;
          if (isSeparated(middle)) open = middle;
          else crowded = middle;
        }
        cut = open;
      } else cut = open;
    }
    const level = sorted[cut];
    const high = Math.max(1e-4, sorted[Math.floor(size * 0.998)] - level);
    const low = Math.max(1e-4, level - sorted[Math.floor(size * 0.002)]);
    return Float32Array.from(field, (height, cell) => {
      const x = cell % GW, y = (cell / GW) | 0;
      if (!x || !y || x === GW - 1 || y === GH - 1) return -0.08;
      const delta = height - level;
      return clamp(delta / (delta > 0 ? high : low), -1, 1);
    });
  }

  function buildCoastField(opts, seed, version, continents, scaledIslands, islandBasin, landTarget) {
    const N = GW * GH;
    const terrain = opts.terrainType;
    const modernTerrain = version >= 4;
    const rawVariation = version === 1 ? opts.variation : 0.5;
    const edgeFalloff = version >= 6 ? (EDGE_FALLOFF[currentMetrics().preset] || 0.07) : 0.07;
    const elev = new Float32Array(N);
    const raw = new Float32Array(N);
    /* --- 1. 原始高程场 --- */
    for (let gy = 0; gy < GH; gy++) {
      const y = gy / (GH - 1);
      for (let gx = 0; gx < GW; gx++) {
        const x = gx / (GW - 1);
        const i = gy * GW + gx;

        const wx = fbm(x * 2.0 + 4.7, y * 2.0 + 1.3, seed + 911, 3) - 0.5;
        const wy = fbm(x * 2.0 + 8.2, y * 2.0 + 5.9, seed + 577, 3) - 0.5;
        const nx = x + wx * 0.35;
        const ny = y + wy * 0.35;

        const base = fbm(nx * 3.0, ny * 3.0, seed, 5);
        const ridge = ridged(nx * 3.6 + 2.2, ny * 3.6 + 7.1, seed + 31, 4);
        const mask = smoothstep(0.34, 0.74, fbm(x * 1.45 + 13.1, y * 1.45 + 27.4, seed + 71, 3));

        let h;
        if (terrain === 'archipelago') {
          if (scaledIslands) {
            h = scaledIslands[i] * 1.20 + base * 0.18 + ridge * 0.06 - 0.32;
          } else if (modernTerrain) {
            const cols = 6, rows = 4;
            let isles = 0;
            for (let ci = 0; ci < cols * rows; ci++) {
              const cx = ((ci % cols) + 0.5) / cols + (hash2(ci * 17 + 3, 11, seed + 401) - 0.5) * 0.10;
              const cy = (((ci / cols) | 0) + 0.5) / rows + (hash2(ci * 13 + 7, 23, seed + 733) - 0.5) * 0.14;
              const cr = 0.070 + hash2(ci * 29 + 5, 31, seed + 911) * 0.035;
              const dd = Math.sqrt(Math.pow((x - cx) * 1.05, 2) + Math.pow((y - cy) * 1.05, 2));
              isles = Math.max(isles, 1 - smoothstep(cr * 0.45, cr, dd + wx * 0.05 + wy * 0.05));
            }
            h = isles * 0.88 + base * 0.22 + ridge * 0.08 - (1 - isles) * 0.32;
          } else {
            const bits = fbm(x * 5.2 + 21.4, y * 5.2 + 8.7, seed + 123, 3);
            h = base * 0.5 + ridge * 0.12 + bits * 0.33;
            h *= 0.86 + 0.36 * mask;
          }
        } else if (terrain === 'pangaea') {
          const dx = (x - 0.5) * 2;
          const dy = (y - 0.5) * 2;
          const d = Math.sqrt(dx * dx * 0.9 + dy * dy * 1.15);
          const core = 1 - smoothstep(0.22, 1.02, d + wx * 0.6);
          h = base * 0.36 + ridge * 0.14 + core * 0.66 + mask * 0.1;
        } else if (terrain === 'shattered') {
          const chan = Math.abs(fbm(x * 2.7 + 33.3, y * 2.7 + 17.9, seed + 401, 3) - 0.5) * 2;
          h = base * 0.78 + ridge * 0.18 + mask * 0.16;
          h -= (1 - smoothstep(0.0, 0.14, chan)) * 0.3;
        } else if (terrain === 'inland') {
          const dx = (x - 0.5) * 2;
          const dy = (y - 0.5) * 2;
          const d = Math.sqrt(dx * dx * 0.95 + dy * dy * 1.1);
          const rim = smoothstep(0.2, 0.82, d + wx * 0.4);
          const core = 1 - smoothstep(0.05, 0.5, d + wy * 0.3);
          h = base * 0.4 + ridge * 0.15 + mask * 0.1 + rim * 0.55 - core * 0.38;
        } else if (terrain === 'twin') {
          const d1 = Math.sqrt(Math.pow((x - 0.26) * 1.9, 2) + Math.pow((y - 0.5) * 1.25, 2));
          const d2 = Math.sqrt(Math.pow((x - 0.74) * 1.9, 2) + Math.pow((y - 0.5) * 1.25, 2));
          const c1 = 1 - smoothstep(0.12, 0.62, d1 + wx * 0.2);
          const c2 = 1 - smoothstep(0.12, 0.62, d2 + wy * 0.2);
          h = base * 0.4 + ridge * 0.16 + mask * 0.08 + Math.max(c1, c2) * 0.6;
        } else if (terrain === 'fjords') {
          const fj = Math.abs(fbm(x * 6.8 + 41.2, y * 6.8 + 19.7, seed + 613, 3) - 0.5) * 2;
          h = base * 0.62 + ridge * 0.22 + mask * 0.15;
          h -= smoothstep(0.62, 0.98, fj) * 0.24;
        } else if (continents) {
          const cont = continentHeight(x, y, seed, continents);
          /* 乘法掩膜：大陆内部保留原始噪声分布（山地比例与旧公式一致），
             大陆外整体压低成深海；不用加法抬升，否则内陆会被整体推高成山 */
          h = (base * 0.76 + ridge * 0.17 + mask * 0.22) - (1 - cont) * 0.55;
        } else {
          h = base * 0.76 + ridge * 0.17 + mask * 0.22;
        }

        const edge = Math.min(x, 1 - x, y, 1 - y);
        const fall = smoothstep(0.0, edgeFalloff, edge);
        if (scaledIslands) h -= (1 - fall) * 0.85;
        else h *= 0.4 + 0.6 * fall;
        raw[i] = 0.5 + (h - 0.5) * (0.55 + rawVariation * 1.2);
      }
    }

    /* --- 2. 依据海平面分位数切分海陆 --- */
    if (islandBasin && version >= 13) return finalizeIslandCoast(raw, landTarget);
    const sorted = raw.slice().sort();
    let cutIdx = clamp(Math.round((islandBasin ? 1 - landTarget : opts.seaLevel) * N), 1, N - 2);
    if (islandBasin && landTarget > 0.22) {
      const keepsWaterways = (idx) => {
        const islands = identifyContinents({ waterType: Uint8Array.from(raw, (value) => value > sorted[idx] ? 0 : 1) });
        return islands.list.length >= 3 && islands.list[0].area <= (N - idx) * 0.48;
      };
      if (!keepsWaterways(cutIdx)) {
        let merged = cutIdx, separated = Math.round(N * 0.78);
        for (let i = 0; i < 5; i++) {
          const center = (merged + separated) >> 1;
          if (keepsWaterways(center)) separated = center;
          else merged = center;
        }
        cutIdx = separated;
      }
    }
    const cutoff = sorted[cutIdx];
    const hi = sorted[Math.min(N - 1, Math.floor(N * 0.998))];
    const lo = sorted[Math.floor(N * 0.002)];
    const landSpan = Math.max(1e-4, hi - cutoff);
    const seaSpan = Math.max(1e-4, cutoff - lo);

    for (let i = 0; i < N; i++) {
      const d = raw[i] - cutoff;
      elev[i] = d > 0 ? Math.min(1, d / landSpan) : -Math.min(1, -d / seaSpan);
    }

    /* --- 3. 轻微平滑，得到自然海岸线 --- */
    const smoothed = new Float32Array(N);
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        let sum = 0;
        let wsum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = clamp(gy + dy, 0, GH - 1);
          for (let dx = -1; dx <= 1; dx++) {
            const xx = clamp(gx + dx, 0, GW - 1);
            const w = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
            sum += elev[yy * GW + xx] * w;
            wsum += w;
          }
        }
        smoothed[gy * GW + gx] = sum / wsum;
      }
    }
    elev.set(smoothed);

    /* v9：多大陆布局在浅海槽中真正断开陆桥；v8 及以前保持原深沟行为 */
    carveModernChannels(elev, continents, seed);
    if (islandBasin) {
      for (let i = 0; i < N; i++) {
        const x = i % GW, y = (i / GW) | 0;
        if (x === 0 || y === 0 || x === GW - 1 || y === GH - 1) elev[i] = Math.min(-0.04, elev[i]);
      }
    }
    return elev;
  }

  function buildWorld(opts) {
    setCanvas(opts.canvas);
    const seed = opts.seed >>> 0;
    const version = opts.generatorVersion ?? GENERATOR_VERSION;
    const scaledGeography = version >= 10;
    const metrics = generationMetrics(currentMetrics(), version);
    const extent = scaledGeography ? (metrics.widthKm / WORLD_RANGES.small.widthKm) ** 0.55 : 1;
    const biomeMode = version < 3 ? 'legacy' : opts.biomeMode === 'ratio' ? 'ratio' : 'climate';
    const N = GW * GH;
    const terrain = opts.terrainType;
    const requestedLand = 1 - opts.seaLevel;
    const islandBasin = version >= 11 && terrain === 'archipelago' ? planWorldMargins(seed, 3, terrain).basin : null;
    const landTarget = islandBasin ? Math.min(requestedLand, landShareCeiling(terrain)) : requestedLand;
    const modernTerrain = version >= 4;
    const continentCount = modernTerrain ? resolveContinentCount(terrain, currentMetrics().preset, opts.continents) : 1;
    const linkedCount = terrain === 'continents' ? continentCount : terrain === 'twin' ? 2 : terrain === 'shattered' ? 4 : 1;
    const geography = version >= 11 && terrain !== 'archipelago'
      ? resolveLinkedGeography(seed, terrain, linkedCount, landTarget, version) : null;
    const temp = new Float32Array(N);
    const moist = new Float32Array(N);
    const scaledIslands = scaledGeography && terrain === 'archipelago'
      ? buildScaledArchipelago(seed, metrics.cellKm, landTarget, islandBasin, version >= 13) : null;
    const continents = modernTerrain && !geography
      ? continentField({ seed: seed, count: continentCount, single: version >= 6, version: version }) : null;
    const elev = geography?.elev ?? buildCoastField(opts, seed, version, continents, scaledIslands, islandBasin, landTarget);
    const beltId = resolveClimateBelt(opts.climateBelt, version);
    const belt = beltId ? CLIMATE_BELTS[beltId] : null;
    const broadClimate = scaledGeography && beltId === 'temperate';
    const spanLatitude = metrics.widthKm * metrics.CH / metrics.CW / 111;
    const centerLatitude = WORLD_RANGES[metrics.preset]?.centerLatitude ?? 36;
    /* 降水海岸加成按图宽 3%，而不是固定 30 格 */
    const coastBand = scaledGeography ? Math.max(3, Math.round(290 / metrics.cellKm))
      : version >= 6 ? Math.max(8, Math.round(GW * 0.03)) : 30;

    const geographicalLand = scaledGeography ? buildScaledRelief(elev, seed, metrics, extent) : null;

    /* --- 3.5 高原：v9 起由地理条件决定，不再按权重配额铺设 --- */
    const biomeWeights = Object.assign({}, DEFAULT_BIOME_WEIGHTS, opts.biomeWeights || {});
    const plateauMask = new Uint8Array(N);
    const shapingWeights = biomeMode === 'climate' ? DEFAULT_BIOME_WEIGHTS : biomeWeights;
    const geographicPlateau = version >= 9 && biomeMode === 'climate';
    if (geographicPlateau) {
      shapeGeographicPlateaus(elev, plateauMask, seed, coastBand, extent, scaledGeography);
    }
    /* v8：气候模式不再无条件按默认权重铺高原——强度减半，且只落在较高、较干旱处。
       v9 气候模式改走地理条件后，这里的配额路径只服务 v8 及更早配方。 */
    const refinedPlateau = version >= 8 && biomeMode === 'climate';
    const plateauWeight = geographicPlateau ? 0
      : Math.max(0, shapingWeights.plateau || 0) * (refinedPlateau ? 0.5 : 1);
    if (plateauWeight > 0) {
      const totalWeight = Math.max(1e-6,
        (shapingWeights.mountain || 0) + (shapingWeights.hill || 0) + plateauWeight +
        (shapingWeights.forest || 0) + (shapingWeights.grass || 0) +
        (shapingWeights.desert || 0) + (shapingWeights.swamp || 0));
      const landCells = [];
      for (let i = 0; i < N; i++) if (elev[i] > 0) landCells.push(i);
      if (landCells.length) {
        const byElev = landCells.slice().sort(function (a, b) { return elev[b] - elev[a]; });
        const mountainCount = Math.round(landCells.length * ((shapingWeights.mountain || 0) / totalWeight));
        const nonMountain = byElev.slice(mountainCount);
        const want = Math.min(nonMountain.length, Math.round(landCells.length * (plateauWeight / totalWeight)));
        if (want > 0) {
          const highCut = elev[byElev[Math.min(landCells.length - 1, Math.floor(landCells.length * 0.5))]];
          let pool = nonMountain.filter(function (i) { return elev[i] >= highCut; });
          if (biomeMode === 'legacy' && pool.length < want) pool = nonMountain;
          const dryProxy = function (i) {
            const gx = i % GW;
            const gy = (i / GW) | 0;
            return fbm((gx / GW) * 3.1 + 7.3, (gy / GH) * 3.1 + 91.7, seed + 317, 4);
          };
          if (refinedPlateau) pool = pool.filter(function (i) { return elev[i] >= 0.40 && dryProxy(i) < 0.56; });
          else if (biomeMode !== 'legacy') pool = pool.filter(function (i) { return elev[i] >= 0.34; });
          const score = new Float32Array(N);
          for (let k = 0; k < pool.length; k++) {
            const i = pool[k];
            const gx = i % GW;
            const gy = (i / GW) | 0;
            score[i] = fbm((gx / GW) * 2.4 + 17.3, (gy / GH) * 2.4 + 41.7, seed + 977, 3) +
              hash2(gx, gy, seed + 991) * 0.08 +
              (refinedPlateau ? (0.5 - dryProxy(i)) * 0.45 : 0);
          }
          const picked = pool.slice().sort(function (a, b) { return score[b] - score[a]; }).slice(0, want);
          let flat = blurField(elev);
          flat = blurField(flat);
          flat = blurField(flat);
          flat = blurField(flat);
          for (let k = 0; k < picked.length; k++) {
            const i = picked[k];
            elev[i] = clamp(flat[i] + 0.015, 0.06, 0.96);
            plateauMask[i] = 1;
          }
          /* 台地边缘做一圈过渡，保留陡坡但不出现生硬断崖 */
          for (let k = 0; k < picked.length; k++) {
            const i = picked[k];
            const gx = i % GW;
            const gy = (i / GW) | 0;
            if (gx > 0 && elev[i - 1] > 0 && !plateauMask[i - 1]) elev[i - 1] = clamp(elev[i - 1] * 0.72 + flat[i - 1] * 0.28, 0.02, 1);
            if (gx < GW - 1 && elev[i + 1] > 0 && !plateauMask[i + 1]) elev[i + 1] = clamp(elev[i + 1] * 0.72 + flat[i + 1] * 0.28, 0.02, 1);
            if (gy > 0 && elev[i - GW] > 0 && !plateauMask[i - GW]) elev[i - GW] = clamp(elev[i - GW] * 0.72 + flat[i - GW] * 0.28, 0.02, 1);
            if (gy < GH - 1 && elev[i + GW] > 0 && !plateauMask[i + GW]) elev[i + GW] = clamp(elev[i + GW] * 0.72 + flat[i + GW] * 0.28, 0.02, 1);
          }
        }
      }
    }

    /* 海陆切分后调整高程曲线，使起伏不会被归一化抵消。 */
    if (version >= 2 && opts.variation !== 0.5) {
      const strength = 2 * (opts.variation - 0.5);
      for (let i = 0; i < N; i++) {
        const height = elev[i];
        if (height <= 0) continue;
        if (strength < 0) elev[i] = height * (1 + 0.45 * strength);
        else if (version >= 11) elev[i] = height + 0.8 * strength * height * (1 - height);
        else elev[i] = lerp(height, smoothstep(0, 1, height), strength);
      }
    }

    /* --- 4. 海岸距离 --- */
    const dist = computeShoreDistance(elev);
    const waterDist = computeWaterDistance(elev);
    const shadow = version >= 13 ? maritimeRain(elev, metrics.cellKm, seed, centerLatitude, spanLatitude)
      : scaledGeography ? rainShadow(elev, metrics.cellKm, seed) : null;

    /* --- 5. 温度与湿度 --- */
    for (let gy = 0; gy < GH; gy++) {
      const y = gy / (GH - 1);
      const lat = Math.sin(Math.PI * y);
      const latitude = Math.abs(clamp(centerLatitude + (0.5 - y) * spanLatitude, -85, 85));
      const latitudeHeat = broadClimate ? 0.89 - 0.0092 * latitude : belt && belt.base + lat * belt.amp;
      const latitudeRain = broadClimate
        ? 0.12 * Math.exp(-((latitude / 14) ** 2)) - 0.11 * Math.exp(-(((latitude - 28) / 12) ** 2))
        : 0;
      for (let gx = 0; gx < GW; gx++) {
        const x = gx / (GW - 1);
        const i = gy * GW + gx;
        const e = elev[i];

        const noise = (fbm(x * extent * 2.3 + 51, y * extent * 2.3 + 12, seed + 233, 3) - 0.5) * 0.35;
        /* v10 默认气候由实际南北跨度决定，其他选项保留指定气候带的玩法。 */
        const t = belt
          ? latitudeHeat + noise - Math.max(0, e) * 0.5 + (opts.temperature - 0.5) * 0.5
          : 0.18 + lat * 0.72 + noise + (opts.temperature - 0.5) * 0.72 - Math.max(0, e) * 0.5;
        temp[i] = clamp(t, 0, 1);

        const seaNear = Math.exp(-Math.max(0, dist[i]) / coastBand);
        let m = fbm(x * extent * 3.1 + 7.3, y * extent * 3.1 + 91.7, seed + 317, 4);
        m = m * 0.6 + 0.1 + seaNear * 0.18 + (opts.rainfall - 0.5) * 0.7;
        if (shadow) {
          m += latitudeRain + (fbm(x * extent * 6.4 + 41.3, y * extent * 6.4 + 7, seed + 115, 3) - 0.5) * 0.32 - shadow[i] + 0.06;
        }
        m -= Math.max(0, e - 0.55) * 0.3;
        moist[i] = clamp(m, 0, 1);
      }
    }

    /* --- 6. 依据地貌权重计算阈值并派生 --- */
    const biomeThresholds = biomeMode === 'legacy'
      ? computeBiomeThresholds(elev, moist, biomeWeights, plateauMask)
      : { mountainMin: scaledGeography ? 0.59 : 0.71, hillMin: scaledGeography ? 0.34 : 0.43,
        desertMax: 0.36, grassMax: 0.54, swampElevMax: 0.19, swampMoistMin: 0.73 };
    const model = {
      seed: seed,
      metrics: metrics,
      continentPlan: geography ? geography.plan : islandBasin ? { layout: 'island-arcs', count: 0, basin: islandBasin } : continents
        ? { count: continents.count, layout: continents.layout }
        : { count: terrain === 'continents' ? 1 : 0, layout: 'single' },
      /* 默认东西宽度按档位写入；用户之后在显示面板改的是标注尺度，不影响地形 */
      scale: { widthKm: Number(opts.widthKm) > 0 ? Number(opts.widthKm) : metrics.widthKm },
      worldName: opts.worldName,
      terrainType: terrain,
      generation: { ...opts, seed: seed, generatorVersion: version, biomeMode: biomeMode, biomeWeights: { ...biomeWeights } },
      elev: elev,
      temp: temp,
      moist: moist,
      dist: dist,
      waterDist: waterDist,
      rainfall: opts.rainfall,
      oceanFlag: new Uint8Array(GW * GH),
      biomeWeights: biomeWeights,
      biomeMode: biomeMode,
      /* v<6 的温度铺满全谱，等价于"全带"；v6 记录实际气候带 */
      climateBelt: beltId || 'full',
      biomeThresholds: biomeThresholds,
      plateauMask: biomeMode === 'legacy' ? undefined : plateauMask,
      forced: (function () {
        const f = new Int8Array(GW * GH);
        if (biomeMode === 'legacy') for (let i = 0; i < N; i++) if (plateauMask[i]) f[i] = FORCED_TYPES.plateau;
        return f;
      })(),
      glyphDensity: new Float32Array(N).fill(1),
      cities: [],
      continents: [],
      cellContinent: null,
      habitable: null,
      shade: null,
      rivers: [],
      mountains: [],
      hills: [],
      plateaus: [],
      forests: [],
      dunes: [],
      tufts: [],
      reeds: [],
      pools: [],
      coast: [],
      regions: [],
      cellRegion: null,
      customRivers: [],
      roads: [],
      landFraction: 0
    };
    deriveFeatures(model);
    if (version >= 11) model.landTarget = { requested: requestedLand, actual: model.landFraction };

    /* --- 6.5 河流先于城邦（v6）：城址与宜居度才能吃到沿河谷的淡水加成。
       旧版本仍在应用层于 buildWorld 之后生成河流，顺序不变。 */
    if (version >= 6) {
      if (opts.autoRivers && !model.rivers.length) populateAutomaticRivers(model);
      else if (!model.riverProximity) {
        model.riverProximity = model.rivers.length ? rasterizeRivers(model) : null;
      }
    }

    /* --- 7. 城邦选址 --- */
    const rng = mulberry32(seed ^ 0x9e3779b9);
    const usedNames = new Set();
    let cities;
    if (version >= 5) {
      const geo = geographicalLand || identifyContinents(model);
      const habitable = computeHabitable(model);
      const territory = new Float32Array(geo.list.length);
      for (let i = 0; i < N; i++) {
        const cid = geo.ofCell[i];
        if (cid >= 0) territory[cid] += habitable[i];
      }
      model.habitable = habitable;
      model.cellContinent = geo.ofCell;
      model.continents = geo.list.map(function (c) {
        return { id: c.id, area: c.area, cx: c.cx, cy: c.cy, coastal: c.coastal, habitable: territory[c.id] };
      });
      const slots = opts.settlements === 'none' ? [] : planSettlements(model, {
        continents: geo, habitable: habitable,
        density: opts.settlementDensity, seed: seed,
        capitalCap: terrain === 'continents'
          ? clamp(continentCount || CONTINENT_COUNTS[currentMetrics().preset] || 1, 1, 4)
          : 4
      });
      cities = slots.map(function (slot) {
        return {
          x: slot.x,
          y: slot.y,
          cell: slot.cell,
          name: makeTownName(rng, usedNames, slot.tier, version < 11 || slot.coastal),
          tier: slot.tier,
          coastal: slot.coastal,
          continent: slot.continent,
          locked: false
        };
      });
    } else {
      const slots = computeCitySlots(model, opts.cityCount === undefined ? 14 : opts.cityCount, seed ^ 0x9e3779b9);
      const total = slots.length;
      const capitalCount = total > 0 ? Math.max(1, Math.round(total * 0.16)) : 0;
      const cityCount = total > 0 ? Math.max(0, Math.round(total * 0.34)) : 0;
      cities = slots.map(function (slot, idx) {
        const tier = idx < capitalCount ? 2 : idx < capitalCount + cityCount ? 1 : 0;
        return {
          x: slot.x,
          y: slot.y,
          cell: slot.cell,
          name: makeTownName(rng, usedNames, tier),
          tier: tier,
          coastal: slot.coastal,
          locked: false
        };
      });
    }

    /* G4：河名与城邦、地标共用 usedNames，保证全图唯一 */
    if (version >= 7 && model.rivers.length) {
      nameRivers(model, rng, usedNames, opts.nameStyle || 'classic', opts.riverNames);
    }

    model.cities = cities;
    if (version >= 3) {
      for (let i = 0; i < cities.length; i++) {
        cities[i].id = 'city-' + seed + '-' + i;
        updateCitySite(model, cities[i]);
      }
    }
    return model;
  }

  /* ================================================================
   * 图像识别：把上传的地图图片重建为可编辑地形
   * ================================================================ */
  function blurField(field) {
    const N = GW * GH;
    const out = new Float32Array(N);
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        let sum = 0;
        let wsum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = clamp(gy + dy, 0, GH - 1);
          for (let dx = -1; dx <= 1; dx++) {
            const xx = clamp(gx + dx, 0, GW - 1);
            const w = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
            sum += field[yy * GW + xx] * w;
            wsum += w;
          }
        }
        out[gy * GW + gx] = sum / wsum;
      }
    }
    return out;
  }

  function buildImportedWorld(pixels, elevation, seed, fileName) {
    const N = GW * GH;
    const elev = elevation.slice();
    const temp = new Float32Array(N);
    const moist = new Float32Array(N);
    for (let gy = 0; gy < GH; gy++) {
      const latitude = 0.18 + Math.sin(Math.PI * gy / (GH - 1)) * 0.72;
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx;
        const p = i * 4;
        const r = pixels[p] / 255;
        const g = pixels[p + 1] / 255;
        const b = pixels[p + 2] / 255;
        const warm = clamp((r - b) / 0.22, 0, 1);
        const green = clamp((g - (r + b) * 0.5) / 0.16, 0, 1);
        temp[i] = clamp(latitude + (warm - 0.45) * 0.2 - Math.max(0, elev[i]) * 0.35, 0, 1);
        moist[i] = clamp(0.22 + 0.66 * green + (hash2(gx, gy, seed + 57) - 0.5) * 0.06, 0, 1);
      }
    }
    const dist = computeShoreDistance(elev);
    const waterDist = computeWaterDistance(elev);

    for (let i = 0; i < N; i++) {
      if (elev[i] > 0) {
        moist[i] = clamp(moist[i] + Math.exp(-Math.max(0, dist[i]) / 26) * 0.18, 0, 1);
      }
    }

    let baseName = String(fileName || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    if (baseName.length > 24) baseName = baseName.slice(0, 24);

    const model = {
      seed: seed,
      metrics: currentMetrics(),
      worldName: baseName || makeWorldName(mulberry32(seed)),
      terrainType: 'imported',
      biomeMode: 'climate',
      plateauMask: new Uint8Array(N),
      elev: elev,
      temp: temp,
      moist: moist,
      dist: dist,
      waterDist: waterDist,
      rainfall: 0.55,
      oceanFlag: new Uint8Array(GW * GH),
      biomeWeights: Object.assign({}, DEFAULT_BIOME_WEIGHTS),
      biomeThresholds: defaultBiomeThresholds(),
      forced: new Int8Array(GW * GH),
      glyphDensity: new Float32Array(N).fill(1),
      cities: [],
      shade: null,
      rivers: [],
      mountains: [],
      hills: [],
      plateaus: [],
      forests: [],
      dunes: [],
      tufts: [],
      reeds: [],
      pools: [],
      coast: [],
      regions: [],
      cellRegion: null,
      customRivers: [],
      roads: [],
      landFraction: 0
    };
    deriveFeatures(model);
    return model;
  }

  function cellIndexAt(px, py) {
    const gx = clamp(Math.round((px / CW) * (GW - 1)), 0, GW - 1);
    const gy = clamp(Math.round((py / CH) * (GH - 1)), 0, GH - 1);
    return gy * GW + gx;
  }

  function runOperation(task, input) {
    /* Worker 里每次任务都要重新对齐画布尺寸，否则大图任务会按小图网格算 */
    if (input && (input.canvas || input.metrics)) setCanvas(input);
    if (task === 'rivers') {
      const version = input.generatorVersion ?? GENERATOR_VERSION;
      const rivers = generateRivers(input, false);
      /* v7 河网附带河网拓扑与盐湖标记，需一并回传主线程 */
      if (version >= 7) {
        return {
          rivers: rivers,
          networks: input.riverNetworks,
          saltLakes: input.saltLakes,
          saltIds: (input.saltLakes || []).map(function (lake) { return lake.regionId; }),
          density: input.riverDensity
        };
      }
      return rivers;
    }
    let world;
    if (task === 'generate') {
      world = buildWorld(input);
    } else if (task === 'import') {
      world = buildImportedWorld(input.pixels, input.elevation, input.seed, input.filename);
    } else {
      throw new Error('未知的地图计算任务');
    }
    /* v6+ 已在城邦之前生成河流，干燥世界可以没有达到阈值的河道。 */
    if (input.autoRivers && (task === 'import' || world.generation?.generatorVersion < 6)) populateAutomaticRivers(world);
    return world;
  }

  const api = {
    GENERATOR_VERSION, landShareCeiling, createLocalId, clamp, lerp, smoothstep, mulberry32, hash2,
    CANVAS_PRESETS, CANVAS_KEYS, KM_PER_PIXEL, CONTINENT_COUNTS, normalizeCanvas, setCanvas,
    currentMetrics, generationMetrics, canvasPreset, resolveContinentCount, WORLD_RANGES,
    CLIMATE_BELTS, CLIMATE_BELT_KEYS, EDGE_FALLOFF, INLAND_SEA_SHARE,
    distanceCells, resolveClimateBelt, rasterizeRivers,
    makeWorldName, makeTownName, makeLandmarkName, cellIndexAt,
    DEFAULT_BIOME_WEIGHTS, GLYPH_DENSITY_MIN, GLYPH_DENSITY_MAX, FORCED_TYPES, FORCED_KEYS,
    largestRemainderPct, defaultBiomeThresholds, computeBiomeThresholds, biomeKey, biomeTone, computeShoreDistance,
    computeWaterDistance,
    REGION_LABELS, REGION_PARAMS, identifyRegion, getRegionSettings, buildFeatureGlyphs,
    updateCitySite, computeCitySlots, identifyContinents, computeHabitable, planSettlements,
    H_PER_SETTLEMENT, HABITABLE_BASE, nameRivers, riverSignature, markSaltLakes,
    deriveFeatures, traceContours, terrainToneAt,
    generateRivers, populateAutomaticRivers, riversNeedRebuild, buildWorld, runOperation
  };

  /* 尺寸用 getter：setCanvas 之后，任何 CartographerWorld.CW 的读取都拿到最新值 */
  Object.defineProperties(api, {
    CW: { get: function () { return CW; }, enumerable: true },
    CH: { get: function () { return CH; }, enumerable: true },
    GW: { get: function () { return GW; }, enumerable: true },
    GH: { get: function () { return GH; }, enumerable: true }
  });
  global.CartographerWorld = api;
})(typeof window === 'undefined' ? self : window);
