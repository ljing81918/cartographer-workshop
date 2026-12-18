(function (global) {
  'use strict';

  const world = global.CartographerWorld;
  const workbench = global.CartographerWorkbench;
  const { lerp, clamp, createLocalId, cellIndexAt } = world;
  /* 画布尺寸随当前地图走：app 在切换/生成/载入地图时调用 setCanvas */
  let CW = world.CW;
  let CH = world.CH;
  let GW = world.GW;
  let GH = world.GH;

  function setCanvas(metrics) {
    if (!metrics) return;
    CW = metrics.CW;
    CH = metrics.CH;
    GW = metrics.GW;
    GH = metrics.GH;
  }
  const EPSILON = 1e-7;
  const MIN_CROP_WIDTH = 32;
  const NOTE_KINDS = new Set(['city', 'marker', 'river']);
  const PLACE_KINDS = new Set(['city', 'marker']);

  function readTags(input) {
    const pieces = Array.isArray(input) ? input : String(input || '').split(/[\s#,，、]+/u);
    return [...new Set(pieces.map((text) => String(text).trim().slice(0, 24)).filter(Boolean))].slice(0, 12);
  }

  function samePoint(a, b) {
    return Math.abs(a.x - b.x) < EPSILON && Math.abs(a.y - b.y) < EPSILON;
  }

  function contains(rect, point) {
    return point.x >= rect.x - EPSILON && point.y >= rect.y - EPSILON &&
      point.x <= rect.x + rect.width + EPSILON && point.y <= rect.y + rect.height + EPSILON;
  }

  function cropBounds(start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (Math.hypot(dx, dy) < 4) return null;
    let width = Math.max(Math.abs(dx), Math.abs(dy) * CW / CH, MIN_CROP_WIDTH);
    const availableX = dx < 0 ? start.x : CW - start.x;
    const availableY = dy < 0 ? start.y : CH - start.y;
    width = Math.min(width, availableX, availableY * CW / CH);
    if (width < MIN_CROP_WIDTH) return null;
    const height = width * CH / CW;
    return { x: dx < 0 ? start.x - width : start.x, y: dy < 0 ? start.y - height : start.y, width, height };
  }

  /* 局部重算要的是“用户拖出来的那块”，不做 16:10 的裁剪比例拉伸。
     子图裁剪仍用 cropBounds，因为子图必须与画布同比例。 */
  function patchBounds(start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    if (Math.hypot(dx, dy) < 8) return null;
    const x = clamp(Math.min(start.x, end.x), 0, CW);
    const y = clamp(Math.min(start.y, end.y), 0, CH);
    const width = Math.min(Math.abs(dx), CW - x);
    const height = Math.min(Math.abs(dy), CH - y);
    if (width < 8 || height < 8) return null;
    return { x, y, width, height };
  }

  function toChild(rect, point) {
    return {
      ...point,
      x: clamp((point.x - rect.x) / rect.width * CW, 0, CW),
      y: clamp((point.y - rect.y) / rect.height * CH, 0, CH)
    };
  }

  function toParent(rect, point) {
    return { x: rect.x + point.x / CW * rect.width, y: rect.y + point.y / CH * rect.height };
  }

  function clipSegment(a, b, rect) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    let enter = 0;
    let exit = 1;
    const limits = [
      [-dx, a.x - rect.x], [dx, rect.x + rect.width - a.x],
      [-dy, a.y - rect.y], [dy, rect.y + rect.height - a.y]
    ];
    for (const [p, q] of limits) {
      if (Math.abs(p) < EPSILON) {
        if (q < 0) return null;
      } else if (p < 0) {
        enter = Math.max(enter, q / p);
      } else {
        exit = Math.min(exit, q / p);
      }
    }
    if (enter >= exit) return null;
    function point(t) {
      const result = { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
      if (a.w !== undefined && b.w !== undefined) result.w = lerp(a.w, b.w, t);
      return result;
    }
    const first = point(enter);
    const last = point(exit);
    return samePoint(first, last) ? null : [first, last];
  }

  function clipPath(points, rect) {
    const parts = [];
    let part = null;
    for (let i = 1; i < points.length; i++) {
      const segment = clipSegment(points[i - 1], points[i], rect);
      if (!segment) {
        part = null;
        continue;
      }
      if (!part || !samePoint(part.at(-1), segment[0])) {
        part = [segment[0]];
        parts.push(part);
      }
      part.push(segment[1]);
      if (!contains(rect, points[i])) part = null;
    }
    return parts;
  }

  function area(ring) {
    let twiceArea = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      twiceArea += a.x * b.y - a.y * b.x;
    }
    return twiceArea / 2;
  }

  function intersects(a, b, c, d) {
    if (Math.max(a.x, b.x) < Math.min(c.x, d.x) - EPSILON || Math.max(c.x, d.x) < Math.min(a.x, b.x) - EPSILON ||
        Math.max(a.y, b.y) < Math.min(c.y, d.y) - EPSILON || Math.max(c.y, d.y) < Math.min(a.y, b.y) - EPSILON) return false;
    const side = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    const opposite = (left, right) => Math.abs(left) < EPSILON || Math.abs(right) < EPSILON || Math.sign(left) !== Math.sign(right);
    return opposite(side(a, b, c), side(a, b, d)) && opposite(side(c, d, a), side(c, d, b));
  }

  function validRing(points) {
    if (points.length < 3 || Math.abs(area(points)) < EPSILON) return false;
    for (let i = 0; i < points.length; i++) {
      const next = (i + 1) % points.length;
      if (samePoint(points[i], points[next])) return false;
      for (let j = i + 2; j < points.length; j++) {
        const last = (j + 1) % points.length;
        if (last !== i && intersects(points[i], points[next], points[j], points[last])) return false;
      }
    }
    return true;
  }

  function inRing(point, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i];
      const b = ring[j];
      if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) {
        inside = !inside;
      }
    }
    return inside;
  }

  function districtAt(districts, point) {
    return [...districts].reverse().find((district) => district.rings.some((ring) => inRing(point, ring)));
  }

  function clipRing(source, rect) {
    const ring = area(source) > 0 ? source : [...source].reverse();
    const corner = [
      { x: rect.x, y: rect.y }, { x: rect.x + rect.width, y: rect.y },
      { x: rect.x + rect.width, y: rect.y + rect.height }, { x: rect.x, y: rect.y + rect.height }
    ];
    const edges = new Map();
    const endpoints = [];
    const key = (point) => Math.round(point.x / EPSILON) + '/' + Math.round(point.y / EPSILON);
    function add(a, b) {
      const start = key(a);
      const end = key(b);
      if (start === end) return;
      const forward = start + ':' + end;
      const opposite = end + ':' + start;
      if (edges.has(opposite)) edges.delete(opposite);
      else edges.set(forward, { start, end, a, b });
    }
    for (let i = 0; i < ring.length; i++) {
      const segment = clipSegment(ring[i], ring[(i + 1) % ring.length], rect);
      if (!segment) continue;
      add(...segment);
      endpoints.push(...segment);
    }
    for (let i = 0; i < corner.length; i++) {
      const a = corner[i];
      const b = corner[(i + 1) % corner.length];
      const x = b.x - a.x;
      const y = b.y - a.y;
      const length = Math.hypot(x, y);
      const cuts = [0, 1];
      for (const point of endpoints) {
        if (Math.abs(x * (point.y - a.y) - y * (point.x - a.x)) / length > EPSILON) continue;
        const t = ((point.x - a.x) * x + (point.y - a.y) * y) / (length * length);
        if (t > EPSILON && t < 1 - EPSILON) cuts.push(t);
      }
      cuts.sort((u, v) => u - v);
      const position = (t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
      for (let k = 1; k < cuts.length; k++) {
        if (cuts[k] - cuts[k - 1] < EPSILON) continue;
        const sample = position((cuts[k] + cuts[k - 1]) * 0.5);
        sample.x -= y / length * 1e-5;
        sample.y += x / length * 1e-5;
        if (inRing(sample, ring)) add(position(cuts[k - 1]), position(cuts[k]));
      }
    }
    const next = new Map();
    for (const edge of edges.values()) {
      if (!next.has(edge.start)) next.set(edge.start, []);
      next.get(edge.start).push(edge);
    }
    const result = [];
    for (const first of edges.values()) {
      let edge = first;
      const visited = new Map();
      const points = [];
      while (edge && !edge.used) {
        visited.set(edge.start, points.length);
        edge.used = true;
        points.push(edge.a);
        if (visited.has(edge.end)) {
          const part = points.slice(visited.get(edge.end));
          if (validRing(part)) result.push(part);
          if (edge.end === first.start) break;
          points.length = visited.get(edge.end);
        }
        edge = next.get(edge.end)?.find((candidate) => !candidate.used);
      }
    }
    return result;
  }

  function pointSnapshot(item, kind, rect) {
    const snapshot = { notes: item.notes || '', tags: [...(item.tags || [])] };
    if (kind !== 'river') {
      snapshot.name = item.name || '';
      const point = rect ? toParent(rect, item) : item;
      snapshot.position = { x: point.x, y: point.y };
    }
    return snapshot;
  }

  function sameValue(a, b, key) {
    if (key === 'position') return samePoint(a, b);
    if (key === 'tags') return a.length === b.length && a.every((item, i) => item === b[i]);
    return a === b;
  }

  function cropWorld(parent, sourceMarkers, bounds, identity) {
    /* 子图继承父图尺寸：裁切是按父图网格重采样的，换尺寸会让细节密度不一致 */
    setCanvas(parent.metrics);
    const fields = {
      elev: new Float32Array(GW * GH), temp: new Float32Array(GW * GH), moist: new Float32Array(GW * GH),
      glyphDensity: new Float32Array(GW * GH), forced: new Int8Array(GW * GH), oceanFlag: new Uint8Array(GW * GH),
      lakeEdges: new Uint8Array(GW * GH), plateauMask: new Uint8Array(GW * GH)
    };
    if (parent.ratioClasses) fields.ratioClasses = new Uint8Array(GW * GH);
    const floatKeys = ['elev', 'temp', 'moist', 'glyphDensity'];
    for (let gy = 0; gy < GH; gy++) {
      const y = clamp((bounds.y + gy / (GH - 1) * bounds.height) / CH * (GH - 1), 0, GH - 1);
      const y0 = Math.floor(y);
      const y1 = Math.min(GH - 1, y0 + 1);
      for (let gx = 0; gx < GW; gx++) {
        const x = clamp((bounds.x + gx / (GW - 1) * bounds.width) / CW * (GW - 1), 0, GW - 1);
        const x0 = Math.floor(x);
        const x1 = Math.min(GW - 1, x0 + 1);
        const i = gy * GW + gx;
        const nearest = Math.round(y) * GW + Math.round(x);
        for (const key of floatKeys) {
          const src = parent[key];
          fields[key][i] = lerp(lerp(src[y0 * GW + x0], src[y0 * GW + x1], x - x0),
            lerp(src[y1 * GW + x0], src[y1 * GW + x1], x - x0), y - y0);
        }
        fields.forced[i] = parent.forced[nearest];
        fields.plateauMask[i] = parent.plateauMask?.[nearest] || 0;
        if (fields.ratioClasses) fields.ratioClasses[i] = parent.ratioClasses[nearest];
        if (parent.waterType[nearest] === 1) fields.oceanFlag[i] = 1;
        if (parent.waterType[nearest] === 2) fields.lakeEdges[i] = 1;
      }
    }

    const shared = [];
    const idMap = new Map();
    function inherit(kind, source, item, link = true) {
      const id = createLocalId();
      if (source.id && link && NOTE_KINDS.has(kind)) {
        shared.push({ kind, parentId: source.id, childId: id, baseline: pointSnapshot(source, kind) });
      }
      if (source.id && !idMap.has(source.id)) idMap.set(source.id, id);
      return { ...item, id };
    }
    const cities = parent.cities.filter((item) => contains(bounds, item))
      .map((item) => inherit('city', item, toChild(bounds, item)));
    const markers = sourceMarkers.filter((item) => contains(bounds, item))
      .map((item) => inherit('marker', item, toChild(bounds, item)));
    function paths(list, kind) {
      return list.flatMap((item) => clipPath(workbench.pathPoints(item), bounds).map((part, index) => {
        const inherited = inherit(kind, item, {
          ...item, points: part.map((point) => toChild(bounds, point)), linear: true,
          startCell: undefined, endCell: undefined, outlet: undefined
        }, index === 0);
        if (item.endpoints) {
          inherited.endpoints = {};
          for (const [end, point] of [['start', part[0]], ['end', part.at(-1)]]) {
            const link = item.endpoints[end];
            const original = end === 'start' ? item.points[0] : item.points.at(-1);
            if (link && idMap.has(link.id) && samePoint(original, point)) {
              inherited.endpoints[end] = { kind: link.kind, id: idMap.get(link.id) };
            }
          }
        }
        return inherited;
      }));
    }
    const districts = (parent.districts || []).flatMap((item) => {
      const rings = item.rings.flatMap((ring) => clipRing(ring, bounds))
        .map((ring) => ring.map((point) => toChild(bounds, point)));
      return rings.length ? [inherit('district', item, { ...item, rings })] : [];
    });
    for (const place of [...cities, ...markers]) place.districtId = idMap.get(place.districtId);
    const scale = { ...parent.scale };
    if (scale.widthKm) scale.widthKm = Math.max(Number.MIN_VALUE, scale.widthKm * (bounds.width / CW));
    const cropped = {
      ...fields, scale, cities, districts,
      metrics: world.currentMetrics(),
      seed: parent.seed, worldName: parent.worldName + ' · 区域图', terrainType: 'imported',
      rainfall: parent.rainfall, biomeMode: parent.biomeMode, biomeWeights: { ...parent.biomeWeights },
      biomeThresholds: { ...parent.biomeThresholds },
      dist: world.computeShoreDistance(fields.elev), regions: [], cellRegion: null,
      rivers: paths(parent.rivers, 'river'), customRivers: paths(parent.customRivers, 'river'), roads: paths(parent.roads, 'road'),
      parent: { projectId: identity, name: parent.worldName, bounds: { ...bounds }, shared }
    };
    const settings = world.getRegionSettings(parent.regions).flatMap((entry) => {
      const position = { x: entry.cell % GW / (GW - 1) * CW, y: Math.floor(entry.cell / GW) / (GH - 1) * CH };
      if (!contains(bounds, position)) return [];
      const converted = toChild(bounds, position);
      return [{ ...entry, cell: cellIndexAt(converted.x, converted.y) }];
    });
    world.deriveFeatures(cropped, settings);
    if (parent.riverSignature === parent.hydroSignature) cropped.riverSignature = cropped.hydroSignature;
    return { model: cropped, markers };
  }

  function roadIssues(road, elevation, places, rivers) {
    const points = workbench.pathPoints(road);
    const gaps = [];
    for (const [end, point] of [['start', points[0]], ['end', points.at(-1)]]) {
      const link = road.endpoints?.[end];
      if (!link) continue;
      const place = places.get(link.kind + ':' + link.id);
      if (!place) gaps.push({ end, reason: 'missing' });
      else if (Math.hypot(place.x - point.x, place.y - point.y) > 5) gaps.push({ end, reason: 'moved' });
    }
    let waterSections = 0;
    let wet = false;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const segments = Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.y - b.y) / 1.5));
      for (let j = 0; j <= segments; j++) {
        const next = elevation[cellIndexAt(lerp(a.x, b.x, j / segments), lerp(a.y, b.y, j / segments))] <= 0;
        if (next && !wet) waterSections++;
        wet = next;
      }
    }
    const crossings = [];
    for (const river of rivers) {
      const riverPoints = workbench.pathPoints(river);
      for (let i = 1; i < points.length; i++) {
        for (let j = 1; j < riverPoints.length; j++) {
          const a = riverPoints[j - 1];
          const b = riverPoints[j];
          if (!intersects(points[i - 1], points[i], a, b)) continue;
          const point = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 };
          if (!crossings.some((entry) => Math.hypot(entry.x - point.x, entry.y - point.y) < 12)) crossings.push(point);
        }
      }
    }
    return { gaps, waterSections, riverCrossings: crossings.length };
  }

  function suggestedDistrict(elevation, anchor, others) {
    if (elevation[cellIndexAt(anchor.x, anchor.y)] <= 0) return [];
    const ring = [];
    for (let i = 0; i < 48; i++) {
      const angle = i / 48 * Math.PI * 2;
      const dx = Math.cos(angle);
      const dy = Math.sin(angle);
      let cost = 0;
      let last = anchor;
      let lastHeight = elevation[cellIndexAt(anchor.x, anchor.y)];
      for (let distance = 4; cost < 190 && distance <= 200; distance += 4) {
        const point = { x: anchor.x + dx * distance, y: anchor.y + dy * distance };
        if (!contains({ x: 0, y: 0, width: CW, height: CH }, point)) break;
        const height = elevation[cellIndexAt(point.x, point.y)];
        if (height <= 0 || others.some((place) => Math.hypot(place.x - point.x, place.y - point.y) < distance)) break;
        cost += 4 + 60 * Math.abs(height - lastHeight) + 3 * height;
        lastHeight = height;
        last = { x: clamp(point.x, 0, CW), y: clamp(point.y, 0, CH) };
      }
      if (last === anchor) last = { x: clamp(anchor.x + dx, 0, CW), y: clamp(anchor.y + dy, 0, CH) };
      if (!ring.length || !samePoint(ring.at(-1), last)) ring.push(last);
    }
    if (ring.length > 1 && samePoint(ring[0], ring.at(-1))) ring.pop();
    return validRing(ring) && Math.abs(area(ring)) >= 16 ? ring : [];
  }

  global.CartographerBuilding = {
    NOTE_KINDS, PLACE_KINDS, MIN_CROP_WIDTH, readTags, samePoint, sameValue, contains, cropBounds,
    patchBounds, setCanvas,
    toChild, toParent, clipPath, clipRing, validRing, inRing, area, districtAt, pointSnapshot,
    cropWorld, roadIssues, suggestedDistrict
  };
})(window);
