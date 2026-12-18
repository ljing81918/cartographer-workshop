(function (global) {
  'use strict';

  /* ================================================================
   * 矢量导出：几何整理（海岸环、区域多边形、行政区）与 SVG / GeoJSON 组装
   * 只做纯数据到文本的转换，不依赖画布与页面状态。
   * ================================================================ */

  function round2(value) {
    return Math.round(value * 100) / 100;
  }

  function esc(text) {
    return String(text == null ? '' : text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function keyOf(x, y) {
    return Math.round(x * 20) / 20 + ',' + Math.round(y * 20) / 20;
  }

  /* 无向线段串联：用于海岸线这类只给端点对的等值线 */
  function chainSegments(segments) {
    const edges = [];
    const at = new Map();
    for (let i = 0; i + 3 < segments.length; i += 4) {
      const a = [segments[i], segments[i + 1]];
      const b = [segments[i + 2], segments[i + 3]];
      const ka = keyOf(a[0], a[1]);
      const kb = keyOf(b[0], b[1]);
      if (ka === kb) continue;
      const id = edges.length;
      edges.push({ a: a, b: b, ka: ka, kb: kb, used: false });
      if (!at.has(ka)) at.set(ka, []);
      if (!at.has(kb)) at.set(kb, []);
      at.get(ka).push(id);
      at.get(kb).push(id);
    }
    const rings = [];
    for (let start = 0; start < edges.length; start++) {
      if (edges[start].used) continue;
      const first = edges[start];
      first.used = true;
      const ring = [first.a, first.b];
      const headKey = first.ka;
      let cursor = first.kb;
      let guard = 0;
      while (cursor !== headKey && guard++ < edges.length + 8) {
        const candidates = at.get(cursor) || [];
        let next = null;
        for (let k = 0; k < candidates.length; k++) {
          if (!edges[candidates[k]].used) {
            next = edges[candidates[k]];
            break;
          }
        }
        if (!next) break;
        next.used = true;
        const forward = next.ka === cursor;
        ring.push(forward ? next.b : next.a);
        cursor = forward ? next.kb : next.ka;
      }
      if (ring.length >= 4 && cursor === headKey) rings.push(ring);
    }
    return rings;
  }

  /* 有向边串联：区域边界自带方向，可直接保留洞的绕向 */
  function chainDirected(edges) {
    const byStart = new Map();
    for (let i = 0; i < edges.length; i++) {
      const key = keyOf(edges[i][0][0], edges[i][0][1]);
      if (!byStart.has(key)) byStart.set(key, []);
      byStart.get(key).push(i);
    }
    const used = new Uint8Array(edges.length);
    const rings = [];
    for (let start = 0; start < edges.length; start++) {
      if (used[start]) continue;
      used[start] = 1;
      const ring = [edges[start][0], edges[start][1]];
      const headKey = keyOf(edges[start][0][0], edges[start][0][1]);
      let cursor = keyOf(edges[start][1][0], edges[start][1][1]);
      let guard = 0;
      while (cursor !== headKey && guard++ < edges.length + 8) {
        const candidates = byStart.get(cursor) || [];
        let next = -1;
        for (let k = 0; k < candidates.length; k++) {
          if (!used[candidates[k]]) {
            next = candidates[k];
            break;
          }
        }
        if (next < 0) break;
        used[next] = 1;
        ring.push(edges[next][1]);
        cursor = keyOf(edges[next][1][0], edges[next][1][1]);
      }
      if (ring.length >= 4 && cursor === headKey) rings.push(ring);
    }
    return rings;
  }

  function ringSignedArea(ring) {
    let sum = 0;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum / 2;
  }

  function ringBox(ring) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i];
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1];
      if (p[1] > maxY) maxY = p[1];
    }
    return [minX, minY, maxX, maxY];
  }

  function boxContains(box, inner) {
    return box[0] <= inner[0] && box[1] <= inner[1] && box[2] >= inner[2] && box[3] >= inner[3];
  }

  function pointInRing(point, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0];
      const yi = ring[i][1];
      const xj = ring[j][0];
      const yj = ring[j][1];
      if ((yi > point[1]) !== (yj > point[1]) &&
        point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi || 1e-9) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  /* 按包含深度把环分成外环与洞，供 GeoJSON 组装 */
  function groupRings(rings) {
    const boxes = rings.map(ringBox);
    const outers = [];
    for (let i = 0; i < rings.length; i++) {
      let depth = 0;
      for (let j = 0; j < rings.length; j++) {
        if (i === j) continue;
        if (!boxContains(boxes[j], boxes[i])) continue;
        if (pointInRing(rings[i][0], rings[j])) depth++;
      }
      if (depth % 2 === 0) outers.push({ ring: rings[i], area: Math.abs(ringSignedArea(rings[i])), holes: [] });
    }
    for (let i = 0; i < rings.length; i++) {
      if (outers.some(function (outer) { return outer.ring === rings[i]; })) continue;
      let owner = null;
      for (const outer of outers) {
        if (!boxContains(ringBox(outer.ring), boxes[i])) continue;
        if (!pointInRing(rings[i][0], outer.ring)) continue;
        if (!owner || outer.area < owner.area) owner = outer;
      }
      if (owner) owner.holes.push(rings[i]);
    }
    return outers;
  }

  function orientRing(ring, positive) {
    const area = ringSignedArea(ring);
    if ((area > 0) === positive) return ring;
    return ring.slice().reverse();
  }

  function ringPath(ring) {
    let out = 'M' + round2(ring[0][0]) + ' ' + round2(ring[0][1]);
    for (let i = 1; i < ring.length; i++) out += 'L' + round2(ring[i][0]) + ' ' + round2(ring[i][1]);
    return out + 'Z';
  }

  function ringsPath(rings) {
    return rings.map(ringPath).join('');
  }

  /* 海岸环：世界模型已把等值线拆成无序线段，这里串回闭合环 */
  function coastRings(model) {
    if (!model || !model.coast || !model.coast.length) return [];
    return chainSegments(model.coast);
  }

  /* 区域多边形：沿网格单元边界取环，保留海陆、湖泊与飞地 */
  function regionRings(model, regionIndex, GW, GH, CW, CH) {
    const grid = model.cellRegion;
    const region = model.regions[regionIndex];
    if (!grid || !region || !region.cells) return [];
    const sx = CW / (GW - 1);
    const sy = CH / (GH - 1);
    const edges = [];
    const cells = region.cells;
    for (let k = 0; k < cells.length; k++) {
      const cell = cells[k];
      const gx = cell % GW;
      const gy = (cell / GW) | 0;
      const x0 = (gx - 0.5) * sx;
      const x1 = (gx + 0.5) * sx;
      const y0 = (gy - 0.5) * sy;
      const y1 = (gy + 0.5) * sy;
      const same = function (nx, ny) {
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) return false;
        return grid[ny * GW + nx] === regionIndex;
      };
      if (!same(gx, gy - 1)) edges.push([[x0, y0], [x1, y0]]);
      if (!same(gx + 1, gy)) edges.push([[x1, y0], [x1, y1]]);
      if (!same(gx, gy + 1)) edges.push([[x1, y1], [x0, y1]]);
      if (!same(gx - 1, gy)) edges.push([[x0, y1], [x0, y0]]);
    }
    return chainDirected(edges);
  }

  function geoJsonRing(ring, positive) {
    const flipped = orientRing(ring, positive).map(function (p) {
      return [round2(p[0]), round2(p[1])];
    });
    const first = flipped[0];
    const last = flipped[flipped.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) flipped.push([first[0], first[1]]);
    return flipped;
  }

  function flipY(ring, CH) {
    return ring.map(function (p) { return [p[0], CH - p[1]]; });
  }

  function polygonCoords(rings, CH) {
    const groups = groupRings(rings.map(function (ring) { return flipY(ring, CH); }));
    return groups.map(function (group) {
      const outer = geoJsonRing(group.ring, true);
      const holes = group.holes.map(function (hole) { return geoJsonRing(hole, false); });
      return [outer].concat(holes);
    });
  }

  function pointsOfPath(item, smooth) {
    const points = smooth ? smooth(item) : item.points;
    return (points || []).map(function (p) { return [round2(p.x), round2(p.y)]; })
      .filter(function (p, index, list) {
        if (index === 0) return true;
        const prev = list[index - 1];
        return p[0] !== prev[0] || p[1] !== prev[1];
      });
  }

  function toGeoJson(options) {
    const model = options.model;
    const markers = options.markers || [];
    const CH = options.CH;
    const GW = options.GW;
    const GH = options.GH;
    const visible = options.visible || function () { return true; };
    const smooth = options.smooth;
    const features = [];

    const coast = coastRings(model);
    if (coast.length) {
      const groups = groupRings(coast.map(function (ring) { return flipY(ring, CH); }));
      const coords = groups.map(function (group) {
        return [geoJsonRing(group.ring, true)].concat(group.holes.map(function (hole) {
          return geoJsonRing(hole, false);
        }));
      });
      features.push({
        type: 'Feature',
        properties: { id: 'land', kind: 'land', name: '陆地' },
        geometry: { type: 'MultiPolygon', coordinates: coords }
      });
    }

    for (let i = 0; i < model.regions.length; i++) {
      const region = model.regions[i];
      if (region.area < 8) continue;
      const rings = regionRings(model, i, GW, GH, options.CW, CH);
      if (!rings.length) continue;
      features.push({
        type: 'Feature',
        properties: {
          id: region.uid || 'region-' + i, kind: 'region', name: region.name || '',
          terrain: region.type, area: region.area
        },
        geometry: { type: 'MultiPolygon', coordinates: polygonCoords(rings, CH) }
      });
    }

    for (const district of model.districts || []) {
      if (!visible('district', district) || !district.rings || !district.rings.length) continue;
      const rings = district.rings.map(function (ring) {
        return ring.map(function (p) { return [p.x, p.y]; });
      });
      features.push({
        type: 'Feature',
        properties: {
          id: district.id || district.name, kind: 'district', name: district.name || '',
          color: district.color
        },
        geometry: { type: 'MultiPolygon', coordinates: polygonCoords(rings, CH) }
      });
    }

    for (const river of model.rivers || []) {
      if (!visible('river', river)) continue;
      const coords = pointsOfPath(river, smooth).map(function (p) { return [p[0], CH - p[1]]; });
      if (coords.length < 2) continue;
      features.push({
        type: 'Feature',
        properties: {
          id: river.id || 'river', kind: 'river', name: river.name || '',
          derived: Boolean(river.derived)
        },
        geometry: { type: 'LineString', coordinates: coords }
      });
    }
    for (const river of model.customRivers || []) {
      if (!visible('river', river)) continue;
      const coords = pointsOfPath(river, smooth).map(function (p) { return [p[0], CH - p[1]]; });
      if (coords.length < 2) continue;
      features.push({
        type: 'Feature',
        properties: { id: river.id || 'river', kind: 'river', name: river.name || '', derived: false },
        geometry: { type: 'LineString', coordinates: coords }
      });
    }

    for (const road of model.roads || []) {
      if (!visible('road', road)) continue;
      const coords = pointsOfPath(road, smooth).map(function (p) { return [p[0], CH - p[1]]; });
      if (coords.length < 2) continue;
      features.push({
        type: 'Feature',
        properties: { id: road.id || 'road', kind: 'road', name: road.name || '', bridge: Boolean(road.bridge) },
        geometry: { type: 'LineString', coordinates: coords }
      });
    }

    for (const city of model.cities || []) {
      if (!visible('city', city)) continue;
      features.push({
        type: 'Feature',
        properties: {
          id: city.id || city.name, kind: 'city', name: city.name || '', tier: city.tier,
          capital: city.tier === 2, district: city.district || '', notes: city.notes || ''
        },
        geometry: { type: 'Point', coordinates: [round2(city.x), round2(CH - city.y)] }
      });
    }

    for (const marker of markers) {
      if (!visible('marker', marker)) continue;
      features.push({
        type: 'Feature',
        properties: {
          id: marker.id || marker.name, kind: 'marker', marker: marker.type || 'landmark',
          name: marker.name || '', notes: marker.notes || ''
        },
        geometry: { type: 'Point', coordinates: [round2(marker.x), round2(CH - marker.y)] }
      });
    }

    return {
      type: 'FeatureCollection',
      name: model.worldName || '未命名世界',
      properties: {
        generator: '制图师工坊',
        generatorVersion: options.generatorVersion,
        seed: model.seed,
        coordinateSystem: 'map-pixels · origin bottom-left · y up',
        width: options.CW,
        height: CH,
        featureCount: features.length
      },
      features: features
    };
  }

  function svgText(label, halo) {
    const anchor = label.align === 'left' ? 'start' : label.align === 'right' ? 'end' : 'middle';
    const rotate = typeof label.angle === 'number' && Math.abs(label.angle) > 0.001
      ? ' transform="rotate(' + (Math.round(label.angle * 180 / Math.PI * 100) / 100) + ' ' +
        round2(label.x) + ' ' + round2(label.y) + ')"'
      : '';
    return '<text x="' + round2(label.x) + '" y="' + round2(label.y) + '"' +
      ' text-anchor="' + anchor + '"' + rotate +
      ' style="font:' + esc(label.font) + '"' +
      ' fill="' + esc(label.color) + '"' +
      ' stroke="' + esc(halo) + '" stroke-width="4" stroke-linejoin="round"' +
      ' paint-order="stroke" xml:space="preserve">' + esc(label.text) + '</text>';
  }

  function buildSvg(scene) {
    const page = scene.page;
    const parts = [];
    parts.push('<?xml version="1.0" encoding="UTF-8"?>');
    parts.push('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"' +
      ' width="' + round2(page.width) + '" height="' + round2(page.height) + '"' +
      ' viewBox="0 0 ' + round2(page.width) + ' ' + round2(page.height) + '">');
    parts.push('<title>' + esc(scene.title ? scene.title.name : '') + '</title>');
    parts.push('<desc>' + esc('由制图师工坊导出 · 文字为可编辑矢量，底图为嵌入栅格') + '</desc>');
    parts.push('<rect width="100%" height="100%" fill="' + esc(scene.paper) + '"/>');

    if (scene.raster && scene.raster.href) {
      parts.push('<image x="' + round2(scene.raster.x) + '" y="' + round2(scene.raster.y) + '"' +
        ' width="' + round2(scene.raster.width) + '" height="' + round2(scene.raster.height) +
        '" preserveAspectRatio="none" xlink:href="' + scene.raster.href + '"/>');
    }

    if (scene.title) {
      const title = scene.title;
      parts.push('<g transform="translate(' + round2(title.x) + ' ' + round2(title.y) + ') scale(' +
        (title.scale || 1) + ')">');
      parts.push(title.markup || '');
      parts.push('</g>');
    }

    if (scene.labels && scene.labels.length) {
      parts.push('<g id="labels" transform="translate(' + round2(scene.map.x) + ' ' +
        round2(scene.map.y) + ') scale(' + (scene.map.scale || 1) + ')">');
      for (const label of scene.labels) parts.push(svgText(label, scene.halo));
      parts.push('</g>');
    }

    if (scene.extra) parts.push(scene.extra);
    parts.push('</svg>');
    return parts.join('\n');
  }

  global.CartographerVector = {
    chainSegments, chainDirected, ringSignedArea, groupRings, coastRings, regionRings,
    polygonCoords, toGeoJson, buildSvg, esc, round2
  };
})(typeof window === 'undefined' ? self : window);
