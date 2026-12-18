(function (global) {
  'use strict';

  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function imageRect(imageWidth, imageHeight, width, height, fit) {
    const ratio = fit === 'cover' ? Math.max(width / imageWidth, height / imageHeight) :
      Math.min(width / imageWidth, height / imageHeight);
    const w = imageWidth * ratio;
    const h = imageHeight * ratio;
    return { x: (width - w) * 0.5, y: (height - h) * 0.5, width: w, height: h };
  }

  function rgb(hex) {
    const value = Number.parseInt(hex.slice(1), 16);
    return [value >> 16, value >> 8 & 255, value & 255];
  }

  function luminance(r, g, b) {
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }

  function classify(pixels, options) {
    const { mode, sea, min, max, invert, samples, bias } = options;
    const elev = new Float32Array(pixels.length / 4);
    const water = samples ? rgb(samples.water) : null;
    const land = samples ? rgb(samples.land) : null;
    let landCount = 0;
    let transparentCount = 0;
    for (let i = 0; i < elev.length; i++) {
      const offset = i * 4;
      const r = pixels[offset] / 255;
      const g = pixels[offset + 1] / 255;
      const b = pixels[offset + 2] / 255;
      const lum = luminance(r, g, b);
      if (pixels[offset + 3] < 128) {
        elev[i] = -0.18;
        transparentCount++;
      } else if (mode === 'height') {
        const ramp = clamp((lum * 255 - min) / (max - min), 0, 1);
        const h = invert ? 1 - ramp : ramp;
        elev[i] = h > sea ? (h - sea) / (1 - sea) : (h - sea) / sea;
      } else {
        const high = Math.max(r, g, b);
        const sat = high ? (high - Math.min(r, g, b)) / high : 0;
        let isWater;
        if (water) {
          const rr = pixels[offset];
          const gg = pixels[offset + 1];
          const bb = pixels[offset + 2];
          const distance = (color) => (rr - color[0]) ** 2 + (gg - color[1]) ** 2 + (bb - color[2]) ** 2;
          isWater = distance(water) <= distance(land);
        } else {
          isWater = (b > r + 0.05 && b >= g - 0.02 && b > 0.2 && sat > 0.06) ||
            (b > 0.45 && b > r * 1.12 && b > g * 1.03);
        }
        if (isWater) {
          elev[i] = -0.08 - 0.42 * clamp((0.5 - lum) / 0.5, 0, 1) - 0.12 * sat;
        } else {
          const relief = clamp((0.2 - sat) / 0.2, 0, 1) * clamp(1 - Math.abs(lum - 0.55) / 0.35, 0, 1);
          const green = clamp((g - (r + b) * 0.5) / 0.16, 0, 1);
          elev[i] = 0.018 + 0.12 * clamp((lum - 0.2) / 0.8, 0, 1) + 0.7 * relief + 0.05 * green;
        }
        if (!samples && bias === 'land' && elev[i] < 0.015) elev[i] = Math.min(0.12, elev[i] + 0.1);
        if (!samples && bias === 'sea' && elev[i] > -0.01) elev[i] = Math.max(-0.15, elev[i] - 0.04);
      }
      if (elev[i] > 0) landCount++;
    }
    return { elev, landCount, transparentCount };
  }

  global.CartographerImport = { imageRect, classify };
})(window);
