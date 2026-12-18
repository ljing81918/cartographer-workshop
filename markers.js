/* 标注符号方案库：A 手绘地物 / B 英雄无敌 / C 魔兽世界 / D 暗黑破坏神 / E 指环王
 * 全部按 64 单位网格矢量绘制；尺寸已缩小，以线条为主、减少深色填色。
 */
(function (global) {
  'use strict';

  const A = (function () {

  const THEMES = {
    parchment: {
      outline: '#43311d', lw: 2.0,
      fillTop: '#e2cb97', fillBottom: '#b79a63', fillDark: '#96794a',
      highlight: 'rgba(250,238,208,0.85)', crease: 'rgba(67,49,29,0.5)',
      darkFill: '#4a3822', spiral: '#b39864', gold: '#d9a441', accent: '#a9522f',
      water: '#7c9c93', waterLight: '#c4d7cb', moss: '#6e7a3e',
      smoke: 'rgba(92,78,58,0.75)', wood: '#6b4b2a', shadow: 'rgba(50,34,16,0.18)',
      glow: 'rgba(217,164,65,0.45)', glowBg: null
    },
    ink: {
      outline: '#3c3a35', lw: 1.9,
      fillTop: '#f8f5ec', fillBottom: '#e6e0cf', fillDark: '#d3ccb8',
      highlight: 'rgba(255,255,255,0.95)', crease: 'rgba(60,58,53,0.5)',
      darkFill: '#4a463d', spiral: '#948c7b', gold: '#b98a3f', accent: '#98462f',
      water: '#7d9498', waterLight: '#c9d6d5', moss: '#7b8261',
      smoke: 'rgba(90,86,76,0.75)', wood: '#6c6150', shadow: 'rgba(70,66,58,0.16)',
      glow: 'rgba(185,138,63,0.3)', glowBg: null
    },
    night: {
      outline: '#d9b46c', lw: 1.8,
      fillTop: '#243230', fillBottom: '#141d20', fillDark: '#0d1417',
      highlight: 'rgba(246,222,168,0.5)', crease: 'rgba(217,180,108,0.35)',
      darkFill: '#070c0e', spiral: '#8fa89b', gold: '#f0c777', accent: '#c98048',
      water: '#4f7f80', waterLight: '#9fc2b8', moss: '#5f7a5c',
      smoke: 'rgba(180,170,140,0.4)', wood: '#a98550', shadow: 'rgba(0,0,0,0.42)',
      glow: 'rgba(240,199,119,0.5)', glowBg: null
    }
  };

/* 标注符号：手绘地物风格（64 单位设计网格） */

function shape(ctx, draw, t, o) {
  o = o || {};
  ctx.beginPath();
  draw(ctx);
  if (!o.noFill) {
    if (o.fill) {
      ctx.fillStyle = o.fill;
    } else {
      const y0 = o.y0 == null ? 8 : o.y0;
      const y1 = o.y1 == null ? 56 : o.y1;
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, o.top || t.fillTop);
      g.addColorStop(1, o.bottom || t.fillBottom);
      ctx.fillStyle = g;
    }
    ctx.fill();
  }
  if (!o.noStroke) {
    ctx.lineWidth = o.lw || t.lw;
    ctx.strokeStyle = o.stroke || t.outline;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function stroke(ctx, draw, color, lw) {
  ctx.beginPath();
  draw(ctx);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function iconLandmark(ctx, t) {
  ctx.beginPath();
  ctx.ellipse(32, 52.5, 16, 3.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = t.shadow;
  ctx.fill();
  shape(ctx, function (c) {
    c.moveTo(21, 50); c.lineTo(43, 50); c.lineTo(41, 54); c.lineTo(23, 54); c.closePath();
  }, t, { top: t.fillDark, bottom: t.fillBottom, lw: t.lw * 0.9 });
  shape(ctx, function (c) { c.ellipse(18, 51, 4.5, 3, 0, 0, Math.PI * 2); }, t, { lw: t.lw * 0.8 });
  shape(ctx, function (c) { c.ellipse(46, 51.5, 4, 2.6, 0, 0, Math.PI * 2); }, t, { lw: t.lw * 0.8 });
  shape(ctx, function (c) {
    c.moveTo(27, 15); c.lineTo(36, 13.5); c.lineTo(38, 50); c.lineTo(26, 50); c.closePath();
  }, t, {});
  shape(ctx, function (c) {
    c.moveTo(26.2, 15.4); c.lineTo(36.8, 13.8); c.lineTo(36, 10.4); c.lineTo(27, 12); c.closePath();
  }, t, { top: t.fillTop, bottom: t.fillDark, lw: t.lw * 0.9 });
  stroke(ctx, function (c) { c.moveTo(28.2, 19); c.lineTo(27, 46); }, t.highlight, 1.4);
  const glow = ctx.createRadialGradient(32, 30, 1, 32, 30, 12);
  glow.addColorStop(0, t.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(18, 16, 28, 28);
  ctx.beginPath();
  ctx.moveTo(32, 25); ctx.lineTo(35.5, 31); ctx.lineTo(32, 37); ctx.lineTo(28.5, 31); ctx.closePath();
  ctx.fillStyle = t.gold;
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  stroke(ctx, function (c) { c.moveTo(34.5, 40); c.lineTo(33, 46); }, t.crease, 1);
}

function iconRuin(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(12, 52); c.lineTo(52, 52); }, t.outline, t.lw * 0.9);
  shape(ctx, function (c) { c.rect(17, 26, 7, 25); }, t, {});
  shape(ctx, function (c) { c.rect(14, 21.5, 13, 4.5); }, t, { top: t.fillTop, bottom: t.fillDark, lw: t.lw * 0.9 });
  shape(ctx, function (c) {
    c.moveTo(39, 50); c.lineTo(39, 36); c.lineTo(46, 33); c.lineTo(46, 50); c.closePath();
  }, t, {});
  shape(ctx, function (c) {
    c.moveTo(33, 45); c.lineTo(50, 40.5); c.lineTo(52, 46.5); c.lineTo(35, 51); c.closePath();
  }, t, { top: t.fillTop, bottom: t.fillDark });
  stroke(ctx, function (c) { c.moveTo(20.5, 27); c.lineTo(20.5, 49); }, t.crease, 1);
  stroke(ctx, function (c) { c.moveTo(42.5, 38); c.lineTo(42.5, 49); }, t.crease, 1);
  stroke(ctx, function (c) { c.moveTo(37, 43); c.lineTo(40, 48); }, t.crease, 1);
  stroke(ctx, function (c) {
    c.moveTo(15, 60); c.moveTo(15, 58); c.lineTo(15, 52);
    c.moveTo(16.5, 55); c.lineTo(18.5, 50);
  }, t.moss, 1.4);
  stroke(ctx, function (c) { c.moveTo(48, 52); c.lineTo(48, 47); c.moveTo(49, 50); c.lineTo(51, 46); }, t.moss, 1.4);
}

function iconCave(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(12, 50);
    c.bezierCurveTo(9, 38, 14, 24, 23, 18);
    c.bezierCurveTo(30, 13, 40, 14, 46, 20);
    c.bezierCurveTo(54, 27, 55, 40, 50, 49);
    c.bezierCurveTo(47, 53, 42, 54, 35, 54);
    c.lineTo(20, 54);
    c.bezierCurveTo(15, 54, 13, 52, 12, 50);
    c.closePath();
  }, t, {});
  shape(ctx, function (c) {
    c.moveTo(22, 49);
    c.bezierCurveTo(20, 36, 24, 25, 32, 25);
    c.bezierCurveTo(40, 25, 44, 33, 43, 45);
    c.bezierCurveTo(42, 50, 38, 52, 32, 52);
    c.bezierCurveTo(27, 52, 23, 51, 22, 49);
    c.closePath();
  }, t, { fill: t.darkFill, noStroke: false, lw: t.lw * 0.9 });
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = t.spiral;
  ctx.lineCap = 'round';
  let ang = -0.5;
  for (let i = 0; i < 3; i++) {
    const rr = 5.8 - i * 1.7;
    ctx.beginPath();
    ctx.arc(32.4, 35.2, rr, ang, ang + Math.PI * 1.42);
    ctx.stroke();
    ang += Math.PI * 1.42;
  }
  dot(ctx, 32.2, 35.2, 1.1, t.spiral);
  shape(ctx, function (c) { c.moveTo(24, 27); c.lineTo(26.5, 31.5); c.lineTo(28.5, 27.5); c.closePath(); }, t, { fill: t.darkFill, noStroke: true });
  shape(ctx, function (c) { c.moveTo(34, 26.5); c.lineTo(36.5, 32); c.lineTo(38.5, 28); c.closePath(); }, t, { fill: t.darkFill, noStroke: true });
  stroke(ctx, function (c) { c.moveTo(17, 34); c.lineTo(20, 40); c.moveTo(46, 30); c.lineTo(48, 36); }, t.crease, 1.2);
  stroke(ctx, function (c) { c.moveTo(14, 50); c.lineTo(13, 54); }, t.moss, 1.3);
}

function iconBattle(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(13, 53);
    c.quadraticCurveTo(32, 43, 51, 53);
    c.closePath();
  }, t, { top: t.fillDark, bottom: t.fillBottom, lw: t.lw * 0.9 });
  function sword(mirror) {
    ctx.save();
    if (mirror) { ctx.translate(64, 0); ctx.scale(-1, 1); }
    shape(ctx, function (c) {
      c.moveTo(20, 14); c.lineTo(24, 12); c.lineTo(41, 44); c.lineTo(37, 47); c.closePath();
    }, t, { top: '#ded5bd', bottom: '#a99b7d' });
    shape(ctx, function (c) {
      c.moveTo(14, 20); c.lineTo(18, 15); c.lineTo(27, 12); c.lineTo(24, 17); c.closePath();
    }, t, { top: t.fillTop, bottom: t.fillDark, lw: t.lw * 0.9 });
    shape(ctx, function (c) {
      c.moveTo(15, 19); c.lineTo(19, 14.5); c.lineTo(22, 17); c.lineTo(18, 21.5); c.closePath();
    }, t, { top: t.fillTop, bottom: t.fillDark, lw: t.lw * 0.9 });
    ctx.beginPath();
    ctx.arc(15, 18, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = t.gold;
    ctx.fill();
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = t.outline;
    ctx.stroke();
    stroke(ctx, function (c) { c.moveTo(22.5, 16); c.lineTo(38, 44); }, t.highlight, 1.1);
    ctx.restore();
  }
  sword(false);
  sword(true);
  shape(ctx, function (c) {
    c.moveTo(8, 37); c.lineTo(17, 34); c.lineTo(19, 45); c.lineTo(12, 50); c.lineTo(7, 44); c.closePath();
  }, t, { top: t.fillTop, bottom: t.fillDark });
  stroke(ctx, function (c) { c.moveTo(12, 39); c.lineTo(13.5, 46); }, t.crease, 1.1);
  dot(ctx, 13, 41.5, 1.2, t.gold);
}

function iconPort(ctx, t) {
  stroke(ctx, function (c) {
    c.moveTo(10, 52);
    c.quadraticCurveTo(18, 49, 26, 52);
    c.quadraticCurveTo(34, 55, 42, 52);
    c.quadraticCurveTo(48, 50, 54, 52);
  }, t.water, 2.2);
  ctx.beginPath();
  ctx.arc(32, 15.5, 3.4, 0, Math.PI * 2);
  ctx.lineWidth = t.lw;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  shape(ctx, function (c) {
    c.moveTo(29.6, 20); c.lineTo(34.4, 20); c.lineTo(34, 44); c.lineTo(30, 44); c.closePath();
  }, t, { top: t.fillTop, bottom: t.fillDark });
  shape(ctx, function (c) {
    c.moveTo(21, 23.5); c.lineTo(43, 23.5); c.lineTo(43, 27); c.lineTo(21, 27); c.closePath();
  }, t, { top: t.fillTop, bottom: t.fillDark });
  stroke(ctx, function (c) {
    c.moveTo(20, 33);
    c.quadraticCurveTo(18, 48, 32, 49);
    c.quadraticCurveTo(46, 48, 44, 33);
  }, t.outline, 3.4);
  stroke(ctx, function (c) {
    c.moveTo(20, 33);
    c.quadraticCurveTo(18, 48, 32, 49);
    c.quadraticCurveTo(46, 48, 44, 33);
  }, t.fillTop, 1.5);
  shape(ctx, function (c) { c.moveTo(17, 30); c.lineTo(23.5, 30); c.lineTo(20, 36); c.closePath(); }, t, { top: t.fillTop, bottom: t.fillDark, lw: 1.2 });
  shape(ctx, function (c) { c.moveTo(47, 30); c.lineTo(40.5, 30); c.lineTo(44, 36); c.closePath(); }, t, { top: t.fillTop, bottom: t.fillDark, lw: 1.2 });
  ctx.beginPath();
  ctx.ellipse(32, 31, 4.8, 2.3, 0, 0, Math.PI * 2);
  ctx.strokeStyle = t.crease;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(32, 35.5, 4.4, 2.1, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function iconShrine(ctx, t) {
  const glow = ctx.createRadialGradient(32, 21, 1, 32, 21, 18);
  glow.addColorStop(0, t.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(10, 2, 44, 40);
  shape(ctx, function (c) { c.rect(19, 48, 26, 4); }, t, { top: t.fillTop, bottom: t.fillDark });
  shape(ctx, function (c) { c.rect(22, 44, 20, 4); }, t, { top: t.fillTop, bottom: t.fillDark });
  shape(ctx, function (c) {
    c.moveTo(28, 44); c.lineTo(28, 28); c.lineTo(36, 28); c.lineTo(36, 44); c.closePath();
  }, t, {});
  stroke(ctx, function (c) { c.moveTo(32, 31); c.lineTo(32, 41); }, t.gold, 1.3);
  ctx.beginPath();
  ctx.arc(32, 22, 5, 0, Math.PI * 2);
  ctx.fillStyle = t.gold;
  ctx.fill();
  ctx.lineWidth = t.lw;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  dot(ctx, 32, 22, 2, t.darkFill);
  stroke(ctx, function (c) {
    c.moveTo(30, 19);
    c.bezierCurveTo(24, 14, 20, 10, 16, 7);
    c.moveTo(23, 12);
    c.bezierCurveTo(22, 8, 21, 6, 19, 4);
    c.moveTo(34, 19);
    c.bezierCurveTo(40, 14, 44, 10, 48, 7);
    c.moveTo(41, 12);
    c.bezierCurveTo(42, 8, 43, 6, 45, 4);
  }, t.outline, t.lw);
  stroke(ctx, function (c) {
    c.moveTo(31, 26); c.lineTo(31, 42);
    c.moveTo(29.5, 31); c.lineTo(34.5, 31);
  }, t.crease, 1);
}

function iconTower(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(13, 51); c.lineTo(16, 46.5); c.lineTo(22, 45.5); c.lineTo(27, 48);
    c.lineTo(28, 52); c.lineTo(20, 53.5); c.lineTo(15, 53); c.closePath();
  }, t, { lw: t.lw * 0.85 });
  shape(ctx, function (c) {
    c.moveTo(37, 52); c.lineTo(38, 47.5); c.lineTo(43, 46); c.lineTo(48, 48);
    c.lineTo(49, 52); c.lineTo(44, 53.5); c.closePath();
  }, t, { lw: t.lw * 0.85 });
  shape(ctx, function (c) {
    c.moveTo(28, 22); c.lineTo(36, 22); c.lineTo(34.5, 50); c.lineTo(29.5, 50); c.closePath();
  }, t, {});
  shape(ctx, function (c) {
    c.moveTo(26, 18); c.lineTo(38, 18); c.lineTo(38, 22); c.lineTo(26, 22); c.closePath();
  }, t, { top: t.fillTop, bottom: t.fillDark, lw: t.lw * 0.9 });
  shape(ctx, function (c) { c.moveTo(25, 18); c.lineTo(32, 6); c.lineTo(39, 18); c.closePath(); }, t, { top: t.fillDark, bottom: t.fillBottom });
  stroke(ctx, function (c) { c.moveTo(32, 6); c.lineTo(32, 2); }, t.outline, 1.5);
  shape(ctx, function (c) { c.moveTo(32, 2); c.lineTo(42, 4.5); c.lineTo(32, 8); c.closePath(); }, t, { fill: t.accent, lw: 1.2 });
  shape(ctx, function (c) { c.rect(30.8, 30, 2.4, 5.2); }, t, { fill: t.darkFill, lw: 1 });
  stroke(ctx, function (c) { c.moveTo(29.8, 26); c.lineTo(30.6, 47); }, t.highlight, 1.2);
  stroke(ctx, function (c) { c.moveTo(33.4, 38); c.lineTo(34, 47); }, t.crease, 1);
}

function iconVolcano(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(9, 53);
    c.quadraticCurveTo(17, 43, 24, 28);
    c.quadraticCurveTo(28, 22.5, 31, 22);
    c.lineTo(35, 22);
    c.quadraticCurveTo(38, 22.5, 42, 28);
    c.quadraticCurveTo(49, 43, 55, 53);
    c.closePath();
  }, t, {});
  shape(ctx, function (c) {
    c.moveTo(28, 23);
    c.quadraticCurveTo(33, 26, 38, 23);
    c.quadraticCurveTo(35.5, 19.8, 33, 19.8);
    c.quadraticCurveTo(30.5, 19.8, 28, 23);
    c.closePath();
  }, t, { fill: t.darkFill, lw: 1.1 });
  shape(ctx, function (c) {
    c.moveTo(31.5, 24.5);
    c.quadraticCurveTo(28.5, 32, 26.5, 40.5);
    c.lineTo(23.5, 39.5);
    c.quadraticCurveTo(25.5, 31, 28.8, 23.8);
    c.closePath();
  }, t, { fill: t.accent, noStroke: true });
  stroke(ctx, function (c) { c.moveTo(30.5, 25); c.quadraticCurveTo(27.5, 32, 25.8, 38.5); }, t.gold, 1.2);
  ctx.lineCap = 'round';
  ctx.strokeStyle = t.smoke;
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(34.5, 20);
  ctx.bezierCurveTo(39, 15.5, 34.5, 11, 38, 6);
  ctx.stroke();
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(31.5, 20.5);
  ctx.bezierCurveTo(33.5, 16.5, 30, 13, 32, 8.5);
  ctx.stroke();
  dot(ctx, 24.5, 22, 1.2, t.gold);
  dot(ctx, 43, 18.5, 1, t.gold);
  stroke(ctx, function (c) { c.moveTo(19, 44); c.lineTo(23, 48); c.moveTo(45, 46); c.lineTo(48, 50); }, t.crease, 1.1);
}

function iconOasis(ctx, t) {
  shape(ctx, function (c) { c.ellipse(32, 48, 17, 6.5, 0, 0, Math.PI * 2); }, t, { fill: t.water, lw: t.lw * 0.9 });
  stroke(ctx, function (c) {
    c.moveTo(18, 47);
    c.quadraticCurveTo(25, 44.5, 32, 47);
    c.moveTo(31, 51);
    c.quadraticCurveTo(38, 48.5, 46, 51);
  }, t.waterLight, 1.3);
  shape(ctx, function (c) {
    c.moveTo(30.2, 47);
    c.bezierCurveTo(29, 40, 30, 32, 31, 25);
    c.lineTo(33.5, 25.4);
    c.bezierCurveTo(32.7, 33, 31.8, 40, 33.4, 47);
    c.closePath();
  }, t, {});
  function leaf(x1, y1, tx, ty, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(32, 25);
    ctx.quadraticCurveTo(x1, y1, tx, ty);
    ctx.quadraticCurveTo(x2, y2, 32, 25);
    ctx.closePath();
    ctx.fillStyle = t.moss;
    ctx.fill();
    ctx.lineWidth = t.lw * 0.75;
    ctx.strokeStyle = t.outline;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  leaf(26, 19, 13.5, 23, 22.5, 23.5);
  leaf(26, 16, 19, 10.5, 26, 18.5);
  leaf(31, 15, 30.5, 7.5, 33.5, 14.5);
  leaf(37, 16, 44.5, 10.5, 39, 18.5);
  leaf(38, 19, 50.5, 23, 41.5, 23.5);
  leaf(28.5, 21.5, 17, 31, 24.5, 27.5);
  leaf(35.5, 21.5, 47, 31, 39.5, 27.5);
  stroke(ctx, function (c) { c.moveTo(31.5, 24.5); c.quadraticCurveTo(26, 17, 23, 14); }, t.highlight, 1);
  dot(ctx, 30.2, 27.4, 1.5, t.accent);
  dot(ctx, 33.6, 27.8, 1.3, t.accent);
  stroke(ctx, function (c) {
    c.moveTo(15, 49); c.lineTo(14, 53);
    c.moveTo(49, 49); c.lineTo(50, 53);
    c.moveTo(22, 46.5); c.lineTo(21, 50);
  }, t.moss, 1.3);
}

function iconMine(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(12, 52);
    c.quadraticCurveTo(10, 38, 18, 28);
    c.quadraticCurveTo(26, 19, 34, 20);
    c.quadraticCurveTo(46, 21, 50, 32);
    c.quadraticCurveTo(54, 43, 50, 53);
    c.closePath();
  }, t, {});
  shape(ctx, function (c) {
    c.moveTo(26, 52);
    c.lineTo(26, 40);
    c.quadraticCurveTo(26, 33, 32, 33);
    c.quadraticCurveTo(38, 33, 38, 40);
    c.lineTo(38, 52);
    c.closePath();
  }, t, { fill: t.darkFill, lw: t.lw * 0.8 });
  stroke(ctx, function (c) {
    c.moveTo(23, 52); c.lineTo(23, 38); c.lineTo(41, 38); c.lineTo(41, 52);
    c.moveTo(20, 38); c.lineTo(44, 38);
  }, t.wood, 2.6);
  stroke(ctx, function (c) { c.moveTo(15, 30); c.lineTo(22, 46); }, t.outline, 1.9);
  stroke(ctx, function (c) { c.moveTo(12, 27); c.quadraticCurveTo(16, 23, 21, 26); }, t.outline, 1.9);
  const glow = ctx.createRadialGradient(45, 32, 1, 45, 32, 8);
  glow.addColorStop(0, t.glow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(36, 24, 18, 16);
  dot(ctx, 45, 32, 2.2, t.gold);
  ctx.lineWidth = 1;
  ctx.strokeStyle = t.outline;
  ctx.beginPath(); ctx.arc(45, 32, 2.2, 0, Math.PI * 2); ctx.stroke();
  stroke(ctx, function (c) { c.moveTo(10, 52); c.lineTo(54, 52); }, t.outline, 1.3);
}

function iconWaterfall(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(6, 53);
    c.lineTo(8, 34);
    c.lineTo(11, 28);
    c.lineTo(10, 22);
    c.lineTo(16, 16);
    c.lineTo(22, 19);
    c.lineTo(24, 26);
    c.lineTo(26, 38);
    c.lineTo(27, 53);
    c.closePath();
  }, t, {});
  shape(ctx, function (c) {
    c.moveTo(58, 53);
    c.lineTo(56, 34);
    c.lineTo(53, 28);
    c.lineTo(54, 22);
    c.lineTo(48, 16);
    c.lineTo(42, 19);
    c.lineTo(40, 26);
    c.lineTo(38, 38);
    c.lineTo(37, 53);
    c.closePath();
  }, t, {});
  shape(ctx, function (c) {
    c.moveTo(26, 21);
    c.quadraticCurveTo(24, 32, 23, 44);
    c.quadraticCurveTo(32, 48, 41, 44);
    c.quadraticCurveTo(40, 32, 38, 21);
    c.closePath();
  }, t, { fill: t.water, y0: 20, y1: 46, top: t.waterLight, bottom: t.water, lw: t.lw * 0.85 });
  stroke(ctx, function (c) {
    c.moveTo(28.5, 23); c.quadraticCurveTo(27, 34, 27.5, 43);
    c.moveTo(32, 23); c.quadraticCurveTo(32, 35, 32, 45);
    c.moveTo(35.5, 23); c.quadraticCurveTo(37, 34, 36.5, 43);
  }, 'rgba(255,255,255,0.55)', 1.2);
  stroke(ctx, function (c) { c.moveTo(23.5, 20.5); c.lineTo(40.5, 20.5); }, t.outline, 2.2);
  ctx.beginPath();
  ctx.ellipse(32, 47, 10, 3.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = t.waterLight;
  ctx.globalAlpha = 0.95;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.strokeStyle = t.water;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  stroke(ctx, function (c) {
    c.moveTo(24, 45);
    c.quadraticCurveTo(22, 49, 19, 48);
    c.moveTo(40, 45);
    c.quadraticCurveTo(42, 49, 45, 48);
  }, t.water, 1.1);
  dot(ctx, 20, 44, 1.1, t.waterLight);
  dot(ctx, 44, 43, 1.1, t.waterLight);
  dot(ctx, 27, 50.5, 0.9, t.waterLight);
  stroke(ctx, function (c) { c.moveTo(12, 27); c.lineTo(17, 33); c.moveTo(52, 25); c.lineTo(47, 31); }, t.crease, 1.1);
}


    const ICONS = {
      landmark: iconLandmark, ruin: iconRuin, cave: iconCave, battle: iconBattle,
      port: iconPort, shrine: iconShrine, tower: iconTower, volcano: iconVolcano,
      oasis: iconOasis, mine: iconMine, waterfall: iconWaterfall
    };
    return { themes: THEMES, icons: ICONS, labelOffset: 22, size: 21 };
  })();

  const B = (function () {

  const THEMES = {
    parchment: {
      outline: '#5f4b36', lw: 1.7, shadow: 'rgba(46,30,16,0.12)',
      grassTop: '#dbe6c2', grassBottom: '#c2d3a6',
      sandTop: '#f2e9d1', sandBottom: '#e3d5b8',
      dirtTop: '#e6d7bd', dirtBottom: '#d1c0a6',
      rockTop: '#e0d9ca', rockBottom: '#c5bcab',
      stoneTop: '#f1ece1', stoneSide: '#ddd5c5', stoneDark: '#c5bca9',
      woodTop: '#d9ba90', woodSide: '#bd9b72', woodDark: '#9d7c58',
      roof: '#93b3c4', roofDark: '#7598ab',
      waterTop: '#c6e6ef', waterBottom: '#9dc8d7', waterHighlight: 'rgba(255,255,255,0.8)',
      foliageTop: '#c6d9a4', foliageBottom: '#a7c084',
      gold: '#e7c982', goldDark: '#bfa05c',
      fire: '#e39a6b', fireLight: '#f0c18a', lavaGlow: 'rgba(227,154,107,0.28)',
      smoke: 'rgba(130,115,98,0.5)', steel: '#ece8de', steelDark: '#c9c2b5',
      banner: '#c98f82', bannerDark: '#a86f63',
      cavity: 'rgba(90,75,58,0.55)', bone: '#f7f0e0',
      sail: '#f8f2e4', sailShade: '#e2dac8',
      highlight: 'rgba(255,255,255,0.55)', crease: 'rgba(75,58,43,0.38)',
      glow: 'rgba(231,201,130,0.3)', glowBg: null
    },
    ink: {
      outline: '#3c3a35', lw: 1.6, shadow: 'rgba(70,66,58,0.16)',
      grassTop: '#eef0e0', grassBottom: '#d9ddc4',
      sandTop: '#f5efdd', sandBottom: '#e7ddc4',
      dirtTop: '#eae2cf', dirtBottom: '#d8ccb2',
      rockTop: '#f1ecdd', rockBottom: '#d9d2bf',
      stoneTop: '#f8f5ea', stoneSide: '#e3ddcc', stoneDark: '#c9c2ad',
      woodTop: '#e6ddc7', woodSide: '#cfc3a6', woodDark: '#a99b7c',
      roof: '#d9cfb8', roofDark: '#b7ab90',
      waterTop: '#d4e2e2', waterBottom: '#a7bfc0', waterHighlight: 'rgba(255,255,255,0.9)',
      foliageTop: '#dfe3cf', foliageBottom: '#b9c1a1',
      gold: '#c9a24e', goldDark: '#96722f',
      fire: '#b3764a', fireLight: '#c99a64', lavaGlow: 'rgba(185,138,63,0.3)',
      smoke: 'rgba(90,86,76,0.7)', steel: '#f4f1e8', steelDark: '#b9b6aa',
      banner: '#a86a55', bannerDark: '#7d4a38',
      cavity: '#4a463d', bone: '#f4f1e8',
      sail: '#f8f5ec', sailShade: '#ddd6c4',
      highlight: 'rgba(255,255,255,0.9)', crease: 'rgba(60,58,53,0.45)',
      glow: 'rgba(185,138,63,0.3)', glowBg: null
    },
    night: {
      outline: '#d9b46c', lw: 1.6, shadow: 'rgba(0,0,0,0.42)',
      grassTop: '#2f4230', grassBottom: '#1f2f24',
      sandTop: '#4a4230', sandBottom: '#332e22',
      dirtTop: '#3a3226', dirtBottom: '#262117',
      rockTop: '#2c3a3c', rockBottom: '#161f21',
      stoneTop: '#31403f', stoneSide: '#202c2c', stoneDark: '#141c1d',
      woodTop: '#6b4f33', woodSide: '#4a3522', woodDark: '#2f2114',
      roof: '#3a5a6e', roofDark: '#22394a',
      waterTop: '#4f7f80', waterBottom: '#1c3a46', waterHighlight: 'rgba(200,235,230,0.55)',
      foliageTop: '#3f6b44', foliageBottom: '#24402b',
      gold: '#f0c777', goldDark: '#b8853a',
      fire: '#e08a3e', fireLight: '#ffcf7a', lavaGlow: 'rgba(240,150,60,0.45)',
      smoke: 'rgba(160,150,130,0.35)', steel: '#8fa0a0', steelDark: '#4d5f60',
      banner: '#8f3b2c', bannerDark: '#5e2418',
      cavity: '#070c0e', bone: '#cdbfa4',
      sail: '#cdbfa4', sailShade: '#8f846e',
      highlight: 'rgba(246,222,168,0.4)', crease: 'rgba(217,180,108,0.35)',
      glow: 'rgba(240,199,119,0.4)', glowBg: null
    }
  };

/* 标注符号方案 B：英雄无敌 3 冒险地图风格（64 单位设计网格） */

function shape(ctx, draw, t, o) {
  o = o || {};
  ctx.beginPath();
  draw(ctx);
  if (!o.noFill) {
    if (o.fill) {
      ctx.fillStyle = o.fill;
    } else {
      const g = ctx.createLinearGradient(0, o.y0 == null ? 8 : o.y0, 0, o.y1 == null ? 56 : o.y1);
      g.addColorStop(0, o.top || t.stoneTop);
      g.addColorStop(1, o.bottom || t.stoneSide);
      ctx.fillStyle = g;
    }
    ctx.fill();
  }
  if (!o.noStroke) {
    ctx.lineWidth = o.lw || t.lw;
    ctx.strokeStyle = o.stroke || t.outline;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function stroke(ctx, draw, color, lw) {
  ctx.beginPath();
  draw(ctx);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function blob(ctx, cx, cy, rx, ry, wob, seed) {
  const n = 16;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    const r = 1 + Math.sin(a * 3 + seed) * wob + Math.sin(a * 5 + seed * 1.7) * wob * 0.5;
    const x = cx + Math.cos(a) * rx * r;
    const y = cy + Math.sin(a) * ry * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function ground(ctx, t, kind, cx, cy, rx, ry) {
  if (t.noGround) return;
  ctx.beginPath();
  ctx.ellipse(cx + 2.5, cy + 1.5, rx * 0.96, ry * 0.92, 0, 0, Math.PI * 2);
  ctx.fillStyle = t.shadow;
  ctx.fill();
  const g = ctx.createLinearGradient(0, cy - ry, 0, cy + ry);
  g.addColorStop(0, t[kind + 'Top']);
  g.addColorStop(1, t[kind + 'Bottom']);
  ctx.beginPath();
  blob(ctx, cx, cy, rx, ry, 0.07, 1.4);
  ctx.fillStyle = g;
  ctx.fill();
  ctx.lineWidth = t.lw * 0.8;
  ctx.strokeStyle = t.outline;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function glowAt(ctx, x, y, r, color) {
  const g = ctx.createRadialGradient(x, y, 1, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function tufts(ctx, t, list) {
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    stroke(ctx, function (c) {
      c.moveTo(p[0], p[1]);
      c.lineTo(p[0] - 1.5, p[1] - p[2]);
      c.moveTo(p[0], p[1]);
      c.lineTo(p[0] + 1.5, p[1] - p[2] * 0.8);
    }, t.grassBottom, 1.2);
  }
}

/* 1. 地标：符文方尖碑 */
function iconLandmark(ctx, t) {
  ground(ctx, t, 'grass', 32, 50, 18.5, 5.2);
  tufts(ctx, t, [[15, 49, 4], [17, 50, 3], [50, 48, 4], [48, 50, 3]]);
  shape(ctx, function (c) {
    c.moveTo(19, 46.5); c.lineTo(45, 46.5); c.lineTo(43, 51); c.lineTo(21, 51); c.closePath();
  }, t, { top: t.stoneTop, bottom: t.stoneSide });
  shape(ctx, function (c) {
    c.moveTo(23, 43); c.lineTo(41, 43); c.lineTo(39, 46.8); c.lineTo(25, 46.8); c.closePath();
  }, t, { top: t.stoneTop, bottom: t.stoneDark });
  shape(ctx, function (c) {
    c.moveTo(27.5, 43); c.lineTo(36, 43); c.lineTo(35, 14); c.lineTo(29, 14); c.closePath();
  }, t, { top: t.stoneTop, bottom: t.stoneSide, y0: 14, y1: 44 });
  shape(ctx, function (c) {
    c.moveTo(36, 43); c.lineTo(39.5, 41); c.lineTo(37.8, 13); c.lineTo(35, 14); c.closePath();
  }, t, { top: t.stoneSide, bottom: t.stoneDark, lw: t.lw * 0.9 });
  shape(ctx, function (c) {
    c.moveTo(28.6, 14); c.lineTo(35.4, 14); c.lineTo(36.2, 10.5); c.lineTo(29, 10.5); c.closePath();
  }, t, { top: t.stoneTop, bottom: t.stoneSide });
  shape(ctx, function (c) {
    c.moveTo(29, 10.5); c.lineTo(36.2, 10.5); c.lineTo(32.6, 7.2); c.closePath();
  }, t, { fill: t.gold, lw: 1.3 });
  glowAt(ctx, 32, 29, 10, t.glow);
  ctx.beginPath();
  ctx.moveTo(32, 23); ctx.lineTo(35, 28.5); ctx.lineTo(32, 34); ctx.lineTo(29, 28.5);
  ctx.closePath();
  ctx.strokeStyle = t.gold;
  ctx.lineWidth = 1.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
  dot(ctx, 32, 28.5, 1.1, t.gold);
  stroke(ctx, function (c) { c.moveTo(32, 34); c.lineTo(32, 38); }, t.gold, 1.3);
  stroke(ctx, function (c) { c.moveTo(30.2, 16); c.lineTo(29.2, 41); }, t.highlight, 1.1);
}

/* 2. 遗迹：残墙与断柱 */
function iconRuin(ctx, t) {
  ground(ctx, t, 'dirt', 32, 50, 19, 5);
  shape(ctx, function (c) {
    c.moveTo(38, 47); c.lineTo(50, 42.5); c.lineTo(50, 28); c.lineTo(38, 24.5); c.closePath();
  }, t, { top: t.stoneSide, bottom: t.stoneDark });
  shape(ctx, function (c) {
    c.moveTo(15, 47); c.lineTo(38, 47); c.lineTo(38, 22.5); c.lineTo(15, 22.5); c.closePath();
  }, t, { top: t.stoneTop, bottom: t.stoneSide, y0: 22, y1: 48 });
  stroke(ctx, function (c) {
    c.moveTo(15, 22.5); c.lineTo(19, 19.5); c.lineTo(23, 22.5);
    c.lineTo(27.5, 18.5); c.lineTo(31, 22.5); c.lineTo(34.5, 20); c.lineTo(38, 22.5);
  }, t.outline, t.lw);
  stroke(ctx, function (c) {
    c.moveTo(15, 28.5); c.lineTo(38, 28.5);
    c.moveTo(15, 34.5); c.lineTo(38, 34.5);
    c.moveTo(15, 40.5); c.lineTo(38, 40.5);
    c.moveTo(21, 22.5); c.lineTo(21, 28.5);
    c.moveTo(30, 28.5); c.lineTo(30, 34.5);
    c.moveTo(24, 34.5); c.lineTo(24, 40.5);
    c.moveTo(34, 40.5); c.lineTo(34, 47);
  }, t.crease, 1);
  shape(ctx, function (c) {
    c.moveTo(23, 47); c.lineTo(23, 34);
    c.quadraticCurveTo(23, 28.5, 29, 28.5);
    c.quadraticCurveTo(35, 28.5, 35, 34);
    c.lineTo(35, 47);
    c.closePath();
  }, t, { fill: t.cavity, lw: t.lw * 0.9 });
  stroke(ctx, function (c) {
    c.moveTo(24.5, 34); c.quadraticCurveTo(24.5, 30, 29, 30);
    c.quadraticCurveTo(33.5, 30, 33.5, 34);
  }, t.stoneSide, 1.1);
  shape(ctx, function (c) {
    c.moveTo(7.5, 48); c.lineTo(13.5, 48); c.lineTo(13.5, 29); c.lineTo(8.5, 29); c.closePath();
  }, t, { top: t.stoneTop, bottom: t.stoneSide });
  shape(ctx, function (c) { c.rect(6, 26.5, 9, 3); }, t, { top: t.stoneTop, bottom: t.stoneDark, lw: 1.4 });
  shape(ctx, function (c) {
    c.moveTo(42, 46); c.lineTo(52, 43); c.lineTo(54, 47.5); c.lineTo(44, 50); c.closePath();
  }, t, { top: t.stoneTop, bottom: t.stoneDark });
  stroke(ctx, function (c) {
    c.moveTo(16, 47); c.lineTo(16, 41); c.lineTo(19, 39);
    c.moveTo(44, 42); c.lineTo(47, 39);
  }, t.foliageTop, 1.5);
}

/* 3. 洞穴：岩山与洞口漩涡 */
function iconCave(ctx, t) {
  ground(ctx, t, 'rock', 32, 50, 19, 5);
  shape(ctx, function (c) {
    c.moveTo(10, 49);
    c.quadraticCurveTo(9, 31, 20, 20);
    c.quadraticCurveTo(28, 12.5, 38, 17.5);
    c.quadraticCurveTo(50, 23, 52.5, 39);
    c.quadraticCurveTo(53, 46, 48, 50.5);
    c.quadraticCurveTo(40, 52.5, 32, 51.5);
    c.quadraticCurveTo(20, 53, 10, 49);
    c.closePath();
  }, t, { top: t.rockTop, bottom: t.rockBottom, y0: 14, y1: 52 });
  shape(ctx, function (c) {
    c.moveTo(38, 17.5);
    c.quadraticCurveTo(50, 23, 52.5, 39);
    c.quadraticCurveTo(53, 46, 48, 50.5);
    c.quadraticCurveTo(43, 52, 38, 51.5);
    c.lineTo(38, 17.5);
    c.closePath();
  }, t, { top: t.rockBottom, bottom: t.stoneDark, noStroke: true });
  stroke(ctx, function (c) {
    c.moveTo(38, 17.5);
    c.quadraticCurveTo(50, 23, 52.5, 39);
    c.quadraticCurveTo(53, 46, 48, 50.5);
  }, t.outline, t.lw);
  shape(ctx, function (c) {
    c.moveTo(21, 48);
    c.bezierCurveTo(20, 36, 24, 26, 32, 26);
    c.bezierCurveTo(40, 26, 44, 34, 43, 45);
    c.bezierCurveTo(42, 50, 38, 51.5, 32, 51.5);
    c.bezierCurveTo(26, 51.5, 22, 50.5, 21, 48);
    c.closePath();
  }, t, { fill: t.cavity, lw: t.lw * 0.9 });
  glowAt(ctx, 33, 42, 10, t.glow);
  ctx.strokeStyle = t.spiral;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  let ang = -0.6;
  for (let i = 0; i < 3; i++) {
    const rr = 4.8 - i * 1.4;
    ctx.beginPath();
    ctx.arc(33, 40, rr, ang, ang + Math.PI * 1.4);
    ctx.stroke();
    ang += Math.PI * 1.4;
  }
  shape(ctx, function (c) { c.moveTo(24, 28); c.lineTo(26, 33); c.lineTo(28, 28.5); c.closePath(); }, t, { fill: t.rockBottom, noStroke: true });
  shape(ctx, function (c) { c.moveTo(36, 27.5); c.lineTo(38.5, 33); c.lineTo(40.5, 29); c.closePath(); }, t, { fill: t.rockBottom, noStroke: true });
  stroke(ctx, function (c) {
    c.moveTo(15, 36); c.lineTo(18, 42);
    c.moveTo(47, 30); c.lineTo(49, 36);
  }, t.crease, 1.1);
  stroke(ctx, function (c) {
    c.moveTo(17, 51); c.lineTo(15.5, 54);
    c.moveTo(46, 51); c.lineTo(47.5, 54);
  }, t.foliageTop, 1.3);
}

/* 4. 战场：交叉剑、盾与战旗 */
function iconBattle(ctx, t) {
  ground(ctx, t, 'dirt', 32, 50, 19, 5);
  shape(ctx, function (c) {
    c.moveTo(12, 50);
    c.quadraticCurveTo(32, 42, 52, 50);
    c.quadraticCurveTo(32, 54, 12, 50);
    c.closePath();
  }, t, { top: t.dirtTop, bottom: t.dirtBottom });
  stroke(ctx, function (c) { c.moveTo(16, 50); c.lineTo(16, 18); }, t.woodDark, 2.2);
  shape(ctx, function (c) {
    c.moveTo(16, 18); c.lineTo(29, 21.5); c.lineTo(26, 25); c.lineTo(30, 28); c.lineTo(16, 30.5); c.closePath();
  }, t, { fill: t.banner, top: t.banner, bottom: t.bannerDark });
  function sword(mirror) {
    ctx.save();
    if (mirror) { ctx.translate(64, 0); ctx.scale(-1, 1); }
    shape(ctx, function (c) {
      c.moveTo(21, 15); c.lineTo(25, 13); c.lineTo(42, 43); c.lineTo(38, 46); c.closePath();
    }, t, { top: t.steel, bottom: t.steelDark });
    shape(ctx, function (c) {
      c.moveTo(16, 21); c.lineTo(20, 16); c.lineTo(29, 13); c.lineTo(26, 18); c.closePath();
    }, t, { fill: t.gold, lw: 1.3 });
    shape(ctx, function (c) {
      c.moveTo(17, 20); c.lineTo(21, 15.5); c.lineTo(23, 17.5); c.lineTo(19, 22); c.closePath();
    }, t, { top: t.woodTop, bottom: t.woodDark, lw: 1.3 });
    ctx.beginPath(); ctx.arc(16.5, 19, 2, 0, Math.PI * 2); ctx.fillStyle = t.gold; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = t.outline; ctx.stroke();
    stroke(ctx, function (c) { c.moveTo(23.5, 17); c.lineTo(39, 43); }, t.highlight, 1.1);
    ctx.restore();
  }
  sword(false);
  sword(true);
  shape(ctx, function (c) {
    c.moveTo(7, 40); c.lineTo(16, 37); c.lineTo(18, 47); c.lineTo(12, 51); c.lineTo(6, 45); c.closePath();
  }, t, { top: t.steel, bottom: t.steelDark });
  ctx.beginPath(); ctx.arc(12, 43.5, 2, 0, Math.PI * 2); ctx.fillStyle = t.gold; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = t.outline; ctx.stroke();
  ctx.beginPath();
  ctx.arc(45, 47.2, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = t.bone;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  ctx.beginPath();
  ctx.rect(43.9, 48.9, 2.3, 1.5);
  ctx.fillStyle = t.bone;
  ctx.fill();
  ctx.stroke();
  dot(ctx, 44.2, 46.6, 0.6, t.outline);
  dot(ctx, 45.8, 46.6, 0.6, t.outline);
  stroke(ctx, function (c) { c.moveTo(48, 49.5); c.lineTo(51, 50.5); }, t.bone, 1.2);
}

/* 5. 港口：栈桥与帆船 */
function iconPort(ctx, t) {
  ground(ctx, t, 'sand', 32, 50, 19, 5.5);
  shape(ctx, function (c) { c.ellipse(35, 49, 20, 7.5, 0, 0, Math.PI * 2); }, t, { top: t.waterTop, bottom: t.waterBottom, y0: 42, y1: 56 });
  stroke(ctx, function (c) {
    c.moveTo(24, 46); c.quadraticCurveTo(30, 44, 36, 46);
    c.moveTo(34, 52); c.quadraticCurveTo(42, 50.5, 50, 52);
  }, t.waterHighlight, 1.2);
  shape(ctx, function (c) {
    c.moveTo(7, 41); c.lineTo(29, 41); c.lineTo(35, 45.5); c.lineTo(12, 45.5); c.closePath();
  }, t, { top: t.woodTop, bottom: t.woodSide });
  stroke(ctx, function (c) {
    c.moveTo(11, 41.6); c.lineTo(13, 45);
    c.moveTo(16, 41.6); c.lineTo(18, 45);
    c.moveTo(21, 41.6); c.lineTo(23, 45);
    c.moveTo(26, 41.6); c.lineTo(28, 45);
  }, t.woodDark, 0.9);
  stroke(ctx, function (c) {
    c.moveTo(13, 45.5); c.lineTo(13, 52);
    c.moveTo(28, 45.5); c.lineTo(28, 52);
  }, t.woodDark, 2.2);
  shape(ctx, function (c) {
    c.moveTo(34, 46); c.lineTo(50, 46); c.lineTo(47, 41.5); c.lineTo(37, 41.5); c.closePath();
  }, t, { top: t.woodTop, bottom: t.woodDark });
  stroke(ctx, function (c) { c.moveTo(42, 41.5); c.lineTo(42, 25); }, t.woodDark, 1.8);
  shape(ctx, function (c) {
    c.moveTo(42, 26); c.quadraticCurveTo(48, 30, 51.5, 37); c.lineTo(42, 39); c.closePath();
  }, t, { fill: t.sail, top: t.sail, bottom: t.sailShade, lw: 1.3 });
  shape(ctx, function (c) {
    c.moveTo(42, 26); c.lineTo(36, 31); c.quadraticCurveTo(35, 36, 37, 39); c.lineTo(42, 39); c.closePath();
  }, t, { fill: t.sail, top: t.sail, bottom: t.sailShade, lw: 1.3 });
  shape(ctx, function (c) { c.moveTo(42, 25); c.lineTo(47, 26.5); c.lineTo(42, 28.5); c.closePath(); }, t, { fill: t.banner, lw: 1 });
  shape(ctx, function (c) { c.rect(17, 45.5, 6, 5); }, t, { top: t.woodTop, bottom: t.woodDark, lw: 1.2 });
  stroke(ctx, function (c) { c.moveTo(20, 45.5); c.lineTo(20, 50.5); c.moveTo(17, 48); c.lineTo(23, 48); }, t.woodDark, 0.9);
}

/* 6. 神殿：白石小神庙 */
function iconShrine(ctx, t) {
  ground(ctx, t, 'grass', 32, 50, 18, 5);
  shape(ctx, function (c) { c.rect(18, 46, 28, 4); }, t, { top: t.stoneTop, bottom: t.stoneSide, lw: 1.6 });
  shape(ctx, function (c) { c.rect(21, 42.5, 22, 4); }, t, { top: t.stoneTop, bottom: t.stoneSide, lw: 1.6 });
  shape(ctx, function (c) {
    c.moveTo(22, 42.5); c.lineTo(22, 29); c.lineTo(42, 29); c.lineTo(42, 42.5); c.closePath();
  }, t, { fill: t.cavity, lw: 1.2 });
  for (let i = 0; i < 3; i++) {
    const x = 23.5 + i * 7;
    shape(ctx, function (c) { c.rect(x, 29.5, 3.4, 13); }, t, { top: t.stoneTop, bottom: t.stoneSide, lw: 1.2 });
    shape(ctx, function (c) { c.rect(x - 0.8, 27.8, 5, 2); }, t, { top: t.stoneTop, bottom: t.stoneDark, lw: 1.2 });
  }
  glowAt(ctx, 32, 38, 7, t.glow);
  dot(ctx, 32, 38, 1.9, t.gold);
  shape(ctx, function (c) {
    c.moveTo(19, 27.5); c.lineTo(32, 18); c.lineTo(45, 27.5); c.closePath();
  }, t, { top: t.roof, bottom: t.roofDark, lw: 1.6 });
  stroke(ctx, function (c) { c.moveTo(19, 27.5); c.lineTo(45, 27.5); }, t.gold, 1.4);
  stroke(ctx, function (c) { c.moveTo(20.5, 46); c.quadraticCurveTo(21, 44, 22.5, 43.2); }, t.foliageTop, 1.1);
}

/* 7. 高塔：蓝顶法师塔 */
function iconTower(ctx, t) {
  ground(ctx, t, 'rock', 32, 50, 18, 5);
  shape(ctx, function (c) {
    c.moveTo(27, 46); c.lineTo(37, 46); c.lineTo(36, 18); c.lineTo(28, 18); c.closePath();
  }, t, { top: t.stoneTop, bottom: t.stoneSide, y0: 16, y1: 47 });
  shape(ctx, function (c) {
    c.moveTo(37, 46); c.lineTo(41, 44); c.lineTo(39.5, 18); c.lineTo(36, 18); c.closePath();
  }, t, { top: t.stoneSide, bottom: t.stoneDark, noStroke: true });
  stroke(ctx, function (c) {
    c.moveTo(37, 46); c.lineTo(36, 18);
    c.moveTo(27, 38.5); c.lineTo(37, 38.5);
    c.moveTo(27, 31); c.lineTo(36.5, 31);
    c.moveTo(27.5, 24); c.lineTo(36, 24);
    c.moveTo(32, 38.5); c.lineTo(31.8, 31);
  }, t.crease, 0.9);
  shape(ctx, function (c) {
    c.moveTo(29.5, 46); c.lineTo(29.5, 41.5); c.quadraticCurveTo(29.5, 39.5, 32, 39.5);
    c.quadraticCurveTo(34.5, 39.5, 34.5, 41.5); c.lineTo(34.5, 46); c.closePath();
  }, t, { fill: t.woodDark, lw: 1.1 });
  glowAt(ctx, 32, 27, 6, t.glow);
  shape(ctx, function (c) { c.rect(30.5, 25, 3, 4.5); }, t, { fill: t.gold, lw: 0.9 });
  shape(ctx, function (c) { c.rect(26, 16, 12, 3.6); }, t, { top: t.stoneTop, bottom: t.stoneDark, lw: 1.2 });
  shape(ctx, function (c) { c.rect(25.5, 13, 4, 3.2); }, t, { top: t.stoneTop, bottom: t.stoneDark, lw: 1.1 });
  shape(ctx, function (c) { c.rect(34.5, 13, 4, 3.2); }, t, { top: t.stoneTop, bottom: t.stoneDark, lw: 1.1 });
  shape(ctx, function (c) {
    c.moveTo(24.5, 13.5); c.quadraticCurveTo(32, 2.5, 39.5, 13.5); c.closePath();
  }, t, { top: t.roof, bottom: t.roofDark, lw: 1.5 });
  stroke(ctx, function (c) { c.moveTo(32, 3.5); c.lineTo(32, 0.5); }, t.gold, 1.2);
  shape(ctx, function (c) { c.moveTo(32, 0.8); c.lineTo(40, 2.4); c.lineTo(32, 4.4); c.closePath(); }, t, { fill: t.banner, lw: 0.9 });
  dot(ctx, 32, 3, 1.2, t.gold);
}

/* 8. 火山：熔岩山体 */
function iconVolcano(ctx, t) {
  ground(ctx, t, 'rock', 32, 50, 19, 5);
  shape(ctx, function (c) {
    c.moveTo(8, 51);
    c.quadraticCurveTo(16, 43, 23, 30);
    c.quadraticCurveTo(28, 22, 32, 21);
    c.quadraticCurveTo(36, 21.5, 41, 30);
    c.quadraticCurveTo(48, 43, 56, 51);
    c.closePath();
  }, t, { top: t.rockTop, bottom: t.rockBottom, y0: 18, y1: 52 });
  shape(ctx, function (c) {
    c.moveTo(32, 21);
    c.quadraticCurveTo(36, 21.5, 41, 30);
    c.quadraticCurveTo(48, 43, 56, 51);
    c.lineTo(36, 51);
    c.closePath();
  }, t, { top: t.rockBottom, bottom: t.stoneDark, noStroke: true });
  stroke(ctx, function (c) {
    c.moveTo(32, 21);
    c.quadraticCurveTo(36, 21.5, 41, 30);
    c.quadraticCurveTo(48, 43, 56, 51);
  }, t.outline, t.lw);
  shape(ctx, function (c) {
    c.moveTo(27.5, 23); c.quadraticCurveTo(32, 26, 36.5, 23);
    c.quadraticCurveTo(35, 19.5, 32, 19.5); c.quadraticCurveTo(29, 19.5, 27.5, 23);
    c.closePath();
  }, t, { fill: t.cavity, lw: 1.2 });
  glowAt(ctx, 32, 22, 7, t.lavaGlow);
  shape(ctx, function (c) {
    c.moveTo(31.5, 24.5); c.quadraticCurveTo(29, 33, 27.5, 41);
    c.lineTo(24.5, 40); c.quadraticCurveTo(26.5, 31, 29, 23.5); c.closePath();
  }, t, { fill: t.fire, noStroke: true });
  stroke(ctx, function (c) { c.moveTo(30.5, 25); c.quadraticCurveTo(28, 32, 26.5, 39); }, t.fireLight, 1.2);
  shape(ctx, function (c) {
    c.moveTo(34, 25); c.quadraticCurveTo(37, 33, 38.5, 39);
    c.lineTo(41, 37.5); c.quadraticCurveTo(39, 30, 36, 24); c.closePath();
  }, t, { fill: t.fire, noStroke: true });
  ctx.strokeStyle = t.smoke;
  ctx.lineCap = 'round';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(34.5, 19);
  ctx.bezierCurveTo(39, 14, 34, 10, 38, 5);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(30.5, 19);
  ctx.bezierCurveTo(32.5, 15, 29, 11.5, 31, 7.5);
  ctx.stroke();
  dot(ctx, 24, 20.5, 1.1, t.fireLight);
  dot(ctx, 42, 17.5, 0.9, t.fireLight);
  dot(ctx, 37, 12, 0.8, t.fireLight);
}

/* 9. 绿洲：沙地水池与双棕榈 */
function iconOasis(ctx, t) {
  ground(ctx, t, 'sand', 32, 50, 19, 5.2);
  shape(ctx, function (c) { c.ellipse(34, 48.5, 17, 6.2, 0, 0, Math.PI * 2); }, t, { top: t.waterTop, bottom: t.waterBottom, y0: 42, y1: 56 });
  stroke(ctx, function (c) {
    c.moveTo(23, 46.5); c.quadraticCurveTo(29, 44, 35, 46.5);
    c.moveTo(33, 51); c.quadraticCurveTo(40, 49, 47, 51);
  }, t.waterHighlight, 1.2);
  function palm(bx, by, tipx, tipy, scale) {
    shape(ctx, function (c) {
      c.moveTo(bx - 1.2, by);
      c.quadraticCurveTo(bx - 3, (by + tipy) / 2, tipx - 0.8, tipy);
      c.lineTo(tipx + 1, tipy + 0.4);
      c.quadraticCurveTo(bx + 1.6, (by + tipy) / 2, bx + 1.4, by);
      c.closePath();
    }, t, { top: t.woodTop, bottom: t.woodDark, lw: 1.2 });
    const leaves = [
      [tipx - 2, tipy - 1, tipx - 12 * scale, tipy - 2, tipx - 8 * scale, tipy + 3],
      [tipx - 1, tipy - 2, tipx - 7 * scale, tipy - 9 * scale, tipx - 3, tipy - 2],
      [tipx, tipy - 2, tipx + 1, tipy - 11 * scale, tipx + 3, tipy - 2],
      [tipx + 1, tipy - 2, tipx + 8 * scale, tipy - 8 * scale, tipx + 4, tipy],
      [tipx + 2, tipy - 1, tipx + 12 * scale, tipy - 2, tipx + 8 * scale, tipy + 3]
    ];
    for (let i = 0; i < leaves.length; i++) {
      const L = leaves[i];
      ctx.beginPath();
      ctx.moveTo(tipx, tipy - 1);
      ctx.quadraticCurveTo(L[0], L[1], L[2], L[3]);
      ctx.quadraticCurveTo(L[0] + 1.5, L[1] + 2.5, tipx, tipy - 1);
      ctx.closePath();
      ctx.fillStyle = t.foliageTop;
      ctx.fill();
      ctx.lineWidth = 1.1;
      ctx.strokeStyle = t.outline;
      ctx.stroke();
    }
    dot(ctx, tipx - 1, tipy + 1.2, 1.1, t.goldDark);
    dot(ctx, tipx + 1.4, tipy + 1.4, 1, t.goldDark);
  }
  palm(25, 47, 23, 27, 1.15);
  palm(42, 46.5, 44, 33, 0.85);
  shape(ctx, function (c) { c.ellipse(15, 48, 3, 2, 0, 0, Math.PI * 2); }, t, { top: t.rockTop, bottom: t.rockBottom, lw: 1 });
  stroke(ctx, function (c) {
    c.moveTo(47, 49); c.lineTo(48, 45);
    c.moveTo(14, 51); c.lineTo(13, 47);
  }, t.foliageBottom, 1.2);
}

/* 10. 矿洞：木架坑口与矿车 */
function iconMine(ctx, t) {
  ground(ctx, t, 'dirt', 32, 50, 19, 5);
  shape(ctx, function (c) {
    c.moveTo(12, 50);
    c.quadraticCurveTo(10, 36, 18, 26);
    c.quadraticCurveTo(26, 17, 36, 19);
    c.quadraticCurveTo(48, 22, 51, 34);
    c.quadraticCurveTo(53, 44, 49, 51);
    c.closePath();
  }, t, { top: t.rockTop, bottom: t.rockBottom, y0: 16, y1: 52 });
  shape(ctx, function (c) {
    c.moveTo(25, 50);
    c.lineTo(25, 38);
    c.quadraticCurveTo(25, 31.5, 32, 31.5);
    c.quadraticCurveTo(39, 31.5, 39, 38);
    c.lineTo(39, 50);
    c.closePath();
  }, t, { fill: t.cavity, lw: 1.2 });
  glowAt(ctx, 33, 43, 9, t.glow);
  stroke(ctx, function (c) {
    c.moveTo(22, 50); c.lineTo(22, 35.5); c.lineTo(42, 35.5); c.lineTo(42, 50);
    c.moveTo(19, 35.5); c.lineTo(45, 35.5);
    c.moveTo(23, 37.5); c.lineTo(27, 33);
    c.moveTo(41, 37.5); c.lineTo(37, 33);
  }, t.woodTop, 2.4);
  stroke(ctx, function (c) {
    c.moveTo(22.8, 49); c.lineTo(22.8, 36.5);
    c.moveTo(41.2, 49); c.lineTo(41.2, 36.5);
  }, t.woodDark, 1);
  stroke(ctx, function (c) { c.moveTo(14, 30); c.lineTo(20, 45); }, t.woodDark, 2);
  stroke(ctx, function (c) { c.moveTo(11.5, 27.5); c.quadraticCurveTo(15, 24, 19.5, 26.5); }, t.steelDark, 1.8);
  shape(ctx, function (c) {
    c.moveTo(38, 45); c.lineTo(48, 45); c.lineTo(46.5, 50); c.lineTo(39.5, 50); c.closePath();
  }, t, { top: t.woodTop, bottom: t.woodDark, lw: 1.1 });
  ctx.beginPath(); ctx.arc(41, 50.5, 1.6, 0, Math.PI * 2); ctx.fillStyle = t.woodDark; ctx.fill(); ctx.strokeStyle = t.outline; ctx.lineWidth = 0.9; ctx.stroke();
  ctx.beginPath(); ctx.arc(45.5, 50.5, 1.6, 0, Math.PI * 2); ctx.fillStyle = t.woodDark; ctx.fill(); ctx.stroke();
  dot(ctx, 41, 44.5, 1.4, t.gold);
  dot(ctx, 44, 44, 1.7, t.gold);
  dot(ctx, 46, 44.8, 1.2, t.goldDark);
  stroke(ctx, function (c) { c.moveTo(37, 52); c.lineTo(50, 52); }, t.steelDark, 1.2);
}

/* 11. 瀑布：崖壁与蓝色水帘 */
function iconWaterfall(ctx, t) {
  ground(ctx, t, 'rock', 32, 50, 19, 5);
  shape(ctx, function (c) {
    c.moveTo(7, 51);
    c.lineTo(9, 30);
    c.lineTo(13, 24);
    c.lineTo(12, 17);
    c.lineTo(19, 12);
    c.lineTo(25, 16);
    c.lineTo(27, 24);
    c.lineTo(28, 36);
    c.lineTo(29, 51);
    c.closePath();
  }, t, { top: t.rockTop, bottom: t.rockBottom, y0: 12, y1: 52 });
  shape(ctx, function (c) {
    c.moveTo(57, 51);
    c.lineTo(55, 30);
    c.lineTo(51, 24);
    c.lineTo(52, 17);
    c.lineTo(45, 12);
    c.lineTo(39, 16);
    c.lineTo(37, 24);
    c.lineTo(36, 36);
    c.lineTo(35, 51);
    c.closePath();
  }, t, { top: t.rockTop, bottom: t.rockBottom, y0: 12, y1: 52 });
  shape(ctx, function (c) {
    c.moveTo(27, 19);
    c.quadraticCurveTo(25, 32, 24, 44);
    c.quadraticCurveTo(32, 48, 40, 44);
    c.quadraticCurveTo(39, 32, 37, 19);
    c.closePath();
  }, t, { top: t.waterTop, bottom: t.waterBottom, y0: 18, y1: 46, lw: 1.4 });
  stroke(ctx, function (c) {
    c.moveTo(29, 21); c.quadraticCurveTo(27.5, 32, 28, 43);
    c.moveTo(32, 21); c.quadraticCurveTo(32, 33, 32, 45.5);
    c.moveTo(35, 21); c.quadraticCurveTo(36.5, 32, 36, 43);
  }, t.waterHighlight, 1.4);
  stroke(ctx, function (c) { c.moveTo(24.5, 18.5); c.lineTo(39.5, 18.5); }, t.outline, 1.8);
  shape(ctx, function (c) { c.ellipse(32, 47, 13, 4.5, 0, 0, Math.PI * 2); }, t, { top: t.waterTop, bottom: t.waterBottom, y0: 43, y1: 52, lw: 1.2 });
  stroke(ctx, function (c) {
    c.moveTo(24, 46); c.quadraticCurveTo(28, 44.5, 32, 46);
    c.moveTo(32, 49); c.quadraticCurveTo(37, 47.5, 41, 49);
  }, t.waterHighlight, 1.1);
  stroke(ctx, function (c) {
    c.moveTo(16, 26); c.lineTo(19, 29);
    c.moveTo(51, 25); c.lineTo(48, 28);
    c.moveTo(17, 50); c.lineTo(15, 54);
    c.moveTo(49, 50); c.lineTo(51, 54);
  }, t.foliageTop, 1.1);
  dot(ctx, 21, 45, 1.1, t.waterHighlight);
  dot(ctx, 43, 46, 1.1, t.waterHighlight);
}


    const ICONS = {
      landmark: iconLandmark, ruin: iconRuin, cave: iconCave, battle: iconBattle,
      port: iconPort, shrine: iconShrine, tower: iconTower, volcano: iconVolcano,
      oasis: iconOasis, mine: iconMine, waterfall: iconWaterfall
    };
    return { themes: THEMES, icons: ICONS, labelOffset: 24, size: 23 };
  })();

  const C = (function () {

  const THEMES = {
    parchment: {
      outline: '#3b2f24', lw: 1.7, paper: '#f0e6cf', teal: '#6b98a4', tealDark: '#4b7480',
      rust: '#a65b45', gold: '#d9b06a', water: '#7fb2c2', dark: '#4a3a2a', highlight: '#fff8e8'
    },
    ink: {
      outline: '#3c3a35', lw: 1.6, paper: '#f6f3ea', teal: '#c3ccc9', tealDark: '#9aa8a4',
      rust: '#b58a76', gold: '#c9a24e', water: '#b9cbcd', dark: '#5a564d', highlight: '#ffffff'
    },
    night: {
      outline: '#d9b46c', lw: 1.5, paper: '#1a2428', teal: '#456f7c', tealDark: '#2c4e59',
      rust: '#9a4a36', gold: '#f0c777', water: '#3f6f7d', dark: '#0b1114', highlight: '#f6dea8'
    }
  };

/* 方案 C：魔兽世界风——扁平彩色地标（64 单位网格，无底座、无外框） */

function shape(ctx, draw, t, o) {
  o = o || {};
  ctx.beginPath();
  draw(ctx);
  if (!o.noFill) {
    ctx.fillStyle = o.fill || t.paper;
    ctx.fill();
  }
  if (!o.noStroke) {
    ctx.lineWidth = o.lw || t.lw;
    ctx.strokeStyle = o.stroke || t.outline;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function stroke(ctx, draw, color, lw) {
  ctx.beginPath();
  draw(ctx);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

/* 地标：指路牌 */
function iconLandmark(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(32, 17); c.lineTo(32, 52); }, t.dark, 2.4);
  shape(ctx, function (c) {
    c.moveTo(31, 21);
    c.lineTo(15, 21);
    c.lineTo(9, 25);
    c.lineTo(15, 29);
    c.lineTo(31, 29);
    c.closePath();
  }, t, { fill: t.gold });
  shape(ctx, function (c) {
    c.moveTo(33, 32);
    c.lineTo(49, 32);
    c.lineTo(55, 36);
    c.lineTo(49, 40);
    c.lineTo(33, 40);
    c.closePath();
  }, t, { fill: t.paper });
  stroke(ctx, function (c) { c.moveTo(12, 25); c.lineTo(28, 25); }, t.outline, 0.9);
  stroke(ctx, function (c) { c.moveTo(36, 36); c.lineTo(51, 36); }, t.outline, 0.9);
  dot(ctx, 28, 27, 0.8, t.outline);
  dot(ctx, 37, 34, 0.8, t.outline);
  stroke(ctx, function (c) {
    c.moveTo(24, 53); c.lineTo(22, 49);
    c.moveTo(31, 53); c.lineTo(30, 49);
    c.moveTo(40, 53); c.lineTo(42, 49);
  }, t.teal, 1.1);
}

/* 遗迹：残破圆拱 */
function iconRuin(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(12, 52); c.lineTo(52, 52); }, t.outline, 1);
  shape(ctx, function (c) { c.rect(18, 28, 6, 22); }, t, { fill: t.paper });
  shape(ctx, function (c) { c.rect(40, 35, 6, 15); }, t, { fill: t.paper });
  shape(ctx, function (c) {
    c.moveTo(24, 28);
    c.quadraticCurveTo(24, 15, 35, 15);
    c.quadraticCurveTo(46, 15, 46, 35);
    c.lineTo(40, 35);
    c.quadraticCurveTo(40, 22, 33, 22);
    c.quadraticCurveTo(30, 22, 30, 28);
    c.closePath();
  }, t, { fill: t.paper });
  stroke(ctx, function (c) {
    c.moveTo(21, 33); c.lineTo(21, 47);
    c.moveTo(43, 39); c.lineTo(43, 47);
    c.moveTo(18, 44); c.lineTo(46, 44);
  }, t.outline, 0.8);
  shape(ctx, function (c) {
    c.moveTo(37, 48); c.lineTo(47, 45); c.lineTo(50, 50); c.lineTo(39, 52); c.closePath();
  }, t, { fill: t.teal });
  stroke(ctx, function (c) {
    c.moveTo(15, 49); c.lineTo(17, 45);
    c.moveTo(48, 49); c.lineTo(50, 45);
  }, t.teal, 1.1);
}

/* 洞穴：通往洞口的小径 */
function iconCave(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(10, 53); c.lineTo(54, 53); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(12, 51);
    c.lineTo(14, 36);
    c.lineTo(12, 30);
    c.lineTo(21, 20);
    c.lineTo(30, 23);
    c.lineTo(36, 14);
    c.lineTo(45, 20);
    c.lineTo(51, 18);
    c.lineTo(51, 36);
    c.lineTo(54, 51);
    c.closePath();
  }, t, { fill: t.paper });
  shape(ctx, function (c) {
    c.moveTo(24, 51);
    c.lineTo(24, 40);
    c.quadraticCurveTo(24, 32, 32, 32);
    c.quadraticCurveTo(40, 32, 40, 40);
    c.lineTo(40, 51);
    c.closePath();
  }, t, { fill: t.dark, stroke: t.outline });
  stroke(ctx, function (c) {
    c.moveTo(28, 52);
    c.quadraticCurveTo(29, 46, 30, 42);
    c.moveTo(37, 52);
    c.quadraticCurveTo(36, 46, 35, 42);
  }, t.gold, 1.1);
  stroke(ctx, function (c) {
    c.moveTo(18, 33); c.lineTo(21, 39);
    c.moveTo(47, 28); c.lineTo(49, 35);
    c.moveTo(20, 24); c.lineTo(23, 29);
  }, t.teal, 0.9);
  dot(ctx, 20, 50, 0.9, t.teal);
  dot(ctx, 45, 49, 0.9, t.teal);
}

/* 战场：交叉战斧与圆盾 */
function iconBattle(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(12, 52); c.quadraticCurveTo(32, 46, 52, 52);
    c.quadraticCurveTo(32, 55, 12, 52); c.closePath();
  }, t, { fill: t.paper });
  function axe(mirror) {
    ctx.save();
    if (mirror) { ctx.translate(64, 0); ctx.scale(-1, 1); }
    stroke(ctx, function (c) { c.moveTo(18, 14); c.lineTo(43, 49); }, t.dark, 2.2);
    shape(ctx, function (c) {
      c.moveTo(17, 14);
      c.quadraticCurveTo(11, 20, 14, 27);
      c.lineTo(20, 24);
      c.quadraticCurveTo(18, 19, 23, 18);
      c.closePath();
    }, t, { fill: t.rust });
    ctx.restore();
  }
  axe(false);
  axe(true);
  ctx.beginPath();
  ctx.arc(32, 36, 11, 0, Math.PI * 2);
  ctx.fillStyle = t.teal;
  ctx.fill();
  ctx.lineWidth = t.lw;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(32, 36, 6.5, 0, Math.PI * 2);
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = t.paper;
  ctx.stroke();
  dot(ctx, 32, 36, 2.4, t.gold);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  stroke(ctx, function (c) {
    c.moveTo(26, 48); c.lineTo(27, 45);
    c.moveTo(38, 48); c.lineTo(37, 45);
  }, t.outline, 0.9);
}

/* 港口：灯塔 */
function iconPort(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(18, 51); c.lineTo(21, 46); c.lineTo(28, 44);
    c.lineTo(36, 45); c.lineTo(44, 47); c.lineTo(47, 51); c.closePath();
  }, t, { fill: t.paper });
  shape(ctx, function (c) {
    c.moveTo(27, 45); c.lineTo(29, 25); c.lineTo(35, 25); c.lineTo(37, 45); c.closePath();
  }, t, { fill: t.teal });
  shape(ctx, function (c) { c.rect(26, 31, 12, 4); }, t, { fill: t.paper, lw: 1.2 });
  shape(ctx, function (c) { c.rect(27, 38, 10, 3.6); }, t, { fill: t.paper, lw: 1.2 });
  shape(ctx, function (c) { c.rect(24, 22, 16, 3); }, t, { fill: t.paper, lw: 1.2 });
  shape(ctx, function (c) { c.rect(28, 15, 8, 7); }, t, { fill: t.gold, lw: 1.4 });
  shape(ctx, function (c) { c.moveTo(26, 15); c.lineTo(32, 9); c.lineTo(38, 15); c.closePath(); }, t, { fill: t.rust, lw: 1.2 });
  shape(ctx, function (c) { c.moveTo(28, 17); c.lineTo(16, 13); c.lineTo(16, 21); c.closePath(); }, t, { fill: 'rgba(217,176,106,0.35)', lw: 0.9 });
  shape(ctx, function (c) { c.moveTo(36, 17); c.lineTo(48, 13); c.lineTo(48, 21); c.closePath(); }, t, { fill: 'rgba(217,176,106,0.35)', lw: 0.9 });
  stroke(ctx, function (c) {
    c.moveTo(14, 52); c.quadraticCurveTo(20, 50, 26, 52);
    c.moveTo(38, 52); c.quadraticCurveTo(46, 50, 52, 52);
  }, t.water, 1.1);
}

/* 神殿：月亮井 */
function iconShrine(ctx, t) {
  shape(ctx, function (c) { c.ellipse(32, 43, 17, 6, 0, 0, Math.PI * 2); }, t, { fill: t.paper });
  shape(ctx, function (c) { c.ellipse(32, 43, 12, 3.6, 0, 0, Math.PI * 2); }, t, { fill: t.water, lw: 1 });
  stroke(ctx, function (c) {
    c.moveTo(20, 39); c.quadraticCurveTo(32, 37, 44, 39);
  }, t.teal, 0.9);
  ctx.beginPath();
  ctx.arc(32, 31, 6, 0.3, Math.PI * 1.75);
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = t.gold;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(34.5, 30, 4, Math.PI * 0.9, Math.PI * 1.9);
  ctx.lineWidth = 1;
  ctx.strokeStyle = t.paper;
  ctx.stroke();
  dot(ctx, 32, 31, 1, t.gold);
  stroke(ctx, function (c) {
    c.moveTo(16, 45); c.lineTo(14, 40);
    c.moveTo(48, 45); c.lineTo(50, 40);
    c.moveTo(24, 48); c.lineTo(23, 44);
  }, t.teal, 1);
}

/* 高塔：水晶尖塔 */
function iconTower(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(25, 50); c.lineTo(27, 25); c.lineTo(37, 25); c.lineTo(39, 50); c.closePath();
  }, t, { fill: t.paper });
  shape(ctx, function (c) { c.moveTo(27, 25); c.lineTo(32, 16); c.lineTo(37, 25); c.closePath(); }, t, { fill: t.teal });
  shape(ctx, function (c) { c.moveTo(32, 14); c.lineTo(35, 9); c.lineTo(32, 4); c.lineTo(29, 9); c.closePath(); }, t, { fill: t.gold, lw: 1.2 });
  stroke(ctx, function (c) {
    c.moveTo(28.5, 31); c.lineTo(35.5, 31);
    c.moveTo(28.2, 38); c.lineTo(35.8, 38);
    c.moveTo(28, 45); c.lineTo(36, 45);
    c.moveTo(32, 28); c.lineTo(32, 46);
  }, t.tealDark, 0.7);
  shape(ctx, function (c) { c.rect(30.4, 41, 3.2, 5); }, t, { fill: t.teal, lw: 0.9 });
  stroke(ctx, function (c) {
    c.moveTo(20, 51); c.lineTo(22, 47);
    c.moveTo(44, 51); c.lineTo(42, 47);
  }, t.outline, 0.9);
  stroke(ctx, function (c) {
    c.moveTo(32, 4); c.lineTo(32, 1);
  }, t.gold, 1);
}

