(function (global) {
  'use strict';

  /* ================================================================
   * 地图体检：只读检查，返回可定位的问题列表
   * 不修改模型、不依赖画布；坐标为图内像素。
   * ================================================================ */

  const LEVEL_ORDER = { error: 0, warn: 1, info: 2 };
  const LEVEL_LABELS = { error: '需修复', warn: '建议检查', info: '提示' };

  function cellAt(x, y, CW, CH, GW, GH) {
    const gx = Math.max(0, Math.min(GW - 1, Math.round((x / CW) * (GW - 1))));
    const gy = Math.max(0, Math.min(GH - 1, Math.round((y / CH) * (GH - 1))));
    return gy * GW + gx;
  }

  function waterAt(model, cell) {
    return model.elev[cell] <= 0;
  }

  function regionTypeAt(model, cell) {
    const grid = model.cellRegion;
    if (!grid) return '';
    const index = grid[cell];
    const region = index >= 0 ? model.regions[index] : null;
    return region ? region.type : '';
  }

  function pointOf(item) {
    if (!item) return null;
    if (typeof item.x === 'number' && typeof item.y === 'number') return { x: item.x, y: item.y };
    if (item.points && item.points.length) {
      const mid = item.points[Math.floor(item.points.length / 2)];
      return { x: mid.x, y: mid.y };
    }
    return null;
  }

  function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function run(input) {
    const model = input.model;
    const markers = input.markers || [];
    const state = input.state || {};
    const stats = input.stats || null;
    const CW = input.CW;
    const CH = input.CH;
    const GW = input.GW;
    const GH = input.GH;
    const issues = [];
    const push = function (level, title, detail, target, hint) {
      issues.push({
        id: 'issue-' + (issues.length + 1),
        level: level,
        levelLabel: LEVEL_LABELS[level],
        title: title,
        detail: detail,
        hint: hint || '',
        target: target || null
      });
    };

    /* 1. 城邦落水 */
    for (const city of model.cities) {
      const cell = cellAt(city.x, city.y, CW, CH, GW, GH);
      if (waterAt(model, cell)) {
        push('error', '城邦「' + (city.name || '未命名') + '」落在水面',
          '城址高程 ' + model.elev[cell].toFixed(3) + '，成图后会被读作沉没城市。',
          { kind: 'city', obj: city, x: city.x, y: city.y },
          '用陆地笔抬升城址，或把城邦拖回陆地。');
      }
    }

    /* 2. 城邦过近 */
    let closePairs = 0;
    for (let i = 0; i < model.cities.length; i++) {
      for (let j = i + 1; j < model.cities.length; j++) {
        const a = model.cities[i];
        const b = model.cities[j];
        const gap = distance(a, b);
        if (gap >= 42 || closePairs >= 5) continue;
        closePairs++;
        push('warn', '城邦「' + a.name + '」与「' + b.name + '」间距过近',
          '中心距 ' + Math.round(gap) + ' 像素，标注与符号会互相挤压。',
          { kind: 'city', obj: a, x: a.x, y: a.y },
          '拉开距离，或把其中一个降为村镇。');
      }
    }

    /* 3. 地标重叠 */
    let markerPairs = 0;
    for (let i = 0; i < markers.length; i++) {
      for (let j = i + 1; j < markers.length; j++) {
        const gap = distance(markers[i], markers[j]);
        if (gap >= 16 || markerPairs >= 4) continue;
        markerPairs++;
        push('warn', '地标「' + (markers[i].name || '未命名') + '」与「' + (markers[j].name || '未命名') + '」重叠',
          '中心距 ' + Math.round(gap) + ' 像素，符号会叠在一起。',
          { kind: 'marker', obj: markers[i], x: markers[i].x, y: markers[i].y },
          '移动其中一个地标。');
      }
    }

    /* 4. 无名对象 */
    const unnamed = [];
    for (const city of model.cities) if (!city.name) unnamed.push({ kind: 'city', obj: city, label: '城邦' });
    for (const marker of markers) if (!marker.name) unnamed.push({ kind: 'marker', obj: marker, label: '地标' });
    for (const river of [...model.rivers, ...model.customRivers]) if (!river.name) unnamed.push({ kind: 'river', obj: river, label: '河流' });
    for (const road of model.roads) if (!road.name) unnamed.push({ kind: 'road', obj: road, label: '道路' });
    if (unnamed.length) {
      const first = unnamed[0];
      const point = pointOf(first.obj);
      push('info', '有 ' + unnamed.length + ' 个对象尚未命名',
        '包含：' + unnamed.slice(0, 5).map(function (item) { return item.label; }).join('、') +
        (unnamed.length > 5 ? ' 等' : '') + '。',
        { kind: first.kind, obj: first.obj, x: point ? point.x : null, y: point ? point.y : null },
        '选中对象后在地名栏补名称；未命名对象不参与标注避让。');
    }

    /* 5. 道路断头 */
    const roadEnds = [];
    for (const road of model.roads) {
      if (!road.points || road.points.length < 2) continue;
      roadEnds.push({ road: road, point: road.points[0] });
      roadEnds.push({ road: road, point: road.points[road.points.length - 1] });
    }
    const anchors = [...model.cities, ...markers];
    let deadEnds = 0;
    for (const end of roadEnds) {
      if (deadEnds >= 5) break;
      const nearAnchor = anchors.some(function (item) { return distance(item, end.point) < 30; });
      if (nearAnchor) continue;
      const nearRoad = roadEnds.some(function (other) {
        return other.road !== end.road && distance(other.point, end.point) < 18;
      });
      if (nearRoad) continue;
      deadEnds++;
      push('warn', '道路端点悬空',
        '端点位于 (' + Math.round(end.point.x) + ', ' + Math.round(end.point.y) + ')，未连接城邦、地标或其他道路。',
        { kind: 'road', obj: end.road, x: end.point.x, y: end.point.y },
        '把端点拖到城邦或另一条道路上。');
    }

    /* 6. 道路跨水未标桥渡 */
    let crossings = 0;
    for (const road of model.roads) {
      if (road.crossing || !road.points || road.points.length < 2) continue;
      let wet = null;
      for (let i = 1; i < road.points.length && !wet; i++) {
        const a = road.points[i - 1];
        const b = road.points[i];
        for (let step = 0; step <= 2; step++) {
          const t = step / 2;
          const x = a.x + (b.x - a.x) * t;
          const y = a.y + (b.y - a.y) * t;
          const cell = cellAt(x, y, CW, CH, GW, GH);
          if (!waterAt(model, cell)) continue;
          wet = { x: x, y: y };
          break;
        }
      }
      if (!wet || crossings >= 4) continue;
      crossings++;
      push('warn', '道路跨越水域但未标桥渡',
        '在 (' + Math.round(wet.x) + ', ' + Math.round(wet.y) + ') 处经过水面，成图后缺少桥或渡口符号。',
        { kind: 'road', obj: road, x: wet.x, y: wet.y },
        '在道路属性中把跨水处理设为桥梁或渡口。');
    }

    /* 7. 河流终点不在水体 */
    let inlandRivers = 0;
    const riverList = [...model.rivers, ...model.customRivers];
    for (const river of riverList) {
      if (!river.points || river.points.length < 2 || inlandRivers >= 4) continue;
      /* 局部重算在选区边界截断的河段，本来就不该入海，跳过 */
      if (river.cut) continue;
      const end = river.points[river.points.length - 1];
      const cell = cellAt(end.x, end.y, CW, CH, GW, GH);
      const type = regionTypeAt(model, cell);
      if (type === 'ocean' || type === 'lake' || waterAt(model, cell)) continue;
      /* 终点两格内若有湖泊，视为入湖 */
      let lakeNear = false;
      const gx = Math.round((end.x / CW) * (GW - 1));
      const gy = Math.round((end.y / CH) * (GH - 1));
      for (let dy = -2; dy <= 2 && !lakeNear; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const nx = gx + dx;
          const ny = gy + dy;
          if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
          const near = regionTypeAt(model, ny * GW + nx);
          if (near === 'lake' || near === 'ocean') { lakeNear = true; break; }
        }
      }
      if (lakeNear) continue;
      inlandRivers++;
      push('info', '河流终点位于内陆',
        '终点 (' + Math.round(end.x) + ', ' + Math.round(end.y) + ') 未入海或入湖，可能缺少内陆湖。',
        { kind: 'river', obj: river, x: end.x, y: end.y },
        '补一个湖泊，或把河道延伸到水域。');
    }

    /* 8. 标注被丢弃 */
    if (stats && stats.dropped > 0) {
      push('info', '有 ' + stats.dropped + ' 条地名未排下',
        '当前缩放与标注密度下，' + stats.placed + ' 条已排入，' + stats.dropped + ' 条被丢弃。',
        { panel: 'display' },
        '缩小字号、减少地名，或改用「出版」图层预设。');
    }

    /* 9. 导出分辨率 */
    const output = state.output || {};
    if (output.paper === 'free' && output.scale === 1) {
      push('info', '当前导出为屏幕分辨率',
        '1600 px 宽适合屏幕与网页；A4 300 DPI 印刷需要 3508 px 宽。',
        { panel: 'archive' },
        '在「存档 → 导出成图」中选择 A4/A3 与 300 DPI。');
    }
    if (output.paper && output.paper !== 'free' && output.dpi === 150) {
      push('info', '导出精度为 150 DPI',
        '纸张模式下 150 DPI 适合草稿；正式印刷建议 300 DPI。',
        { panel: 'archive' },
        '把精度切到 300 DPI。');
    }

    issues.sort(function (a, b) {
      return LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level];
    });
    const counts = { error: 0, warn: 0, info: 0, total: issues.length };
    for (const issue of issues) counts[issue.level]++;
    return { issues: issues, counts: counts };
  }

  global.CartographerDiagnostics = { run, cellAt, LEVEL_LABELS };
})(typeof window === 'undefined' ? self : window);
