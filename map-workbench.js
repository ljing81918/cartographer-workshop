(function (global) {
  'use strict';

  const layers = {
    city: { label: '城邦', visibility: 'showCities' },
    marker: { label: '地标', visibility: 'showMarkers' },
    river: { label: '河流', visibility: 'showRivers' },
    road: { label: '道路', visibility: 'showRoads' },
    district: { label: '行政区', visibility: 'showDistricts' },
    region: { label: '地貌与水域', visibility: null }
  };

  const outputLayers = {
    showFeatures: '地貌符号',
    showRivers: '河流',
    showRoads: '道路',
    showDistricts: '行政区',
    showNotes: '地点说明',
    showCities: '城邦',
    showMarkers: '地标',
    showLabels: '地名',
    showReference: '参考图',
    showRegions: '地貌边界',
    showGrid: '坐标网格',
    showLegend: '图例',
    showCompass: '罗盘',
    showScale: '比例尺'
  };

  const publication = {
    viewScale: 1, analysisLayer: 'none', showFeatures: true, showRivers: true, showRoads: true,
    showCities: true, showMarkers: true, showLabels: true, showReference: false, showNotes: false, showDistricts: false,
    showRegions: false, showGrid: false, showLegend: true, showCompass: true, showScale: true
  };
  const analysis = {
    ...publication, showRoads: false, showMarkers: false, showLabels: false, showCompass: false, analysisOpacity: 0.76
  };
  const presets = {
    view: {},
    publication: publication,
    travel: { ...publication, showFeatures: false },
    political: { ...publication, showDistricts: true, showFeatures: false },
    elevation: { ...analysis, analysisLayer: 'elevation' },
    moisture: { ...analysis, analysisLayer: 'moisture' }
  };

  const pathCache = new WeakMap();

  function visible(view, kind, item) {
    const key = layers[kind].visibility;
    return !item?.hidden && !(view.forExport && item?.omitFromExport) && (!key || view[key]);
  }

  function pathPoints(path) {
    const source = path.points;
    if (path.derived || path.linear || source.length < 3) return source;
    if (pathCache.has(source)) return pathCache.get(source);

    const points = [source[0]];
    let from = source[0];
    for (let i = 1; i < source.length - 1; i++) {
      const control = source[i];
      const next = source[i + 1];
      const end = { x: (control.x + next.x) * 0.5, y: (control.y + next.y) * 0.5 };
      const length = Math.hypot(from.x - control.x, from.y - control.y) +
        Math.hypot(end.x - control.x, end.y - control.y);
      const steps = Math.min(32, Math.max(2, Math.ceil(length / 5)));
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const s = 1 - t;
        points.push({
          x: s * s * from.x + 2 * s * t * control.x + t * t * end.x,
          y: s * s * from.y + 2 * s * t * control.y + t * t * end.y
        });
      }
      from = end;
    }
    points.push(source[source.length - 1]);
    pathCache.set(source, points);
    return points;
  }

  function tracePath(context, points) {
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) context.lineTo(points[i].x, points[i].y);
  }

  function outputSettings(value) {
    const preset = Object.hasOwn(presets, value?.preset) ? value.preset : 'view';
    const overrides = {};
    for (const key of Object.keys(outputLayers)) {
      if (typeof value?.overrides?.[key] === 'boolean') overrides[key] = value.overrides[key];
    }
    const paper = ['free', 'a4', 'a3'].includes(value?.paper) ? value.paper : 'free';
    const orientation = value?.orientation === 'portrait' ? 'portrait' : 'landscape';
    const dpi = value?.dpi === 150 ? 150 : 300;
    const margin = [0, 12, 20].includes(value?.margin) ? value.margin : 0;
    const frame = ['double', 'ornate', 'none'].includes(value?.frame) ? value.frame : 'double';
    const titleStyle = ['center', 'left', 'cartouche'].includes(value?.titleStyle) ? value.titleStyle : 'center';
    return {
      preset: preset,
      scale: value?.scale === 2 ? 2 : 1,
      title: value?.title !== false,
      overrides: overrides,
      paper: paper,
      orientation: orientation,
      dpi: dpi,
      margin: margin,
      frame: frame,
      titleStyle: titleStyle
    };
  }

  function outputView(view, options) {
    return { ...view, ...presets[options.preset], ...options.overrides, viewScale: 1 };
  }

  function viewport(width, height, worldWidth, worldHeight, zoom, viewX, viewY) {
    const fit = Math.min(width / worldWidth, height / worldHeight);
    const scale = fit * zoom;
    const constrain = (offset, extent, available) => extent <= available
      ? (available - extent) / 2 : Math.max(available - extent, Math.min(0, offset));
    const x = constrain(viewX, worldWidth * scale, width);
    const y = constrain(viewY, worldHeight * scale, height);
    return { width, height, scale, x, y,
      left: Math.max(0, -x / scale), top: Math.max(0, -y / scale),
      right: Math.min(worldWidth, (width - x) / scale), bottom: Math.min(worldHeight, (height - y) / scale) };
  }

  function worldPoint(camera, x, y) {
    return { x: (x - camera.x) / camera.scale, y: (y - camera.y) / camera.scale };
  }

  global.CartographerWorkbench = { layers, outputLayers, visible, pathPoints, tracePath, outputSettings, outputView,
    viewport, worldPoint };
})(window);