/* 火山：喷发与熔岩弹 */
function iconVolcano(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(10, 52); c.lineTo(21, 30); c.lineTo(27, 33);
    c.lineTo(32, 22); c.lineTo(37, 33); c.lineTo(43, 30); c.lineTo(54, 52);
    c.closePath();
  }, t, { fill: t.paper });
  shape(ctx, function (c) {
    c.moveTo(27, 33); c.lineTo(32, 22); c.lineTo(37, 33);
    c.quadraticCurveTo(32, 35, 27, 33); c.closePath();
  }, t, { fill: t.dark, lw: 1 });
  shape(ctx, function (c) {
    c.moveTo(30, 34); c.quadraticCurveTo(26, 42, 25, 48);
    c.lineTo(22, 47); c.quadraticCurveTo(24, 40, 27, 33); c.closePath();
  }, t, { fill: t.rust, noStroke: true });
  stroke(ctx, function (c) { c.moveTo(32, 20); c.quadraticCurveTo(37, 14, 34, 8); }, t.tealDark, 1.6);
  dot(ctx, 25, 18, 1.3, t.gold);
  dot(ctx, 41, 15, 1.1, t.gold);
  dot(ctx, 36, 9, 0.9, t.rust);
  stroke(ctx, function (c) {
    c.moveTo(37, 25); c.lineTo(33, 12);
    c.moveTo(25, 27); c.lineTo(30, 15);
  }, t.outline, 0.7);
}

