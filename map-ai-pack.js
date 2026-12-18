/* ================================================================
 * AI 渲染包：把结构化地图翻译成外部生图模型可读的材料
 *
 * 设计约束
 *   1. 纯函数，不触碰 DOM 与 Canvas —— 结构图由 app.js 渲染后传入字节
 *   2. 不联网、不调用任何模型 API，只产出文件
 *   3. ZIP 采用 store（不压缩），避免引入 pako 等依赖
 *
 * 导出：window.CartographerAiPack
 *   analyze(input)   → { text, stats }      地貌分析 Markdown
 *   prompts(input)   → string               6 风格 × 3 忠实度提示词
 *   readme(input)    → string               包内使用说明
 *   mapJson(input)   → object               几何摘要
 *   zipStore(entries, options) → Uint8Array
 * ================================================================ */
(function (global) {
  'use strict';

  /* ---------------- CRC32 与 ZIP（store） ---------------- */
  const CRC_TABLE = (function () {
    const table = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function toBytes(data) {
    if (data instanceof Uint8Array) return data;
    if (data && data.bytes instanceof Uint8Array) return data.bytes;
    return new TextEncoder().encode(String(data == null ? '' : data));
  }

  /* 固定时间戳（2026-01-01 00:00），保证同内容同哈希，便于复现与去重 */
  const DOS_TIME = 0;
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

  function zipStore(entries) {
    const files = (entries || []).map(function (entry) {
      return { name: String(entry.name), data: toBytes(entry.data) };
    });
    const locals = [];
    const central = [];
    let offset = 0;
    for (const file of files) {
      const name = new TextEncoder().encode(file.name);
      const header = new Uint8Array(30 + name.length);
      const view = new DataView(header.buffer);
      const crc = crc32(file.data);
      view.setUint32(0, 0x04034b50, true);
      view.setUint16(4, 20, true);
      view.setUint16(6, 0x0800, true);
      view.setUint16(8, 0, true);
      view.setUint16(10, DOS_TIME, true);
      view.setUint16(12, DOS_DATE, true);
      view.setUint32(14, crc, true);
      view.setUint32(18, file.data.length, true);
      view.setUint32(22, file.data.length, true);
      view.setUint16(26, name.length, true);
      view.setUint16(28, 0, true);
      header.set(name, 30);
      locals.push(header, file.data);
      central.push({ name: name, crc: crc, size: file.data.length, offset: offset });
      offset += header.length + file.data.length;
    }

    const directory = [];
    let directorySize = 0;
    for (const item of central) {
      const record = new Uint8Array(46 + item.name.length);
      const view = new DataView(record.buffer);
      view.setUint32(0, 0x02014b50, true);
      view.setUint16(4, 20, true);
      view.setUint16(6, 20, true);
      view.setUint16(8, 0x0800, true);
      view.setUint16(10, 0, true);
      view.setUint16(12, DOS_TIME, true);
      view.setUint16(14, DOS_DATE, true);
      view.setUint32(16, item.crc, true);
      view.setUint32(20, item.size, true);
      view.setUint32(24, item.size, true);
      view.setUint16(28, item.name.length, true);
      view.setUint16(30, 0, true);
      view.setUint16(32, 0, true);
      view.setUint16(34, 0, true);
      view.setUint16(36, 0, true);
      view.setUint32(38, 0, true);
      view.setUint32(42, item.offset, true);
      record.set(item.name, 46);
      directory.push(record);
      directorySize += record.length;
    }

    const end = new Uint8Array(22);
    const endView = new DataView(end.buffer);
    endView.setUint32(0, 0x06054b50, true);
    endView.setUint16(4, 0, true);
    endView.setUint16(6, 0, true);
    endView.setUint16(8, files.length, true);
    endView.setUint16(10, files.length, true);
    endView.setUint32(12, directorySize, true);
    endView.setUint32(16, offset, true);
    endView.setUint16(20, 0, true);

    const total = offset + directorySize + end.length;
    const out = new Uint8Array(total);
    let cursor = 0;
    for (const chunk of locals) { out.set(chunk, cursor); cursor += chunk.length; }
    for (const chunk of directory) { out.set(chunk, cursor); cursor += chunk.length; }
    out.set(end, cursor);
    return out;
  }

  function dataUrlToBytes(url) {
    if (!url) return new Uint8Array(0);
    const comma = url.indexOf(',');
    if (comma < 0) return new Uint8Array(0);
    const head = url.slice(0, comma);
    const payload = url.slice(comma + 1);
    if (head.indexOf('base64') < 0) {
      try { return new TextEncoder().encode(decodeURIComponent(payload)); } catch (error) { return new Uint8Array(0); }
    }
    try {
      const binary = atob(payload);
      const out = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
      return out;
    } catch (error) {
      return new Uint8Array(0);
    }
  }

  /* ---------------- 文本工具 ---------------- */
  const TYPE_LABELS = {
    mountain: '山地', plateau: '高原', hill: '丘陵', forest: '森林',
    grass: '草原', desert: '荒漠', swamp: '沼泽', unassigned: '未分配陆地',
    ocean: '海洋', lake: '湖泊'
  };
  const LAND_ORDER = ['mountain', 'plateau', 'hill', 'forest', 'grass', 'desert', 'swamp', 'unassigned'];
  const WATER_ORDER = ['ocean', 'lake'];

  function pct(value) {
    if (value > 0 && value < 0.001) return '<0.1%';
    return (value * 100).toFixed(1) + '%';
  }

  function num(value) {
    return Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function one(value) {
    return String(Math.round(value * 10) / 10);
  }

  function compass(dx, dy) {
    if (!dx && !dy) return '无明确方向';
    const angle = Math.atan2(dy, dx) * 180 / Math.PI;
    if (angle >= -22.5 && angle < 22.5) return '向东';
    if (angle >= 22.5 && angle < 67.5) return '向东南';
    if (angle >= 67.5 && angle < 112.5) return '向南';
    if (angle >= 112.5 && angle < 157.5) return '向西南';
    if (angle >= 157.5 || angle < -157.5) return '向西';
    if (angle >= -157.5 && angle < -112.5) return '向西北';
    if (angle >= -112.5 && angle < -67.5) return '向北';
    return '向东北';
  }

  function quadrant(x, y) {
    const ew = x < 1 / 3 ? '西' : x > 2 / 3 ? '东' : '';
    const ns = y < 1 / 3 ? '北' : y > 2 / 3 ? '南' : '';
    if (!ew && !ns) return '中部';
    if (!ew) return ns + '部';
    if (!ns) return ew + '部';
    return ew + ns + '部';
  }

  function orientation(cells, GW) {
    if (!cells || cells.length < 12) return null;
    let sx = 0;
    let sy = 0;
    for (const cell of cells) { sx += cell % GW; sy += (cell / GW) | 0; }
    const n = cells.length;
    const mx = sx / n;
    const my = sy / n;
    let xx = 0;
    let yy = 0;
    let xy = 0;
    for (const cell of cells) {
      const dx = (cell % GW) - mx;
      const dy = ((cell / GW) | 0) - my;
      xx += dx * dx;
      yy += dy * dy;
      xy += dx * dy;
    }
    let deg = 0.5 * Math.atan2(2 * xy, xx - yy) * 180 / Math.PI;
    deg = ((deg % 180) + 180) % 180;
    if (deg < 22.5 || deg >= 157.5) return '东西走向';
    if (deg < 67.5) return '西北—东南走向';
    if (deg < 112.5) return '南北走向';
    return '东北—西南走向';
  }

  /* ---------------- 模型统计 ---------------- */
  function measure(input) {
    const model = input.model;
    const GW = input.GW;
    const GH = input.GH;
    const CW = input.CW;
    const CH = input.CH;
    const N = GW * GH;
    const scale = model.scale || {};
    const kmPerPx = scale.widthKm ? scale.widthKm / CW : null;
    const cellW = CW / Math.max(1, GW - 1);
    const cellH = CH / Math.max(1, GH - 1);

    const byType = new Map();
    let covered = 0;
    for (const region of model.regions || []) {
      const type = region.type || 'unassigned';
      const area = region.area || (region.cells ? region.cells.length : 0);
      byType.set(type, (byType.get(type) || 0) + area);
      covered += area;
    }
    const totals = {};
    for (const type of LAND_ORDER.concat(WATER_ORDER)) totals[type] = byType.get(type) || 0;
    totals.unassigned += Math.max(0, N - covered);
    const landCells = LAND_ORDER.reduce(function (sum, type) { return sum + totals[type]; }, 0);
    const landShare = landCells / N;

    let maxElev = 0;
    let minElev = 0;
    const landSamples = [];
    for (let i = 0; i < model.elev.length; i++) {
      const value = model.elev[i];
      if (value > maxElev) maxElev = value;
      if (value < minElev) minElev = value;
      if (value > 0 && i % 7 === 0) landSamples.push(value);
    }
    landSamples.sort(function (a, b) { return a - b; });
    const pick = function (q) {
      if (!landSamples.length) return 0;
      return landSamples[Math.min(landSamples.length - 1, Math.floor(q * landSamples.length))];
    };

    let coastPx = 0;
    const coast = model.coast || [];
    for (let i = 0; i < coast.length; i += 4) {
      coastPx += Math.hypot(coast[i + 2] - coast[i], coast[i + 3] - coast[i + 1]);
    }
    const landAreaPx = landCells * cellW * cellH;
    const complexity = landAreaPx > 0 && coastPx > 0
      ? coastPx / (2 * Math.sqrt(Math.PI * landAreaPx))
      : 0;

    const rivers = (model.rivers || []).map(function (river) {
      let length = 0;
      const points = river.points || [];
      for (let i = 1; i < points.length; i++) {
        length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      }
      const first = points[0] || { x: 0, y: 0 };
      const last = points[points.length - 1] || first;
      const cell = Math.min(N - 1, ((last.y / cellH) | 0) * GW + ((last.x / cellW) | 0));
      const rid = model.cellRegion ? model.cellRegion[cell] : -1;
      const region = rid >= 0 && model.regions[rid] ? model.regions[rid] : null;
      const OUTLETS = { ocean: '入海', lake: '入湖', edge: '出图', confluence: '汇流' };
      let outlet = OUTLETS[river.outlet] || '';
      if (!outlet) {
        if (region && region.type === 'ocean') outlet = '入海';
        else if (region && region.type === 'lake') outlet = '入湖';
        else outlet = model && model.elev[cell] <= 0 ? '入海' : '内流';
      }
      return {
        name: river.name || '',
        points: points,
        lengthPx: length,
        outlet: outlet,
        direction: compass(last.x - first.x, last.y - first.y)
      };
    });
    rivers.sort(function (a, b) { return b.lengthPx - a.lengthPx; });
    const riverPx = rivers.reduce(function (sum, river) { return sum + river.lengthPx; }, 0);
    const mouths = rivers.filter(function (river) { return river.outlet === '入海' || river.outlet === '入湖'; }).length;

    const cities = (model.cities || []).map(function (city) {
      const d = model.oceanDistance && model.oceanDistance[city.cell] >= 0
        ? model.oceanDistance[city.cell] * cellW
        : null;
      return { name: city.name || '', tier: city.tier || 0, x: city.x, y: city.y, coastal: Boolean(city.coastal), seaPx: d };
    });
    const seaValues = cities.map(function (c) { return c.seaPx; }).filter(function (v) { return v !== null; });
    const meanSea = seaValues.length
      ? seaValues.reduce(function (a, b) { return a + b; }, 0) / seaValues.length
      : null;

    const mountainRegions = (model.regions || []).filter(function (region) { return region.type === 'mountain'; });
    const mountains = mountainRegions
      .sort(function (a, b) { return (b.area || 0) - (a.area || 0); })
      .slice(0, 4)
      .map(function (region) {
        let sx = 0;
        let sy = 0;
        for (const cell of region.cells || []) { sx += cell % GW; sy += (cell / GW) | 0; }
        const n = Math.max(1, (region.cells || []).length);
        const x = (sx / n) / (GW - 1);
        const y = (sy / n) / (GH - 1);
        return {
          area: region.area || n,
          share: (region.area || n) / N,
          position: quadrant(x, y),
          orientation: orientation(region.cells, GW)
        };
      });

    const markers = (input.markers || []).map(function (marker) {
      return { type: marker.type || 'landmark', name: marker.name || '', x: marker.x, y: marker.y };
    });
    const markerTypes = {};
    for (const marker of markers) markerTypes[marker.type] = (markerTypes[marker.type] || 0) + 1;

    return {
      N: N, GW: GW, GH: GH, CW: CW, CH: CH,
      kmPerPx: kmPerPx, cellW: cellW, cellH: cellH,
      totals: totals, landCells: landCells, landShare: landShare,
      maxElev: maxElev, minElev: minElev,
      medianElev: pick(0.5), p90Elev: pick(0.9),
      coastPx: coastPx, complexity: complexity,
      rivers: rivers, riverPx: riverPx, mouths: mouths, cities: cities, meanSeaPx: meanSea,
      saltLakes: (model.saltLakes || []).map(function (lake) {
        return { regionId: lake.regionId, area: lake.area };
      }),
      mountains: mountains, mountainCount: mountainRegions.length, markers: markers, markerTypes: markerTypes,
      temperature: input.temperature, rainfall: input.rainfall,
      widthKm: scale.widthKm || null, elevationM: scale.elevationM || null
    };
  }

  function distance(stats, px) {
    if (px === null || px === undefined) return '未知';
    if (stats.kmPerPx) return num(px * stats.kmPerPx) + ' km';
    return pct(px / stats.CW) + ' 图宽（' + num(px) + ' px）';
  }

  function lengthText(stats, px) {
    if (stats.kmPerPx) return num(px * stats.kmPerPx) + ' km';
    return num(px) + ' px（约 ' + one(px / stats.CW) + ' 倍图宽）';
  }

  const EN_POSITION = {
    '东部': 'the east', '西部': 'the west', '北部': 'the north', '南部': 'the south', '中部': 'the interior',
    '东北部': 'the northeast', '东南部': 'the southeast', '西北部': 'the northwest', '西南部': 'the southwest'
  };

  function capitalize(text) {
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
  }

  function joinList(items) {
    if (!items.length) return '';
    if (items.length === 1) return items[0];
    return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
  }

  /* ---------------- 分析文档 ---------------- */
  function analyze(input) {
    const stats = measure(input);
    const model = input.model;
    const lines = [];
    const landTotal = stats.landCells || 1;
    const tierCounts = [0, 0, 0];
    for (const city of stats.cities) tierCounts[Math.min(2, Math.max(0, city.tier))]++;
    const coastal = stats.cities.filter(function (c) { return c.coastal; }).length;
    const named = stats.rivers.filter(function (r) { return r.name; }).length;
    const outlets = { '入海': 0, '入湖': 0, '内流': 0 };
    for (const river of stats.rivers) outlets[river.outlet] = (outlets[river.outlet] || 0) + 1;

    lines.push('# 世界分析 · ' + (model.worldName || '未命名'));
    lines.push('');
    lines.push('> 由制图师工坊导出 · 种子 ' + (model.seed >>> 0) + ' · 生成器 v' + (input.generatorVersion || 3) +
      ' · ' + (input.date || ''));
    lines.push('> 画布 ' + stats.CW + ' × ' + stats.CH + '，网格 ' + stats.GW + ' × ' + stats.GH +
      '，陆地占比 ' + pct(stats.landShare) + (stats.kmPerPx ? '，1 px ≈ ' + one(stats.kmPerPx) + ' km' : ''));
    lines.push('');
    lines.push('本文档供语言模型与生图模型理解地图结构，不包含像素数据。');
    lines.push('');

    lines.push('## 1. 概览');
    lines.push('');
    lines.push('- 陆地占全域 ' + pct(stats.landShare) + '，海洋 ' + pct(stats.totals.ocean / stats.N) +
      '，湖泊 ' + pct(stats.totals.lake / stats.N));
    if (stats.saltLakes.length) {
      const saltArea = stats.saltLakes.reduce(function (sum, lake) { return sum + lake.area; }, 0);
      lines.push('- 内流盐湖 ' + stats.saltLakes.length + ' 处，合计 ' + num(saltArea) +
        ' 格（' + pct(saltArea / stats.N) + '），入湖河流终止于湖岸、无出湖河道。');
    }
    lines.push('- 陆地高程中位 ' + stats.medianElev.toFixed(2) + '、90 分位 ' + stats.p90Elev.toFixed(2) +
      '（以海平面为 0 的归一化值，非海拔' +
      (stats.elevationM ? '；按满刻度 ' + num(stats.elevationM) + ' m 折算，高处约 ' +
        num(stats.p90Elev * stats.elevationM) + ' m' : '') + '）');
    lines.push('- 城邦 ' + stats.cities.length + ' 座，' +
      (stats.rivers.length ? '河网 ' + stats.rivers.length + ' 段（' + stats.mouths + ' 处入海或入湖）' : '未生成河流') +
      '，海岸线 ' + lengthText(stats, stats.coastPx));
    if (stats.markers.length) lines.push('- 地名标注 ' + stats.markers.length + ' 处');
    lines.push('');

    lines.push('## 2. 地貌构成');
    lines.push('');
    lines.push('| 类型 | 格数 | 占全域 | 占陆地 |');
    lines.push('| --- | --- | --- | --- |');
    for (const type of LAND_ORDER) {
      const cells = stats.totals[type];
      if (!cells) continue;
      lines.push('| ' + TYPE_LABELS[type] + ' | ' + num(cells) + ' | ' + pct(cells / stats.N) + ' | ' + pct(cells / landTotal) + ' |');
    }
    for (const type of WATER_ORDER) {
      const cells = stats.totals[type];
      if (!cells) continue;
      lines.push('| ' + TYPE_LABELS[type] + ' | ' + num(cells) + ' | ' + pct(cells / stats.N) + ' | — |');
    }
    lines.push('');

    lines.push('## 3. 山脉');
    lines.push('');
    if (!stats.mountains.length) {
      lines.push('- 本地图没有独立山地分区，地形以丘陵与平原为主。');
    } else {
      lines.push('山地共 ' + stats.mountainCount + ' 片，面积最大的 ' + stats.mountains.length + ' 片：');
      lines.push('');
      for (const range of stats.mountains) {
        lines.push('- ' + range.position + '，占图面 ' + pct(range.share) +
          (range.orientation ? '，' + range.orientation : ''));
      }
    }
    lines.push('');

    lines.push('## 4. 水系');
    lines.push('');
    if (!stats.rivers.length) {
      lines.push('- 本地图未生成河流。结构参考图不含水系，生图时不要自行添加河道。');
    } else {
      const outletParts = [];
      for (const key of ['入海', '入湖', '汇流', '出图']) {
        if (outlets[key]) outletParts.push(key + ' ' + outlets[key] + ' 段');
      }
      lines.push('- 河网 ' + stats.rivers.length + ' 段，总长 ' + lengthText(stats, stats.riverPx) +
        '；' + outletParts.join('、'));
      const main = stats.rivers[0];
      lines.push('- 最长一段 ' + lengthText(stats, main.lengthPx) + '，' + main.direction + '，' + main.outlet +
        (main.name ? '，名为「' + main.name + '」' : ''));
    }
    lines.push('');

    lines.push('## 5. 城邦分布');
    lines.push('');
    lines.push('- ' + tierCounts[2] + ' 座首都、' + tierCounts[1] + ' 座城市、' + tierCounts[0] + ' 座城镇');
    lines.push('- 沿海 ' + coastal + ' 座，内陆 ' + (stats.cities.length - coastal) + ' 座');
    if (stats.meanSeaPx !== null) {
      const farthest = stats.cities.reduce(function (max, city) {
        return city.seaPx !== null && city.seaPx > max ? city.seaPx : max;
      }, 0);
      lines.push('- 平均距海 ' + distance(stats, stats.meanSeaPx) + '，最远约 ' + distance(stats, farthest));
    }
    lines.push('');

    lines.push('## 6. 海岸形态');
    lines.push('');
    lines.push('- 海岸线总长 ' + lengthText(stats, stats.coastPx) + '，曲折度 ' + stats.complexity.toFixed(2) +
      '（1.00 为正圆，越大越破碎）');
    if (stats.complexity > 1.8) lines.push('- 形态：多半岛、海湾与离岸岛屿，适合群岛或峡湾叙事。');
    else if (stats.complexity > 1.3) lines.push('- 形态：大陆边缘有明显凹凸，存在数处良港。');
    else lines.push('- 形态：轮廓相对平缓，以开阔海岸为主。');
    lines.push('');

    lines.push('## 7. 给生图模型的约束');
    lines.push('');
    lines.push('1. 海岸线、湖泊位置与数量必须与结构参考图一致，不得新增或抹去水体。');
    if (stats.mountains.length) {
      lines.push('2. 山系位于' + stats.mountains.map(function (r) { return r.position; }).join('、') +
        '，走向分别为' + stats.mountains.map(function (r) { return r.orientation || '不规则'; }).join('、') + '，不要新增山系。');
    } else {
      lines.push('2. 不新增山系，保持地形起伏与参考图一致。');
    }
    if (stats.rivers.length) {
      lines.push('3. 河网 ' + stats.rivers.length + ' 段、' + stats.mouths + ' 处入海口，主河道走向不变；允许调整支流细节。');
    } else {
      lines.push('3. 不添加任何河流或水系，保持结构图的干净地表。');
    }
    lines.push('4. 城邦 ' + stats.cities.length + ' 座，仅作聚落暗示，不要绘制具体建筑或街道。');
    lines.push('5. 不要生成任何文字、地名、图例、罗盘、比例尺、边框或水印。');
    lines.push('');
    lines.push('## 8. 数据摘要');
    lines.push('');
    lines.push('```json');
    lines.push(JSON.stringify({
      seed: model.seed >>> 0,
      grain: [stats.GW, stats.GH],
      landShare: Math.round(stats.landShare * 1000) / 1000,
      kmPerPixel: stats.kmPerPx ? Math.round(stats.kmPerPx * 1000) / 1000 : null,
      cities: stats.cities.length,
      rivers: stats.rivers.length,
      saltLakes: stats.saltLakes,
      coastComplexity: Math.round(stats.complexity * 100) / 100,
      mountains: stats.mountains.map(function (r) { return { position: r.position, orientation: r.orientation, share: Math.round(r.share * 1000) / 1000 }; })
    }, null, 2));
    lines.push('```');
    lines.push('');

    return { text: lines.join('\n'), stats: stats };
  }

  /* ---------------- 几何摘要 ---------------- */
  function mapJson(input) {
    const stats = measure(input);
    const model = input.model;
    const decimate = function (points, limit) {
      const list = points || [];
      if (list.length <= limit) return list.map(function (p) { return [Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]; });
      const step = (list.length - 1) / (limit - 1);
      const out = [];
      for (let i = 0; i < limit; i++) {
        const p = list[Math.round(i * step)];
        out.push([Math.round(p.x * 10) / 10, Math.round(p.y * 10) / 10]);
      }
      return out;
    };
    return {
      format: 'cartographer-ai-pack',
      version: 1,
      world: {
        name: model.worldName || '未命名',
        seed: model.seed >>> 0,
        terrainType: model.terrainType || 'continents',
        generatorVersion: input.generatorVersion || model.generatorVersion || 3,
        landShare: Math.round(stats.landShare * 1000) / 1000
      },
      canvas: { width: stats.CW, height: stats.CH, grid: [stats.GW, stats.GH], kmPerPixel: stats.kmPerPx },
      scale: { widthKm: stats.widthKm, elevationM: stats.elevationM },
      regions: LAND_ORDER.concat(WATER_ORDER).filter(function (type) { return stats.totals[type]; }).map(function (type) {
        return { type: type, label: TYPE_LABELS[type], cells: stats.totals[type], share: Math.round(stats.totals[type] / stats.N * 1000) / 1000 };
      }),
      cities: stats.cities.map(function (city) {
        return {
          name: city.name, tier: city.tier, coastal: city.coastal,
          x: Math.round(city.x * 10) / 10, y: Math.round(city.y * 10) / 10
        };
      }),
      markers: stats.markers.map(function (marker) {
        return { type: marker.type, name: marker.name, x: Math.round(marker.x * 10) / 10, y: Math.round(marker.y * 10) / 10 };
      }),
      rivers: stats.rivers.map(function (river) {
        return {
          name: river.name, outlet: river.outlet, direction: river.direction,
          lengthPx: Math.round(river.lengthPx), points: decimate(river.points, 40)
        };
      }),
      coastline: { lengthPx: Math.round(stats.coastPx), complexity: Math.round(stats.complexity * 100) / 100 },
      render: {
        style: input.style || 'parchment',
        family: input.surfaceFamily || 'natural',
        customTones: input.surfaceOverrides || 0,
        shading: input.shading || null
      },
      note: '本文件是几何摘要，可用于理解与写提示词；可再编辑的完整工程请使用 .fantasymap.json。'
    };
  }

  /* ---------------- 提示词 ---------------- */
  /* 色族只改陆地底色，提示词里补一句，生图结果才跟工坊里看到的一致 */
  const FAMILY_HINTS = {
    vintage: {
      en: ' The land palette is a vintage cast: warm ochre and olive, desaturated, slightly darkened.',
      cn: '陆地取复古色偏：暖赭与橄榄、整体降饱和、略压暗。'
    },
    muted: {
      en: ' The land palette is muted: low chroma, cool grey-green, gently lifted.',
      cn: '陆地取低饱和：低彩度、冷灰绿、整体略提亮。'
    }
  };

  const STYLES = [
    {
      id: 'parchment', label: '羊皮纸手绘',
      en: 'hand-drawn fantasy cartography on aged parchment, sepia ink linework, soft watercolor wash, subtle paper fibre and foxing',
      cn: '羊皮纸手绘奇幻地图，棕黑墨线勾勒，淡彩晕染，纸纤维与陈旧斑点质感',
      palette: 'warm ochre, umber, faded olive, bone white',
      cnpalette: '赭石、熟褐、褪色橄榄绿、骨白'
    },
    {
      id: 'qinglu', label: '青绿山水',
      en: 'Chinese blue-green landscape painting (qinglu shanshui), mineral azurite and malachite pigments, fine gold outlines, silk texture',
      cn: '青绿山水，石青石绿矿物颜料，细金线勾边，绢本底色',
      palette: 'azurite blue, malachite green, gold leaf, warm silk',
      cnpalette: '石青、石绿、泥金、暖绢色'
    },
    {
      id: 'woodcut', label: '木刻版画',
      en: 'woodcut print, bold black ink on cream paper, cross-hatched ridges, carved line texture, limited two-tone palette',
      cn: '木刻版画，米黄纸上浓黑油墨，山脊排线，刀刻质感，双色套印',
      palette: 'ink black, cream, faint vermilion accent',
      cnpalette: '墨黑、米黄、少量朱红'
    },
    {
      id: 'oil', label: '油画厚涂',
      en: 'oil painting with impasto brushwork, dramatic directional light, deep atmospheric perspective, canvas texture',
      cn: '油画厚涂，明显笔触，强烈的方向光，深远空气透视，画布纹理',
      palette: 'deep teal, burnt sienna, cold highlight, warm shadow',
      cnpalette: '深青、熟赭、冷高光、暖暗部'
    },
    {
      id: 'watercolor', label: '水彩淡彩',
      en: 'loose watercolor wash, wet-on-wet edges, granulation and paper bloom, airy negative space',
      cn: '水彩淡彩，湿画法渗边，颜料颗粒与纸面水痕，大量留白',
      palette: 'pale indigo, sage, sand, soft grey',
      cnpalette: '淡靛、灰绿、沙色、柔灰'
    },
    {
      id: 'dark', label: '暗黑史诗',
      en: 'dark fantasy cartography, desaturated slate and ash tones, low-key lighting, drifting mist over valleys, high contrast',
      cn: '暗黑史诗地图，低饱和石板灰与灰烬色，低调光，谷地薄雾，强对比',
      palette: 'slate grey, ash, cold moonlight, dark copper',
      cnpalette: '石板灰、灰烬、冷月白、暗铜'
    }
  ];

  const FIDELITY = [
    {
      id: 'strict', label: '严格贴合',
      en: 'Follow the reference image structure exactly. Do not move, add or remove any coastline, lake, mountain range, river or settlement. Change only rendering style, light and texture.',
      cn: '严格贴合参考图结构：海岸线、湖泊、山系、河流与聚落的位置一律不得移动、增删，只改变画风、光线与质感。',
      enNoRiver: 'Follow the reference image structure exactly. Do not move, add or remove any coastline, lake, mountain range or settlement. Change only rendering style, light and texture.',
      cnNoRiver: '严格贴合参考图结构：海岸线、湖泊、山系与聚落的位置一律不得移动、增删，只改变画风、光线与质感。',
      weight: '结构权重最高，适合终稿与系列图统一'
    },
    {
      id: 'balanced', label: '平衡演绎',
      en: 'Keep the coastline shape and the main river courses clearly recognizable. You may refine secondary ridges, forest edges and lighting, but not the macro geography.',
      cn: '保持海岸线轮廓与主要河道可辨，可细化次级山脊、林缘与光影，但不得改动宏观地理。',
      enNoRiver: 'Keep the coastline shape and the lake outlines clearly recognizable. You may refine secondary ridges, forest edges and lighting, but not the macro geography.',
      cnNoRiver: '保持海岸线轮廓与湖泊形态可辨，可细化次级山脊、林缘与光影，但不得改动宏观地理。',
      weight: '结构权重中等，适合探索风格'
    },
    {
      id: 'loose', label: '自由演绎',
      en: 'Use the reference only for overall composition, landmass proportion and mood. Geography may be reinterpreted as long as the silhouette stays close.',
      cn: '仅借参考图的构图、陆块比例与气氛，地理细节可自由演绎，但整体轮廓需接近。',
      weight: '结构权重最低，适合概念图与封面'
    }
  ];

  function brief(stats) {
    const bits = [];
    bits.push('陆地占 ' + pct(stats.landShare));
    if (stats.mountains.length) {
      const seen = [];
      for (const range of stats.mountains) if (seen.indexOf(range.position) < 0) seen.push(range.position);
      bits.push('山系位于' + seen.join('、'));
    }
    bits.push(stats.rivers.length ? '河网 ' + stats.rivers.length + ' 段' : '无河流');
    bits.push('城邦 ' + stats.cities.length + ' 座');
    if (stats.complexity > 1.8) bits.push('海岸破碎多岛');
    else if (stats.complexity > 1.3) bits.push('海岸多海湾');
    else bits.push('海岸平缓');
    return bits.join('；');
  }

  function enBrief(stats) {
    const bits = [];
    bits.push('land covers ' + (stats.landShare * 100).toFixed(1) + '% of the frame');
    if (stats.mountains.length) {
      const seen = [];
      for (const range of stats.mountains) {
        const label = EN_POSITION[range.position] || 'the interior';
        if (seen.indexOf(label) < 0) seen.push(label);
      }
      bits.push('mountain ranges lie in ' + joinList(seen));
    }
    bits.push(stats.rivers.length ? stats.rivers.length + ' river reaches' : 'no rivers');
    bits.push(stats.cities.length + ' settlements');
    bits.push(stats.complexity > 1.8 ? 'a fragmented coast with offshore islands'
      : stats.complexity > 1.3 ? 'a coastline with bays and headlands' : 'a smooth open coastline');
    return bits.join('; ');
  }

  function prompts(input) {
    const stats = measure(input);
    const familyHint = FAMILY_HINTS[input.surfaceFamily] || null;
    const name = input.model.worldName || '未命名世界';
    const cn = brief(stats);
    const en = enBrief(stats);
    const hasRivers = stats.rivers.length > 0;
    const lines = [];
    lines.push('# 生图提示词 · ' + name);
    lines.push('');
    lines.push('结构要点：' + cn + '。');
    lines.push('共 6 种画风 × 3 档忠实度。生图模型只负责质感，地理由结构参考图决定。');
    lines.push('');
    lines.push('## 通用负面提示');
    lines.push('');
    lines.push('**EN**: text, letters, words, labels, map legend, compass rose, scale bar, border, frame, watermark, signature, additional landmasses, extra rivers, modern buildings, satellite photo, 3d render');
    lines.push('');
    lines.push('**中文**: 文字、字母、地名、图例、罗盘、比例尺、边框、水印、签名、多余陆块、多余河流、现代建筑、卫星照片、三维渲染');
    lines.push('');
    let index = 0;
    for (const style of STYLES) {
      lines.push('## ' + style.label + '（' + style.id + '）');
      lines.push('');
      for (const fidelity of FIDELITY) {
        index++;
        lines.push('### ' + index + '. ' + style.label + ' · ' + fidelity.label);
        lines.push('');
        lines.push('**EN**');
        lines.push('');
        lines.push('Map of the fictional world "' + name + '". Style: ' + style.en + '. ' +
          (hasRivers ? fidelity.en : (fidelity.enNoRiver || fidelity.en)) +
          ' Geography: ' + en + '. Palette: ' + style.palette + '.' +
          (familyHint ? familyHint.en : '') + ' ' +
          'Composition: top-down orthographic, the map fills the frame, no perspective tilt. ' +
          'Render terrain texture and light only; treat the reference image as geometry, not as colour.');
        lines.push('');
        lines.push('**中文**');
        lines.push('');
        lines.push('「' + name + '」的地图。画风：' + style.cn + '。' +
          (hasRivers ? fidelity.cn : (fidelity.cnNoRiver || fidelity.cn)) +
          '地理要点：' + cn + '。配色：' + style.cnpalette + '。' +
          (familyHint ? familyHint.cn : '') +
          '构图：正射俯视，地图铺满画面，不做透视倾斜。只渲染地形质感与光影，参考图仅作几何依据，不要照抄其颜色。');
        lines.push('');
      }
    }
    lines.push('## 使用方法');
    lines.push('');
    lines.push('- **Midjourney**：先上传 `structure-2048.png` 取得图片链接，把链接放在提示词最前，追加 `--ar 8:5 --iw 1.6`；结构漂移时提高 `--iw`，风格过死时降低。');
    lines.push('- **Stable Diffusion**：以 `structure-2048.png` 作 ControlNet 输入，深度图用 `depth`，线稿用 `canny`；权重 0.75–0.9，去噪 0.55–0.7。');
    lines.push('- **即梦 / 可灵 / GPT-image**：上传结构图作为参考图，参考强度调至「高」，粘贴中文提示词即可。');
    lines.push('- 想保留文字与图例，请回到制图师工坊用 SVG 导出重排，不要让生图模型写字。');
    lines.push('');
    return lines.join('\n');
  }

  function readme(input) {
    const stats = measure(input);
    return [
      '# AI 渲染包 · ' + (input.model.worldName || '未命名'),
      '',
      '这个压缩包用于把地图交给外部生图模型做美术增强。制图师工坊不调用任何 API，也不上传数据。',
      '',
      '## 文件',
      '',
      '| 文件 | 用途 |',
      '| --- | --- |',
      '| `map.json` | 几何摘要：陆块比例、城邦、河流、海岸指标 |',
      '| `map-analysis.md` | 地貌分析：地形构成、山系走向、水系与城邦分布 |',
      '| `prompts.md` | 6 风格 × 3 忠实度提示词，中英双语，含负面提示 |',
      '| `structure-1024.png` | 无标注灰度结构图，用于快速试稿 |',
      '| `structure-2048.png` | 推荐尺寸，适配多数生图模型与 ControlNet |',
      '| `structure-4096.png` | 大幅面与印刷用途 |',
      '',
      '## 三步',
      '',
      '1. 选一张 `structure-*.png` 作为图像参考或 ControlNet 输入。',
      '2. 从 `prompts.md` 挑一条提示词，按需替换画风段。',
      '3. 生成后用制图师工坊重排文字与图例——生图模型不负责写字。',
      '',
      '## 约定',
      '',
      '- 结构图不含文字、图例、罗盘、边框，避免模型模仿它画不好的元素。',
      '- 忠实度越高，海岸线与河道越贴近原图；越低越适合概念探索。',
      '- 本轮导出：陆地 ' + pct(stats.landShare) + '，城邦 ' + stats.cities.length +
        ' 座，河网 ' + stats.rivers.length + ' 段。',
      ''
    ].join('\n');
  }

  global.CartographerAiPack = {
    analyze: analyze,
    prompts: prompts,
    readme: readme,
    mapJson: mapJson,
    measure: measure,
    zipStore: zipStore,
    crc32: crc32,
    dataUrlToBytes: dataUrlToBytes,
    STYLES: STYLES,
    FIDELITY: FIDELITY
  };
})(window);
