/*
 * 制图师工坊 — 程序化奇幻世界地图生成器
 * 纯 Canvas 2D 实现，无第三方依赖。
 */
(function () {
  'use strict';

  /* ================================================================
   * 基础常量与数学工具
   * ================================================================ */
  const terrainEngine = window.CartographerTerrain;
  const workbench = window.CartographerWorkbench;
  const imageImport = window.CartographerImport;
  const building = window.CartographerBuilding;
  const worldEngine = window.CartographerWorld;
  const routing = window.CartographerRouting;
  const naming = window.CartographerNames;
  const aiPack = window.CartographerAiPack;
  const {
    GENERATOR_VERSION, createLocalId, clamp, lerp, smoothstep, mulberry32, hash2,
    makeWorldName, makeTownName, makeLandmarkName, cellIndexAt,
    DEFAULT_BIOME_WEIGHTS, GLYPH_DENSITY_MIN, GLYPH_DENSITY_MAX, FORCED_TYPES, FORCED_KEYS,
    largestRemainderPct, defaultBiomeThresholds, computeBiomeThresholds, biomeKey, biomeTone, computeShoreDistance,
    computeWaterDistance,
    REGION_LABELS, REGION_PARAMS, identifyRegion, getRegionSettings, buildFeatureGlyphs,
    updateCitySite, computeCitySlots, identifyContinents, computeHabitable, planSettlements,
    deriveFeatures, traceContours, terrainToneAt,
    generateRivers, populateAutomaticRivers, riversNeedRebuild, buildWorld
  } = worldEngine;

  /* 画布尺寸随地图走：小 1600×1000 / 中 2400×1500 / 大 3200×2000。
   * 用 let 而非解构常量，applyMetrics 在每次切换地图时统一刷新，
   * 同时把尺寸同步给 world-model 与 world-building（它们各自有模块级副本）。 */
  let CW = worldEngine.CW;
  let CH = worldEngine.CH;
  let GW = worldEngine.GW;
  let GH = worldEngine.GH;
  let BW = Math.round(CW / 2);   // 底图栅格：半分辨率
  let BH = Math.round(CH / 2);
  let CANVAS_K = 1;              // 相对小图的缩放系数，图面家具与字号按它放大

  const kpx = (value) => Math.round(value * CANVAS_K * 10) / 10;

  function applyMetrics(metrics, options = {}) {
    if (!metrics) return;
    CW = metrics.CW;
    CH = metrics.CH;
    GW = metrics.GW;
    GH = metrics.GH;
    BW = Math.round(CW / 2);
    BH = Math.round(CH / 2);
    CANVAS_K = metrics.k || CW / 1600;
    worldEngine.setCanvas(metrics);
    if (building.setCanvas) building.setCanvas(metrics);
    if (options.resize !== false) syncCanvasElement();
  }

  const canvas = document.getElementById('map');
  const ctx = canvas.getContext('2d');

  function rgba(arr, a) {
    return 'rgba(' + arr[0] + ',' + arr[1] + ',' + arr[2] + ',' + a + ')';
  }

  const rgb = (arr) => 'rgb(' + arr[0] + ',' + arr[1] + ',' + arr[2] + ')';

  /* ================================================================
   * 命名生成
   * ================================================================ */
  /* ================================================================
   * 调色板
   * ================================================================ */
  const PALETTES = {
    parchment: {
      paper: [238, 227, 202],
      paperDeep: [214, 196, 163],
      ink: [58, 47, 36],
      coast: [72, 58, 42],
      glow: [255, 244, 214],
      sea: [[162, 185, 181], [126, 154, 154], [94, 123, 126]],
      shelf: [196, 214, 200],
      beach: [227, 212, 175],
      grass: [172, 190, 120],
      steppe: [204, 192, 148],
      savanna: [190, 186, 124],
      desert: [234, 211, 158],
      forest: [136, 160, 104],
      rainforest: [112, 144, 96],
      taiga: [136, 160, 130],
      tundra: [208, 207, 184],
      snow: [243, 241, 232],
      mountain: [180, 167, 143],
      hill: [170, 168, 106],
      plateau: [183, 172, 185],
      peak: [210, 200, 182],
      swamp: [104, 126, 122],
      forestInk: [74, 94, 62],
      cityColor: [122, 46, 34],
      waterInk: [76, 112, 120],
      shadeStrength: 0.28,
      grainAlpha: 0.10,
      grainMode: 'multiply',
      vignette: 'rgba(60, 42, 20, 0.34)',
      gridAlpha: 0.16
    },
    ink: {
      paper: [244, 241, 232],
      paperDeep: [226, 222, 209],
      ink: [43, 43, 41],
      coast: [52, 52, 48],
      glow: [255, 255, 255],
      sea: [[220, 228, 226], [203, 216, 214], [181, 199, 198]],
      shelf: [235, 241, 232],
      beach: [239, 234, 218],
      grass: [225, 228, 203],
      steppe: [233, 229, 215],
      savanna: [228, 226, 206],
      desert: [242, 235, 216],
      forest: [209, 218, 197],
      rainforest: [202, 213, 192],
      taiga: [216, 223, 209],
      tundra: [238, 237, 228],
      snow: [248, 247, 242],
      mountain: [229, 225, 214],
      hill: [188, 192, 162],
      plateau: [205, 198, 212],
      peak: [226, 221, 208],
      swamp: [203, 216, 214],
      forestInk: [92, 104, 84],
      cityColor: [40, 40, 38],
      waterInk: [76, 96, 100],
      shadeStrength: 0.32,
      grainAlpha: 0.08,
      grainMode: 'multiply',
      vignette: 'rgba(40, 38, 30, 0.16)',
      gridAlpha: 0.2
    },
    night: {
      paper: [15, 22, 27],
      paperDeep: [10, 15, 19],
      ink: [214, 186, 128],
      coast: [118, 208, 190],
      glow: [96, 226, 200],
      sea: [[30, 56, 62], [18, 39, 47], [10, 22, 30]],
      shelf: [42, 94, 94],
      beach: [64, 70, 62],
      grass: [40, 58, 46],
      steppe: [58, 62, 50],
      savanna: [52, 58, 42],
      desert: [86, 73, 42],
      forest: [26, 44, 38],
      rainforest: [20, 38, 33],
      taiga: [32, 50, 44],
      tundra: [62, 68, 64],
      snow: [108, 116, 116],
      mountain: [52, 53, 50],
      hill: [58, 70, 38],
      plateau: [71, 62, 86],
      peak: [112, 116, 112],
      swamp: [30, 50, 50],
      forestInk: [96, 148, 118],
      cityColor: [236, 198, 122],
      waterInk: [96, 200, 190],
      shadeStrength: 0.5,
      grainAlpha: 0.07,
      grainMode: 'overlay',
      vignette: 'rgba(0, 0, 0, 0.62)',
      gridAlpha: 0.15
    }
  };

  PALETTES.qinglu = {
    ...PALETTES.parchment,
    paper: [242, 236, 219],
    paperDeep: [220, 211, 188],
    ink: [44, 56, 48],
    coast: [48, 72, 64],
    glow: [238, 247, 226],
    sea: [[176, 205, 191], [140, 178, 168], [96, 140, 134]],
    shelf: [188, 216, 198],
    beach: [226, 218, 188],
    grass: [156, 188, 126],
    steppe: [196, 196, 150],
    savanna: [184, 186, 132],
    desert: [228, 208, 160],
    forest: [104, 148, 110],
    rainforest: [80, 128, 98],
    taiga: [120, 154, 132],
    tundra: [206, 210, 188],
    snow: [240, 242, 232],
    mountain: [154, 164, 146],
    hill: [140, 166, 106],
    plateau: [174, 178, 196],
    peak: [204, 214, 198],
    swamp: [92, 126, 122],
    forestInk: [54, 88, 62],
    cityColor: [146, 56, 42],
    waterInk: [52, 104, 104],
    shadeStrength: 0.3,
    grainAlpha: 0.08,
    vignette: 'rgba(42, 54, 40, 0.28)',
    gridAlpha: 0.18
  };

  PALETTES.woodcut = {
    ...PALETTES.ink,
    paper: [236, 228, 208],
    paperDeep: [212, 202, 180],
    ink: [28, 26, 22],
    coast: [28, 26, 22],
    glow: [255, 252, 240],
    sea: [[214, 214, 200], [196, 198, 186], [172, 176, 166]],
    shelf: [226, 226, 210],
    beach: [224, 216, 194],
    grass: [214, 212, 188],
    steppe: [222, 218, 200],
    savanna: [216, 212, 190],
    desert: [232, 224, 204],
    forest: [196, 202, 176],
    rainforest: [186, 194, 168],
    taiga: [204, 210, 190],
    tundra: [230, 228, 214],
    snow: [244, 242, 232],
    mountain: [206, 200, 184],
    hill: [188, 190, 166],
    plateau: [202, 196, 202],
    peak: [218, 212, 196],
    swamp: [198, 206, 198],
    forestInk: [62, 68, 54],
    cityColor: [28, 26, 22],
    waterInk: [52, 58, 58],
    shadeStrength: 0.42,
    grainAlpha: 0.13,
    vignette: 'rgba(40, 32, 20, 0.2)',
    gridAlpha: 0.22
  };

  PALETTES.atlas = {
    ...PALETTES.ink,
    paper: [246, 243, 235],
    paperDeep: [228, 224, 212],
    ink: [40, 46, 52],
    coast: [56, 70, 84],
    glow: [255, 255, 255],
    sea: [[188, 212, 228], [148, 183, 206], [104, 146, 176]],
    shelf: [206, 226, 238],
    beach: [232, 228, 205],
    grass: [186, 206, 150],
    steppe: [214, 208, 158],
    savanna: [206, 200, 152],
    desert: [234, 216, 164],
    forest: [138, 176, 120],
    rainforest: [110, 156, 104],
    taiga: [150, 178, 150],
    tundra: [214, 216, 208],
    snow: [246, 247, 244],
    mountain: [186, 168, 146],
    hill: [188, 190, 150],
    plateau: [196, 178, 170],
    peak: [222, 212, 198],
    swamp: [138, 166, 158],
    forestInk: [70, 104, 74],
    cityColor: [140, 52, 42],
    waterInk: [58, 100, 130],
    shadeStrength: 0.3,
    grainAlpha: 0.05,
    vignette: 'rgba(40, 50, 60, 0.14)',
    gridAlpha: 0.2
  };

  PALETTES.clay = {
    ...PALETTES.ink,
    paper: [246, 246, 244],
    paperDeep: [231, 231, 227],
    ink: [58, 58, 56],
    coast: [86, 86, 82],
    glow: [255, 255, 255],
    sea: [[228, 229, 230], [213, 215, 217], [197, 200, 203]],
    shelf: [238, 239, 240],
    beach: [236, 235, 231],
    grass: [226, 225, 221],
    steppe: [230, 229, 225],
    savanna: [228, 227, 223],
    desert: [234, 233, 229],
    forest: [214, 214, 210],
    rainforest: [209, 209, 205],
    taiga: [218, 218, 214],
    tundra: [236, 236, 233],
    snow: [250, 250, 248],
    mountain: [204, 203, 199],
    hill: [216, 215, 211],
    plateau: [208, 207, 203],
    peak: [229, 228, 224],
    swamp: [212, 213, 211],
    forestInk: [96, 96, 92],
    cityColor: [50, 50, 48],
    waterInk: [110, 112, 114],
    shadeStrength: 0.44,
    grainAlpha: 0.03,
    vignette: 'rgba(60, 60, 58, 0.08)',
    gridAlpha: 0.24
  };

  /* G4 盐湖色：矿物水体 + 盐霜环。羊皮纸 / 墨线风用方案定值，其余按湖色混沼泽 */
  PALETTES.parchment.saltWater = [176, 190, 176];
  PALETTES.ink.saltWater = [206, 214, 206];
  for (const palette of Object.values(PALETTES)) {
    if (!palette.saltWater) {
      palette.saltWater = palette.sea[0].map(function (value, i) {
        return Math.round(value * 0.45 + palette.swamp[i] * 0.55);
      });
    }
    palette.saltCrust = [236, 233, 220];
  }

  const TERRAIN_SUBTITLE = {
    continents: 'THE CONTINENTAL REALMS',
    archipelago: 'THE SCATTERED ISLES',
    pangaea: 'THE ONE CONTINENT',
    shattered: 'THE SHATTERED COASTS',
    inland: 'THE INNER SEA',
    twin: 'THE TWIN REALMS',
    fjords: 'THE FJORD COASTS',
    imported: 'THE RECOVERED CHART'
  };

  const BIOME_ZH = {
    water: '海洋',
    lake: '湖泊',
    beach: '海岸',
    grass: '草原',
    steppe: '荒原',
    savanna: '稀树草原',
    desert: '荒漠',
    forest: '森林',
    rainforest: '雨林',
    taiga: '针叶林',
    tundra: '苔原',
    snow: '雪原',
    mountain: '山地',
    peak: '高山',
    hill: '丘陵',
    plateau: '高原',
    swamp: '沼泽',
    unassigned: '未分配陆地'
  };

  const TERRAIN_STATS = {
    mountain: 'statMountain',
    hill: 'statHill',
    plateau: 'statPlateau',
    forest: 'statForest',
    grass: 'statGrass',
    swamp: 'statSwamp',
    desert: 'statDesert'
  };

  /* ================================================================
   * 渲染
   * ================================================================ */
  const baseRasters = new WeakMap();
  const analysisRasters = new WeakMap();
  const contourLayers = new WeakMap();
  const featureCanvases = new WeakMap();

  function cachedLayer(cache, world, revision, key, build) {
    let layers = cache.get(world);
    if (!layers || layers.revision !== revision) {
      layers = { revision: revision, entries: new Map() };
      cache.set(world, layers);
    }
    if (layers.entries.has(key)) return layers.entries.get(key);
    const layer = build();
    /* 大图一层就是 25MB，缓存上限降到 2 层 */
    const limit = CW * CH > 3e6 ? 2 : 4;
    if (layers.entries.size >= limit) layers.entries.delete(layers.entries.keys().next().value);
    layers.entries.set(key, layer);
    return layer;
  }

  function makeCanvas(width, height) {
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    return layer;
  }

  let model = null;
  const markers = [];

  const MARKER_SCHEME_KEYS = ['atlas', 'a', 'b', 'c', 'd', 'e'];
  const DISPLAY_TOGGLES = {
    showLabels: 'labels', showCities: 'cities', showRivers: 'rivers', showRoads: 'roadsToggle',
    showFeatures: 'features', showMarkers: 'markersToggle', showLegend: 'legendToggle',
    showGrid: 'grid', showCompass: 'compass', showScale: 'scaleToggle',
    showRegions: 'regions', showReference: 'referenceToggle',
    showDistricts: 'toggleDistricts', showNotes: 'togglePlaceNotes'
  };
  /* 默认显示配置：默认只留地图本体，图例 / 网格 / 罗盘 / 比例尺都不画。
   * 图层预设、存档恢复、初始 state 都从这里取默认值，避免三处各写一套。 */
  const DEFAULT_DISPLAY = {
    showLabels: true, showCities: true, showRivers: true, showRoads: true,
    showFeatures: true, showMarkers: true, showLegend: false, showGrid: false,
    showCompass: false, showScale: false, showRegions: false, showReference: true,
    showDistricts: true, showNotes: false
  };

  /* 预设只描述"相对默认值的差异"；analysis 保留网格，因为网格是分析视图的本体 */
  const LAYER_PRESETS = {
    edit: { ...DEFAULT_DISPLAY, analysisLayer: 'none' },
    publication: { ...DEFAULT_DISPLAY, showReference: false, analysisLayer: 'none' },
    analysis: {
      ...DEFAULT_DISPLAY, showLabels: false, showRoads: false, showMarkers: false,
      showGrid: true, showReference: false, showDistricts: false, analysisLayer: 'elevation'
    },
    player: { ...DEFAULT_DISPLAY, showReference: false, analysisLayer: 'none' }
  };
  const GENERATION_SLIDERS = {
    /* v8 起面板显示「陆地比例」，land = 100 - 旧 sea；sea 仅用于兼容旧存档与旧链接。 */
    land: [22, 75, 48],
    sea: [25, 78, 52],
    variation: [0, 100, 50],
    temperature: [0, 100, 50],
    rainfall: [0, 100, 55]
  };

  /* 地貌底色的三个全局强度，默认值即“打开就有层次”，归零则回到旧版平涂 */
  const DEFAULT_BIOME_SHADING = { elevRamp: 45, patch: 38, texture: 35 };

  const state = {
    style: 'parchment',
    markerScheme: 'atlas',
    ...DEFAULT_DISPLAY,
    layerPolicies: {},
    output: workbench.outputSettings(),
    analysisLayer: 'none',
    analysisOpacity: 0.6,
    biomeShading: { ...DEFAULT_BIOME_SHADING },
    surfaceFamily: 'natural',
    surfaceOverrides: {},
    /* G3：自动河流默认开，城邦宜居度才能吃到河谷淡水加成 */
    autoRivers: true,
    tool: 'select',
    brush: 34,
    brushStrength: 1,
    brushHardness: 0.5,
    viewScale: 1,
    viewX: 0,
    viewY: 0,
    panelView: 'generate',
    canvasPreset: 'small',
    continents: 'auto',
    climateBelt: 'temperate',
    settlementDensity: 1,
    settlements: 'auto',
    uiTheme: 'light',
    paramsDirty: false,
    lastParams: '',
    dirtySinceExport: false,
    unsavedEdits: false,
    draftSavedAt: 0,
    draftError: null,
    seed: (Math.random() * 0xFFFFFFFF) >>> 0
  };

  function getGrainCanvas() {
    if (getGrainCanvas._cache) return getGrainCanvas._cache;
    const c = document.createElement('canvas');
    c.width = 140;
    c.height = 140;
    const g = c.getContext('2d');
    const img = g.createImageData(140, 140);
    const r = mulberry32(20261123);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 185 + r() * 70;
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    getGrainCanvas._cache = c;
    return c;
  }

  /* ================================================================
   * 地貌底色：海拔色阶 / 低频斑驳 / 材质纹理
   * 三者都只作用于渲染，不改 landClasses、区域与面积统计。
   * ================================================================ */
  const SURFACE_TONES = [
    'grass', 'steppe', 'savanna', 'desert', 'forest', 'rainforest', 'taiga',
    'tundra', 'snow', 'mountain', 'hill', 'plateau', 'peak', 'swamp', 'beach'
  ];

  const TONE_TEXTURE = {
    grass: 'grass', savanna: 'grass', steppe: 'grain', tundra: 'grain',
    forest: 'forest', rainforest: 'forest', taiga: 'forest',
    desert: 'sand', hill: 'hill', mountain: 'rock', plateau: 'mesa',
    swamp: 'water', beach: 'grain', peak: 'snow', snow: 'snow'
  };

  const TEXTURE_SIZE = 64;
  const NOISE_SIZE = 32;
  const textureTables = new Map();

  function mix3(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }

  function clampByte(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v;
  }

  /* 按地貌自己的高程区间归一，否则草原永远只用得到色阶的下三分之一 */
  function surfaceRange(tone, th) {
    const mountain = (th && th.mountainMin) || 0.48;
    const peak = Math.min(1, mountain + 0.25);
    if (tone === 'beach') return [0, 0.022];
    if (tone === 'swamp') return [0, Math.max(0.035, (th && th.swampElevMax) || 0.055)];
    if (tone === 'hill') {
      const low = th && th.hillMin > 0 ? th.hillMin : mountain * 0.55;
      return [Math.max(0.03, low), mountain];
    }
    if (tone === 'mountain' || tone === 'snow') return [mountain, 1];
    if (tone === 'peak') return [peak, 1];
    if (tone === 'plateau') return [mountain, peak];
    return [0.012, Math.max(0.06, mountain * 0.9)];
  }

  function deriveSurface(base, override) {
    if (override && override.low && override.high) {
      return { low: override.low, high: override.high, base: base };
    }
    const spread = Math.max(base[0], base[1], base[2]) - Math.min(base[0], base[1], base[2]);
    if (spread <= 6) {
      /* 灰阶主题（白模）只做明度，不加色相，避免染成彩色 */
      return {
        low: [base[0] * 0.86, base[1] * 0.86, base[2] * 0.86],
        high: [
          clampByte(base[0] > 200 ? base[0] + 7 : base[0] * 1.12 + 5),
          clampByte(base[1] > 200 ? base[1] + 7 : base[1] * 1.12 + 5),
          clampByte(base[2] > 200 ? base[2] + 7 : base[2] * 1.12 + 5)
        ],
        base: base
      };
    }
    return {
      low: [clampByte(base[0] * 0.84 + 2), clampByte(base[1] * 0.87 + 4), clampByte(base[2] * 0.82 + 10)],
      high: [clampByte(base[0] * 1.10 + 14), clampByte(base[1] * 1.06 + 8), clampByte(base[2] * 0.99)],
      base: base
    };
  }

  /* 256 级色阶查表：渲染时按归一高程取色，省掉每像素两次三段插值 */
  function buildRampTables(surfaces, ranges, strength) {
    const table = {};
    for (const tone of SURFACE_TONES) {
      const surface = surfaces[tone];
      if (!surface || !ranges[tone]) continue;
      const data = new Uint8Array(256 * 3);
      for (let i = 0; i < 256; i++) {
        const et = i / 255;
        const tt = 0.5 + (et - 0.5) * strength;
        const ramp = tt < 0.5
          ? mix3(surface.low, surface.base, tt * 2)
          : mix3(surface.base, surface.high, (tt - 0.5) * 2);
        data[i * 3] = clampByte(ramp[0]);
        data[i * 3 + 1] = clampByte(ramp[1]);
        data[i * 3 + 2] = clampByte(ramp[2]);
      }
      table[tone] = data;
    }
    return table;
  }

  function buildSurfaces(pal) {
    const table = {};
    for (const tone of SURFACE_TONES) {
      table[tone] = deriveSurface(pal[tone] || pal.grass, pal.surface && pal.surface[tone]);
    }
    return table;
  }

  /* ================================================================
   * 地貌色族：只替换陆地底色，纸纹、墨色、水系与符号保持主题原样
   * 做法是把每个 tone 的原色过一次 HSL 变换再重新推导 low/high，
   * 因此 7 个主题不必手配 7×3×15 组色值。
   * ================================================================ */
  const SURFACE_TONE_LABELS = {
    grass: '草原', steppe: '荒原', savanna: '稀树草原', desert: '荒漠',
    forest: '森林', rainforest: '雨林', taiga: '针叶林', tundra: '苔原',
    snow: '积雪', mountain: '山地', hill: '丘陵', plateau: '高原',
    peak: '山峰', swamp: '沼泽', beach: '海岸'
  };

  /* 每个色调由哪个大地类、在什么气候下产生——面板悬停提示用。
     大地类只有 7 种（右键「改变地貌」改的就是它），色调是它按温度/降水细分的结果。 */
  const TONE_ORIGIN = {
    grass: '草原类 · 温带',
    savanna: '草原类 · 炎热',
    tundra: '草原类 / 荒漠类 · 寒冷',
    snow: '草原类 / 山地 · 极冷',
    forest: '森林类 · 温带',
    rainforest: '森林类 · 湿热',
    taiga: '森林类 · 寒冷',
    desert: '荒漠类 · 干旱',
    steppe: '荒漠类 · 半干旱',
    mountain: '山地 · 温带',
    peak: '山地 · 高海拔',
    hill: '丘陵 · 不随气候变化',
    plateau: '高原 · 手绘或按比例生成',
    swamp: '沼泽 · 低洼且湿润',
    beach: '海岸 · 海拔最低的一圈'
  };

  const SURFACE_FAMILIES = [
    { id: 'natural', name: '自然', hint: '主题原色' },
    {
      id: 'vintage', name: '复古', hint: '偏暖、降饱和、略压暗',
      sat: 0.66, light: 0.94, contrast: 0.9, warm: 0.95
    },
    {
      id: 'muted', name: '低饱和', hint: '灰调、略提亮、偏冷',
      sat: 0.34, light: 1.02, contrast: 0.88, warm: -0.55
    }
  ];

  /* 少数主题要按自身明度再调一档：夜间主题提亮会发灰，白模只能靠色偏区分 */
  const SURFACE_FAMILY_TUNING = {
    night: {
      vintage: { light: 1.05, contrast: 0.95, warm: 1.15 },
      muted: { sat: 0.45, light: 1.04, warm: -0.4 }
    },
    clay: {
      vintage: { light: 0.96, contrast: 0.9, warm: 1.1 },
      muted: { contrast: 0.74, light: 1.03, warm: 0.05 }
    },
    woodcut: {
      vintage: { sat: 0.6, light: 0.95 }
    },
    atlas: {
      muted: { sat: 0.3, light: 1.02 }
    }
  };

  function rgbToHsl(c) {
    const r = c[0] / 255;
    const g = c[1] / 255;
    const b = c[2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    const d = max - min;
    let h = 0;
    let s = 0;
    if (d > 1e-6) {
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
    }
    return [h, s, l];
  }

  function hslToRgb(h, s, l) {
    if (s <= 0) {
      const v = l * 255;
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const channel = function (t) {
      let u = t;
      if (u < 0) u += 1;
      if (u > 1) u -= 1;
      if (u < 1 / 6) return p + (q - p) * 6 * u;
      if (u < 1 / 2) return q;
      if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6;
      return p;
    };
    const hue = ((h % 360) + 360) % 360 / 360;
    return [channel(hue + 1 / 3) * 255, channel(hue) * 255, channel(hue - 1 / 3) * 255];
  }

  function familySpec(styleId, familyId) {
    const family = SURFACE_FAMILIES.find(function (item) { return item.id === familyId; }) || SURFACE_FAMILIES[0];
    if (family.id === 'natural') return family;
    const tuning = (SURFACE_FAMILY_TUNING[styleId] || {})[family.id];
    return tuning ? { ...family, ...tuning } : family;
  }

  function tintSurface(base, family) {
    if (!family || family.id === 'natural') return base;
    const hsl = rgbToHsl(base);
    const s = clamp(hsl[1] * (family.sat == null ? 1 : family.sat), 0, 1);
    let l = (hsl[2] - 0.5) * (family.contrast == null ? 1 : family.contrast) + 0.5;
    l = clamp(l * (family.light == null ? 1 : family.light), 0, 1);
    const out = hslToRgb(hsl[0], s, l);
    /* 色温用比例偏移而不是加常数：深色主题（夜间、白模）不会被加爆，
       浅色主题也能拿到同样的暖/冷手感 */
    let warm = family.warm || 0;
    /* 高光（雪线、峰顶、白模）只吃一半色偏，否则复古主题的雪会变成奶黄 */
    const highlight = clamp((hsl[2] - 0.82) / 0.18, 0, 1);
    warm *= 1 - highlight * 0.55;
    return [
      Math.round(clampByte(out[0] * (1 + warm * 0.115))),
      Math.round(clampByte(out[1] * (1 + warm * 0.02))),
      Math.round(clampByte(out[2] * (1 - warm * 0.125)))
    ];
  }

  function overrideSignature(overrides) {
    if (!overrides) return '';
    const keys = Object.keys(overrides).filter(function (tone) { return overrides[tone]; }).sort();
    if (!keys.length) return '';
    let hash = 2166136261;
    for (const tone of keys) {
      const value = overrides[tone];
      const slots = ['low', 'base', 'high'].map(function (slot) {
        return value[slot] ? value[slot].join(',') : '-';
      });
      const text = tone + ':' + slots.join('|');
      for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
      }
    }
    return (hash >>> 0).toString(36);
  }

  let paletteMemoKey = '';
  let paletteMemoValue = null;

  /* 返回一份按色族与自定义色板改过陆地色的调色板副本；其余字段原样引用，
     所以纸纹、墨色、海面、符号完全不受色族影响。 */
  function paletteFor(styleId, familyId, overrides) {
    const style = PALETTES[styleId] ? styleId : 'parchment';
    const family = SURFACE_FAMILIES.some(function (item) { return item.id === familyId; })
      ? familyId : 'natural';
    const signature = overrideSignature(overrides);
    const key = style + '|' + family + '|' + signature;
    if (key === paletteMemoKey) return paletteMemoValue;
    const base = PALETTES[style];
    if (family === 'natural' && !signature) {
      paletteMemoKey = key;
      paletteMemoValue = base;
      return base;
    }
    const spec = familySpec(style, family);
    const pal = { ...base };
    pal.surface = {};
    for (const tone of SURFACE_TONES) {
      const source = base[tone] || base.grass;
      const override = overrides && overrides[tone];
      if (override && override.low && override.base && override.high) {
        pal[tone] = override.base;
        pal.surface[tone] = { low: override.low, high: override.high };
      } else {
        pal[tone] = tintSurface(source, spec);
      }
    }
    paletteMemoKey = key;
    paletteMemoValue = pal;
    return pal;
  }

  function currentPalette() {
    return paletteFor(state.style, state.surfaceFamily, state.surfaceOverrides);
  }

  function surfaceOverrideCount(overrides) {
    if (!overrides) return 0;
    return Object.keys(overrides).filter(function (tone) {
      const value = overrides[tone];
      return value && value.low && value.base && value.high;
    }).length;
  }

  function serializeSurfaceOverrides(overrides) {
    const out = {};
    if (!overrides) return out;
    for (const tone of SURFACE_TONES) {
      const value = overrides[tone];
      if (!value || !value.low || !value.base || !value.high) continue;
      out[tone] = {
        low: value.low.map(function (v) { return Math.round(clampByte(v)); }),
        base: value.base.map(function (v) { return Math.round(clampByte(v)); }),
        high: value.high.map(function (v) { return Math.round(clampByte(v)); })
      };
    }
    return out;
  }

  /* 读档时逐格校验：色值必须是 0–255 的整数，缺一段就整格丢弃，
     免得半套色阶把 low/high 推到奇怪的位置。 */
  function readSurfaceOverrides(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    const readSlot = function (value, label) {
      if (!Array.isArray(value) || value.length !== 3) return null;
      const rgb = [];
      for (const channel of value) {
        if (typeof channel !== 'number') throw new Error(label + '颜色分量必须是数字');
        rgb.push(archiveInteger(channel, 0, 255, label));
      }
      return rgb;
    };
    for (const tone of SURFACE_TONES) {
      const value = raw[tone];
      if (!value || typeof value !== 'object') continue;
      const low = readSlot(value.low, '地貌色板');
      const base = readSlot(value.base, '地貌色板');
      const high = readSlot(value.high, '地貌色板');
      if (low && base && high) out[tone] = { low: low, base: base, high: high };
    }
    return out;
  }

  function toHexColor(c) {
    const hex = function (v) {
      const n = Math.round(clampByte(v));
      return (n < 16 ? '0' : '') + n.toString(16);
    };
    return '#' + hex(c[0]) + hex(c[1]) + hex(c[2]);
  }

  function fromHexColor(text) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(text || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function hashTex(x, y, salt) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(salt | 0, 362437);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  }

  function buildTextureTable(kind) {
    const size = TEXTURE_SIZE;
    const table = new Float32Array(size * size);
    const seed = kind.charCodeAt(0) * 37 + kind.length * 11;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let v = 0;
        if (kind === 'grass') {
          /* 草簇：每 2×4 单元按概率出一根短竖纹，再叠零星颗粒 */
          if (hashTex(x >> 1, y >> 2, seed) > 0.62) v = -0.7;
          if (hashTex(x >> 2, y >> 2, seed + 4) > 0.9) v -= 0.2;
        } else if (kind === 'forest') {
          /* 树冠：8×8 单元内随机位置一个圆斑，约三分之一的单元留空 */
          const cx = x >> 3;
          const cy = y >> 3;
          if (hashTex(cx, cy, seed + 5) > 0.16) {
            const ox = hashTex(cx, cy, seed) * 8;
            const oy = hashTex(cx, cy, seed + 1) * 8;
            const d = Math.hypot((x & 7) - ox, (y & 7) - oy);
            const r = 1.6 + hashTex(cx, cy, seed + 2) * 1.6;
            v = d < r ? -0.85 : d < r + 0.8 ? 0.3 : 0;
          }
        } else if (kind === 'sand') {
          /* 沙纹：横向波纹，每 16 列换一次相位，避免通篇一条直线 */
          const phase = hashTex(x >> 4, 0, seed) * 6.28;
          v = Math.sin(y * 0.9 + phase) > 0.55 ? -0.55 : 0;
        } else if (kind === 'hill') {
          const phase = hashTex(0, y >> 4, seed) * 6.28;
          v = Math.sin(x * 0.09 + phase) > 0.7 ? -0.5 : 0;
        } else if (kind === 'rock') {
          const g = x * 0.7 + y + hashTex(x >> 2, y >> 2, seed) * 3;
          v = g % 9 < 1.6 ? -0.7 : 0;
        } else if (kind === 'mesa') {
          /* 台地横纹：每隔 13 行，按 4 列一段随机断开 */
          if (y % 10 === 0) v = hashTex(x >> 2, y, seed) > 0.3 ? -0.6 : 0;
        } else if (kind === 'water') {
          const phase = hashTex(x >> 4, y >> 4, seed) * 6.28;
          v = Math.sin(y * 1.2 + phase) > 0.75 ? 0.5 : 0;
        } else if (kind === 'snow') {
          v = hashTex(x, y, seed) > 0.94 ? 0.7 : 0;
        } else {
          v = hashTex(x, y, seed) > 0.9 ? 0.45 : 0;
        }
        /* 每个像素再叠一点细颗粒，纹理才不是零散的点而是有“面”的质感 */
        table[y * size + x] = v + (hashTex(x, y, seed + 99) - 0.5) * 0.16;
      }
    }
    return table;
  }

  function textureFor(kind) {
    if (!textureTables.has(kind)) textureTables.set(kind, buildTextureTable(kind));
    return textureTables.get(kind);
  }

  function sampleTexture(kind, gx, gy) {
    const table = textureFor(kind);
    /* 1 格约 3.3 像素，按 1.3 纹素/格取样：纹理落在大约 3 像素的笔触上，
       再密就会变成高频噪点 */
    /* 3.2 纹素/格 ≈ 1 纹素 1 像素：笔触是细线而不是方块 */
    const u = Math.floor(gx * 3.2) & (TEXTURE_SIZE - 1);
    const v = Math.floor(gy * 3.2) & (TEXTURE_SIZE - 1);
    return table[v * TEXTURE_SIZE + u];
  }

  function buildNoiseTable(size, salt) {
    const table = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) table[y * size + x] = hashTex(x, y, salt);
    }
    return table;
  }

  const PATCH_NOISE_A = buildNoiseTable(NOISE_SIZE, 9137);
  const PATCH_NOISE_B = buildNoiseTable(NOISE_SIZE, 4271);

  function sampleNoiseTable(table, u, v) {
    const size = NOISE_SIZE;
    const x0 = Math.floor(u);
    const y0 = Math.floor(v);
    const tx = u - x0;
    const ty = v - y0;
    const xa = x0 & (size - 1);
    const ya = y0 & (size - 1);
    const xb = (xa + 1) & (size - 1);
    const yb = (ya + 1) & (size - 1);
    const top = table[ya * size + xa] + (table[ya * size + xb] - table[ya * size + xa]) * tx;
    const bottom = table[yb * size + xa] + (table[yb * size + xb] - table[yb * size + xa]) * tx;
    return top + (bottom - top) * ty;
  }

  function patchNoiseAt(gx, gy) {
    const a = sampleNoiseTable(PATCH_NOISE_A, gx * (NOISE_SIZE / 26), gy * (NOISE_SIZE / 26));
    const b = sampleNoiseTable(PATCH_NOISE_B, gx * (NOISE_SIZE / 9), gy * (NOISE_SIZE / 9));
    /* 双线性插值会把随机表值平均到 0.5 附近，实测只摆动 ±0.09；
       这里做一次对比度拉伸，否则斑驳滑块拉满也看不出来 */
    const t = a * 0.62 + b * 0.38;
    return clamp((t - 0.5) * 2.8, -0.5, 0.5);
  }

  function shadingKey(value) {
    const v = value || DEFAULT_BIOME_SHADING;
    return (v.elevRamp | 0) + '.' + (v.patch | 0) + '.' + (v.texture | 0);
  }

  function prepareBaseRaster(model, pal, shadingValue) {
    const sea = pal.sea;
    const shading = shadingValue || DEFAULT_BIOME_SHADING;
    const rampStrength = clamp((shading.elevRamp || 0) / 100, 0, 1);
    /* 斑驳与纹理用 ^0.6 抬高低强度段：默认 30 / 25 时也有可见手感，
       否则滑块前 40% 几乎是死区，用户会以为功能没生效 */
    const patchStrength = Math.pow(clamp((shading.patch || 0) / 100, 0, 1), 0.6);
    const texStrength = Math.pow(clamp((shading.texture || 0) / 100, 0, 1), 0.6);
    const surfaces = buildSurfaces(pal);
    /* 斑驳是低频噪声，按格预计算再插值，比逐像素做双线性噪声省一个数量级 */
    const patchGrid = patchStrength > 0 ? new Float32Array(GW * GH) : null;
    if (patchGrid) {
      let low = Infinity;
      let high = -Infinity;
      for (let gy = 0; gy < GH; gy++) {
        for (let gx = 0; gx < GW; gx++) {
          const v = patchNoiseAt(gx, gy);
          patchGrid[gy * GW + gx] = v;
          if (v < low) low = v;
          if (v > high) high = v;
        }
      }
      /* 拉伸到 -1..1，保证滑块 100 时一定用满强度 */
      const span = Math.max(1e-3, high - low);
      for (let i = 0; i < patchGrid.length; i++) {
        patchGrid[i] = ((patchGrid[i] - low) / span) * 2 - 1;
      }
    }
    const surfaceRanges = {};
    let rampTables = null;
    if (rampStrength > 0) {
      for (const tone of SURFACE_TONES) surfaceRanges[tone] = surfaceRange(tone, model.biomeThresholds);
      rampTables = buildRampTables(surfaces, surfaceRanges, rampStrength);
    }
    /* 交界柔化预计算：按格算好“邻格平均色”，渲染时只查表，
       逐像素查四邻在 1600×1000 的导出里会明显拖慢 */
    let edgeTint = null;
    let edgeMask = null;
    if (rampStrength > 0 && model.landClasses) {
      const classes = model.landClasses;
      edgeTint = new Float32Array(GW * GH * 3);
      edgeMask = new Uint8Array(GW * GH);
      for (let gy = 0; gy < GH; gy++) {
        for (let gx = 0; gx < GW; gx++) {
          const i = gy * GW + gx;
          const own = classes[i];
          if (own <= 0) continue;
          let nr = 0;
          let ng = 0;
          let nb = 0;
          let count = 0;
          const add = function (j) {
            const code = classes[j];
            if (code <= 0 || code === own || code === 8) return;
            const nc = pal[terrainEngine.KEYS[code]] || pal.grass;
            nr += nc[0];
            ng += nc[1];
            nb += nc[2];
            count++;
          };
          if (gx > 0) add(i - 1);
          if (gx < GW - 1) add(i + 1);
          if (gy > 0) add(i - GW);
          if (gy < GH - 1) add(i + GW);
          if (count) {
            edgeTint[i * 3] = nr / count;
            edgeTint[i * 3 + 1] = ng / count;
            edgeTint[i * 3 + 2] = nb / count;
            edgeMask[i] = 1;
          }
        }
      }
    }

    /* 纹理表提前取好，避免每个像素都走一次 Map 查找 */
    const texTables = {};
    if (texStrength > 0) {
      for (const kind of Object.values(TONE_TEXTURE)) texTables[kind] = textureFor(kind);
    }
    return { rampStrength, patchStrength, texStrength, surfaces, patchGrid, surfaceRanges,
      rampTables, edgeTint, edgeMask, texTables };
  }

  function buildBaseRaster(model, pal, width, height, shadingValue, pixelsOnly = false) {
    // A paper fit can produce a fractional raster size. Use integer strides
    // for both the canvas allocation and every write to its RGBA buffer.
    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    const layer = pixelsOnly ? null : makeCanvas(width, height);
    const bctx = layer?.getContext('2d');
    const img = bctx?.createImageData(width, height);
    const data = img?.data ?? new Uint8ClampedArray(width * height * 4);
    const sx = (GW - 1) / Math.max(1, width - 1);
    const sy = (GH - 1) / Math.max(1, height - 1);
    const { rampStrength, patchStrength, texStrength, surfaces, patchGrid, surfaceRanges,
      rampTables, edgeTint, edgeMask, texTables } = prepareBaseRaster(model, pal, shadingValue);
    const sea = pal.sea;
    const regions = model.regions;
    const grid = model.cellRegion;
    const modern = Boolean(model.terrainFields);
    const swampTint = [
      pal.swamp[0] * 0.65 + sea[1][0] * 0.35,
      pal.swamp[1] * 0.65 + sea[1][1] * 0.35,
      pal.swamp[2] * 0.65 + sea[1][2] * 0.35
    ];

    const linkedCoasts = model.generation?.generatorVersion >= 11;
    const shelfWidth = linkedCoasts ? clamp(135 / (model.metrics?.cellKm || 5), 4, 13) : 12;
    for (let y = 0; y < height; y++) {
      const fy = Math.min(GH - 1, y * sy);
      const gy0 = fy | 0;
      const gy1 = Math.min(GH - 1, gy0 + 1);
      const ty = fy - gy0;
      const r0 = gy0 * GW;
      const r1 = gy1 * GW;

      for (let x = 0; x < width; x++) {
        const fx = Math.min(GW - 1, x * sx);
        const gx0 = fx | 0;
        const gx1 = Math.min(GW - 1, gx0 + 1);
        const tx = fx - gx0;

        const i00 = r0 + gx0;
        const i10 = r0 + gx1;
        const i01 = r1 + gx0;
        const i11 = r1 + gx1;
        const w00 = (1 - tx) * (1 - ty);
        const w10 = tx * (1 - ty);
        const w01 = (1 - tx) * ty;
        const w11 = tx * ty;

        const e = model.elev[i00] * w00 + model.elev[i10] * w10 + model.elev[i01] * w01 + model.elev[i11] * w11;
        const n1 = pixelsOnly && modern ? 0 : hash2(x, y, 13) - 0.5;
        const n2 = pixelsOnly && modern ? 0 : hash2(y, x, 29) - 0.5;
        let sample = i00;
        if (modern) {
          sample = (ty >= 0.5 ? r1 : r0) + (tx >= 0.5 ? gx1 : gx0);
          if ((model.elev[sample] > 0) !== (e > 0)) {
            // 插值后的岸线与最近格点有偏移时，选同一侧地格。
            sample = i00;
            if ((e > 0 && model.elev[i10] > model.elev[sample]) || (e <= 0 && model.elev[i10] < model.elev[sample])) sample = i10;
            if ((e > 0 && model.elev[i01] > model.elev[sample]) || (e <= 0 && model.elev[i01] < model.elev[sample])) sample = i01;
            if ((e > 0 && model.elev[i11] > model.elev[sample]) || (e <= 0 && model.elev[i11] < model.elev[sample])) sample = i11;
          }
        }
        const ri = grid ? grid[sample] : -1;
        const reg = ri >= 0 && regions[ri] ? regions[ri] : null;

        let cr;
        let cg;
        let cb;

        if (e <= 0) {
          const d = -e;
          const deepT = smoothstep(0.02, 0.55, d);
          let c1;
          let c2;
          let tt;
          if (deepT < 0.5) {
            c1 = sea[0];
            c2 = sea[1];
            tt = deepT * 2;
          } else {
            c1 = sea[1];
            c2 = sea[2];
            tt = (deepT - 0.5) * 2;
          }
          cr = c1[0] + (c2[0] - c1[0]) * tt;
          cg = c1[1] + (c2[1] - c1[1]) * tt;
          cb = c1[2] + (c2[2] - c1[2]) * tt;
          const wd = model.waterDist && model.waterDist[i00] >= 0 ? model.waterDist[i00] : 99;
          const shallow = 1 - smoothstep(1, shelfWidth, wd);
          const inner = 1 - smoothstep(0, 4, wd);
          const shelfColor = pal.shelf || pal.beach;
          const shelfMix = (linkedCoasts ? 0.25 : 0.4) * shallow + (linkedCoasts ? 0.10 : 0.16) * inner;
          cr = lerp(cr, shelfColor[0], shelfMix);
          cg = lerp(cg, shelfColor[1], shelfMix);
          cb = lerp(cb, shelfColor[2], shelfMix);
          const shelf = (1 - smoothstep(0, 0.05, d)) * (linkedCoasts ? 0.15 : 0.28);
          cr = lerp(cr, pal.beach[0], shelf);
          cg = lerp(cg, pal.beach[1], shelf);
          cb = lerp(cb, pal.beach[2], shelf);
          if (modern && model.waterType[sample] === 2) {
            const saltLake = reg && reg.salt;
            const target = saltLake ? pal.saltWater : pal.swamp;
            const mix = saltLake ? 0.55 : 0.2;
            cr = lerp(cr, target[0], mix);
            cg = lerp(cg, target[1], mix);
            cb = lerp(cb, target[2], mix);
          }
          if (reg && reg.params.depth !== undefined) {
            const dk = 1 - clamp((reg.params.depth - 1) * 0.22, -0.16, 0.3);
            cr *= dk;
            cg *= dk;
            cb *= dk;
          }
          cr += n1 * 5;
          cg += n1 * 5;
          cb += n1 * 5;
        } else {
          let tone;
          if (modern) {
            tone = terrainToneAt(model, sample);
          } else {
            const t = (model.temp[i00] * w00 + model.temp[i10] * w10 + model.temp[i01] * w01 + model.temp[i11] * w11) + n1 * 0.05;
            const m = (model.moist[i00] * w00 + model.moist[i10] * w10 + model.moist[i01] * w01 + model.moist[i11] * w11) + n2 * 0.05;
            const forcedCode = model.forced[i00];
            const key = forcedCode > 0 ? FORCED_KEYS[forcedCode] : biomeKey(e, t, m, model.biomeThresholds);
            tone = biomeTone(key, t, m, model.biomeThresholds);
          }
          const toneKey = tone === 'unassigned' ? 'grass' : tone;
          const surf = surfaces[toneKey] || surfaces.grass;
          const col = tone === 'unassigned' ? pal.paperDeep : pal[tone] || pal.grass;
          let lr = col[0];
          let lg = col[1];
          let lb = col[2];

          /* 海拔色阶：同类型内低处偏冷偏暗、高处偏暖偏亮 */
          if (rampStrength > 0 && surf) {
            const rampTable = rampTables[toneKey] || rampTables.grass;
            if (rampTable) {
              const range = surfaceRanges[toneKey] || surfaceRanges.grass;
              const et = (e - range[0]) / Math.max(1e-4, range[1] - range[0]);
              const index = ((et <= 0 ? 0 : et >= 1 ? 255 : (et * 255) | 0)) * 3;
              lr = rampTable[index];
              lg = rampTable[index + 1];
              lb = rampTable[index + 2];
            }
          }

          /* 低频斑驳：独立的明暗抖动，不与色阶同向——色阶已经把高处推向 high，
             再往 high 混会被抵消，所以这里直接加减明度 */
          if (patchStrength > 0 && patchGrid) {
            const pn = patchGrid[i00] * w00 + patchGrid[i10] * w10 + patchGrid[i01] * w01 + patchGrid[i11] * w11;
            const lift = pn * 42 * patchStrength;
            lr = clampByte(lr + lift);
            lg = clampByte(lg + lift);
            lb = clampByte(lb + lift);
          }

          const sh = model.shade[i00] * w00 + model.shade[i10] * w10 + model.shade[i01] * w01 + model.shade[i11] * w11;
          const mul = 1 + (sh - 0.5) * pal.shadeStrength;
          cr = lr * mul + n1 * 6;
          cg = lg * mul + n1 * 6 + n2 * 2;
          cb = lb * mul + n1 * 6;

          if (reg) {
            if (reg.type === 'desert') {
              const k = clamp((reg.params.aridity - 1) * 0.45, -0.25, 0.45);
              cr = lerp(cr, pal.beach[0], k);
              cg = lerp(cg, pal.beach[1], k);
              cb = lerp(cb, pal.beach[2], k);
            } else if (reg.type === 'grass') {
              const k = clamp((reg.params.lush - 1) * 0.4, -0.25, 0.3);
              const target = k >= 0 ? pal.forest : pal.steppe;
              cr = lerp(cr, target[0], Math.abs(k));
              cg = lerp(cg, target[1], Math.abs(k));
              cb = lerp(cb, target[2], Math.abs(k));
            } else if (reg.type === 'swamp') {
              const k = clamp((reg.params.wetness - 1) * 0.4, 0, 0.4);
              cr = lerp(cr, swampTint[0], k);
              cg = lerp(cg, swampTint[1], k);
              cb = lerp(cb, swampTint[2], k);
            } else if (reg.type === 'mountain') {
              const k = clamp((reg.params.height - 1) * 0.35, 0, 0.32);
              cr = lerp(cr, pal.peak[0], k);
              cg = lerp(cg, pal.peak[1], k);
              cb = lerp(cb, pal.peak[2], k);
            } else if (reg.type === 'hill') {
              const k = clamp((reg.params.relief - 1) * 0.3, -0.22, 0.22);
              const target = k >= 0 ? pal.mountain : pal.grass;
              cr = lerp(cr, target[0], Math.abs(k));
              cg = lerp(cg, target[1], Math.abs(k));
              cb = lerp(cb, target[2], Math.abs(k));
            } else if (reg.type === 'plateau') {
              const k = clamp((reg.params.height - 1) * 0.3, -0.2, 0.2);
              const target = k >= 0 ? pal.peak : pal.mountain;
              cr = lerp(cr, target[0], Math.abs(k));
              cg = lerp(cg, target[1], Math.abs(k));
              cb = lerp(cb, target[2], Math.abs(k));
            }
          }

          /* 交界柔化：只混 14%，不改变任何分类数据 */
          if (edgeMask && edgeMask[sample]) {
            const p3 = sample * 3;
            cr = lerp(cr, edgeTint[p3], 0.14);
            cg = lerp(cg, edgeTint[p3 + 1], 0.14);
            cb = lerp(cb, edgeTint[p3 + 2], 0.14);
          }

          /* 材质纹理：按格取样而不是按栅格像素，1x / 2x 输出尺度一致 */
          if (texStrength > 0) {
            const tbl = texTables[TONE_TEXTURE[toneKey] || 'grain'];
            if (tbl) {
              const u = Math.floor((gx0 + tx) * 1.3) & (TEXTURE_SIZE - 1);
              const v = Math.floor((gy0 + ty) * 1.3) & (TEXTURE_SIZE - 1);
              /* 纹理本身是稀疏笔触，基础振幅要够大才看得见；
                 低强度用 ^0.8 抬高一点，避免 20% 以下完全消失 */
              const amp = 30 * texStrength;
              const tex = tbl[v * TEXTURE_SIZE + u] * amp;
              cr += tex;
              cg += tex;
              cb += tex * 0.92;
            }
          }
        }

        const p = (y * width + x) * 4;
        data[p] = cr < 0 ? 0 : cr > 255 ? 255 : cr;
        data[p + 1] = cg < 0 ? 0 : cg > 255 ? 255 : cg;
        data[p + 2] = cb < 0 ? 0 : cb > 255 ? 255 : cb;
        data[p + 3] = 255;
      }
    }

    if (pixelsOnly) return data;
    bctx.putImageData(img, 0, 0);
    return layer;
  }

  // Reuse the same shading at world grid nodes. The viewport interpolates these
  // colors in device pixels and tests interpolated elevation separately at shores.
  function buildViewportRaster(model, colors, width, height, sample) {
    const layer = makeCanvas(width, height);
    const context = layer.getContext('2d');
    const image = context.createImageData(width, height);
    const data = image.data, elev = model.elev;
    const sx = (GW - 1) / (sample.fieldW - 1), sy = (GH - 1) / (sample.fieldH - 1);
    const columns = new Int32Array(width), fractions = new Float64Array(width);
    for (let x = 0; x < width; x++) {
      const fx = Math.min(GW - 1, (x + sample.x) * sx);
      columns[x] = fx | 0;
      fractions[x] = fx - columns[x];
    }
    let offset = 0;
    for (let y = 0; y < height; y++) {
      const fy = Math.min(GH - 1, (y + sample.y) * sy);
      const top = fy | 0, ty = fy - top;
      const row = top * GW, nextRow = Math.min(top + 1, GH - 1) * GW;
      for (let x = 0; x < width; x++) {
        const left = columns[x], right = Math.min(left + 1, GW - 1), tx = fractions[x];
        const a = row + left, b = row + right, c = nextRow + left, d = nextRow + right;
        const ea = elev[a], eb = elev[b], ec = elev[c], ed = elev[d];
        let wa = (1 - tx) * (1 - ty), wb = tx * (1 - ty), wc = (1 - tx) * ty, wd = tx * ty;
        const aLand = ea > 0, bLand = eb > 0, cLand = ec > 0, dLand = ed > 0;
        if (aLand !== bLand || aLand !== cLand || aLand !== dLand) {
          // Blend samples on the pixel's side of the continuous shoreline only.
          const land = ea * wa + eb * wb + ec * wc + ed * wd > 0;
          if (aLand !== land) wa = 0;
          if (bLand !== land) wb = 0;
          if (cLand !== land) wc = 0;
          if (dLand !== land) wd = 0;
          const weight = 1 / (wa + wb + wc + wd);
          wa *= weight;
          wb *= weight;
          wc *= weight;
          wd *= weight;
        }
        const pa = a * 4, pb = b * 4, pc = c * 4, pd = d * 4;
        data[offset++] = colors[pa] * wa + colors[pb] * wb + colors[pc] * wc + colors[pd] * wd;
        data[offset++] = colors[pa + 1] * wa + colors[pb + 1] * wb + colors[pc + 1] * wc + colors[pd + 1] * wd;
        data[offset++] = colors[pa + 2] * wa + colors[pb + 2] * wb + colors[pc + 2] * wc + colors[pd + 2] * wd;
        data[offset++] = 255;
      }
    }
    context.putImageData(image, 0, 0);
    return layer;
  }

  const VIEW_TILE_SIZE = 256;
  const VIEW_TILE_BYTES = 26 * 1024 ** 2;
  let viewportTerrain = null;

  function screenTerrain(scene, pal, key) {
    if (viewportTerrain?.model === scene.model && viewportTerrain.key === key) return viewportTerrain;
    viewportTerrain = null;
    const { model, state } = scene;
    // At integer grid nodes the base renderer can turn theme and terrain fields into
    // reusable material samples. Intermediate frames draw a small raster from them.
    const colors = buildBaseRaster(model, pal, GW, GH, state.biomeShading, true);
    viewportTerrain = { model, key, colors, tiles: new Map(), bytes: 0, overview: null };
    return viewportTerrain;
  }

  function paintViewportTiles(scene, store, kind, build) {
    const { ctx, camera, deviceScale } = scene;
    const rate = Math.max(0.125, Math.pow(1.06, Math.ceil(Math.log(deviceScale) / Math.log(1.06))));
    const fieldW = Math.ceil(CW * rate), fieldH = Math.ceil(CH * rate);
    const rasterX = fieldW / CW, rasterY = fieldH / CH;
    const left = Math.floor(camera.left * rasterX / VIEW_TILE_SIZE) * VIEW_TILE_SIZE;
    const top = Math.floor(camera.top * rasterY / VIEW_TILE_SIZE) * VIEW_TILE_SIZE;
    const right = Math.min(fieldW, Math.ceil(camera.right * rasterX));
    const bottom = Math.min(fieldH, Math.ceil(camera.bottom * rasterY));
    const visible = new Set();
    for (let y = top; y < bottom; y += VIEW_TILE_SIZE) {
      for (let x = left; x < right; x += VIEW_TILE_SIZE) {
        visible.add(kind + '/' + fieldW + '/' + fieldH + '/' + x + '/' + y);
      }
    }
    if (kind === 'base') store.visibleBase = visible;
    const rx = canvas.width / camera.width, ry = canvas.height / camera.height;
    const scaleX = camera.scale * rx / rasterX, scaleY = camera.scale * ry / rasterY;
    const targetX = (x) => x * scaleX + camera.x * rx;
    const targetY = (y) => y * scaleY + camera.y * ry;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingQuality = 'low';
    for (let y = top; y < bottom; y += VIEW_TILE_SIZE) {
      for (let x = left; x < right; x += VIEW_TILE_SIZE) {
        const key = kind + '/' + fieldW + '/' + fieldH + '/' + x + '/' + y;
        const w = Math.min(VIEW_TILE_SIZE, fieldW - x), h = Math.min(VIEW_TILE_SIZE, fieldH - y);
        const sx = Math.max(0, x - 1), sy = Math.max(0, y - 1);
        const dx = Math.round(targetX(x)), dy = Math.round(targetY(y));
        let tile = store.tiles.get(key);
        let retain = true;
        if (tile) {
          store.tiles.delete(key);
        } else {
          const width = Math.min(fieldW, x + w + 1) - sx, height = Math.min(fieldH, y + h + 1) - sy;
          const bytes = width * height * 4;
          while (store.bytes + bytes > VIEW_TILE_BYTES && store.tiles.size) {
            let oldest;
            for (const cached of store.tiles.keys()) {
              if (!visible.has(cached) && !store.visibleBase.has(cached)) {
                oldest = cached;
                break;
              }
            }
            if (!oldest) {
              retain = false;
              break;
            }
            const ready = store.tiles.get(oldest);
            store.bytes -= ready.width * ready.height * 4;
            store.tiles.delete(oldest);
          }
          tile = build(width, height, { fieldW, fieldH, x: sx, y: sy });
          if (retain) store.bytes += bytes;
        }
        if (retain) store.tiles.set(key, tile);
        const dw = Math.round(targetX(x + w)) - dx, dh = Math.round(targetY(y + h)) - dy;
        // Share integer edges in the destination, and sample through the gutters
        // with the same world-to-pixel transform on both sides of each edge.
        ctx.drawImage(tile, (dx - targetX(sx)) / scaleX, (dy - targetY(sy)) / scaleY,
          dw / scaleX, dh / scaleY, dx, dy, dw, dh);
      }
    }
    ctx.restore();
  }

  function paintBase(scene, pal) {
    const { ctx, model, state, pixelRatio, camera } = scene;
    const key = state.style + '/' + (state.surfaceFamily || 'natural') + '/' + pixelRatio + '/' +
      shadingKey(state.biomeShading) + '/' + (overrideSignature(state.surfaceOverrides) || '-');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (camera) {
      const store = screenTerrain(scene, pal, key + '/' + model.terrainRevision);
      if (scene.exact) {
        paintViewportTiles(scene, store, 'base', (w, h, sample) =>
          buildViewportRaster(model, store.colors, w, h, sample));
        return;
      }
      if (!store.overview) {
        store.overview = makeCanvas(GW, GH);
        const overviewContext = store.overview.getContext('2d');
        const image = overviewContext.createImageData(GW, GH);
        image.data.set(store.colors);
        overviewContext.putImageData(image, 0, 0);
      }
      ctx.drawImage(store.overview, 0, 0, CW, CH);
      return;
    }
    if (scene.previewWidth) {
      const width = scene.previewWidth;
      const raster = buildBaseRaster(model, pal, width, Math.round(width * CH / CW), state.biomeShading);
      ctx.drawImage(raster, 0, 0, CW, CH);
      return;
    }
    const raster = cachedLayer(baseRasters, model, model.terrainRevision, key, function () {
      return buildBaseRaster(model, pal, BW * pixelRatio, BH * pixelRatio, state.biomeShading);
    });
    ctx.drawImage(raster, 0, 0, CW, CH);
  }

  function inViewport(camera, x, y, margin = 0) {
    return !camera || (x + margin >= camera.left && x - margin <= camera.right &&
      y + margin >= camera.top && y - margin <= camera.bottom);
  }

  function segmentInViewport(camera, x1, y1, x2, y2, margin) {
    return !camera || (Math.max(x1, x2) + margin >= camera.left &&
      Math.min(x1, x2) - margin <= camera.right && Math.max(y1, y2) + margin >= camera.top &&
      Math.min(y1, y2) - margin <= camera.bottom);
  }

  function pathInViewport(camera, points, margin) {
    if (!camera) return true;
    for (let i = 1; i < points.length; i++) {
      if (segmentInViewport(camera, points[i - 1].x, points[i - 1].y, points[i].x, points[i].y, margin)) return true;
    }
    return false;
  }

  function drawCoast({ ctx, model, state, camera }, pal) {
    const seg = model.coast;
    if (!seg.length) return;
    ctx.beginPath();
    for (let i = 0; i < seg.length; i += 4) {
      if (!segmentInViewport(camera, seg[i], seg[i + 1], seg[i + 2], seg[i + 3], 8)) continue;
      ctx.moveTo(seg[i], seg[i + 1]);
      ctx.lineTo(seg[i + 2], seg[i + 3]);
    }
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (state.style === 'night') {
      ctx.strokeStyle = rgba(pal.glow, 0.1);
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = rgba(pal.coast, 0.85);
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      ctx.strokeStyle = rgba(pal.coast, 0.2);
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.strokeStyle = rgba(pal.coast, 0.85);
      ctx.lineWidth = 1.35;
      ctx.stroke();
    }
    ctx.strokeStyle = rgba(pal.glow, state.style === 'night' ? 0.22 : 0.34);
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }

  function drawRegionBoundaries({ ctx, model, state, camera }, pal) {
    if (!state.showRegions || !model.cellRegion) return;
    const grid = model.cellRegion;
    const regions = model.regions;
    const sx = CW / (GW - 1);
    const sy = CH / (GH - 1);
    const isWater = function (idx) {
      const t = regions[idx].type;
      return t === 'ocean' || t === 'lake';
    };
    ctx.beginPath();
    const left = camera ? Math.max(0, Math.floor(camera.left / sx) - 2) : 0;
    const right = camera ? Math.min(GW, Math.ceil(camera.right / sx) + 2) : GW;
    const top = camera ? Math.max(0, Math.floor(camera.top / sy) - 2) : 0;
    const bottom = camera ? Math.min(GH, Math.ceil(camera.bottom / sy) + 2) : GH;
    for (let gy = top; gy < bottom; gy++) {
      for (let gx = left; gx < right; gx++) {
        const i = gy * GW + gx;
        const r = grid[i];
        if (r < 0 || isWater(r)) continue;
        if (gx < GW - 1) {
          const r2 = grid[i + 1];
          if (r2 >= 0 && r2 !== r && !isWater(r2)) {
            const x = (gx + 1) * sx;
            ctx.moveTo(x, gy * sy);
            ctx.lineTo(x, (gy + 1) * sy);
          }
        }
        if (gy < GH - 1) {
          const r2 = grid[i + GW];
          if (r2 >= 0 && r2 !== r && !isWater(r2)) {
            const y = (gy + 1) * sy;
            ctx.moveTo(gx * sx, y);
            ctx.lineTo((gx + 1) * sx, y);
          }
        }
      }
    }
    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = rgba(pal.ink, 0.2);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  function drawGraticule({ ctx, model, state }, pal) {
    if (!state.showGrid) return;
    ctx.save();
    ctx.font = kpx(11) + 'px "Microsoft YaHei", sans-serif';
    for (let i = 1; i < 10; i++) {
      const major = i === 5;
      ctx.strokeStyle = rgba(pal.ink, pal.gridAlpha * (major ? 1.7 : 1));
      ctx.lineWidth = major ? kpx(1.2) : kpx(0.8);
      const x = (CW / 10) * i;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CH);
      ctx.stroke();
    }
    for (let i = 1; i < 10; i++) {
      const major = i === 5;
      ctx.strokeStyle = rgba(pal.ink, pal.gridAlpha * (major ? 1.7 : 1));
      ctx.lineWidth = major ? kpx(1.2) : kpx(0.8);
      const y = (CH / 10) * i;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CW, y);
      ctx.stroke();
    }
    ctx.lineWidth = kpx(3);
    ctx.lineJoin = 'round';
    ctx.fillStyle = rgba(pal.ink, 0.8);
    ctx.strokeStyle = rgba(pal.paper, 0.85);
    for (const fraction of [0.2, 0.4, 0.6, 0.8]) {
      const x = CW * fraction;
      const y = CH * fraction;
      const east = coordinateText(model.scale, x, true);
      const south = coordinateText(model.scale, y, false);
      ctx.textAlign = 'center';
      ctx.strokeText(east, x, kpx(47));
      ctx.fillText(east, x, kpx(47));
      ctx.textAlign = 'left';
      ctx.strokeText(south, kpx(38), y - kpx(4));
      ctx.fillText(south, kpx(38), y - kpx(4));
    }
    ctx.restore();
  }

  function drawDunes({ ctx, model, glyphStride, camera }, pal) {
    if (!model.dunes || !model.dunes.length) return;
    ctx.strokeStyle = rgba(pal.ink, 0.26);
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    for (let i = 0; i < model.dunes.length; i += glyphStride) {
      const d = model.dunes[i];
      if (!inViewport(camera, d.x, d.y, 64 * CANVAS_K)) continue;
      const s = d.size;
      /* 横向风纹：与丘陵的圆丘轮廓明确区分 */
      ctx.beginPath();
      ctx.moveTo(d.x - s, d.y);
      ctx.quadraticCurveTo(d.x - s * 0.45, d.y - s * 0.3, d.x + s * 0.1, d.y);
      ctx.quadraticCurveTo(d.x + s * 0.6, d.y + s * 0.22, d.x + s * 1.05, d.y - s * 0.06);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(d.x - s * 0.55, d.y + s * 0.55);
      ctx.quadraticCurveTo(d.x, d.y + s * 0.34, d.x + s * 0.6, d.y + s * 0.52);
      ctx.stroke();
    }
  }

  function drawTufts({ ctx, model, glyphStride, camera }, pal) {
    if (!model.tufts || !model.tufts.length) return;
    ctx.strokeStyle = rgba(pal.forestInk, 0.46);
    ctx.lineWidth = 0.9;
    ctx.lineCap = 'round';
    for (let i = 0; i < model.tufts.length; i += glyphStride) {
      const t = model.tufts[i];
      if (!inViewport(camera, t.x, t.y, 64 * CANVAS_K)) continue;
      const s = t.size;
      ctx.beginPath();
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x - s * 0.5, t.y - s);
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x, t.y - s * 1.15);
      ctx.moveTo(t.x, t.y);
      ctx.lineTo(t.x + s * 0.5, t.y - s);
      ctx.stroke();
    }
  }

  function drawPools({ ctx, model, glyphStride, camera }, pal) {
    if (!model.pools || !model.pools.length) return;
    const fill = rgba(pal.waterInk, 0.2);
    const stroke = rgba(pal.waterInk, 0.32);
    for (let i = 0; i < model.pools.length; i += glyphStride) {
      const p = model.pools[i];
      if (!inViewport(camera, p.x, p.y, 64 * CANVAS_K)) continue;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = stroke;
      ctx.stroke();
    }
  }

  function drawReeds({ ctx, model, glyphStride, camera }, pal) {
    if (!model.reeds || !model.reeds.length) return;
    ctx.strokeStyle = rgba(pal.forestInk, 0.55);
    ctx.fillStyle = rgba(pal.forestInk, 0.6);
    ctx.lineWidth = 0.9;
    for (let i = 0; i < model.reeds.length; i += glyphStride) {
      const r = model.reeds[i];
      if (!inViewport(camera, r.x, r.y, 64 * CANVAS_K)) continue;
      const s = r.size;
      ctx.beginPath();
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x - s * 0.35, r.y - s * 1.1);
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + s * 0.3, r.y - s * 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r.x + s * 0.3, r.y - s * 0.95, 1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawForests({ ctx, model, glyphStride, camera }, pal) {
    /* 冠层簇：三团重叠树冠替代单个圆点，重叠处自然加深，小尺寸下仍可分辨 */
    const ink = rgba(pal.forestInk, 0.62);
    const canopy = rgba(pal.forestInk, 0.17);
    const deep = rgba(pal.forestInk, 0.3);
    const useEllipse = typeof ctx.ellipse === 'function';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.85;
    for (let i = 0; i < model.forests.length; i += glyphStride) {
      const f = model.forests[i];
      if (!inViewport(camera, f.x, f.y, 64 * CANVAS_K)) continue;
      const s = f.size;
      const cy = f.y - s * 0.5;
      ctx.beginPath();
      ctx.moveTo(f.x, f.y + s * 0.95);
      ctx.lineTo(f.x, f.y + s * 0.05);
      ctx.strokeStyle = ink;
      ctx.stroke();

      const lobes = [
        [f.x - s * 0.52, cy + s * 0.2, s * 0.58, s * 0.46],
        [f.x + s * 0.54, cy + s * 0.14, s * 0.52, s * 0.44],
        [f.x, cy - s * 0.4, s * 0.66, s * 0.56]
      ];
      for (let k = 0; k < lobes.length; k++) {
        const lobe = lobes[k];
        ctx.beginPath();
        if (useEllipse) ctx.ellipse(lobe[0], lobe[1], lobe[2], lobe[3], 0, 0, Math.PI * 2);
        else ctx.arc(lobe[0], lobe[1], (lobe[2] + lobe[3]) / 2, 0, Math.PI * 2);
        ctx.fillStyle = canopy;
        ctx.fill();
        ctx.strokeStyle = ink;
        ctx.stroke();
      }
      if (s > 5.2) {
        /* 冠层下部阴影弧，强化体积 */
        ctx.beginPath();
        ctx.moveTo(f.x - s * 0.72, cy + s * 0.34);
        ctx.quadraticCurveTo(f.x, cy + s * 0.72, f.x + s * 0.74, cy + s * 0.28);
        ctx.strokeStyle = deep;
        ctx.stroke();
      }
    }
  }

  function mountainPeak(ctx, cx, baseY, halfW, height, fill, ink, shadow) {
    const topY = baseY - height;
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.quadraticCurveTo(cx + halfW * 0.26, baseY - height * 0.56, cx + halfW, baseY);
    ctx.lineTo(cx - halfW, baseY);
    ctx.quadraticCurveTo(cx - halfW * 0.3, baseY - height * 0.5, cx, topY);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.stroke();

    /* 东南侧阴影面 */
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.quadraticCurveTo(cx + halfW * 0.26, baseY - height * 0.56, cx + halfW, baseY);
    ctx.lineTo(cx + halfW * 0.1, baseY);
    ctx.closePath();
    ctx.fillStyle = shadow;
    ctx.fill();
  }

  function drawMountains({ ctx, model, glyphStride, camera }, pal) {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const inkSoft = rgba(pal.ink, 0.56);
    const inkFaint = rgba(pal.ink, 0.3);
    const shadow = rgba(pal.ink, 0.19);
    const body = rgba(pal.paper, 0.38);
    ctx.lineWidth = 1.05;
    for (let i = 0; i < model.mountains.length; i += glyphStride) {
      const m = model.mountains[i];
      if (!inViewport(camera, m.x, m.y, 64 * CANVAS_K)) continue;
      /* 网格布点会产生等距横排，按位置哈希再抽稀三分之一以打断行列感 */
      if (hash2(m.x | 0, m.y | 0, 23) < 0.2) continue;
      const roll = hash2(m.x | 0, m.y | 0, 7);
      const roll2 = hash2(m.y | 0, m.x | 0, 19);
      const s = m.size * (0.88 + roll * 0.26);
      const baseY = m.y + s * 0.6;
      const height = s * (1.42 + roll2 * 0.2);
      /* 小符号只画单峰，大符号才带一座侧峰，避免密集区叠成鳞片 */
      if (s >= 9.2) {
        const left = roll2 > 0.5;
        mountainPeak(
          ctx,
          left ? m.x - s * 0.78 : m.x + s * 0.76,
          baseY,
          s * 0.56,
          height * 0.54,
          body,
          inkFaint,
          shadow
        );
      }
      mountainPeak(ctx, m.x, baseY, s, height, body, inkSoft, shadow);

      /* 山脊线：自峰顶沿受光面下行，带一处折点 */
      ctx.beginPath();
      ctx.moveTo(m.x, baseY - height);
      ctx.quadraticCurveTo(m.x - s * 0.24, baseY - height * 0.55, m.x - s * 0.46, baseY - height * 0.08);
      ctx.strokeStyle = inkFaint;
      ctx.stroke();

      /* 背光面排线：两条短斜线，暗示坡向 */
      ctx.beginPath();
      ctx.moveTo(m.x + s * 0.3, baseY - height * 0.4);
      ctx.lineTo(m.x + s * 0.52, baseY - s * 0.05);
      ctx.moveTo(m.x + s * 0.52, baseY - height * 0.34);
      ctx.lineTo(m.x + s * 0.72, baseY - s * 0.02);
      ctx.strokeStyle = rgba(pal.ink, 0.14);
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.lineWidth = 1.05;
    }
  }

  function drawRivers({ ctx, model, state, camera }, pal) {
    const hierarchy = model.generation?.generatorVersion >= 13;
    const widths = hierarchy ? [0.62, 0.92, 1.5, 2.35, 3.35] : [0.7, 1.1, 1.6, 2.3, 3.2];
    const buckets = [[], [], [], [], []];
    for (let r = 0; r < model.rivers.length; r++) {
      const river = model.rivers[r];
      if (!workbench.visible(state, 'river', river)) continue;
      const path = river.points;
      if (!path || path.length < 2) continue;
      const scale = river.scale || 1;
      const minWidth = river.order >= 3 ? 1.6 * CANVAS_K : 0;
      for (let k = 1; k < path.length; k++) {
        if (!segmentInViewport(camera, path[k - 1].x, path[k - 1].y, path[k].x, path[k].y, 5)) continue;
        const stem = hierarchy && river.order === 1 && !river.mainstem ? 0.70 : 1;
        const w = Math.max(path[k].w * scale * stem, minWidth);
        const bi = w < 1 ? 0 : w < 1.6 ? 1 : w < 2.4 ? 2 : w < 3.4 ? 3 : 4;
        buckets[bi].push(path[k - 1].x, path[k - 1].y, path[k].x, path[k].y);
      }
    }
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let b = 0; b < buckets.length; b++) {
      const arr = buckets[b];
      if (!arr.length) continue;
      const opacity = state.style === 'night' ? 0.72 : 0.8;
      ctx.strokeStyle = rgba(pal.waterInk, hierarchy && b < 2 ? opacity * 0.76 : opacity);
      ctx.beginPath();
      for (let i = 0; i < arr.length; i += 4) {
        ctx.moveTo(arr[i], arr[i + 1]);
        ctx.lineTo(arr[i + 2], arr[i + 3]);
      }
      ctx.lineWidth = widths[b];
      ctx.stroke();
    }
    /* 汇流点小圆 + 大河入海喇叭口 */
    ctx.fillStyle = rgba(pal.waterInk, 0.8);
    const cellStep = CW / Math.max(1, GW);
    for (const river of model.rivers) {
      if (!workbench.visible(state, 'river', river) || river.points.length < 2) continue;
      const end = river.points[river.points.length - 1];
      if (!inViewport(camera, end.x, end.y, 16 * CANVAS_K)) continue;
      if (river.outletType === 'confluence' && (!hierarchy || river.order >= 2)) {
        ctx.beginPath();
        ctx.arc(end.x, end.y, 1.6 * CANVAS_K, 0, Math.PI * 2);
        ctx.fill();
      }
      if (river.order >= 4 && river.outletType === 'ocean') {
        const prev = river.points[river.points.length - 2];
        const angle = Math.atan2(end.y - prev.y, end.x - prev.x);
        const spread = cellStep * 2;
        ctx.beginPath();
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x + Math.cos(angle - 0.5) * spread, end.y + Math.sin(angle - 0.5) * spread);
        ctx.lineTo(end.x + Math.cos(angle + 0.5) * spread, end.y + Math.sin(angle + 0.5) * spread);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  /* G4 内流盐湖：盐霜环 + 外侧盐滩 + 盐壳裂缝 + 入湖短分流。
     普通湖仍走底图的湖泊配色，只有 region.salt 的湖进这里。 */
  function drawSaltLakes(scene, pal) {
    const lakes = (scene.model.saltLakes || []).filter(function (lake) {
      return lake.rim && lake.rim.length;
    });
    if (!lakes.length) return;
    const { ctx, model } = scene;
    const cellX = function (cell) { return (cell % GW) / Math.max(1, GW - 1) * CW; };
    const cellY = function (cell) { return Math.floor(cell / GW) / Math.max(1, GH - 1) * CH; };
    const step = CW / Math.max(1, GW);
    ctx.save();
    ctx.lineCap = 'round';
    for (const lake of lakes) {
      ctx.fillStyle = rgba(pal.saltCrust, 0.25);
      for (const cell of lake.rim) {
        ctx.fillRect(cellX(cell) - step, cellY(cell) - step, step * 2, step * 2);
      }
      ctx.strokeStyle = rgba(pal.saltCrust, 0.9);
      ctx.lineWidth = 1.2 * CANVAS_K;
      for (const cell of lake.rim) {
        ctx.strokeRect(cellX(cell) - step / 2, cellY(cell) - step / 2, step, step);
      }
      if (lake.area >= 80 && lake.cells && lake.cells.length) {
        const rng = mulberry32((model.seed ^ lake.regionId) >>> 0);
        ctx.strokeStyle = rgba(pal.saltCrust, 0.18);
        ctx.lineWidth = 0.8 * CANVAS_K;
        const count = Math.max(1, Math.round(lake.area / 900));
        for (let k = 0; k < count; k++) {
          const cell = lake.cells[Math.floor(rng() * lake.cells.length)];
          const x = cellX(cell);
          const y = cellY(cell);
          const len = (3 + rng() * 4) * CANVAS_K;
          for (const angle of [0, Math.PI / 3, -Math.PI / 3]) {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
            ctx.stroke();
          }
        }
      }
    }
    /* 内流河在湖岸止住，画 2–3 条短分流表示"水到此为止" */
    ctx.strokeStyle = rgba(pal.waterInk, 0.5);
    ctx.lineWidth = 1.1 * CANVAS_K;
    for (const river of model.rivers) {
      if (river.outletType !== 'endorheic' || !river.points.length) continue;
      const end = river.points[river.points.length - 1];
      for (const angle of [-0.55, 0, 0.55]) {
        ctx.beginPath();
        ctx.moveTo(end.x, end.y);
        ctx.lineTo(end.x + Math.cos(angle) * 7 * CANVAS_K, end.y + Math.sin(angle) * 7 * CANVAS_K);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawCustomRivers({ ctx, model, state, camera }, pal) {
    const list = model.customRivers || [];
    if (!list.length) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = rgba(pal.waterInk, state.style === 'night' ? 0.82 : 0.9);
    for (let r = 0; r < list.length; r++) {
      const rv = list[r];
      if (!workbench.visible(state, 'river', rv)) continue;
      const points = workbench.pathPoints(rv);
      if (!pathInViewport(camera, points, rv.width + 2)) continue;
      workbench.tracePath(ctx, points);
      ctx.lineWidth = rv.width;
      ctx.stroke();
    }
  }

  function drawRoads({ ctx, model, state, camera }, pal) {
    const list = model.roads || [];
    if (!list.length) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let r = 0; r < list.length; r++) {
      const road = list[r];
      if (!workbench.visible(state, 'road', road)) continue;
      const pts = workbench.pathPoints(road);
      const width = road.width || 3;
      if (!pathInViewport(camera, pts, width + 2)) continue;
      workbench.tracePath(ctx, pts);
      ctx.strokeStyle = rgba(pal.ink, 0.42);
      ctx.lineWidth = width + 2;
      ctx.stroke();
      ctx.strokeStyle = state.style === 'night' ? 'rgba(196, 172, 120, 0.78)' : rgba(pal.beach, 0.95);
      ctx.lineWidth = width;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* 标注排布：先试全称，再试缩写，再降字号，最后才丢弃。
   * 记录器供 SVG 导出复用同一套排布结果，避免矢量文字与位图错位。 */
  let labelRecorder = null;
  const lastLabelStats = { placed: 0, abbreviated: 0, shrunk: 0, dropped: 0 };

  function abbreviateLabel(text, limit) {
    if (!text || text.length <= limit) return null;
    const parts = String(text).split(/[·・—–|-]/);
    if (parts.length > 1 && parts[0].length >= 2 && parts[0].length <= limit) return parts[0];
    if (/^[\x20-\x7E]+$/.test(text)) {
      const words = text.split(/\s+/);
      if (words.length > 1) return words[0];
    }
    return text.slice(0, Math.max(2, limit - 1)) + '…';
  }

  function shrinkFont(font, factor) {
    return String(font).replace(/(\d+(?:\.\d+)?)px/, function (_, size) {
      return Math.max(9, Math.round(Number(size) * factor)) + 'px';
    });
  }

  function labelVariants(label) {
    const limit = label.abbrLimit || 8;
    const variants = [{ text: label.text, font: label.font, tag: 'full' }];
    const short = abbreviateLabel(label.text, limit);
    if (short) variants.push({ text: short, font: label.font, tag: 'abbr' });
    const small = shrinkFont(label.font, 0.86);
    if (small !== label.font) {
      variants.push({ text: label.text, font: small, tag: 'small' });
      if (short) variants.push({ text: short, font: small, tag: 'small-abbr' });
    }
    return variants;
  }

  function placeLabel({ ctx, labelBoxes }, label, text, font) {
    const radius = label.radius || 0;
    const x = label.x;
    const y = label.y;
    ctx.font = font;
    const w = ctx.measureText(text).width;
    const h = 22;
    const cands = [
      [x + radius + 4, y + 5, 'left'],
      [x - radius - 4, y + 5, 'right'],
      [x, y - radius - 6, 'center'],
      [x, y + radius + h, 'center']
    ];
    for (let c = 0; c < cands.length; c++) {
      const lx = cands[c][0];
      const ly = cands[c][1];
      const align = cands[c][2];
      const bx = align === 'left' ? lx : align === 'right' ? lx - w : lx - w / 2;
      const box = [bx - 4, ly - h + 4, w + 8, h + 3];
      if (box[0] < 34 || box[1] < 34 || box[0] + box[2] > CW - 34 || box[1] + box[3] > CH - 34) continue;
      let collide = false;
      for (let b = 0; b < labelBoxes.length; b++) {
        const o = labelBoxes[b];
        if (!(box[0] + box[2] < o[0] || o[0] + o[2] < box[0] || box[1] + box[3] < o[1] || o[1] + o[3] < box[1])) {
          collide = true;
          break;
        }
      }
      if (collide) continue;
      labelBoxes.push(box);
      return { x: lx, y: ly, align: align, width: w };
    }
    return null;
  }

  function pathLabelAnchor(points, fraction = 0.5) {
    if (!points || points.length < 2) return null;
    let total = 0;
    const segs = [];
    for (let i = 1; i < points.length; i++) {
      const dx = points[i].x - points[i - 1].x;
      const dy = points[i].y - points[i - 1].y;
      const len = Math.hypot(dx, dy);
      if (len < 0.01) continue;
      segs.push({ from: points[i - 1], to: points[i], len: len });
      total += len;
    }
    if (!segs.length || total < 24) return null;
    const target = total * clamp(fraction, 0.05, 0.95);
    let walked = 0;
    for (const seg of segs) {
      if (walked + seg.len >= target) {
        const t = (target - walked) / seg.len;
        let angle = Math.atan2(seg.to.y - seg.from.y, seg.to.x - seg.from.x);
        /* 角度归一到 -90°…90°，避免文字倒置 */
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle < -Math.PI / 2) angle += Math.PI;
        return {
          x: seg.from.x + (seg.to.x - seg.from.x) * t,
          y: seg.from.y + (seg.to.y - seg.from.y) * t,
          angle: angle
        };
      }
      walked += seg.len;
    }
    return null;
  }

  function collectPathLabels(scene, pal) {
    const { model, state, labels, labelBoxes, ctx } = scene;
    if (!state.showLabels) return;
    const groups = [
      { kind: 'river', items: [...model.rivers, ...model.customRivers], priority: 4,
        font: (item) => 'italic 600 ' + kpx(item.order >= 4 ? 15 : 13) + 'px ' + LABEL_FONT,
        color: rgba(pal.waterInk, 0.92) },
      { kind: 'road', items: model.roads, priority: 5,
        font: () => kpx(12) + 'px ' + LABEL_FONT, color: rgba(pal.ink, 0.72) }
    ];
    for (const group of groups) {
      for (const item of group.items) {
        if (!item.name || !workbench.visible(state, group.kind, item)) continue;
        const pts = workbench.pathPoints(item);
        const font = group.font(item);
        let anchor = pathLabelAnchor(pts);
        if (!anchor) continue;
        /* 大河标签不能压城名：中点冲突时沿路径试 5 个候选位置，全失败则放弃 */
        if (group.kind === 'river' && item.order !== undefined) {
          ctx.font = font;
          const half = ctx.measureText(item.name).width / 2 + 4;
          const blocked = function (x, y) {
            if (labelBoxes.some((b) => x - half < b[0] + b[2] && x + half > b[0] &&
              y - 14 < b[1] + b[3] && y + 4 > b[1])) return true;
            return labels.some((l) => l.priority <= 3 &&
              Math.abs(l.x - x) < (l.radius || 10) + half && Math.abs(l.y - y) < 22);
          };
          if (blocked(anchor.x, anchor.y - 7)) {
            let found = null;
            for (const fraction of [0.35, 0.65, 0.2, 0.8, 0.5]) {
              const alt = pathLabelAnchor(pts, fraction);
              if (alt && !blocked(alt.x, alt.y - 7)) { found = alt; break; }
            }
            if (found) anchor = found;
            else continue;
          }
        }
        labels.push({
          text: item.name, x: anchor.x, y: anchor.y - 7, angle: anchor.angle,
          radius: 0, priority: group.priority, font: font, color: group.color, abbrLimit: 8
        });
      }
    }
  }

  function tryAngledLabel(scene, label, pal) {
    const { ctx } = scene;
    const text = label.text;
    const font = label.font;
    ctx.font = font;
    const width = ctx.measureText(text).width;
    const angle = label.angle;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const halfW = (width * cos + 16 * sin) / 2;
    const halfH = (width * sin + 16 * cos) / 2;
    const box = [label.x - halfW, label.y - halfH, halfW * 2, halfH * 2];
    if (box[0] < 34 || box[1] < 34 || box[0] + box[2] > CW - 34 || box[1] + box[3] > CH - 34) return false;
    for (let b = 0; b < scene.labelBoxes.length; b++) {
      const o = scene.labelBoxes[b];
      if (!(box[0] + box[2] < o[0] || o[0] + o[2] < box[0] || box[1] + box[3] < o[1] || o[1] + o[3] < box[1])) return false;
    }
    scene.labelBoxes.push(box);
    if (scene.labelMode !== 'record') {
      ctx.save();
      ctx.translate(label.x, label.y);
      ctx.rotate(angle);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rgba(pal.paper, 0.78);
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = label.color;
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
    const recorder = scene.labelRecords || labelRecorder;
    if (recorder) {
      recorder.push({
        text: text, x: label.x, y: label.y, align: 'center',
        font: font, color: label.color, angle: angle, width: width
      });
    }
    if (scene.labelStats) scene.labelStats.placed++;
    return true;
  }

  function tryLabel(scene, label, pal) {
    const { ctx } = scene;
    if (!label.text) return false;
    if (scene.labelMode === 'skip') return false;
    if (typeof label.angle === 'number') return tryAngledLabel(scene, label, pal);
    const stats = scene.labelStats || null;
    const variants = labelVariants(label);
    for (let i = 0; i < variants.length; i++) {
      const variant = variants[i];
      const spot = placeLabel(scene, label, variant.text, variant.font);
      if (!spot) continue;
      if (scene.labelMode !== 'record') {
        ctx.font = variant.font;
        ctx.textAlign = spot.align;
        ctx.lineWidth = 4;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = rgba(pal.paper, 0.82);
        ctx.strokeText(variant.text, spot.x, spot.y);
        ctx.fillStyle = label.color;
        ctx.fillText(variant.text, spot.x, spot.y);
      }
      const recorder = scene.labelRecords || labelRecorder;
      if (recorder) {
        recorder.push({
          text: variant.text, x: spot.x, y: spot.y, align: spot.align,
          font: variant.font, color: label.color, width: spot.width
        });
      }
      if (stats) {
        stats.placed++;
        if (variant.tag.indexOf('abbr') >= 0) stats.abbreviated++;
        if (variant.tag.indexOf('small') >= 0) stats.shrunk++;
      }
      return true;
    }
    if (stats) stats.dropped++;
    return false;
  }

  const LABEL_FONT = '"Songti SC", "STSong", "SimSun", "Microsoft YaHei", Georgia, serif';
  const CITY_FONT_SIZES = [15, 16, 19];
  const cityFont = (tier) => (tier > 0 ? '600 ' : '') + kpx(CITY_FONT_SIZES[tier] || 15) + 'px ' + LABEL_FONT;
  const IMPORTANT_MARKERS = new Set(['port', 'ruin', 'shrine', 'tower', 'volcano']);

  function drawCities({ ctx, model, state, labelBoxes, labels, camera, cachedLabels }, pal) {
    const cityColor = rgba(pal.cityColor, 0.95);
    const capColor = rgba(pal.cityColor, 0.92);

    for (const c of model.cities) {
      if (!workbench.visible(state, 'city', c)) continue;
      const radius = (c.tier === 2 ? 11 : 8) * CANVAS_K;
      if (!cachedLabels) labelBoxes.push([c.x - radius, c.y - radius, radius * 2, radius * 2]);
      if (!cachedLabels && state.showLabels && c.name) {
        labels.push({
          text: c.name, x: c.x, y: c.y, font: cityFont(c.tier),
          color: rgba(pal.ink, 0.96), radius: radius, priority: [3, 1, 0][c.tier],
          abbrLimit: c.tier === 2 ? 8 : 6, weight: c.tier
        });
      }
      if (!inViewport(camera, c.x, c.y, radius + 4)) continue;
      if (c.tier === 2) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 6.2, 0, Math.PI * 2);
        ctx.fillStyle = rgba(pal.paper, 0.75);
        ctx.fill();
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = capColor;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(c.x, c.y, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = capColor;
        ctx.fill();
        for (let k = 0; k < 8; k++) {
          const a = (k * Math.PI) / 4;
          ctx.beginPath();
          ctx.moveTo(c.x + Math.cos(a) * 8.2, c.y + Math.sin(a) * 8.2);
          ctx.lineTo(c.x + Math.cos(a) * 10.4, c.y + Math.sin(a) * 10.4);
          ctx.lineWidth = 1.2;
          ctx.strokeStyle = capColor;
          ctx.stroke();
        }
      } else if (c.tier === 1) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 5.4, 0, Math.PI * 2);
        ctx.fillStyle = rgba(pal.paper, 0.72);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = cityColor;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(c.x, c.y, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = cityColor;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(c.x, c.y - 4.6);
        ctx.lineTo(c.x + 4.6, c.y);
        ctx.lineTo(c.x, c.y + 4.6);
        ctx.lineTo(c.x - 4.6, c.y);
        ctx.closePath();
        ctx.fillStyle = rgba(pal.paper, 0.72);
        ctx.fill();
        ctx.lineWidth = 1.3;
        ctx.strokeStyle = cityColor;
        ctx.stroke();
      }
    }

  }

  function regionLabelPoint(region) {
    if (region.labelPoint) return region.labelPoint;
    const cells = region.cells;
    let sx = 0;
    let sy = 0;
    for (let k = 0; k < cells.length; k++) {
      sx += cells[k] % GW;
      sy += (cells[k] / GW) | 0;
    }
    const tx = sx / cells.length;
    const ty = sy / cells.length;
    let bestX = 0;
    let bestY = 0;
    let bestD = Infinity;
    for (let k = 0; k < cells.length; k++) {
      const gx = cells[k] % GW;
      const gy = (cells[k] / GW) | 0;
      const d = (gx - tx) * (gx - tx) + (gy - ty) * (gy - ty);
      if (d < bestD) {
        bestD = d;
        bestX = gx;
        bestY = gy;
      }
    }
    region.labelPoint = {
      x: (bestX / (GW - 1)) * CW,
      y: (bestY / (GH - 1)) * CH
    };
    return region.labelPoint;
  }

  function collectRegionLabels({ model, state, labels }, pal) {
    if (!state.showLabels) return;
    for (let i = 0; i < model.regions.length; i++) {
      const r = model.regions[i];
      /* 盐湖字样不占河名预算，面积达 150 格才标 */
      if (r.salt && r.area >= 150) {
        const saltPoint = regionLabelPoint(r);
        labels.push({
          text: '盐湖', x: saltPoint.x, y: saltPoint.y, radius: 0, priority: 4,
          font: 'italic ' + kpx(13) + 'px ' + LABEL_FONT,
          color: rgba(pal.waterInk, 0.92), abbrLimit: 4
        });
      }
      if (!r.name || r.area < 30) continue;
      const p = regionLabelPoint(r);
      const water = r.type === 'ocean' || r.type === 'lake';
      labels.push({
        text: r.name, x: p.x, y: p.y, radius: 0, priority: 4,
        font: 'italic 600 ' + kpx(20) + 'px ' + LABEL_FONT, color: rgba(water ? pal.waterInk : pal.ink, 0.85),
        abbrLimit: 10, weight: r.area
      });
    }
  }

  function drawMarkers({ ctx, state, markers, labelBoxes, labels, camera, cachedLabels }, pal) {
    if (!markers.length) return;
    const library = window.MARKER_SCHEMES || {};
    const scheme = library[state.markerScheme] || library.atlas;
    if (!scheme) return;
    const theme = scheme.themes[state.style] || scheme.themes.parchment;
    const accent = state.style === 'night' ? [236, 198, 122] : pal.cityColor;
    for (let i = 0; i < markers.length; i++) {
      const mk = markers[i];
      if (!workbench.visible(state, 'marker', mk)) continue;
      const size = markerSize(state, mk) * CANVAS_K;
      const radius = size / 2 + 2 * CANVAS_K;
      if (!cachedLabels) labelBoxes.push([mk.x - radius, mk.y - radius, radius * 2, radius * 2]);
      if (inViewport(camera, mk.x, mk.y, radius + 4)) {
        ctx.save();
        ctx.translate(mk.x, mk.y);
        scheme.draw(ctx, mk.type || 'landmark', theme, size);
        ctx.restore();
      }

      if (!cachedLabels && state.showLabels && mk.name) {
        labels.push({
          text: mk.name, x: mk.x, y: mk.y, radius: radius, font: '600 ' + kpx(15) + 'px ' + LABEL_FONT,
          color: rgba(accent, 0.98), priority: IMPORTANT_MARKERS.has(mk.type) ? 2 : 3,
          abbrLimit: 9, weight: IMPORTANT_MARKERS.has(mk.type) ? 1 : 0
        });
      }
    }
  }

  function mapLegend(model, markers, state, pal) {
    if (!state.showLegend) return null;
    const items = [];
    for (const key of Object.keys(TERRAIN_STATS)) {
      if (model.areaStats.counts[key]) items.push({ label: REGION_LABELS[key], color: pal[key] });
    }
    if (model.areaStats.counts.unassigned) items.push({ label: '未分配陆地', color: pal.paperDeep });
    if (model.areaStats.ocean) items.push({ label: '海洋', color: pal.sea[1] });
    if (model.areaStats.lake) items.push({ label: '湖泊', color: pal.sea[0].map((value, i) => lerp(value, pal.swamp[i], 0.36)) });
    if (model.saltLakes && model.saltLakes.length) items.push({ label: '盐湖', color: pal.saltWater, type: 'circle' });
    if ([...model.rivers, ...model.customRivers].some((item) => workbench.visible(state, 'river', item))) {
      items.push({ label: '河流', color: pal.waterInk, type: 'line' });
    }
    if (model.roads.some((item) => workbench.visible(state, 'road', item))) items.push({ label: '道路', color: pal.ink, type: 'line' });
    if (model.cities.some((item) => workbench.visible(state, 'city', item))) items.push({ label: '城邦', color: pal.cityColor, type: 'circle' });
    if (markers.some((item) => workbench.visible(state, 'marker', item))) items.push({ label: '地标', color: pal.cityColor, type: 'marker' });
    const districts = (model.districts || []).filter((item) => workbench.visible(state, 'district', item));
    for (const district of districts.slice(0, 5)) {
      const label = district.name.length > 8 ? district.name.slice(0, 7) + '…' : district.name;
      items.push({ label, color: districtRgb(district.color), type: 'line' });
    }
    if (districts.length > 5) items.push({ label: '其余行政区', color: pal.ink, type: 'line' });
    return { x: kpx(52), y: kpx(52), width: kpx(258),
      height: kpx(46) + Math.ceil(items.length / 2) * kpx(21), items };
  }

  function drawLegend({ ctx, legend, state }, pal) {
    if (!legend) return;
    const { x, y, width, height, items } = legend;
    ctx.save();
    ctx.fillStyle = rgba(pal.paper, 0.93);
    ctx.strokeStyle = rgba(pal.ink, 0.42);
    ctx.lineWidth = 1;
    ctx.fillRect(x, y, width, height);
    ctx.strokeRect(x, y, width, height);
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = rgba(pal.ink, 0.9);
    ctx.font = "600 " + kpx(14) + "px " + LABEL_FONT;
    ctx.fillText("图例", x + kpx(14), y + kpx(23));
    ctx.font = kpx(12) + "px " + LABEL_FONT;
    for (let i = 0; i < items.length; i++) {
      const { label, color, type } = items[i];
      const px = x + kpx(14) + (i % 2) * kpx(119);
      const py = y + kpx(39) + Math.floor(i / 2) * kpx(21);
      ctx.fillStyle = rgb(color);
      ctx.strokeStyle = rgb(color);
      if (type === "line") {
        ctx.beginPath();
        ctx.moveTo(px, py + kpx(3));
        ctx.lineTo(px + kpx(17), py + kpx(3));
        ctx.lineWidth = kpx(2);
        ctx.stroke();
      } else if (type === "circle") {
        ctx.beginPath();
        ctx.arc(px + kpx(8), py + kpx(3), kpx(4), 0, 2 * Math.PI);
        ctx.fill();
      } else if (type === "marker") {
        ctx.save();
        ctx.translate(px + kpx(8), py + kpx(3));
        const scheme = window.MARKER_SCHEMES[state.markerScheme] || window.MARKER_SCHEMES.atlas;
        scheme?.draw(ctx, "landmark", scheme.themes[state.style], kpx(17));
        ctx.restore();
      } else {
        ctx.fillRect(px, py - kpx(3), kpx(17), kpx(12));
        ctx.strokeStyle = rgba(pal.ink, 0.35);
        ctx.lineWidth = kpx(0.7);
        ctx.strokeRect(px, py - kpx(3), kpx(17), kpx(12));
      }
      ctx.fillStyle = rgba(pal.ink, 0.88);
      ctx.fillText(label, px + kpx(24), py + kpx(8));
    }
    ctx.restore();
  }

  function drawCompass({ ctx, state }, pal) {
    if (!state.showCompass) return;
    const cx = CW - kpx(132);
    const cy = CH - kpx(138);
    const R = kpx(46);

    ctx.save();
    ctx.translate(cx, cy);

    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.strokeStyle = rgba(pal.ink, 0.5);
    ctx.lineWidth = kpx(1.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, R - kpx(7), 0, Math.PI * 2);
    ctx.strokeStyle = rgba(pal.ink, 0.28);
    ctx.lineWidth = kpx(0.8);
    ctx.stroke();

    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 - Math.PI / 2;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const px = -uy;
      const py = ux;
      const len = k % 2 === 0 ? R - kpx(9) : (R - kpx(9)) * 0.62;
      const wide = k % 2 === 0 ? kpx(6) : kpx(3.6);
      const inner = kpx(8);

      ctx.beginPath();
      ctx.moveTo(ux * len, uy * len);
      ctx.lineTo(ux * inner + px * wide, uy * inner + py * wide);
      ctx.lineTo(ux * (inner + kpx(4)), uy * (inner + kpx(4)));
      ctx.lineTo(ux * inner - px * wide, uy * inner - py * wide);
      ctx.closePath();
      ctx.fillStyle = rgba(pal.ink, k % 2 === 0 ? 0.78 : 0.4);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(0, 0, kpx(3.4), 0, Math.PI * 2);
    ctx.fillStyle = rgba(pal.paper, 0.95);
    ctx.fill();
    ctx.strokeStyle = rgba(pal.ink, 0.7);
    ctx.lineWidth = kpx(1);
    ctx.stroke();

    ctx.font = '600 ' + kpx(15) + 'px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = rgba(pal.ink, 0.9);
    ctx.fillText('N', 0, -R - kpx(12));
    ctx.restore();
  }

  function drawHills({ ctx, model, glyphStride, camera }, pal) {
    const list = model.hills || [];
    if (!list.length) return;
    ctx.save();
    ctx.strokeStyle = rgba(pal.ink, 0.48);
    ctx.lineWidth = 1.1;
    ctx.lineCap = 'round';
    for (let i = 0; i < list.length; i += glyphStride) {
      const h = list[i];
      if (!inViewport(camera, h.x, h.y, 64 * CANVAS_K)) continue;
      const s = h.size;
      const baseY = h.y + s * 0.12;
      /* 成组圆丘 + 基线：形成 “∩∩” 轮廓，避免与沙丘的小弧线混淆 */
      ctx.beginPath();
      ctx.moveTo(h.x - s * 1.25, baseY);
      ctx.lineTo(h.x + s * 1.4, baseY);
      ctx.moveTo(h.x - s, baseY);
      ctx.arc(h.x, baseY, s, Math.PI, 0);
      ctx.moveTo(h.x + s * 0.18, baseY);
      ctx.arc(h.x + s * 0.78, baseY, s * 0.58, Math.PI, 0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlateaus({ ctx, model, glyphStride, camera }, pal) {
    const list = model.plateaus || [];
    if (!list.length) return;
    ctx.save();
    ctx.strokeStyle = rgba(pal.ink, 0.42);
    ctx.lineWidth = 1.05;
    ctx.lineCap = 'round';
    for (let i = 0; i < list.length; i += glyphStride) {
      const p = list[i];
      if (!inViewport(camera, p.x, p.y, 64 * CANVAS_K)) continue;
      const s = p.size;
      const topY = p.y - s * 0.8;
      const botY = p.y + s * 0.35;
      /* 平顶台地 + 崖壁短线：与丘陵的圆丘、沙丘的风纹形成明确差异 */
      ctx.beginPath();
      ctx.moveTo(p.x - s * 1.2, botY);
      ctx.lineTo(p.x - s * 0.5, topY);
      ctx.lineTo(p.x + s * 0.5, topY);
      ctx.lineTo(p.x + s * 1.2, botY);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x - s * 0.42, topY + s * 0.22);
      ctx.lineTo(p.x + s * 0.18, topY + s * 0.22);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(p.x + s * 0.68, topY + s * 0.24);
      ctx.lineTo(p.x + s * 0.94, botY - s * 0.1);
      ctx.stroke();
    }
    ctx.restore();
  }

  const MAP_SCALE_FIELDS = {
    widthKm: ['mapWidthKm', '东西宽度'],
    elevationM: ['mapElevationM', '满刻度高程'],
    depthM: ['mapDepthM', '满刻度水深']
  };

  function parseMapScale(value) {
    if (value === undefined) return {};
    const source = archiveObject(value, '地图尺度');
    const scale = {};
    for (const [key, [, label]] of Object.entries(MAP_SCALE_FIELDS)) {
      if (source[key] !== undefined) {
        scale[key] = archiveNumber(source[key], key === 'widthKm' ? Number.MIN_VALUE : 0.000001, 1e9, label);
      }
    }
    return scale;
  }

  function formatMeasure(value) {
    return Number(value.toPrecision(4)).toLocaleString('zh-CN', { useGrouping: false, maximumSignificantDigits: 4 });
  }

  function coordinateText(scale, position, east) {
    if (scale.widthKm) return formatMeasure(position / CW * scale.widthKm) + ' km';
    return formatMeasure(position / (east ? CW : CH) * 100) + '%';
  }

  function altitudeText(scale, elevation) {
    if (elevation <= 0) {
      return scale.depthM
        ? '水深约 ' + formatMeasure(-elevation * scale.depthM) + ' 米'
        : '相对水深 ' + formatMeasure(-elevation * 100) + '%';
    }
    return scale.elevationM
      ? '海拔约 ' + formatMeasure(elevation * scale.elevationM) + ' 米'
      : '相对高程 ' + formatMeasure(elevation * 100) + '%';
  }

  function niceInterval(target) {
    const order = Math.pow(10, Math.floor(Math.log10(target)));
    if (!order) return target || Number.MIN_VALUE;
    const multiple = [5, 2, 1].find(function (step) { return step * order <= target; });
    return (multiple || 1) * order;
  }

  function contourInterval(scale) {
    if (!scale.elevationM) return { fraction: 0.1, label: '10%' };
    const metres = niceInterval(scale.elevationM * 0.12);
    return { fraction: metres / scale.elevationM, label: formatMeasure(metres) + ' m' };
  }

  function drawScaleBar({ ctx, model, state }, pal) {
    if (!state.showScale) return;
    const x0 = kpx(66);
    const y0 = CH - kpx(66);
    const { widthKm } = model.scale;
    const interval = widthKm ? niceInterval(widthKm * 0.07) : 5;
    const seg = widthKm ? interval / widthKm * CW : CW * interval / 100;
    const n = 2;
    const h = kpx(7);

    for (let k = 0; k < n; k++) {
      const x = x0 + k * seg;
      ctx.beginPath();
      ctx.rect(x, y0, seg, h);
      if (k % 2 === 0) {
        ctx.fillStyle = rgba(pal.ink, 0.72);
        ctx.fill();
      } else {
        ctx.fillStyle = rgba(pal.paper, 0.55);
        ctx.fill();
        ctx.strokeStyle = rgba(pal.ink, 0.55);
        ctx.lineWidth = kpx(0.8);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = rgba(pal.ink, 0.7);
    ctx.lineWidth = kpx(1);
    ctx.strokeRect(x0, y0, seg * n, h);

    ctx.font = kpx(10) + 'px Georgia, "Times New Roman", serif';
    ctx.fillStyle = rgba(pal.ink, 0.72);
    ctx.textAlign = 'center';
    for (let k = 0; k <= n; k++) {
      ctx.fillText(formatMeasure(k * interval) + (widthKm ? '' : '%'), x0 + k * seg, y0 - kpx(5));
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = rgba(pal.ink, 0.6);
    ctx.fillText(widthKm ? '公里 · km' : '地图宽度', x0, y0 + kpx(22));
  }

  function drawBorder({ ctx, state }, pal) {
    const style = state.output?.frame || 'double';
    if (style === 'none') return;
    /* 图框在 1600×1000 的设计坐标里画，再按 k 缩放：边框粗细与花饰同比放大 */
    const k = CANVAS_K;
    const DW = CW / k;
    const DH = CH / k;
    ctx.save();
    ctx.scale(k, k);
    ctx.strokeStyle = rgba(pal.ink, 0.72);
    ctx.lineWidth = 2;
    ctx.strokeRect(22, 22, DW - 44, DH - 44);
    ctx.strokeStyle = rgba(pal.ink, 0.42);
    ctx.lineWidth = 0.8;
    ctx.strokeRect(31, 31, DW - 62, DH - 62);

    const corners = [[22, 22], [DW - 22, 22], [22, DH - 22], [DW - 22, DH - 22]];
    ctx.fillStyle = rgba(pal.ink, 0.66);
    for (let i = 0; i < corners.length; i++) {
      const p = corners[i];
      ctx.save();
      ctx.translate(p[0], p[1]);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.restore();
    }

    if (style !== 'ornate') {
      ctx.restore();
      return;
    }
    ctx.strokeStyle = rgba(pal.ink, 0.5);
    ctx.lineWidth = 1;
    const scroll = function (x, y, sx, sy) {
      ctx.beginPath();
      ctx.moveTo(x + 12 * sx, y);
      ctx.bezierCurveTo(x + 12 * sx, y + 24 * sy, x + 36 * sx, y + 12 * sy, x + 58 * sx, y + 12 * sy);
      ctx.bezierCurveTo(x + 32 * sx, y + 19 * sy, x + 19 * sx, y + 32 * sy, x + 12 * sx, y + 58 * sy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + 12 * sx, y + 12 * sy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = rgba(pal.ink, 0.45);
      ctx.fill();
    };
    scroll(22, 22, 1, 1);
    scroll(DW - 22, 22, -1, 1);
    scroll(22, DH - 22, 1, -1);
    scroll(DW - 22, DH - 22, -1, -1);
    ctx.fillStyle = rgba(pal.ink, 0.58);
    ctx.beginPath();
    ctx.moveTo(DW / 2, 13);
    ctx.lineTo(DW / 2 + 8, 22);
    ctx.lineTo(DW / 2, 31);
    ctx.lineTo(DW / 2 - 8, 22);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = rgba(pal.ink, 0.32);
    ctx.beginPath();
    ctx.moveTo(DW / 2 - 62, 22);
    ctx.lineTo(DW / 2 - 14, 22);
    ctx.moveTo(DW / 2 + 14, 22);
    ctx.lineTo(DW / 2 + 62, 22);
    ctx.stroke();
    ctx.restore();
  }

  function drawVignette({ ctx, camera }, pal) {
    const inner = Math.min(CW, CH) * 0.32;
    if (camera) {
      const dx = Math.max(Math.abs(camera.left - CW / 2), Math.abs(camera.right - CW / 2));
      const dy = Math.max(Math.abs(camera.top - CH / 2), Math.abs(camera.bottom - CH / 2));
      if (dx * dx + dy * dy <= inner * inner) return;
    }
    const g = ctx.createRadialGradient(
      CW / 2, CH / 2, inner,
      CW / 2, CH / 2, Math.max(CW, CH) * 0.78
    );
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, pal.vignette);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CW, CH);
  }

  function drawGrain({ ctx }, pal) {
    const pattern = ctx.createPattern(getGrainCanvas(), 'repeat');
    if (!pattern) return;
    ctx.save();
    ctx.globalAlpha = pal.grainAlpha;
    ctx.globalCompositeOperation = pal.grainMode;
    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, CW, CH);
    ctx.restore();
  }

  function analysisRamp(stops, t) {
    t = clamp(t, 0, 1);
    for (let k = 1; k < stops.length; k++) {
      if (t <= stops[k][0]) {
        const a = stops[k - 1];
        const b = stops[k];
        const u = (t - a[0]) / ((b[0] - a[0]) || 1e-6);
        return [
          lerp(a[1][0], b[1][0], u),
          lerp(a[1][1], b[1][1], u),
          lerp(a[1][2], b[1][2], u)
        ];
      }
    }
    return stops[stops.length - 1][1].slice();
  }

  const ANALYSIS_ELEVATION_STOPS = [
    [0, [82, 128, 98]],
    [0.12, [142, 172, 112]],
    [0.28, [202, 196, 136]],
    [0.45, [212, 172, 112]],
    [0.65, [178, 128, 94]],
    [0.82, [136, 106, 88]],
    [1, [244, 242, 234]]
  ];
  const ANALYSIS_MOISTURE_STOPS = [
    [0, [196, 146, 90]],
    [0.22, [216, 196, 132]],
    [0.45, [174, 192, 126]],
    [0.7, [102, 166, 150]],
    [1, [52, 104, 126]]
  ];

  function buildAnalysisRaster(model, elevation, width, height, sampleArea) {
    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    const canvas = makeCanvas(width, height);
    const analysisContext = canvas.getContext('2d');
    const img = analysisContext.createImageData(width, height);
    const data = img.data;
    const ramp = elevation ? elevationRamp : moistureRamp;
    const sx = (GW - 1) / Math.max(1, (sampleArea?.fieldW ?? width) - 1);
    const sy = (GH - 1) / Math.max(1, (sampleArea?.fieldH ?? height) - 1);
    const ox = sampleArea?.x ?? 0, oy = sampleArea?.y ?? 0;
    for (let y = 0; y < height; y++) {
      const gy = Math.min(GH - 1, (y + oy) * sy);
      const top = Math.floor(gy);
      const bottom = Math.min(top + 1, GH - 1);
      const ty = gy - top;
      for (let x = 0; x < width; x++) {
        const gx = Math.min(GW - 1, (x + ox) * sx);
        const left = Math.floor(gx);
        const right = Math.min(left + 1, GW - 1);
        const tx = gx - left;
        const a = top * GW + left;
        const b = top * GW + right;
        const c = bottom * GW + left;
        const d = bottom * GW + right;
        const h = lerp(lerp(model.elev[a], model.elev[b], tx), lerp(model.elev[c], model.elev[d], tx), ty);
        if (h <= 0) continue;
        const value = elevation ? h :
          lerp(lerp(model.moist[a], model.moist[b], tx), lerp(model.moist[c], model.moist[d], tx), ty);
        const color = ramp[Math.round(clamp(value, 0, 1) * 255)];
        const offset = (y * width + x) * 4;
        data[offset] = color[0];
        data[offset + 1] = color[1];
        data[offset + 2] = color[2];
        data[offset + 3] = 255;
      }
    }
    analysisContext.putImageData(img, 0, 0);
    return canvas;
  }

  const elevationRamp = Array.from({ length: 256 }, (_, i) => analysisRamp(ANALYSIS_ELEVATION_STOPS, i / 255));
  const moistureRamp = Array.from({ length: 256 }, (_, i) => analysisRamp(ANALYSIS_MOISTURE_STOPS, i / 255));

  function drawAnalysisLayer(scene, pal) {
    const { ctx, model, state, pixelRatio, camera } = scene;
    if (state.analysisLayer === 'none') return;
    const elevation = state.analysisLayer === 'elevation';
    const opacity = clamp(state.analysisOpacity, 0.3, 0.9);
    ctx.save();
    ctx.globalAlpha = opacity;
    if (camera && scene.exact) {
      paintViewportTiles(scene, viewportTerrain, state.analysisLayer, (w, h, sample) =>
        buildAnalysisRaster(model, elevation, w, h, sample));
    } else if (camera) {
      if (viewportTerrain.analysis?.kind !== state.analysisLayer) {
        viewportTerrain.analysis = { kind: state.analysisLayer, raster: buildAnalysisRaster(model, elevation, GW, GH) };
      }
      ctx.drawImage(viewportTerrain.analysis.raster, 0, 0, CW, CH);
    } else if (scene.previewWidth) {
      const width = scene.previewWidth;
      ctx.drawImage(buildAnalysisRaster(model, elevation, width, Math.round(width * CH / CW)), 0, 0, CW, CH);
    } else {
      const raster = cachedLayer(analysisRasters, model, model.terrainRevision, state.analysisLayer + '/' + pixelRatio,
        function () { return buildAnalysisRaster(model, elevation, BW * pixelRatio, BH * pixelRatio); });
      ctx.drawImage(raster, 0, 0, CW, CH);
    }
    if (elevation) {
      const interval = contourInterval(model.scale).fraction;
      const segments = cachedLayer(contourLayers, model, model.terrainRevision, interval, function () {
        const result = [];
        for (let level = 1; level * interval < 1 - 1e-6; level++) {
          traceContours(model.elev, level * interval, result);
        }
        return result;
      });
      ctx.beginPath();
      for (let i = 0; i < segments.length; i += 4) {
        if (camera && !segmentInViewport(camera, segments[i], segments[i + 1], segments[i + 2], segments[i + 3], 1)) continue;
        ctx.moveTo(segments[i], segments[i + 1]);
        ctx.lineTo(segments[i + 2], segments[i + 3]);
      }
      ctx.lineWidth = 0.8;
      ctx.strokeStyle = rgba(pal.ink, 0.62);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawAnalysisLegend({ ctx, model, state }, pal) {
    if (!model || state.analysisLayer === 'none') return;
    const elevation = state.analysisLayer === 'elevation';
    const x = CW - kpx(320);
    const y = kpx(52);
    const w = kpx(268);
    const h = kpx(84);
    ctx.save();
    ctx.fillStyle = rgba(pal.paper, 0.9);
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = rgba(pal.ink, 0.26);
    ctx.lineWidth = kpx(1);
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    ctx.fillStyle = rgba(pal.ink, 0.86);
    ctx.font = '600 ' + kpx(12) + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(elevation ? '高程 · 等高距 ' + contourInterval(model.scale).label : '湿度 · 干湿色带', x + kpx(14), y + kpx(22));

    const stops = elevation ? ANALYSIS_ELEVATION_STOPS : ANALYSIS_MOISTURE_STOPS;
    const barX = x + kpx(14);
    const barY = y + kpx(36);
    const barW = w - kpx(28);
    const barH = kpx(13);
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    for (let k = 0; k < stops.length; k++) {
      const c = stops[k][1];
      grad.addColorStop(stops[k][0], rgb(c));
    }
    ctx.fillStyle = grad;
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeStyle = rgba(pal.ink, 0.25);
    ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, barH - 1);

    ctx.fillStyle = rgba(pal.ink, 0.68);
    ctx.font = kpx(10) + 'px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'left';
    const elevationM = model.scale.elevationM;
    ctx.fillText(elevation ? (elevationM ? '0 m' : '0%') : '干燥', barX, y + kpx(68));
    ctx.textAlign = 'right';
    ctx.fillText(elevation ? (elevationM ? formatMeasure(elevationM) + ' m' : '100%') : '湿润', barX + barW, y + kpx(68));
    ctx.textAlign = 'center';
    ctx.fillStyle = rgba(pal.ink, 0.5);
    ctx.fillText(elevation ? (elevationM ? '海拔' : '相对高程') : '0% — 100%', x + w / 2, y + kpx(68));
    ctx.restore();
  }

  function drawFeatureSet(scene, pal) {
    drawDunes(scene, pal);
    drawTufts(scene, pal);
    drawPools(scene, pal);
    drawReeds(scene, pal);
    drawForests(scene, pal);
    drawMountains(scene, pal);
    drawHills(scene, pal);
    drawPlateaus(scene, pal);
  }

  function drawFeatures(scene, pal) {
    const { ctx, model, state, glyphStride, pixelRatio } = scene;
    if (scene.camera || scene.previewWidth || pixelRatio > 1) {
      ctx.save();
      if (state.analysisLayer !== 'none') ctx.globalAlpha = 0.32;
      drawFeatureSet(scene, pal);
      ctx.restore();
      return;
    }
    const scale = Math.min(1, pixelRatio);
    const glyphs = cachedLayer(featureCanvases, model, model.glyphRevision, state.style + '/' + glyphStride + '/' + scale, function () {
      const layer = makeCanvas(Math.max(1, Math.round(CW * scale)), Math.max(1, Math.round(CH * scale)));
      const layerCtx = layer.getContext('2d');
      layerCtx.setTransform(scale, 0, 0, scale, 0, 0);
      drawFeatureSet({ ...scene, ctx: layerCtx }, pal);
      return layer;
    });
    ctx.save();
    if (state.analysisLayer !== 'none') ctx.globalAlpha = 0.32;
    ctx.drawImage(glyphs, 0, 0, CW, CH);
    ctx.restore();
  }

  function drawReference({ ctx, model, state }) {
    const reference = model.reference;
    if (!state.showReference || !reference?.bitmap) return;
    ctx.save();
    ctx.globalAlpha = reference.opacity;
    ctx.drawImage(reference.bitmap, reference.x, reference.y,
      reference.width * reference.scale, reference.height * reference.scale);
    ctx.restore();
  }

  function districtRgb(hex) {
    return [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
  }

  function districtPoint(district) {
    const ring = district.rings.reduce((largest, next) =>
      Math.abs(building.area(next)) > Math.abs(building.area(largest)) ? next : largest);
    const center = ring.reduce((p, next) => ({ x: p.x + next.x / ring.length, y: p.y + next.y / ring.length }), { x: 0, y: 0 });
    return building.inRing(center, ring) ? center : ring[0];
  }

  function traceDistrict(context, ring) {
    workbench.tracePath(context, ring);
    context.closePath();
  }

  function drawDistricts({ ctx, model, state, labels }, pal) {
    if (!state.showDistricts) return;
    ctx.save();
    ctx.lineJoin = 'round';
    for (const district of model.districts || []) {
      if (!workbench.visible(state, 'district', district)) continue;
      const color = districtRgb(district.color);
      for (const ring of district.rings) {
        traceDistrict(ctx, ring);
        ctx.fillStyle = rgba(color, state.style === 'night' ? 0.25 : 0.16);
        ctx.fill();
        ctx.strokeStyle = rgba(pal.paper, 0.74);
        ctx.lineWidth = 3.2;
        ctx.stroke();
        ctx.strokeStyle = rgba(color, 0.92);
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }
      if (state.showLabels && district.name) {
        labels.push({ text: district.name, ...districtPoint(district), radius: 0, priority: 1,
          abbrLimit: 8, font: '600 ' + kpx(19) + 'px ' + LABEL_FONT, color: rgba(pal.ink, 0.93) });
      }
    }
    ctx.restore();
  }

  function collectPlaceNotes({ model, markers, state, labels }, pal) {
    if (!state.showNotes) return;
    const groups = [['city', model.cities], ['marker', markers], ['river', [...model.rivers, ...model.customRivers]]];
    for (const [kind, items] of groups) {
      for (const item of items) {
        if (!item.notes || !workbench.visible(state, kind, item)) continue;
        const text = item.notes.trim().replace(/\s+/g, ' ');
        if (!text) continue;
        const point = item.points ? item.points[Math.floor(item.points.length / 2)] : item;
        if (!point) continue;
        labels.push({ text: text.length > 32 ? text.slice(0, 31) + '…' : text, x: point.x, y: point.y,
          radius: 17, priority: 5, abbrLimit: 18,
          font: kpx(13) + 'px ' + LABEL_FONT, color: rgba(pal.ink, 0.85) });
      }
    }
  }

  function drawMap(ctx, model, markers, state, pixelRatio = 1, options = null) {
    const pal = paletteFor(state.style, state.surfaceFamily, state.surfaceOverrides);
    const legend = mapLegend(model, markers, state, pal);
    const labelBoxes = [];
    const labels = [];
    const labelStats = { placed: 0, abbreviated: 0, shrunk: 0, dropped: 0 };
    const camera = options?.camera;
    const detail = camera ? viewportDetail : state.viewScale >= 1.6;
    const labelRecords = camera ? screenLabelLayouts.get(detail) : null;
    const labelMode = camera ? 'record' : options?.labelMode || 'draw';
    if (legend) labelBoxes.push([legend.x - 8, legend.y - 8, legend.width + 16, legend.height + 16]);
    if (state.analysisLayer !== 'none') labelBoxes.push([CW - 328, 44, 284, 100]);
    if (state.showCompass) labelBoxes.push([CW - 198, CH - 207, 134, 134]);
    if (state.showScale) labelBoxes.push([56, CH - 88, 244, 66]);
    const scene = {
      ctx, model, state, markers, labelBoxes, labels, legend, pixelRatio, labelStats, labelMode,
      camera, deviceScale: options?.deviceScale, exact: options?.exact, previewWidth: options?.previewWidth,
      cachedLabels: Boolean(labelRecords), labelRecords: camera ? labelRecords?.records ?? [] : null,
      glyphStride: detail ? 1 : 2
    };

    ctx.save();
    paintBase(scene, pal);
    drawCoast(scene, pal);
    drawSaltLakes(scene, pal);
    drawReference(scene);
    drawAnalysisLayer(scene, pal);
    drawRegionBoundaries(scene, pal);
    drawGraticule(scene, pal);
    drawDistricts(scene, pal);
    if (state.showFeatures) drawFeatures(scene, pal);
    if (state.showRivers) {
      drawRivers(scene, pal);
      drawCustomRivers(scene, pal);
    }
    if (state.showRoads) drawRoads(scene, pal);
    if (state.showCities) drawCities(scene, pal);
    if (state.showMarkers) drawMarkers(scene, pal);
    ctx.textBaseline = 'alphabetic';
    if (!labelRecords) {
      collectRegionLabels(scene, pal);
      collectPathLabels(scene, pal);
      collectPlaceNotes(scene, pal);
      labels.sort(function (a, b) { return a.priority - b.priority || (b.weight || 0) - (a.weight || 0); });
      for (const label of labels) tryLabel(scene, label, pal);
    }
    if (camera) {
      if (!labelRecords) screenLabelLayouts.set(detail, { records: scene.labelRecords, stats: labelStats });
      Object.assign(lastLabelStats, labelRecords?.stats ?? labelStats);
      drawViewportLabels(scene, pal);
    }
    drawScaleBar(scene, pal);
    drawLegend(scene, pal);
    drawAnalysisLegend(scene, pal);
    drawCompass(scene, pal);
    drawBorder(scene, pal);
    drawVignette(scene, pal);
    drawGrain(scene, pal);
    ctx.restore();
  }

  function drawViewportLabels({ ctx, camera, labelRecords }, pal) {
    for (const { x, y, text, align, width, font, angle, color } of labelRecords) {
      if (!inViewport(camera, x, y, width + 30 * CANVAS_K)) continue;
      ctx.save();
      if (angle !== undefined) {
        ctx.translate(x, y);
        ctx.rotate(angle);
      }
      ctx.textAlign = align;
      ctx.font = font;
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rgba(pal.paper, angle === undefined ? 0.82 : 0.78);
      ctx.strokeText(text, angle === undefined ? x : 0, angle === undefined ? y : 0);
      ctx.fillStyle = color;
      ctx.fillText(text, angle === undefined ? x : 0, angle === undefined ? y : 0);
      ctx.restore();
    }
  }

  function render() {
    if (!model) return;
    screenLabelLayouts.clear();
    overviewCache.clear();
    drawViewport();
    updateMeta();
    renderObjectList();
    if (state.panelView === 'archive') renderExportPreview();
  }

  const screenLabelLayouts = new Map();
  const overviewCache = new Map();
  let viewportFrameScheduled = false;
  let viewportExact = true;
  let viewportDetail = false;
  let viewportRefineTimer = 0;
  let brushPointer = null;
  const VIEW_SETTLE_MS = 24;

  function fullMapOverview(forOutput = false) {
    if (!model) return null;
    const key = forOutput ? JSON.stringify([state.output.preset, state.output.overrides, state.output.frame]) : 'gallery';
    if (overviewCache.has(key)) return overviewCache.get(key);
    const view = forOutput
      ? { ...workbench.outputView(state, state.output), forExport: true }
      : { ...state, viewScale: 1 };
    const width = forOutput ? 1200 : 320;
    const source = makeCanvas(width, Math.round(width * CH / CW));
    const context = source.getContext('2d');
    context.scale(width / CW, width / CW);
    drawMap(context, model, markers, view, 1, { previewWidth: Math.min(1200, Math.max(640, width)) });
    if (forOutput) {
      for (const old of overviewCache.keys()) {
        if (old !== 'gallery') overviewCache.delete(old);
      }
    }
    overviewCache.set(key, source);
    return source;
  }

  function drawViewport() {
    if (!model) return;
    const camera = mapCamera();
    const rx = canvas.width / camera.width;
    const ry = canvas.height / camera.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    viewportTransform(ctx, camera);
    const view = { ...state, viewScale: viewportDetail ? 2 : 1 };
    drawMap(ctx, model, markers, view, 1, { camera, exact: viewportExact, deviceScale: Math.max(rx, ry) * camera.scale });
    if (drag) drawDragGhost();
    else if (riverDraft) drawRiverDraft();
    else if (brushPointer && isBrushTool(state.tool)) {
      const point = eventToCanvas(brushPointer);
      drawBrushCursor(point.x, point.y);
    } else drawSelectionOverlay();
    canvas.dataset.renderQuality = viewportExact ? 'exact' : 'interacting';
    canvas.dataset.renderBytes = String(viewportBufferBytes());
  }

  function viewportBufferBytes() {
    const bytes = (layer) => layer ? layer.width * layer.height * 4 : 0;
    const terrain = viewportTerrain;
    let total = canvas.width * canvas.height * 8 + (terrain?.bytes ?? 0) + (terrain?.colors.byteLength ?? 0);
    total += bytes(terrain?.overview) + bytes(terrain?.analysis?.raster);
    for (const layer of overviewCache.values()) total += bytes(layer);
    total += bytes(el.exportPreview) + bytes(el.studioPreview) + bytes(getGrainCanvas());
    for (const table of textureTables.values()) total += table.byteLength;
    const contours = contourLayers.get(model)?.entries;
    if (contours) for (const points of contours.values()) total += points.length * 8;
    return total;
  }

  function requestViewportFrame() {
    if (viewportFrameScheduled || !model) return;
    viewportFrameScheduled = true;
    requestAnimationFrame(function () {
      viewportFrameScheduled = false;
      drawViewport();
    });
  }

  /* ================================================================
   * UI 交互
   * ================================================================ */
  const el = {
    workbench: document.getElementById('workbench'),
    panelToggle: document.getElementById('panelToggle'),
    quickSelect: document.getElementById('quickSelect'),
    quickPan: document.getElementById('quickPan'),
    canvasTitle: document.getElementById('canvasTitle'),
    canvasTool: document.getElementById('canvasTool'),
    saveStatus: document.getElementById('saveStatus'),
    actionStatus: document.getElementById('actionStatus'),
    panelTabs: document.getElementById('panelTabs'),
    panelFoot: document.getElementById('panelFoot'),
    viewGenerate: document.getElementById('viewGenerate'),
    viewEdit: document.getElementById('viewEdit'),
    viewDisplay: document.getElementById('viewDisplay'),
    viewArchive: document.getElementById('viewArchive'),
    name: document.getElementById('worldName'),
    rerollName: document.getElementById('rerollName'),
    seedInput: document.getElementById('seedInput'),
    rerollSeed: document.getElementById('rerollSeed'),
    copyLink: document.getElementById('copyLink'),
    importRecipeBtn: document.getElementById('importRecipeBtn'),
    helpBtn: document.getElementById('helpBtn'),
    themeBtn: document.getElementById('themeBtn'),
    onboard: document.getElementById('onboard'),
    onboardStart: document.getElementById('onboardStart'),
    onboardSkip: document.getElementById('onboardSkip'),
    onboardClose: document.getElementById('onboardClose'),
    terrain: document.getElementById('terrainType'),
    canvasSeg: document.getElementById('canvasSeg'),
    canvasHint: document.getElementById('canvasHint'),
    biomeMode: document.getElementById('biomeMode'),
    biomeModeHint: document.getElementById('biomeModeHint'),
    biomeWeightsDetails: document.getElementById('biomeWeightsDetails'),
    biomeResult: document.getElementById('biomeResult'),
    sea: document.getElementById('seaSlider'),
    seaVal: document.getElementById('seaVal'),
    variation: document.getElementById('varSlider'),
    varVal: document.getElementById('varVal'),
    climateBelt: document.getElementById('climateBelt'),
    temperature: document.getElementById('tempSlider'),
    tempVal: document.getElementById('tempVal'),
    rainfall: document.getElementById('rainSlider'),
    rainVal: document.getElementById('rainVal'),
    wMountain: document.getElementById('wMountain'),
    wHill: document.getElementById('wHill'),
    wPlateau: document.getElementById('wPlateau'),
    wForest: document.getElementById('wForest'),
    wGrass: document.getElementById('wGrass'),
    wDesert: document.getElementById('wDesert'),
    wSwamp: document.getElementById('wSwamp'),
    wMountainVal: document.getElementById('wMountainVal'),
    wHillVal: document.getElementById('wHillVal'),
    wPlateauVal: document.getElementById('wPlateauVal'),
    wForestVal: document.getElementById('wForestVal'),
    wGrassVal: document.getElementById('wGrassVal'),
    wDesertVal: document.getElementById('wDesertVal'),
    wSwampVal: document.getElementById('wSwampVal'),
    wMountainPct: document.getElementById('wMountainPct'),
    wHillPct: document.getElementById('wHillPct'),
    wPlateauPct: document.getElementById('wPlateauPct'),
    wForestPct: document.getElementById('wForestPct'),
    wGrassPct: document.getElementById('wGrassPct'),
    wDesertPct: document.getElementById('wDesertPct'),
    wSwampPct: document.getElementById('wSwampPct'),
    genHint: document.getElementById('genHint'),
    rerollCitiesBtn: document.getElementById('rerollCitiesBtn'),
    rebuildRiversBtn: document.getElementById('rebuildRiversBtn'),
    autoRivers: document.getElementById('toggleAutoRivers'),
    styleSeg: document.getElementById('styleSeg'),
    markerSchemeSelect: document.getElementById('markerSchemeSelect'),
    biomeShadingPanel: document.getElementById('biomeShadingPanel'),
    biomeShadingSummary: document.getElementById('biomeShadingSummary'),
    shadingRamp: document.getElementById('shadingRamp'),
    shadingRampVal: document.getElementById('shadingRampVal'),
    shadingPatch: document.getElementById('shadingPatch'),
    shadingPatchVal: document.getElementById('shadingPatchVal'),
    shadingTexture: document.getElementById('shadingTexture'),
    shadingTextureVal: document.getElementById('shadingTextureVal'),
    shadingReset: document.getElementById('shadingReset'),
    surfaceFamilySeg: document.getElementById('surfaceFamilySeg'),
    surfaceFamilyHint: document.getElementById('surfaceFamilyHint'),
    surfaceTonePanel: document.getElementById('surfaceTonePanel'),
    surfaceToneSummary: document.getElementById('surfaceToneSummary'),
    surfaceToneList: document.getElementById('surfaceToneList'),
    surfaceToneResetAll: document.getElementById('surfaceToneResetAll'),
    labels: document.getElementById('toggleLabels'),
    cities: document.getElementById('toggleCities'),
    rivers: document.getElementById('toggleRivers'),
    roadsToggle: document.getElementById('toggleRoads'),
    features: document.getElementById('toggleFeatures'),
    markersToggle: document.getElementById('toggleMarkers'),
    legendToggle: document.getElementById('toggleLegend'),
    grid: document.getElementById('toggleGrid'),
    compass: document.getElementById('toggleCompass'),
    scaleToggle: document.getElementById('toggleScale'),
    regions: document.getElementById('toggleRegions'),
    referenceToggle: document.getElementById('toggleReference'),
    layerPolicies: document.getElementById('layerPolicies'),
    referenceControls: document.getElementById('referenceControls'),
    referenceLock: document.getElementById('referenceLock'),
    referenceX: document.getElementById('referenceX'),
    referenceY: document.getElementById('referenceY'),
    referenceScale: document.getElementById('referenceScale'),
    referenceOpacity: document.getElementById('referenceOpacity'),
    applyReference: document.getElementById('applyReference'),
    removeReference: document.getElementById('removeReference'),
    analysisSeg: document.getElementById('analysisSeg'),
    analysisOpacity: document.getElementById('analysisOpacity'),
    analysisOpacityVal: document.getElementById('analysisOpacityVal'),
    mapWidthKm: document.getElementById('mapWidthKm'),
    mapElevationM: document.getElementById('mapElevationM'),
    mapDepthM: document.getElementById('mapDepthM'),
    applyMapScale: document.getElementById('applyMapScale'),
    canvasShell: document.getElementById('canvasShell'),
    canvasFrame: document.getElementById('canvasFrame'),
    zoomInBtn: document.getElementById('zoomInBtn'),
    zoomOutBtn: document.getElementById('zoomOutBtn'),
    zoomResetBtn: document.getElementById('zoomResetBtn'),
    importBtn: document.getElementById('importBtn'),
    imageInput: document.getElementById('imageInput'),
    importPreview: document.getElementById('importPreview'),
    importPreviewImg: document.getElementById('importPreviewImg'),
    importBias: document.getElementById('importBias'),
    importMode: document.getElementById('importMode'),
    importFit: document.getElementById('importFit'),
    importFitRow: document.getElementById('importFitRow'),
    importColorFields: document.getElementById('importColorFields'),
    importHeightFields: document.getElementById('importHeightFields'),
    importSamples: document.getElementById('importSamples'),
    importWater: document.getElementById('importWater'),
    importLand: document.getElementById('importLand'),
    importMinimum: document.getElementById('importMinimum'),
    importMaximum: document.getElementById('importMaximum'),
    importSea: document.getElementById('importSea'),
    importSeaVal: document.getElementById('importSeaVal'),
    importInvert: document.getElementById('importInvert'),
    sampleRole: document.getElementById('sampleRole'),
    importResult: document.getElementById('importResult'),
    importInfo: document.getElementById('importInfo'),
    importConfirmBtn: document.getElementById('importConfirmBtn'),
    importCancelBtn: document.getElementById('importCancelBtn'),
    saveMapBtn: document.getElementById('saveMapBtn'),
    loadMapBtn: document.getElementById('loadMapBtn'),
    mapFileInput: document.getElementById('mapFileInput'),
    saveLibraryBtn: document.getElementById('saveLibraryBtn'),
    libraryName: document.getElementById('libraryName'),
    libraryList: document.getElementById('libraryList'),
    exportScale: document.getElementById('exportScale'),
    exportTitle: document.getElementById('exportTitle'),
    exportPreset: document.getElementById('exportPreset'),
    exportLayers: document.getElementById('exportLayers'),
    exportDimensions: document.getElementById('exportDimensions'),
    draftHint: document.getElementById('draftHint'),
    draftSelect: document.getElementById('draftSelect'),
    restoreDraftBtn: document.getElementById('restoreDraftBtn'),
    clearDraftBtn: document.getElementById('clearDraftBtn'),
    toolGrid: document.getElementById('toolGrid'),
    brushFields: document.getElementById('brushFields'),
    brushSlider: document.getElementById('brushSlider'),
    brushVal: document.getElementById('brushVal'),
    brushStrength: document.getElementById('brushStrength'),
    brushStrengthVal: document.getElementById('brushStrengthVal'),
    brushHardness: document.getElementById('brushHardness'),
    brushHardnessVal: document.getElementById('brushHardnessVal'),
    undoBtn: document.getElementById('undoBtn'),
    redoBtn: document.getElementById('redoBtn'),
    objectBrowser: document.getElementById('objectBrowser'),
    objectQuery: document.getElementById('objectQuery'),
    objectKind: document.getElementById('objectKind'),
    objectList: document.getElementById('objectList'),
    moreObjectsBtn: document.getElementById('moreObjectsBtn'),
    selectionCard: document.getElementById('selectionCard'),
    selType: document.getElementById('selType'),
    selName: document.getElementById('selName'),
    selRerollName: document.getElementById('selRerollName'),
    selTier: document.getElementById('selTier'),
    cityDetail: document.getElementById('cityDetail'),
    relocateCityBtn: document.getElementById('relocateCityBtn'),
    findFloodedCityBtn: document.getElementById('findFloodedCityBtn'),
    terrainWarnings: document.getElementById('terrainWarnings'),
    cityLockRow: document.getElementById('cityLockRow'),
    cityLock: document.getElementById('cityLock'),
    objectActions: document.getElementById('objectActions'),
    selVisibility: document.getElementById('selVisibility'),
    selMoveBtn: document.getElementById('selMoveBtn'),
    markerType: document.getElementById('markerType'),
    markerControls: document.getElementById('markerControls'),
    selMarkerSize: document.getElementById('selMarkerSize'),
    regionConvertWrap: document.getElementById('regionConvertWrap'),
    regionConvert: document.getElementById('regionConvert'),
    regionLock: document.getElementById('regionLock'),
    selParams: document.getElementById('selParams'),
    selDelete: document.getElementById('selDelete'),
    selClose: document.getElementById('selClose'),
    clearMarks: document.getElementById('clearMarks'),
    annotHint: document.getElementById('annotHint'),
    generate: document.getElementById('generateBtn'),
    random: document.getElementById('randomBtn'),
    exportBtn: document.getElementById('exportBtn'),
    loading: document.getElementById('loading'),
    meta: document.getElementById('meta'),
    inspect: document.getElementById('inspect'),
    statOceanLand: document.getElementById('statOceanLand'),
    statMountain: document.getElementById('statMountain'),
    statHill: document.getElementById('statHill'),
    statPlateau: document.getElementById('statPlateau'),
    statForest: document.getElementById('statForest'),
    statGrass: document.getElementById('statGrass'),
    statSwamp: document.getElementById('statSwamp'),
    statDesert: document.getElementById('statDesert'),
    statLakes: document.getElementById('statLakes'),
    statRivers: document.getElementById('statRivers')
  };

  for (const id of [
    'toggleDistricts', 'togglePlaceNotes', 'placeFields', 'placeNote', 'placeTags', 'omitObject', 'savePlaceNote',
    'membershipFields', 'placeDistrict', 'suggestDistrict', 'districtFields', 'districtColor', 'redrawDistrict',
    'roadFields', 'roadStart', 'roadEnd', 'roadCrossing', 'snapRoad', 'roadCheck',
    'boundaryDraft', 'boundaryStatus', 'finishBoundary', 'cancelBoundary', 'regionalMaps', 'chooseMapRegion',
    'mapRegionStatus', 'focusMapRegion', 'clearMapRegion', 'exportMapRegion', 'createChildMap', 'parentFields',
    'parentInfo', 'openParentMap', 'previewParentSync', 'syncProposal', 'syncChanges', 'commitParentSync',
    'copyProjectBtn', 'regenMode',
    'inspector', 'inspectorBody', 'inspectorClose', 'inspectorTitle',
    'brushDock', 'dockBrush', 'dockBrushVal', 'dockBrushStrength', 'dockBrushStrengthVal',
    'dockBrushHardness', 'dockBrushHardnessVal',
    'layerPreset', 'layerPresetHint',
    'exportPaper', 'exportOrientation', 'exportDpi', 'exportMargin',
    'exportFrame', 'exportTitleStyle', 'exportPreview', 'exportPreviewNote',
    'exportSvgBtn', 'exportGeoJsonBtn',
    'commandPalette', 'cpScrim', 'cpInput', 'cpList', 'cpFoot',
    'ctxMenu', 'ctxTitle', 'ctxItems', 'shortcutSheet', 'shortcutScrim', 'shortcutClose',
    'exportStudio', 'studioClose', 'studioHint', 'studioPaper', 'studioOrientation', 'studioDpi',
    'studioMargin', 'studioScale', 'studioScaleRow', 'studioFrame', 'studioTitleStyle', 'studioTitle',
    'studioPreview', 'studioFacts', 'studioNote', 'studioPng', 'studioSvg', 'studioGeo', 'studioPack',
    'gallery', 'galleryGrid', 'gallerySearch', 'galleryClose', 'galleryFoot',
    'openGalleryBtn', 'openStudioBtn', 'variantBtn',
    'templateGrid', 'templateHint', 'templateNewSeed', 'landRangeHint', 'healthRun', 'healthSummary', 'healthList',
    'profilePanel', 'profileChart', 'profileStats', 'profileRange', 'profileClose', 'profileExport',
    'autoRoadsBtn', 'nameStyle', 'renameBtn', 'renameHint', 'exportAiPackBtn'
  ]) el[id] = document.getElementById(id);

  if (el.inspectorBody && el.selectionCard) {
    el.inspectorBody.appendChild(el.selectionCard);
  }

  let busy = false;
  let mapRequestId = 0;
  let pendingWorldTask = null;

  function beginMapRequest() {
    const request = { id: ++mapRequestId, project: currentProject, revision: currentProject?.revision };
    pendingWorldTask?.cancel();
    setLoading(true);
    return request;
  }

  function isCurrentMapRequest(request) {
    return request.id === mapRequestId &&
      request.project === currentProject &&
      request.revision === currentProject?.revision;
  }

  function finishMapRequest(request) {
    if (request.id !== mapRequestId) return;
    setLoading(false);
    if (!model) buildInitialWorld();
  }

  function runWorldTask(request, task, input, complete) {
    function onMainThread() {
      if (!isCurrentMapRequest(request)) {
        complete(null);
        return;
      }
      let result;
      try { result = worldEngine.runOperation(task, input); } catch (error) {
        complete(error);
        return;
      }
      complete(null, result);
    }
    if (!isCurrentMapRequest(request) || !window.Worker || location.protocol === 'file:') {
      onMainThread();
      return;
    }

    let worker;
    try { worker = new window.Worker('world-worker.js'); } catch (error) {
      onMainThread();
      return;
    }
    const key = { id: request.id, projectId: request.project?.id, revision: request.revision };
    let timeout = 0;
    let finished = false;
    const operation = { cancel() { if (closeWorker()) complete(null); } };
    pendingWorldTask = operation;

    function closeWorker() {
      if (finished) return false;
      finished = true;
      worker.terminate();
      clearTimeout(timeout);
      if (pendingWorldTask === operation) pendingWorldTask = null;
      return true;
    }
    function fallback(event) {
      event?.preventDefault();
      if (closeWorker()) onMainThread();
    }
    worker.onerror = fallback;
    worker.onmessageerror = fallback;
    worker.onmessage = function ({ data }) {
      const response = data?.key;
      if (!response || response.id !== key.id || response.projectId !== key.projectId || response.revision !== key.revision) {
        fallback();
        return;
      }
      if (closeWorker()) complete(data.error ? new Error(data.error) : null, data.result);
    };
    timeout = setTimeout(fallback, 15000);
    try { worker.postMessage({ key, task, input }); } catch (error) { fallback(); }
  }

  /* ---------- 新手引导 ---------- */
  const ONBOARD_KEY = 'cartographer-onboarded';
  let onboardReturnFocus = null;

  /* ================================================================
   * 界面主题：深色 / 浅色
   * 只改外壳配色（CSS 变量），不碰地图样式、导出与工程存档。
   * ================================================================ */
  const UI_THEME_KEY = 'cartographer.ui-theme';
  const UI_THEMES = ['dark', 'light'];

  function readStoredTheme() {
    try {
      const saved = localStorage.getItem(UI_THEME_KEY);
      return UI_THEMES.includes(saved) ? saved : null;
    } catch (e) {
      return null;
    }
  }

  function syncThemeButton() {
    if (!el.themeBtn) return;
    const light = state.uiTheme === 'light';
    el.themeBtn.textContent = light ? '☾' : '☀';
    const label = light ? '切换到深色界面' : '切换到浅色界面';
    el.themeBtn.title = label;
    el.themeBtn.setAttribute('aria-label', label);
    el.themeBtn.setAttribute('aria-pressed', light ? 'true' : 'false');
  }

  function applyUiTheme(name, options = {}) {
    const next = UI_THEMES.includes(name) ? name : 'light';
    state.uiTheme = next;
    const root = document.documentElement;
    if (root && root.dataset) {
      if (next === 'light') root.dataset.uiTheme = 'light';
      else delete root.dataset.uiTheme;
    }
    syncThemeButton();
    if (options.persist !== false) {
      try { localStorage.setItem(UI_THEME_KEY, next); } catch (e) { /* ignore */ }
    }
    return next;
  }

  function toggleUiTheme() {
    return applyUiTheme(state.uiTheme === 'light' ? 'dark' : 'light');
  }

  function hasOnboarded() {
    try { return localStorage.getItem(ONBOARD_KEY) === '1'; } catch (e) { return false; }
  }

  function markOnboarded() {
    try { localStorage.setItem(ONBOARD_KEY, '1'); } catch (e) { /* ignore */ }
  }

  function openOnboard() {
    if (!el.onboard) return;
    onboardReturnFocus = document.activeElement;
    el.onboard.hidden = false;
    if (el.onboardStart) el.onboardStart.focus();
  }

  function closeOnboard(mark) {
    if (!el.onboard || el.onboard.hidden) return;
    el.onboard.hidden = true;
    if (mark !== false) markOnboarded();
    if (onboardReturnFocus && onboardReturnFocus.focus) onboardReturnFocus.focus();
    onboardReturnFocus = null;
  }

  el.helpBtn.addEventListener('click', openOnboard);

  if (el.themeBtn) {
    el.themeBtn.addEventListener('click', function () {
      toggleUiTheme();
      toast(state.uiTheme === 'light' ? '已切换到浅色界面' : '已切换到深色界面');
    });
  }
  /* 启动即按上次的选择落属性（首屏那段内联脚本已在绘制前设过，这里负责同步按钮） */
  applyUiTheme(readStoredTheme() || state.uiTheme, { persist: false });
  el.onboardStart.addEventListener('click', function () { closeOnboard(true); });
  el.onboardSkip.addEventListener('click', function () { closeOnboard(true); });
  el.onboardClose.addEventListener('click', function () { closeOnboard(true); });
  el.onboard.addEventListener('click', function (e) {
    if (e.target === el.onboard) closeOnboard(true);
  });
  el.onboard.addEventListener('keydown', function (e) {
    if (e.key !== 'Tab') return;
    const nodes = Array.prototype.slice.call(el.onboard.querySelectorAll('button'));
    if (!nodes.length) return;
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  });

  /* ---------- 地图视图缩放与平移 ---------- */
  function applyView() {
    el.zoomResetBtn.textContent = Math.round(state.viewScale * 100) + '%';
    el.zoomOutBtn.disabled = state.viewScale <= 1.001;
    viewportDetail = state.viewScale >= (viewportDetail ? 1.5 : 1.6);
    const continuous = panning || usingGesture || viewportRefineTimer !== 0;
    viewportExact = false;
    if (viewportRefineTimer) clearTimeout(viewportRefineTimer);
    viewportRefineTimer = setTimeout(function () {
      viewportRefineTimer = 0;
      viewportExact = true;
      requestViewportFrame();
    }, continuous ? VIEW_SETTLE_MS : VIEW_SETTLE_MS / 2);
    // A single wheel notch can go directly to the settled frame. In a stream
    // of inputs, paint a fast intermediate frame while the camera is moving.
    if (continuous) requestViewportFrame();
  }

  let viewportWidth = CW;
  let viewportHeight = CH;

  function mapCamera(zoom = state.viewScale) {
    return workbench.viewport(viewportWidth, viewportHeight, CW, CH, zoom, state.viewX, state.viewY);
  }

  function screenLine(width) {
    return width / mapCamera().scale;
  }

  function viewportTransform(context, camera = mapCamera()) {
    const rx = canvas.width / camera.width;
    const ry = canvas.height / camera.height;
    context.setTransform(camera.scale * rx, 0, 0, camera.scale * ry, camera.x * rx, camera.y * ry);
  }

  function clampView() {
    const camera = mapCamera();
    state.viewX = camera.x;
    state.viewY = camera.y;
  }

  function anchorView(point, x, y, zoom) {
    state.viewScale = clamp(zoom, 1, 4);
    const {scale} = mapCamera();
    state.viewX = x - point.x * scale;
    state.viewY = y - point.y * scale;
    clampView();
    applyView();
  }

  function setZoom(next, clientX, clientY) {
    if (!el.canvasShell) return;
    const rect = el.canvasShell.getBoundingClientRect();
    const px = clientX === undefined ? rect.width / 2 : clientX - rect.left;
    const py = clientY === undefined ? rect.height / 2 : clientY - rect.top;
    anchorView(workbench.worldPoint(mapCamera(), px, py), px, py, next);
  }

  function resetView() {
    state.viewScale = 1;
    state.viewX = 0;
    state.viewY = 0;
    applyView();
  }

  function syncCanvasElement() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    // Keep the visible pixel surfaces within the renderer budget on large monitors.
    const dpr = Math.min(ratio, Math.sqrt(32 * 1024 ** 2 / (8 * viewportWidth * viewportHeight)));
    const width = Math.max(1, Math.round(viewportWidth * dpr));
    const height = Math.max(1, Math.round(viewportHeight * dpr));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const overlayCanvas = document.getElementById('overlay');
    if (overlayCanvas && (overlayCanvas.width !== width || overlayCanvas.height !== height)) {
      overlayCanvas.width = width;
      overlayCanvas.height = height;
    }
    viewportTransform(ctx);
    if (overlayCanvas) viewportTransform(octx);
  }

  function fitCanvas() {
    if (!el.canvasFrame || !el.canvasShell) return;
    const availW = el.canvasFrame.clientWidth - 12;
    const availH = el.canvasFrame.clientHeight - 12;
    if (availW <= 0 || availH <= 0) return;
    const center = workbench.worldPoint(mapCamera(), viewportWidth / 2, viewportHeight / 2);
    const scale = Math.min(availW / CW, availH / CH);
    el.canvasShell.style.width = Math.max(1, Math.floor(CW * scale)) + 'px';
    el.canvasShell.style.height = Math.max(1, Math.floor(CH * scale)) + 'px';
    const rect = el.canvasShell.getBoundingClientRect();
    viewportWidth = rect.width || 1;
    viewportHeight = rect.height || 1;
    syncCanvasElement();
    anchorView(center, viewportWidth / 2, viewportHeight / 2, state.viewScale);
    requestViewportFrame();
  }

  el.zoomInBtn.addEventListener('click', function () { setZoom(state.viewScale * 1.25); });
  el.zoomOutBtn.addEventListener('click', function () { setZoom(state.viewScale / 1.25); });
  el.zoomResetBtn.addEventListener('click', resetView);
  el.quickSelect.addEventListener('click', function () { setTool('select'); });
  el.quickPan.addEventListener('click', function () { setTool('pan'); });
  el.panelToggle.addEventListener('click', function () {
    const collapsed = el.workbench.classList.toggle('panel-collapsed');
    el.panelToggle.setAttribute('aria-expanded', String(!collapsed));
    el.panelToggle.textContent = collapsed ? '展开面板' : '收起面板';
    requestAnimationFrame(function () {
      fitCanvas();
      clampView();
      applyView();
    });
  });
  window.addEventListener('resize', fitCanvas);
  if (window.ResizeObserver && el.canvasFrame) {
    new ResizeObserver(fitCanvas).observe(el.canvasFrame);
  }
  function observeDevicePixelRatio() {
    const query = window.matchMedia?.('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
    query?.addEventListener?.('change', function () {
      fitCanvas();
      observeDevicePixelRatio();
    }, { once: true });
  }
  canvas.addEventListener('wheel', function (evt) {
    if (!model || activePointerId !== null) return;
    evt.preventDefault();
    const factor = Math.exp(-evt.deltaY * 0.0015);
    setZoom(state.viewScale * factor, evt.clientX, evt.clientY);
  }, { passive: false });

  const TERRAIN_VALUES = ['continents', 'archipelago', 'pangaea', 'shattered', 'inland', 'twin', 'fjords'];

  function parseSeed(text) {
    const input = String(text ?? '').trim().replace(/^#/, '');
    const explicitBase36 = /^b36:/i.test(input);
    const value = explicitBase36 ? input.slice(4) : input;
    if (!/^[0-9a-z]+$/i.test(value)) return null;
    const base = !explicitBase36 && /^\d+$/.test(value) ? 10 : 36;
    const seed = Number.parseInt(value, base);
    return Number.isSafeInteger(seed) && seed <= 0xffffffff ? seed : null;
  }

  function updateSeedInput() {
    el.seedInput.value = String(state.seed);
  }

  const RECIPE_WEIGHTS = {
    mountain: 'wMountain', hill: 'wHill', forest: 'wForest', grass: 'wGrass',
    desert: 'wDesert', swamp: 'wSwamp', plateau: 'wPlateau'
  };

  function generationQuery(recipe, name) {
    const query = new URLSearchParams({
      v: String(recipe.generatorVersion),
      seed: String(recipe.seed),
      name: name,
      terrain: recipe.terrainType,
      var: String(Math.round(recipe.variation * 100)),
      temp: String(Math.round(recipe.temperature * 100)),
      rain: String(Math.round(recipe.rainfall * 100)),
      w: Object.keys(RECIPE_WEIGHTS).map(function (key) { return recipe.biomeWeights[key]; }).join(','),
      rivers: recipe.autoRivers ? '1' : '0'
    });
    /* v8 起链接写「陆地比例」land=；旧配方仍写 sea=，旧链接照常打开 */
    if (recipe.generatorVersion >= 8) {
      query.set('land', String(clamp(Math.round((1 - recipe.seaLevel) * 100), 22, 75)));
    } else {
      query.set('sea', String(Math.round(recipe.seaLevel * 100)));
    }
    /* v5 起城邦按地形自动生成，新链接不再写 cities；旧链接仍带这个参数 */
    if (recipe.generatorVersion < 5 && recipe.cityCount) query.set('cities', String(recipe.cityCount));
    if (recipe.settlementDensity && Math.abs(recipe.settlementDensity - 1) > 0.001) {
      query.set('density', String(recipe.settlementDensity));
    }
    if (recipe.settlements === 'none') query.set('settlements', 'none');
    if (recipe.generatorVersion >= 3) query.set('biome', recipe.biomeMode);
    if (recipe.canvas && recipe.canvas !== 'small') query.set('canvas', recipe.canvas);
    if (recipe.continents && recipe.continents !== 'auto') query.set('continents', String(recipe.continents));
    /* v6 起才有气候带；默认温带不写参数，链接更短 */
    if (recipe.generatorVersion >= 6 && recipe.climateBelt &&
        recipe.climateBelt !== 'temperate') query.set('belt', recipe.climateBelt);
    return query;
  }

  function buildShareUrl() {
    if (!model?.generation) return null;
    const query = generationQuery(model.generation, model.worldName).toString();
    return location.protocol === 'http:' || location.protocol === 'https:'
      ? location.origin + location.pathname + '?' + query
      : query;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('生成配方已复制。手工改动可通过存档文件分享');
      }).catch(function () {
        window.prompt('复制生成配方', text);
      });
      return;
    }
    window.prompt('复制生成配方', text);
  }

  function recipeQuery(value) {
    const text = String(value).trim();
    const start = text.indexOf('?') + 1;
    return new URLSearchParams(text.slice(start).split('#', 1)[0]);
  }

  function parseGenerationRecipe(query) {
    const seed = parseSeed(query.get('seed'));
    const version = query.has('v') ? Number(query.get('v')) : 1;
    if (seed === null || !Number.isInteger(version) || version < 1 || version > GENERATOR_VERSION) return null;
    const biome = query.get('biome');
    if (version >= 3 && biome !== null && biome !== 'climate' && biome !== 'ratio') return null;
    const terrain = query.get('terrain');
    const slider = function (parameter, control) {
      const [min, max, fallback] = GENERATION_SLIDERS[control];
      const value = query.get(parameter);
      const numeric = value?.trim() ? Number(value) : fallback;
      return Number.isFinite(numeric) ? clamp(Math.round(numeric), min, max) : fallback;
    };
    /* v8 起链接写 land=陆地比例；没有 land 时仍按旧 sea=海平面解析，保证旧链接逐字节复现。 */
    const landValue = query.get('land');
    const seaLevel = landValue !== null && landValue.trim() && Number.isFinite(Number(landValue))
      ? 1 - clamp(Math.round(Number(landValue)), 22, 75) / 100
      : slider('sea', 'sea') / 100;
    const weights = { ...DEFAULT_BIOME_WEIGHTS };
    const values = (query.get('w') || '').split(',');
    if ([5, 6, 7].includes(values.length) && values.every(function (value) {
      return value.trim() && Number.isFinite(Number(value));
    })) {
      const migrated = values.length === 5 ? [values[0], 0, ...values.slice(1), 0]
        : values.length === 6 ? [...values, 0] : values;
      Object.keys(RECIPE_WEIGHTS).forEach(function (key, i) {
        weights[key] = clamp(Math.round(Number(migrated[i])), 0, 60);
      });
    }
    return {
      generatorVersion: version,
      seed: seed,
      worldName: (query.get('name') || '').trim().slice(0, 26) || makeWorldName(mulberry32(seed)),
      terrainType: TERRAIN_VALUES.includes(terrain) ? terrain : 'continents',
      seaLevel: seaLevel,
      variation: slider('var', 'variation') / 100,
      temperature: slider('temp', 'temperature') / 100,
      rainfall: slider('rain', 'rainfall') / 100,
      /* 仅旧配方（v1–v4）使用；v5 起城邦由宜居度自动决定 */
      cityCount: clamp(Math.round(Number(query.get('cities')) || 14), 4, 26),
      settlementDensity: (function () {
        const value = Number(query.get('density'));
        return Number.isFinite(value) && value >= 0.5 && value <= 2 ? value : 1;
      })(),
      settlements: query.get('settlements') === 'none' ? 'none' : 'auto',
      biomeWeights: weights,
      biomeMode: version < 3 ? 'legacy' : biome || 'climate',
      autoRivers: query.get('rivers') === '1',
      /* 旧链接没有 canvas / continents，按小图与自动大陆数处理 */
      canvas: worldEngine.CANVAS_KEYS.includes(query.get('canvas')) ? query.get('canvas') : 'small',
      continents: ['1', '2', '4'].includes(String(query.get('continents')))
        ? Number(query.get('continents')) : 'auto',
      /* 旧链接没有 belt，按新默认温带处理；v<6 的配方不使用这个字段 */
      climateBelt: version >= 6 && worldEngine.CLIMATE_BELT_KEYS.includes(query.get('belt'))
        ? query.get('belt') : 'temperate'
    };
  }

  function applyGenerationInputs(recipe) {
    state.seed = recipe.seed;
    state.autoRivers = Boolean(recipe.autoRivers);
    state.canvasPreset = worldEngine.CANVAS_KEYS.includes(recipe.canvas) ? recipe.canvas : 'small';
    state.continents = recipe.continents || 'auto';
    state.climateBelt = worldEngine.CLIMATE_BELT_KEYS.includes(recipe.climateBelt)
      ? recipe.climateBelt : 'temperate';
    if (el.climateBelt) el.climateBelt.value = state.climateBelt;
    state.settlementDensity = recipe.settlementDensity || 1;
    state.settlements = recipe.settlements || 'auto';
    el.name.value = recipe.worldName;
    el.terrain.value = recipe.terrainType;
    el.sea.value = clamp(Math.round((1 - recipe.seaLevel) * 100), 22, 75);
    el.variation.value = Math.round(recipe.variation * 100);
    el.temperature.value = Math.round(recipe.temperature * 100);
    el.rainfall.value = Math.round(recipe.rainfall * 100);
    el.biomeMode.value = recipe.biomeMode === 'climate' ? 'climate' : 'ratio';
    el.autoRivers.checked = state.autoRivers;
    for (const [key, id] of Object.entries(RECIPE_WEIGHTS)) el[id].value = recipe.biomeWeights[key];
    syncSliderLabels();
    syncCanvasControls();
    updateSeedInput();
  }

  function applyShareParams() {
    const recipe = parseGenerationRecipe(recipeQuery(location.search));
    if (recipe) applyGenerationInputs(recipe);
    return recipe;
  }

  function readParams() {
    return {
      generatorVersion: GENERATOR_VERSION,
      seed: state.seed,
      canvas: state.canvasPreset || 'small',
      continents: state.continents || 'auto',
      climateBelt: el.climateBelt && worldEngine.CLIMATE_BELT_KEYS.includes(el.climateBelt.value)
        ? el.climateBelt.value : 'temperate',
      settlementDensity: state.settlementDensity || 1,
      settlements: state.settlements || 'auto',
      worldName: el.name.value.trim() || 'Unnamed',
      terrainType: el.terrain.value,
      seaLevel: 1 - Number(el.sea.value) / 100,
      variation: Number(el.variation.value) / 100,
      temperature: Number(el.temperature.value) / 100,
      rainfall: Number(el.rainfall.value) / 100,
      biomeMode: el.biomeMode.value === 'ratio' ? 'ratio' : 'climate',
      autoRivers: state.autoRivers,
      biomeWeights: {
        mountain: Number(el.wMountain.value),
        hill: Number(el.wHill.value),
        plateau: Number(el.wPlateau.value),
        forest: Number(el.wForest.value),
        grass: Number(el.wGrass.value),
        desert: Number(el.wDesert.value),
        swamp: Number(el.wSwamp.value)
      }
    };
  }

  function paramsSignature(p) {
    const q = p || readParams();
    return JSON.stringify({
      seed: q.seed,
      canvas: q.canvas || 'small',
      continents: q.continents || 'auto',
      climateBelt: q.climateBelt || 'temperate',
      settlementDensity: q.settlementDensity || 1,
      settlements: q.settlements || 'auto',
      terrainType: q.terrainType,
      seaLevel: q.seaLevel,
      variation: q.variation,
      temperature: q.temperature,
      rainfall: q.rainfall,
      biomeMode: q.biomeMode === 'legacy' ? 'ratio' : q.biomeMode,
      autoRivers: Boolean(q.autoRivers),
      biomeWeights: q.biomeWeights
    });
  }

  function updateWeightPercents() {
    const vals = [
      Number(el.wMountain.value),
      Number(el.wHill.value),
      Number(el.wPlateau.value),
      Number(el.wForest.value),
      Number(el.wGrass.value),
      Number(el.wDesert.value),
      Number(el.wSwamp.value)
    ];
    let total = 0;
    for (let i = 0; i < vals.length; i++) total += vals[i];
    const pcts = largestRemainderPct(vals);
    const nodes = [el.wMountainPct, el.wHillPct, el.wPlateauPct, el.wForestPct, el.wGrassPct, el.wDesertPct, el.wSwampPct];
    for (let i = 0; i < nodes.length; i++) {
      nodes[i].textContent = total > 0 ? pcts[i] + '%' : '—';
    }
  }

  function syncSliderLabels() {
    el.seaVal.textContent = el.sea.value + '%';
    el.varVal.textContent = el.variation.value + '%';
    el.tempVal.textContent = el.temperature.value + '%';
    el.rainVal.textContent = el.rainfall.value + '%';
    el.wMountainVal.textContent = el.wMountain.value;
    el.wHillVal.textContent = el.wHill.value;
    el.wPlateauVal.textContent = el.wPlateau.value;
    el.wForestVal.textContent = el.wForest.value;
    el.wGrassVal.textContent = el.wGrass.value;
    el.wDesertVal.textContent = el.wDesert.value;
    el.wSwampVal.textContent = el.wSwamp.value;
    updateWeightPercents();
    const ratios = el.biomeMode.value === 'ratio';
    el.biomeWeightsDetails.hidden = !ratios;
    el.biomeModeHint.textContent = ratios
      ? '教学专用：按权重分配陆地，会覆盖气候带，山脉与植被可能与气候不一致。零权重跳过该类；未分配部分在色板中单列。'
      : '山地由高程和坡度决定，植被由温度及降水决定。';
    syncLandRangeHint();
  }

  function syncLandRangeHint() {
    const formShape = el.terrain.value;
    const ceiling = Math.round(worldEngine.landShareCeiling(formShape) * 100);
    const reason = formShape === 'archipelago' ? '岛间水道' : formShape === 'inland' ? '内海与外围海域' : '海峡与自然岸线';
    const actual = Number.isFinite(model?.landFraction) ? '当前地图 ' + (model.landFraction * 100).toFixed(1) + '% · ' : '';
    el.landRangeHint.textContent = actual + '本形态规划范围约 22%–' + ceiling + '% · 为保留' + reason + '，个别种子会进一步下调。';
  }

  function updateGenerateHint() {
    syncLandRangeHint();
    if (state.paramsDirty) {
      el.genHint.textContent = '参数已调整 · 点击「应用参数重绘」生效';
      el.generate.classList.add('dirty');
    } else {
      el.genHint.textContent = '种子不变时，应用参数会保留同一片大陆的地形骨架';
      el.generate.classList.remove('dirty');
    }
  }

  function markParamsDirty() {
    state.paramsDirty = paramsSignature() !== state.lastParams;
    updateGenerateHint();
  }

  const PANEL_VIEWS = ['generate', 'edit', 'display', 'archive'];

  function setPanelView(view) {
    if (!PANEL_VIEWS.includes(view)) return;
    state.panelView = view;
    Array.prototype.forEach.call(el.panelTabs.children, function (b) {
      const active = b.dataset.view === view;
      b.classList.toggle('active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
      b.tabIndex = active ? 0 : -1;
    });
    for (const key of PANEL_VIEWS) {
      const section = el['view' + key[0].toUpperCase() + key.slice(1)];
      section.hidden = key !== view;
      section.classList.toggle('active', key === view);
    }
    el.panelFoot.hidden = view !== 'generate';
    if (view === 'archive') {
      renderLibrary();
      renderDrafts();
      syncOutputControls();
    }
    if (view === 'display' && model && !healthReport) runHealthCheck();
    if (view === 'edit') renderObjectList();
  }

  el.panelTabs.addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-view]');
    if (btn) setPanelView(btn.dataset.view);
  });
  el.panelTabs.addEventListener('keydown', function (e) {
    const current = PANEL_VIEWS.indexOf(e.target.dataset.view);
    if (current < 0) return;
    const last = PANEL_VIEWS.length - 1;
    const next = {
      ArrowLeft: (current + last) % PANEL_VIEWS.length,
      ArrowRight: (current + 1) % PANEL_VIEWS.length,
      Home: 0, End: last
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    setPanelView(PANEL_VIEWS[next]);
    el.panelTabs.children[next]?.focus();
  });

  function updateStats() {
    if (!model || !el.statOceanLand) return;
    const { land, ocean, lake, lakeCount, counts, shore, snow } = model.areaStats;
    const area = GW * GH;
    const pct = function (count) { return (count / area * 100).toFixed(1) + '%'; };
    const landPct = function (count, digits = 0) { return land ? (count / land * 100).toFixed(digits) + '%' : '—'; };
    el.statOceanLand.textContent = pct(land) + ' / ' + pct(ocean);
    el.statLakes.textContent = lakeCount + ' · ' + pct(lake);
    for (const [type, id] of Object.entries(TERRAIN_STATS)) el[id].textContent = landPct(counts[type]);
    el.statRivers.textContent = (model.rivers.length + model.customRivers.length) + ' 段';

    const showRatio = model.biomeMode === 'ratio' && land > 0;
    el.biomeResult.hidden = !showRatio;
    if (showRatio) {
      const keys = Object.keys(TERRAIN_STATS);
      const weights = largestRemainderPct(keys.map(function (key) { return model.biomeWeights[key]; }));
      const pairs = keys.map(function (key, i) {
        return REGION_LABELS[key] + ' ' + weights[i] + '%' + ' → ' + landPct(counts[key], 1);
      });
      const available = Object.entries(model.terrainFields.capacity).map(function ([key, count]) {
        return REGION_LABELS[key] + ' ' + landPct(count, 1);
      });
      el.biomeResult.textContent = '本图目标 → 实际（占陆地） · ' + pairs.join(' · ') +
        ' · 未分配 ' + landPct(counts.unassigned, 1) + '。地形条件上限 · ' + available.join(' · ');
    }
    const flooded = model.cities.filter(function (city) { return city.flooded; }).length;
    const warnings = [];
    if (riversNeedRebuild(model)) warnings.push('自动河网需要按当前地形重算');
    if (flooded) warnings.push(flooded + ' 座城邦位于水域');
    el.findFloodedCityBtn.hidden = flooded === 0;
    el.terrainWarnings.hidden = warnings.length === 0;
    const status = warnings.join('。');
    if (el.terrainWarnings.textContent !== status) el.terrainWarnings.textContent = status;
    return land ? ' · 海岸带 ' + landPct(shore, 1) + ' · 雪盖 ' + landPct(snow, 1) : '';
  }

  function updateMeta() {
    if (!model) return;
    const terrain = updateStats();
    el.meta.textContent = '种子 #' + model.seed +
      ' · 城邦 ' + model.cities.length + ' 座 · 地标 ' + markers.length + ' 个' + (terrain || '');
    if (el.canvasTitle.textContent !== model.worldName) {
      el.canvasTitle.textContent = model.worldName;
      el.canvasTitle.title = model.worldName;
    }
  }

  function setLoading(on) {
    el.loading.classList.toggle('visible', on);
  }

  function generateWorld(params = readParams(), force = false, afterActivate) {
    if (busy || savingLinked) return;
    const sig = paramsSignature(params);
    if (!force && sig === state.lastParams) {
      toast('参数未变化，地图保持不变；调整参数后再重绘，或使用「随机新世界」');
      return;
    }
    const replace = Boolean(model && !force && el.regenMode.value === 'replace');
    if (replace && !currentProject.revision && !currentProject.token) scheduleAutosave();
    busy = true;
    const request = beginMapRequest();
    el.generate.disabled = true;
    el.random.disabled = true;

    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        setTimeout(function () {
          runWorldTask(request, 'generate', params, async function (error, generated) {
            try {
              if (!isCurrentMapRequest(request)) return;
              if (error) throw error;
              /* 同尺寸重绘保留用户改过的比例尺；换档位则用新档位的默认宽度 */
              if (!force && model?.scale && model?.metrics?.preset === generated.metrics?.preset &&
                (model.metrics.widthKm === generated.metrics.widthKm || model.scale.widthKm !== model.metrics.widthKm)) {
                generated.scale = model.scale;
              }
              const adjustedLand = generated.landTarget && Math.abs(generated.landTarget.requested - generated.landTarget.actual) > 0.01;
              const preview = '重绘为「' + generated.worldName + '」（陆地约 ' +
                Math.round(generated.landFraction * 100) + '%，' + generated.cities.length + ' 座城邦）';
              const landNotice = adjustedLand ? '目标陆地 ' +
                Math.round(generated.landTarget.requested * 100) + '%，为保留当前形态，候选地图陆地约 ' +
                Math.round(generated.landTarget.actual * 100) + '%。' : '';
              let draft;
              if (model && !force) {
                const current = '当前工程包含 ' + model.cities.length + ' 座城邦、' + markers.length + ' 个地标、' +
                  model.customRivers.length + ' 段手绘河、' + model.roads.length + ' 条道路、' + model.districts.length +
                  ' 个行政区与 ' + undoStack.length + ' 步编辑记录。';
                const action = replace ? '替换当前工程，并将当前版本保留为恢复点。' : '把候选地形及自动对象打开为独立工程。';
                if (!window.confirm([preview, landNotice || '候选地图按配方重新生成地形与对象。', current, action].join('\n'))) return;
                if (replace) {
                  await ensureSnapshot();
                  if (!isCurrentMapRequest(request)) return;
                  if (!readableSnapshot(currentProject)) throw new Error('当前工程尚未形成恢复记录');
                  draft = { projectId: currentProject.id, token: currentProject.token, savedAt: state.draftSavedAt };
                }
              } else if (!confirmDiscard(preview + (landNotice ? '\n' + landNotice : '')) ||
                (landNotice && !state.dirtySinceExport && !window.confirm(preview + '\n' + landNotice + '应用此候选？'))) return;
              const tool = ['city', 'marker', 'select', 'pan'].includes(state.tool) || isBrushTool(state.tool)
                ? state.tool : 'select';
              activateMap(generated, [], { tool, draft });
              applyGenerationInputs(params);
              if (afterActivate) afterActivate();
              render();
              state.lastParams = sig;
              markParamsDirty();
              scheduleAutosave();
              if (replace) writeDraft();
            } catch (err) {
              console.error(err);
              toast('生成失败 · ' + err.message);
            } finally {
              busy = false;
              finishMapRequest(request);
              el.generate.disabled = false;
              el.random.disabled = false;
            }
          });
        }, 30);
      });
    });
  }

  function randomizeWorld() {
    const params = readParams();
    params.seed = (Math.random() * 0x100000000) >>> 0;
    params.worldName = makeWorldName(mulberry32(params.seed));
    generateWorld(params, true);
  }

  /* ================================================================
   * 模板库：一键写入参数、主题与图层预设，并重绘
   * ================================================================ */
  const MAP_TEMPLATES = [
    {
      id: 'novel', name: '小说大陆', desc: '一片主大陆 + 内海，城镇沿河与海岸分布',
      theme: '羊皮纸', style: 'parchment', preset: 'publication',
      swatch: ['#2f4d55', '#173034', '#c3a97b', '#9a835a'],
      params: { climateBelt: 'temperate', terrainType: 'inland', canvas: 'medium', settlementDensity: 1, seaLevel: 0.52, variation: 0.55, temperature: 0.5, rainfall: 0.55, biomeMode: 'climate', autoRivers: true },
      weights: { mountain: 16, hill: 14, plateau: 8, forest: 28, grass: 26, desert: 5, swamp: 3 }
    },
    {
      id: 'campaign', name: '跑团区域', desc: '中等陆地、城邦密集，适合 6–8 次团',
      theme: '羊皮纸', style: 'parchment', preset: 'edit',
      swatch: ['#2b4852', '#16292e', '#bda175', '#8d7a52'],
      params: { climateBelt: 'temperate', terrainType: 'fjords', canvas: 'small', settlementDensity: 1.2, seaLevel: 0.56, variation: 0.62, temperature: 0.48, rainfall: 0.6, biomeMode: 'climate', autoRivers: true },
      weights: { mountain: 14, hill: 18, plateau: 6, forest: 22, grass: 26, desert: 6, swamp: 8 }
    },
    {
      id: 'isles', name: '群岛战役', desc: '破碎群岛与海峡，港口与航线为主',
      theme: '羊皮纸', style: 'parchment', preset: 'publication',
      swatch: ['#27485c', '#132832', '#b6a074', '#84744d'],
      params: { climateBelt: 'tropical', terrainType: 'archipelago', canvas: 'medium', settlementDensity: 1, seaLevel: 0.64, variation: 0.6, temperature: 0.55, rainfall: 0.62, biomeMode: 'climate', autoRivers: true },
      weights: { mountain: 12, hill: 12, plateau: 4, forest: 24, grass: 34, desert: 8, swamp: 6 }
    },
    {
      id: 'classroom', name: '教学沙盘', desc: '起伏平缓、地貌比例可控，便于讲解',
      theme: '墨线', style: 'ink', preset: 'publication',
      swatch: ['#4a4a44', '#23231f', '#cfcabb', '#a5a08f'],
      params: { climateBelt: 'temperate', terrainType: 'inland', canvas: 'small', settlementDensity: 0.8, seaLevel: 0.5, variation: 0.32, temperature: 0.5, rainfall: 0.5, biomeMode: 'ratio', autoRivers: true },
      weights: { mountain: 15, hill: 15, plateau: 10, forest: 20, grass: 25, desert: 10, swamp: 5 }
    },
    {
      id: 'citystate', name: '城邦政区', desc: '小片陆地、边界与道路为主，适合政治图',
      theme: '木刻', style: 'woodcut', preset: 'publication',
      swatch: ['#3a4742', '#1a2320', '#c9ab74', '#7c6340'],
      params: { climateBelt: 'temperate', terrainType: 'shattered', canvas: 'small', settlementDensity: 1.5, seaLevel: 0.54, variation: 0.44, temperature: 0.52, rainfall: 0.5, biomeMode: 'climate', autoRivers: true },
      weights: { mountain: 12, hill: 18, plateau: 6, forest: 20, grass: 30, desert: 10, swamp: 4 }
    },
    {
      id: 'blank', name: '空白画布', desc: '低起伏大陆，从零手绘河流与城邦',
      theme: '羊皮纸', style: 'parchment', preset: 'edit',
      swatch: ['#334f58', '#18292e', '#ccb389', '#9aa87a'],
      params: { climateBelt: 'temperate', terrainType: 'pangaea', canvas: 'small', settlementDensity: 1, settlements: 'none', seaLevel: 0.42, variation: 0.2, temperature: 0.5, rainfall: 0.5, biomeMode: 'climate', autoRivers: false },
      weights: { mountain: 10, hill: 8, plateau: 4, forest: 18, grass: 50, desert: 8, swamp: 2 }
    }
  ];

  function templateParams(template, seed) {
    return {
      ...readParams(),
      generatorVersion: GENERATOR_VERSION,
      seed: seed,
      worldName: makeWorldName(mulberry32(seed)),
      /* 模板之间的默认值要复位，否则"空白画布"的 settlements=none 会漏给下一个模板 */
      settlementDensity: 1,
      settlements: 'auto',
      continents: 'auto',
      climateBelt: 'temperate',
      ...template.params,
      biomeWeights: { ...DEFAULT_BIOME_WEIGHTS, ...template.weights }
    };
  }

  function applyTemplate(id, options = {}) {
    const template = MAP_TEMPLATES.find(function (item) { return item.id === id; });
    if (!template) return null;
    const seed = el.templateNewSeed.checked ? (Math.random() * 0x100000000) >>> 0
      : parseSeed(el.seedInput.value) ?? model?.seed ?? state.seed;
    const params = templateParams(template, seed);
    const applyAppearance = function () {
      if (template.style) applyStyle(template.style);
      if (template.preset) applyLayerPreset(template.preset);
      const land = Number.isFinite(model?.landFraction) && options.generate !== false
        ? ' · 实际陆地 ' + (model.landFraction * 100).toFixed(1) + '%' : '';
      if (el.templateHint) el.templateHint.textContent = template.name + ' · ' + template.desc + land;
    };
    if (options.generate === false) {
      applyGenerationInputs(params);
      applyAppearance();
      return params;
    }
    generateWorld(params, true, function () {
      applyAppearance();
      toast('已应用模板「' + template.name + '」，可继续调参或编辑');
    });
    return params;
  }

  function renderTemplates() {
    if (!el.templateGrid) return;
    const nodes = MAP_TEMPLATES.map(function (template) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'template-card';
      card.dataset.template = template.id;
      card.setAttribute('title', template.name + ' · ' + template.desc + ' · ' + template.theme + '主题');
      card.setAttribute('aria-label', template.name + '：' + template.desc);
      const thumb = document.createElement('span');
      thumb.className = 'template-thumb';
      thumb.setAttribute('aria-hidden', 'true');
      thumb.style.backgroundImage = 'url("assets/templates/' + template.id + '.png")';
      const name = document.createElement('strong');
      name.textContent = template.name;
      const desc = document.createElement('span');
      desc.className = 'template-desc';
      desc.textContent = template.desc;
      const meta = document.createElement('span');
      meta.className = 'template-meta';
      meta.textContent = template.theme + (template.params.autoRivers ? ' · 自动河流' : '');
      card.appendChild(thumb);
      card.appendChild(name);
      card.appendChild(desc);
      card.appendChild(meta);
      card.addEventListener('click', function () { applyTemplate(template.id); });
      return card;
    });
    el.templateGrid.replaceChildren.apply(el.templateGrid, nodes);
  }

  renderTemplates();

  /* ================================================================
   * 地图体检
   * ================================================================ */
  const diagnostics = window.CartographerDiagnostics;
  let healthReport = null;

  function runHealthCheck(options = {}) {
    if (!model || !diagnostics) return null;
    healthReport = diagnostics.run({
      model: model,
      markers: markers,
      state: state,
      stats: lastLabelStats,
      CW: CW, CH: CH, GW: GW, GH: GH
    });
    renderHealthReport();
    if (options.toast) {
      const counts = healthReport.counts;
      toast(counts.total
        ? '体检完成 · ' + counts.error + ' 项需修复 · ' + counts.warn + ' 项建议 · ' + counts.info + ' 项提示'
        : '体检完成 · 未发现问题');
    }
    return healthReport;
  }

  function renderHealthReport() {
    if (!el.healthSummary || !el.healthList) return;
    if (!healthReport) {
      el.healthSummary.textContent = '检查城址、道路、河流、标注与导出设置。';
      return;
    }
    const counts = healthReport.counts;
    el.healthSummary.textContent = counts.total
      ? counts.error + ' 项需修复 · ' + counts.warn + ' 项建议 · ' + counts.info + ' 项提示'
      : '未发现问题：城址、道路、河流、标注与导出设置均通过。';
    const nodes = healthReport.issues.slice(0, 12).map(function (issue) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'health-item ' + issue.level;
      const title = document.createElement('span');
      title.className = 'health-title';
      title.textContent = issue.title;
      const detail = document.createElement('span');
      detail.className = 'health-detail';
      detail.textContent = issue.detail + (issue.hint ? ' ' + issue.hint : '');
      button.appendChild(title);
      button.appendChild(detail);
      button.addEventListener('click', function () { focusIssue(issue); });
      return button;
    });
    if (!nodes.length) {
      const empty = document.createElement('p');
      empty.className = 'health-empty';
      empty.textContent = '本次检查没有发现问题。';
      nodes.push(empty);
    }
    el.healthList.replaceChildren.apply(el.healthList, nodes);
  }

  function focusIssue(issue) {
    const target = issue && issue.target;
    if (!target) return;
    if (target.panel) {
      setPanelView(target.panel);
      toast('已切换到「' + (target.panel === 'archive' ? '存档' : '显示') + '」面板');
      return;
    }
    if (!target.obj) return;
    setTool('select');
    if (typeof target.x === 'number' && typeof target.y === 'number') {
      centerMapPoint({ x: target.x, y: target.y }, Math.max(1.6, state.viewScale));
    }
    selectObject(target.kind, target.obj);
    toast('已定位：' + issue.title);
  }

  if (el.healthRun) {
    el.healthRun.addEventListener('click', function () { runHealthCheck({ toast: true }); });
  }

  function renderDisplayChange() {
    if (selection) syncSelectionCard();
    render();
    syncOutputControls();
    if (!model) return;
    markChanged();
    scheduleAutosave();
  }

  let applyingLayerPreset = false;

  function applyLayerPreset(name) {
    const preset = LAYER_PRESETS[name];
    if (!preset) return;
    applyingLayerPreset = true;
    for (const [key, id] of Object.entries(DISPLAY_TOGGLES)) {
      if (typeof preset[key] === 'boolean') state[key] = preset[key];
      if (el[id]) el[id].checked = state[key];
    }
    if (preset.analysisLayer) state.analysisLayer = preset.analysisLayer;
    if (el.layerPreset) el.layerPreset.value = name;
    const hints = {
      edit: '编辑视图：保留参考图与全部编辑辅助层。',
      publication: '出版视图：隐藏参考图、网格与地点说明。',
      analysis: '分析视图：高程设色 + 网格，隐藏地名与道路。',
      player: '玩家版：隐藏地点说明、参考图与网格。'
    };
    if (el.layerPresetHint) el.layerPresetHint.textContent = hints[name] || '预设只改变显示与导出图层，不改动地形。';
    syncAnalysisControls();
    applyingLayerPreset = false;
    renderDisplayChange();
  }

  if (el.layerPreset) {
    el.layerPreset.addEventListener('change', function () {
      if (el.layerPreset.value === 'custom') return;
      applyLayerPreset(el.layerPreset.value);
    });
  }

  /* 样式切换 */
  function applyStyle(name) {
    if (!PALETTES[name] || state.style === name) return;
    state.style = name;
    if (el.styleSeg) {
      Array.prototype.forEach.call(el.styleSeg.children, function (b) {
        b.classList.toggle('active', b.dataset.style === name);
      });
    }
    /* 主题换了，推导出的三段色也变了，逐地貌色板要跟着刷新显示值 */
    syncSurfaceTonePanel();
    renderDisplayChange();
  }

  el.styleSeg.addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-style]');
    if (!btn) return;
    applyStyle(btn.dataset.style);
  });

  /* 标注符号方案切换 */
  function syncMarkerSchemeControls() {
    if (!el.markerSchemeSelect) return;
    el.markerSchemeSelect.value = MARKER_SCHEME_KEYS.includes(state.markerScheme) ? state.markerScheme : 'atlas';
  }

  el.markerSchemeSelect.addEventListener('change', function () {
    const value = el.markerSchemeSelect.value;
    state.markerScheme = MARKER_SCHEME_KEYS.includes(value) ? value : 'atlas';
    renderDisplayChange();
  });

  /* 地貌底色：三个全局强度。滑块只改渲染参数，不动地貌分类与面积统计。 */
  let shadingTimer = 0;

  function syncBiomeShading() {
    const s = state.biomeShading || DEFAULT_BIOME_SHADING;
    if (el.shadingRamp) el.shadingRamp.value = String(s.elevRamp);
    if (el.shadingPatch) el.shadingPatch.value = String(s.patch);
    if (el.shadingTexture) el.shadingTexture.value = String(s.texture);
    if (el.shadingRampVal) el.shadingRampVal.textContent = String(s.elevRamp);
    if (el.shadingPatchVal) el.shadingPatchVal.textContent = String(s.patch);
    if (el.shadingTextureVal) el.shadingTextureVal.textContent = String(s.texture);
    if (el.biomeShadingSummary) {
      el.biomeShadingSummary.textContent = '层次 ' + s.elevRamp + ' · 斑驳 ' + s.patch + ' · 纹理 ' + s.texture;
    }
  }

  function scheduleSurfaceRender(delay) {
    /* 底图重建不便宜，滑块与取色器用 90ms 防抖，拖动过程只更新数字 */
    if (shadingTimer) clearTimeout(shadingTimer);
    shadingTimer = setTimeout(function () {
      shadingTimer = 0;
      renderDisplayChange();
    }, delay == null ? 90 : delay);
  }

  function applyBiomeShading(key, raw) {
    const value = clamp(Math.round(Number(raw) || 0), 0, 100);
    state.biomeShading = { ...DEFAULT_BIOME_SHADING, ...state.biomeShading, [key]: value };
    syncBiomeShading();
    scheduleSurfaceRender();
  }

  if (el.shadingRamp) {
    el.shadingRamp.addEventListener('input', function () {
      applyBiomeShading('elevRamp', el.shadingRamp.value);
    });
  }
  if (el.shadingPatch) {
    el.shadingPatch.addEventListener('input', function () {
      applyBiomeShading('patch', el.shadingPatch.value);
    });
  }
  if (el.shadingTexture) {
    el.shadingTexture.addEventListener('input', function () {
      applyBiomeShading('texture', el.shadingTexture.value);
    });
  }
  if (el.shadingReset) {
    el.shadingReset.addEventListener('click', function () {
      state.biomeShading = { ...DEFAULT_BIOME_SHADING };
      syncBiomeShading();
      renderDisplayChange();
    });
  }
  syncBiomeShading();

  /* ---- 地貌色族：只换陆地底色，纸纹、墨色、水系与符号不动 ---- */
  function familyById(id) {
    return SURFACE_FAMILIES.find(function (item) { return item.id === id; }) || SURFACE_FAMILIES[0];
  }

  function syncSurfaceFamily() {
    const id = familyById(state.surfaceFamily).id;
    if (el.surfaceFamilySeg) {
      Array.prototype.forEach.call(el.surfaceFamilySeg.children, function (b) {
        const active = b.dataset.family === id;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }
    if (el.surfaceFamilyHint) {
      const spec = familyById(id);
      el.surfaceFamilyHint.textContent = spec.id === 'natural'
        ? '只替换陆地底色，纸纹、墨色与符号保持主题原样。'
        : '「' + spec.name + '」' + spec.hint + '，只换陆地底色。';
    }
    syncSurfaceToneSummary();
  }

  function applySurfaceFamily(id) {
    const next = familyById(id).id;
    if (next === state.surfaceFamily) return;
    state.surfaceFamily = next;
    syncSurfaceFamily();
    syncSurfaceTonePanel();
    renderDisplayChange();
  }

  if (el.surfaceFamilySeg) {
    el.surfaceFamilySeg.addEventListener('click', function (evt) {
      const btn = evt.target && evt.target.closest ? evt.target.closest('button[data-family]') : null;
      if (!btn) return;
      applySurfaceFamily(btn.dataset.family);
    });
  }

  /* ---- 逐地貌色板：15 个 tone，各三段色 ---- */
  let toneRowsBuilt = false;
  const toneInputs = new Map();

  /* 当前地图里每种色调实际占多少格。只读渲染，缓存按 terrainRevision 失效。 */
  let toneCoverageMemo = { model: null, revision: -1, data: null };

  function toneCoverage() {
    if (!model) return null;
    if (toneCoverageMemo.model === model && toneCoverageMemo.revision === model.terrainRevision) {
      return toneCoverageMemo.data;
    }
    const counts = {};
    let land = 0;
    for (let i = 0; i < model.elev.length; i++) {
      if (model.elev[i] <= 0) continue;
      land++;
      const tone = terrainToneAt(model, i);
      counts[tone] = (counts[tone] || 0) + 1;
    }
    toneCoverageMemo = { model: model, revision: model.terrainRevision, data: { counts: counts, land: land } };
    return toneCoverageMemo.data;
  }

  function formatToneCount(n) {
    if (!n) return '—';
    if (n >= 10000) return Math.round(n / 1000) + 'k';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'k';
    return String(n);
  }

  function toneSurfaces() {
    return buildSurfaces(paletteFor(state.style, state.surfaceFamily, state.surfaceOverrides));
  }

  function syncSurfaceToneSummary() {
    if (!el.surfaceToneSummary) return;
    const count = surfaceOverrideCount(state.surfaceOverrides);
    el.surfaceToneSummary.textContent = (count ? count + ' 项自定义' : '未自定义') +
      ' · ' + familyById(state.surfaceFamily).name;
  }

  function syncSurfaceTonePanel() {
    if (!toneRowsBuilt) return;
    const surfaces = toneSurfaces();
    const coverage = toneCoverage();
    for (const tone of SURFACE_TONES) {
      const entry = toneInputs.get(tone);
      if (!entry) continue;
      const surface = surfaces[tone];
      if (!surface) continue;
      entry.low.value = toHexColor(surface.low);
      entry.base.value = toHexColor(surface.base);
      entry.high.value = toHexColor(surface.high);
      const custom = !!(state.surfaceOverrides && state.surfaceOverrides[tone]);
      if (entry.dot) entry.dot.classList.toggle('on', custom);
      if (entry.row) entry.row.classList.toggle('custom', custom);
      /* 本图没有的色调标「—」并淡显：它仍在色板里，改气候后就会用到 */
      const cells = coverage ? (coverage.counts[tone] || 0) : 0;
      const absent = !!coverage && cells === 0;
      if (entry.count) entry.count.textContent = coverage ? formatToneCount(cells) : '';
      if (entry.row) {
        entry.row.classList.toggle('absent', absent);
        entry.row.setAttribute('title', (TONE_ORIGIN[tone] || '') +
          (coverage ? ' · 本图 ' + (absent ? '未出现' : cells + ' 格') : ''));
      }
    }
    syncSurfaceToneSummary();
  }

  function onToneColorChange(tone) {
    const entry = toneInputs.get(tone);
    if (!entry) return;
    const previous = (state.surfaceOverrides && state.surfaceOverrides[tone]) || null;
    const derived = toneSurfaces()[tone] || { low: [128, 128, 128], base: [128, 128, 128], high: [160, 160, 160] };
    const read = function (slot) {
      return fromHexColor(entry[slot].value) || (previous && previous[slot]) || derived[slot];
    };
    /* 首次改动某一格时，把这一格的另外两段按当前推导值一起固化，避免半套色阶 */
    state.surfaceOverrides = {
      ...(state.surfaceOverrides || {}),
      [tone]: { low: read('low'), base: read('base'), high: read('high') }
    };
    syncSurfaceTonePanel();
    scheduleSurfaceRender();
  }

  function resetSurfaceTone(tone) {
    if (!state.surfaceOverrides || !state.surfaceOverrides[tone]) return;
    const next = { ...state.surfaceOverrides };
    delete next[tone];
    state.surfaceOverrides = next;
    syncSurfaceTonePanel();
    renderDisplayChange();
  }

  function resetAllSurfaceTones() {
    if (!surfaceOverrideCount(state.surfaceOverrides)) return;
    state.surfaceOverrides = {};
    syncSurfaceTonePanel();
    renderDisplayChange();
  }

  function buildSurfaceTonePanel() {
    if (toneRowsBuilt || !el.surfaceToneList) return;
    toneRowsBuilt = true;
    const rows = SURFACE_TONES.map(function (tone) {
      const label = SURFACE_TONE_LABELS[tone] || tone;
      const row = document.createElement('div');
      row.className = 'tone-row';
      row.dataset.tone = tone;
      const dot = document.createElement('i');
      dot.className = 'tone-dot';
      dot.setAttribute('aria-hidden', 'true');
      const name = document.createElement('span');
      name.className = 'tone-name';
      const labelNode = document.createElement('span');
      labelNode.className = 'tone-label';
      labelNode.textContent = label;
      const countNode = document.createElement('em');
      countNode.className = 'tone-count';
      name.appendChild(labelNode);
      name.appendChild(countNode);
      row.appendChild(dot);
      row.appendChild(name);
      const slots = {};
      ['low', 'base', 'high'].forEach(function (slot) {
        const input = document.createElement('input');
        input.type = 'color';
        input.className = 'tone-swatch';
        input.dataset.tone = tone;
        input.dataset.slot = slot;
        input.setAttribute('aria-label', label + ' ' + slot);
        input.addEventListener('input', function () { onToneColorChange(tone); });
        row.appendChild(input);
        slots[slot] = input;
      });
      const reset = document.createElement('button');
      reset.type = 'button';
      reset.className = 'tone-reset';
      reset.textContent = '↺';
      reset.setAttribute('aria-label', '还原' + label);
      reset.addEventListener('click', function () { resetSurfaceTone(tone); });
      row.appendChild(reset);
      toneInputs.set(tone, {
        row: row, dot: dot, count: countNode,
        low: slots.low, base: slots.base, high: slots.high
      });
      return row;
    });
    el.surfaceToneList.replaceChildren.apply(el.surfaceToneList, rows);
    syncSurfaceTonePanel();
  }

  if (el.surfaceToneResetAll) {
    el.surfaceToneResetAll.addEventListener('click', resetAllSurfaceTones);
  }
  buildSurfaceTonePanel();
  syncSurfaceFamily();

  for (const [key, id] of Object.entries(DISPLAY_TOGGLES)) {
    const checkbox = el[id];
    checkbox.addEventListener('change', function () {
      state[key] = checkbox.checked;
      if (el.layerPreset && !applyingLayerPreset) el.layerPreset.value = 'custom';
      renderDisplayChange();
    });
  }

  el.analysisSeg.addEventListener('click', function (evt) {
    const btn = evt.target.closest('button[data-layer]');
    if (!btn) return;
    const layer = btn.dataset.layer;
    state.analysisLayer = layer === 'elevation' || layer === 'moisture' ? layer : 'none';
    syncAnalysisControls();
    renderDisplayChange();
  });
  el.analysisOpacity.addEventListener('input', function () {
    state.analysisOpacity = clamp(Number(el.analysisOpacity.value) / 100, 0.3, 0.9);
    if (el.analysisOpacityVal) el.analysisOpacityVal.textContent = el.analysisOpacity.value + '%';
    renderDisplayChange();
  });

  function syncMapScaleInputs() {
    for (const [key, [id]] of Object.entries(MAP_SCALE_FIELDS)) {
      el[id].value = model.scale[key] ?? '';
    }
  }

  function applyMapScale() {
    if (!model) return;
    const input = {};
    for (const [key, [id, label]] of Object.entries(MAP_SCALE_FIELDS)) {
      const value = String(el[id].value).trim();
      if (!value) continue;
      if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)) {
        toast(label + '请输入正数，留空使用相对尺度');
        el[id].focus();
        return;
      }
      input[key] = Number(value);
    }
    let scale;
    try {
      scale = parseMapScale(input);
    } catch (err) {
      toast(err.message);
      return;
    }
    if (Object.keys(MAP_SCALE_FIELDS).every(function (key) { return scale[key] === model.scale[key]; })) {
      syncMapScaleInputs();
      return;
    }
    const cmd = { type: 'mapScale', before: model.scale, after: scale };
    applyEdit(cmd, false);
    pushEdit(cmd);
    toast('已应用地图尺度');
  }

  el.applyMapScale.addEventListener('click', applyMapScale);

  el.name.addEventListener('change', function () {
    if (model) {
      model.worldName = el.name.value.trim() || 'Unnamed';
      render();
      markChanged();
      scheduleAutosave();
    }
  });

  el.rerollName.addEventListener('click', function () {
    const rng = mulberry32((Math.random() * 0xFFFFFFFF) >>> 0);
    el.name.value = makeWorldName(rng);
    if (model) {
      model.worldName = el.name.value;
      render();
      markChanged();
      scheduleAutosave();
    }
  });

  el.seedInput.addEventListener('input', function () {
    const parsed = parseSeed(el.seedInput.value);
    if (parsed !== null) {
      state.seed = parsed;
      markParamsDirty();
    }
  });
  el.seedInput.addEventListener('change', updateSeedInput);
  el.rerollSeed.addEventListener('click', function () {
    state.seed = (Math.random() * 0xFFFFFFFF) >>> 0;
    updateSeedInput();
    markParamsDirty();
    toast('已生成新种子，点击「应用参数重绘」生效');
  });
  el.copyLink.addEventListener('click', function () {
    const link = buildShareUrl();
    if (link) copyText(link);
    else toast('此地图可通过「保存地图」分享，生成配方适用于本版生成的地图');
  });
  el.importRecipeBtn.addEventListener('click', function () {
    const text = window.prompt('粘贴生成配方或分享链接');
    if (text === null) return;
    const recipe = parseGenerationRecipe(recipeQuery(text));
    if (!recipe) {
      toast('生成配方无效或版本不受支持');
      return;
    }
    generateWorld(recipe, true);
  });

  [el.sea, el.variation, el.temperature, el.rainfall,
    el.wMountain, el.wHill, el.wPlateau, el.wForest, el.wGrass, el.wDesert, el.wSwamp].forEach(function (slider) {
    slider.addEventListener('input', function () {
      syncSliderLabels();
      markParamsDirty();
    });
  });

  el.terrain.addEventListener('change', markParamsDirty);
  if (el.climateBelt) el.climateBelt.addEventListener('change', function () {
    state.climateBelt = el.climateBelt.value;
    markParamsDirty();
  });

  /* 画布尺寸：只影响下一次生成；当前地图的真实尺寸以 model.metrics 为准 */
  function canvasPresetOf(id) {
    return worldEngine.CANVAS_PRESETS[id] || worldEngine.CANVAS_PRESETS.small;
  }

  function syncCanvasControls() {
    if (!el.canvasSeg) return;
    for (const btn of el.canvasSeg.querySelectorAll('button[data-canvas]')) {
      const active = btn.dataset.canvas === state.canvasPreset;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    if (!el.canvasHint) return;
    const preset = canvasPresetOf(state.canvasPreset);
    const range = worldEngine.WORLD_RANGES[preset.id];
    const active = model?.metrics?.preset === preset.id;
    const widthKm = active ? model.metrics.widthKm : range.widthKm;
    const summary = widthKm === range.widthKm ? range.description : '旧版地理范围';
    el.canvasHint.textContent = summary + ' · 东西约 ' + widthKm + ' km' +
      (active ? '（当前）' : '（生成后生效）');
  }

  if (el.canvasSeg) {
    el.canvasSeg.addEventListener('click', function (evt) {
      const btn = evt.target.closest('button[data-canvas]');
      if (!btn || !worldEngine.CANVAS_PRESETS[btn.dataset.canvas]) return;
      state.canvasPreset = btn.dataset.canvas;
      syncCanvasControls();
      markParamsDirty();
    });
  }
  el.biomeMode.addEventListener('change', function () {
    syncSliderLabels();
    markParamsDirty();
  });

  el.generate.addEventListener('click', function () { generateWorld(); });
  el.random.addEventListener('click', randomizeWorld);

  /* 图像导入 */
  let pendingImport = null;
  let importFramePending = false;
  const REFERENCE_PREFIX = 'data:image/png;base64,';
  const decodingReferences = new WeakSet();
  const REFERENCE_FIELDS = {
    x: ['referenceX', -3200, 3200, 1],
    y: ['referenceY', -2000, 2000, 1],
    scale: ['referenceScale', 0.05, 5, 100],
    opacity: ['referenceOpacity', 0.05, 1, 100]
  };

  el.importBtn.addEventListener('click', function () { el.imageInput.click(); });
  el.imageInput.addEventListener('change', function (event) {
    const file = event.target.files?.[0];
    if (file) prepareImport(file);
    event.target.value = '';
  });
  el.importCancelBtn.addEventListener('click', cancelImport);
  el.importConfirmBtn.addEventListener('click', importImageFile);

  function prepareImport(file) {
    if (!file.type?.startsWith('image/') || file.type === 'image/svg+xml') {
      toast('请选择 PNG、JPG、WEBP 等位图文件');
      return;
    }
    cancelImport();
    const source = { file: file, url: URL.createObjectURL(file), image: new Image(), fit: null };
    pendingImport = source;
    el.importPreview.hidden = false;
    el.importInfo.textContent = '正在读取图片…';
    source.image.onload = function () {
      if (pendingImport !== source) return;
      source.ready = true;
      updateImportPreview();
    };
    source.image.onerror = function () {
      if (pendingImport === source) el.importInfo.textContent = '无法读取这张图片，请重新选择文件。';
    };
    source.image.src = source.url;
  }

  function cancelImport() {
    if (pendingImport) {
      URL.revokeObjectURL(pendingImport.url);
      pendingImport = null;
    }
    el.importPreview.hidden = true;
    el.importConfirmBtn.disabled = true;
    el.importResult.hidden = true;
  }

  function updateImportPreview() {
    const source = pendingImport;
    if (!source?.ready) return;
    const mode = el.importMode.value;
    const reference = mode === 'reference';
    const fit = reference ? 'contain' : el.importFit.value;
    const sampled = mode === 'color' && el.importBias.value === 'samples';
    el.importFitRow.hidden = reference;
    el.importColorFields.hidden = mode !== 'color';
    el.importHeightFields.hidden = mode !== 'height';
    el.importSamples.hidden = !sampled;
    el.importPreviewImg.dataset.sampling = String(sampled);
    el.importResult.hidden = true;
    el.importConfirmBtn.textContent = reference ? '添加参考图' : '用识别结果建立地图';
    el.importSeaVal.textContent = el.importSea.value + '%';
    el.importConfirmBtn.disabled = true;
    source.result = null;
    try {
      if (source.fit !== fit) {
        const image = source.image;
        const rect = imageImport.imageRect(image.naturalWidth, image.naturalHeight, GW, GH, fit);
        const preview = el.importPreviewImg.getContext('2d', { willReadFrequently: true });
        preview.clearRect(0, 0, GW, GH);
        preview.drawImage(image, rect.x, rect.y, rect.width, rect.height);
        source.pixels = preview.getImageData(0, 0, GW, GH).data;
        source.fit = fit;
      }
      if (reference) {
        const locked = model?.reference?.locked;
        el.importConfirmBtn.disabled = !model || Boolean(locked);
        el.importInfo.textContent = locked ? '现有参考图已锁定。' : '原图完整适配当前图幅，保留比例和透明度。';
        return;
      }
      const min = Number(el.importMinimum.value);
      const max = Number(el.importMaximum.value);
      if (mode === 'height' && (el.importMinimum.value === '' || el.importMaximum.value === '' ||
          !Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max > 255 || min >= max)) {
        el.importInfo.textContent = '请输入 0–255 之间的灰度上下限，上限需大于下限。';
        return;
      }
      if (sampled && el.importWater.value === el.importLand.value) {
        el.importInfo.textContent = '请选择不同的陆地和水域颜色。';
        return;
      }
      const result = imageImport.classify(source.pixels, {
        mode, min, max, sea: Number(el.importSea.value) / 100, invert: el.importInvert.checked,
        bias: el.importBias.value,
        samples: sampled ? { water: el.importWater.value, land: el.importLand.value } : null
      });
      source.result = result;
      showImportResult(result);
      const land = result.landCount / (GW * GH) * 100;
      const transparent = result.transparentCount / (GW * GH) * 100;
      const fitting = fit === 'cover' ? '按比例铺满并裁切' : '完整保留比例，留白计为水域';
      el.importInfo.textContent = fitting + '。透明区域按水域处理（' + transparent.toFixed(1) + '%）。陆地 ' +
        land.toFixed(1) + '% · 水域 ' + (100 - land).toFixed(1) + '%。';
      el.importResult.hidden = false;
      el.importConfirmBtn.disabled = false;
    } catch (error) {
      el.importInfo.textContent = '图片预览失败，请重新选择文件。';
      console.error(error);
    }
  }

  function showImportResult(result) {
    const context = el.importResult.getContext('2d');
    const image = context.createImageData(GW, GH);
    for (let i = 0; i < result.elev.length; i++) {
      const height = result.elev[i];
      const offset = i * 4;
      image.data[offset] = height > 0 ? 110 + height * 118 : 66;
      image.data[offset + 1] = height > 0 ? 134 + height * 93 : 112;
      image.data[offset + 2] = height > 0 ? 84 + height * 135 : 146;
      image.data[offset + 3] = 255;
    }
    context.putImageData(image, 0, 0);
  }

  function scheduleImportPreview() {
    if (importFramePending) return;
    importFramePending = true;
    requestAnimationFrame(function () {
      importFramePending = false;
      updateImportPreview();
    });
  }

  for (const control of [el.importMode, el.importFit, el.importBias, el.importWater, el.importLand,
    el.importMinimum, el.importMaximum, el.importSea, el.importInvert]) {
    control.addEventListener('input', scheduleImportPreview);
    control.addEventListener('change', scheduleImportPreview);
  }

  el.importPreviewImg.addEventListener('click', function (event) {
    if (el.importPreviewImg.dataset.sampling !== 'true' || !pendingImport?.pixels) return;
    const rect = el.importPreviewImg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = clamp(Math.floor((event.clientX - rect.left) / rect.width * GW), 0, GW - 1);
    const y = clamp(Math.floor((event.clientY - rect.top) / rect.height * GH), 0, GH - 1);
    const i = (y * GW + x) * 4;
    const color = pendingImport.pixels.subarray(i, i + 4);
    if (color[3] < 128) {
      toast('请选择有颜色的地格取样');
      return;
    }
    const target = el.sampleRole.value === 'water' ? el.importWater : el.importLand;
    target.value = '#' + Array.from(color.subarray(0, 3), function (value) {
      return value.toString(16).padStart(2, '0');
    }).join('');
    updateImportPreview();
  });

  function importImageFile() {
    if (!pendingImport?.ready || el.importConfirmBtn.disabled) return;
    /* 导入按当前选择的画布尺寸重新采样，而不是沿用预览时的旧网格 */
    if (el.importMode.value !== 'reference') {
      applyMetrics(worldEngine.setCanvas(state.canvasPreset || 'small'), { resize: false });
    }
    updateImportPreview();
    if (el.importConfirmBtn.disabled) return;
    const source = pendingImport;
    if (el.importMode.value === 'reference') {
      try {
        addReference(source);
      } catch (error) {
        el.importInfo.textContent = '参考图转换失败，请重新选择图片。';
        console.error(error);
      }
      return;
    }

    const pixels = source.pixels;
    const elevation = source.result.elev;
    const autoRivers = state.autoRivers;
    const request = beginMapRequest();
    el.importConfirmBtn.disabled = true;
    setTimeout(function () {
      const seed = (Math.random() * 0x100000000) >>> 0;
      const input = { pixels, elevation, seed, filename: source.file.name, autoRivers };
      input.canvas = { width: CW, height: CH };
      runWorldTask(request, 'import', input, function (error, imported) {
        try {
          if (pendingImport !== source || !isCurrentMapRequest(request)) return;
          if (error) throw error;
          if (!confirmDiscard('用识别结果建立「' + imported.worldName + '」')) return;
          activateMap(imported, []);
          state.seed = seed;
          el.name.value = model.worldName;
          updateSeedInput();
          state.lastParams = paramsSignature();
          markParamsDirty();
          markChanged();
          scheduleAutosave();
          render();
          toast('已按「' + source.file.name + '」的预览结果建立地图');
        } catch (error) {
          console.error(error);
          toast('图片解析失败，请重新选择文件');
        } finally {
          finishMapRequest(request);
          if (pendingImport === source) updateImportPreview();
        }
      });
    }, 0);
  }

  function addReference(source) {
    if (!model || model.reference?.locked) return;
    const image = source.image;
    const rect = imageImport.imageRect(image.naturalWidth, image.naturalHeight, CW, CH, 'contain');
    const width = Math.max(1, Math.round(rect.width));
    const height = Math.max(1, Math.round(rect.height));
    const bitmap = makeCanvas(width, height);
    bitmap.getContext('2d').drawImage(image, 0, 0, width, height);
    commitReference({
      image: bitmap.toDataURL('image/png'), bitmap, width, height,
      x: (CW - width) / 2, y: (CH - height) / 2, scale: 1, opacity: 0.58, locked: false
    }, true);
    cancelImport();
    setPanelView('display');
    toast('已添加参考图，可以调整位置、缩放和透明度');
  }

  function syncReferenceControls() {
    const ref = model?.reference;
    el.referenceControls.hidden = !ref;
    if (!ref) return;
    el.referenceToggle.checked = state.showReference;
    el.referenceLock.checked = ref.locked;
    for (const [key, [id, , , factor]] of Object.entries(REFERENCE_FIELDS)) {
      el[id].value = formatMeasure(ref[key] * factor);
      el[id].disabled = ref.locked;
    }
    el.applyReference.disabled = ref.locked;
    el.removeReference.disabled = ref.locked;
  }

  function hydrateReference(ref) {
    if (!ref || ref.bitmap || decodingReferences.has(ref)) return;
    const image = new Image();
    decodingReferences.add(ref);
    image.onload = function () {
      decodingReferences.delete(ref);
      ref.bitmap = image;
      if (model?.reference === ref) render();
    };
    image.onerror = function () {
      decodingReferences.delete(ref);
      if (model?.reference === ref) toast('参考图解码失败，可移除后重新导入');
    };
    image.src = ref.image;
  }

  function commitReference(reference, visible = state.showReference) {
    const cmd = {
      type: 'reference', before: model.reference, after: reference,
      beforeVisible: state.showReference, afterVisible: visible
    };
    applyEdit(cmd, false);
    pushEdit(cmd);
  }

  el.applyReference.addEventListener('click', function () {
    const before = model?.reference;
    if (!before || before.locked) return;
    const ref = { ...before };
    for (const [key, [id, min, max, factor]] of Object.entries(REFERENCE_FIELDS)) {
      const value = String(el[id].value).trim();
      const number = Number(value) / factor;
      if (!value || !Number.isFinite(number) || number < min || number > max) {
        toast('参考图参数超出输入范围');
        el[id].focus();
        return;
      }
      ref[key] = number;
    }
    if (Object.keys(REFERENCE_FIELDS).some(function (key) { return ref[key] !== before[key]; })) commitReference(ref);
  });

  el.referenceLock.addEventListener('change', function () {
    const ref = model?.reference;
    if (ref && ref.locked !== el.referenceLock.checked) commitReference({ ...ref, locked: el.referenceLock.checked });
  });
  el.removeReference.addEventListener('click', function () {
    if (model?.reference && !model.reference.locked) commitReference(undefined);
  });

  /* 地图存档：完整保存地形、区域参数、城邦、河流与标注 */
  /* v8（G4）：新增 world.riverNames 与河段的 name/order/networkId；盐湖标记不写盘 */
  const MAP_FORMAT_VERSION = 8;

  function encodeBytes(bytes) {
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function decodeBytes(str) {
    const bin = atob(str);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function encodeField(field) {
    return encodeBytes(new Uint8Array(field.buffer, field.byteOffset, field.byteLength));
  }

  /* 旧存档中的符号密度使用单字节量化。 */
  function decodeDensity(bytes) {
    const field = new Float32Array(bytes.length);
    const span = GLYPH_DENSITY_MAX - GLYPH_DENSITY_MIN;
    for (let i = 0; i < bytes.length; i++) {
      field[i] = GLYPH_DENSITY_MIN + (bytes[i] / 255) * span;
    }
    return field;
  }

  /* ---------- 本地草稿（IndexedDB）：自动保存与恢复 ---------- */
  const DRAFT_DB = 'cartographer-workshop';
  const DRAFT_STORE = 'maps';
  const PAYLOAD_STORE = 'payloads';
  let draftDbPromise = null;

  function openDraftDB() {
    if (draftDbPromise) return draftDbPromise;
    draftDbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) {
        reject(new Error('浏览器不支持本地存储'));
        return;
      }
      const req = indexedDB.open(DRAFT_DB);
      req.onupgradeneeded = function () {
        const db = req.result;
        if (!db.objectStoreNames.contains(DRAFT_STORE)) {
          const store = db.createObjectStore(DRAFT_STORE, { keyPath: 'id' });
          store.createIndex('savedAt', 'savedAt');
        }
      };
      req.onsuccess = function () {
        const db = req.result;
        db.onversionchange = function () {
          db.close();
          draftDbPromise = null;
        };
        resolve(db);
      };
      req.onerror = function () { reject(req.error || new Error('无法打开本地数据库')); };
    }).catch(function (err) {
      draftDbPromise = null;
      throw err;
    });
    return draftDbPromise;
  }

  function dbPutRecord(record) {
    return openDraftDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(DRAFT_STORE, 'readwrite');
        tx.objectStore(DRAFT_STORE).put(record);
        tx.oncomplete = function () { resolve(record); };
        tx.onerror = function () { reject(tx.error || new Error('本地写入失败')); };
        tx.onabort = function () { reject(tx.error || new Error('本地写入中止')); };
      });
    });
  }

  function dbGetRecord(id) {
    return openDraftDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const hasPayloadStore = db.objectStoreNames.contains(PAYLOAD_STORE);
        const stores = hasPayloadStore ? [DRAFT_STORE, PAYLOAD_STORE] : [DRAFT_STORE];
        const tx = db.transaction(stores, 'readonly');
        const metaReq = tx.objectStore(DRAFT_STORE).get(id);
        const payloadReq = hasPayloadStore ? tx.objectStore(PAYLOAD_STORE).get(id) : null;
        tx.oncomplete = function () {
          const meta = metaReq.result;
          const p = payloadReq ? payloadReq.result : null;
          if (meta && meta.payload) {
            resolve(meta);
            return;
          }
          if (meta && p && p.payload) {
            resolve({
              id: meta.id,
              name: meta.name || '未命名地图',
              savedAt: meta.savedAt || 0,
              thumbnail: meta.thumbnail || '',
              payload: p.payload
            });
            return;
          }
          resolve(null);
        };
        tx.onerror = function () { reject(tx.error || new Error('本地读取失败')); };
      });
    });
  }

  function dbGetAllMeta() {
    return openDraftDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const tx = db.transaction(DRAFT_STORE, 'readonly');
        const items = [];
        const req = tx.objectStore(DRAFT_STORE).openCursor();
        req.onsuccess = function () {
          const cursor = req.result;
          if (!cursor) {
            items.sort(function (a, b) { return (b.savedAt || 0) - (a.savedAt || 0); });
            resolve(items);
            return;
          }
          if (!drafts.isDraftKey(cursor.primaryKey)) {
            const r = cursor.value;
            items.push({
              id: r.id,
              name: r.name || '未命名地图',
              savedAt: r.savedAt || 0,
              thumbnail: r.thumbnail || ''
            });
          }
          cursor.continue();
        };
        req.onerror = function () { reject(req.error || new Error('本地列表读取失败')); };
      });
    });
  }

  function dbDeleteRecord(id, expectedSavedAt) {
    return openDraftDB().then(function (db) {
      return new Promise(function (resolve, reject) {
        const hasPayloadStore = db.objectStoreNames.contains(PAYLOAD_STORE);
        const stores = hasPayloadStore ? [DRAFT_STORE, PAYLOAD_STORE] : [DRAFT_STORE];
        const tx = db.transaction(stores, 'readwrite');
        const records = tx.objectStore(DRAFT_STORE);
        let removed = false;
        const remove = function () {
          records.delete(id);
          if (hasPayloadStore) tx.objectStore(PAYLOAD_STORE).delete(id);
          removed = true;
        };
        if (expectedSavedAt === undefined) {
          remove();
        } else {
          const request = records.get(id);
          request.onsuccess = function () {
            if (request.result?.savedAt === expectedSavedAt) remove();
          };
        }
        tx.oncomplete = function () { resolve(removed); };
        tx.onerror = function () { reject(tx.error || new Error('本地删除失败')); };
        tx.onabort = function () { reject(tx.error || new Error('本地删除中止')); };
      });
    });
  }

  const drafts = window.createProjectDrafts(openDraftDB, DRAFT_STORE, dbGetRecord, createLocalId);
  let currentProject = null;
  let autosaveTimer = 0;
  let pendingDraftWrites = 0;
  const sessionDrafts = new Map();
  let draftItems = [];
  let draftListRequest = 0;

  function activateMap(nextModel, nextMarkers, options = {}) {
    cancelPointerInteraction();
    cancelImport();
    if (glyphTimer) {
      clearTimeout(glyphTimer);
      glyphTimer = 0;
    }
    if (currentProject) writeDraft();
    const restored = options.draft;
    currentProject = {
      id: restored?.projectId || options.projectId || createLocalId(),
      token: restored?.token ?? null,
      revision: 0,
      savedRevision: 0,
      queuedRevision: 0,
      backedUpRevision: 0,
      exportedRevision: null,
      sessionId: 'session:' + createLocalId(),
      recoveredFrom: options.recoveredFrom,
      pending: null
    };
    model = nextModel;
    overviewCache.clear();
    screenLabelLayouts.clear();
    applyMetrics(model.metrics || worldEngine.currentMetrics());
    state.canvasPreset = model.metrics && model.metrics.preset ? model.metrics.preset : 'small';
    syncCanvasControls();
    model.districts ||= [];
    resetBuildingView();
    state.layerPolicies = {};
    state.output = workbench.outputSettings();
    model.scale ||= {};
    for (const items of [model.cities, model.rivers, model.customRivers, model.roads, model.districts, nextMarkers]) {
      for (const item of items) item.id ||= createLocalId();
    }
    for (const city of model.cities) {
      updateCitySite(model, city);
    }
    markers.length = 0;
    for (const marker of nextMarkers) markers.push(marker);
    undoStack.length = 0;
    redoStack.length = 0;
    clearSelection();
    updateHistoryButtons();
    setTool(options.tool || 'select');
    syncMapScaleInputs();
    syncLayerPolicies();
    syncReferenceControls();
    syncOutputControls();
    hydrateReference(model.reference);
    state.dirtySinceExport = Boolean(restored);
    state.unsavedEdits = false;
    state.draftSavedAt = restored?.savedAt || 0;
    state.draftError = null;
    updateDraftHint();
    /* 换了世界，逐地貌色板里的「本图格数」要重算 */
    syncSurfaceTonePanel();
  }

  function markChanged() {
    state.dirtySinceExport = true;
    state.unsavedEdits = true;
  }

  function armAutosave() {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(function () {
      autosaveTimer = 0;
      writeDraft();
    }, 1600);
  }

  function scheduleAutosave() {
    if (!model || !currentProject) return;
    currentProject.revision++;
    state.unsavedEdits = true;
    armAutosave();
    updateDraftHint();
  }

  function writeDraft() {
    const project = currentProject;
    if (!model || !project || project.revision === project.queuedRevision) return project?.pending;
    if (activePointerId !== null) {
      armAutosave();
      return project.pending;
    }
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = 0;
    }

    const revision = project.revision;
    let snapshot;
    try {
      snapshot = { name: model.worldName, payload: serializeMap() };
    } catch (err) {
      state.draftError = err;
      updateDraftHint();
      return project.pending;
    }
    project.queuedRevision = revision;
    pendingDraftWrites++;
    project.pending = Promise.resolve(project.pending).then(function () {
      return drafts.save(project.id, project.token, snapshot);
    }).then(function (saved) {
      project.id = saved.projectId;
      project.token = saved.token;
      project.savedRevision = revision;
      clearSessionBackup(project, revision);
      if (project !== currentProject) return;
      state.draftSavedAt = saved.savedAt;
      state.unsavedEdits = revision !== project.revision;
      state.draftError = null;
      if (saved.conflict) toast('检测到另一标签页的改动，已将当前地图保存为独立草稿');
    }).catch(function (err) {
      console.warn('自动草稿保存失败：', err);
      if (project.queuedRevision === revision) project.queuedRevision = project.savedRevision;
      if (revision > project.backedUpRevision) {
        sessionDrafts.set(project.sessionId, {
          ...snapshot, id: project.sessionId, token: createLocalId(), projectId: project.id,
          savedAt: Date.now(), revision: revision, kind: 'session'
        });
      }
      if (project === currentProject) state.draftError = err;
      else toast('上一张地图的本地保存失败，可在「存档」中恢复本页临时稿');
    }).finally(function () {
      pendingDraftWrites--;
      if (project === currentProject) updateDraftHint();
      if (state.panelView === 'archive') renderDrafts();
    });
    return project.pending;
  }

  function clearSessionBackup(project, revision) {
    project.backedUpRevision = Math.max(project.backedUpRevision, revision);
    const retained = sessionDrafts.get(project.sessionId);
    if (retained && retained.revision <= revision) sessionDrafts.delete(project.sessionId);
    const source = project.recoveredFrom;
    if (source && sessionDrafts.get(source.id)?.token === source.token) sessionDrafts.delete(source.id);
  }

  function updateDraftHint() {
    const status = state.draftError ? ['error', '草稿保存失败'] : state.unsavedEdits ? ['pending', '待保存'] :
      state.draftSavedAt ? ['saved', '草稿已保存'] : ['ready', '可编辑'];
    el.saveStatus.dataset.state = status[0];
    if (el.saveStatus.textContent !== status[1]) el.saveStatus.textContent = status[1];
    if (state.draftError) {
      el.draftHint.textContent = '自动草稿不可用（' + (state.draftError.message || '浏览器限制本地存储') +
        '）。本页临时稿会随关闭而丢失，请及时导出存档文件。';
    } else if (state.unsavedEdits) {
      el.draftHint.textContent = '「' + model.worldName + '」有待保存的改动。';
    } else if (state.draftSavedAt) {
      el.draftHint.textContent = '「' + model.worldName + '」草稿已保存（' + new Date(state.draftSavedAt).toLocaleString() + '）。';
    } else {
      el.draftHint.textContent = '改动会按地图保存到当前浏览器。可在下方查看当前及其他地图的草稿。';
    }
  }

  function draftOptionText(item) {
    const labels = { legacy: '旧版草稿', previous: '上一版', latest: '最新', session: '本页临时稿' };
    const kind = labels[item.kind];
    return (item.name || '未命名地图') + ' · ' + kind + ' · ' + new Date(item.savedAt || 0).toLocaleString();
  }

  function renderDrafts() {
    const request = ++draftListRequest;
    drafts.list().catch(function (err) {
      if (request === draftListRequest) {
        state.draftError = err;
        updateDraftHint();
      }
      return [];
    }).then(function (stored) {
      if (request !== draftListRequest) return;
      const items = stored.concat(Array.from(sessionDrafts.values())).sort(function (a, b) {
        return (b.savedAt || 0) - (a.savedAt || 0);
      });
      draftItems = items;
      const selected = el.draftSelect.value;
      const active = items.find(function (item) { return item.projectId === currentProject?.id && item.kind === 'latest'; });
      const options = items.map(function (item) {
        const option = document.createElement('option');
        option.value = item.id;
        option.textContent = draftOptionText(item);
        return option;
      });
      if (!options.length) {
        const empty = document.createElement('option');
        empty.textContent = '没有可恢复的自动草稿';
        empty.value = '';
        options.push(empty);
      }
      el.draftSelect.replaceChildren(...options);
      el.draftSelect.value = items.some(function (item) { return item.id === selected; })
        ? selected : active?.id || items[0]?.id || '';
      el.draftSelect.disabled = items.length === 0;
      el.restoreDraftBtn.disabled = items.length === 0;
      el.clearDraftBtn.disabled = items.length === 0;
    });
  }

  function serializeMap() {
    const ref = model.reference;
    return {
      format: 'cartographer-map',
      version: MAP_FORMAT_VERSION,
      projectId: currentProject?.id,
      savedAt: new Date().toISOString(),
      world: {
        name: model.worldName,
        seed: model.seed,
        canvas: { width: CW, height: CH, grid: [GW, GH] },
        terrainType: model.terrainType,
        recipe: model.generation ? generationQuery(model.generation, model.worldName).toString() : undefined,
        elev: encodeField(model.elev),
        temp: encodeField(model.temp),
        moist: encodeField(model.moist),
        ocean: encodeBytes(model.oceanFlag || new Uint8Array(GW * GH)),
        lakeEdges: model.lakeEdges ? encodeBytes(model.lakeEdges) : undefined,
        forced: encodeBytes(model.forced || new Int8Array(GW * GH)),
        density: encodeField(model.glyphDensity),
        biomeMode: model.biomeMode || 'legacy',
        plateauMask: model.plateauMask ? encodeBytes(model.plateauMask) : undefined,
        ratioClasses: model.ratioClasses ? encodeBytes(model.ratioClasses) : undefined,
        biomeWeights: model.biomeWeights,
        biomeThresholds: model.biomeThresholds,
        scale: model.scale,
        reference: ref ? {
          image: ref.image, width: ref.width, height: ref.height, x: ref.x, y: ref.y,
          scale: ref.scale, opacity: ref.opacity, locked: ref.locked
        } : undefined,
        riverSignature: model.riverSignature,
        /* v8：河名按签名存档，重算河流后仍可复用；盐湖标记由地形重算，不写盘 */
        riverNames: model.riverNames || undefined,
        parent: model.parent,
        districts: model.districts.map((item) => ({ ...savedObjectFlags(item), name: item.name, color: item.color, rings: item.rings })),
        cities: model.cities.map(function (c) {
          return { ...savedObjectFlags(c), x: c.x, y: c.y, cell: c.cell, name: c.name, tier: c.tier,
            coastal: !!c.coastal, locked: !!c.locked, hidden: c.hidden || undefined };
        }),
        markers: markers.map(function (m) {
          return { ...savedObjectFlags(m), x: m.x, y: m.y, name: m.name, type: m.type || 'landmark', size: m.size || 1 };
        }),
        rivers: model.rivers.map(function (r) {
          return {
            ...savedObjectFlags(r),
            startCell: r.startCell,
            endCell: r.endCell,
            outlet: r.outlet,
            outletType: r.outletType,
            name: r.name || undefined,
            order: r.order,
            networkId: r.networkId,
            sourceKind: r.sourceKind,
            cells: model.generation?.generatorVersion >= 11 ? r.cells : undefined,
            outReach: model.generation?.generatorVersion >= 11 ? r.outReach : undefined,
            outletCell: model.generation?.generatorVersion >= 11 ? r.outletCell : undefined,
            discharge: model.generation?.generatorVersion >= 11 ? r.discharge : undefined,
            viaLake: r.viaLake || undefined,
            viaSwamp: r.viaSwamp || undefined,
            scale: r.scale || 1,
            points: r.points.map(function (p) { return { x: p.x, y: p.y, w: p.w }; })
          };
        }),
        customRivers: model.customRivers.map(function (r) {
          return { ...savedObjectFlags(r), width: r.width, points: r.points.map(function (p) { return { x: p.x, y: p.y }; }) };
        }),
        roads: (model.roads || []).map(function (r) {
          return {
            ...savedObjectFlags(r),
            width: r.width || 3,
            endpoints: r.endpoints,
            crossing: r.crossing,
            points: r.points.map(function (p) { return { x: p.x, y: p.y }; })
          };
        }),
        regionParams: getRegionSettings(model.regions)
      },
      ui: {
        style: state.style,
        markerScheme: state.markerScheme,
        showLabels: state.showLabels,
        showCities: state.showCities,
        showRivers: state.showRivers,
        showRoads: state.showRoads,
        showDistricts: state.showDistricts,
        showNotes: state.showNotes,
        showFeatures: state.showFeatures,
        showMarkers: state.showMarkers,
        showLegend: state.showLegend,
        showGrid: state.showGrid,
        showCompass: state.showCompass,
        showScale: state.showScale,
        showReference: state.showReference,
        showRegions: state.showRegions,
        layerPolicies: state.layerPolicies,
        output: state.output,
        analysisLayer: state.analysisLayer,
        analysisOpacity: state.analysisOpacity,
        biomeShading: { ...state.biomeShading },
        surfaceFamily: familyById(state.surfaceFamily).id,
        surfaceOverrides: serializeSurfaceOverrides(state.surfaceOverrides),
        autoRivers: state.autoRivers,
        climateBelt: state.climateBelt,
        biomeMode: el.biomeMode.value,
        brush: state.brush,
        brushStrength: state.brushStrength,
        brushHardness: state.brushHardness,
        land: el.sea.value,
        variation: el.variation.value,
        temperature: el.temperature.value,
        rainfall: el.rainfall.value
      }
    };
  }

  function saveMapFile() {
    if (!model) return;
    if (activePointerId !== null) {
      toast('完成当前笔画或拖动后即可保存地图');
      return;
    }
    try {
      const payload = serializeMap();
      const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
      downloadBlob(blob, safeFileName(model.worldName) + '.fantasymap.json');
      currentProject.exportedRevision = currentProject.revision;
      state.dirtySinceExport = false;
      updateDraftHint();
      if (state.panelView === 'archive') renderDrafts();
      toast('已发起工程文件下载，可用下载的存档继续编辑');
    } catch (error) {
      toast('工程文件下载失败 · ' + error.message);
    }
  }

  function safeFileName(value) {
    const name = (value || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').trim().replace(/[. ]+$/, '');
    return name || 'fantasy-map';
  }

  function downloadBlob(blob, filename) {
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.download = filename;
    a.href = url;
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function syncAnalysisControls() {
    if (!el.analysisSeg) return;
    const buttons = el.analysisSeg.querySelectorAll('button[data-layer]');
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].classList.toggle('active', buttons[i].dataset.layer === state.analysisLayer);
    }
    if (el.analysisOpacity) {
      el.analysisOpacity.disabled = state.analysisLayer === 'none';
      el.analysisOpacity.value = String(Math.round(state.analysisOpacity * 100));
    }
    if (el.analysisOpacityVal) el.analysisOpacityVal.textContent = Math.round(state.analysisOpacity * 100) + '%';
  }

  function archiveObject(value, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error(label + '格式不正确');
    }
    return value;
  }

  function archiveList(value, label) {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error(label + '必须是列表');
    return value;
  }

  function archiveNumber(value, min, max, label, fallback) {
    if (value === undefined && fallback !== undefined) return fallback;
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new Error(label + '超出有效范围');
    }
    return value;
  }

  function archiveInteger(value, min, max, label, fallback) {
    const number = archiveNumber(value, min, max, label, fallback);
    if (!Number.isInteger(number)) throw new Error(label + '必须是整数');
    return number;
  }

  function archiveName(value, fallback) {
    if (value === undefined) return fallback;
    if (typeof value !== 'string') throw new Error('地图名称或对象名称必须是文字');
    return value;
  }

  function archiveId(value, label) {
    if (value === undefined) return undefined;
    if (typeof value !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(value)) {
      throw new Error(label + '格式不正确');
    }
    return value;
  }

  function archiveBytes(value, size, label) {
    if (typeof value !== 'string' || value.length !== 4 * Math.ceil(size / 3)) {
      throw new Error(label + '尺寸不匹配');
    }
    let bytes;
    try {
      bytes = decodeBytes(value);
    } catch (err) {
      throw new Error(label + '编码无效');
    }
    if (bytes.length !== size) throw new Error(label + '尺寸不匹配');
    return bytes;
  }

  function archiveField(value, min, max, label) {
    const field = new Float32Array(archiveBytes(value, GW * GH * 4, label).buffer);
    if (!field.every(function (v) { return Number.isFinite(v) && v >= min && v <= max; })) {
      throw new Error(label + '含无效数值');
    }
    return field;
  }

  function archivePoint(point, label) {
    archiveObject(point, label);
    return {
      x: archiveNumber(point.x, 0, CW, label + '的横坐标'),
      y: archiveNumber(point.y, 0, CH, label + '的纵坐标')
    };
  }

  function savedObjectFlags(item) {
    return {
      id: item.id, hidden: item.hidden || undefined, locked: item.locked || undefined,
      notes: item.notes || undefined, tags: item.tags?.length ? item.tags : undefined,
      districtId: item.districtId, omitFromExport: item.omitFromExport || undefined, linear: item.linear || undefined
    };
  }

  function archiveObjectFlags(item, label) {
    const flags = {};
    if (item.id !== undefined) flags.id = archiveId(item.id, label + '标识');
    if (item.hidden === true) flags.hidden = true;
    if (item.locked === true) flags.locked = true;
    if (item.notes !== undefined) flags.notes = archiveNote(item.notes);
    if (item.tags !== undefined) flags.tags = archiveTags(item.tags);
    if (item.districtId !== undefined) flags.districtId = archiveId(item.districtId, '行政区标识');
    if (item.omitFromExport === true) flags.omitFromExport = true;
    if (item.linear === true) flags.linear = true;
    return flags;
  }

  function archiveNote(value) {
    if (typeof value !== 'string' || value.length > 2000) throw new Error('地点笔记格式不正确');
    return value;
  }

  function archiveTags(value) {
    if (!Array.isArray(value) || value.length > 12 || value.some((tag) => typeof tag !== 'string' || tag.length > 24)) {
      throw new Error('地点标签格式不正确');
    }
    return building.readTags(value);
  }

  function requiredId(value, label) {
    const id = archiveId(value, label);
    if (!id) throw new Error(label + '缺失');
    return id;
  }

  function archiveDistrict(entry) {
    const object = archiveObject(entry, '行政区');
    const rings = archiveList(object.rings, '行政边界').map((ring) => {
      const points = archiveList(ring, '行政边界节点').map((position) => archivePoint(position, '边界节点'));
      if (!building.validRing(points)) throw new Error('行政边界无效或自相交');
      return points;
    });
    if (!rings.length) throw new Error('行政区应包含有效边界');
    if (typeof object.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(object.color)) throw new Error('行政区颜色无效');
    return { ...archiveObjectFlags(object, '行政区'), id: requiredId(object.id, '行政区标识'),
      name: archiveName(object.name, '未命名行政区').slice(0, 24), color: object.color, rings };
  }

  function archiveParent(value, selfId) {
    if (value === undefined) return undefined;
    const entry = archiveObject(value, '母图关系');
    const projectId = requiredId(entry.projectId, '母图标识');
    if (projectId === selfId) throw new Error('子图需要单独的工程标识');
    const source = archiveObject(entry.bounds, '母图覆盖范围');
    const point = archivePoint(source, '母图选区');
    const width = archiveNumber(source.width, building.MIN_CROP_WIDTH, CW, '母图选区宽度');
    const height = archiveNumber(source.height, 1, CH, '母图选区高度');
    if (point.x + width > CW + 1e-7 || point.y + height > CH + 1e-7 ||
        Math.abs(width * CH / CW - height) > 1e-7) throw new Error('母图覆盖范围超出图幅或比例无效');
    const ids = new Set();
    const shared = archiveList(entry.shared, '继承对象').map((data) => {
      const link = archiveObject(data, '继承对象');
      if (!building.NOTE_KINDS.has(link.kind)) throw new Error('继承对象类型无效');
      const parentId = requiredId(link.parentId, '母图对象标识');
      const childId = requiredId(link.childId, '子图对象标识');
      if (ids.has(childId)) throw new Error('继承对象标识重复');
      ids.add(childId);
      const saved = archiveObject(link.baseline, '共享对象基线');
      const baseline = { notes: archiveNote(saved.notes ?? ''), tags: archiveTags(saved.tags ?? []) };
      if (link.kind !== 'river') {
        baseline.name = archiveName(saved.name, '');
        baseline.position = archivePoint(saved.position, '母图对象位置');
      }
      return { kind: link.kind, parentId, childId, baseline };
    });
    return { projectId, name: archiveName(entry.name, '母图'), bounds: { ...point, width, height }, shared };
  }

  function archiveRoad(entry) {
    const road = archivePath(entry, '道路', false, 3);
    if (entry.endpoints !== undefined) {
      const links = archiveObject(entry.endpoints, '道路端点');
      road.endpoints = {};
      for (const key of ['start', 'end']) {
        if (links[key] === undefined) continue;
        const link = archiveObject(links[key], '道路端点');
        if (!building.PLACE_KINDS.has(link.kind)) throw new Error('道路端点需要城邦或地标');
        road.endpoints[key] = { kind: link.kind, id: requiredId(link.id, '道路端点标识') };
      }
    }
    if (entry.crossing !== undefined) {
      if (!['bridge', 'ferry'].includes(entry.crossing)) throw new Error('跨水处理类型无效');
      road.crossing = entry.crossing;
    }
    return road;
  }

  function archiveReference(value) {
    if (value === undefined) return undefined;
    const ref = archiveObject(value, '参考图');
    const image = ref.image;
    if (typeof image !== 'string' || image.length > 10000000 || !image.startsWith(REFERENCE_PREFIX)) {
      throw new Error('参考图必须为内嵌 PNG');
    }
    const encoded = image.slice(REFERENCE_PREFIX.length);
    if (encoded.length < 60 || encoded.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
      throw new Error('参考图编码无效');
    }
    const bytes = decodeBytes(encoded.slice(0, 32));
    const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
        header.getUint32(12) !== 0x49484452) throw new Error('参考图 PNG 文件头无效');
    const width = archiveInteger(ref.width, 1, CW, '参考图宽度');
    const height = archiveInteger(ref.height, 1, CH, '参考图高度');
    if (header.getUint32(16) !== width || header.getUint32(20) !== height) throw new Error('参考图尺寸不匹配');
    const checked = { image, width, height, locked: ref.locked === true };
    for (const [key, [, min, max]] of Object.entries(REFERENCE_FIELDS)) {
      checked[key] = archiveNumber(ref[key], min, max, '参考图位置与显示参数');
    }
    return checked;
  }

  function archivePath(entry, label, derived, defaultWidth) {
    archiveObject(entry, label);
    const points = archiveList(entry.points, label + '的节点').map(function (p) {
      const position = archivePoint(p, label);
      if (derived) position.w = archiveNumber(p.w, 0.01, 10, label + '的节点宽度', 1);
      return position;
    });
    if (points.length < 2) throw new Error(label + '至少需要两个节点');
    const flags = archiveObjectFlags(entry, label);
    if (!derived) return { ...flags, points: points, width: archiveNumber(entry.width, 1, 8, label + '的宽度', defaultWidth) };
    const river = { ...flags, points: points, scale: archiveNumber(entry.scale, 0.4, 2.6, label + '的宽度系数', 1), derived: true };
    if (entry.outlet !== undefined || entry.startCell !== undefined || entry.endCell !== undefined) {
      if (!['ocean', 'lake', 'edge', 'confluence', 'endorheic', 'swamp'].includes(entry.outlet)) throw new Error('河段出口类型无效');
      river.startCell = archiveInteger(entry.startCell, 0, GW * GH - 1, '河段起点');
      river.endCell = archiveInteger(entry.endCell, 0, GW * GH - 1, '河段终点');
      if (river.startCell === river.endCell) throw new Error('河段起点与终点重合');
      river.outlet = entry.outlet;
    }
    return river;
  }

  function archiveView(value, terrainType) {
    const ui = value === undefined ? {} : archiveObject(value, '显示设置');
    const view = {
      style: Object.hasOwn(PALETTES, ui.style) ? ui.style : 'parchment',
      markerScheme: MARKER_SCHEME_KEYS.includes(ui.markerScheme) ? ui.markerScheme : 'b',
      layerPolicies: readLayerPolicies(ui.layerPolicies),
      output: workbench.outputSettings(ui.output),
      autoRivers: ui.autoRivers === true,
      climateBelt: worldEngine.CLIMATE_BELT_KEYS.includes(ui.climateBelt) ? ui.climateBelt : 'temperate',
      analysisLayer: ui.analysisLayer === 'elevation' || ui.analysisLayer === 'moisture' ? ui.analysisLayer : 'none',
      analysisOpacity: archiveNumber(ui.analysisOpacity, 0.3, 0.9, '分析图层透明度', 0.6),
      biomeShading: {
        elevRamp: archiveInteger(ui.biomeShading && ui.biomeShading.elevRamp, 0, 100, '海拔层次', DEFAULT_BIOME_SHADING.elevRamp),
        patch: archiveInteger(ui.biomeShading && ui.biomeShading.patch, 0, 100, '地貌斑驳', DEFAULT_BIOME_SHADING.patch),
        texture: archiveInteger(ui.biomeShading && ui.biomeShading.texture, 0, 100, '地貌纹理', DEFAULT_BIOME_SHADING.texture)
      },
      surfaceFamily: SURFACE_FAMILIES.some(function (item) { return item.id === ui.surfaceFamily; })
        ? ui.surfaceFamily : 'natural',
      surfaceOverrides: readSurfaceOverrides(ui.surfaceOverrides),
      brush: archiveNumber(ui.brush, 12, 72, '笔刷大小', 34),
      brushStrength: archiveNumber(ui.brushStrength, 0.2, 2, '笔刷强度', 1),
      brushHardness: archiveNumber(ui.brushHardness, 0, 1, '笔刷硬度', 0.5)
    };
    for (const key of Object.keys(DISPLAY_TOGGLES)) {
      const fallback = Object.hasOwn(DEFAULT_DISPLAY, key) ? DEFAULT_DISPLAY[key] : false;
      view[key] = ui[key] === undefined ? fallback : ui[key] === true;
    }
    if (ui.showScale === undefined) view.showScale = view.showCompass;
    const sliders = {};
    for (const [key, [min, max, fallback]] of Object.entries(GENERATION_SLIDERS)) {
      const number = typeof ui[key] === 'string' && ui[key].trim() ? Number(ui[key]) : ui[key];
      sliders[key] = archiveInteger(number, min, max, '生成参数 ' + key, fallback);
    }
    /* 旧存档写的是海平面 sea（高=淹得多），没有 land；换算成陆地比例并按新范围夹取。 */
    if (ui.land === undefined && ui.sea !== undefined) {
      const oldSea = typeof ui.sea === 'string' && ui.sea.trim() ? Number(ui.sea) : ui.sea;
      if (Number.isFinite(oldSea)) {
        sliders.land = archiveInteger(100 - archiveInteger(oldSea, 25, 78, '旧海平面', 52), 22, 75, '陆地比例', 48);
      }
    }
    return {
      view: view,
      sliders: sliders,
      terrain: TERRAIN_VALUES.includes(terrainType) ? terrainType : 'continents',
      biomeMode: ui.biomeMode === 'climate' || ui.biomeMode === 'ratio' ? ui.biomeMode : undefined
    };
  }

  function prepareMapData(data) {
    if (!data || data.format !== 'cartographer-map') throw new Error('不是有效的地图存档');
    const version = data.version === undefined ? 1 : data.version;
    if (![1, 2, 3, 4, 5, 6, 7, MAP_FORMAT_VERSION].includes(version)) throw new Error('此存档版本暂不受支持');
    const w = archiveObject(data.world, '世界数据');
    /* v7 起记录画布尺寸；v1–v6 没有这个字段，一律按小图（1600×1000）读 */
    applyMetrics(worldEngine.setCanvas(w.canvas), { resize: false });
    const n = GW * GH;
    const elev = archiveField(w.elev, -1, 1, '高程数据');
    const temp = archiveField(w.temp, 0, 1, '温度数据');
    const moist = archiveField(w.moist, 0, 1, '湿度数据');
    const oceanFlag = w.ocean === undefined ? new Uint8Array(n) : archiveBytes(w.ocean, n, '海洋标记');
    if (oceanFlag.some(function (value) { return value > 1; })) throw new Error('海洋标记含无效数据');
    const lakeEdges = w.lakeEdges === undefined ? undefined : archiveBytes(w.lakeEdges, n, '继承湖岸');
    if (lakeEdges?.some((value) => value > 1)) throw new Error('继承湖岸含无效数据');
    const forced = w.forced === undefined ? new Int8Array(n) : new Int8Array(archiveBytes(w.forced, n, '地貌覆盖'));
    if (forced.some(function (value) { return value < 0 || value >= FORCED_KEYS.length; })) {
      throw new Error('地貌覆盖含无效数据');
    }
    let glyphDensity = new Float32Array(n).fill(1);
    if (w.density !== undefined) {
      glyphDensity = version < 3
        ? decodeDensity(archiveBytes(w.density, n, '符号密度'))
        : archiveField(w.density, GLYPH_DENSITY_MIN, GLYPH_DENSITY_MAX, '符号密度');
    }
    const weightValues = w.biomeWeights === undefined ? {} : archiveObject(w.biomeWeights, '地貌权重');
    const weights = {};
    for (const key of Object.keys(DEFAULT_BIOME_WEIGHTS)) {
      const fallback = key === 'plateau' || (key === 'hill' && w.biomeWeights !== undefined)
        ? 0 : DEFAULT_BIOME_WEIGHTS[key];
      weights[key] = archiveNumber(weightValues[key], 0, 60, '地貌权重 ' + key, fallback);
    }
    const terrainType = w.terrainType === undefined ? 'continents' : w.terrainType;
    if (terrainType !== 'imported' && !TERRAIN_VALUES.includes(terrainType)) throw new Error('存档的大陆形态无法识别');
    const display = archiveView(data.ui, terrainType);
    const seed = archiveInteger(w.seed, 0, 0xffffffff, '世界种子', 0);
    let generation;
    if (w.recipe !== undefined) {
      if (typeof w.recipe !== 'string') throw new Error('生成配方格式不正确');
      generation = parseGenerationRecipe(recipeQuery(w.recipe));
      if (!generation || generation.seed !== seed || generation.terrainType !== terrainType) {
        throw new Error('生成配方与存档不匹配');
      }
    }
    const biomeMode = w.biomeMode ?? generation?.biomeMode ?? 'legacy';
    if (!['legacy', 'climate', 'ratio'].includes(biomeMode)) throw new Error('地貌分布模式无效');
    if (generation && biomeMode !== generation.biomeMode) throw new Error('生成配方的地貌分布与地图不匹配');
    const plateauMask = w.plateauMask === undefined ? new Uint8Array(n) : archiveBytes(w.plateauMask, n, '高原底图');
    if (plateauMask.some(function (value) { return value > 1; })) throw new Error('高原底图含无效数据');
    const ratioClasses = w.ratioClasses === undefined ? undefined : archiveBytes(w.ratioClasses, n, '地貌比例底图');
    if (ratioClasses?.some(function (value) { return value >= terrainEngine.KEYS.length; })) {
      throw new Error('地貌比例底图含无效数据');
    }
    if (w.riverSignature !== undefined && (typeof w.riverSignature !== 'string' || !/^[0-9a-f]{8}$/.test(w.riverSignature))) {
      throw new Error('河网地形标识无效');
    }

    const cities = archiveList(w.cities, '城邦').map(function (c) {
      const point = archivePoint(c, '城邦');
      return {
        ...point,
        ...archiveObjectFlags(c, '城邦'),
        cell: archiveInteger(c.cell, 0, n - 1, '城邦地格', cellIndexAt(point.x, point.y)),
        name: archiveName(c.name, '无名之地'),
        tier: archiveInteger(c.tier, 0, 2, '城邦等级', 0),
        coastal: c.coastal === true,
        locked: c.locked === true
      };
    });
    const icons = window.MARKER_SCHEMES?.a?.icons;
    const loadedMarkers = archiveList(w.markers, '地标').map(function (m) {
      const point = archivePoint(m, '地标');
      return {
        ...point,
        ...archiveObjectFlags(m, '地标'),
        name: archiveName(m.name, '地标'),
        type: icons && typeof m.type === 'string' && Object.hasOwn(icons, m.type) ? m.type : 'landmark',
        size: archiveNumber(m.size, 0.75, 2, '地标大小', 1)
      };
    });
    const riverNames = archiveList(w.riverNames, '河名记录').map(function (entry) {
      archiveObject(entry, '河名记录');
      return {
        sig: typeof entry.sig === 'string' ? entry.sig.slice(0, 40) : '',
        name: archiveName(entry.name, '')
      };
    }).filter(function (entry) { return entry.sig && entry.name; });
    const savedRivers = archiveList(w.rivers, '自动河流');
    const rivers = savedRivers.map(function (r) {
      const river = archivePath(r, '自动河流', true);
      const source = archiveObject(r, '自动河流');
      if (source.name !== undefined) river.name = archiveName(source.name, '');
      if (source.order !== undefined) river.order = archiveInteger(source.order, 1, 12, '河序');
      if (source.networkId !== undefined) river.networkId = archiveInteger(source.networkId, 0, 100000, '河网编号');
      if (source.outletType !== undefined) river.outletType = String(source.outletType).slice(0, 20);
      if (source.sourceKind !== undefined) river.sourceKind = String(source.sourceKind).slice(0, 20);
      if (source.cells !== undefined) {
        river.cells = archiveList(source.cells, '河段经过的地格').map((cell) => archiveInteger(cell, 0, n - 1, '河段地格'));
        river.outReach = archiveInteger(source.outReach, -1, savedRivers.length - 1, '下游河段', -1);
        river.outletCell = archiveInteger(source.outletCell, 0, n - 1, '河段出口', river.endCell);
        river.discharge = archiveNumber(source.discharge, 0, 1e8, '河流流量', 0);
        river.viaLake = source.viaLake === true;
      }
      return river;
    });
    const customRivers = archiveList(w.customRivers, '手绘河流').map(function (r) {
      return archivePath(r, '手绘河流', false, 2.4);
    });
    const roads = archiveList(w.roads, '道路').map(archiveRoad);
    const districts = archiveList(w.districts, '行政区').map(archiveDistrict);
    const districtIds = new Set(districts.map((district) => district.id));
    const objectIds = new Set();
    for (const item of [...cities, ...loadedMarkers, ...rivers, ...customRivers, ...roads, ...districts]) {
      if (item.id) {
        if (objectIds.has(item.id)) throw new Error('存档含重复对象标识');
        objectIds.add(item.id);
      }
      if (item.districtId && !districtIds.has(item.districtId)) throw new Error('地点行政归属不存在');
    }
    const projectId = archiveId(data.projectId, '工程标识');
    const regionIds = new Set();
    const regionParams = archiveList(w.regionParams, '区域').map(function (entry) {
      archiveObject(entry, '区域');
      if (!Object.hasOwn(REGION_PARAMS, entry.type)) throw new Error('存档的区域类型无法识别');
      const values = entry.params === undefined ? {} : archiveObject(entry.params, '区域参数');
      const params = {};
      for (const def of REGION_PARAMS[entry.type]) {
        params[def.key] = archiveNumber(values[def.key], def.min, def.max, def.label, 1);
      }
      const uid = archiveId(entry.uid, '区域标识');
      if (uid) {
        if (regionIds.has(uid)) throw new Error('存档含重复的区域标识');
        regionIds.add(uid);
      }
      return {
        uid: uid,
        cell: archiveInteger(entry.cell, 0, n - 1, '区域锚点'),
        type: entry.type,
        name: archiveName(entry.name, ''),
        params: params
      };
    });

    const defaults = defaultBiomeThresholds();
    let thresholds;
    if (w.biomeThresholds === undefined) {
      const mask = biomeMode === 'legacy'
        ? Uint8Array.from(forced, function (code) { return code === FORCED_TYPES.plateau ? 1 : 0; }) : plateauMask;
      thresholds = computeBiomeThresholds(elev, moist, weights, mask);
    } else {
      const saved = archiveObject(w.biomeThresholds, '地貌阈值');
      thresholds = {};
      for (const key of Object.keys(defaults)) {
        thresholds[key] = archiveNumber(saved[key], -1, 2, '地貌阈值 ' + key, defaults[key]);
      }
    }

    const loaded = {
      seed: seed,
      metrics: worldEngine.generationMetrics(worldEngine.currentMetrics(), generation?.generatorVersion ?? 0),
      worldName: archiveName(w.name, 'Unnamed') || 'Unnamed',
      terrainType: terrainType,
      generation: generation,
      elev: elev,
      temp: temp,
      moist: moist,
      dist: computeShoreDistance(elev),
      waterDist: computeWaterDistance(elev),
      rainfall: generation?.rainfall ?? display.sliders.rainfall / 100,
      oceanFlag: oceanFlag,
      lakeEdges,
      biomeWeights: weights,
      biomeMode: biomeMode,
      plateauMask: biomeMode === 'legacy' ? undefined : plateauMask,
      ratioClasses: ratioClasses,
      biomeThresholds: thresholds,
      scale: parseMapScale(w.scale),
      reference: archiveReference(w.reference),
      riverSignature: w.riverSignature,
      riverNames: riverNames,
      riverNetworks: [],
      forced: forced,
      glyphDensity: glyphDensity,
      cities: cities,
      rivers: rivers,
      customRivers: customRivers,
      roads: roads,
      districts,
      parent: archiveParent(w.parent, projectId)
    };
    deriveFeatures(loaded, regionParams);
    if (generation?.generatorVersion >= 11 && rivers.every((river) => river.cells?.length && Number.isInteger(river.outReach))) {
      loaded.riverNetworks = window.CartographerHydrology.groupConnectedRivers(rivers);
      for (const net of loaded.riverNetworks) {
        const stem = rivers[net.mainstem];
        net.name = stem.name || '';
        if (stem.name) stem.nameAnchor = net.nameAnchor;
      }
    }
    if ((generation?.generatorVersion ?? 0) >= 7) {
      /* v7+：盐湖标记与河谷距离场按存档地形重算，不依赖写盘的标记 */
      worldEngine.markSaltLakes(loaded);
      loaded.riverProximity = worldEngine.rasterizeRivers(loaded);
    }
    return { model: loaded, markers: loadedMarkers, display: display, projectId };
  }

  function applyMapData(data, options = {}) {
    const previous = worldEngine.currentMetrics();
    try {
      const candidate = prepareMapData(data);
      if (options.action && !confirmDiscard(options.action)) {
        applyMetrics(previous);
        return null;
      }
      return applyMapCandidate(candidate, options);
    } catch (error) {
      /* 校验失败要把画布尺寸回滚，否则后续所有格号换算都会错位 */
      applyMetrics(previous);
      throw error;
    }
  }

  function applyMapCandidate(candidate, options) {
    const loaded = candidate.model;
    const display = candidate.display;
    activateMap(loaded, candidate.markers, {
      projectId: options.openCopy ? createLocalId() : candidate.projectId,
      draft: options.draft,
      recoveredFrom: options.recoveredFrom
    });
    Object.assign(state, display.view, { seed: loaded.seed });
    if (!state.biomeShading) state.biomeShading = { ...DEFAULT_BIOME_SHADING };
    if (!state.surfaceOverrides) state.surfaceOverrides = {};
    syncBiomeShading();
    syncSurfaceFamily();
    syncSurfaceTonePanel();
    updateSeedInput();

    el.name.value = loaded.worldName;
    el.terrain.value = display.terrain;
    el.biomeMode.value = display.biomeMode || (loaded.biomeMode === 'climate' ? 'climate' : 'ratio');
    for (const [key, value] of Object.entries(display.sliders)) {
      /* 旧存档同时带 sea 与换算出的 land；只让 land 写回滑块，避免覆盖。 */
      if (key === 'sea' && display.sliders.land !== undefined) continue;
      const control = key === 'land' ? el.sea : el[key];
      if (control) control.value = String(value);
    }
    const bw = loaded.biomeWeights;
    el.wMountain.value = bw.mountain;
    el.wHill.value = bw.hill;
    el.wPlateau.value = bw.plateau;
    el.wForest.value = bw.forest;
    el.wGrass.value = bw.grass;
    el.wDesert.value = bw.desert;
    el.wSwamp.value = bw.swamp;
    syncSliderLabels();
    if (el.climateBelt) el.climateBelt.value = state.climateBelt || 'temperate';
    for (const [key, control] of Object.entries(DISPLAY_TOGGLES)) el[control].checked = state[key];
    if (el.layerPreset) el.layerPreset.value = 'custom';
    el.autoRivers.checked = state.autoRivers;
    syncAnalysisControls();
    el.brushSlider.value = state.brush;
    el.brushVal.textContent = state.brush;
    el.brushStrength.value = Math.round(state.brushStrength * 100);
    el.brushStrengthVal.textContent = Math.round(state.brushStrength * 100) + '%';
    el.brushHardness.value = Math.round(state.brushHardness * 100);
    el.brushHardnessVal.textContent = Math.round(state.brushHardness * 100) + '%';
    syncBrushDock();
    Array.prototype.forEach.call(el.styleSeg.children, function (b) {
      b.classList.toggle('active', b.dataset.style === state.style);
    });
    syncMarkerSchemeControls();
    syncLayerPolicies();
    syncReferenceControls();
    syncOutputControls();

    render();
    state.lastParams = paramsSignature();
    state.paramsDirty = false;
    updateGenerateHint();
    return loaded;
  }

  function loadMapFile(file) {
    if (!file) return;
    const request = beginMapRequest();
    const reader = new FileReader();
    reader.onload = function () {
      try {
        if (!isCurrentMapRequest(request)) return;
        const data = JSON.parse(String(reader.result));
        const loaded = applyMapData(data, { action: '载入其他存档' });
        if (!loaded) return;
        scheduleAutosave();
        toast('已载入地图存档「' + loaded.worldName + '」');
      } catch (err) {
        console.error(err);
        toast('存档载入失败：' + err.message);
      } finally {
        finishMapRequest(request);
      }
    };
    reader.onerror = function () {
      if (isCurrentMapRequest(request)) toast('无法读取存档文件');
      finishMapRequest(request);
    };
    reader.readAsText(file);
  }

  el.saveMapBtn.addEventListener('click', saveMapFile);
  el.copyProjectBtn.addEventListener('click', function () {
    if (!model || savingLinked || activePointerId !== null) return;
    const request = beginMapRequest();
    try {
      const data = serializeMap();
      data.world.name += ' · 副本';
      const candidate = prepareMapData(data);
      applyMapCandidate(candidate, { openCopy: true });
      markChanged();
      scheduleAutosave();
      toast('已打开独立工程副本');
    } catch (error) {
      toast('创建工程副本失败 · ' + error.message);
    } finally {
      finishMapRequest(request);
    }
  });
  el.loadMapBtn.addEventListener('click', function () {
    el.mapFileInput.click();
  });
  el.mapFileInput.addEventListener('change', function (evt) {
    const file = evt.target.files && evt.target.files[0];
    if (file) loadMapFile(file);
    evt.target.value = '';
  });

  function confirmDiscard(actionText) {
    if (!model || !state.dirtySinceExport) return true;
    return window.confirm('当前地图有尚未备份的改动。' + actionText +
      '会打开另一份工程。当前改动将尝试保存为自动草稿，确定继续？');
  }

  /* ---------- 本地地图库 ---------- */
  function makeThumbnail() {
    return fullMapOverview()?.toDataURL('image/jpeg', 0.62) || '';
  }

  function saveToLibrary() {
    if (!model) return;
    if (activePointerId !== null) {
      toast('完成当前笔画或拖动后即可存入浏览器');
      return;
    }
    const project = currentProject;
    const revision = project.revision;
    const suggested = model.worldName || '未命名地图';
    const name = el.libraryName.value.trim() || suggested;
    const record = {
      id: 'lib_' + Date.now() + '_' + Math.floor(Math.random() * 1e6),
      savedAt: Date.now(),
      name: name,
      thumbnail: makeThumbnail(),
      payload: serializeMap()
    };
    dbPutRecord(record).then(function () {
      clearSessionBackup(project, revision);
      if (project === currentProject && revision === project.revision) {
        state.dirtySinceExport = false;
        state.unsavedEdits = false;
        el.libraryName.value = '';
        updateDraftHint();
      }
      renderLibrary();
      renderDrafts();
      toast('已保存到本地地图库「' + name + '」');
    }).catch(function (err) {
      console.error(err);
      toast('保存到地图库失败：' + err.message);
    });
  }

  function renderLibrary() {
    if (!el.libraryList) return;
    dbGetAllMeta().then(function (items) {
      el.libraryList.textContent = '';
      if (!items.length) {
        const empty = document.createElement('p');
        empty.className = 'library-empty';
        empty.textContent = '还没有本地存档';
        el.libraryList.appendChild(empty);
        return;
      }
      items.forEach(function (item) {
        const row = document.createElement('div');
        row.className = 'library-item';
        const thumb = document.createElement('div');
        thumb.className = 'library-thumb';
        if (item.thumbnail) thumb.style.backgroundImage = 'url("' + item.thumbnail + '")';
        else thumb.textContent = '图';
        const info = document.createElement('div');
        info.className = 'library-info';
        const title = document.createElement('b');
        title.textContent = item.name || '未命名地图';
        const time = document.createElement('span');
        time.textContent = new Date(item.savedAt || 0).toLocaleString();
        info.appendChild(title);
        info.appendChild(time);
        const actions = document.createElement('div');
        actions.className = 'library-actions';
        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = 'btn subtle small';
        loadBtn.textContent = '载入';
        loadBtn.addEventListener('click', function () { loadLibraryItem(item.id); });
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn subtle small danger';
        delBtn.textContent = '删除';
        delBtn.addEventListener('click', function () { deleteLibraryItem(item.id, item.name); });
        actions.appendChild(loadBtn);
        actions.appendChild(delBtn);
        row.appendChild(thumb);
        row.appendChild(info);
        row.appendChild(actions);
        el.libraryList.appendChild(row);
      });
    }).catch(function (err) {
      console.error(err);
      el.libraryList.textContent = '';
      const p = document.createElement('p');
      p.className = 'library-empty';
      p.textContent = '地图库读取失败：' + err.message;
      el.libraryList.appendChild(p);
    });
  }

  function loadLibraryItem(id) {
    const request = beginMapRequest();
    dbGetRecord(id).then(function (record) {
      if (!isCurrentMapRequest(request)) return;
      if (!record || !record.payload) {
        toast('本地存档已不存在');
        renderLibrary();
        return;
      }
      const loaded = applyMapData(record.payload, { action: '载入本地地图', openCopy: true });
      if (!loaded) return;
      scheduleAutosave();
      toast('已载入本地地图「' + loaded.worldName + '」');
    }).catch(function (err) {
      console.error(err);
      if (isCurrentMapRequest(request)) toast('本地地图读取失败：' + err.message);
    }).finally(function () {
      finishMapRequest(request);
    });
  }

  function deleteLibraryItem(id, name) {
    if (!window.confirm('确定删除本地地图「' + (name || '未命名') + '」？此操作无法撤销。')) return;
    dbDeleteRecord(id).then(function () {
      renderLibrary();
      toast('已删除本地地图');
    }).catch(function (err) {
      toast('删除失败：' + err.message);
    });
  }

  el.saveLibraryBtn.addEventListener('click', saveToLibrary);

  function openDraft(item, record, action) {
    if (!record?.payload || record.token !== item.token || record.savedAt !== item.savedAt) {
      throw new Error('草稿已更新，请重新选择');
    }
    const replacingPendingRevision = currentProject && record.projectId === currentProject.id &&
      currentProject.revision !== currentProject.savedRevision;
    const resume = item.kind === 'latest' && !replacingPendingRevision;
    const loaded = applyMapData(record.payload, {
      action: action,
      draft: resume ? record : undefined,
      openCopy: !resume,
      recoveredFrom: item.kind === 'session' ? { id: item.id, token: item.token } : undefined
    });
    if (!loaded) return false;
    state.dirtySinceExport = true;
    if (!resume) scheduleAutosave();
    toast(resume ? '已恢复自动草稿「' + loaded.worldName + '」' : '已将草稿恢复为独立地图「' + loaded.worldName + '」');
    return true;
  }

  function restoreDraft() {
    const item = draftItems.find(function (entry) { return entry.id === el.draftSelect.value; });
    if (!item) return;
    const request = beginMapRequest();
    const read = item.kind === 'session' ? Promise.resolve(sessionDrafts.get(item.id)) : drafts.read(item.id);
    return read.then(function (record) {
      if (isCurrentMapRequest(request)) openDraft(item, record, '恢复草稿');
    }).catch(function (err) {
      if (isCurrentMapRequest(request)) toast('草稿恢复失败：' + err.message);
      renderDrafts();
    }).finally(function () {
      finishMapRequest(request);
    });
  }

  function clearDraft() {
    const item = draftItems.find(function (entry) { return entry.id === el.draftSelect.value; });
    if (!item || !window.confirm('确定清除「' + draftOptionText(item) + '」？')) return;
    let removal;
    if (item.kind === 'session') {
      const current = sessionDrafts.get(item.id);
      removal = Promise.resolve(current?.token === item.token && sessionDrafts.delete(item.id));
    } else if (item.kind === 'legacy') {
      removal = dbDeleteRecord(item.id, item.savedAt);
    } else {
      removal = drafts.remove(item);
    }
    removal.then(function (removed) {
      if (removed && item.kind === 'latest' && item.token === currentProject?.token) {
        currentProject.token = null;
        state.draftSavedAt = 0;
        if (state.dirtySinceExport) state.unsavedEdits = true;
        updateDraftHint();
      }
      toast(removed ? '已清除选中的草稿' : '草稿已更新，请重新选择');
      renderDrafts();
    }).catch(function (err) {
      toast('清除草稿失败：' + err.message);
    });
  }

  el.restoreDraftBtn.addEventListener('click', restoreDraft);
  el.clearDraftBtn.addEventListener('click', clearDraft);

  window.addEventListener('beforeunload', function (e) {
    if (state.unsavedEdits || autosaveTimer || pendingDraftWrites || sessionDrafts.size) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });

  /* ================================================================
   * 地图编辑
   * ================================================================ */
  const octx = document.getElementById('overlay').getContext('2d');
  let selection = null;
  let stroke = null;
  let strokeAnchor = 0;
  let drag = null;
  let activePointerId = null;
  let pendingPlacement = null;
  let moveTarget = null;
  let panning = null;
  let spaceDown = false;
  const touchPoints = new Map();
  let pinch = null;
  let usingGesture = false;
  const undoStack = [];
  const redoStack = [];
  const paintLast = { x: 0, y: 0 };
  const EDITABLE_FIELDS = ['elev', 'temp', 'moist', 'forced', 'glyphDensity', 'oceanFlag'];

  const TOOL_COLOR = {
    raise: 'rgba(150, 112, 62, 0.16)',
    hill: 'rgba(170, 168, 106, 0.18)',
    plateau: 'rgba(186, 172, 154, 0.22)',
    dense: 'rgba(212, 186, 122, 0.18)',
    sparse: 'rgba(140, 150, 156, 0.16)',
    island: 'rgba(116, 148, 84, 0.18)',
    land: 'rgba(122, 148, 92, 0.18)',
    water: 'rgba(58, 110, 128, 0.18)',
    lake: 'rgba(52, 104, 126, 0.18)',
    forest: 'rgba(70, 128, 78, 0.16)',
    desert: 'rgba(206, 176, 112, 0.18)',
    swamp: 'rgba(72, 104, 86, 0.18)',
    grass: 'rgba(146, 158, 96, 0.16)',
    smooth: 'rgba(140, 126, 104, 0.16)',
    flatten: 'rgba(108, 116, 132, 0.16)',
    region: 'rgba(196, 164, 104, 0.16)'
  };

  function toast(msg) {
    el.inspect.textContent = msg;
    if (el.actionStatus.textContent !== msg) el.actionStatus.textContent = msg;
  }

  function refreshDerived(regionSettings) {
    if (!model) return 0;
    model.dist = computeShoreDistance(model.elev);
    const merges = deriveFeatures(model, regionSettings);
    if (selection) {
      if (selection.kind === 'region') {
        const rid = model.cellRegion ? model.cellRegion[selection.cell] : -1;
        if (rid >= 0) {
          selection.obj = model.regions[rid];
          syncSelectionCard();
        } else {
          clearSelection();
        }
      } else if (selection.kind === 'city' || selection.kind === 'road') {
        syncSelectionCard();
      }
    }
    updateMeta();
    return merges;
  }

  function nextTownName(tier) {
    const used = new Set(model.cities.map(function (c) { return c.name; }));
    return makeTownName(mulberry32((Math.random() * 0xFFFFFFFF) >>> 0), used, tier);
  }

  function nextLandmarkName() {
    const used = new Set(markers.map(function (m) { return m.name; }));
    return makeLandmarkName(mulberry32((Math.random() * 0xFFFFFFFF) >>> 0), used);
  }

  function displayNameOf(obj, kind) {
    const name = obj && typeof obj.name === 'string' ? obj.name.trim() : '';
    if (name) return name;
    return kind === 'city' ? '未命名城邦' : '未命名地标';
  }

  function pointSegmentDistance(px, py, ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    const cx = ax + dx * t;
    const cy = ay + dy * t;
    return Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
  }

  const layerChecks = new Map();

  function readLayerPolicies(value) {
    const policies = {};
    for (const kind of Object.keys(workbench.layers)) {
      const rule = value?.[kind];
      if (rule?.pickable === false || rule?.locked === true) {
        policies[kind] = { pickable: rule.pickable !== false, locked: rule.locked === true };
      }
    }
    return policies;
  }

  function canEditObject(kind, item) {
    return workbench.visible(state, kind, item) && !state.layerPolicies[kind]?.locked && !item?.locked;
  }

  function syncLayerPolicies() {
    for (const [kind, layer] of Object.entries(workbench.layers)) {
      if (!layerChecks.has(kind)) {
        const row = document.createElement('div');
        row.className = 'layer-policy';
        const name = document.createElement('span');
        name.textContent = layer.label;
        row.appendChild(name);
        const inputs = {};
        for (const [key, text] of [['pickable', '可选取'], ['locked', '锁定']]) {
          const label = document.createElement('label');
          const checkbox = document.createElement('input');
          checkbox.type = 'checkbox';
          checkbox.dataset.layer = kind;
          checkbox.dataset.policy = key;
          checkbox.setAttribute('aria-label', layer.label + ' · ' + text);
          label.appendChild(checkbox);
          label.appendChild(document.createTextNode(text));
          row.appendChild(label);
          inputs[key] = checkbox;
          checkbox.addEventListener('change', function () {
            const next = { ...state.layerPolicies, [kind]: { ...state.layerPolicies[kind], [key]: checkbox.checked } };
            state.layerPolicies = readLayerPolicies(next);
            renderDisplayChange();
          });
        }
        el.layerPolicies.appendChild(row);
        layerChecks.set(kind, inputs);
      }
      const inputs = layerChecks.get(kind);
      const policy = state.layerPolicies[kind];
      inputs.pickable.checked = policy?.pickable !== false;
      inputs.locked.checked = policy?.locked === true;
    }
  }

  function canPickObject(kind, item) {
    return workbench.visible(state, kind, item) && state.layerPolicies[kind]?.pickable !== false;
  }

  function markerSize(view, marker) {
    const scheme = window.MARKER_SCHEMES[view.markerScheme] || window.MARKER_SCHEMES.atlas;
    return (scheme.size || 22) * (view.viewScale >= 1.6 ? 1 : 0.85) * clamp(Number(marker.size) || 1, 0.75, 2);
  }

  function hitTest(px, py, kinds) {
    if (!model) return null;
    const allow = function (kind) { return !kinds || kinds.includes(kind); };
    const padding = screenLine(6);
    let best = null;
    let bestDistance = Infinity;

    for (const [kind, items] of [['city', model.cities], ['marker', markers]]) {
      if (!allow(kind)) continue;
      for (const item of items) {
        if (!canPickObject(kind, item)) continue;
        const distance = Math.hypot(item.x - px, item.y - py);
        const radius = kind === 'city' ? 10 : markerSize(state, item) / 2;
        if (distance <= radius + padding && distance < bestDistance) {
          best = { kind: kind, obj: item };
          bestDistance = distance;
        }
      }
    }

    for (const [kind, items] of [['river', model.rivers], ['river', model.customRivers], ['road', model.roads]]) {
      if (!allow(kind)) continue;
      for (const item of items) {
        if (!canPickObject(kind, item)) continue;
        const points = workbench.pathPoints(item);
        const reach = padding + (item.width || 4) / 2;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1];
          const b = points[i];
          if (px < Math.min(a.x, b.x) - reach || px > Math.max(a.x, b.x) + reach ||
              py < Math.min(a.y, b.y) - reach || py > Math.max(a.y, b.y) + reach) continue;
          const distance = pointSegmentDistance(px, py, a.x, a.y, b.x, b.y);
          if (distance <= reach && distance < bestDistance) {
            best = { kind: kind, obj: item };
            bestDistance = distance;
          }
        }
      }
    }

    if (!best && allow('district') && canPickObject('district')) {
      const district = building.districtAt(model.districts.filter((item) => canPickObject('district', item)), { x: px, y: py });
      if (district) best = { kind: 'district', obj: district };
    }
    if (!best && allow('region') && canPickObject('region') && model.cellRegion) {
      const cell = cellIndexAt(px, py);
      const index = model.cellRegion[cell];
      if (index >= 0) best = { kind: 'region', obj: model.regions[index], cell: cell };
    }
    return best;
  }

  let objectLimit = 40;
  let objectRows = [];

  function objectEntries() {
    if (!model) return [];
    const groups = [
      ['city', model.cities], ['marker', markers], ['region', model.regions.filter((r) => r.name)],
      ['district', model.districts], ['road', model.roads], ['river', model.customRivers], ['river', model.rivers]
    ];
    const items = [];
    for (const [kind, list] of groups) {
      for (let i = 0; i < list.length; i++) {
        const obj = list[i];
        let name = obj.name;
        if (!name) {
          if (kind === 'river') name = (obj.derived ? '自动河段 ' : '手绘河流 ') + (i + 1);
          else if (kind === 'road') name = '道路 ' + (i + 1);
          else name = displayNameOf(obj, kind);
        }
        items.push({ kind, obj, name, cell: kind === 'region' ? obj.cells[0] : obj.cell });
      }
    }
    return items;
  }

  function centerMapPoint(point, zoom = state.viewScale) {
    anchorView(point, viewportWidth / 2, viewportHeight / 2, zoom);
  }

  function locateObject(entry) {
    setTool('select');
    const item = entry.obj;
    const point = entry.kind === 'region' ? regionLabelPoint(item) : entry.kind === 'district' ? districtPoint(item) :
      item.points ? item.points[Math.floor(item.points.length / 2)] : item;
    centerMapPoint(point, Math.max(1.5, state.viewScale));
    selectObject(entry.kind, item, entry.cell);
    toast('已定位' + entry.name);
  }

  function renderObjectList() {
    if (!el.objectBrowser.open || state.panelView !== 'edit') return;
    const query = el.objectQuery.value.toLocaleLowerCase().trim().split(/\s+/);
    const entries = objectEntries().filter(function ({ name, kind, obj }) {
      const text = [name, workbench.layers[kind].label, obj.notes, ...(obj.tags || [])].join(' ').toLocaleLowerCase();
      return (el.objectKind.value === 'all' || kind === el.objectKind.value) &&
        query.every((word) => text.includes(word));
    });
    const remaining = entries.length - objectLimit;
    const rows = entries.slice(0, objectLimit).map(function (entry) {
      const hidden = !workbench.visible(state, entry.kind, entry.obj);
      const locked = entry.obj.locked || state.layerPolicies[entry.kind]?.locked;
      const status = hidden ? '隐藏' : locked ? '锁定' : '';
      return { ...entry, status };
    });
    el.moreObjectsBtn.hidden = remaining <= 0;
    el.moreObjectsBtn.textContent = '显示更多（还有 ' + Math.max(0, remaining) + ' 个）';
    if (rows.length && rows.length === objectRows.length && rows.every(function (row, i) {
      return row.obj === objectRows[i].obj && row.name === objectRows[i].name && row.status === objectRows[i].status;
    })) return;
    objectRows = rows;
    const children = rows.map(function (entry) {
      const row = document.createElement('div');
      row.className = 'object-row';
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = entry.name;
      button.title = '定位' + entry.name;
      button.addEventListener('click', function () { locateObject(entry); });
      row.appendChild(button);
      if (entry.status) {
        const status = document.createElement('span');
        status.className = 'object-state';
        status.textContent = entry.status;
        row.appendChild(status);
      }
      return row;
    });
    if (!children.length) {
      const empty = document.createElement('p');
      empty.className = 'hint-line';
      empty.textContent = '没有匹配的地图对象';
      children.push(empty);
    }
    el.objectList.replaceChildren(...children);
  }

  el.objectBrowser.addEventListener('toggle', renderObjectList);
  el.objectQuery.addEventListener('input', function () { objectLimit = 40; renderObjectList(); });
  el.objectKind.addEventListener('change', function () { objectLimit = 40; renderObjectList(); });
  el.moreObjectsBtn.addEventListener('click', function () { objectLimit += 40; renderObjectList(); });

  function listFor(kind) {
    if (kind === 'city') return model.cities;
    if (kind === 'river') return model.customRivers;
    if (kind === 'road') return model.roads;
    if (kind === 'district') return model.districts;
    return markers;
  }

  function findObject(project, landmarks, kind, id) {
    if (!id) return undefined;
    const match = (item) => item.id === id;
    if (kind === 'river') return project.rivers.find(match) || project.customRivers.find(match);
    const items = {
      city: project.cities, marker: landmarks, road: project.roads, district: project.districts
    }[kind];
    return items?.find(match);
  }

  function riverArrayOf(rv) {
    if (model.rivers && model.rivers.indexOf(rv) >= 0) {
      return { list: model.rivers, target: 'derived' };
    }
    return { list: model.customRivers, target: 'custom' };
  }

  /* --- 历史记录 --- */
  function updateHistoryButtons() {
    el.undoBtn.disabled = undoStack.length === 0;
    el.redoBtn.disabled = redoStack.length === 0;
  }

  function pushEdit(cmd) {
    if (cmd.item) cmd.itemId = cmd.item.id;
    undoStack.push(cmd);
    if (undoStack.length > 40) undoStack.shift();
    redoStack.length = 0;
    updateHistoryButtons();
    markChanged();
    scheduleAutosave();
  }

  function fieldValuesAt(cell) {
    return EDITABLE_FIELDS.map(function (key) { return model[key][cell]; });
  }

  function applyFieldValues(cell, values, offset = 0) {
    for (let i = 0; i < EDITABLE_FIELDS.length; i++) {
      model[EDITABLE_FIELDS[i]][cell] = values[offset + i];
    }
  }

  function riverState() {
    return { networks: model.riverNetworks, names: model.riverNames, density: model.riverDensity };
  }

  function restoreRiverState(state) {
    if (!state) return;
    model.riverNetworks = state.networks;
    model.riverNames = state.names;
    model.riverDensity = state.density;
    model.riverProximity = worldEngine.rasterizeRivers(model);
  }

  function applyEdit(cmd, reverse) {
    if (cmd.type === 'patchTerrain') {
      const data = reverse ? cmd.before : cmd.after;
      const rect = cmd.rect;
      for (let y = 0; y < rect.h; y++) {
        for (let x = 0; x < rect.w; x++) {
          model.elev[(rect.y + y) * GW + rect.x + x] = data[y * rect.w + x];
        }
      }
      if (cmd.cityMoves) {
        for (const move of cmd.cityMoves) {
          const p = reverse ? move.before : move.after;
          move.city.x = p.x;
          move.city.y = p.y;
          updateCitySite(model, move.city);
        }
      }
      model.rivers = (reverse ? cmd.riverBefore : cmd.riverAfter).slice();
      if (cmd.customBefore) model.customRivers = reverse ? cmd.customBefore : cmd.customAfter;
      model.riverSignature = reverse ? cmd.signatureBefore : cmd.signatureAfter;
      restoreRiverState(reverse ? cmd.beforeRiverState : cmd.afterRiverState);
      refreshDerived(getRegionSettings(model.regions));
      if (selection) syncSelectionCard();
      render();
      return;
    }
    if (cmd.type === 'variantReroll') {
      const snapshot = reverse ? cmd.before : cmd.after;
      if (reverse && cmd.created && cmd.created.length) {
        model.cities = model.cities.filter(function (city) { return cmd.created.indexOf(city) < 0; });
      } else if (!reverse && cmd.created?.length) {
        model.cities.push(...cmd.created.filter((city) => !model.cities.includes(city)));
      }
      model.temp.set(snapshot.temp);
      model.moist.set(snapshot.moist);
      model.rivers = snapshot.rivers.slice();
      if (snapshot.customRivers) model.customRivers = snapshot.customRivers;
      model.riverSignature = snapshot.signature;
      restoreRiverState(snapshot.riverState);
      const limit = Math.min(cmd.cities.length, snapshot.cityXY.length);
      for (let i = 0; i < limit; i++) {
        const city = cmd.cities[i];
        const p = snapshot.cityXY[i];
        if (!city || !p) continue;
        city.x = p.x;
        city.y = p.y;
        updateCitySite(model, city);
      }
      refreshDerived(getRegionSettings(model.regions));
      if (selection) syncSelectionCard();
      render();
      return;
    }
    if (cmd.type === 'objectPatch') {
      const patch = reverse ? cmd.before : cmd.after;
      for (const key of Object.keys(patch)) cmd.obj[key] = patch[key];
      if (selection) syncSelectionCard();
      render();
      return;
    }
    if (cmd.type === 'batchNames') {
      for (const entry of cmd.items) {
        const item = findObject(model, markers, entry.kind, entry.id) || entry.item;
        if (item) item.name = reverse ? entry.before : entry.after;
      }
      if (selection) syncSelectionCard();
      render();
      return;
    }
    if (cmd.type === 'roadsBatch') {
      model.roads = (reverse ? cmd.before : cmd.after).slice();
      if (selection && selection.kind === 'road' && model.roads.indexOf(selection.obj) < 0) clearSelection();
      render();
      return;
    }
    if (cmd.type === 'objectFields') {
      const item = findObject(model, markers, cmd.kind, cmd.itemId);
      if (item) {
        Object.assign(item, reverse ? cmd.before : cmd.after);
        if (selection?.obj === item) syncSelectionCard();
        render();
      }
      return;
    }
    if (cmd.type === 'reference') {
      model.reference = reverse ? cmd.before : cmd.after;
      state.showReference = reverse ? cmd.beforeVisible : cmd.afterVisible;
      hydrateReference(model.reference);
      syncReferenceControls();
      syncOutputControls();
      render();
      return;
    }
    if (cmd.type === 'mapScale') {
      model.scale = reverse ? cmd.before : cmd.after;
      syncMapScaleInputs();
      if (selection && ['city', 'river', 'road'].includes(selection.kind)) syncSelectionCard();
      render();
      return;
    }
    if (cmd.type === 'fields') {
      const values = reverse ? cmd.before : cmd.after;
      for (let i = 0; i < cmd.idx.length; i++) {
        applyFieldValues(cmd.idx[i], values, i * EDITABLE_FIELDS.length);
      }
      refreshDerived(reverse ? cmd.beforeRegions : cmd.afterRegions);
      render();
      return;
    }
    if (cmd.type === 'regionParam' || cmd.type === 'regionName') {
      const region = model.regions.find(function (item) { return item.uid === cmd.uid; });
      if (region) {
        const value = reverse ? cmd.from : cmd.to;
        if (cmd.type === 'regionParam') {
          region.params[cmd.key] = value;
          viewportTerrain = null;
          buildFeatureGlyphs(model);
        } else {
          region.name = value;
        }
        render();
        if (selection?.obj === region) syncSelectionCard();
      }
      return;
    }
    if (cmd.type === 'markersClear') {
      markers.length = 0;
      for (const marker of reverse ? cmd.before : cmd.after) markers.push(marker);
      if (selection?.kind === 'marker' && !markers.includes(selection.obj)) clearSelection();
      render();
      return;
    }
    if (cmd.type === 'cityReroll') {
      for (let i = 0; i < cmd.items.length; i++) {
        const it = cmd.items[i];
        const p = reverse ? it.from : it.to;
        it.city.x = p.x;
        it.city.y = p.y;
        updateCitySite(model, it.city);
      }
      if (selection?.kind === 'city') syncSelectionCard();
      render();
      return;
    }
    if (cmd.type === 'riversReplace') {
      model.rivers = (reverse ? cmd.before : cmd.after).slice();
      if (cmd.beforeCustom) model.customRivers = (reverse ? cmd.beforeCustom : cmd.afterCustom).slice();
      model.riverSignature = reverse ? cmd.beforeSignature : cmd.afterSignature;
      restoreRiverState(reverse ? cmd.beforeRiverState : cmd.afterRiverState);
      if (selection && selection.kind === 'river' &&
        model.rivers.indexOf(selection.obj) < 0 &&
        model.customRivers.indexOf(selection.obj) < 0) {
        clearSelection();
      }
      if (selection?.kind === 'city') syncSelectionCard();
      render();
      return;
    }
    let list;
    if (cmd.kind === 'river') {
      list = cmd.target === 'derived' ? model.rivers : model.customRivers;
    } else {
      list = listFor(cmd.kind);
    }
    if (cmd.type === 'add') {
      if (reverse) {
        const at = list.indexOf(cmd.item);
        if (at >= 0) list.splice(at, 1);
        if (selection && selection.obj === cmd.item) clearSelection();
      } else if (list.indexOf(cmd.item) < 0) {
        list.splice(Math.min(cmd.index, list.length), 0, cmd.item);
      }
    } else if (cmd.type === 'remove') {
      for (const place of cmd.members || []) place.districtId = reverse ? cmd.item.id : undefined;
      if (reverse) {
        list.splice(Math.min(cmd.index, list.length), 0, cmd.item);
      } else {
        const at = list.indexOf(cmd.item);
        if (at >= 0) list.splice(at, 1);
        if (selection && selection.obj === cmd.item) clearSelection();
      }
    } else if (cmd.type === 'move') {
      const p = reverse ? cmd.from : cmd.to;
      const item = findObject(model, markers, cmd.kind, cmd.itemId) || cmd.item;
      item.x = p.x;
      item.y = p.y;
      if (cmd.kind === 'city') updateCitySite(model, item);
    } else if (cmd.type === 'prop') {
      const item = findObject(model, markers, cmd.kind, cmd.itemId) || cmd.item;
      item[cmd.key] = reverse ? cmd.from : cmd.to;
      if (selection?.obj === item) syncSelectionCard();
    }
    if (selection?.kind === 'city' && (cmd.kind === 'city' || cmd.kind === 'river')) syncSelectionCard();
    if (selection?.kind === 'road' && building.PLACE_KINDS.has(cmd.kind)) syncSelectionCard();
    render();
  }

  function undo() {
    if (!undoStack.length) return;
    const cmd = undoStack.pop();
    applyEdit(cmd, true);
    redoStack.push(cmd);
    updateHistoryButtons();
    markChanged();
    scheduleAutosave();
  }

  function redo() {
    if (!redoStack.length) return;
    const cmd = redoStack.pop();
    applyEdit(cmd, false);
    undoStack.push(cmd);
    updateHistoryButtons();
    markChanged();
    scheduleAutosave();
  }

  /* --- 选区 --- */
  let glyphTimer = 0;

  function scheduleGlyphRefresh() {
    if (glyphTimer) return;
    const target = model;
    glyphTimer = setTimeout(function () {
      glyphTimer = 0;
      if (model !== target || !model) return;
      viewportTerrain = null;
      buildFeatureGlyphs(model);
      render();
    }, 130);
  }

  function buildParamSliders(container, defs, params, region) {
    container.textContent = '';
    const anchor = selection?.cell;
    for (let d = 0; d < defs.length; d++) {
      const def = defs[d];
      const row = document.createElement('label');
      row.className = 'sel-slider';
      const span = document.createElement('span');
      span.textContent = def.label;
      const em = document.createElement('em');
      em.textContent = Number(params[def.key]).toFixed(2);
      const input = document.createElement('input');
      input.type = 'range';
      input.min = def.min;
      input.max = def.max;
      input.step = def.step;
      input.value = params[def.key];
      input.disabled = !canEditObject('region', region);
      input.dataset.prev = String(params[def.key]);
      input.addEventListener('input', function () {
        if (!canEditObject('region', region)) return;
        identifyRegion(region, anchor);
        params[def.key] = Number(input.value);
        em.textContent = Number(input.value).toFixed(2);
        scheduleGlyphRefresh();
        markChanged();
        scheduleAutosave();
      });
      input.addEventListener('change', function () {
        if (!canEditObject('region', region)) return;
        const from = Number(input.dataset.prev);
        const to = Number(input.value);
        input.dataset.prev = String(to);
        if (from !== to) {
          pushEdit({
            type: 'regionParam',
            uid: identifyRegion(region, anchor),
            key: def.key,
            from: from,
            to: to
          });
        }
      });
      row.appendChild(span);
      row.appendChild(input);
      row.appendChild(em);
      container.appendChild(row);
    }
  }

  function buildRiverWidth(container, river) {
    const derived = !!river.derived;
    const isRoad = !derived && model.roads && model.roads.indexOf(river) >= 0;
    const key = derived ? 'scale' : 'width';
    const min = derived ? 0.4 : 1;
    const max = derived ? 2.6 : 8;
    const step = derived ? 0.05 : 0.2;
    const current = key === 'scale' ? (river.scale || 1) : river.width;
    container.textContent = '';
    const points = workbench.pathPoints(river);
    let length = 0;
    for (let i = 1; i < points.length; i++) {
      const from = points[i - 1];
      const to = points[i];
      length += Math.hypot(to.x - from.x, to.y - from.y);
    }
    const detail = document.createElement('p');
    detail.className = 'sel-detail';
    detail.textContent = '折线长约 ' + coordinateText(model.scale, length, true) + (model.scale.widthKm ? '' : ' 地图宽度');
    container.appendChild(detail);
    const row = document.createElement('label');
    row.className = 'sel-slider';
    const span = document.createElement('span');
    span.textContent = isRoad ? '道路宽度' : '河道宽度';
    const em = document.createElement('em');
    em.textContent = Number(current).toFixed(derived ? 2 : 1);
    const input = document.createElement('input');
    input.type = 'range';
    input.min = min;
    input.max = max;
    input.step = step;
    input.value = current;
    const kind = isRoad ? 'road' : 'river';
    input.disabled = !canEditObject(kind, river);
    input.dataset.prev = String(current);
    input.addEventListener('input', function () {
      if (!canEditObject(kind, river)) return;
      const v = Number(input.value);
      if (derived) river.scale = v;
      else river.width = v;
      em.textContent = v.toFixed(derived ? 2 : 1);
      render();
    });
    input.addEventListener('change', function () {
      if (!canEditObject(kind, river)) return;
      const from = Number(input.dataset.prev);
      const to = Number(input.value);
      input.dataset.prev = String(to);
      if (from !== to) {
        pushEdit({ type: 'prop', kind: kind, item: river, key: key, from: from, to: to });
      }
    });
    row.appendChild(span);
    row.appendChild(input);
    row.appendChild(em);
    container.appendChild(row);
  }

  const CITY_TIER_LABELS = { 2: '首府', 1: '城市', 0: '村镇' };
  const RIVER_OUTLET_LABELS = { ocean: '入海', lake: '入湖', edge: '流出图幅', confluence: '汇入下游' };

  function cityNearRiver(city) {
    return [model.rivers, model.customRivers].some(function (rivers) {
      return rivers.some(function (river) {
        const points = workbench.pathPoints(river);
        for (let i = 1; i < points.length; i++) {
          const previous = points[i - 1];
          const current = points[i];
          if (pointSegmentDistance(city.x, city.y, previous.x, previous.y, current.x, current.y) <= 20) return true;
        }
        return false;
      });
    });
  }

  function nearestMarkerSize(value) {
    const options = [0.75, 1, 1.25, 1.5, 2];
    const v = clamp(Number(value) || 1, 0.75, 2);
    let best = options[0];
    for (let i = 1; i < options.length; i++) {
      if (Math.abs(options[i] - v) < Math.abs(best - v)) best = options[i];
    }
    return best;
  }

  function syncSelectionCard() {
    if (!selection || !selection.obj) {
      el.selectionCard.hidden = true;
      if (el.inspector) el.inspector.hidden = true;
      return;
    }
    if (el.inspector) el.inspector.hidden = false;
    const kind = selection.kind;
    const obj = selection.obj;
    const lockedLayer = state.layerPolicies[kind]?.locked;
    const visible = workbench.visible(state, kind, obj);
    const editable = canEditObject(kind, obj);
    el.selectionCard.hidden = false;
    el.selName.hidden = false;
    el.selRerollName.hidden = true;
    el.selTier.hidden = true;
    el.cityDetail.hidden = true;
    el.relocateCityBtn.hidden = true;
    el.cityLockRow.hidden = kind === 'region';
    el.cityLock.disabled = Boolean(lockedLayer);
    el.cityLock.checked = !!obj.locked;
    el.markerControls.hidden = true;
    el.regionConvertWrap.hidden = true;
    el.regionLock.hidden = true;
    el.selDelete.hidden = false;
    for (const control of [el.selName, el.selTier, el.selRerollName, el.markerType, el.selMarkerSize,
      el.regionConvert, el.selDelete, el.relocateCityBtn]) control.disabled = !editable;
    el.objectActions.hidden = kind === 'region';
    el.selVisibility.textContent = visible ? '隐藏对象' : '显示对象';
    el.selMoveBtn.hidden = (kind !== 'city' && kind !== 'marker') || !editable;
    el.selParams.textContent = '';

    if (kind === 'city') {
      el.selType.textContent = '城邦 · ' + (CITY_TIER_LABELS[obj.tier] || '村镇');
      el.selName.value = obj.name || '';
      el.selName.placeholder = '名称（可留空）';
      el.selRerollName.hidden = false;
      el.selTier.hidden = false;
      el.selTier.value = String(obj.tier);
      const cell = obj.cell;
      const labels = [obj.flooded ? '城址已被淹没' : obj.coastal ? '沿海' : '内陆'];
      labels.push(BIOME_ZH[terrainToneAt(model, cell)], altitudeText(model.scale, model.elev[cell]));
      if (obj.nearLake) labels.push('近湖');
      if (!obj.flooded && cityNearRiver(obj)) labels.push('近河');
      if (obj.locked) labels.push('城址已锁定');
      el.relocateCityBtn.hidden = !obj.flooded;
      el.cityDetail.hidden = false;
      el.cityDetail.textContent = labels.join(' · ');
    } else if (kind === 'marker') {
      el.selType.textContent = '地标';
      el.selName.value = obj.name || '';
      el.selName.placeholder = '名称（可留空）';
      el.selRerollName.hidden = false;
      el.markerControls.hidden = false;
      el.markerType.value = obj.type || 'landmark';
      el.selMarkerSize.value = String(nearestMarkerSize(obj.size || 1));
    } else if (kind === 'river') {
      const outlet = RIVER_OUTLET_LABELS[obj.outlet];
      el.selType.textContent = (obj.derived ? '自动河段' : '手绘河流') + (outlet ? ' · ' + outlet : '');
      el.selName.hidden = true;
      buildRiverWidth(el.selParams, obj);
    } else if (kind === 'road') {
      el.selType.textContent = '道路 · 可调宽度';
      el.selName.hidden = true;
      buildRiverWidth(el.selParams, obj);
    } else if (kind === 'region') {
      el.selType.textContent = (REGION_LABELS[obj.type] || '地貌') + '区域 · ' + obj.area + ' 格';
      el.selName.placeholder = '区域名称（可选）';
      el.selName.value = obj.name || '';
      el.selDelete.hidden = true;
      if (obj.type === 'ocean') {
        el.regionLock.hidden = false;
      } else {
        el.regionConvertWrap.hidden = false;
        el.regionConvert.value = '';
      }
      buildParamSliders(el.selParams, REGION_PARAMS[obj.type] || [], obj.params, obj);
    } else if (kind === 'district') {
      const places = [...model.cities, ...markers].filter((item) => item.districtId === obj.id).length;
      el.selType.textContent = '行政区 · ' + places + ' 处已归属地点';
      el.selName.value = obj.name;
      el.selName.placeholder = '行政区名称';
    }
    if (lockedLayer) el.selType.textContent += ' · 图层锁定';
    if (el.inspectorTitle) el.inspectorTitle.textContent = el.selType.textContent || '对象检查器';
    syncBuildingInspector(kind, obj, editable);
  }

  function clearOverlay() {
    octx.setTransform(1, 0, 0, 1, 0, 0);
    octx.clearRect(0, 0, canvas.width, canvas.height);
    viewportTransform(octx);
  }

  /* ================================================================
   * 地形剖面尺：沿拖拽线采样高程，绘制剖面并给出距离/爬升
   * ================================================================ */
  let profileDraft = null;
  let profileResult = null;

  function sampleElevation(x, y) {
    if (!model) return 0;
    const gx = clamp((x / CW) * (GW - 1), 0, GW - 1);
    const gy = clamp((y / CH) * (GH - 1), 0, GH - 1);
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const x1 = Math.min(GW - 1, x0 + 1);
    const y1 = Math.min(GH - 1, y0 + 1);
    const tx = gx - x0;
    const ty = gy - y0;
    const elev = model.elev;
    const a = elev[y0 * GW + x0] * (1 - tx) + elev[y0 * GW + x1] * tx;
    const b = elev[y1 * GW + x0] * (1 - tx) + elev[y1 * GW + x1] * tx;
    return a * (1 - ty) + b * ty;
  }

  function buildProfile(start, end) {
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const steps = Math.max(8, Math.min(600, Math.round(length)));
    const samples = [];
    let min = Infinity;
    let max = -Infinity;
    let climb = 0;
    let previous = null;
    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 0 : i / steps;
      const value = sampleElevation(start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t);
      samples.push(value);
      if (value < min) min = value;
      if (value > max) max = value;
      if (previous !== null && value > previous) climb += value - previous;
      previous = value;
    }
    return { length: length, samples: samples, min: min, max: max, climb: climb };
  }

  function profileDistanceText(result) {
    const km = model && model.scale ? model.scale.widthKm : null;
    return km ? formatMeasure((result.length / CW) * km) + ' km' : formatMeasure((result.length / CW) * 100) + '% 图宽';
  }

  function profileElevationText(value) {
    const scale = model && model.scale ? model.scale.elevationM : null;
    return scale ? formatMeasure(value * scale) + ' m' : formatMeasure(value * 100) + '%';
  }

  function drawProfileLine() {
    if (!profileDraft) return;
    const start = profileDraft.start;
    const end = profileDraft.end;
    octx.save();
    octx.lineCap = 'round';
    octx.strokeStyle = 'rgba(18, 14, 8, 0.55)';
    octx.lineWidth = screenLine(4.5);
    octx.beginPath();
    octx.moveTo(start.x, start.y);
    octx.lineTo(end.x, end.y);
    octx.stroke();
    octx.strokeStyle = 'rgba(235, 205, 140, 0.98)';
    octx.lineWidth = screenLine(2);
    octx.setLineDash([9, 5].map(screenLine));
    octx.beginPath();
    octx.moveTo(start.x, start.y);
    octx.lineTo(end.x, end.y);
    octx.stroke();
    octx.setLineDash([]);
    for (const p of [start, end]) {
      octx.beginPath();
      octx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      octx.fillStyle = 'rgba(20, 15, 8, 0.9)';
      octx.fill();
      octx.lineWidth = screenLine(1.8);
      octx.strokeStyle = 'rgba(235, 205, 140, 0.98)';
      octx.stroke();
    }
    for (let i = 1; i < 6; i++) {
      const t = i / 6;
      octx.beginPath();
      octx.arc(start.x + (end.x - start.x) * t, start.y + (end.y - start.y) * t, 1.8, 0, Math.PI * 2);
      octx.fillStyle = 'rgba(235, 205, 140, 0.9)';
      octx.fill();
    }
    octx.restore();
  }

  function drawProfileChart(result) {
    const chart = el.profileChart;
    if (!chart || !chart.getContext) return;
    const context = chart.getContext('2d');
    if (!context) return;
    const W = chart.width || 720;
    const H = chart.height || 240;
    context.clearRect(0, 0, W, H);
    if (!result || !result.samples.length) return;
    /* 剖面图的配色跟着界面主题走：深色用发光金线，浅色换成深墨线 */
    const light = state.uiTheme === 'light';
    const inkChart = light ? 'rgba(74, 62, 40, 0.88)' : 'rgba(210, 198, 172, 0.82)';
    const waterChart = light ? 'rgba(158, 192, 200, 0.5)' : 'rgba(30, 54, 60, 0.85)';
    const skyChart = light ? 'rgba(214, 206, 176, 0.35)' : 'rgba(58, 68, 42, 0.5)';
    const landChart = light ? 'rgba(138, 162, 100, 0.45)' : 'rgba(148, 168, 116, 0.45)';
    const lineChart = light ? 'rgba(140, 100, 34, 0.95)' : 'rgba(240, 214, 150, 0.96)';
    const zeroChart = light ? 'rgba(90, 134, 146, 0.7)' : 'rgba(150, 210, 220, 0.65)';
    const top = Math.max(0.02, result.max);
    const bottom = Math.min(-0.02, result.min);
    const padL = 38;
    const padR = 10;
    const padT = 12;
    const padB = 18;
    const plotW = Math.max(1, W - padL - padR);
    const plotH = Math.max(1, H - padT - padB);
    const yOf = function (value) {
      return padT + ((top - value) / Math.max(1e-6, top - bottom)) * plotH;
    };
    const xOf = function (i) {
      return padL + (i / Math.max(1, result.samples.length - 1)) * plotW;
    };
    const zeroY = yOf(0);
    context.fillStyle = waterChart;
    context.fillRect(padL, zeroY, plotW, Math.max(0, H - padB - zeroY));
    context.fillStyle = skyChart;
    context.fillRect(padL, padT, plotW, Math.max(0, zeroY - padT));

    context.beginPath();
    context.moveTo(xOf(0), H - padB);
    for (let i = 0; i < result.samples.length; i++) context.lineTo(xOf(i), yOf(result.samples[i]));
    context.lineTo(xOf(result.samples.length - 1), H - padB);
    context.closePath();
    context.fillStyle = landChart;
    context.fill();

    context.beginPath();
    for (let i = 0; i < result.samples.length; i++) {
      const x = xOf(i);
      const y = yOf(result.samples[i]);
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.strokeStyle = lineChart;
    context.lineWidth = 2;
    context.stroke();

    context.setLineDash([6, 4]);
    context.strokeStyle = zeroChart;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(padL, zeroY);
    context.lineTo(padL + plotW, zeroY);
    context.stroke();
    context.setLineDash([]);

    context.font = '11px "Microsoft YaHei", sans-serif';
    context.fillStyle = inkChart;
    context.textAlign = 'right';
    context.fillText(profileElevationText(top), padL - 5, padT + 8);
    context.fillText('0', padL - 5, zeroY + 4);
    if (bottom < 0) context.fillText(profileElevationText(bottom), padL - 5, H - padB);
    context.textAlign = 'left';
    context.fillText('起点', padL, H - 4);
    context.textAlign = 'right';
    context.fillText('终点 · ' + profileDistanceText(result), padL + plotW, H - 4);
  }

  function updateProfilePanel() {
    if (!el.profilePanel) return;
    if (!profileDraft) {
      el.profilePanel.hidden = true;
      profileResult = null;
      return;
    }
    const result = buildProfile(profileDraft.start, profileDraft.end);
    profileResult = result;
    if (el.profilePanel.hidden) el.profilePanel.hidden = false;
    if (el.profileStats) {
      el.profileStats.textContent = '距离 ' + profileDistanceText(result) +
        ' · 最高 ' + profileElevationText(result.max) +
        ' · 最低 ' + profileElevationText(result.min);
    }
    if (el.profileRange) {
      el.profileRange.textContent = '累计爬升 ' + profileElevationText(result.climb) +
        ' · 采样 ' + result.samples.length + ' 点';
    }
    drawProfileChart(result);
  }

  function closeProfile() {
    profileDraft = null;
    profileResult = null;
    if (el.profilePanel) el.profilePanel.hidden = true;
    if (state.tool === 'profile') setTool('select');
    else drawSelectionOverlay();
  }

  if (el.profileClose) el.profileClose.addEventListener('click', closeProfile);
  if (el.profileExport) {
    el.profileExport.addEventListener('click', function () {
      if (!profileResult || !el.profileChart) {
        toast('请先在图上拖出一条剖面线');
        return;
      }
      try {
        el.profileChart.toBlob(function (blob) {
          if (!blob) {
            toast('剖面导出失败，请重试');
            return;
          }
          downloadBlob(blob, safeFileName(model.worldName) + '-profile.png');
          toast('已导出剖面 PNG');
        }, 'image/png');
      } catch (error) {
        console.error(error);
        toast('剖面导出失败，请重试');
      }
    });
  }

  function drawRegionHighlight(region) {
    if (!region || !model.cellRegion) return;
    if (!region.cellsSet) region.cellsSet = new Set(region.cells);
    const set = region.cellsSet;
    const sx = CW / (GW - 1);
    const sy = CH / (GH - 1);
    octx.beginPath();
    for (let k = 0; k < region.cells.length; k++) {
      const i = region.cells[k];
      const gx = i % GW;
      const gy = (i / GW) | 0;
      if (gx === 0 || !set.has(i - 1)) {
        octx.moveTo(gx * sx, gy * sy);
        octx.lineTo(gx * sx, (gy + 1) * sy);
      }
      if (gx === GW - 1 || !set.has(i + 1)) {
        octx.moveTo((gx + 1) * sx, gy * sy);
        octx.lineTo((gx + 1) * sx, (gy + 1) * sy);
      }
      if (gy === 0 || !set.has(i - GW)) {
        octx.moveTo(gx * sx, gy * sy);
        octx.lineTo((gx + 1) * sx, gy * sy);
      }
      if (gy === GH - 1 || !set.has(i + GW)) {
        octx.moveTo(gx * sx, (gy + 1) * sy);
        octx.lineTo((gx + 1) * sx, (gy + 1) * sy);
      }
    }
    octx.setLineDash([6, 4].map(screenLine));
    octx.lineWidth = screenLine(2.2);
    octx.strokeStyle = state.style === 'night' ? 'rgba(232, 198, 122, 0.95)' : 'rgba(146, 48, 36, 0.9)';
    octx.stroke();
    octx.setLineDash([]);
  }

  function drawRiverHighlight(river) {
    const pts = workbench.pathPoints(river);
    if (!pts || pts.length < 2) return;
    const baseW = river.derived ? 2.4 * (river.scale || 1) : river.width;
    workbench.tracePath(octx, pts);
    octx.lineCap = 'round';
    octx.lineJoin = 'round';
    octx.lineWidth = baseW + screenLine(6);
    octx.strokeStyle = state.style === 'night' ? 'rgba(232, 198, 122, 0.45)' : 'rgba(146, 48, 36, 0.35)';
    octx.stroke();
    octx.lineWidth = screenLine(1.4);
    octx.strokeStyle = state.style === 'night' ? 'rgba(232, 198, 122, 0.95)' : 'rgba(146, 48, 36, 0.9)';
    octx.stroke();
  }

  function drawSelectionOverlay(px, py, kind) {
    clearOverlay();
    drawProfileLine();
    if (patchDraft) {
      const area = building.patchBounds(patchDraft.start, patchDraft.end);
      if (area) {
        octx.save();
        octx.fillStyle = 'rgba(196, 96, 72, 0.16)';
        octx.fillRect(area.x, area.y, area.width, area.height);
        octx.strokeStyle = 'rgba(232, 154, 120, 0.95)';
        octx.lineWidth = screenLine(2);
        octx.setLineDash([4, 4].map(screenLine));
        octx.strokeRect(area.x, area.y, area.width, area.height);
        octx.restore();
      }
    }
    const bounds = cropDraft ? building.cropBounds(cropDraft.start, cropDraft.end) : selectedBounds;
    if (bounds) {
      octx.save();
      octx.fillStyle = 'rgba(95, 145, 158, 0.15)';
      octx.fillRect(bounds.x, bounds.y, bounds.width, bounds.height);
      octx.strokeStyle = 'rgba(229, 206, 151, 0.95)';
      octx.lineWidth = screenLine(2);
      octx.setLineDash([7, 5].map(screenLine));
      octx.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
      octx.restore();
    }
    if (boundaryDraft) drawBoundaryDraft();
    if (!selection || !workbench.visible(state, selection.kind, selection.obj)) return;
    if (px === undefined) {
      kind = selection.kind;
      if (kind === 'region') { drawRegionHighlight(selection.obj); return; }
      if (kind === 'river' || kind === 'road') { drawRiverHighlight(selection.obj); return; }
      if (kind === 'district') {
        octx.save();
        octx.lineWidth = screenLine(3);
        octx.strokeStyle = 'rgba(235, 199, 127, 0.95)';
        for (const ring of selection.obj.rings) {
          traceDistrict(octx, ring);
          octx.stroke();
        }
        octx.restore();
        return;
      }
      px = selection.obj.x;
      py = selection.obj.y;
    }
    octx.beginPath();
    octx.arc(px, py, screenLine(16), 0, Math.PI * 2);
    octx.setLineDash([5, 4].map(screenLine));
    octx.lineWidth = screenLine(2);
    octx.strokeStyle = state.style === 'night' ? 'rgba(232, 198, 122, 0.95)' : 'rgba(146, 48, 36, 0.95)';
    octx.stroke();
    octx.setLineDash([]);
  }

  function selectObject(kind, obj, cell) {
    selection = { kind: kind, obj: obj, cell: cell };
    if (state.panelView !== 'edit') setPanelView('edit');
    syncSelectionCard();
    drawSelectionOverlay();
  }

  function clearSelection() {
    selection = null;
    moveTarget = null;
    syncSelectionCard();
    drawSelectionOverlay();
  }

  let boundaryDraft = null;
  let cropDraft = null;
  let patchDraft = null;
  let selectedBounds = null;
  let parentProposal = null;
  let savingLinked = false;

  function resetBuildingView() {
    boundaryDraft = null;
    cropDraft = null;
    selectedBounds = null;
    parentProposal = null;
    syncWorldTools();
  }

  function syncWorldTools() {
    el.boundaryDraft.hidden = !boundaryDraft;
    if (boundaryDraft) {
      el.boundaryStatus.textContent = boundaryDraft.points.length + ' 个节点 · 点击地图增添节点，完成时闭合边界';
      el.finishBoundary.disabled = boundaryDraft.points.length < 3;
    }
    for (const control of [el.focusMapRegion, el.clearMapRegion, el.exportMapRegion, el.createChildMap]) {
      control.disabled = !selectedBounds;
    }
    el.mapRegionStatus.textContent = selectedBounds
      ? '东 ' + coordinateText(model.scale, selectedBounds.x, true) +
        ' · 南 ' + coordinateText(model.scale, selectedBounds.y, false) +
        ' · 宽 ' + coordinateText(model.scale, selectedBounds.width, true)
      : '选区采用 8:5 图幅比例。';
    const parent = model?.parent;
    el.parentFields.hidden = !parent;
    el.syncProposal.hidden = !parentProposal;
    if (parent) el.parentInfo.textContent = '母图「' + parent.name + '」 · 继承 ' + parent.shared.length + ' 个可同步对象';
  }

  function makeOption(value, label) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    return option;
  }

  function placeIndex(project = model, landmarks = markers) {
    return new Map([
      ...project.cities.map((item) => ['city:' + item.id, item]),
      ...landmarks.map((item) => ['marker:' + item.id, item])
    ]);
  }

  function syncBuildingInspector(kind, item, editable) {
    const note = building.NOTE_KINDS.has(kind);
    const place = building.PLACE_KINDS.has(kind);
    el.placeFields.hidden = !note;
    el.membershipFields.hidden = !place;
    el.districtFields.hidden = kind !== 'district';
    el.roadFields.hidden = kind !== 'road';
    if (note) {
      el.placeNote.value = item.notes || '';
      el.placeTags.value = (item.tags || []).join('，');
      el.omitObject.checked = !!item.omitFromExport;
      for (const control of [el.placeNote, el.placeTags, el.omitObject, el.savePlaceNote]) control.disabled = !editable;
    }
    if (place) {
      const suggested = building.districtAt(model.districts, item);
      el.placeDistrict.replaceChildren(
        makeOption('', suggested ? '按位置 · ' + suggested.name : '按位置 · 无归属'),
        ...model.districts.map((district) => makeOption(district.id, district.name))
      );
      el.placeDistrict.value = item.districtId || '';
      el.placeDistrict.disabled = !editable;
      el.suggestDistrict.disabled = !editable || !canEditObject('district');
    }
    if (kind === 'district') {
      el.districtColor.value = item.color;
      el.districtColor.disabled = !editable;
      el.redrawDistrict.disabled = !editable;
    }
    if (kind === 'road') {
      const places = placeIndex();
      for (const [end, control] of [['start', el.roadStart], ['end', el.roadEnd]]) {
        const link = item.endpoints?.[end];
        const value = link ? link.kind + ':' + link.id : '';
        const options = [...places.entries()].map(([key, object]) => {
          const type = key.startsWith('city:') ? '城邦' : '地标';
          return makeOption(key, type + ' · ' + displayNameOf(object, key.split(':', 1)[0]));
        });
        if (value && !places.has(value)) options.unshift(makeOption(value, '失联地点'));
        control.replaceChildren(makeOption('', '自由端点'), ...options);
        control.value = value;
        control.disabled = !editable;
      }
      el.roadCrossing.value = item.crossing || '';
      el.roadCrossing.disabled = !editable;
      el.snapRoad.disabled = !editable || !Object.keys(item.endpoints || {}).length;
      const report = building.roadIssues(item, model.elev, places, [...model.rivers, ...model.customRivers]);
      const crossing = item.crossing ? ' · 已标记' + (item.crossing === 'ferry' ? '渡口' : '桥梁') : '';
      const travel = roadTravelDays(item);
      el.roadCheck.textContent = '断开端点 ' + report.gaps.length + ' 个 · 跨水 ' + report.waterSections +
        ' 段 · 河流相交 ' + report.riverCrossings + ' 处' + crossing +
        (travel > 0 ? ' · 约 ' + Math.max(1, Math.round(travel)) + ' 天路程' : '');
    }
  }

  function commitObjectFields(kind, item, after) {
    if (!canEditObject(kind, item)) return false;
    const before = Object.fromEntries(Object.keys(after).map((key) => [key, item[key]]));
    if (JSON.stringify(before) === JSON.stringify(after)) return false;
    item.id ||= createLocalId();
    const cmd = { type: 'objectFields', kind, itemId: item.id, before, after };
    applyEdit(cmd, false);
    pushEdit(cmd);
    return true;
  }

  function savePlaceNote() {
    if (!selection || !building.NOTE_KINDS.has(selection.kind)) return;
    const { kind, obj } = selection;
    const notes = el.placeNote.value.trim().slice(0, 2000);
    const tags = building.readTags(el.placeTags.value);
    if (commitObjectFields(kind, obj, {
      notes: notes || undefined, tags: tags.length ? tags : undefined, omitFromExport: el.omitObject.checked || undefined
    })) toast('已保存地点笔记与标签');
  }

  el.savePlaceNote.addEventListener('click', savePlaceNote);
  for (const control of [el.placeNote, el.placeTags, el.omitObject]) control.addEventListener('change', savePlaceNote);
  el.placeDistrict.addEventListener('change', function () {
    if (!selection || !building.PLACE_KINDS.has(selection.kind)) return;
    const districtId = el.placeDistrict.value || undefined;
    if (!districtId || model.districts.some((district) => district.id === districtId)) {
      commitObjectFields(selection.kind, selection.obj, { districtId });
    }
  });
  el.districtColor.addEventListener('change', function () {
    if (selection?.kind === 'district' && /^#[0-9a-f]{6}$/i.test(el.districtColor.value)) {
      commitObjectFields('district', selection.obj, { color: el.districtColor.value });
    }
  });

  function changeRoadEnd(end, value) {
    if (selection?.kind !== 'road') return;
    const road = selection.obj;
    const endpoints = { ...road.endpoints };
    if (!value) delete endpoints[end];
    else if (placeIndex().has(value)) {
      const [kind, id] = value.split(':');
      endpoints[end] = { kind, id };
    } else return;
    commitObjectFields('road', road, { endpoints });
  }

  el.roadStart.addEventListener('change', () => changeRoadEnd('start', el.roadStart.value));
  el.roadEnd.addEventListener('change', () => changeRoadEnd('end', el.roadEnd.value));
  el.roadCrossing.addEventListener('change', function () {
    const crossing = el.roadCrossing.value;
    if (selection?.kind === 'road' && ['', 'bridge', 'ferry'].includes(crossing)) {
      commitObjectFields('road', selection.obj, { crossing: crossing || undefined });
    }
  });
  el.snapRoad.addEventListener('click', function () {
    if (selection?.kind !== 'road') return;
    const road = selection.obj;
    const points = road.points.slice();
    const places = placeIndex();
    for (const [end, index] of [['start', 0], ['end', points.length - 1]]) {
      const link = road.endpoints?.[end];
      const place = link && places.get(link.kind + ':' + link.id);
      if (place) points[index] = { x: place.x, y: place.y };
    }
    if (commitObjectFields('road', road, { points })) toast('道路端点已贴合，可撤销');
  });

  function drawBoundaryDraft() {
    const { points } = boundaryDraft;
    if (!points.length) return;
    octx.save();
    workbench.tracePath(octx, points);
    if (points.length > 2) {
      octx.closePath();
      octx.fillStyle = 'rgba(189, 123, 96, 0.24)';
      octx.fill();
    }
    octx.strokeStyle = 'rgba(237, 195, 136, 0.96)';
    octx.lineWidth = screenLine(2.2);
    octx.stroke();
    octx.fillStyle = 'rgba(237, 195, 136, 0.96)';
    for (const point of points) {
      octx.beginPath();
      octx.arc(point.x, point.y, screenLine(3.4), 0, Math.PI * 2);
      octx.fill();
    }
    octx.restore();
  }

  function startBoundary(options = {}) {
    if (!model || !canEditObject('district', options.target)) return;
    setPanelView('edit');
    setTool('district');
    boundaryDraft = { points: [], ...options };
    syncWorldTools();
    drawSelectionOverlay();
  }

  function finishBoundary() {
    const draft = boundaryDraft;
    if (!draft || !canEditObject('district', draft.target)) return;
    const points = draft.points;
    if (!building.validRing(points) || Math.abs(building.area(points)) < 16) {
      toast('边界需要三个以上有效节点与足够面积');
      return;
    }
    const district = draft.target || {
      id: createLocalId(), name: (draft.name || '行政区 ' + (model.districts.length + 1)).slice(0, 24),
      color: ['#a16253', '#577c85', '#7e8c50', '#76679b'][model.districts.length % 4], rings: [points]
    };
    setTool('select');
    if (draft.target) commitObjectFields('district', district, { rings: [points] });
    else {
      const cmd = { type: 'add', kind: 'district', item: district, index: model.districts.length };
      applyEdit(cmd, false);
      pushEdit(cmd);
    }
    selectObject('district', district);
    toast('已保存「' + district.name + '」的边界');
  }

  el.redrawDistrict.addEventListener('click', function () {
    if (selection?.kind === 'district') startBoundary({ target: selection.obj });
  });
  el.suggestDistrict.addEventListener('click', function () {
    if (!selection || !building.PLACE_KINDS.has(selection.kind)) return;
    const place = selection.obj;
    const others = model.cities.filter((city) => city !== place && !city.flooded);
    const points = building.suggestedDistrict(model.elev, place, others);
    if (points.length) startBoundary({ name: (place.name || '新地点') + '辖区', points });
    else toast('附近可供划界的陆地不足，可以手绘边界');
  });
  el.finishBoundary.addEventListener('click', finishBoundary);
  el.cancelBoundary.addEventListener('click', () => setTool('select'));

  /* --- 笔刷 --- */
  function isBrushTool(tool) {
    return tool === 'region' || tool === 'island' || tool === 'land' || tool === 'water' ||
      tool === 'lake' || tool === 'raise' || tool === 'hill' || tool === 'plateau' || tool === 'forest' ||
      tool === 'desert' || tool === 'swamp' || tool === 'grass' ||
      tool === 'dense' || tool === 'sparse' ||
      tool === 'smooth' || tool === 'flatten';
  }

  function beginStroke(px, py) {
    stroke = new Map();
    strokeAnchor = model.elev[cellIndexAt(px, py)];
  }

  function stampBrush(px, py) {
    const tool = state.tool;
    if (!isBrushTool(tool)) return;
    let mode = tool;
    if (tool === 'region') {
      if (!selection || selection.kind !== 'region') return;
      mode = selection.obj.type;
    }
    const gx0 = (px / CW) * (GW - 1);
    const gy0 = (py / CH) * (GH - 1);
    const rc = Math.max(1, state.brush * CANVAS_K * ((GW - 1) / CW));
    const minX = Math.max(0, Math.floor(gx0 - rc));
    const maxX = Math.min(GW - 1, Math.ceil(gx0 + rc));
    const minY = Math.max(0, Math.floor(gy0 - rc));
    const maxY = Math.min(GH - 1, Math.ceil(gy0 + rc));

    for (let gy = minY; gy <= maxY; gy++) {
      for (let gx = minX; gx <= maxX; gx++) {
        const dx = gx - gx0;
        const dy = gy - gy0;
        const d = Math.sqrt(dx * dx + dy * dy) / rc;
        if (d > 1) continue;
        const f = Math.pow(1 - d, 4 - state.brushHardness * 3) * state.brushStrength;
        if (f === 0) continue;
        const i = gy * GW + gx;
        if (!stroke.has(i)) stroke.set(i, fieldValuesAt(i));
        if (mode === 'raise' || mode === 'mountain') {
          model.elev[i] = clamp(model.elev[i] + 0.05 * f, -1, 1);
          model.temp[i] = clamp(model.temp[i] - 0.012 * f, 0, 1);
        } else if (mode === 'island') {
          model.elev[i] = Math.max(model.elev[i], 0.03 + 0.3 * f);
          model.temp[i] = clamp(model.temp[i] - 0.01 * f, 0, 1);
        } else if (mode === 'land') {
          if (model.elev[i] <= 0) {
            let nt = model.temp[i];
            let nm = model.moist[i];
            let ne = 0.05;
            let found = false;
            for (let oy = -2; oy <= 2 && !found; oy++) {
              const yy = gy + oy;
              if (yy < 0 || yy >= GH) continue;
              for (let ox = -2; ox <= 2; ox++) {
                const xx = gx + ox;
                if (xx < 0 || xx >= GW) continue;
                const j = yy * GW + xx;
                if (model.elev[j] > 0.004) {
                  nt = model.temp[j];
                  nm = model.moist[j];
                  ne = model.elev[j];
                  found = true;
                  break;
                }
              }
            }
            const targetE = Math.max(0.018, Math.min(0.32, ne * 0.55 + 0.015));
            model.elev[i] = model.elev[i] + (targetE - model.elev[i]) * Math.min(1, f * 1.5);
            model.temp[i] = nt;
            model.moist[i] = nm;
            if (model.oceanFlag) model.oceanFlag[i] = 0;
          }
        } else if (mode === 'water' || mode === 'ocean') {
          if (model.elev[i] > 0) {
            const targetE = -0.05 - 0.13 * f;
            model.elev[i] = model.elev[i] + (targetE - model.elev[i]) * Math.min(1, f * 2);
          }
          if (mode === 'ocean' && model.oceanFlag && model.elev[i] <= 0) model.oceanFlag[i] = 1;
        } else if (mode === 'lake') {
          model.elev[i] = clamp(model.elev[i] - 0.11 * f, -1, 1);
          model.temp[i] = clamp(model.temp[i] + 0.008 * f, 0, 1);
        } else if (mode === 'forest') {
          model.moist[i] = clamp(model.moist[i] + 0.08 * f, 0, 1);
        } else if (mode === 'desert') {
          model.moist[i] = clamp(model.moist[i] - 0.08 * f, 0, 1);
        } else if (mode === 'swamp') {
          model.moist[i] = clamp(model.moist[i] + 0.09 * f, 0, 1);
          model.elev[i] = Math.max(0.012, model.elev[i] - 0.02 * f);
        } else if (mode === 'grass') {
          const th = model.biomeThresholds || defaultBiomeThresholds();
          const grassTarget = clamp((th.desertMax + th.grassMax) * 0.5, 0.12, 0.9);
          model.moist[i] = clamp(model.moist[i] + (grassTarget - model.moist[i]) * 0.22 * f, 0, 1);
        } else if (mode === 'hill') {
          if (model.elev[i] > 0.004) {
            const th = model.biomeThresholds || defaultBiomeThresholds();
            const cap = Math.max(0.06, Math.min(0.9, th.mountainMin - 0.03));
            if (model.elev[i] <= cap) {
              const bump = (hash2(gx, gy, 917) - 0.4) * 0.06;
              model.elev[i] = clamp(model.elev[i] + (0.045 + bump) * f, 0.012, cap);
            }
            model.moist[i] = clamp(model.moist[i] + (0.45 - model.moist[i]) * 0.08 * f, 0, 1);
          }
        } else if (mode === 'plateau') {
          if (model.elev[i] > 0.004) {
            const th = model.biomeThresholds || defaultBiomeThresholds();
            const minH = th.hillMin > 0 ? Math.min(th.hillMin + 0.015, 0.9) : 0.22;
            const target = clamp(Math.max(strokeAnchor, minH), 0.05, 0.95);
            model.elev[i] += (target - model.elev[i]) * Math.min(1, 0.22 * f);
            model.moist[i] = clamp(model.moist[i] + (0.42 - model.moist[i]) * 0.05 * f, 0, 1);
          }
        } else if (mode === 'dense' || mode === 'sparse') {
          if (model.elev[i] > 0.004) {
            if (!model.glyphDensity) model.glyphDensity = new Float32Array(GW * GH).fill(1);
            const step = (mode === 'dense' ? 0.12 : -0.12) * f;
            model.glyphDensity[i] = clamp(model.glyphDensity[i] + step, GLYPH_DENSITY_MIN, GLYPH_DENSITY_MAX);
          }
        } else if (mode === 'smooth') {
          let avg = 0;
          let cnt = 0;
          for (let oy = -1; oy <= 1; oy++) {
            const yy = gy + oy;
            if (yy < 0 || yy >= GH) continue;
            for (let ox = -1; ox <= 1; ox++) {
              const xx = gx + ox;
              if (xx < 0 || xx >= GW) continue;
              avg += model.elev[yy * GW + xx];
              cnt++;
            }
          }
          avg /= cnt;
          model.elev[i] = clamp(model.elev[i] + (avg - model.elev[i]) * Math.min(1, 0.55 * f), -1, 1);
        } else if (mode === 'flatten') {
          model.elev[i] = clamp(model.elev[i] + (strokeAnchor - model.elev[i]) * 0.4 * f, -1, 1);
        }
        if (model.oceanFlag && model.elev[i] > 0) model.oceanFlag[i] = 0;
        if (model.forced && tool !== 'dense' && tool !== 'sparse') {
          const forcedCode =
            tool === 'region' ? FORCED_TYPES[mode] :
            tool === 'raise' ? 1 :
            tool === 'hill' ? 6 :
            tool === 'plateau' ? 7 :
            tool === 'forest' ? 4 :
            tool === 'desert' ? 3 :
            tool === 'swamp' ? 2 :
            tool === 'grass' ? 5 : 0;
          model.forced[i] = forcedCode || 0;
        }
      }
    }
  }

  function pushFieldCommand(changes) {
    const cells = [];
    for (const [cell, values] of changes) {
      if (EDITABLE_FIELDS.some(function (key, i) { return model[key][cell] !== values[i]; })) cells.push(cell);
    }
    if (!cells.length) return null;
    const idx = Int32Array.from(cells);
    const stride = EDITABLE_FIELDS.length;
    const before = new Float32Array(idx.length * stride);
    const after = new Float32Array(idx.length * stride);
    for (let i = 0; i < idx.length; i++) {
      before.set(changes.get(idx[i]), i * stride);
      after.set(fieldValuesAt(idx[i]), i * stride);
    }
    const beforeRegions = getRegionSettings(model.regions);
    const merges = refreshDerived();
    const afterRegions = getRegionSettings(model.regions);
    pushEdit({ type: 'fields', idx, before, after, beforeRegions, afterRegions });
    return merges;
  }

  function commitStroke() {
    if (!stroke) return;
    const changes = stroke;
    stroke = null;
    const merges = pushFieldCommand(changes);
    if (merges !== null) render();
    else drawSelectionOverlay();
    if (merges > 0) toast('合并区域时保留重叠最多的名称和参数，可撤销恢复原设置');
  }

  function drawBrushCursor(px, py) {
    clearOverlay();
    const radius = state.brush * CANVAS_K;
    octx.beginPath();
    octx.arc(px, py, radius, 0, Math.PI * 2);
    octx.strokeStyle = 'rgba(20, 15, 9, 0.7)';
    octx.lineWidth = screenLine(2);
    octx.stroke();
    octx.beginPath();
    octx.arc(px, py, Math.max(screenLine(2), radius - screenLine(1.2)), 0, Math.PI * 2);
    octx.strokeStyle = 'rgba(255, 246, 224, 0.85)';
    octx.lineWidth = screenLine(1);
    octx.stroke();
  }

  function drawDragGhost() {
    if (!drag) return;
    clearOverlay();
    octx.beginPath();
    octx.arc(drag.obj.x, drag.obj.y, screenLine(14), 0, Math.PI * 2);
    octx.setLineDash([5, 4].map(screenLine));
    octx.lineWidth = screenLine(2);
    octx.strokeStyle = state.style === 'night' ? 'rgba(232, 198, 122, 0.95)' : 'rgba(146, 48, 36, 0.95)';
    octx.stroke();
    octx.setLineDash([]);
    octx.beginPath();
    octx.arc(drag.obj.x, drag.obj.y, screenLine(3), 0, Math.PI * 2);
    octx.fillStyle = 'rgba(24, 18, 12, 0.55)';
    octx.fill();
  }

  /* --- 自定义河流与道路 --- */
  let riverDraft = null;
  let draftKind = 'river';

  function drawRiverDraft() {
    clearOverlay();
    if (!riverDraft || !riverDraft.length) return;
    octx.beginPath();
    octx.moveTo(riverDraft[0].x, riverDraft[0].y);
    for (let i = 1; i < riverDraft.length; i++) octx.lineTo(riverDraft[i].x, riverDraft[i].y);
    octx.lineCap = 'round';
    octx.lineJoin = 'round';
    if (draftKind === 'road') {
      octx.lineWidth = screenLine(7);
      octx.strokeStyle = 'rgba(92, 68, 38, 0.55)';
      octx.stroke();
      octx.lineWidth = screenLine(3);
      octx.strokeStyle = 'rgba(246, 232, 196, 0.9)';
      octx.stroke();
      return;
    }
    octx.lineWidth = screenLine(5);
    octx.strokeStyle = 'rgba(58, 92, 104, 0.5)';
    octx.stroke();
    octx.lineWidth = screenLine(1.5);
    octx.strokeStyle = 'rgba(244, 236, 214, 0.9)';
    octx.stroke();
  }

  function simplifyRiver(points) {
    if (!points.length) return points;
    const out = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const last = out[out.length - 1];
      const dx = points[i].x - last.x;
      const dy = points[i].y - last.y;
      if (dx * dx + dy * dy >= 90 || i === points.length - 1) out.push(points[i]);
    }
    return out;
  }

  /* --- 城邦位置重排 --- */
  function findFloodedCity() {
    const flooded = model?.cities.filter(function (city) { return city.flooded; });
    if (!flooded?.length) return;
    const next = (flooded.indexOf(selection?.obj) + 1) % flooded.length;
    const city = flooded[next];
    setTool('select');
    centerMapPoint(city);
    selectObject('city', city, city.cell);
    toast('被淹城邦 ' + (next + 1) + '/' + flooded.length + ' · ' + city.name);
  }

  function relocateFloodedCity() {
    if (selection?.kind !== 'city' || !selection.obj.flooded || !canEditObject('city', selection.obj)) return;
    const city = selection.obj;
    const occupied = new Set(model.cities.map(function (item) { return item.cell; }));
    let nearest = null;
    let distance = Infinity;
    for (let i = 0; i < model.elev.length; i++) {
      if (model.elev[i] <= 0.004 || occupied.has(i)) continue;
      const x = (i % GW) / (GW - 1) * CW;
      const y = Math.floor(i / GW) / (GH - 1) * CH;
      const squared = (x - city.x) ** 2 + (y - city.y) ** 2;
      if (squared < distance) {
        distance = squared;
        nearest = { x: x, y: y };
      }
    }
    if (!nearest) {
      toast('地图上没有可供迁移的空置陆地');
      return;
    }
    if (moveObject('city', city, nearest)) {
      centerMapPoint(city);
      toast('已将「' + city.name + '」迁移到附近陆地，可撤销');
    }
  }

  function rerollCities() {
    if (!model) return;
    if (!canEditObject('city')) {
      toast('显示并解锁城邦图层后即可重排位置');
      return;
    }
    if (!model.cities.length) {
      toast('当前地图没有城邦，请先生成世界或手动放置城邦');
      return;
    }
    const lockedCities = model.cities.filter(function (c) { return !canEditObject('city', c); });
    const movableCities = model.cities.filter(function (c) { return canEditObject('city', c); });
    if (!movableCities.length) {
      toast('当前没有可重排的城邦');
      return;
    }
    const slots = computeCitySlots(model, movableCities.length, (Math.random() * 0xFFFFFFFF) >>> 0, lockedCities);
    if (!slots.length) {
      toast('没有找到合适的新城址');
      return;
    }
    const sorted = movableCities.slice().sort(function (a, b) {
      return (b.tier - a.tier) || String(a.name).localeCompare(String(b.name));
    });
    const movable = Math.min(sorted.length, slots.length);
    const items = [];
    for (let i = 0; i < movable; i++) {
      const city = sorted[i];
      const slot = slots[i];
      items.push({
        city: city,
        from: { x: city.x, y: city.y },
        to: { x: slot.x, y: slot.y }
      });
    }
    const cmd = { type: 'cityReroll', items: items };
    applyEdit(cmd, false);
    pushEdit(cmd);
    toast('已重新随机 ' + movable + ' 座城邦的位置' +
      (lockedCities.length ? '，保留 ' + lockedCities.length + ' 座锁定城邦' : ''));
  }

  /* --- 按地形重算自动河流 --- */
  function rebuildRivers() {
    if (!model) return;
    if (!canEditObject('river') || model.rivers.some((item) => item.locked)) {
      toast('显示河流图层并解锁自动河段后即可重算');
      return;
    }
    const request = beginMapRequest();
    const { elev, moist, waterType, temp, cellRegion, regions } = model;
    const input = {
      elev, moist, waterType, temp, cellRegion, regions,
      generatorVersion: model.generation?.generatorVersion ?? worldEngine.GENERATOR_VERSION,
      canvas: { width: CW, height: CH }
    };
    runWorldTask(request, 'rivers', input, function (error, result) {
      try {
        if (!isCurrentMapRequest(request) || activePointerId !== null) return;
        if (error) throw error;
        const meta = result && !Array.isArray(result) ? result : null;
        const rivers = meta ? result.rivers : result;
        applyRecomputedRivers(rivers, meta);
      } catch (error) {
        console.error(error);
        toast('河网重算失败，原河网可继续使用');
      } finally {
        finishMapRequest(request);
      }
    });
  }

  function applyRecomputedRivers(after, meta) {
    const before = model.rivers;
    const stale = riversNeedRebuild(model);
    if (!before.length && !after.length && !stale) {
      toast('当前地形未形成达到汇水阈值的自动河段');
      return;
    }
    const byOutlet = {};
    const previousById = new Map(before.map(function (river) { return [river.id, river]; }));
    for (const river of after) {
      byOutlet[river.outlet] = (byOutlet[river.outlet] || 0) + 1;
      const previous = previousById.get(river.id);
      river.scale = previous?.scale || 1;
      if (previous?.hidden) river.hidden = true;
      if (previous) {
        for (const key of ['notes', 'tags', 'omitFromExport']) if (previous[key]) river[key] = previous[key];
        previousById.delete(river.id);
      }
    }
    const referenced = new Set(model.parent?.shared.filter((entry) => entry.kind === 'river').map((entry) => entry.childId));
    const retained = [...previousById.values()].filter((river) => river.notes || river.tags?.length || referenced.has(river.id))
      .map((river) => ({
        id: river.id, notes: river.notes, tags: river.tags, hidden: river.hidden, omitFromExport: river.omitFromExport,
        points: river.points.map(({ x, y }) => ({ x, y })), linear: true, width: clamp(2.4 * (river.scale || 1), 1, 8)
      }));
    const flooded = model.cities.filter(function (city) { return city.flooded; });
    const locked = model.cities.filter(function (city) { return city.locked; }).length;
    const results = Object.entries(RIVER_OUTLET_LABELS).filter(function ([key]) { return byOutlet[key]; })
      .map(function ([key, label]) { return label + ' ' + byOutlet[key] + ' 段'; });
    const preview = [
      '自动河段 ' + before.length + ' → ' + after.length + ' 段' + (stale ? '（旧河网待重算）' : ''),
      results.length ? results.join(' · ') : before.length ? '应用后会移除全部旧自动河段。' : '当前地形未形成自动河段。',
      '保留 ' + model.customRivers.length + ' 段手绘河和所有城址（' + locked + ' 座已锁定）。'
    ];
    if (retained.length) preview.push(retained.length + ' 段带笔记或继承关系的旧河流会保留为手绘河。');
    if (flooded.length) {
      const names = flooded.slice(0, 5).map(function (city) { return city.name; });
      preview.push(flooded.length + ' 座被淹城邦 · ' + names.join('、') + (flooded.length > names.length ? ' 等' : ''));
    }
    preview.push('应用这次重算？');
    if (!window.confirm(preview.join('\n'))) return;
    const cmd = {
      type: 'riversReplace', before: before, after: after,
      beforeCustom: model.customRivers, afterCustom: [...model.customRivers, ...retained],
      beforeSignature: model.riverSignature, afterSignature: model.hydroSignature, beforeRiverState: riverState()
    };
    if (meta) {
      model.riverNetworks = meta.networks || [];
      model.saltLakes = meta.saltLakes || [];
      model.riverDensity = meta.density;
      const saltIds = new Set(meta.saltIds || []);
      for (const region of model.regions) region.salt = saltIds.has(region.id);
      /* 先指向新河段再命名，签名命中的河网沿用旧名 */
      const saved = model.riverNames || [];
      model.rivers = after;
      const used = new Set([...model.cities.map((city) => city.name), ...markers.map((marker) => marker.name)]);
      worldEngine.nameRivers(model, worldEngine.mulberry32(model.seed ^ 0x9e3779b9), used,
        model.generation?.nameStyle || 'classic', saved);
    }
    cmd.afterRiverState = riverState();
    applyEdit(cmd, false);
    model.riverProximity = worldEngine.rasterizeRivers(model);
    pushEdit(cmd);
    toast('已重算自动河网 · ' + after.length + ' 段 · 可用 Ctrl+Z 撤销');
  }

  /* --- 区域地貌转换 --- */
  function convertRegion(region, target) {
    if (!region || !FORCED_TYPES[target] || !canEditObject('region', region)) return;
    if (region.type === 'ocean') {
      toast('海洋区域不可更改地貌');
      return;
    }
    if (region.type === target) {
      toast('该区域已经是' + REGION_LABELS[target] + '区域');
      return;
    }
    if (!model.forced) model.forced = new Int8Array(GW * GH);
    const th = model.biomeThresholds || defaultBiomeThresholds();
    const swampCap = Math.max(0.012, th.swampElevMax);
    const lowCap = swampCap + 0.02;
    const highCap = Math.max(lowCap + 0.01, Math.min(0.92, th.mountainMin - 0.02));
    const changes = new Map();
    for (let k = 0; k < region.cells.length; k++) {
      const i = region.cells[k];
      const gx = i % GW;
      const gy = (i / GW) | 0;
      changes.set(i, fieldValuesAt(i));
      const jitter = hash2(gx, gy, 2027) - 0.5;
      const wasWater = model.elev[i] <= 0;
      let e = model.elev[i];
      let t = model.temp[i];
      let m = model.moist[i];
      if (target === 'mountain') {
        e = Math.max(e, Math.min(0.9, th.mountainMin + 0.06)) + jitter * 0.05;
        t = t - 0.08;
      } else if (target === 'hill') {
        const hMin = th.hillMin > 0 ? Math.min(th.hillMin + 0.01, highCap) : (lowCap + highCap) * 0.5;
        e = clamp(wasWater ? hMin : Math.max(e, hMin), hMin, highCap) + jitter * 0.02;
        m = clamp(m, th.desertMax + 0.04, th.grassMax);
      } else if (target === 'plateau') {
        const pLow = th.hillMin > 0 ? Math.min(th.hillMin + 0.015, highCap) : (lowCap + highCap) * 0.5;
        const pLevel = clamp(pLow + (highCap - pLow) * 0.55, lowCap, highCap);
        e = pLevel + jitter * 0.012;
        m = clamp(m, th.desertMax + 0.04, th.grassMax);
        t = t - 0.02;
      } else if (target === 'forest') {
        e = clamp(wasWater ? 0.06 : e, lowCap, highCap) + jitter * 0.02;
        m = Math.min(1, th.grassMax + (1 - th.grassMax) * 0.4);
      } else if (target === 'desert') {
        e = clamp(wasWater ? 0.05 : e, lowCap, highCap) + jitter * 0.02;
        m = Math.max(0.02, th.desertMax * 0.5);
        t = Math.max(t, 0.55);
      } else if (target === 'grass') {
        e = clamp(wasWater ? 0.05 : e, lowCap, highCap) + jitter * 0.02;
        m = clamp(th.desertMax + Math.max(0.02, (th.grassMax - th.desertMax) * 0.5), 0.05, 0.95);
      } else if (target === 'swamp') {
        e = Math.max(0.012, Math.min(e, swampCap * 0.6)) + jitter * 0.006;
        m = Math.min(1, th.swampMoistMin + 0.05);
      }
      model.elev[i] = clamp(e, -1, 1);
      model.temp[i] = clamp(t, 0, 1);
      model.moist[i] = clamp(m, 0, 1);
      model.forced[i] = FORCED_TYPES[target];
    }
    const merges = pushFieldCommand(changes);
    render();
    /* 大类只是骨架，真正画出来的是气候细分后的色调：顺便把它报出来，
       免得「转为森林」在湿热处变成雨林色时让人以为改错了 */
    let toneNote = '';
    if (region.cells && region.cells.length) {
      const tone = terrainToneAt(model, region.cells[(region.cells.length / 2) | 0]);
      if (tone && BIOME_ZH[tone] && tone !== target && BIOME_ZH[tone] !== REGION_LABELS[target]) {
        toneNote = '（本区色调：' + BIOME_ZH[tone] + '）';
      }
    }
    toast('已将区域转为' + REGION_LABELS[target] + toneNote +
      (merges > 0 ? '，合并前的名称和参数可通过撤销恢复' : ''));
  }

  /* --- 新增对象 --- */
  function addCityAt(px, py) {
    if (!canEditObject('city')) return;
    const cell = cellIndexAt(px, py);
    if (model.elev[cell] <= 0.004) {
      toast('请选择可建城的陆地');
      return;
    }
    const tier = model.cities.length === 0 ? 2 : 0;
    const city = {
      id: createLocalId(),
      x: px,
      y: py,
      name: nextTownName(tier),
      tier: tier,
      locked: false
    };
    updateCitySite(model, city);
    model.cities.push(city);
    pushEdit({ type: 'add', kind: 'city', item: city, index: model.cities.length - 1 });
    render();
    selectObject('city', city, cell);
    toast('已建立城邦「' + city.name + '」，可在控制面板改名或调整级别');
  }

  function addMarkerAt(px, py) {
    if (!canEditObject('marker')) return;
    const marker = {
      id: createLocalId(),
      x: px,
      y: py,
      name: makeLandmarkName(mulberry32((Math.random() * 0xFFFFFFFF) >>> 0), new Set()),
      type: 'landmark',
      size: 1
    };
    markers.push(marker);
    pushEdit({ type: 'add', kind: 'marker', item: marker, index: markers.length - 1 });
    render();
    selectObject('marker', marker);
    toast('已放置地标「' + marker.name + '」，可在控制面板改名');
  }

  /* ================================================================
   * 右键对象菜单
   * ================================================================ */
  const CTX_LABELS = { city: '城邦', marker: '地标', river: '河流', road: '道路', region: '区域', district: '行政区' };

  function closeContextMenu() {
    if (!el.ctxMenu) return;
    el.ctxMenu.hidden = true;
  }

  function addMenuItem(label, key, run, danger) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ctx-item' + (danger ? ' danger' : '');
    button.setAttribute('role', 'menuitem');
    const text = document.createElement('span');
    text.textContent = label;
    button.appendChild(text);
    if (key) {
      const hint = document.createElement('span');
      hint.className = 'ctx-key';
      hint.textContent = key;
      button.appendChild(hint);
    }
    button.addEventListener('click', function () {
      closeContextMenu();
      run();
    });
    el.ctxItems.appendChild(button);
    return button;
  }

  function addMenuSeparator() {
    const line = document.createElement('div');
    line.className = 'ctx-sep';
    el.ctxItems.appendChild(line);
  }

  function pushObjectPatch(obj, patch) {
    const before = {};
    for (const key of Object.keys(patch)) before[key] = obj[key];
    for (const key of Object.keys(patch)) obj[key] = patch[key];
    pushEdit({ type: 'objectPatch', obj: obj, before: before, after: { ...patch } });
    if (selection) syncSelectionCard();
    render();
  }

  function openContextMenu(clientX, clientY, point, hit) {
    if (!el.ctxMenu || !model) return;
    el.ctxItems.replaceChildren();
    if (hit && hit.obj) {
      const obj = hit.obj;
      const kind = hit.kind;
      selectObject(kind, obj);
      const label = kind === 'region' ? (REGION_LABELS[obj.type] || '区域') : (CTX_LABELS[kind] || '对象');
      el.ctxTitle.textContent = label + ' · ' + (obj.name || '未命名');
      addMenuItem('重命名…', '', function () {
        const next = window.prompt('新名称', obj.name || '');
        if (next === null) return;
        const name = String(next).trim();
        if (!name || name === obj.name) return;
        pushObjectPatch(obj, { name: name });
      });
      if (kind === 'region') {
        addMenuSeparator();
        addMenuItem('运行地图体检', '', function () { setPanelView('display'); runHealthCheck({ toast: true }); });
        addMenuItem('在此放置地标', '', function () { addMarkerAt(point.x, point.y); });
      } else {
        addMenuItem(obj.locked ? '解锁对象' : '锁定对象', '', function () {
          pushObjectPatch(obj, { locked: !obj.locked });
          toast(obj.locked ? '已锁定，不随重排移动' : '已解锁');
        });
        addMenuItem(obj.hidden ? '显示对象' : '隐藏对象', '', function () {
          pushObjectPatch(obj, { hidden: !obj.hidden });
        });
        addMenuSeparator();
        addMenuItem('删除对象', 'Delete', function () { deleteSelection(); }, true);
      }
    } else {
      el.ctxTitle.textContent = '地图操作';
      addMenuItem('在此放置城邦', '', function () { addCityAt(point.x, point.y); });
      addMenuItem('在此放置地标', '', function () { addMarkerAt(point.x, point.y); });
      addMenuSeparator();
      addMenuItem('运行地图体检', '', function () { setPanelView('display'); runHealthCheck({ toast: true }); });
      addMenuItem('打开导出工作区', '', function () { openExportStudio(); });
      addMenuItem('全屏编辑', '', function () {
        if (document.fullscreenElement) {
          if (document.exitFullscreen) document.exitFullscreen();
        } else if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen();
        }
      });
    }
    el.ctxMenu.hidden = false;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const width = el.ctxMenu.offsetWidth || 210;
    const height = el.ctxMenu.offsetHeight || 200;
    el.ctxMenu.style.left = Math.max(8, Math.min(clientX, vw - width - 8)) + 'px';
    el.ctxMenu.style.top = Math.max(8, Math.min(clientY, vh - height - 8)) + 'px';
  }

  canvas.addEventListener('contextmenu', function (event) {
    if (!model) return;
    event.preventDefault();
    const point = eventToCanvas(event);
    openContextMenu(event.clientX, event.clientY, point, hitTest(point.x, point.y));
  });

  window.addEventListener('pointerdown', function (event) {
    if (!el.ctxMenu || el.ctxMenu.hidden) return;
    if (el.ctxMenu.contains && el.ctxMenu.contains(event.target)) return;
    closeContextMenu();
  }, true);

  /* ================================================================
   * 快捷键层
   * ================================================================ */
  function openShortcutSheet() {
    if (!el.shortcutSheet) return;
    el.shortcutSheet.hidden = false;
  }

  function closeShortcutSheet() {
    if (!el.shortcutSheet) return;
    el.shortcutSheet.hidden = true;
  }

  if (el.shortcutClose) el.shortcutClose.addEventListener('click', closeShortcutSheet);
  if (el.shortcutScrim) el.shortcutScrim.addEventListener('click', closeShortcutSheet);

  /* ================================================================
   * 局部重算与同海岸线变体
   * ================================================================ */
  function smoothNoise(gx, gy, size, salt) {
    const x = gx / size;
    const y = gy / size;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const tx = x - x0;
    const ty = y - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const a = hash2(x0, y0, salt);
    const b = hash2(x0 + 1, y0, salt);
    const c = hash2(x0, y0 + 1, salt);
    const d = hash2(x0 + 1, y0 + 1, salt);
    return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
  }

  function relocateDrownedCities(limit) {
    const moves = [];
    const maxR = limit || 26;
    const cellW = CW / (GW - 1);
    const cellH = CH / (GH - 1);
    for (const city of model.cities) {
      updateCitySite(model, city);
      if (model.elev[city.cell] > 0) continue;
      const cx = city.cell % GW;
      const cy = (city.cell / GW) | 0;
      let found = -1;
      for (let r = 1; r <= maxR && found < 0; r++) {
        for (let dy = -r; dy <= r && found < 0; dy++) {
          for (let dx = -r; dx <= r && found < 0; dx++) {
            if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
            const x = cx + dx;
            const y = cy + dy;
            if (x < 1 || y < 1 || x >= GW - 1 || y >= GH - 1) continue;
            const i = y * GW + x;
            if (model.elev[i] > 0) found = i;
          }
        }
      }
      if (found < 0) continue;
      const before = { x: city.x, y: city.y };
      city.x = (found % GW) * cellW;
      city.y = ((found / GW) | 0) * cellH;
      updateCitySite(model, city);
      moves.push({ city: city, before: before, after: { x: city.x, y: city.y } });
    }
    return moves;
  }

  /* 把一条河按“是否落在框内”切成若干点段。
     框外的旧河原样留着，框内换成本次重算出的新河道，两截再缝合。 */
  function splitRiverByBox(river, box, keepInside, origin) {
    const pts = river.points || [];
    const runs = [];
    if (pts.length < 2) return runs;
    const stepX = CW / (GW - 1);
    const stepY = CH / (GH - 1);
    let run = null;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const gx = Math.round(p.x / stepX);
      const gy = Math.round(p.y / stepY);
      const inside = gx >= box.gx0 && gx <= box.gx1 && gy >= box.gy0 && gy <= box.gy1;
      if (inside === keepInside) {
        if (!run) {
          run = { points: [], origin: origin };
          runs.push(run);
        }
        run.points.push({ x: p.x, y: p.y, w: p.w });
        if (i === pts.length - 1) run.tail = true;
      } else if (run) {
        run = null;
      }
    }
    const kept = runs.filter(function (item) { return item.points.length >= 2; });
    if (!kept.length) return kept;
    for (let i = 0; i < kept.length; i++) {
      kept[i].scale = river.scale || 1;
      kept[i].derived = true;
      /* 名字只跟最后一段走，避免同一条河被标两次 */
      kept[i].name = i === kept.length - 1 ? river.name : undefined;
      /* 出流量只认真正包含原终点的段，被截断的段不能冒称入海 */
      kept[i].outlet = kept[i].tail ? river.outlet : undefined;
    }
    return kept;
  }

  /* 端点就近缝合：只连“旧段→新段”与“新段→旧段”，避免把同源段拼成环 */
  function stitchRiverSegments(segments, snapPx) {
    const nodes = segments.map(function (seg) {
      return { seg: seg, prev: -1, next: -1 };
    });
    const pairs = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        const a = nodes[i].seg;
        const b = nodes[j].seg;
        if (a.origin === b.origin) continue;
        const from = a.points[a.points.length - 1];
        const to = b.points[0];
        const gap = Math.hypot(from.x - to.x, from.y - to.y);
        if (gap <= snapPx) pairs.push({ from: i, to: j, gap: gap });
      }
    }
    pairs.sort(function (x, y) { return x.gap - y.gap; });

    function rootOf(index) {
      let guard = 0;
      while (nodes[index].prev >= 0 && guard++ <= nodes.length) index = nodes[index].prev;
      return index;
    }

    for (const pair of pairs) {
      const a = nodes[pair.from];
      const b = nodes[pair.to];
      if (a.next >= 0 || b.prev >= 0) continue;
      if (rootOf(pair.from) === rootOf(pair.to)) continue;
      a.next = pair.to;
      b.prev = pair.from;
    }

    const out = [];
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].prev >= 0) continue;
      const points = [];
      let cursor = i;
      let guard = 0;
      let tail = null;
      let name;
      while (cursor >= 0 && guard++ <= nodes.length) {
        const seg = nodes[cursor].seg;
        for (const p of seg.points) {
          const last = points[points.length - 1];
          if (last && Math.abs(last.x - p.x) < 0.01 && Math.abs(last.y - p.y) < 0.01) continue;
          points.push(p);
        }
        if (!name && seg.name) name = seg.name;
        tail = seg;
        cursor = nodes[cursor].next;
      }
      if (points.length < 2) continue;
      out.push({
        id: 'river-patch-' + out.length,
        points: points,
        scale: (tail && tail.scale) || 1,
        derived: true,
        name: name,
        outlet: tail ? tail.outlet : undefined,
        /* 断在选区边界的河段：体检不再按“未入海”报 */
        cut: !(tail && tail.outlet)
      });
    }
    return out;
  }

  function replacePatchedBasins(before, after, box) {
    const groups = [];
    const indexesByCell = new Map();
    const tagged = [];
    function addGroups(rivers, fromNew) {
      const byNetwork = new Map();
      const mapping = [];
      for (const river of rivers) {
        let group = byNetwork.get(river.networkId);
        if (group === undefined) {
          group = groups.length;
          byNetwork.set(river.networkId, group);
          groups.push({ fromNew, neighbors: new Set(), touches: false });
        }
        mapping.push(group);
        for (const cell of river.cells) {
          const x = cell % GW, y = Math.floor(cell / GW);
          if (x >= box.gx0 - 1 && x <= box.gx1 + 1 && y >= box.gy0 - 1 && y <= box.gy1 + 1) groups[group].touches = true;
          let indexed = indexesByCell.get(cell);
          if (!indexed) {
            indexed = [null, null];
            indexesByCell.set(cell, indexed);
          }
          indexed[Number(fromNew)] = group;
        }
      }
      tagged.push({ rivers, mapping, fromNew });
    }
    addGroups(before, false);
    addGroups(after, true);
    for (const [old, next] of indexesByCell.values()) {
      if (old === null || next === null) continue;
      groups[old].neighbors.add(next);
      groups[next].neighbors.add(old);
    }
    const change = new Set(groups.map((group, i) => group.touches ? i : -1).filter((i) => i >= 0));
    for (const group of change) for (const related of groups[group].neighbors) change.add(related);
    const merged = [];
    const oldById = new Map(before.map((river) => [river.id, river]));
    for (const { rivers, mapping, fromNew } of tagged) {
      const index = new Map();
      for (let i = 0; i < rivers.length; i++) {
        if (fromNew !== change.has(mapping[i])) continue;
        index.set(i, merged.length + index.size);
      }
      for (const i of index.keys()) {
        const river = rivers[i];
        const previous = fromNew ? oldById.get(river.id) : null;
        const next = { ...river, outReach: index.get(river.outReach) ?? -1 };
        if (previous) for (const key of ['notes', 'tags', 'hidden', 'locked', 'scale', 'omitFromExport', 'name', 'nameAnchor']) {
          if (previous[key] !== undefined) next[key] = previous[key];
        }
        merged.push(next);
      }
    }
    return merged;
  }

  function nameUpdatedRivers() {
    const used = new Set([...model.cities.map((city) => city.name), ...markers.map((marker) => marker.name)]);
    worldEngine.nameRivers(model, worldEngine.mulberry32(model.seed ^ 0x9e3779b9), used,
      model.generation?.nameStyle || 'classic', model.riverNames);
  }

  function retainRiverEdits(before, after) {
    const remaining = new Map(before.map((river) => [river.id, river]));
    const included = new Set(model.customRivers.map((river) => river.id));
    for (const river of after) {
      const previous = remaining.get(river.id);
      if (!previous) continue;
      for (const key of ['notes', 'tags', 'hidden', 'locked', 'scale', 'omitFromExport']) {
        if (previous[key] !== undefined) river[key] = previous[key];
      }
      remaining.delete(river.id);
    }
    const linked = new Set(model.parent?.shared.filter((entry) => entry.kind === 'river').map((entry) => entry.childId));
    const retained = [];
    for (const river of remaining.values()) {
      if (included.has(river.id) || !(river.notes || river.tags?.length || river.locked || linked.has(river.id))) continue;
      retained.push({ id: river.id, notes: river.notes, tags: river.tags, hidden: river.hidden, locked: river.locked,
        omitFromExport: river.omitFromExport, points: river.points.map(({ x, y }) => ({ x, y })),
        linear: true, width: clamp(2.4 * (river.scale || 1), 1, 8) });
    }
    if (retained.length) model.customRivers = [...model.customRivers, ...retained];
  }

  function applyPatch(bounds) {
    if (!model || busy) return;
    const cellW = CW / (GW - 1);
    const cellH = CH / (GH - 1);
    const gx0 = clamp(Math.floor(bounds.x / cellW), 1, GW - 2);
    const gx1 = clamp(Math.ceil((bounds.x + bounds.width) / cellW), gx0 + 2, GW - 2);
    const gy0 = clamp(Math.floor(bounds.y / cellH), 1, GH - 2);
    const gy1 = clamp(Math.ceil((bounds.y + bounds.height) / cellH), gy0 + 2, GH - 2);
    const w = gx1 - gx0 + 1;
    const h = gy1 - gy0 + 1;
    if (w < 4 || h < 4) {
      toast('选区太小，至少 4 × 4 格');
      return;
    }
    const before = new Float32Array(w * h);
    const after = new Float32Array(w * h);
    const salt = ((model.patchSalt || 0) + 137) >>> 0;
    model.patchSalt = salt;
    const featherWidth = Math.max(2, Math.min(6, Math.floor(Math.min(w, h) / 4)));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const gx = gx0 + x;
        const gy = gy0 + y;
        const i = gy * GW + gx;
        const edge = Math.min(x, y, w - 1 - x, h - 1 - y);
        const fade = smoothstep(0, featherWidth, edge);
        const noise = (smoothNoise(gx, gy, 11, salt) - 0.5) * 1.15 +
          (smoothNoise(gx, gy, 4, salt + 7) - 0.5) * 0.42;
        before[y * w + x] = model.elev[i];
        after[y * w + x] = clamp(model.elev[i] + noise * fade, -1, 1);
        model.elev[i] = after[y * w + x];
      }
    }
    const riverBefore = model.rivers.slice();
    const customBefore = model.customRivers;
    const beforeRiverState = riverState();
    const signatureBefore = model.riverSignature;
    refreshDerived(getRegionSettings(model.regions));
    const moves = relocateDrownedCities();
    /* 全图排水只作为“框内该长哪条河”的参考，落盘时只取框内的新河段 */
    const box = { gx0: gx0, gy0: gy0, gx1: gx1, gy1: gy1 };
    const connected = model.generation?.generatorVersion >= 11;
    const nextRivers = connected && !riverBefore.length && !model.generation.autoRivers ? [] : generateRivers(model);
    const canJoinBasins = connected && riverBefore.every((river) => river.cells?.length && river.outReach !== undefined);
    let riverAfter;
    if (canJoinBasins) {
      riverAfter = replacePatchedBasins(riverBefore, nextRivers, box);
      model.riverNetworks = window.CartographerHydrology.groupConnectedRivers(riverAfter);
    } else {
      const segments = [];
      for (const river of riverBefore) segments.push(...splitRiverByBox(river, box, false, 'old'));
      for (const river of nextRivers) segments.push(...splitRiverByBox(river, box, true, 'new'));
      riverAfter = stitchRiverSegments(segments, Math.max(cellW, cellH) * 2.6);
      model.riverNetworks = [];
    }
    model.rivers = riverAfter;
    if (canJoinBasins) {
      nameUpdatedRivers();
      retainRiverEdits(riverBefore, riverAfter);
    }
    model.riverSignature = model.hydroSignature;
    const afterRiverState = riverState();
    restoreRiverState(afterRiverState);
    pushEdit({
      type: 'patchTerrain',
      rect: { x: gx0, y: gy0, w: w, h: h },
      before: before, after: after,
      riverBefore: riverBefore, riverAfter: riverAfter,
      customBefore, customAfter: model.customRivers,
      signatureBefore: signatureBefore, signatureAfter: model.riverSignature,
      beforeRiverState, afterRiverState,
      cityMoves: moves
    });
    render();
    syncSurfaceTonePanel();
    toast('已重算框内 ' + w + ' × ' + h + ' 格地形，框外河道保持原样' +
      (moves.length ? '，迁移 ' + moves.length + ' 座被淹城邦' : '') + '，可撤销');
  }

  function rerollVariant() {
    if (!model || busy) return;
    if (activePointerId !== null) {
      toast('完成当前操作后再生成变体');
      return;
    }
    const before = {
      temp: model.temp.slice(), moist: model.moist.slice(),
      rivers: model.rivers.slice(), signature: model.riverSignature, riverState: riverState(), customRivers: model.customRivers,
      cityXY: model.cities.map(function (city) { return { x: city.x, y: city.y }; })
    };
    const salt = (Math.random() * 0x7FFFFFFF) >>> 0;
    for (let gy = 0; gy < GH; gy++) {
      for (let gx = 0; gx < GW; gx++) {
        const i = gy * GW + gx;
        const dt = (smoothNoise(gx, gy, 26, salt) - 0.5) * 0.55;
        const dm = (smoothNoise(gx, gy, 19, salt + 3) - 0.5) * 0.65;
        model.temp[i] = clamp(model.temp[i] + dt * (model.elev[i] > 0 ? 1 : 0.35), 0, 1);
        model.moist[i] = clamp(model.moist[i] + dm, 0, 1);
      }
    }
    refreshDerived(getRegionSettings(model.regions));
    const created = [];
    if (!model.cities.length) {
      /* 导入的蓝图或空白世界没有城邦，按当前地形自动规划一批 */
      const geo = identifyContinents(model);
      const habitable = computeHabitable(model);
      model.continents = geo.list.map(function (c) {
        return { id: c.id, area: c.area, cx: c.cx, cy: c.cy, coastal: c.coastal };
      });
      model.cellContinent = geo.ofCell;
      model.habitable = habitable;
      const slots = planSettlements(model, { continents: geo, habitable: habitable, density: 1, seed: salt });
      const used = new Set();
      const rng = mulberry32(salt);
      slots.forEach(function (slot) {
        const city = {
          id: createLocalId(), x: slot.x, y: slot.y, cell: slot.cell,
          name: makeTownName(rng, used, slot.tier, model.generation?.generatorVersion < 11 || slot.coastal), tier: slot.tier,
          coastal: slot.coastal, continent: slot.continent, locked: false
        };
        updateCitySite(model, city);
        model.cities.push(city);
        created.push(city);
      });
    }
    const movable = model.cities.filter(function (city) { return canEditObject('city', city); });
    const locked = model.cities.filter(function (city) { return !canEditObject('city', city); });
    let moved = created.length;
    if (movable.length) {
      const slots = computeCitySlots(model, movable.length, salt, locked);
      for (let i = 0; i < Math.min(movable.length, slots.length); i++) {
        movable[i].x = slots[i].x;
        movable[i].y = slots[i].y;
        updateCitySite(model, movable[i]);
        if (created.indexOf(movable[i]) < 0) moved++;
      }
    }
    relocateDrownedCities();
    const nextRivers = model.generation?.generatorVersion >= 11 && !before.rivers.length && !model.generation.autoRivers
      ? [] : generateRivers(model);
    model.rivers = nextRivers;
    nameUpdatedRivers();
    if (model.generation?.generatorVersion >= 11) retainRiverEdits(before.rivers, nextRivers);
    model.riverSignature = model.hydroSignature;
    const afterRiverState = riverState();
    restoreRiverState(afterRiverState);
    const after = {
      temp: model.temp.slice(), moist: model.moist.slice(),
      rivers: nextRivers.slice(), signature: model.riverSignature, riverState: afterRiverState, customRivers: model.customRivers,
      cityXY: model.cities.map(function (city) { return { x: city.x, y: city.y }; })
    };
    pushEdit({ type: 'variantReroll', cities: model.cities.slice(), created: created, before: before, after: after });
    render();
    toast('已生成同海岸线变体 · 河网重算，' + moved + ' 座城邦重新选址，可撤销');
  }

  if (el.variantBtn) el.variantBtn.addEventListener('click', rerollVariant);

  /* 工具与提示 */
  const TOOL_HINTS = {
    pan: '平移 · 拖动画布。滚轮或双指可缩放。',
    district: '行政边界 · 在图上逐点标出边界，按回车完成。',
    submap: '区域选区 · 按住并拖动框选局部地图。',
    select: '选择：点击地貌区域、城邦、河流或地标进行编辑；拖动城邦/地标可移动；Ctrl+Z 撤销，Ctrl+Shift+Z 重做',
    region: '区域笔：先选中一块地貌区域，再按住拖动扩展它的边界',
    raise: '山脉笔：按住并拖动，抬升地形形成山脊',
    hill: '丘陵笔：按住拖动，把陆地塑造成连绵起伏的丘陵',
    plateau: '高原笔：按住拖动，把高处压平成台面并向周围扩展，形成高原',
    dense: '稠密笔：按住拖动，提高刷过区域的地貌符号密度（不改变地貌类型）',
    sparse: '稀疏笔：按住拖动，降低刷过区域的地貌符号密度（不改变地貌类型）',
    island: '岛屿笔：在海洋上按住拖动，抬高海床生成岛屿与陆地',
    land: '陆地笔：在水域上拖动，把陆地扩展到海洋或湖泊中，并延续岸边地貌',
    water: '水域笔：在陆地上拖动，把水域扩展到陆地中；连通海洋会成为海，内陆低地会成为湖',
    lake: '湖泊笔：在内陆按住拖动，挖出封闭的湖泊',
    smooth: '平滑笔：按住拖动，柔化局部地形起伏',
    flatten: '压平笔：按住拖动，把地形压向落笔处的海拔',
    forest: '森林笔：按住并拖动，让土地更湿润、林木繁茂',
    desert: '荒漠笔：按住并拖动，让土地变得干旱',
    swamp: '沼泽笔：按住并拖动，形成低洼湿地区域',
    grass: '草原笔：按住并拖动，让植被回到草原状态',
    river: '河流笔：按住拖动绘制一条新河流，松开后可调宽度',
    road: '道路笔：按住拖动绘制一条道路，松开后可调宽度',
    city: '城邦：点击陆地建立城邦；拖动已有城邦可迁移',
    marker: '标注：点击地图放置地标；拖动已有地标可迁移',
    profile: '地形剖面 · 在图上拖一条线，查看高程剖面、累计爬升与距离。',
    patch: '局部重算 · 框中一块区域重掷地形与河道；框外的地形、河流与城邦不受影响。'
  };

  function applyToolHint() {
    el.inspect.textContent = TOOL_HINTS[state.tool] || '';
  }

  /* 悬浮说明：指针移到带 data-tip 的按钮上时显示，自动避开视口边缘 */
  function initHoverTips() {
    const tip = document.getElementById('hoverTip');
    if (!tip) return;
    let current = null;

    function hide() {
      current = null;
      tip.classList.remove('show');
      tip.setAttribute('aria-hidden', 'true');
    }

    function show(target) {
      const text = target.getAttribute('data-tip');
      if (!text) { hide(); return; }
      current = target;
      tip.textContent = text;
      tip.setAttribute('aria-hidden', 'false');
      tip.classList.add('show');
      const rect = target.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      const margin = 8;
      let left = rect.left + rect.width / 2 - box.width / 2;
      left = clamp(left, margin, Math.max(margin, window.innerWidth - box.width - margin));
      let top = rect.bottom + 8;
      if (top + box.height > window.innerHeight - margin) top = rect.top - box.height - 8;
      if (top < margin) top = margin;
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    }

    document.addEventListener('pointerover', function (e) {
      const target = e.target && e.target.closest ? e.target.closest('[data-tip]') : null;
      if (!target || target.classList.contains('tip-btn')) { hide(); return; }
      if (current === target) return;
      show(target);
    });
    document.addEventListener('pointerout', function () {
      if (!current) return;
      hide();
    });
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);

    Array.prototype.forEach.call(el.toolGrid.querySelectorAll('button[data-tool]'), function (b) {
      const hint = TOOL_HINTS[b.dataset.tool];
      if (hint) b.setAttribute('data-tip', hint);
    });
  }

  function toolCursor() {
    const tool = state.tool;
    if (tool === 'pan') return 'grab';
    if (tool === 'district' || tool === 'submap' || tool === 'profile' || tool === 'patch') return 'crosshair';
    return isBrushTool(tool) ? 'none' : tool === 'select' ? 'default' :
      (tool === 'river' || tool === 'road') ? 'crosshair' : 'copy';
  }

  function setTool(tool) {
    cancelPointerInteraction();
    boundaryDraft = tool === 'district' ? { points: [] } : null;
    moveTarget = null;
    if (tool !== 'patch' && patchDraft) {
      patchDraft = null;
      drawSelectionOverlay();
    }
    if (tool !== 'profile' && profileDraft) {
      profileDraft = null;
      profileResult = null;
      if (el.profilePanel) el.profilePanel.hidden = true;
    }
    state.tool = tool;
    el.quickSelect.setAttribute('aria-pressed', String(tool === 'select'));
    el.quickPan.setAttribute('aria-pressed', String(tool === 'pan'));
    el.canvasTool.textContent = (TOOL_HINTS[tool] || tool).split(/[：·]/, 1)[0].trim();
    const isBrush = isBrushTool(tool);
    Array.prototype.forEach.call(el.toolGrid.querySelectorAll('button[data-tool]'), function (b) {
      b.classList.toggle('active', b.dataset.tool === tool);
    });
    el.brushFields.style.display = isBrush ? '' : 'none';
    syncBrushDock();
    canvas.style.cursor = spaceDown ? 'grab' : toolCursor();
    const pill = {
      region: '区域笔 · 按住拖动',
      raise: '山脉笔 · 按住拖动',
      hill: '丘陵笔 · 按住拖动',
      plateau: '高原笔 · 按住拖动',
      dense: '稠密笔 · 按住拖动',
      sparse: '稀疏笔 · 按住拖动',
      island: '岛屿笔 · 按住拖动',
      land: '陆地笔 · 按住拖动',
      water: '水域笔 · 按住拖动',
      lake: '湖泊笔 · 按住拖动',
      smooth: '平滑笔 · 按住拖动',
      flatten: '压平笔 · 按住拖动',
      forest: '森林笔 · 按住拖动',
      desert: '荒漠笔 · 按住拖动',
      swamp: '沼泽笔 · 按住拖动',
      grass: '草原笔 · 按住拖动',
      river: '河流笔 · 拖动绘制',
      road: '道路笔 · 拖动绘制',
      city: '城邦 · 点击陆地建立',
      marker: '标注 · 点击放置'
    };
    el.annotHint.hidden = !pill[tool];
    if (pill[tool]) el.annotHint.textContent = pill[tool];
    syncWorldTools();
    drawSelectionOverlay();
    applyToolHint();
  }

  el.toolGrid.addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-tool]');
    if (!btn) return;
    setTool(btn.dataset.tool);
  });

  function setBrushSize(value) {
    const numeric = Number(value);
    state.brush = clamp(Number.isFinite(numeric) ? numeric : 34, 12, 72);
    el.brushSlider.value = state.brush;
    el.brushVal.textContent = state.brush;
    if (el.dockBrush) {
      el.dockBrush.value = state.brush;
      el.dockBrushVal.textContent = state.brush;
    }
  }

  function setBrushStrength(value) {
    const numeric = Number(value);
    state.brushStrength = clamp((Number.isFinite(numeric) ? numeric : 100) / 100, 0.2, 2);
    const pct = Math.round(state.brushStrength * 100);
    el.brushStrength.value = pct;
    el.brushStrengthVal.textContent = pct + '%';
    if (el.dockBrushStrength) {
      el.dockBrushStrength.value = pct;
      el.dockBrushStrengthVal.textContent = pct + '%';
    }
  }

  function setBrushHardness(value) {
    const numeric = Number(value);
    state.brushHardness = clamp((Number.isFinite(numeric) ? numeric : 50) / 100, 0, 1);
    const pct = Math.round(state.brushHardness * 100);
    el.brushHardness.value = pct;
    el.brushHardnessVal.textContent = pct + '%';
    if (el.dockBrushHardness) {
      el.dockBrushHardness.value = pct;
      el.dockBrushHardnessVal.textContent = pct + '%';
    }
  }

  function syncBrushDock() {
    if (!el.brushDock) return;
    const show = isBrushTool(state.tool);
    el.brushDock.hidden = !show;
    if (!show) return;
    el.dockBrush.value = state.brush;
    el.dockBrushVal.textContent = state.brush;
    el.dockBrushStrength.value = Math.round(state.brushStrength * 100);
    el.dockBrushStrengthVal.textContent = Math.round(state.brushStrength * 100) + '%';
    el.dockBrushHardness.value = Math.round(state.brushHardness * 100);
    el.dockBrushHardnessVal.textContent = Math.round(state.brushHardness * 100) + '%';
  }

  el.brushSlider.addEventListener('input', function () {
    setBrushSize(el.brushSlider.value);
  });
  el.brushStrength.addEventListener('input', function () {
    setBrushStrength(el.brushStrength.value);
  });
  el.brushHardness.addEventListener('input', function () {
    setBrushHardness(el.brushHardness.value);
  });

  if (el.dockBrush) {
    el.dockBrush.addEventListener('input', function () { setBrushSize(el.dockBrush.value); });
    el.dockBrushStrength.addEventListener('input', function () { setBrushStrength(el.dockBrushStrength.value); });
    el.dockBrushHardness.addEventListener('input', function () { setBrushHardness(el.dockBrushHardness.value); });
  }

  el.undoBtn.addEventListener('click', undo);
  el.redoBtn.addEventListener('click', redo);
  el.rerollCitiesBtn.addEventListener('click', rerollCities);
  /* 自动道路网：城邦最小生成树 + 地形成本 A* */
  function roadTravelDays(road) {
    if (!road || !road.points || road.points.length < 2) return 0;
    let px = 0;
    for (let i = 1; i < road.points.length; i++) {
      px += Math.hypot(road.points[i].x - road.points[i - 1].x, road.points[i].y - road.points[i - 1].y);
    }
    const widthKm = model && model.scale ? model.scale.widthKm : null;
    return routing.travelDays(px, widthKm, CW, 30);
  }

  function autoRouteRoads() {
    if (!model || busy || savingLinked) return;
    if (activePointerId !== null) {
      toast('完成当前操作后再铺设道路');
      return;
    }
    if (!canEditObject('road')) {
      toast('显示并解锁道路图层后即可铺设');
      return;
    }
    if (model.cities.length < 2) {
      toast('至少需要两座城邦才能铺设道路');
      return;
    }
    let result;
    try {
      result = routing.network({ model: model, cities: model.cities, GW: GW, GH: GH, CW: CW, CH: CH });
    } catch (error) {
      console.error(error);
      toast('道路寻路失败，请重试');
      return;
    }
    if (!result.legs.length) {
      toast('没有找到可行路线');
      return;
    }
    const sx = CW / (GW - 1);
    const sy = CH / (GH - 1);
    const widthKm = model.scale ? model.scale.widthKm : null;
    const before = model.roads.slice();
    const roads = result.legs.map(function (leg) {
      const points = [];
      for (let k = 0; k < leg.cells.length; k += 4) {
        const cell = leg.cells[k];
        points.push({ x: (cell % GW) * sx, y: ((cell / GW) | 0) * sy });
      }
      const last = leg.cells[leg.cells.length - 1];
      points.push({ x: (last % GW) * sx, y: ((last / GW) | 0) * sy });
      return {
        id: createLocalId(),
        points: points,
        width: 2.4,
        auto: true,
        crossing: leg.water > 0 ? 'ferry' : undefined
      };
    });
    model.roads = before.concat(roads);
    pushEdit({ type: 'roadsBatch', before: before, after: model.roads.slice() });
    render();
    const totalKm = result.totalPx * (widthKm ? widthKm / CW : 1.5);
    const longest = result.legs.reduce(function (max, leg) {
      return Math.max(max, routing.travelDays(leg.px, widthKm, CW, 30));
    }, 0);
    toast('已铺设 ' + roads.length + ' 条道路 · 总里程约 ' + Math.round(totalKm) + ' km · 最长路段约 ' +
      Math.max(1, Math.round(longest)) + ' 天' + (result.waterLegs ? ' · 含 ' + result.waterLegs + ' 条跨水' : ''));
  }

  function renameByStyle(styleId) {
    if (!model) return;
    const style = naming.STYLES.some(function (item) { return item.id === styleId; }) ? styleId : 'classic';
    const rng = mulberry32((model.seed ^ 0x9e3779b9) >>> 0);
    const used = new Set();
    const changes = [];
    for (const city of model.cities) {
      city.id ||= createLocalId();
      changes.push({ kind: 'city', id: city.id, item: city, before: city.name || '',
        after: naming.make(style, 'city', rng, used) });
    }
    for (const marker of markers) {
      marker.id ||= createLocalId();
      changes.push({ kind: 'marker', id: marker.id, item: marker, before: marker.name || '',
        after: naming.make(style, 'landmark', rng, used) });
    }
    if (!changes.length) {
      toast('当前没有可重命名的对象');
      return;
    }
    for (const change of changes) change.item.name = change.after;
    pushEdit({ type: 'batchNames', items: changes });
    if (selection) syncSelectionCard();
    render();
    toast('已按「' + naming.label(style) + '」重命名 ' + changes.length + ' 个对象，可撤销');
  }

  el.rebuildRiversBtn.addEventListener('click', rebuildRivers);
  el.autoRoadsBtn.addEventListener('click', autoRouteRoads);
  el.renameBtn.addEventListener('click', function () { renameByStyle(el.nameStyle.value); });
  el.findFloodedCityBtn.addEventListener('click', findFloodedCity);
  el.relocateCityBtn.addEventListener('click', relocateFloodedCity);
  el.autoRivers.addEventListener('change', function () {
    state.autoRivers = el.autoRivers.checked;
    markParamsDirty();
    if (model) {
      markChanged();
      scheduleAutosave();
    }
    toast(state.autoRivers
      ? '已开启：下次生成世界时自动布置河流；当前地图可用「按地形重算河流」'
      : '已关闭生成时的自动河流');
  });

  /* 选区编辑 */
  el.selName.addEventListener('change', function () {
    if (!selection || !canEditObject(selection.kind, selection.obj)) return;
    if (selection.kind === 'region') {
      const value = el.selName.value.trim();
      const from = selection.obj.name || '';
      if (value === from) return;
      pushEdit({ type: 'regionName', uid: identifyRegion(selection.obj, selection.cell), from: from, to: value });
      selection.obj.name = value;
      render();
      return;
    }
    if (!building.PLACE_KINDS.has(selection.kind) && selection.kind !== 'district') return;
    const value = el.selName.value.trim();
    const from = selection.obj.name || '';
    if (value === from) {
      el.selName.value = from;
      return;
    }
    pushEdit({ type: 'prop', kind: selection.kind, item: selection.obj, key: 'name', from: from, to: value });
    selection.obj.name = value;
    render();
  });

  el.selRerollName.addEventListener('click', function () {
    if (!selection || !canEditObject(selection.kind, selection.obj)) return;
    const kind = selection.kind;
    if (kind !== 'city' && kind !== 'marker') return;
    const obj = selection.obj;
    const name = kind === 'city' ? nextTownName(obj.tier) : nextLandmarkName();
    const from = obj.name || '';
    if (name === from) return;
    pushEdit({ type: 'prop', kind: kind, item: obj, key: 'name', from: from, to: name });
    obj.name = name;
    el.selName.value = name;
    render();
  });

  el.selTier.addEventListener('change', function () {
    if (selection?.kind !== 'city' || !canEditObject('city', selection.obj)) return;
    const city = selection.obj;
    const to = Number(el.selTier.value);
    if (to === city.tier) return;
    pushEdit({ type: 'prop', kind: 'city', item: city, key: 'tier', from: city.tier, to: to });
    city.tier = to;
    render();
    syncSelectionCard();
  });

  el.cityLock.addEventListener('change', function () {
    if (!selection || selection.kind === 'region' || state.layerPolicies[selection.kind]?.locked) return;
    const { kind, obj } = selection;
    const to = el.cityLock.checked;
    const from = !!obj.locked;
    if (to === from) return;
    const cmd = { type: 'prop', kind, item: obj, key: 'locked', from, to,
      target: kind === 'river' ? riverArrayOf(obj).target : undefined };
    applyEdit(cmd, false);
    pushEdit(cmd);
    toast(to ? '已锁定对象' : '已解锁对象');
  });

  el.markerType.addEventListener('change', function () {
    if (selection?.kind !== 'marker' || !canEditObject('marker', selection.obj)) return;
    const to = el.markerType.value;
    const from = selection.obj.type || 'landmark';
    if (to === from) return;
    pushEdit({ type: 'prop', kind: 'marker', item: selection.obj, key: 'type', from: from, to: to });
    selection.obj.type = to;
    render();
    syncSelectionCard();
  });

  el.selMarkerSize.addEventListener('change', function () {
    if (selection?.kind !== 'marker' || !canEditObject('marker', selection.obj)) return;
    const mk = selection.obj;
    const to = nearestMarkerSize(el.selMarkerSize.value);
    const from = clamp(Number(mk.size) || 1, 0.75, 2);
    el.selMarkerSize.value = String(to);
    if (to === from) return;
    pushEdit({ type: 'prop', kind: 'marker', item: mk, key: 'size', from: from, to: to });
    mk.size = to;
    render();
  });

  el.regionConvert.addEventListener('change', function () {
    if (!selection || selection.kind !== 'region') return;
    const target = el.regionConvert.value;
    el.regionConvert.value = '';
    if (target) convertRegion(selection.obj, target);
  });

  function deleteSelection() {
    if (!selection || !canEditObject(selection.kind, selection.obj)) return;
    const kind = selection.kind;
    if (kind === 'region') return;
    const obj = selection.obj;
    let list;
    let target;
    if (kind === 'river') {
      const found = riverArrayOf(obj);
      list = found.list;
      target = found.target;
    } else {
      list = listFor(kind);
    }
    const index = list.indexOf(obj);
    if (index < 0) return;
    const members = kind === 'district' ? [...model.cities, ...markers].filter((place) => place.districtId === obj.id) : undefined;
    const cmd = { type: 'remove', kind, item: obj, index, target, members };
    applyEdit(cmd, false);
    pushEdit(cmd);
    const label = kind === 'city' ? '城邦「' + displayNameOf(obj, 'city') + '」' :
      kind === 'marker' ? '地标「' + displayNameOf(obj, 'marker') + '」' :
      kind === 'river' ? '河流' : kind === 'district' ? '行政区「' + obj.name + '」' : '道路';
    toast('已删除' + label);
  }

  el.selDelete.addEventListener('click', deleteSelection);

  el.selClose.addEventListener('click', clearSelection);
  if (el.inspectorClose) el.inspectorClose.addEventListener('click', clearSelection);

  el.selVisibility.addEventListener('click', function () {
    if (!selection || selection.kind === 'region') return;
    const { kind, obj } = selection;
    const key = workbench.layers[kind].visibility;
    if (!state[key]) {
      state[key] = true;
      el[DISPLAY_TOGGLES[key]].checked = true;
      renderDisplayChange();
      if (!obj.hidden) return;
    }
    const cmd = { type: 'prop', kind, item: obj, key: 'hidden', from: !!obj.hidden, to: !obj.hidden,
      target: kind === 'river' ? riverArrayOf(obj).target : undefined };
    applyEdit(cmd, false);
    pushEdit(cmd);
  });

  function moveObject(kind, item, point) {
    if (!canEditObject(kind, item)) return false;
    const to = { x: clamp(point.x, 0, CW), y: clamp(point.y, 0, CH) };
    if (kind === 'city' && model.elev[cellIndexAt(to.x, to.y)] <= 0.004) {
      toast('请选择可建城的陆地');
      return false;
    }
    if (item.x === to.x && item.y === to.y) return true;
    const cmd = { type: 'move', kind, item, from: { x: item.x, y: item.y }, to };
    applyEdit(cmd, false);
    pushEdit(cmd);
    return true;
  }

  el.selMoveBtn.addEventListener('click', function () {
    if (!selection || !['city', 'marker'].includes(selection.kind) || !canEditObject(selection.kind, selection.obj)) return;
    setTool('select');
    moveTarget = selection;
    canvas.focus({ preventScroll: true });
    toast('在地图上点击新位置，按 Esc 取消');
  });

  el.clearMarks.addEventListener('click', function () {
    if (!markers.length) {
      toast('当前没有地标可清除');
      return;
    }
    const before = markers.slice();
    const after = before.filter((marker) => !canEditObject('marker', marker));
    if (after.length === before.length) {
      toast('显示并解锁地标后即可清除');
      return;
    }
    const cmd = { type: 'markersClear', before, after };
    applyEdit(cmd, false);
    pushEdit(cmd);
    toast('已清除 ' + (before.length - after.length) + ' 个地标');
  });

  const TOOL_KEYS = {
    v: 'select', r: 'region', m: 'raise', h: 'hill', u: 'plateau', i: 'island', c: 'land',
    o: 'water', l: 'lake', b: 'smooth', e: 'flatten', f: 'forest', d: 'desert',
    s: 'swamp', g: 'grass', x: 'dense', z: 'sparse', p: 'river', w: 'road', t: 'city', n: 'marker'
  };

  function handleCanvasKeys(event) {
    if (event.target !== canvas || event.ctrlKey || event.metaKey || event.altKey || !model) return false;
    if (event.key === 'Enter') {
      if (boundaryDraft) {
        finishBoundary();
        return true;
      }
      const entries = objectEntries().filter((entry) => canPickObject(entry.kind, entry.obj));
      if (entries.length) {
        const index = entries.findIndex((entry) => entry.obj === selection?.obj);
        const step = event.shiftKey ? -1 : 1;
        const next = index < 0 ? (step > 0 ? 0 : entries.length - 1) : (index + step + entries.length) % entries.length;
        locateObject(entries[next]);
      }
      return true;
    }
    const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
    if (!direction) return false;
    const [x, y] = direction;
    if (selection && ['city', 'marker'].includes(selection.kind) && canEditObject(selection.kind, selection.obj)) {
      const { kind, obj } = selection;
      const step = event.shiftKey ? 10 : 1;
      if (moveObject(kind, obj, { x: obj.x + step * x, y: obj.y + step * y })) {
        el.inspect.textContent = describePoint(obj.x, obj.y);
      }
    } else {
      state.viewX -= 32 * x;
      state.viewY -= 32 * y;
      clampView();
      applyView();
    }
    return true;
  }

  window.addEventListener('keydown', function (e) {
    if (savingLinked) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      toggleCommandPalette();
      return;
    }
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target.isContentEditable) return;
    if (e.key === 'Escape' && el.onboard && !el.onboard.hidden) {
      e.preventDefault();
      closeOnboard(true);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveMapFile();
      return;
    }
    if (activePointerId !== null || usingGesture) {
      if (e.key === 'Escape') cancelPointerInteraction();
      return;
    }
    if (handleCanvasKeys(e)) {
      e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (e.key === 'Escape') {
      if (el.ctxMenu && !el.ctxMenu.hidden) {
        closeContextMenu();
        return;
      }
      if (el.shortcutSheet && !el.shortcutSheet.hidden) {
        closeShortcutSheet();
        return;
      }
      if (el.exportStudio && !el.exportStudio.hidden) {
        closeExportStudio();
        return;
      }
      if (el.gallery && !el.gallery.hidden) {
        closeGallery();
        return;
      }
      clearSelection();
      setTool('select');
      return;
    }
    if (e.key === ' ') {
      if (tag === 'button') return;
      e.preventDefault();
      if (!spaceDown) {
        spaceDown = true;
        if (!panning) canvas.style.cursor = 'grab';
      }
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selection) deleteSelection();
      return;
    }
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      setZoom(state.viewScale * 1.25);
      return;
    }
    if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      setZoom(state.viewScale / 1.25);
      return;
    }
    if (e.key === '0') {
      e.preventDefault();
      resetView();
      return;
    }
    if (e.key === '[' || e.key === ']') {
      e.preventDefault();
      setBrushSize(state.brush + (e.key === ']' ? 4 : -4));
      return;
    }
    if (e.key === '?') {
      e.preventDefault();
      openShortcutSheet();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const key = e.key.toLowerCase();
    if (TOOL_KEYS[key]) {
      e.preventDefault();
      setTool(TOOL_KEYS[key]);
    }
  });

  window.addEventListener('keyup', function (e) {
    if (e.key === ' ') {
      spaceDown = false;
      if (!panning) canvas.style.cursor = toolCursor();
    }
  });

  window.addEventListener('blur', function () {
    spaceDown = false;
    cancelPointerInteraction();
    canvas.style.cursor = toolCursor();
  });

  /* 坐标换算与地形采样 */
  function eventToCanvas(evt) {
    const rect = el.canvasShell.getBoundingClientRect();
    const point = workbench.worldPoint(mapCamera(), evt.clientX - rect.left, evt.clientY - rect.top);
    return { x: clamp(point.x, 0, CW), y: clamp(point.y, 0, CH) };
  }

  function moistureLabel(m) {
    if (m < 0.2) return '干燥';
    if (m < 0.4) return '偏干';
    if (m < 0.65) return '湿润';
    if (m < 0.82) return '潮湿';
    return '很湿';
  }

  function describePoint(px, py, skipBiome) {
    if (!model) return '尚未生成地图';
    const i = cellIndexAt(px, py);
    const e = model.elev[i];
    const t = model.temp[i];
    const m = model.moist[i];
    const parts = ['东 ' + coordinateText(model.scale, px, true), '南 ' + coordinateText(model.scale, py, false)];
    if (!skipBiome) parts.push(BIOME_ZH[terrainToneAt(model, i)] || '陆地');
    if (e <= 0 && model.cellRegion && model.regions) {
      const waterRegion = model.regions[model.cellRegion[i]];
      if (waterRegion && waterRegion.type === 'lake' && waterRegion.salt) {
        parts.push('咸水湖 · 内流 · ' + waterRegion.area + ' 格');
      }
    }
    parts.push(altitudeText(model.scale, e));
    if (e > 0) {
      const zone = t < 0.2 ? '极地' : t < 0.36 ? '寒带' : t < 0.62 ? '温带' : t < 0.8 ? '亚热带' : '热带';
      parts.push(zone, '湿度 ' + Math.round(m * 100) + '%', moistureLabel(m));
    }
    return parts.join(' · ');
  }

  /* 指针交互 */
  function capturePointer(evt) {
    if (canvas.setPointerCapture) {
      try { canvas.setPointerCapture(evt.pointerId); } catch (err) { /* 窗口仍处理 pointerup */ }
    }
  }

  function startPointer(evt) {
    activePointerId = evt.pointerId;
    capturePointer(evt);
  }

  function cancelPointerInteraction(evt, keepTouches = false) {
    if (!evt && !keepTouches) {
      brushPointer = null;
      touchPoints.clear();
      pinch = null;
      usingGesture = false;
    }
    if (activePointerId === null || (evt && evt.pointerId !== activePointerId)) return;
    const pointer = activePointerId;
    activePointerId = null;
    if (!keepTouches && canvas.hasPointerCapture?.(pointer)) canvas.releasePointerCapture(pointer);
    if (stroke) {
      for (const [cell, values] of stroke) applyFieldValues(cell, values);
    }
    if (drag) {
      drag.obj.x = drag.from.x;
      drag.obj.y = drag.from.y;
      if (drag.kind === 'city') drag.obj.cell = drag.from.cell;
    }
    stroke = null;
    drag = null;
    riverDraft = null;
    cropDraft = null;
    pendingPlacement = null;
    panning = null;
    canvas.style.cursor = spaceDown ? 'grab' : toolCursor();
    drawSelectionOverlay();
  }

  function pinchMetrics() {
    const [first, second] = touchPoints.values();
    return {
      x: (first.clientX + second.clientX) / 2,
      y: (first.clientY + second.clientY) / 2,
      distance: Math.max(1, Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY))
    };
  }

  function startPinch() {
    const { x, y, distance } = pinchMetrics();
    const rect = el.canvasShell.getBoundingClientRect();
    pinch = {
      distance, scale: state.viewScale, point: workbench.worldPoint(mapCamera(), x - rect.left, y - rect.top)
    };
  }

  function touchDown(evt) {
    if (activePointerId !== null && !touchPoints.has(activePointerId)) return true;
    touchPoints.set(evt.pointerId, evt);
    capturePointer(evt);
    if (touchPoints.size >= 2) {
      cancelPointerInteraction(null, true);
      if (!pinch) startPinch();
      usingGesture = true;
    }
    return usingGesture;
  }

  function touchMove(evt) {
    if (!touchPoints.has(evt.pointerId)) return false;
    touchPoints.set(evt.pointerId, evt);
    if (pinch) {
      const { x, y, distance } = pinchMetrics();
      const rect = el.canvasShell.getBoundingClientRect();
      anchorView(pinch.point, x - rect.left, y - rect.top, pinch.scale * distance / pinch.distance);
    }
    return usingGesture;
  }

  function touchEnd(evt) {
    if (!touchPoints.delete(evt.pointerId)) return false;
    const consumed = usingGesture;
    if (touchPoints.size >= 2) startPinch();
    else pinch = null;
    if (!touchPoints.size) usingGesture = false;
    return consumed;
  }

  function startDrag(hit, point) {
    if (!canEditObject(hit.kind, hit.obj)) {
      toast('这个对象已锁定，可在属性面板查看');
      return;
    }
    drag = {
      kind: hit.kind, obj: hit.obj,
      from: { x: hit.obj.x, y: hit.obj.y, cell: hit.obj.cell },
      offsetX: hit.obj.x - point.x, offsetY: hit.obj.y - point.y, moved: false
    };
  }

  function paintBrushSample(x, y) {
    stampBrush(x, y);
    octx.beginPath();
    octx.arc(x, y, state.brush * 0.82, 0, Math.PI * 2);
    octx.fillStyle = TOOL_COLOR[state.tool] || TOOL_COLOR.region;
    octx.fill();
  }

  canvas.addEventListener('pointerdown', function (evt) {
    if (!model || busy || savingLinked) return;
    if (evt.pointerType === 'touch' && touchDown(evt)) return;
    if (activePointerId !== null || usingGesture) return;
    if (evt.button === 1 || ((spaceDown || state.tool === 'pan') && evt.button === 0)) {
      evt.preventDefault();
      panning = {
        startX: evt.clientX,
        startY: evt.clientY,
        viewX: state.viewX,
        viewY: state.viewY
      };
      startPointer(evt);
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (evt.button !== undefined && evt.button !== 0) return;
    evt.preventDefault();
    const tool = state.tool;
    const layer = isBrushTool(tool) ? 'region' : workbench.layers[tool] ? tool : null;
    if (layer && !canEditObject(layer)) {
      toast('显示并解锁对应图层后即可编辑');
      return;
    }
    if (tool === 'region' && selection?.kind !== 'region') {
      toast('请先用「选择」工具点选一块地貌区域，再用区域笔扩展它的边界');
      return;
    }
    const p = eventToCanvas(evt);
    paintLast.x = p.x;
    paintLast.y = p.y;
    startPointer(evt);

    if (tool === 'profile') {
      profileDraft = { start: p, end: p };
      profileResult = null;
      drawSelectionOverlay();
      updateProfilePanel();
      return;
    }
    if (tool === 'patch') {
      patchDraft = { start: p, end: p };
      drawSelectionOverlay();
      return;
    }
    if (tool === 'submap') {
      cropDraft = { start: p, end: p };
      drawSelectionOverlay();
      return;
    }
    if (tool === 'district') {
      pendingPlacement = { kind: 'district', x: p.x, y: p.y };
      return;
    }
    if (moveTarget) {
      pendingPlacement = { kind: 'move', target: moveTarget, x: p.x, y: p.y };
      return;
    }

    if (isBrushTool(tool)) {
      beginStroke(p.x, p.y);
      paintBrushSample(p.x, p.y);
      return;
    }

    if (tool === 'river' || tool === 'road') {
      draftKind = tool;
      riverDraft = [{ x: p.x, y: p.y }];
      drawRiverDraft();
      return;
    }

    if (tool === 'select') {
      const hit = hitTest(p.x, p.y, ['city', 'marker', 'river', 'road', 'district', 'region']);
      if (hit) {
        selectObject(hit.kind, hit.obj, hit.cell);
        if (hit.kind === 'city' || hit.kind === 'marker') {
          startDrag(hit, p);
          if (drag) toast(displayNameOf(hit.obj, hit.kind) + ' · 拖动或点选新位置');
        } else if (hit.kind === 'region') {
          toast((REGION_LABELS[hit.obj.type] || '地貌') + '区域 · ' + hit.obj.area + ' 格 · 可在面板调整特征参数');
        } else if (hit.kind === 'road') {
          toast('道路 · 可在面板调整宽度或删除');
        } else if (hit.kind === 'district') {
          toast(hit.obj.name + ' · 可在面板调整颜色或重画边界');
        } else {
          toast('河流 · 可在面板调整河道宽度');
        }
      } else {
        clearSelection();
      }
      return;
    }

    const hit = hitTest(p.x, p.y, tool === 'city' ? ['city'] : ['marker']);
    if (hit) {
      selectObject(hit.kind, hit.obj, hit.cell);
      startDrag(hit, p);
    } else {
      pendingPlacement = { kind: tool, x: p.x, y: p.y };
    }
  });

  canvas.addEventListener('pointermove', function (evt) {
    if (touchMove(evt) || usingGesture) return;
    if (!model || (activePointerId !== null && evt.pointerId !== activePointerId)) return;
    if (panning) {
      state.viewX = panning.viewX + (evt.clientX - panning.startX);
      state.viewY = panning.viewY + (evt.clientY - panning.startY);
      clampView();
      applyView();
      return;
    }
    const p = eventToCanvas(evt);
    const tool = state.tool;
    brushPointer = isBrushTool(tool) ? { clientX: evt.clientX, clientY: evt.clientY } : null;
    if (profileDraft) {
      profileDraft.end = p;
      drawSelectionOverlay();
      updateProfilePanel();
      return;
    }
    if (patchDraft) {
      patchDraft.end = p;
      drawSelectionOverlay();
      return;
    }
    if (cropDraft) {
      cropDraft.end = p;
      drawSelectionOverlay();
      return;
    }

    if (riverDraft) {
      const last = riverDraft[riverDraft.length - 1];
      const dx = p.x - last.x;
      const dy = p.y - last.y;
      if (dx * dx + dy * dy >= 36) {
        riverDraft.push({ x: p.x, y: p.y });
        drawRiverDraft();
      }
      return;
    }

    if (stroke) {
      const dx = p.x - paintLast.x;
      const dy = p.y - paintLast.y;
      const distance = Math.hypot(dx, dy);
      const spacing = 4;
      const steps = Math.floor(distance / spacing);
      if (steps) {
        const unitX = dx / distance * spacing;
        const unitY = dy / distance * spacing;
        for (let i = 0; i < steps; i++) {
          paintLast.x += unitX;
          paintLast.y += unitY;
          paintBrushSample(paintLast.x, paintLast.y);
        }
      }
      return;
    }

    if (drag) {
      drag.obj.x = clamp(p.x + drag.offsetX, 0, CW);
      drag.obj.y = clamp(p.y + drag.offsetY, 0, CH);
      drag.moved = true;
      drawDragGhost();
      el.inspect.textContent = '拖动中 · ' + describePoint(drag.obj.x, drag.obj.y);
      return;
    }

    if (isBrushTool(tool)) {
      drawBrushCursor(p.x, p.y);
      el.inspect.textContent = describePoint(p.x, p.y);
      return;
    }

    if (tool === 'river' || tool === 'road') {
      el.inspect.textContent = '按住拖动绘制' + (tool === 'road' ? '道路' : '河流') + ' · ' + describePoint(p.x, p.y);
      return;
    }

    const hit = hitTest(p.x, p.y, ['city', 'marker', 'river', 'road', 'district', 'region']);
    if (hit) {
      if (hit.kind === 'region') {
        el.inspect.textContent = (REGION_LABELS[hit.obj.type] || '地貌') + '区域 · ' + hit.obj.area +
          ' 格 · 点击选中后可编辑 · ' + describePoint(p.x, p.y, true);
      } else if (hit.kind === 'river') {
        el.inspect.textContent = '河流 · 点击选中后可调整或删除';
      } else if (hit.kind === 'road') {
        el.inspect.textContent = '道路 · 点击选中后可调整或删除';
      } else if (hit.kind === 'district') {
        el.inspect.textContent = hit.obj.name + ' · 行政区';
      } else {
        el.inspect.textContent = (hit.kind === 'city' ? '城邦「' : '地标「') + displayNameOf(hit.obj, hit.kind) + '」 · 点击选中后可编辑';
      }
    } else {
      el.inspect.textContent = describePoint(p.x, p.y);
    }
  });

  function onPointerEnd(evt) {
    if (touchEnd(evt)) return;
    if (activePointerId === null || evt.pointerId !== activePointerId) return;
    activePointerId = null;
    if (panning) {
      panning = null;
      canvas.style.cursor = spaceDown ? 'grab' : toolCursor();
      return;
    }
    if (profileDraft) {
      const end = Number.isFinite(evt.clientX) ? eventToCanvas(evt) : profileDraft.end;
      profileDraft.end = end;
      const span = Math.hypot(end.x - profileDraft.start.x, end.y - profileDraft.start.y);
      if (span < 8) {
        profileDraft = null;
        profileResult = null;
        if (el.profilePanel) el.profilePanel.hidden = true;
        drawSelectionOverlay();
        toast('剖面线过短，请拖长一些');
        return;
      }
      drawSelectionOverlay();
      updateProfilePanel();
      toast('剖面已生成，可导出 PNG 或重新拖拽');
      return;
    }
    if (patchDraft) {
      const end = Number.isFinite(evt.clientX) ? eventToCanvas(evt) : patchDraft.end;
      const bounds = building.patchBounds(patchDraft.start, end);
      patchDraft = null;
      drawSelectionOverlay();
      if (bounds) applyPatch(bounds);
      return;
    }
    if (cropDraft) {
      const end = Number.isFinite(evt.clientX) ? eventToCanvas(evt) : cropDraft.end;
      const bounds = building.cropBounds(cropDraft.start, end);
      cropDraft = null;
      if (bounds) {
        selectedBounds = bounds;
        toast('已选定区域，可查看、导出或创建子图');
      }
      syncWorldTools();
      drawSelectionOverlay();
      return;
    }
    if (pendingPlacement) {
      const { kind, target, x, y } = pendingPlacement;
      pendingPlacement = null;
      if (kind === 'move') {
        if (moveTarget === target && selection === target && moveObject(target.kind, target.obj, { x, y })) {
          moveTarget = null;
          toast('已移动对象，可撤销');
        }
      } else if (kind === 'district') {
        const points = boundaryDraft?.points;
        if (points && points.length < 1024 && !points.some((point) => building.samePoint(point, { x, y }))) {
          points.push({ x, y });
          syncWorldTools();
          drawSelectionOverlay();
        }
      } else if (kind === 'city') addCityAt(x, y);
      else addMarkerAt(x, y);
      return;
    }
    if (riverDraft) {
      const points = simplifyRiver(riverDraft);
      const kind = draftKind;
      riverDraft = null;
      if (points.length >= 2 && canEditObject(kind)) {
        if (kind === 'road') {
          const road = { id: createLocalId(), points: points, width: 3 };
          model.roads.push(road);
          pushEdit({ type: 'add', kind: 'road', item: road, index: model.roads.length - 1 });
          render();
          selectObject('road', road);
          toast('已绘制道路，可在面板调整宽度或删除');
        } else {
          const river = {
            id: createLocalId(),
            points: points,
            width: 2.4
          };
          model.customRivers.push(river);
          pushEdit({ type: 'add', kind: 'river', item: river, index: model.customRivers.length - 1, target: 'custom' });
          render();
          selectObject('river', river);
          toast('已绘制河流，可在面板调整宽度或删除');
        }
      } else {
        clearOverlay();
        if (selection) drawSelectionOverlay();
      }
      return;
    }
    if (stroke) {
      if (!canEditObject('region')) {
        for (const [cell, fields] of stroke) applyFieldValues(cell, fields);
        stroke = null;
        drawSelectionOverlay();
        return;
      }
      commitStroke();
      drag = null;
      return;
    }
    if (drag) {
      const { kind, obj, from, moved } = drag;
      drag = null;
      if (!moved) return;
      const to = { x: obj.x, y: obj.y };
      obj.x = from.x;
      obj.y = from.y;
      if (Math.hypot(to.x - from.x, to.y - from.y) <= 1 || !moveObject(kind, obj, to)) render();
    }
  }

  window.addEventListener('pointerup', onPointerEnd);
  function onPointerCancel(evt) {
    if (!touchEnd(evt)) cancelPointerInteraction(evt);
  }

  window.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('lostpointercapture', onPointerCancel);

  canvas.addEventListener('pointerleave', function () {
    brushPointer = null;
    if (activePointerId === null) {
      clearOverlay();
      if (selection) drawSelectionOverlay();
      applyToolHint();
    }
  });

  /* 导出成图 */
  const TITLE_BAND_HEIGHT = 148;
  /* 标题带高度随画布放大，导出时与地图同比例 */
  const titleBandHeight = () => Math.round(TITLE_BAND_HEIGHT * CANVAS_K);
  const outputChecks = new Map();
  const PAPER_MM = { a4: [297, 210], a3: [420, 297] };
  const PAPER_LABELS = { a4: 'A4', a3: 'A3' };
  let exporting = false;

  function paperMetrics(output) {
    const band = output.title ? titleBandHeight() : 0;
    if (output.paper === 'free') {
      return {
        free: true, pageW: CW * output.scale, pageH: (CH + band) * output.scale,
        mapX: 0, mapY: 0, mapW: CW * output.scale, mapH: (CH + band) * output.scale,
        mapScale: output.scale, band: band, margin: 0
      };
    }
    const size = PAPER_MM[output.paper] || PAPER_MM.a4;
    const landscape = output.orientation !== 'portrait';
    const widthMm = landscape ? size[0] : size[1];
    const heightMm = landscape ? size[1] : size[0];
    const dpi = output.dpi === 150 ? 150 : 300;
    const pageW = Math.round(widthMm / 25.4 * dpi);
    const pageH = Math.round(heightMm / 25.4 * dpi);
    const margin = Math.round((output.margin || 0) / 25.4 * dpi);
    const contentW = Math.max(1, pageW - margin * 2);
    const contentH = Math.max(1, pageH - margin * 2);
    const aspect = CW / Math.max(1, CH + band);
    let mapW = contentW;
    let mapH = mapW / aspect;
    if (mapH > contentH) {
      mapH = contentH;
      mapW = mapH * aspect;
    }
    return {
      free: false, pageW: pageW, pageH: pageH,
      mapX: Math.round((pageW - mapW) / 2), mapY: Math.round((pageH - mapH) / 2),
      mapW: mapW, mapH: mapH, mapScale: mapW / CW, band: band, margin: margin
    };
  }

  /* 导出预览的衬底与刻度跟着界面主题走，否则浅色界面里会嵌一块纯黑、金字也看不清 */
  function previewBackdrop() {
    return state.uiTheme === 'light' ? '#e5dbc4' : '#0f0d0a';
  }

  function previewAccent(alpha) {
    return state.uiTheme === 'light'
      ? 'rgba(122, 92, 34, ' + alpha + ')'
      : 'rgba(201, 168, 106, ' + alpha + ')';
  }

  function renderExportPreview() {
    const preview = el.exportPreview;
    if (!preview || !preview.getContext) return;
    const context = preview.getContext('2d');
    if (!context) return;
    const pw = preview.width || 480;
    const ph = preview.height || 320;
    const metrics = paperMetrics(state.output);
    const view = workbench.outputView(state, state.output);
    const palette = paletteFor(view.style, view.surfaceFamily, view.surfaceOverrides);
    context.clearRect(0, 0, pw, ph);
    context.fillStyle = previewBackdrop();
    context.fillRect(0, 0, pw, ph);
    const pad = 18;
    const availW = Math.max(1, pw - pad * 2);
    const availH = Math.max(1, ph - pad * 2);
    const aspect = metrics.pageW / Math.max(1, metrics.pageH);
    let dw = availW;
    let dh = dw / aspect;
    if (dh > availH) {
      dh = availH;
      dw = dh * aspect;
    }
    const dx = (pw - dw) / 2;
    const dy = (ph - dh) / 2;
    context.fillStyle = 'rgba(0,0,0,0.45)';
    context.fillRect(dx + 4, dy + 5, dw, dh);
    context.fillStyle = rgb(palette.paper);
    context.fillRect(dx, dy, dw, dh);
    const mx = dx + dw * (metrics.mapX / Math.max(1, metrics.pageW));
    const my = dy + dh * (metrics.mapY / Math.max(1, metrics.pageH));
    const mw = dw * (metrics.mapW / Math.max(1, metrics.pageW));
    const mh = dh * (metrics.mapH / Math.max(1, metrics.pageH));
    const bandH = metrics.band ? mh * (titleBandHeight() / Math.max(1, CH + titleBandHeight())) : 0;
    paintPaperPreview(context, metrics, palette, mx, my, mw, mh, bandH);
    context.strokeStyle = previewAccent(0.5);
    context.lineWidth = 1;
    context.strokeRect(dx + 0.5, dy + 0.5, Math.max(1, dw - 1), Math.max(1, dh - 1));
  }

  function paintPaperPreview(context, metrics, palette, x, y, width, height, bandHeight) {
    const map = fullMapOverview(true);
    if (map) context.drawImage(map, x, y + bandHeight, width, Math.max(1, height - bandHeight));
    if (!model || !metrics.band || !bandHeight) return;
    context.save();
    context.translate(x, y);
    context.scale(width / CW, bandHeight / titleBandHeight());
    drawTitleBand(context, model.worldName, model.terrainType, palette, state.output.titleStyle);
    context.restore();
  }

  function syncOutputControls() {
    const output = state.output;
    el.exportPreset.value = output.preset;
    el.exportScale.value = String(output.scale);
    el.exportTitle.checked = output.title;
    if (el.exportPaper) el.exportPaper.value = output.paper;
    if (el.exportOrientation) el.exportOrientation.value = output.orientation;
    if (el.exportDpi) el.exportDpi.value = String(output.dpi);
    if (el.exportMargin) el.exportMargin.value = String(output.margin);
    if (el.exportFrame) el.exportFrame.value = output.frame;
    if (el.exportTitleStyle) el.exportTitleStyle.value = output.titleStyle;
    const metrics = paperMetrics(output);
    if (metrics.free) {
      el.exportDimensions.textContent = metrics.pageW + ' × ' + metrics.pageH + ' 像素';
      if (el.exportPreviewNote) el.exportPreviewNote.textContent = '自由画幅 · 版式预览';
    } else {
      el.exportDimensions.textContent = metrics.pageW + ' × ' + metrics.pageH + ' 像素 · ' +
        (PAPER_LABELS[output.paper] || 'A4') + (output.orientation === 'portrait' ? ' 纵向' : ' 横向') +
        ' · ' + output.dpi + ' DPI';
      if (el.exportPreviewNote) {
        el.exportPreviewNote.textContent = (PAPER_LABELS[output.paper] || 'A4') +
          (output.orientation === 'portrait' ? ' 纵向' : ' 横向') + ' · ' + output.dpi + ' DPI' +
          (output.margin ? ' · 页边距 ' + output.margin + ' mm' : ' · 无页边距');
      }
    }
    if (el.exportScale) el.exportScale.disabled = !metrics.free;
    for (const control of [el.exportOrientation, el.exportDpi, el.exportMargin]) {
      if (control) control.disabled = metrics.free;
    }
    if (state.panelView === 'archive') renderExportPreview();
    const view = workbench.outputView(state, output);
    for (const [key, text] of Object.entries(workbench.outputLayers)) {
      let checkbox = outputChecks.get(key);
      if (!checkbox) {
        const label = document.createElement('label');
        checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.dataset.layer = key;
        const name = document.createElement('span');
        name.textContent = text;
        label.appendChild(checkbox);
        label.appendChild(name);
        el.exportLayers.appendChild(label);
        checkbox.addEventListener('change', function () {
          const active = workbench.outputView(state, { ...state.output, overrides: {} })[key];
          const overrides = { ...state.output.overrides };
          if (active === checkbox.checked) delete overrides[key];
          else overrides[key] = checkbox.checked;
          updateOutput({ ...state.output, overrides });
        });
        outputChecks.set(key, checkbox);
      }
      checkbox.checked = Boolean(view[key]);
    }
  }

  function updateOutput(value) {
    const previousFrame = state.output.frame;
    state.output = workbench.outputSettings(value);
    if (state.output.frame !== previousFrame) {
      overviewCache.delete('gallery');
      requestViewportFrame();
    }
    syncOutputControls();
    if (model) {
      markChanged();
      scheduleAutosave();
    }
  }

  el.exportPreset.addEventListener('change', function () {
    updateOutput({ ...state.output, preset: el.exportPreset.value, overrides: {} });
  });
  el.exportScale.addEventListener('change', function () {
    updateOutput({ ...state.output, scale: Number(el.exportScale.value) });
  });
  el.exportTitle.addEventListener('change', function () {
    updateOutput({ ...state.output, title: el.exportTitle.checked });
  });
  for (const [element, key] of [
    [el.exportPaper, 'paper'], [el.exportOrientation, 'orientation'],
    [el.exportDpi, 'dpi'], [el.exportMargin, 'margin'],
    [el.exportFrame, 'frame'], [el.exportTitleStyle, 'titleStyle']
  ]) {
    if (!element) continue;
    element.addEventListener('change', function () {
      const value = key === 'dpi' || key === 'margin' ? Number(element.value) : element.value;
      updateOutput({ ...state.output, [key]: value });
    });
  }

  /* 标题带：在 1600×1000 设计坐标里排字，再按 k 放大，保证三档版面一致 */
  function drawTitleBand(context, name, terrainType, palette, style = 'center') {
    context.save();
    context.scale(CANVAS_K, CANVAS_K);
    drawTitleBandInk(context, CW / CANVAS_K, name, terrainType, palette, style);
    context.restore();
  }
  function drawTitleBandInk(context, DW, name, terrainType, palette, style = 'center') {
    const subtitle = TERRAIN_SUBTITLE[terrainType] || 'THE KNOWN WORLD';
    context.fillStyle = rgb(palette.paper);
    context.fillRect(0, 0, DW, 148);
    context.textBaseline = 'alphabetic';
    context.fillStyle = rgba(palette.ink, 0.95);
    context.font = '600 44px ' + LABEL_FONT;
    if (style === 'left') {
      context.textAlign = 'left';
      context.fillText(name || 'Unnamed', 72, 76, DW - 220);
      context.fillStyle = rgba(palette.ink, 0.7);
      context.font = 'italic 15px Georgia, "Times New Roman", serif';
      context.fillText(subtitle, 74, 108);
      context.strokeStyle = rgba(palette.ink, 0.35);
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(72, 124);
      context.lineTo(72 + Math.min(430, DW - 144), 124);
      context.stroke();
      context.textAlign = 'right';
      context.fillStyle = rgba(palette.ink, 0.32);
      context.font = '12px ' + LABEL_FONT;
      context.fillText('CARTOGRAPHER’S ATELIER', DW - 72, 124);
      context.textAlign = 'left';
      return;
    }
    if (style === 'cartouche') {
      const boxW = Math.min(660, DW - 200);
      const boxH = 112;
      const x = (DW - boxW) / 2;
      const y = 18;
      context.fillStyle = rgba(palette.paper, 0.96);
      context.fillRect(x, y, boxW, boxH);
      context.strokeStyle = rgba(palette.ink, 0.62);
      context.lineWidth = 1.4;
      context.strokeRect(x, y, boxW, boxH);
      context.strokeStyle = rgba(palette.ink, 0.32);
      context.lineWidth = 0.8;
      context.strokeRect(x + 7, y + 7, boxW - 14, boxH - 14);
      context.fillStyle = rgba(palette.ink, 0.55);
      for (const [cx, cy] of [[x, y], [x + boxW, y], [x, y + boxH], [x + boxW, y + boxH]]) {
        context.save();
        context.translate(cx, cy);
        context.rotate(Math.PI / 4);
        context.fillRect(-3.4, -3.4, 6.8, 6.8);
        context.restore();
      }
      context.textAlign = 'center';
      context.fillStyle = rgba(palette.ink, 0.95);
      context.font = '600 40px ' + LABEL_FONT;
      context.fillText(name || 'Unnamed', DW / 2, y + 60, boxW - 60);
      context.fillStyle = rgba(palette.ink, 0.68);
      context.font = 'italic 14px Georgia, "Times New Roman", serif';
      context.fillText(subtitle, DW / 2, y + 88);
      context.strokeStyle = rgba(palette.ink, 0.3);
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(DW / 2 - 120, y + 98);
      context.lineTo(DW / 2 + 120, y + 98);
      context.stroke();
      context.textAlign = 'left';
      return;
    }
    context.textAlign = 'center';
    context.fillText(name || 'Unnamed', DW / 2, 73, DW - 140);
    context.fillStyle = rgba(palette.ink, 0.73);
    context.font = 'italic 15px Georgia, "Times New Roman", serif';
    context.fillText(subtitle, DW / 2, 108);
    context.strokeStyle = rgba(palette.ink, 0.35);
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(DW / 2 - 180, 126);
    context.lineTo(DW / 2 + 180, 126);
    context.stroke();
    context.textAlign = 'left';
  }

  function exportMap(snapshot = model, landmarks = markers) {
    if (!snapshot || exporting) return;
    if (activePointerId !== null) {
      toast('完成当前笔画或拖动后即可导出');
      return;
    }
    const output = state.output;
    const view = { ...workbench.outputView(state, output), forExport: true };
    if (view.showReference && snapshot.reference && !snapshot.reference.bitmap) {
      toast('参考图尚未可用，可在输出图层中关闭参考图');
      return;
    }
    const metrics = paperMetrics(output);
    const palette = PALETTES[view.style] || PALETTES.parchment;
    const target = makeCanvas(metrics.pageW, metrics.pageH);
    const context = target.getContext('2d');
    const suffix = metrics.free ? (output.scale === 2 ? '-2x' : '') : '-' + output.paper;
    const filename = safeFileName(snapshot.worldName) + suffix + '-map.png';
    exporting = true;
    el.exportBtn.disabled = true;
    function finish(blob) {
      exporting = false;
      el.exportBtn.disabled = false;
      if (!blob) {
        toast('PNG 编码失败，请重试');
        return;
      }
      try {
        downloadBlob(blob, filename);
        toast('已生成 ' + target.width + ' × ' + target.height + ' 像素 PNG');
      } catch (error) {
        console.error(error);
        toast('无法启动 PNG 下载，请重试');
      }
    }
    try {
      if (!metrics.free) {
        context.fillStyle = rgb(palette.paper);
        context.fillRect(0, 0, target.width, target.height);
      }
      context.save();
      context.translate(metrics.mapX, metrics.mapY);
      context.scale(metrics.mapScale, metrics.mapScale);
      if (metrics.band) drawTitleBand(context, snapshot.worldName, snapshot.terrainType, palette, output.titleStyle);
      context.translate(0, metrics.band);
      drawMap(context, snapshot, landmarks, view, metrics.mapScale);
      context.restore();
      target.toBlob(finish, 'image/png');
    } catch (error) {
      console.error(error);
      finish(null);
    } finally {
      baseRasters.delete(snapshot);
      analysisRasters.delete(snapshot);
      featureCanvases.delete(snapshot);
    }
  }

  el.exportBtn.addEventListener('click', () => exportMap());

  /* SVG 与 GeoJSON：栅格底图 + 可编辑文字；几何按对象类型输出 */
  const vector = window.CartographerVector;
  let lastVectorExport = null;
  let lastAiPack = null;

  function svgFont(font) {
    return String(font).replace(/"/g, '&quot;');
  }

  /* 标题带在 1600×1000 设计坐标里生成，再整体缩放 k */
  function svgTitleMarkup(name, terrainType, palette, style) {
    return '<g transform="scale(' + CANVAS_K + ')">' +
      svgTitleInk(CW / CANVAS_K, name, terrainType, palette, style) + '</g>';
  }
  function svgTitleInk(DW, name, terrainType, palette, style) {
    const esc = vector.esc;
    const subtitle = TERRAIN_SUBTITLE[terrainType] || 'THE KNOWN WORLD';
    const title = esc(name || 'Unnamed');
    const sub = esc(subtitle);
    const face = svgFont(LABEL_FONT);
    const ink = rgba(palette.ink, 0.95);
    const inkSoft = rgba(palette.ink, 0.7);
    const out = [];
    out.push('<rect x="0" y="0" width="' + DW + '" height="' + titleBandHeight() +
      '" fill="' + rgb(palette.paper) + '"/>');
    if (style === 'left') {
      out.push('<text x="72" y="76" text-anchor="start" style="font:600 44px ' + face + '" fill="' + ink + '">' + title + '</text>');
      out.push('<text x="74" y="108" text-anchor="start" style="font:italic 15px Georgia,serif" fill="' + inkSoft + '">' + sub + '</text>');
      out.push('<line x1="72" y1="124" x2="' + (72 + Math.min(430, DW - 144)) + '" y2="124" stroke="' +
        rgba(palette.ink, 0.35) + '" stroke-width="1"/>');
      out.push('<text x="' + (DW - 72) + '" y="124" text-anchor="end" style="font:12px ' + face +
        '" fill="' + rgba(palette.ink, 0.32) + '">CARTOGRAPHER’S ATELIER</text>');
      return out.join('');
    }
    if (style === 'cartouche') {
      const boxW = Math.min(660, DW - 200);
      const boxH = 112;
      const x = (DW - boxW) / 2;
      const y = 18;
      out.push('<rect x="' + x + '" y="' + y + '" width="' + boxW + '" height="' + boxH +
        '" fill="' + rgba(palette.paper, 0.96) + '" stroke="' + rgba(palette.ink, 0.62) + '" stroke-width="1.4"/>');
      out.push('<rect x="' + (x + 7) + '" y="' + (y + 7) + '" width="' + (boxW - 14) + '" height="' + (boxH - 14) +
        '" fill="none" stroke="' + rgba(palette.ink, 0.32) + '" stroke-width="0.8"/>');
      const diamonds = [[x, y], [x + boxW, y], [x, y + boxH], [x + boxW, y + boxH]];
      for (const p of diamonds) {
        out.push('<rect x="' + (p[0] - 3.4) + '" y="' + (p[1] - 3.4) + '" width="6.8" height="6.8" fill="' +
          rgba(palette.ink, 0.55) + '" transform="rotate(45 ' + p[0] + ' ' + p[1] + ')"/>');
      }
      out.push('<text x="' + (DW / 2) + '" y="' + (y + 60) + '" text-anchor="middle" style="font:600 40px ' +
        face + '" fill="' + ink + '">' + title + '</text>');
      out.push('<text x="' + (DW / 2) + '" y="' + (y + 88) + '" text-anchor="middle" style="font:italic 14px Georgia,serif" fill="' +
        rgba(palette.ink, 0.68) + '">' + sub + '</text>');
      out.push('<line x1="' + (DW / 2 - 120) + '" y1="' + (y + 98) + '" x2="' + (DW / 2 + 120) + '" y2="' + (y + 98) +
        '" stroke="' + rgba(palette.ink, 0.3) + '" stroke-width="1"/>');
      return out.join('');
    }
    out.push('<text x="' + (DW / 2) + '" y="73" text-anchor="middle" style="font:600 44px ' + face +
      '" fill="' + ink + '">' + title + '</text>');
    out.push('<text x="' + (DW / 2) + '" y="108" text-anchor="middle" style="font:italic 15px Georgia,serif" fill="' +
      rgba(palette.ink, 0.73) + '">' + sub + '</text>');
    out.push('<line x1="' + (DW / 2 - 180) + '" y1="126" x2="' + (DW / 2 + 180) + '" y2="126" stroke="' +
      rgba(palette.ink, 0.35) + '" stroke-width="1"/>');
    return out.join('');
  }

  function exportSvg() {
    if (!model || exporting) return;
    if (activePointerId !== null) {
      toast('完成当前笔画或拖动后即可导出');
      return;
    }
    const output = state.output;
    const view = { ...workbench.outputView(state, output), forExport: true };
    if (view.showReference && model.reference && !model.reference.bitmap) {
      toast('参考图尚未可用，可在输出图层中关闭参考图');
      return;
    }
    const metrics = paperMetrics(output);
    const palette = PALETTES[view.style] || PALETTES.parchment;
    const k = metrics.mapW / CW;
    const bandPx = metrics.band * k;
    const mapTop = metrics.mapY + bandPx;
    const mapHeight = Math.max(1, metrics.mapH - bandPx);
    /* 大画布再乘 2 会开 6400×4000 的离屏画布（约 100MB），最长边压到 5000 */
    const rasterScale = Math.min(2, Math.max(1, Math.round(k)), 5000 / Math.max(CW, CH));
    const recorded = [];
    let href = '';
    exporting = true;
    el.exportBtn.disabled = true;
    try {
      const shot = makeCanvas(Math.round(CW * rasterScale), Math.round(CH * rasterScale));
      const shotContext = shot.getContext('2d');
      shotContext.save();
      shotContext.scale(rasterScale, rasterScale);
      labelRecorder = recorded;
      drawMap(shotContext, model, markers, view, rasterScale, { labelMode: 'record' });
      shotContext.restore();
      /* 大幅面用 JPEG 嵌入，避免纸张噪点让 SVG 体积失控；小幅面保留 PNG 的锐度 */
      href = metrics.mapW > 2200
        ? shot.toDataURL('image/jpeg', 0.92)
        : shot.toDataURL('image/png');
    } catch (error) {
      console.error(error);
      exporting = false;
      el.exportBtn.disabled = false;
      toast('SVG 底图渲染失败，请重试');
      return;
    } finally {
      labelRecorder = null;
      baseRasters.delete(model);
      analysisRasters.delete(model);
      featureCanvases.delete(model);
    }
    const svg = vector.buildSvg({
      page: { width: metrics.pageW, height: metrics.pageH },
      paper: rgb(palette.paper),
      raster: href ? { href: href, x: metrics.mapX, y: mapTop, width: metrics.mapW, height: mapHeight } : null,
      map: { x: metrics.mapX, y: mapTop, scale: k },
      title: metrics.band ? {
        name: model.worldName,
        x: metrics.mapX,
        y: metrics.mapY,
        scale: k,
        markup: svgTitleMarkup(model.worldName, model.terrainType, palette, output.titleStyle)
      } : null,
      labels: recorded,
      halo: rgba(palette.paper, 0.82)
    });
    exporting = false;
    el.exportBtn.disabled = false;
    lastVectorExport = { kind: 'svg', text: svg, labels: recorded.length };
    try {
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
        safeFileName(model.worldName) + '.svg');
      toast('已导出 SVG · ' + recorded.length + ' 条地名可编辑');
    } catch (error) {
      console.error(error);
      toast('SVG 下载失败，请重试');
    }
  }

  function exportGeoJson() {
    if (!model) return;
    const view = { ...workbench.outputView(state, { ...state.output, overrides: {} }), forExport: true };
    let geo;
    try {
      geo = vector.toGeoJson({
        model: model,
        markers: markers,
        CW: CW,
        CH: CH,
        GW: GW,
        GH: GH,
        generatorVersion: worldEngine.GENERATOR_VERSION,
        visible: function (kind, item) { return workbench.visible(view, kind, item); },
        smooth: workbench.pathPoints
      });
    } catch (error) {
      console.error(error);
      toast('GeoJSON 生成失败，请重试');
      return;
    }
    const text = JSON.stringify(geo, null, 2);
    lastVectorExport = { kind: 'geojson', text: text, features: geo.features.length };
    try {
      downloadBlob(new Blob([text], { type: 'application/geo+json' }),
        safeFileName(model.worldName) + '.geojson');
      toast('已导出 GeoJSON · ' + geo.features.length + ' 个要素');
    } catch (error) {
      console.error(error);
      toast('GeoJSON 下载失败，请重试');
    }
  }

  /* ================================================================
   * AI 渲染包：无标注灰度结构图 + 分析文档 + 提示词 + store-only ZIP
   * ================================================================ */
  function renderStructureCanvas(width) {
    const w = Math.max(256, Math.round(width));
    const h = Math.round(w * CH / CW);
    const canvas = makeCanvas(w, h);
    const context = canvas.getContext('2d');
    const img = context.createImageData(w, h);
    const data = img.data;
    const sx = (GW - 1) / Math.max(1, w - 1);
    const sy = (GH - 1) / Math.max(1, h - 1);
    const elev = model.elev;
    const waterDist = model.waterDist;
    const shade = model.shade;
    /* 用陆地高程 97 分位归一，避免少数高峰把整体压成高光 */
    const samples = [];
    let maxE = 0.25;
    for (let i = 0; i < elev.length; i++) {
      if (elev[i] > maxE) maxE = elev[i];
      if (elev[i] > 0 && i % 5 === 0) samples.push(elev[i]);
    }
    samples.sort(function (a, b) { return a - b; });
    /* 陆地高程 10–97 分位拉伸，保证平原与山地都落在可读的灰阶区间 */
    const loE = samples.length ? samples[Math.floor(samples.length * 0.1)] : 0;
    const hiE = samples.length ? samples[Math.floor(samples.length * 0.97)] : maxE;
    const span = Math.max(0.08, hiE - loE);

    for (let y = 0; y < h; y++) {
      const fy = y * sy;
      const gy0 = Math.min(GH - 2, fy | 0);
      const ty = fy - gy0;
      for (let x = 0; x < w; x++) {
        const fx = x * sx;
        const gx0 = Math.min(GW - 2, fx | 0);
        const tx = fx - gx0;
        const i00 = gy0 * GW + gx0;
        const i10 = i00 + 1;
        const i01 = i00 + GW;
        const i11 = i01 + 1;
        const e = elev[i00] * (1 - tx) * (1 - ty) + elev[i10] * tx * (1 - ty) +
          elev[i01] * (1 - tx) * ty + elev[i11] * tx * ty;
        let gray;
        if (e <= 0) {
          const near = (ty < 0.5 ? (tx < 0.5 ? i00 : i10) : (tx < 0.5 ? i01 : i11));
          const wd = waterDist && waterDist[near] >= 0 ? waterDist[near] : 99;
          gray = 70 + 8 * (1 - Math.min(1, wd / 5));
        } else {
          const t = Math.max(0, Math.min(1, (e - loE) / span));
          const sh = shade ? shade[i00] : 0.5;
          gray = (105 + 135 * Math.pow(t, 0.9)) * (0.86 + 0.28 * sh);
        }
        const v = gray < 0 ? 0 : gray > 250 ? 250 : gray;
        const o = (y * w + x) * 4;
        data[o] = v;
        data[o + 1] = v;
        data[o + 2] = v;
        data[o + 3] = 255;
      }
    }
    context.putImageData(img, 0, 0);

    const coast = model.coast || [];
    if (coast.length) {
      context.beginPath();
      for (let i = 0; i < coast.length; i += 4) {
        context.moveTo(coast[i] * w / CW, coast[i + 1] * h / CH);
        context.lineTo(coast[i + 2] * w / CW, coast[i + 3] * h / CH);
      }
      context.lineJoin = 'round';
      context.lineCap = 'round';
      context.strokeStyle = 'rgba(36,36,36,0.86)';
      context.lineWidth = Math.max(1, w / 1100);
      context.stroke();
    }

    const rivers = model.rivers || [];
    const k = w / CW;
    context.strokeStyle = 'rgba(44,44,44,0.95)';
    context.lineCap = 'round';
    for (const river of rivers) {
      const points = river.points || [];
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1];
        const b = points[i];
        context.beginPath();
        context.moveTo(a.x * k, a.y * k);
        context.lineTo(b.x * k, b.y * k);
        context.lineWidth = Math.max(0.9, (a.w || 1) * 0.85 * k);
        context.stroke();
      }
    }
    return canvas;
  }

  function scaleStructure(source, width) {
    const height = Math.round(width * CH / CW);
    const canvas = makeCanvas(width, height);
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, source.width, source.height, 0, 0, width, height);
    return canvas;
  }

  function exportAiPack() {
    if (!model || exporting) return;
    if (activePointerId !== null) {
      toast('完成当前笔画或拖动后即可导出');
      return;
    }
    const now = new Date();
    const date = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0');
    const input = {
      model: model, markers: markers, CW: CW, CH: CH, GW: GW, GH: GH,
      generatorVersion: worldEngine.GENERATOR_VERSION, date: date,
      style: state.style, shading: { ...state.biomeShading },
      surfaceFamily: familyById(state.surfaceFamily).id,
      surfaceOverrides: surfaceOverrideCount(state.surfaceOverrides)
    };
    exporting = true;
    if (el.exportBtn) el.exportBtn.disabled = true;
    if (el.exportAiPackBtn) el.exportAiPackBtn.disabled = true;
    try {
      const analysis = aiPack.analyze(input);
      const entries = [
        { name: 'README.md', data: aiPack.readme(input) },
        { name: 'map.json', data: JSON.stringify(aiPack.mapJson(input), null, 2) },
        { name: 'map-analysis.md', data: analysis.text },
        { name: 'prompts.md', data: aiPack.prompts(input) }
      ];
      const master = renderStructureCanvas(2048);
      for (const size of [1024, 2048, 4096]) {
        const canvas = size === 2048 ? master : scaleStructure(master, size);
        entries.push({
          name: 'structure-' + size + '.png',
          data: aiPack.dataUrlToBytes(canvas.toDataURL('image/png'))
        });
      }
      const bytes = aiPack.zipStore(entries);
      lastAiPack = {
        entries: entries.map(function (entry) { return { name: entry.name, size: entry.data.length }; }),
        bytes: bytes,
        stats: analysis.stats
      };
      downloadBlob(new Blob([bytes], { type: 'application/zip' }),
        safeFileName(model.worldName) + '-ai-pack.zip');
      toast('已导出 AI 渲染包 · ' + entries.length + ' 个文件 · ' +
        (bytes.length / 1048576).toFixed(1) + ' MB');
    } catch (error) {
      console.error(error);
      toast('渲染包导出失败，请重试');
    } finally {
      exporting = false;
      if (el.exportBtn) el.exportBtn.disabled = false;
      if (el.exportAiPackBtn) el.exportAiPackBtn.disabled = false;
    }
  }

  if (el.exportAiPackBtn) el.exportAiPackBtn.addEventListener('click', exportAiPack);

  /* ================================================================
   * 导出工作区：左设置 / 中预览 / 右页面信息
   * ================================================================ */
  function syncStudioControls() {
    const output = state.output;
    if (el.studioPaper) el.studioPaper.value = output.paper;
    if (el.studioOrientation) el.studioOrientation.value = output.orientation;
    if (el.studioDpi) el.studioDpi.value = String(output.dpi);
    if (el.studioMargin) el.studioMargin.value = String(output.margin);
    if (el.studioFrame) el.studioFrame.value = output.frame;
    if (el.studioTitleStyle) el.studioTitleStyle.value = output.titleStyle;
    if (el.studioTitle) el.studioTitle.checked = output.title;
    if (el.studioScale) el.studioScale.value = String(output.scale);
    if (el.studioScaleRow) el.studioScaleRow.style.display = output.paper === 'free' ? '' : 'none';
  }

  function studioPatch(patch) {
    updateOutput({ ...state.output, ...patch });
    syncStudioControls();
    renderStudioPreview();
  }

  function renderStudioPreview() {
    const preview = el.studioPreview;
    if (!preview || !preview.getContext) return;
    const context = preview.getContext('2d');
    if (!context) return;
    const pw = preview.width || 880;
    const ph = preview.height || 620;
    const metrics = paperMetrics(state.output);
    const view = workbench.outputView(state, state.output);
    const palette = paletteFor(view.style, view.surfaceFamily, view.surfaceOverrides);
    context.clearRect(0, 0, pw, ph);
    context.fillStyle = state.uiTheme === 'light' ? '#e1d6bd' : '#0a0908';
    context.fillRect(0, 0, pw, ph);
    const pad = 36;
    const availW = Math.max(1, pw - pad * 2);
    const availH = Math.max(1, ph - pad * 2);
    const aspect = metrics.pageW / Math.max(1, metrics.pageH);
    let dw = availW;
    let dh = dw / aspect;
    if (dh > availH) {
      dh = availH;
      dw = dh * aspect;
    }
    const dx = Math.round((pw - dw) / 2);
    const dy = Math.round((ph - dh) / 2);
    context.fillStyle = 'rgba(0,0,0,0.5)';
    context.fillRect(dx + 6, dy + 8, dw, dh);
    context.fillStyle = rgb(palette.paper);
    context.fillRect(dx, dy, dw, dh);

    const mx = dx + dw * (metrics.mapX / Math.max(1, metrics.pageW));
    const my = dy + dh * (metrics.mapY / Math.max(1, metrics.pageH));
    const mw = dw * (metrics.mapW / Math.max(1, metrics.pageW));
    const mh = dh * (metrics.mapH / Math.max(1, metrics.pageH));
    const bandH = metrics.band ? mh * (titleBandHeight() / Math.max(1, CH + titleBandHeight())) : 0;
    paintPaperPreview(context, metrics, palette, mx, my, mw, mh, bandH);

    if (metrics.margin > 0 && metrics.pageW > 0) {
      const inset = metrics.margin / metrics.pageW * dw;
      context.save();
      context.strokeStyle = previewAccent(0.5);
      context.setLineDash([6, 4]);
      context.lineWidth = 1;
      context.strokeRect(dx + inset, dy + inset, Math.max(1, dw - inset * 2), Math.max(1, dh - inset * 2));
      context.restore();
    }

    context.strokeStyle = previewAccent(0.6);
    context.lineWidth = 1;
    context.strokeRect(dx + 0.5, dy + 0.5, Math.max(1, dw - 1), Math.max(1, dh - 1));
    context.fillStyle = previewAccent(0.8);
    context.font = '11px system-ui, sans-serif';
    context.textAlign = 'center';
    context.textBaseline = 'top';
    context.fillText(metrics.pageW + ' × ' + metrics.pageH + ' px', dx + dw / 2, dy + dh + 12);
  }

  function renderStudioFacts() {
    if (!el.studioFacts) return;
    const output = state.output;
    const metrics = paperMetrics(output);
    const facts = [];
    if (metrics.free) {
      facts.push(['画幅', '自由 ' + CW + ' × ' + CH]);
      facts.push(['像素', metrics.pageW + ' × ' + metrics.pageH]);
      facts.push(['用途', '屏幕与草稿']);
    } else {
      const size = PAPER_MM[output.paper] || PAPER_MM.a4;
      const portrait = output.orientation === 'portrait';
      const mmW = portrait ? size[1] : size[0];
      const mmH = portrait ? size[0] : size[1];
      facts.push(['纸张', (PAPER_LABELS[output.paper] || 'A4') + (portrait ? ' 纵向' : ' 横向')]);
      facts.push(['成品', mmW + ' × ' + mmH + ' mm']);
      facts.push(['像素', metrics.pageW + ' × ' + metrics.pageH]);
      facts.push(['精度', output.dpi + ' DPI']);
      facts.push(['页边距', (output.margin || 0) + ' mm']);
    }
    facts.push(['图幅占比', Math.round(metrics.mapW / Math.max(1, metrics.pageW) * 100) + '%']);
    facts.push(['标题带', output.title ? titleBandHeight() + ' px' : '无']);
    const customTones = surfaceOverrideCount(state.surfaceOverrides);
    facts.push(['底色', familyById(state.surfaceFamily).name + (customTones ? ' · ' + customTones + ' 项自定义' : '')]);
    el.studioFacts.replaceChildren();
    for (const [key, value] of facts) {
      const dt = document.createElement('dt');
      dt.textContent = key;
      const dd = document.createElement('dd');
      dd.textContent = value;
      el.studioFacts.appendChild(dt);
      el.studioFacts.appendChild(dd);
    }
    if (el.studioNote) {
      let note = '尺寸与边距可用，可直接输出。';
      if (metrics.free && output.scale === 1) note = '自由画幅 1× 仅 ' + CW + ' px 宽，正式输出建议切到 2×。';
      else if (output.dpi === 150 && !metrics.free) note = '150 DPI 适合屏幕与草稿；印刷建议 300 DPI。';
      else if (!metrics.free && !output.margin) note = '当前无边距，裁切可能切到图框；印刷建议留 12 mm 以上。';
      el.studioNote.textContent = note;
    }
  }

  function openExportStudio() {
    if (!model || !el.exportStudio) return;
    syncStudioControls();
    el.exportStudio.hidden = false;
    renderStudioPreview();
    renderStudioFacts();
  }

  function closeExportStudio() {
    if (el.exportStudio) el.exportStudio.hidden = true;
  }

  if (el.openStudioBtn) el.openStudioBtn.addEventListener('click', openExportStudio);
  if (el.studioClose) el.studioClose.addEventListener('click', closeExportStudio);
  if (el.studioPaper) el.studioPaper.addEventListener('change', function () {
    studioPatch({ paper: el.studioPaper.value });
    renderStudioFacts();
  });
  if (el.studioOrientation) el.studioOrientation.addEventListener('change', function () {
    studioPatch({ orientation: el.studioOrientation.value });
    renderStudioFacts();
  });
  if (el.studioDpi) el.studioDpi.addEventListener('change', function () {
    studioPatch({ dpi: Number(el.studioDpi.value) });
    renderStudioFacts();
  });
  if (el.studioMargin) el.studioMargin.addEventListener('change', function () {
    studioPatch({ margin: Number(el.studioMargin.value) });
    renderStudioFacts();
  });
  if (el.studioScale) el.studioScale.addEventListener('change', function () {
    studioPatch({ scale: Number(el.studioScale.value) });
    renderStudioFacts();
  });
  if (el.studioFrame) el.studioFrame.addEventListener('change', function () {
    studioPatch({ frame: el.studioFrame.value });
  });
  if (el.studioTitleStyle) el.studioTitleStyle.addEventListener('change', function () {
    studioPatch({ titleStyle: el.studioTitleStyle.value });
  });
  if (el.studioTitle) el.studioTitle.addEventListener('change', function () {
    studioPatch({ title: el.studioTitle.checked });
    renderStudioFacts();
  });
  if (el.studioPng) el.studioPng.addEventListener('click', function () { exportMap(); });
  if (el.studioSvg) el.studioSvg.addEventListener('click', function () { exportSvg(); });
  if (el.studioGeo) el.studioGeo.addEventListener('click', function () { exportGeoJson(); });
  if (el.studioPack) el.studioPack.addEventListener('click', function () { exportAiPack(); });

  /* ================================================================
   * 项目画廊
   * ================================================================ */
  let galleryItems = [];

  function paintGallery() {
    if (!el.galleryGrid) return;
    const query = String(el.gallerySearch ? el.gallerySearch.value : '').trim().toLowerCase();
    const items = galleryItems.filter(function (item) {
      return !query || String(item.name || '').toLowerCase().indexOf(query) >= 0;
    });
    el.galleryGrid.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('p');
      empty.className = 'gallery-empty';
      empty.textContent = galleryItems.length ? '没有匹配的项目' : '还没有项目，先在「存档」里存入浏览器';
      el.galleryGrid.appendChild(empty);
    }
    for (const item of items) {
      const card = document.createElement('article');
      card.className = 'gallery-card';
      const thumb = document.createElement('div');
      thumb.className = 'gallery-thumb';
      if (item.thumbnail) thumb.style.backgroundImage = 'url("' + item.thumbnail + '")';
      else thumb.textContent = '无缩略图';
      const info = document.createElement('div');
      info.className = 'gallery-info';
      const title = document.createElement('b');
      title.textContent = item.name || '未命名地图';
      const time = document.createElement('span');
      time.textContent = new Date(item.savedAt || 0).toLocaleString();
      info.appendChild(title);
      info.appendChild(time);
      const actions = document.createElement('div');
      actions.className = 'gallery-actions';
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'btn subtle small';
      openBtn.textContent = '打开';
      openBtn.addEventListener('click', function () {
        closeGallery();
        loadLibraryItem(item.id);
      });
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn subtle small danger';
      delBtn.textContent = '删除';
      delBtn.addEventListener('click', function () {
        if (!window.confirm('确定删除「' + (item.name || '未命名') + '」？此操作无法撤销。')) return;
        dbDeleteRecord(item.id).then(function () {
          renderGallery();
          renderLibrary();
          toast('已删除本地项目');
        }).catch(function (error) {
          toast('删除失败：' + error.message);
        });
      });
      actions.appendChild(openBtn);
      actions.appendChild(delBtn);
      card.appendChild(thumb);
      card.appendChild(info);
      card.appendChild(actions);
      el.galleryGrid.appendChild(card);
    }
    if (el.galleryFoot) {
      el.galleryFoot.textContent = items.length === galleryItems.length
        ? galleryItems.length + ' 个项目'
        : items.length + ' / ' + galleryItems.length + ' 个项目';
    }
  }

  function renderGallery() {
    if (!el.galleryGrid) return;
    dbGetAllMeta().then(function (items) {
      galleryItems = items;
      paintGallery();
    }).catch(function (error) {
      console.error(error);
      el.galleryGrid.replaceChildren();
      const p = document.createElement('p');
      p.className = 'gallery-empty';
      p.textContent = '项目读取失败：' + error.message;
      el.galleryGrid.appendChild(p);
    });
  }

  function openGallery() {
    if (!el.gallery) return;
    el.gallery.hidden = false;
    if (el.gallerySearch) el.gallerySearch.value = '';
    renderGallery();
  }

  function closeGallery() {
    if (el.gallery) el.gallery.hidden = true;
  }

  if (el.openGalleryBtn) el.openGalleryBtn.addEventListener('click', openGallery);
  if (el.galleryClose) el.galleryClose.addEventListener('click', closeGallery);
  if (el.gallerySearch) el.gallerySearch.addEventListener('input', paintGallery);


  if (el.exportSvgBtn) el.exportSvgBtn.addEventListener('click', exportSvg);
  if (el.exportGeoJsonBtn) el.exportGeoJsonBtn.addEventListener('click', exportGeoJson);

  /* 命令面板：Ctrl / Cmd + K */
  const COMMAND_TOOLS = [
    ['select', '选择'], ['region', '区域笔'], ['flatten', '压平笔'], ['smooth', '平滑笔'],
    ['dense', '稠密笔'], ['sparse', '稀疏笔'], ['land', '陆地笔'], ['water', '水域笔'],
    ['island', '岛屿笔'], ['lake', '湖泊笔'], ['river', '河流笔'], ['road', '道路笔'],
    ['raise', '山脉笔'], ['hill', '丘陵笔'], ['plateau', '高原笔'], ['forest', '森林笔'],
    ['grass', '草原笔'], ['desert', '荒漠笔'], ['swamp', '沼泽笔'],
    ['city', '城邦'], ['marker', '标注'], ['district', '行政边界'], ['submap', '区域选区'],
    ['profile', '剖面尺'], ['patch', '局部重算']
  ];
  const COMMAND_STYLES = [
    ['parchment', '羊皮纸'], ['ink', '墨线'], ['night', '暗夜'], ['qinglu', '青绿'], ['woodcut', '木刻'],
    ['atlas', '地理图册'], ['clay', '白模']
  ];
  const COMMAND_PAPERS = [['free', '自由画幅'], ['a4', 'A4 纸张'], ['a3', 'A3 纸张']];
  let commandMatches = [];
  let commandIndex = 0;

  function toggleDisplayFlag(key, id) {
    state[key] = !state[key];
    if (el[id]) el[id].checked = state[key];
    if (el.layerPreset) el.layerPreset.value = 'custom';
    renderDisplayChange();
  }

  function buildCommandList() {
    const list = [];
    const add = function (group, label, keywords, run) {
      list.push({ group: group, label: label, keywords: keywords, run: run });
    };
    for (const item of COMMAND_TOOLS) {
      add('工具', '工具 · ' + item[1], item[0] + ' tool', function () { setTool(item[0]); });
    }
    for (const item of [['generate', '生成'], ['edit', '编辑'], ['display', '显示'], ['archive', '存档']]) {
      add('面板', '面板 · ' + item[1], 'panel ' + item[0], function () { setPanelView(item[0]); });
    }
    for (const item of COMMAND_STYLES) {
      add('主题', '主题 · ' + item[1], 'theme style ' + item[0], function () { applyStyle(item[0]); });
    }
    for (const item of [['edit', '编辑视图'], ['publication', '出版视图'], ['analysis', '分析视图'], ['player', '玩家版']]) {
      add('图层', '图层预设 · ' + item[1], 'layer preset ' + item[0], function () { applyLayerPreset(item[0]); });
    }
    for (const item of COMMAND_PAPERS) {
      add('导出', '纸张 · ' + item[1], 'paper ' + item[0], function () {
        updateOutput({ ...state.output, paper: item[0] });
      });
    }
    add('导出', '导出 PNG', 'export png image', function () { exportMap(); });
    add('导出', '导出 SVG', 'export svg vector', function () { exportSvg(); });
    add('导出', '导出 GeoJSON', 'export geojson gis', function () { exportGeoJson(); });
    add('显示', '切换图例', 'legend', function () { toggleDisplayFlag('showLegend', 'legendToggle'); });
    add('显示', '切换罗盘', 'compass', function () { toggleDisplayFlag('showCompass', 'compass'); });
    add('显示', '切换比例尺', 'scale bar', function () { toggleDisplayFlag('showScale', 'scaleToggle'); });
    add('显示', '切换坐标网格', 'grid graticule', function () { toggleDisplayFlag('showGrid', 'grid'); });
    add('显示', '切换地点说明', 'notes', function () { toggleDisplayFlag('showNotes', 'togglePlaceNotes'); });
    add('动作', '打开导出工作区', 'export studio paper layout', function () { openExportStudio(); });
    add('动作', '打开项目画廊', 'gallery library projects', function () { openGallery(); });
    add('动作', '导出 AI 渲染包', 'ai pack export render prompts', function () { exportAiPack(); });
    add('动作', '同海岸线再生成', 'variant climate reroll coast', function () { rerollVariant(); });
    add('动作', '自动铺设道路', 'road route network travel', function () { autoRouteRoads(); });
    add('动作', '按风格重命名', 'rename style names', function () { renameByStyle(el.nameStyle.value); });
    add('动作', '运行地图体检', 'health check diagnose', function () {
      setPanelView('display');
      runHealthCheck({ toast: true });
    });
    add('动作', '应用参数重绘', 'generate rebuild apply', function () { generateWorld(); });
    add('动作', '随机新世界', 'random world', function () { randomizeWorld(); });
    add('动作', '撤销', 'undo', function () { undo(); });
    add('动作', '重做', 'redo', function () { redo(); });
    add('动作', '重置视图', 'reset view zoom', function () { resetView(); });
    add('动作', '保存工程文件', 'save project download', function () { saveMapFile(); });
    return list;
  }

  function runCommand(index) {
    const command = commandMatches[index];
    if (!command) return;
    closeCommandPalette();
    try {
      command.run();
    } catch (error) {
      console.error(error);
      toast('命令执行失败 · ' + error.message);
    }
  }

  function renderCommandList() {
    if (!el.cpList) return;
    const query = String(el.cpInput.value || '').trim().toLowerCase();
    const all = buildCommandList();
    commandMatches = query
      ? all.filter(function (item) {
        return item.label.toLowerCase().includes(query) || item.keywords.toLowerCase().includes(query);
      })
      : all;
    commandMatches = commandMatches.slice(0, 40);
    if (commandIndex >= commandMatches.length) commandIndex = 0;
    const nodes = [];
    let group = '';
    for (let i = 0; i < commandMatches.length; i++) {
      const item = commandMatches[i];
      if (item.group !== group) {
        group = item.group;
        const head = document.createElement('div');
        head.className = 'cp-item-group';
        head.textContent = group;
        nodes.push(head);
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cp-item';
      button.dataset.index = String(i);
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(i === commandIndex));
      button.textContent = item.label;
      button.addEventListener('click', function () { runCommand(i); });
      nodes.push(button);
    }
    if (!nodes.length) {
      const empty = document.createElement('div');
      empty.className = 'cp-empty';
      empty.textContent = '没有匹配的命令';
      nodes.push(empty);
    }
    el.cpList.replaceChildren.apply(el.cpList, nodes);
    if (el.cpFoot) {
      el.cpFoot.textContent = commandMatches.length
        ? '↑↓ 选择 · Enter 执行 · Esc 关闭 · ' + commandMatches.length + ' 项'
        : '没有匹配的命令 · Esc 关闭';
    }
  }

  function openCommandPalette() {
    if (!el.commandPalette) return;
    el.commandPalette.hidden = false;
    el.cpInput.value = '';
    commandIndex = 0;
    renderCommandList();
    if (el.cpInput.focus) el.cpInput.focus();
  }

  function closeCommandPalette() {
    if (el.commandPalette) el.commandPalette.hidden = true;
  }

  function toggleCommandPalette() {
    if (!el.commandPalette) return;
    if (el.commandPalette.hidden) openCommandPalette();
    else closeCommandPalette();
  }

  if (el.cpInput) {
    el.cpInput.addEventListener('input', function () {
      commandIndex = 0;
      renderCommandList();
    });
    el.cpInput.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        commandIndex = Math.min(commandIndex + 1, Math.max(0, commandMatches.length - 1));
        renderCommandList();
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        commandIndex = Math.max(0, commandIndex - 1);
        renderCommandList();
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        runCommand(commandIndex);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        closeCommandPalette();
      }
    });
  }
  if (el.cpScrim) el.cpScrim.addEventListener('click', closeCommandPalette);

  /* 区域子图与共享对象 */
  function focusBounds(bounds) {
    const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
    centerMapPoint(center, CW / bounds.width);
  }

  el.chooseMapRegion.addEventListener('click', () => setTool('submap'));
  el.focusMapRegion.addEventListener('click', function () {
    if (selectedBounds) {
      setTool('select');
      focusBounds(selectedBounds);
    }
  });
  el.clearMapRegion.addEventListener('click', function () {
    selectedBounds = null;
    syncWorldTools();
    drawSelectionOverlay();
  });
  el.exportMapRegion.addEventListener('click', function () {
    if (!selectedBounds || !model || activePointerId !== null) return;
    try {
      const child = building.cropWorld(model, markers, selectedBounds, currentProject.id);
      exportMap(child.model, child.markers);
    } catch (error) {
      toast('选区导出失败 · ' + error.message);
    }
  });

  function ensureSnapshot() {
    if (!currentProject.revision && !currentProject.token) scheduleAutosave();
    return writeDraft();
  }

  function readableSnapshot(project) {
    return Boolean((project.token && project.savedRevision === project.revision) ||
      sessionDrafts.get(project.sessionId)?.revision === project.revision);
  }

  async function createChildMap() {
    if (!selectedBounds || !model || activePointerId !== null || busy || savingLinked) return;
    const bounds = selectedBounds;
    if (!currentProject.revision && !currentProject.token) scheduleAutosave();
    const request = beginMapRequest();
    try {
      await ensureSnapshot();
      if (!isCurrentMapRequest(request)) return;
      if (!readableSnapshot(currentProject)) throw new Error('母图尚未形成恢复记录');
      const child = building.cropWorld(model, markers, bounds, currentProject.id);
      activateMap(child.model, child.markers);
      resetView();
      el.name.value = model.worldName;
      state.lastParams = paramsSignature();
      markParamsDirty();
      markChanged();
      scheduleAutosave();
      el.regionalMaps.open = true;
      setPanelView('edit');
      render();
      toast('已创建独立子图，可返回母图位置');
    } catch (error) {
      if (isCurrentMapRequest(request)) toast('创建子图失败 · ' + error.message);
    } finally {
      finishMapRequest(request);
    }
  }

  async function readParent(projectId) {
    const stored = await drafts.latest(projectId).catch(() => undefined);
    const session = [...sessionDrafts.values()]
      .filter((draft) => draft.projectId === projectId)
      .sort((a, b) => b.savedAt - a.savedAt)[0];
    if (session && (!stored || session.savedAt > stored.savedAt)) return { record: session, temporary: true };
    if (stored?.payload) return { record: stored, temporary: false };
    throw new Error('此浏览器还没有母图草稿，可先打开原母图文件');
  }

  async function openParentMap() {
    const relationship = model?.parent;
    if (!relationship || savingLinked || activePointerId !== null) return;
    const request = beginMapRequest();
    try {
      const source = await readParent(relationship.projectId);
      if (!isCurrentMapRequest(request)) return;
      const candidate = prepareMapData(source.record.payload);
      if (!confirmDiscard('返回母图')) return;
      applyMapCandidate(candidate, { draft: source.temporary ? undefined : source.record });
      selectedBounds = relationship.bounds;
      el.regionalMaps.open = true;
      setPanelView('edit');
      focusBounds(selectedBounds);
      syncWorldTools();
      drawSelectionOverlay();
      toast('已定位母图中的子图范围');
    } catch (error) {
      if (isCurrentMapRequest(request)) toast('无法打开母图 · ' + error.message);
    } finally {
      finishMapRequest(request);
    }
  }

  function collectSyncChanges(parent, relationship) {
    const records = [];
    for (const link of relationship.shared) {
      const child = findObject(model, markers, link.kind, link.childId);
      if (!child) continue;
      const original = findObject(parent.model, parent.markers, link.kind, link.parentId);
      const target = building.pointSnapshot(child, link.kind, relationship.bounds);
      const existing = original ? building.pointSnapshot(original, link.kind) : null;
      const fields = [];
      const blocked = [];
      for (const [key, value] of Object.entries(target)) {
        if (building.sameValue(value, link.baseline[key], key) ||
            (existing && building.sameValue(value, existing[key], key))) continue;
        let reason = '';
        if (!existing) reason = '母图对象已删除';
        else if (original.locked || parent.display.view.layerPolicies[link.kind]?.locked) reason = '母图对象已锁定';
        else if (!building.sameValue(existing[key], link.baseline[key], key)) reason = '母图也修改了此项';
        else if (link.kind === 'city' && key === 'position' && parent.model.elev[cellIndexAt(value.x, value.y)] <= 0.004) {
          reason = '母图位置不适合建城';
        }
        if (reason) blocked.push({ key, reason });
        else fields.push({ key, value, previous: existing[key] });
      }
      if (fields.length || blocked.length) {
        records.push({ link, name: child.name || original?.name || '河段', fields, blocked });
      }
    }
    return records;
  }

  const SYNC_LABELS = { name: '名称', notes: '笔记', tags: '标签', position: '位置' };

  function syncValueText(key, value) {
    const text = key === 'position'
      ? '东 ' + formatMeasure(value.x / CW * 100) + '%，南 ' + formatMeasure(value.y / CH * 100) + '%'
      : Array.isArray(value) ? value.join('、') : String(value || '').replace(/\s+/g, ' ');
    return text.length > 34 ? text.slice(0, 32) + '…' : text || '空白';
  }

  function showSyncChanges() {
    const proposal = parentProposal;
    if (!proposal) return;
    const rows = proposal.records.map((record) => {
      const row = document.createElement('div');
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      const name = document.createElement('strong');
      name.textContent = record.name;
      checkbox.type = 'checkbox';
      checkbox.disabled = proposal.source.temporary || !record.fields.length;
      record.checkbox = checkbox;
      checkbox.addEventListener('change', function () {
        el.commitParentSync.disabled = !proposal.records.some((entry) => entry.checkbox.checked && !entry.checkbox.disabled);
      });
      label.className = 'sync-option';
      label.appendChild(checkbox);
      label.appendChild(name);
      row.appendChild(label);
      for (const field of record.fields) {
        const p = document.createElement('p');
        p.className = 'hint-line';
        p.textContent = SYNC_LABELS[field.key] + ' · ' + syncValueText(field.key, field.previous) + ' → ' +
          syncValueText(field.key, field.value);
        row.appendChild(p);
      }
      for (const field of record.blocked) {
        const p = document.createElement('p');
        p.className = 'hint-line';
        p.textContent = SYNC_LABELS[field.key] + ' · ' + field.reason;
        row.appendChild(p);
      }
      return row;
    });
    if (!rows.length) {
      const message = document.createElement('p');
      message.className = 'hint-line';
      message.textContent = '当前没有需要同步的共享对象改动';
      rows.push(message);
    }
    el.syncChanges.replaceChildren(...rows);
    el.commitParentSync.disabled = true;
    syncWorldTools();
    if (proposal.source.temporary) toast('母图目前只有本页临时稿，存入浏览器后可同步');
  }

  async function previewParentSync() {
    const relationship = model?.parent;
    if (!relationship || savingLinked || activePointerId !== null) return;
    const request = beginMapRequest();
    parentProposal = null;
    syncWorldTools();
    try {
      const source = await readParent(relationship.projectId);
      if (!isCurrentMapRequest(request)) return;
      const parent = prepareMapData(source.record.payload);
      const records = collectSyncChanges(parent, relationship);
      parentProposal = { source, records, revision: request.revision, project: request.project };
      showSyncChanges();
    } catch (error) {
      if (isCurrentMapRequest(request)) toast('无法预览同步 · ' + error.message);
    } finally {
      finishMapRequest(request);
    }
  }

  async function commitParentSync() {
    const proposal = parentProposal;
    if (!proposal || savingLinked || proposal.source.temporary || activePointerId !== null) return;
    if (proposal.project !== currentProject || proposal.revision !== currentProject.revision) {
      toast('子图已有新改动，请重新预览');
      return;
    }
    const chosen = proposal.records.filter((record) => record.checkbox?.checked && !record.checkbox.disabled);
    if (!chosen.length) return;
    if (!currentProject.revision && !currentProject.token) scheduleAutosave();
    const request = beginMapRequest();
    savingLinked = true;
    el.workbench.inert = true;
    try {
      await ensureSnapshot();
      if (!isCurrentMapRequest(request)) return;
      if (!currentProject.token || state.draftError) throw new Error('子图需要成功写入本地草稿');
      const source = proposal.source.record;
      const parentPayload = structuredClone(source.payload);
      const childPayload = serializeMap();
      const advanced = new Map(chosen.map((entry) => [entry.link.childId, entry]));
      const shared = model.parent.shared.map(function (link) {
        const choice = advanced.get(link.childId);
        if (!choice) return link;
        const baseline = { ...link.baseline };
        const target = findObject(parentPayload.world, parentPayload.world.markers, link.kind, link.parentId);
        for (const { key, value } of choice.fields) {
          baseline[key] = value;
          if (key === 'position') {
            target.x = value.x;
            target.y = value.y;
            if (link.kind === 'city') target.cell = cellIndexAt(value.x, value.y);
          } else target[key] = value;
        }
        return { ...link, baseline };
      });
      childPayload.world.parent = { ...model.parent, shared };
      parentPayload.savedAt = new Date().toISOString();
      prepareMapData(parentPayload);
      const result = await drafts.saveLinked({
        projectId: source.projectId, token: source.token, snapshot: { name: source.name, payload: parentPayload }
      }, {
        projectId: currentProject.id, token: currentProject.token, snapshot: { name: model.worldName, payload: childPayload }
      });
      if (result.conflict) {
        parentProposal = null;
        syncWorldTools();
        toast('母图或子图已在其他标签页更新，请重新预览');
        return;
      }
      if (!isCurrentMapRequest(request)) return;
      currentProject.token = result.child.token;
      currentProject.revision++;
      currentProject.queuedRevision = currentProject.savedRevision = currentProject.revision;
      model.parent = childPayload.world.parent;
      parentProposal = null;
      markChanged();
      state.unsavedEdits = false;
      state.draftSavedAt = result.child.savedAt;
      syncWorldTools();
      updateDraftHint();
      toast('已同步 ' + chosen.length + ' 个共享对象，两个工程均保留上一版');
    } catch (error) {
      if (isCurrentMapRequest(request)) toast('同步失败 · ' + error.message);
    } finally {
      savingLinked = false;
      el.workbench.inert = false;
      finishMapRequest(request);
    }
  }

  el.createChildMap.addEventListener('click', createChildMap);
  el.openParentMap.addEventListener('click', openParentMap);
  el.previewParentSync.addEventListener('click', previewParentSync);
  el.commitParentSync.addEventListener('click', commitParentSync);

  /* ================================================================
   * 初始化
   * ================================================================ */
  function buildInitialWorld(params = readParams()) {
    try {
      const initial = buildWorld(params);
      /* v6 起 buildWorld 已在城邦之前生成河流，勿重复计算 */
      if (params.autoRivers && initial.generation?.generatorVersion < 6) populateAutomaticRivers(initial);
      activateMap(initial, []);
      render();
      syncOutputControls();
      state.lastParams = paramsSignature(params);
      state.paramsDirty = false;
      updateGenerateHint();
    } catch (err) {
      console.error(err);
      el.meta.textContent = '生成失败：' + err.message;
    }
  }

  function init() {
    const rng = mulberry32(state.seed);
    el.name.value = makeWorldName(rng);
    updateSeedInput();
    el.autoRivers.checked = state.autoRivers;
    el.brushStrength.value = Math.round(state.brushStrength * 100);
    el.brushStrengthVal.textContent = Math.round(state.brushStrength * 100) + '%';
    el.brushHardness.value = Math.round(state.brushHardness * 100);
    el.brushHardnessVal.textContent = Math.round(state.brushHardness * 100) + '%';
    syncSliderLabels();
    updateGenerateHint();
    updateHistoryButtons();
    setTool('select');
    initHoverTips();
    syncMarkerSchemeControls();
    syncAnalysisControls();
    syncOutputControls();
    setPanelView('generate');
    updateDraftHint();
    fitCanvas();
    observeDevicePixelRatio();

    if (!hasOnboarded()) {
      setTimeout(function () {
        if (!hasOnboarded() && el.onboard && el.onboard.hidden) openOnboard();
      }, 1200);
    }

    const sharedRecipe = applyShareParams();
    if (sharedRecipe) {
      buildInitialWorld(sharedRecipe);
      toast('已载入分享参数，可继续编辑');
      return;
    }

    let booted = false;
    const bootRequest = mapRequestId;
    const fallback = setTimeout(function () {
      if (booted || model || bootRequest !== mapRequestId) return;
      booted = true;
      buildInitialWorld();
    }, 2600);

    drafts.list().then(async function (items) {
      if (booted || model || bootRequest !== mapRequestId) return;
      const item = items.find(function (entry) { return entry.kind !== 'previous'; }) || items[0];
      const record = item ? await drafts.read(item.id) : null;
      if (booted || model || bootRequest !== mapRequestId) return;
      booted = true;
      clearTimeout(fallback);
      if (record && record.payload) {
        const ok = window.confirm('发现自动草稿「' + draftOptionText(item) +
          '」。\n是否恢复？选择“取消”会打开新地图，旧草稿可在「存档 → 自动草稿」中恢复。');
        if (ok) {
          try {
            if (openDraft(item, record)) return;
          } catch (err) {
            console.error('草稿恢复失败：', err);
            toast('草稿恢复失败，已打开新的世界');
          }
        }
        buildInitialWorld();
        return;
      }
      buildInitialWorld();
    }).catch(function (err) {
      console.warn('草稿读取失败：', err);
      if (bootRequest !== mapRequestId) return;
      if (!booted && !model) {
        booted = true;
        clearTimeout(fallback);
        buildInitialWorld();
      }
      state.draftError = err;
      updateDraftHint();
    });
  }

  init();
})();