/* 绿洲：沙地水井 */
function iconOasis(ctx, t) {
  stroke(ctx, function (c) {
    c.moveTo(12, 51); c.quadraticCurveTo(20, 48, 28, 51);
    c.moveTo(34, 52); c.quadraticCurveTo(43, 49, 53, 52);
  }, t.water, 1);
  shape(ctx, function (c) { c.ellipse(30, 44, 12, 4, 0, 0, Math.PI * 2); }, t, { fill: t.paper, lw: 1.2 });
  shape(ctx, function (c) {
    c.moveTo(20, 44); c.lineTo(21, 49); c.quadraticCurveTo(30, 52, 39, 49); c.lineTo(40, 44);
    c.closePath();
  }, t, { fill: t.teal, lw: 1.2 });
  stroke(ctx, function (c) {
    c.moveTo(22, 54); c.lineTo(22, 27);
    c.moveTo(38, 54); c.lineTo(38, 27);
    c.moveTo(20, 27); c.lineTo(40, 27);
  }, t.dark, 1.7);
  shape(ctx, function (c) { c.moveTo(18, 27); c.lineTo(42, 27); c.lineTo(38, 23); c.lineTo(22, 23); c.closePath(); }, t, { fill: t.rust, lw: 1 });
  stroke(ctx, function (c) { c.moveTo(30, 27); c.lineTo(30, 34); }, t.outline, 0.9);
  shape(ctx, function (c) {
    c.moveTo(27, 34); c.lineTo(33, 34); c.lineTo(32, 38); c.lineTo(28, 38); c.closePath();
  }, t, { fill: t.rust, lw: 0.8 });
  stroke(ctx, function (c) {
    c.moveTo(48, 47);
    c.quadraticCurveTo(50, 39, 48, 32);
    c.moveTo(48, 32);
    c.quadraticCurveTo(44, 28, 40, 29);
    c.moveTo(48, 32);
    c.quadraticCurveTo(52, 27, 55, 28);
    c.moveTo(48, 32);
    c.quadraticCurveTo(48, 26, 47, 24);
  }, t.teal, 1.1);
}

/* 矿洞：交叉镐与坑道 */
function iconMine(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(13, 52); c.lineTo(15, 34); c.lineTo(22, 25);
    c.lineTo(32, 21); c.lineTo(42, 25); c.lineTo(49, 34); c.lineTo(51, 52);
    c.closePath();
  }, t, { fill: t.paper });
  shape(ctx, function (c) {
    c.moveTo(24, 52); c.lineTo(24, 41);
    c.quadraticCurveTo(24, 34, 32, 34);
    c.quadraticCurveTo(40, 34, 40, 41);
    c.lineTo(40, 52);
    c.closePath();
  }, t, { fill: t.dark, stroke: t.outline });
  stroke(ctx, function (c) {
    c.moveTo(19, 25); c.lineTo(43, 16);
    c.moveTo(45, 25); c.lineTo(21, 16);
  }, t.dark, 1.8);
  shape(ctx, function (c) {
    c.moveTo(18, 25); c.quadraticCurveTo(12, 27, 12, 32);
    c.lineTo(16, 31); c.quadraticCurveTo(16, 28, 21, 27); c.closePath();
  }, t, { fill: t.teal, lw: 1 });
  shape(ctx, function (c) {
    c.moveTo(46, 25); c.quadraticCurveTo(52, 27, 52, 32);
    c.lineTo(48, 31); c.quadraticCurveTo(48, 28, 43, 27); c.closePath();
  }, t, { fill: t.teal, lw: 1 });
  dot(ctx, 32, 40, 2.4, t.gold);
  ctx.beginPath();
  ctx.arc(32, 40, 2.4, 0, Math.PI * 2);
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  stroke(ctx, function (c) {
    c.moveTo(16, 50); c.lineTo(18, 46);
    c.moveTo(47, 49); c.lineTo(45, 45);
  }, t.teal, 0.9);
}

/* 瀑布：崖口与小桥 */
function iconWaterfall(ctx, t) {
  shape(ctx, function (c) {
    c.moveTo(8, 52); c.lineTo(10, 26); c.lineTo(9, 18);
    c.lineTo(17, 12); c.lineTo(25, 17); c.lineTo(27, 28); c.lineTo(28, 52);
    c.closePath();
  }, t, { fill: t.paper });
  shape(ctx, function (c) {
    c.moveTo(56, 52); c.lineTo(54, 26); c.lineTo(55, 18);
    c.lineTo(47, 12); c.lineTo(39, 17); c.lineTo(37, 28); c.lineTo(36, 52);
    c.closePath();
  }, t, { fill: t.paper });
  shape(ctx, function (c) {
    c.moveTo(27, 18); c.quadraticCurveTo(25, 30, 24, 44);
    c.quadraticCurveTo(32, 48, 40, 44);
    c.quadraticCurveTo(39, 30, 37, 18); c.closePath();
  }, t, { fill: t.water, lw: 1.2 });
  stroke(ctx, function (c) {
    c.moveTo(29, 20); c.lineTo(28, 44);
    c.moveTo(32, 20); c.lineTo(32, 46);
    c.moveTo(35, 20); c.lineTo(36, 44);
  }, t.paper, 1);
  stroke(ctx, function (c) { c.moveTo(24, 17); c.lineTo(40, 17); }, t.outline, 1.6);
  stroke(ctx, function (c) {
    c.moveTo(20, 21); c.lineTo(44, 21);
    c.moveTo(23, 18); c.lineTo(23, 24);
    c.moveTo(41, 18); c.lineTo(41, 24);
  }, t.rust, 1.8);
  ctx.beginPath();
  ctx.ellipse(32, 48, 12, 3.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(127,178,194,0.55)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = t.water;
  ctx.stroke();
  stroke(ctx, function (c) {
    c.moveTo(17, 50); c.lineTo(15, 46);
    c.moveTo(47, 50); c.lineTo(49, 46);
  }, t.teal, 1);
}


    const ICONS = {
      landmark: iconLandmark, ruin: iconRuin, cave: iconCave, battle: iconBattle,
      port: iconPort, shrine: iconShrine, tower: iconTower, volcano: iconVolcano,
      oasis: iconOasis, mine: iconMine, waterfall: iconWaterfall
    };
    return { themes: THEMES, icons: ICONS, labelOffset: 21, size: 22 };
  })();

  const D = (function () {

  const THEMES = {
    parchment: {
      outline: '#4a3324', lw: 1.7, wash: 'rgba(201,170,120,0.16)',
      accent: '#8a2f22', bone: '#f2ead8', shade: 'rgba(74,51,36,0.35)', water: '#8aa3a0'
    },
    ink: {
      outline: '#3c3a35', lw: 1.6, wash: 'rgba(255,255,255,0.10)',
      accent: '#8a3b2a', bone: '#f7f3e8', shade: 'rgba(60,58,53,0.30)', water: '#7d9498'
    },
    night: {
      outline: '#d9b46c', lw: 1.5, wash: 'rgba(217,180,108,0.08)',
      accent: '#b5523a', bone: '#cdbfa4', shade: 'rgba(217,180,108,0.25)', water: '#5f8f8a'
    }
  };

/* 方案 D：暗黑破坏神风——哥特线稿（64 单位设计网格，少填色、无外框） */

function shape(ctx, draw, t, o) {
  o = o || {};
  ctx.beginPath();
  draw(ctx);
  if (!o.noFill) {
    ctx.fillStyle = o.fill || t.wash;
    ctx.fill();
  }
  if (!o.noStroke) {
    ctx.lineWidth = o.lw || t.lw;
    ctx.strokeStyle = o.stroke || t.outline;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function stroke(ctx, draw, color, lw) {
  ctx.beginPath();
  draw(ctx);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function grass(ctx, t, xs) {
  for (let i = 0; i < xs.length; i++) {
    stroke(ctx, function (c) {
      c.moveTo(xs[i], 53);
      c.lineTo(xs[i] - 1.4, 49.5);
      c.moveTo(xs[i], 53);
      c.lineTo(xs[i] + 1.4, 49.8);
    }, t.outline, 0.8);
  }
}

/* 地标：刻着骷髅的墓碑 */
function iconLandmark(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(14, 53); c.lineTo(50, 53); }, t.outline, 1);
  grass(ctx, t, [17, 21, 45, 48]);
  shape(ctx, function (c) {
    c.moveTo(25, 48);
    c.lineTo(25, 25);
    c.quadraticCurveTo(25, 19, 32, 19);
    c.quadraticCurveTo(39, 19, 39, 25);
    c.lineTo(39, 48);
    c.closePath();
  }, t, {});
  stroke(ctx, function (c) { c.moveTo(28, 27); c.lineTo(28, 45); }, t.shade, 0.8);
  shape(ctx, function (c) { c.arc(32, 29, 3.4, Math.PI, Math.PI * 2); }, t, { fill: t.wash });
  stroke(ctx, function (c) { c.moveTo(28.6, 29); c.lineTo(35.4, 29); }, t.outline, 0.9);
  dot(ctx, 30.4, 28, 0.7, t.accent);
  dot(ctx, 33.6, 28, 0.7, t.accent);
  stroke(ctx, function (c) {
    c.moveTo(30.2, 31.4); c.lineTo(33.8, 31.4);
    c.moveTo(31, 33.2); c.lineTo(31, 35);
    c.moveTo(33, 33.2); c.lineTo(33, 35);
  }, t.outline, 0.7);
  stroke(ctx, function (c) { c.moveTo(34, 37); c.lineTo(36, 41); c.lineTo(35, 45); }, t.outline, 0.8);
  stroke(ctx, function (c) { c.moveTo(22, 48); c.lineTo(42, 48); }, t.outline, 1.1);
}

/* 遗迹：断裂的哥特尖拱 */
function iconRuin(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(12, 52); c.lineTo(52, 52); }, t.outline, 1);
  shape(ctx, function (c) { c.rect(18, 27, 6, 24); }, t, {});
  shape(ctx, function (c) { c.rect(40, 33, 6, 18); }, t, {});
  stroke(ctx, function (c) {
    c.moveTo(21, 27);
    c.quadraticCurveTo(21, 17, 32, 11);
    c.quadraticCurveTo(43, 17, 43, 33);
  }, t.outline, t.lw);
  stroke(ctx, function (c) {
    c.moveTo(24, 27);
    c.quadraticCurveTo(24.5, 19.5, 32, 14.5);
    c.quadraticCurveTo(32.5, 20, 32.5, 26);
  }, t.shade, 0.9);
  stroke(ctx, function (c) {
    c.moveTo(18, 34); c.lineTo(24, 34);
    c.moveTo(18, 40); c.lineTo(24, 40);
    c.moveTo(40, 39); c.lineTo(46, 39);
  }, t.shade, 0.8);
  stroke(ctx, function (c) {
    c.moveTo(33, 16); c.lineTo(38, 13); c.lineTo(41, 17);
    c.moveTo(41, 18); c.lineTo(44, 15);
  }, t.outline, 0.9);
  shape(ctx, function (c) {
    c.moveTo(38, 47); c.lineTo(47, 44); c.lineTo(50, 49); c.lineTo(40, 51); c.closePath();
  }, t, {});
  stroke(ctx, function (c) {
    c.moveTo(16, 48); c.lineTo(18, 44);
    c.moveTo(48, 48); c.lineTo(50, 44);
  }, t.outline, 0.9);
}

/* 洞穴：岩石中的骷髅状洞口 */
function iconCave(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(10, 53); c.lineTo(54, 53); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(12, 50);
    c.lineTo(15, 36);
    c.lineTo(13, 30);
    c.lineTo(20, 19);
    c.lineTo(27, 22);
    c.lineTo(33, 14);
    c.lineTo(40, 20);
    c.lineTo(48, 17);
    c.lineTo(51, 30);
    c.lineTo(53, 38);
    c.lineTo(50, 50);
    c.closePath();
  }, t, { fill: 'rgba(255,255,255,0.06)' });
  shape(ctx, function (c) {
    c.moveTo(23, 50);
    c.lineTo(23, 39);
    c.quadraticCurveTo(23, 31, 32, 31);
    c.quadraticCurveTo(41, 31, 41, 39);
    c.lineTo(41, 50);
    c.closePath();
  }, t, { fill: t.wash, lw: t.lw });
  dot(ctx, 28.5, 39.5, 1.3, t.accent);
  dot(ctx, 35.5, 39.5, 1.3, t.accent);
  stroke(ctx, function (c) {
    c.moveTo(29, 44); c.quadraticCurveTo(32, 46, 35, 44);
  }, t.outline, 0.8);
  stroke(ctx, function (c) {
    c.moveTo(18, 32); c.lineTo(21, 40);
    c.moveTo(46, 28); c.lineTo(48, 36);
    c.moveTo(36, 22); c.lineTo(38, 28);
    c.moveTo(27, 23); c.lineTo(26, 29);
  }, t.shade, 0.8);
  stroke(ctx, function (c) {
    c.moveTo(17, 51); c.lineTo(15, 48);
    c.moveTo(48, 51); c.lineTo(50, 48);
  }, t.outline, 0.9);
}

/* 战场：交叉剑、破旗与骷髅 */
function iconBattle(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(11, 53); c.lineTo(53, 53); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(12, 51);
    c.quadraticCurveTo(32, 45, 52, 51);
    c.quadraticCurveTo(32, 54, 12, 51);
    c.closePath();
  }, t, { fill: t.wash });
  function sword(mirror) {
    ctx.save();
    if (mirror) { ctx.translate(64, 0); ctx.scale(-1, 1); }
    shape(ctx, function (c) {
      c.moveTo(22, 14); c.lineTo(25, 12); c.lineTo(40, 43); c.lineTo(37, 46); c.closePath();
    }, t, { fill: 'rgba(255,255,255,0.08)' });
    stroke(ctx, function (c) {
      c.moveTo(16, 20); c.lineTo(28, 15);
      c.moveTo(18, 14); c.lineTo(21, 17);
    }, t.outline, 1.2);
    ctx.beginPath();
    ctx.arc(16.5, 19, 1.6, 0, Math.PI * 2);
    ctx.lineWidth = 0.9;
    ctx.strokeStyle = t.outline;
    ctx.stroke();
    ctx.restore();
  }
  sword(false);
  sword(true);
  stroke(ctx, function (c) { c.moveTo(32, 20); c.lineTo(32, 13); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(32, 13); c.lineTo(43, 15.5); c.lineTo(38, 19); c.lineTo(43, 22); c.lineTo(32, 24); c.closePath();
  }, t, { fill: t.accent, stroke: t.accent });
  ctx.beginPath();
  ctx.arc(25, 47, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = t.bone;
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  dot(ctx, 24, 46.2, 0.8, t.outline);
  dot(ctx, 26.2, 46.2, 0.8, t.outline);
  stroke(ctx, function (c) {
    c.moveTo(24, 49.5); c.lineTo(26, 49.5);
    c.moveTo(30, 50); c.lineTo(35, 49);
  }, t.outline, 0.9);
}

/* 港口：搁浅的破船 */
function iconPort(ctx, t) {
  stroke(ctx, function (c) {
    c.moveTo(10, 49);
    c.quadraticCurveTo(16, 47, 22, 49);
    c.quadraticCurveTo(28, 51, 34, 49);
    c.quadraticCurveTo(40, 47, 46, 49);
    c.quadraticCurveTo(51, 51, 55, 49);
  }, t.water, 1);
  stroke(ctx, function (c) {
    c.moveTo(12, 54);
    c.quadraticCurveTo(18, 52, 24, 54);
    c.quadraticCurveTo(30, 56, 36, 54);
    c.quadraticCurveTo(42, 52, 48, 54);
  }, t.water, 0.8);
  shape(ctx, function (c) {
    c.moveTo(14, 39);
    c.lineTo(48, 38);
    c.lineTo(43, 48);
    c.lineTo(19, 47);
    c.closePath();
  }, t, { fill: 'rgba(255,255,255,0.06)' });
  stroke(ctx, function (c) {
    c.moveTo(22, 40); c.lineTo(20, 46);
    c.moveTo(30, 39.5); c.lineTo(29, 46.5);
    c.moveTo(38, 39); c.lineTo(37, 46);
  }, t.shade, 0.8);
  stroke(ctx, function (c) {
    c.moveTo(32, 39); c.lineTo(38, 18);
    c.moveTo(36, 25); c.lineTo(48, 30);
    c.moveTo(35, 30); c.lineTo(45, 36);
  }, t.outline, 1.2);
  shape(ctx, function (c) {
    c.moveTo(37, 20);
    c.quadraticCurveTo(44, 24, 45, 31);
    c.lineTo(38, 29);
    c.closePath();
  }, t, { fill: t.wash, stroke: t.shade, lw: 0.9 });
  stroke(ctx, function (c) {
    c.moveTo(35, 22); c.lineTo(41, 25);
    c.moveTo(39, 30); c.lineTo(43, 33);
  }, t.outline, 0.7);
  stroke(ctx, function (c) { c.moveTo(50, 42); c.lineTo(50, 36); }, t.outline, 0.8);
  ctx.beginPath();
  ctx.arc(50, 44, 2.2, Math.PI * 0.2, Math.PI * 1.1);
  ctx.strokeStyle = t.outline;
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

/* 神殿：哥特小教堂 */
function iconShrine(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(14, 52); c.lineTo(50, 52); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(20, 48);
    c.lineTo(20, 26);
    c.lineTo(32, 14);
    c.lineTo(44, 26);
    c.lineTo(44, 48);
    c.closePath();
  }, t, { fill: 'rgba(255,255,255,0.05)' });
  stroke(ctx, function (c) {
    c.moveTo(25, 48); c.lineTo(25, 30); c.lineTo(32, 22); c.lineTo(39, 30); c.lineTo(39, 48);
  }, t.shade, 1);
  ctx.beginPath();
  ctx.arc(32, 33, 4, 0, Math.PI * 2);
  ctx.lineWidth = 0.9;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    stroke(ctx, function (c) {
      c.moveTo(32, 33);
      c.lineTo(32 + Math.cos(a) * 4, 33 + Math.sin(a) * 4);
    }, t.outline, 0.6);
  }
  shape(ctx, function (c) {
    c.moveTo(29, 48); c.lineTo(29, 43); c.quadraticCurveTo(32, 39, 35, 43); c.lineTo(35, 48); c.closePath();
  }, t, { fill: t.wash });
  shape(ctx, function (c) { c.moveTo(17, 30); c.lineTo(20, 26); c.lineTo(20, 44); c.closePath(); }, t, { fill: t.wash });
  shape(ctx, function (c) { c.moveTo(47, 30); c.lineTo(44, 26); c.lineTo(44, 44); c.closePath(); }, t, { fill: t.wash });
  stroke(ctx, function (c) {
    c.moveTo(32, 14); c.lineTo(32, 9);
    c.moveTo(29, 11); c.lineTo(35, 11);
  }, t.outline, 1);
  stroke(ctx, function (c) { c.moveTo(26, 28); c.lineTo(26, 45); }, t.shade, 0.7);
}

/* 高塔：扭曲尖塔 */
function iconTower(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(18, 53); c.lineTo(47, 53); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(27, 50);
    c.quadraticCurveTo(26, 34, 28, 24);
    c.lineTo(33, 16);
    c.lineTo(37, 23);
    c.quadraticCurveTo(37.5, 36, 36, 50);
    c.closePath();
  }, t, { fill: 'rgba(255,255,255,0.05)' });
  stroke(ctx, function (c) {
    c.moveTo(28.5, 28); c.lineTo(36, 28);
    c.moveTo(28, 34); c.lineTo(36.5, 34);
    c.moveTo(28, 41); c.lineTo(36.5, 41);
    c.moveTo(31.5, 24); c.lineTo(33.4, 29);
  }, t.shade, 0.8);
  shape(ctx, function (c) { c.rect(30.6, 44, 2.2, 4.5); }, t, { fill: t.wash });
  stroke(ctx, function (c) {
    c.moveTo(33, 16);
    c.quadraticCurveTo(36, 10, 42, 8);
    c.quadraticCurveTo(38, 12, 38, 17);
  }, t.outline, 1.2);
  shape(ctx, function (c) { c.moveTo(37, 17); c.lineTo(45, 18.5); c.lineTo(39, 21.5); c.closePath(); }, t, { fill: t.accent, stroke: t.accent });
  stroke(ctx, function (c) {
    c.moveTo(21, 20); c.lineTo(25, 23);
    c.moveTo(22, 25); c.lineTo(26, 27);
    c.moveTo(45, 30); c.lineTo(41, 32);
  }, t.outline, 0.7);
  stroke(ctx, function (c) { c.moveTo(22, 51); c.lineTo(24, 47); }, t.outline, 0.9);
}

/* 火山：锯齿山与岩浆裂纹 */
function iconVolcano(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(9, 53); c.lineTo(55, 53); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(10, 52);
    c.lineTo(22, 26);
    c.lineTo(27, 29);
    c.lineTo(32, 20);
    c.lineTo(37, 29);
    c.lineTo(42, 25);
    c.lineTo(54, 52);
    c.closePath();
  }, t, { fill: 'rgba(255,255,255,0.04)' });
  stroke(ctx, function (c) {
    c.moveTo(27, 29); c.lineTo(32, 20); c.lineTo(37, 29);
    c.moveTo(29, 33); c.lineTo(27, 42);
    c.moveTo(35, 33); c.lineTo(38, 45);
    c.moveTo(31, 40); c.lineTo(33, 48);
  }, t.accent, 1.1);
  stroke(ctx, function (c) {
    c.moveTo(34, 19); c.quadraticCurveTo(40, 14, 37, 9);
    c.moveTo(31, 18); c.quadraticCurveTo(33, 14, 31, 10);
  }, t.outline, 0.9);
  dot(ctx, 38, 8, 0.8, t.accent);
  dot(ctx, 33, 7, 0.6, t.accent);
  stroke(ctx, function (c) {
    c.moveTo(17, 44); c.lineTo(21, 48);
    c.moveTo(46, 46); c.lineTo(49, 50);
  }, t.shade, 0.8);
}

/* 绿洲：枯树与黑水 */
function iconOasis(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(12, 53); c.lineTo(52, 53); }, t.outline, 1);
  ctx.beginPath();
  ctx.ellipse(34, 49, 15, 4.5, 0, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = t.water;
  ctx.stroke();
  stroke(ctx, function (c) {
    c.moveTo(25, 48); c.quadraticCurveTo(31, 46, 37, 48);
    c.moveTo(33, 51); c.quadraticCurveTo(39, 49.5, 45, 51);
  }, t.water, 0.7);
  shape(ctx, function (c) {
    c.moveTo(25.5, 48);
    c.quadraticCurveTo(23, 37, 25, 29);
    c.lineTo(27, 28.5);
    c.quadraticCurveTo(27, 37, 28, 48);
    c.closePath();
  }, t, { fill: t.wash });
  stroke(ctx, function (c) {
    c.moveTo(26, 29);
    c.quadraticCurveTo(20, 24, 14, 23);
    c.moveTo(26, 28);
    c.quadraticCurveTo(19, 18, 17, 13);
    c.quadraticCurveTo(22, 18, 27, 21);
    c.moveTo(26, 28);
    c.quadraticCurveTo(29, 20, 32, 15);
    c.moveTo(26, 29);
    c.quadraticCurveTo(34, 23, 40, 22);
    c.quadraticCurveTo(35, 27, 28, 31);
  }, t.outline, 1.2);
  stroke(ctx, function (c) {
    c.moveTo(20, 23.5); c.lineTo(17, 20);
    c.moveTo(35, 24); c.lineTo(39, 21);
  }, t.shade, 0.7);
  stroke(ctx, function (c) {
    c.moveTo(14, 51); c.lineTo(12.5, 47);
    c.moveTo(48, 50); c.lineTo(49.5, 46);
  }, t.outline, 0.8);
}

/* 矿洞：墓穴石门 */
function iconMine(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(13, 53); c.lineTo(51, 53); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(21, 52);
    c.lineTo(21, 28);
    c.quadraticCurveTo(21, 19, 32, 19);
    c.quadraticCurveTo(43, 19, 43, 28);
    c.lineTo(43, 52);
    c.closePath();
  }, t, { fill: 'rgba(255,255,255,0.05)' });
  stroke(ctx, function (c) {
    c.moveTo(25, 52); c.lineTo(25, 29);
    c.quadraticCurveTo(25, 23, 32, 23);
    c.quadraticCurveTo(39, 23, 39, 29);
    c.lineTo(39, 52);
  }, t.shade, 0.9);
  shape(ctx, function (c) { c.rect(24, 34, 16, 2.4); }, t, { fill: t.wash, lw: 0.8 });
  stroke(ctx, function (c) {
    c.moveTo(26, 36.4); c.lineTo(26, 42);
    c.moveTo(38, 36.4); c.lineTo(38, 42);
    c.moveTo(32, 36.4); c.lineTo(32, 48);
  }, t.outline, 0.8);
  ctx.beginPath();
  ctx.arc(32, 29.5, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = t.bone;
  ctx.fill();
  ctx.lineWidth = 0.8;
  ctx.strokeStyle = t.outline;
  ctx.stroke();
  dot(ctx, 31.2, 29, 0.6, t.outline);
  dot(ctx, 32.8, 29, 0.6, t.outline);
  stroke(ctx, function (c) {
    c.moveTo(16, 50); c.lineTo(19, 47);
    c.moveTo(45, 49); c.lineTo(48, 46);
  }, t.bone, 1.1);
  shape(ctx, function (c) { c.rect(17, 42, 5, 8); }, t, { fill: t.wash, lw: 0.8 });
  shape(ctx, function (c) { c.rect(24, 44, 4, 7); }, t, { fill: t.wash, lw: 0.8 });
  stroke(ctx, function (c) { c.moveTo(15, 53); c.lineTo(50, 53); }, t.outline, 1);
}

/* 瀑布：峭壁与水帘 */
function iconWaterfall(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(9, 53); c.lineTo(55, 53); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(9, 52);
    c.lineTo(12, 26);
    c.lineTo(10, 18);
    c.lineTo(18, 12);
    c.lineTo(26, 18);
    c.lineTo(28, 30);
    c.lineTo(29, 52);
    c.closePath();
  }, t, { fill: 'rgba(255,255,255,0.04)' });
  shape(ctx, function (c) {
    c.moveTo(55, 52);
    c.lineTo(52, 26);
    c.lineTo(54, 18);
    c.lineTo(46, 12);
    c.lineTo(38, 18);
    c.lineTo(36, 30);
    c.lineTo(35, 52);
    c.closePath();
  }, t, { fill: 'rgba(255,255,255,0.04)' });
  ctx.beginPath();
  ctx.ellipse(32, 49, 12, 3.5, 0, 0, Math.PI * 2);
  ctx.lineWidth = 1;
  ctx.strokeStyle = t.water;
  ctx.stroke();
  stroke(ctx, function (c) {
    c.moveTo(28, 17); c.lineTo(28, 44);
    c.moveTo(32, 16); c.lineTo(32, 47);
    c.moveTo(36, 17); c.lineTo(36, 44);
    c.moveTo(30, 19); c.quadraticCurveTo(29, 30, 30, 42);
    c.moveTo(34, 19); c.quadraticCurveTo(35, 30, 34, 42);
  }, t.water, 0.9);
  stroke(ctx, function (c) {
    c.moveTo(24, 15); c.lineTo(40, 15);
    c.moveTo(27, 44); c.quadraticCurveTo(32, 47, 37, 44);
  }, t.outline, 1.1);
  stroke(ctx, function (c) {
    c.moveTo(14, 26); c.lineTo(20, 31);
    c.moveTo(50, 25); c.lineTo(44, 30);
  }, t.shade, 0.8);
  stroke(ctx, function (c) {
    c.moveTo(18, 51); c.lineTo(16, 47);
    c.moveTo(47, 51); c.lineTo(49, 47);
  }, t.outline, 0.8);
}


    const ICONS = {
      landmark: iconLandmark, ruin: iconRuin, cave: iconCave, battle: iconBattle,
      port: iconPort, shrine: iconShrine, tower: iconTower, volcano: iconVolcano,
      oasis: iconOasis, mine: iconMine, waterfall: iconWaterfall
    };
    return { themes: THEMES, icons: ICONS, labelOffset: 22, size: 22 };
  })();

  const E = (function () {

  const THEMES = {
    parchment: {
      outline: '#5b452a', lw: 1.6, fillTop: 'rgba(0,0,0,0)', fillBottom: 'rgba(0,0,0,0)',
      fillDark: 'rgba(0,0,0,0)', highlight: 'rgba(255,250,235,0.6)', crease: 'rgba(91,69,42,0.3)',
      darkFill: 'rgba(40,30,18,0.3)', spiral: '#9b8664', gold: '#a98545', accent: '#8a6540',
      water: '#8fa6a0', waterLight: '#c3d2cc', moss: '#7a7a52',
      smoke: 'rgba(120,105,85,0.45)', wood: '#8a6a44', shadow: 'rgba(0,0,0,0)',
      glow: 'rgba(176,138,74,0.18)', glowBg: null
    },
    ink: {
      outline: '#3c3a35', lw: 1.5, fillTop: 'rgba(0,0,0,0)', fillBottom: 'rgba(0,0,0,0)',
      fillDark: 'rgba(0,0,0,0)', highlight: 'rgba(255,255,255,0.8)', crease: 'rgba(60,58,53,0.3)',
      darkFill: 'rgba(30,28,24,0.3)', spiral: '#948c7b', gold: '#b98a3f', accent: '#5a4a3a',
      water: '#7d9498', waterLight: '#c9d6d5', moss: '#7b8261',
      smoke: 'rgba(90,86,76,0.4)', wood: '#6c6150', shadow: 'rgba(0,0,0,0)',
      glow: 'rgba(185,138,63,0.2)', glowBg: null
    },
    night: {
      outline: '#d9b46c', lw: 1.5, fillTop: 'rgba(0,0,0,0)', fillBottom: 'rgba(0,0,0,0)',
      fillDark: 'rgba(0,0,0,0)', highlight: 'rgba(246,222,168,0.35)', crease: 'rgba(217,180,108,0.25)',
      darkFill: 'rgba(10,16,20,0.4)', spiral: '#8fa89b', gold: '#f0c777', accent: '#c9a26a',
      water: '#5f8f8a', waterLight: '#9fc2b8', moss: '#5f7a5c',
      smoke: 'rgba(180,170,140,0.3)', wood: '#a98550', shadow: 'rgba(0,0,0,0)',
      glow: 'rgba(240,199,119,0.25)', glowBg: null
    }
  };

/* 方案 E 专属造型：中土细线（白树、天鹅船、白塔、泉眼） */

function shape(ctx, draw, t, o) {
  o = o || {};
  ctx.beginPath();
  draw(ctx);
  if (!o.noFill) {
    const g = ctx.createLinearGradient(0, 8, 0, 56);
    g.addColorStop(0, t.fillTop);
    g.addColorStop(1, t.fillBottom);
    ctx.fillStyle = o.fill || g;
    ctx.fill();
  }
  if (!o.noStroke) {
    ctx.lineWidth = o.lw || t.lw;
    ctx.strokeStyle = o.stroke || t.outline;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function stroke(ctx, draw, color, lw) {
  ctx.beginPath();
  draw(ctx);
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

function iconShrine(ctx, t) {
  stroke(ctx, function (c) {
    c.moveTo(16, 51);
    c.quadraticCurveTo(32, 45, 48, 51);
  }, t.outline, t.lw * 0.9);
  stroke(ctx, function (c) {
    c.moveTo(32, 48);
    c.quadraticCurveTo(30.5, 40, 32, 32);
  }, t.outline, 1.6);
  stroke(ctx, function (c) {
    c.moveTo(32, 36);
    c.quadraticCurveTo(25, 31, 21, 24);
    c.moveTo(32, 33);
    c.quadraticCurveTo(27, 25, 26, 18);
    c.moveTo(32, 32);
    c.quadraticCurveTo(32, 23, 32, 15);
    c.moveTo(32, 33);
    c.quadraticCurveTo(37, 25, 38, 18);
    c.moveTo(32, 36);
    c.quadraticCurveTo(39, 31, 43, 24);
  }, t.outline, 1.2);
  stroke(ctx, function (c) {
    c.moveTo(21, 24); c.lineTo(17, 22);
    c.moveTo(26, 18); c.lineTo(23, 15);
    c.moveTo(32, 15); c.lineTo(32, 11);
    c.moveTo(38, 18); c.lineTo(41, 15);
    c.moveTo(43, 24); c.lineTo(47, 22);
  }, t.outline, 0.9);
  dot(ctx, 17, 21.5, 0.9, t.highlight);
  dot(ctx, 23, 14.5, 0.9, t.highlight);
  dot(ctx, 32, 10.5, 0.9, t.highlight);
  dot(ctx, 41, 14.5, 0.9, t.highlight);
  dot(ctx, 47, 21.5, 0.9, t.highlight);
  stroke(ctx, function (c) {
    c.moveTo(23, 49); c.lineTo(41, 49);
  }, t.outline, 1.1);
  stroke(ctx, function (c) {
    c.moveTo(20, 51); c.lineTo(18, 48);
    c.moveTo(44, 51); c.lineTo(46, 48);
  }, t.moss, 0.9);
}

function iconPort(ctx, t) {
  stroke(ctx, function (c) {
    c.moveTo(9, 50);
    c.quadraticCurveTo(16, 48, 23, 50);
    c.quadraticCurveTo(30, 52, 37, 50);
    c.quadraticCurveTo(44, 48, 51, 50);
    c.quadraticCurveTo(54, 51, 55, 50);
  }, t.water, 1);
  stroke(ctx, function (c) {
    c.moveTo(20, 45);
    c.quadraticCurveTo(26, 51, 40, 47);
    c.quadraticCurveTo(45, 45, 47, 40);
    c.quadraticCurveTo(43, 43, 39, 44);
    c.quadraticCurveTo(29, 47, 20, 45);
    c.closePath();
  }, t.outline, 1.2);
  stroke(ctx, function (c) {
    c.moveTo(47, 40);
    c.quadraticCurveTo(49, 33, 45, 29);
    c.quadraticCurveTo(42, 27, 40, 30);
    c.quadraticCurveTo(42, 31, 43, 33);
    c.quadraticCurveTo(45, 36, 44, 40);
  }, t.outline, 1.3);
  dot(ctx, 41, 29.5, 0.8, t.outline);
  stroke(ctx, function (c) {
    c.moveTo(33, 44);
    c.quadraticCurveTo(31, 34, 36, 25);
  }, t.outline, 1.1);
  stroke(ctx, function (c) {
    c.moveTo(34, 27);
    c.quadraticCurveTo(40, 30, 41, 36);
    c.quadraticCurveTo(36, 35, 33, 32);
  }, t.outline, 0.9);
  stroke(ctx, function (c) {
    c.moveTo(24, 45); c.lineTo(26, 42);
    c.moveTo(30, 46); c.lineTo(32, 43);
  }, t.highlight, 0.7);
  dot(ctx, 18, 48, 0.8, t.waterLight);
  dot(ctx, 50, 47, 0.8, t.waterLight);
}

function iconTower(ctx, t) {
  stroke(ctx, function (c) { c.moveTo(16, 52); c.lineTo(48, 52); }, t.outline, 1);
  shape(ctx, function (c) {
    c.moveTo(28, 48);
    c.lineTo(28, 20);
    c.lineTo(32, 12);
    c.lineTo(36, 20);
    c.lineTo(36, 48);
    c.closePath();
  }, t, {});
  stroke(ctx, function (c) {
    c.moveTo(29, 24); c.lineTo(35, 24);
    c.moveTo(29, 31); c.lineTo(35, 31);
    c.moveTo(29, 38); c.lineTo(35, 38);
    c.moveTo(31, 19); c.lineTo(31, 23);
  }, t.crease, 0.8);
  stroke(ctx, function (c) {
    c.moveTo(27, 48); c.lineTo(37, 48);
  }, t.outline, 1.1);
  stroke(ctx, function (c) {
    c.moveTo(32, 12); c.lineTo(32, 5);
    c.moveTo(32, 5);
    c.quadraticCurveTo(38, 6, 40, 9);
    c.quadraticCurveTo(35, 10, 32, 11);
  }, t.outline, 1);
  stroke(ctx, function (c) {
    c.moveTo(24, 51); c.lineTo(22, 48);
    c.moveTo(41, 51); c.lineTo(43, 48);
  }, t.moss, 0.9);
  dot(ctx, 32, 8, 0.9, t.highlight);
}

function iconOasis(ctx, t) {
  stroke(ctx, function (c) {
    c.moveTo(14, 50);
    c.quadraticCurveTo(22, 47, 30, 50);
    c.quadraticCurveTo(38, 53, 46, 50);
    c.quadraticCurveTo(50, 49, 53, 50);
  }, t.water, 1);
  stroke(ctx, function (c) {
    c.moveTo(20, 49); c.quadraticCurveTo(26, 47, 32, 49);
    c.moveTo(32, 51); c.quadraticCurveTo(38, 49.5, 44, 51);
  }, t.waterLight, 0.7);
  const reeds = [[24, 49, 30, 38], [27, 48, 26, 34], [30, 50, 30, 36], [34, 49, 35, 35], [37, 48, 40, 38]];
  for (let i = 0; i < reeds.length; i++) {
    const r = reeds[i];
    stroke(ctx, function (c) {
      c.moveTo(r[0], r[1]);
      c.quadraticCurveTo(r[0] + (r[2] - r[0]) * 0.5, r[3] + 4, r[2], r[3]);
    }, t.outline, 0.9);
    if (i % 2 === 0) {
      stroke(ctx, function (c) {
        c.moveTo(r[2], r[3]);
        c.lineTo(r[2] + 2.4, r[3] + 2.2);
      }, t.outline, 0.8);
    }
  }
  stroke(ctx, function (c) {
    c.moveTo(18, 52); c.lineTo(16, 48);
    c.moveTo(46, 52); c.lineTo(48, 48);
  }, t.moss, 0.9);
}


    const ICONS = {
      landmark: A.icons.landmark, ruin: A.icons.ruin, cave: A.icons.cave,
      battle: A.icons.battle, port: iconPort, shrine: iconShrine, tower: iconTower,
      volcano: A.icons.volcano, oasis: iconOasis, mine: A.icons.mine,
      waterfall: A.icons.waterfall
    };
    return { themes: THEMES, icons: ICONS, labelOffset: 22, size: 21 };
  })();

  function makeDraw(scheme, lwScale) {
    return function (ctx, type, theme, size) {
      const fn = scheme.icons[type] || scheme.icons.landmark;
      const baseLw = theme.lw;
      theme.lw = baseLw * lwScale;
      ctx.save();
      ctx.scale(size / 64, size / 64);
      ctx.translate(-32, -32);
      fn(ctx, theme);
      ctx.restore();
      theme.lw = baseLw;
    };
  }

  A.draw = makeDraw(A, 1.35);
  B.draw = makeDraw(B, 1.25);
  C.draw = makeDraw(C, 1.3);
  D.draw = makeDraw(D, 1.5);
  E.draw = makeDraw(E, 1.5);

  const atlas = {
    size: 24,
    themes: {
      parchment: { ink: '#533c2c', fill: '#efe3c3', accent: '#913e30', water: '#387382' },
      ink: { ink: '#303834', fill: '#f4f0e4', accent: '#46514b', water: '#426c76' },
      night: { ink: '#ecd297', fill: '#233335', accent: '#f1b77a', water: '#79d3c8' }
    },
    // 外轮廓以 24 单位网格绘制。线条和填色在三种主题中共用。
    icons: {
      landmark: [
        { points: [[0, -9], [2.5, -2.5], [8, 0], [2.5, 2.5], [0, 9], [-2.5, 2.5], [-8, 0], [-2.5, -2.5]], fill: 'fill' },
        { points: [[0, -3], [3, 0], [0, 3], [-3, 0]], fill: 'accent' }
      ],
      ruin: [
        { points: [[-9, 7], [-9, -5], [-6, -5], [-6, -8], [-1, -8], [-3, -3], [1, -3], [1, 7]], fill: 'fill' },
        { points: [[4, 7], [4, -1], [8, -3], [8, 7]], fill: 'fill' },
        { points: [[-10, 7], [10, 7]] }, { points: [[-8, 2], [-5, 2], [-5, 6]] }
      ],
      cave: [
        { points: [[-10, 6], [-7, -2], [-3, -6], [3, -7], [7, -3], [10, 6]], fill: 'fill' },
        { points: [[-4, 6], [-4, 1], [-2, -2], [2, -2], [4, 1], [4, 6]], fill: 'ink' }
      ],
      battle: [
        { points: [[-8, -8], [-4, -7], [7, 5], [5, 7], [-7, -4]], fill: 'fill' },
        { points: [[8, -8], [7, -4], [-5, 7], [-7, 5], [4, -7]], fill: 'fill' },
        { points: [[-9, 3], [-3, 9]] }, { points: [[9, 3], [3, 9]] }
      ],
      port: [
        { points: [[-2.5, -7], [0, -9], [2.5, -7], [0, -5]], fill: 'fill' },
        { points: [[0, -5], [0, 8]] }, { points: [[-4, -2], [4, -2]] },
        { points: [[-8, 2], [-6, 6], [0, 8], [6, 6], [8, 2]], stroke: 'water' },
        { points: [[-9, 4], [-8, 2], [-5, 3]] }, { points: [[9, 4], [8, 2], [5, 3]] }
      ],
      shrine: [
        { points: [[-9, -1], [0, -8], [9, -1]], fill: 'accent' },
        { points: [[-7, -1], [7, -1], [7, 7], [-7, 7]], fill: 'fill' },
        { points: [[0, 1], [0, 7]] }, { points: [[-9, 7], [9, 7]] }
      ],
      tower: [
        { points: [[-5, 9], [-5, -3], [-7, -5], [-7, -9], [-3, -9], [-3, -6], [1, -6], [1, -9], [6, -9], [6, -5], [4, -3], [4, 9]], fill: 'fill' },
        { points: [[-1, -2], [-1, 2]] }, { points: [[-7, 9], [7, 9]] }
      ],
      volcano: [
        { points: [[-10, 7], [-4, -4], [0, -3], [3, -5], [10, 7]], fill: 'fill' },
        { points: [[3, -4], [1, 0], [3, 3], [3, 6]], stroke: 'accent' },
        { points: [[-2, -6], [-3, -8], [-1, -10], [3, -10]] }
      ],
      oasis: [
        { points: [[-9, 6], [-4, 3], [4, 3], [9, 6], [4, 8], [-4, 8]], fill: 'water' },
        { points: [[-2, 5], [-1, -5], [2, -8]] },
        { points: [[-8, -4], [-4, -7], [-1, -5], [3, -6], [7, -3]] }
      ],
      mine: [
        { points: [[-7, -7], [6, 8]] }, { points: [[7, -7], [-6, 8]] },
        { points: [[-10, -4], [-7, -8], [-3, -9], [-1, -7]], stroke: 'accent' },
        { points: [[10, -4], [7, -8], [3, -9], [1, -7]], stroke: 'accent' },
        { points: [[-4, 9], [4, 9]] }
      ],
      waterfall: [
        { points: [[-9, -6], [-2, -6], [0, -3], [0, 2], [3, 6], [10, 6]], stroke: 'water' },
        { points: [[-9, -2], [-4, -2], [-3, 2], [-3, 4], [1, 9], [8, 9]], stroke: 'water' },
        { points: [[4, -6], [6, -6], [6, -3], [9, -3]] }, { points: [[-10, 4], [-7, 4]] }
      ]
    },
    draw(ctx, type, theme, size) {
      const shapes = this.icons[type] || this.icons.landmark;
      ctx.save();
      ctx.scale(size / 24, size / 24);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 1.45;
      for (const shape of shapes) {
        ctx.beginPath();
        ctx.moveTo(...shape.points[0]);
        for (let i = 1; i < shape.points.length; i++) ctx.lineTo(...shape.points[i]);
        if (shape.fill) {
          ctx.closePath();
          ctx.fillStyle = theme[shape.fill];
          ctx.fill();
        }
        ctx.strokeStyle = theme[shape.stroke || 'ink'];
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  const schemeList = [atlas, A, B, C, D, E];
  for (const scheme of schemeList) {
    if (!scheme.themes.qinglu) {
      scheme.themes.qinglu = {
        ...scheme.themes.parchment,
        ink: '#33443c', fill: '#f2ead2', accent: '#9b4a38', water: '#3f7a78'
      };
    }
    if (!scheme.themes.woodcut) {
      scheme.themes.woodcut = {
        ...scheme.themes.ink,
        ink: '#1c1a16', fill: '#ece4d0', accent: '#3a352c', water: '#4c5a58'
      };
    }
    if (!scheme.themes.atlas) {
      scheme.themes.atlas = {
        ...scheme.themes.ink,
        ink: '#28323a', fill: '#f7f4ea', accent: '#8c342a', water: '#3a6482'
      };
    }
    if (!scheme.themes.clay) {
      scheme.themes.clay = {
        ...scheme.themes.ink,
        ink: '#3a3a38', fill: '#f6f6f4', accent: '#4a4a48', water: '#6e7072'
      };
    }
  }

  global.MARKER_SCHEMES = { atlas: atlas, a: A, b: B, c: C, d: D, e: E };
})(window);
