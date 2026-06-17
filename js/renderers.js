// js/renderers.js
// Procedural compositor for the WebAR "Schrumpf-Reise".
// Builds ONE HTMLCanvas per (photo, device, context): device bezel + photo-in-screen
// + context overlay UI. Pure Canvas2D, NO external assets. Never throws.
//
// Public contract (BUILD SPEC v1.0 FROZEN, section 2):
//   export function buildCompositeCanvas(photoImage, device, context) -> HTMLCanvasElement
//   - photoImage: loaded HTMLImageElement OR null / not-complete (placeholder, never throw)
//   - device:  a DEVICES element { id, label, aspect, relScale }
//   - context: a CONTEXTS element { id, label }
//   - Returned canvas width/height encode device.aspect (ar.js reads canvas.width/height
//     for the plane aspect — CONTRACTUAL).
//
// Device ids:  poster | laptop | tablet | phone | watch   (switch on device.id)
// Context ids: fullscreen | story | feed | push           (switch on context.id)

const BASE = 1024;

/**
 * Build the composite canvas. Sole public export.
 * @param {HTMLImageElement|null} photoImage
 * @param {{id:string,label:string,aspect:number,relScale:number}} device
 * @param {{id:string,label:string}} context
 * @returns {HTMLCanvasElement}
 */
export function buildCompositeCanvas(photoImage, device, context) {
  // --- Robust defaults: never throw, even with malformed inputs. ---
  const dev = device && typeof device === 'object' ? device : {};
  const ctx = context && typeof context === 'object' ? context : {};
  const deviceId = typeof dev.id === 'string' ? dev.id : 'poster';
  const contextId = typeof ctx.id === 'string' ? ctx.id : 'fullscreen';

  // aspect = width/height of the WHOLE composite canvas (bezel included).
  let aspect = Number(dev.aspect);
  if (!isFinite(aspect) || aspect <= 0) aspect = 0.75;

  // --- Canvas sizing per spec 2.2 ---
  const canvas = document.createElement('canvas');
  let width, height;
  if (aspect >= 1) {
    width = BASE;
    height = Math.round(BASE / aspect);
  } else {
    height = BASE;
    width = Math.round(BASE * aspect);
  }
  canvas.width = width;
  canvas.height = height;

  const c = canvas.getContext('2d');

  // (1) clearRect transparent.
  c.clearRect(0, 0, width, height);

  // Sonderfall NEWSPAPER (Print-Habitat des Bildes): vollflächige Zeitungsseite,
  // kein Geräte-Bezel. Das Bild lebt hier in Spalten/Schlagzeile statt im Display.
  if (contextId === 'newspaper') {
    drawNewspaperPage(c, width, height, photoImage);
    return canvas;
  }

  // (2) bezel per device.id -> inner screen rect {x,y,w,h}
  let screen;
  switch (deviceId) {
    case 'laptop':
      screen = drawLaptopBezel(c, width, height);
      break;
    case 'tablet':
      screen = drawTabletBezel(c, width, height);
      break;
    case 'phone':
      screen = drawPhoneBezel(c, width, height);
      break;
    case 'watch':
      screen = drawWatchBezel(c, width, height);
      break;
    case 'poster':
    default:
      screen = drawPosterBezel(c, width, height);
      break;
  }

  // (3) photo cover-fit into the screen rect (rounded-clipped to the screen).
  const radius = screenCornerRadius(deviceId, screen);
  c.save();
  roundRectPath(c, screen.x, screen.y, screen.w, screen.h, radius);
  c.clip();
  drawPhotoCover(c, photoImage, screen.x, screen.y, screen.w, screen.h);
  c.restore();

  // (4) context overlay per context.id (drawn on top, clipped to the screen).
  c.save();
  roundRectPath(c, screen.x, screen.y, screen.w, screen.h, radius);
  c.clip();
  switch (contextId) {
    case 'story':
      drawStoryOverlay(c, screen, photoImage);
      break;
    case 'feed':
      drawFeedOverlay(c, screen, photoImage);
      break;
    case 'push':
      drawPushOverlay(c, screen, photoImage);
      break;
    case 'fullscreen':
    default:
      // fullscreen = none, photo fills rect.
      break;
  }
  c.restore();

  return canvas;
}

/* ============================================================
 * BEZELS — each returns the inner screen rect {x, y, w, h}.
 * ============================================================ */

// Poster / Großformat: simple matte frame around a near-fullbleed image.
function drawPosterBezel(c, w, h) {
  const frame = Math.round(Math.min(w, h) * 0.045);
  // Outer frame (warm dark passe-partout look)
  c.fillStyle = '#1c1c1e';
  c.fillRect(0, 0, w, h);
  // Inner thin light mat
  const mat = Math.round(frame * 0.55);
  c.fillStyle = '#f2f0eb';
  c.fillRect(frame - mat, frame - mat, w - 2 * (frame - mat), h - 2 * (frame - mat));
  const x = frame, y = frame, sw = w - 2 * frame, sh = h - 2 * frame;
  // Subtle inner shadow border of the screen
  c.fillStyle = '#000';
  c.fillRect(x, y, sw, sh);
  return { x, y, w: sw, h: sh };
}

// NEWSPAPER front page (full-bleed). Print-Habitat des Bildes: Masthead,
// Schlagzeile, Lead-Foto mit Bildunterschrift + simulierte Textspalten.
function drawNewspaperPage(c, w, h, img) {
  const m = (img && img.__meta) || {};
  const serif = 'Georgia, "Times New Roman", serif';
  const ink = '#1a1813';
  const margin = Math.round(w * 0.055);
  const cx = margin, cw = w - 2 * margin;

  c.fillStyle = '#ece7d9';
  c.fillRect(0, 0, w, h);
  c.fillStyle = ink;
  c.textBaseline = 'alphabetic';

  // Masthead
  let y = margin;
  c.strokeStyle = ink; c.lineWidth = Math.max(1, w * 0.004);
  c.beginPath(); c.moveTo(cx, y); c.lineTo(cx + cw, y); c.stroke();
  c.textAlign = 'center';
  c.font = `700 ${Math.round(w * 0.082)}px ${serif}`;
  c.fillText(truncateToWidth(c, m.outlet || 'DIE TAGESPRESSE', cw), w / 2, y + Math.round(w * 0.085));
  y += Math.round(w * 0.105);
  c.font = `400 ${Math.round(w * 0.025)}px ${serif}`;
  c.fillText((m.date || '') + '   ·   Nr. 137   ·   1,80 €', w / 2, y);
  y += Math.round(h * 0.010);
  c.lineWidth = Math.max(2, w * 0.006);
  c.beginPath(); c.moveTo(cx, y); c.lineTo(cx + cw, y); c.stroke();
  y += Math.round(h * 0.030);

  // Headline + deck
  c.textAlign = 'left';
  c.fillStyle = ink;
  c.font = `700 ${Math.round(w * 0.072)}px ${serif}`;
  c.fillText(truncateToWidth(c, m.headline || 'Schlagzeile', cw), cx, y + Math.round(w * 0.058));
  y += Math.round(w * 0.085);
  c.font = `italic 400 ${Math.round(w * 0.032)}px ${serif}`;
  c.fillStyle = '#3a3528';
  wrapText(c, m.sub || '', cx, y + Math.round(w * 0.03), cw, Math.round(w * 0.044), 2);
  y += Math.round(w * 0.105);

  // Lead photo (focal-aware) + keyline + caption
  const photoH = Math.round(h * 0.33);
  c.save();
  c.beginPath(); c.rect(cx, y, cw, photoH); c.clip();
  c.fillStyle = '#000'; c.fillRect(cx, y, cw, photoH);
  drawPhotoCover(c, img, cx, y, cw, photoH);
  c.restore();
  c.strokeStyle = ink; c.lineWidth = Math.max(1, w * 0.0025);
  c.strokeRect(cx, y, cw, photoH);
  y += photoH + Math.round(h * 0.006);
  c.fillStyle = '#3a3528';
  c.font = `italic 400 ${Math.round(w * 0.026)}px ${serif}`;
  c.fillText(truncateToWidth(c, m.caption || '', cw), cx, y + Math.round(w * 0.026));
  y += Math.round(h * 0.026);

  // Body columns (simulated text lines)
  const cols = 3;
  const gut = Math.round(w * 0.03);
  const colW = (cw - gut * (cols - 1)) / cols;
  const lineH = Math.round(w * 0.0215);
  const bottom = h - margin;
  c.fillStyle = 'rgba(26,24,19,0.74)';
  for (let i = 0; i < cols; i++) {
    const colX = cx + i * (colW + gut);
    let ly = y;
    while (ly < bottom - lineH) {
      const last = Math.random() < 0.16;
      const lw = last ? colW * (0.4 + Math.random() * 0.35) : colW * (0.9 + Math.random() * 0.08);
      c.fillRect(colX, ly, lw, Math.max(2, lineH * 0.4));
      ly += lineH;
      if (last) ly += lineH * 0.5;
    }
  }
}

// Laptop: lid + screen + base (keyboard deck). Composite aspect 1.6 (landscape).
function drawLaptopBezel(c, w, h) {
  // Reserve bottom strip for the base/keyboard deck.
  const baseH = Math.round(h * 0.10);
  const lidH = h - baseH;
  const bezel = Math.round(Math.min(w, lidH) * 0.035);

  // Lid (screen housing)
  c.fillStyle = '#0d0d0f';
  roundRectPath(c, 0, 0, w, lidH, bezel * 0.6);
  c.fill();

  // Camera dot at top center
  c.fillStyle = '#2a2a2e';
  c.beginPath();
  c.arc(w / 2, bezel * 0.45, Math.max(2, bezel * 0.12), 0, Math.PI * 2);
  c.fill();

  const x = bezel, y = bezel, sw = w - 2 * bezel, sh = lidH - 2 * bezel;
  c.fillStyle = '#000';
  c.fillRect(x, y, sw, sh);

  // Base / keyboard deck (trapezoid-ish silver bar)
  const deckTop = lidH;
  c.fillStyle = '#c7c9cc';
  roundRectPath(c, w * 0.04, deckTop, w * 0.92, baseH, baseH * 0.35);
  c.fill();
  // Hinge line
  c.fillStyle = '#9a9da1';
  c.fillRect(w * 0.06, deckTop, w * 0.88, Math.max(2, baseH * 0.10));
  // Trackpad notch
  c.fillStyle = '#b3b6ba';
  const tpW = w * 0.14, tpH = baseH * 0.30;
  c.fillRect((w - tpW) / 2, deckTop + baseH * 0.45, tpW, tpH);

  return { x, y, w: sw, h: sh };
}

// Tablet: rounded slab, uniform bezel. Composite aspect 0.75 (portrait).
function drawTabletBezel(c, w, h) {
  const r = Math.round(Math.min(w, h) * 0.06);
  const bezel = Math.round(Math.min(w, h) * 0.045);
  c.fillStyle = '#0e0e10';
  roundRectPath(c, 0, 0, w, h, r);
  c.fill();
  // Front camera dot, centered top
  c.fillStyle = '#2a2a2e';
  c.beginPath();
  c.arc(w / 2, bezel * 0.5, Math.max(2, bezel * 0.14), 0, Math.PI * 2);
  c.fill();

  const x = bezel, y = bezel, sw = w - 2 * bezel, sh = h - 2 * bezel;
  c.fillStyle = '#000';
  roundRectPath(c, x, y, sw, sh, Math.max(0, r - bezel));
  c.fill();
  return { x, y, w: sw, h: sh };
}

// Phone: rounded slab + notch. Composite aspect 0.4615 (~ 9:19.5 tall).
function drawPhoneBezel(c, w, h) {
  const r = Math.round(Math.min(w, h) * 0.11);
  const bezel = Math.round(Math.min(w, h) * 0.035);
  c.fillStyle = '#0a0a0c';
  roundRectPath(c, 0, 0, w, h, r);
  c.fill();

  const x = bezel, y = bezel, sw = w - 2 * bezel, sh = h - 2 * bezel;
  c.fillStyle = '#000';
  roundRectPath(c, x, y, sw, sh, Math.max(0, r - bezel));
  c.fill();

  // Notch / dynamic-island pill, centered near top of the screen.
  const pillW = sw * 0.32;
  const pillH = Math.max(8, sh * 0.022);
  const pillX = x + (sw - pillW) / 2;
  const pillY = y + sh * 0.012;
  c.fillStyle = '#0a0a0c';
  roundRectPath(c, pillX, pillY, pillW, pillH, pillH / 2);
  c.fill();

  return { x, y, w: sw, h: sh };
}

// Watch: rounded square + crown. Composite aspect 1.0 (square).
function drawWatchBezel(c, w, h) {
  const r = Math.round(Math.min(w, h) * 0.26);
  const bezel = Math.round(Math.min(w, h) * 0.07);

  // Crown (right side button)
  const crownW = Math.round(w * 0.05);
  const crownH = Math.round(h * 0.16);
  c.fillStyle = '#3a3a3e';
  roundRectPath(c, w - crownW + 1, (h - crownH) / 2, crownW + 4, crownH, crownW * 0.4);
  c.fill();

  // Body
  c.fillStyle = '#0c0c0e';
  roundRectPath(c, 0, 0, w, h, r);
  c.fill();

  const x = bezel, y = bezel, sw = w - 2 * bezel, sh = h - 2 * bezel;
  c.fillStyle = '#000';
  roundRectPath(c, x, y, sw, sh, Math.max(0, r - bezel * 0.5));
  c.fill();
  return { x, y, w: sw, h: sh };
}

function screenCornerRadius(deviceId, screen) {
  const m = Math.min(screen.w, screen.h);
  switch (deviceId) {
    case 'phone': return m * 0.09;
    case 'tablet': return m * 0.03;
    case 'watch': return m * 0.22;
    case 'laptop': return m * 0.01;
    case 'poster':
    default: return 0;
  }
}

/* ============================================================
 * PHOTO — cover-fit (CSS object-fit: cover) into a rect.
 * Falls back to a "Bild fehlt" placeholder if invalid.
 * ============================================================ */

function isUsableImage(img) {
  return !!img && img.complete && img.naturalWidth > 0;
}

function drawPhotoCover(c, img, x, y, w, h) {
  if (!isUsableImage(img)) {
    drawPlaceholder(c, x, y, w, h);
    return;
  }
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  // Fokuspunkt (0..1): verschiebt den Cover-Ausschnitt, damit Gesichter/Kernmotiv
  // nicht abgeschnitten werden. 0.5/0.5 = zentriert (Default).
  const f = (img && img.__focal) || { x: 0.5, y: 0.5 };
  const fx = typeof f.x === 'number' ? f.x : 0.5;
  const fy = typeof f.y === 'number' ? f.y : 0.5;
  const dx = x + (w - dw) * fx;
  const dy = y + (h - dh) * fy;
  try {
    c.drawImage(img, dx, dy, dw, dh);
  } catch (e) {
    // Tainted/broken image -> placeholder, never throw.
    drawPlaceholder(c, x, y, w, h);
  }
}

function drawPlaceholder(c, x, y, w, h) {
  c.fillStyle = '#888';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `${Math.round(Math.min(w, h) * 0.09)}px system-ui, -apple-system, sans-serif`;
  c.fillText('Bild fehlt', x + w / 2, y + h / 2);
}

/* ============================================================
 * CONTEXT OVERLAYS — drawn on top of the photo, inside the screen rect.
 * Semantics are contractual; visual polish is ours.
 * ============================================================ */

// STORY / REEL: 9:16 centered sub-rect cover-fit + top progress bars + caption + avatar/handle.
function drawStoryOverlay(c, screen, img) {
  const { x, y, w, h } = screen;
  const m = (img && img.__meta) || {};

  // 1) Recompute a centered 9:16 sub-rect, cover-fit the photo into it.
  const targetAspect = 9 / 16;
  let subW, subH;
  if (w / h > targetAspect) {
    subH = h;
    subW = h * targetAspect;
  } else {
    subW = w;
    subH = w / targetAspect;
  }
  const subX = x + (w - subW) / 2;
  const subY = y + (h - subH) / 2;

  // Dim the area outside the 9:16 crop (letterbox).
  c.fillStyle = '#000';
  c.fillRect(x, y, w, h);
  c.save();
  c.beginPath();
  c.rect(subX, subY, subW, subH);
  c.clip();
  drawPhotoCover(c, img, subX, subY, subW, subH);
  c.restore();

  // 2) Top progress bars (4 segments), first active.
  const segCount = 4;
  const margin = subW * 0.04;
  const barY = subY + subH * 0.025;
  const barH = Math.max(3, subH * 0.006);
  const gap = subW * 0.015;
  const segW = (subW - 2 * margin - gap * (segCount - 1)) / segCount;
  for (let i = 0; i < segCount; i++) {
    const bx = subX + margin + i * (segW + gap);
    c.fillStyle = 'rgba(255,255,255,0.35)';
    roundRectPath(c, bx, barY, segW, barH, barH / 2);
    c.fill();
    if (i === 0) {
      c.fillStyle = 'rgba(255,255,255,0.95)';
      roundRectPath(c, bx, barY, segW * 0.6, barH, barH / 2);
      c.fill();
    }
  }

  // 3) Avatar + handle (top-left, below bars).
  const avR = subW * 0.045;
  const avX = subX + margin + avR;
  const avY = barY + barH + subH * 0.04 + avR;
  c.fillStyle = '#bbb';
  c.beginPath();
  c.arc(avX, avY, avR, 0, Math.PI * 2);
  c.fill();
  c.lineWidth = Math.max(1, avR * 0.12);
  c.strokeStyle = 'rgba(255,255,255,0.9)';
  c.stroke();

  withShadow(c, () => {
    c.fillStyle = '#fff';
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    c.font = `600 ${Math.round(subW * 0.045)}px system-ui, -apple-system, sans-serif`;
    c.fillText(m.handle || '@presse_g7', avX + avR + subW * 0.03, avY);
  });

  // 4) Caption (lower third).
  withShadow(c, () => {
    c.fillStyle = '#fff';
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    c.font = `500 ${Math.round(subW * 0.05)}px system-ui, -apple-system, sans-serif`;
    c.fillText(m.storyCaption || 'Gipfel-Moment in der Story', subX + margin, subY + subH * 0.82);
    c.font = `400 ${Math.round(subW * 0.04)}px system-ui, -apple-system, sans-serif`;
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.fillText('Nach oben wischen', subX + margin, subY + subH * 0.88);
  });
}

// FEED / Newsfeed-Karte: header (avatar + handle) + media (~16:9) + caption + action row.
// Image occupies roughly half the card; interface frames it.
function drawFeedOverlay(c, screen, img) {
  const { x, y, w, h } = screen;
  const m = (img && img.__meta) || {};

  // Card background (light) fills the whole screen.
  c.fillStyle = '#ffffff';
  c.fillRect(x, y, w, h);

  const pad = w * 0.045;
  const headerH = h * 0.12;

  // Header: avatar circle + handle + (optional name line).
  const avR = headerH * 0.32;
  const avCx = x + pad + avR;
  const avCy = y + headerH * 0.5;
  c.fillStyle = '#d0d3d8';
  c.beginPath();
  c.arc(avCx, avCy, avR, 0, Math.PI * 2);
  c.fill();

  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = '#15151a';
  c.font = `600 ${Math.round(headerH * 0.32)}px system-ui, -apple-system, sans-serif`;
  c.fillText(m.outlet || 'Tagespresse', avCx + avR + pad * 0.6, avCy - headerH * 0.12);
  c.fillStyle = '#8a8f98';
  c.font = `400 ${Math.round(headerH * 0.24)}px system-ui, -apple-system, sans-serif`;
  c.fillText((m.handle || '@tagespresse') + ' · ' + (m.time || '2 Std.'), avCx + avR + pad * 0.6, avCy + headerH * 0.18);

  // "more" dots top-right
  c.fillStyle = '#8a8f98';
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.arc(x + w - pad - i * headerH * 0.14, avCy, headerH * 0.04, 0, Math.PI * 2);
    c.fill();
  }

  // Media block ~16:9, directly under header — about half the card height.
  const mediaY = y + headerH;
  const mediaW = w;
  let mediaH = mediaW * (9 / 16);
  const maxMediaH = h * 0.5;
  if (mediaH > maxMediaH) mediaH = maxMediaH;
  c.save();
  c.beginPath();
  c.rect(x, mediaY, mediaW, mediaH);
  c.clip();
  c.fillStyle = '#000';
  c.fillRect(x, mediaY, mediaW, mediaH);
  drawPhotoCover(c, img, x, mediaY, mediaW, mediaH);
  c.restore();

  // Action row (like / comment / share glyphs) below media.
  const actY = mediaY + mediaH + h * 0.06;
  const glyph = Math.min(w, h) * 0.045;
  drawHeartGlyph(c, x + pad + glyph, actY, glyph, '#e0245e');
  drawCommentGlyph(c, x + pad + glyph * 4, actY, glyph, '#5b6470');
  drawShareGlyph(c, x + pad + glyph * 7, actY, glyph, '#5b6470');

  // Caption below the action row.
  c.fillStyle = '#15151a';
  c.textAlign = 'left';
  c.textBaseline = 'top';
  const capY = actY + glyph * 1.6;
  c.font = `600 ${Math.round(w * 0.04)}px system-ui, -apple-system, sans-serif`;
  c.fillText('1.245 Gefällt mir', x + pad, capY);
  c.fillStyle = '#3a3f47';
  c.font = `400 ${Math.round(w * 0.038)}px system-ui, -apple-system, sans-serif`;
  wrapText(
    c,
    (m.handle || '@tagespresse') + ' ' + (m.caption || 'Der Gipfel-Moment, der heute alle Feeds füllt. #G7 #Presse'),
    x + pad,
    capY + w * 0.06,
    w - 2 * pad,
    w * 0.05,
    3
  );
}

// PUSH / Sperrbildschirm: lockscreen notification card.
// app-icon + bold title + one truncated body line + tiny photo thumbnail (right).
// Interface dominates; the photo is a thumbnail only.
function drawPushOverlay(c, screen, img) {
  const { x, y, w, h } = screen;
  const m = (img && img.__meta) || {};

  // Dark lockscreen background (subtly tinted from the photo, but mostly chrome).
  c.fillStyle = '#0c0e14';
  c.fillRect(x, y, w, h);
  // Faint blurred-ish wallpaper hint: a dim, downscaled cover of the photo at low alpha.
  if (isUsableImage(img)) {
    c.save();
    c.globalAlpha = 0.18;
    drawPhotoCover(c, img, x, y, w, h);
    c.restore();
    c.fillStyle = 'rgba(8,10,16,0.55)';
    c.fillRect(x, y, w, h);
  }

  // Lockscreen clock (top), to sell the "Sperrbildschirm" reading.
  c.fillStyle = 'rgba(255,255,255,0.92)';
  c.textAlign = 'center';
  c.textBaseline = 'alphabetic';
  c.font = `300 ${Math.round(w * 0.16)}px system-ui, -apple-system, sans-serif`;
  c.fillText('9:41', x + w / 2, y + h * 0.18);
  c.font = `400 ${Math.round(w * 0.045)}px system-ui, -apple-system, sans-serif`;
  c.fillStyle = 'rgba(255,255,255,0.75)';
  c.fillText('Montag, 16. Juni', x + w / 2, y + h * 0.235);

  // Notification card (frosted light card).
  const cardX = x + w * 0.06;
  const cardW = w * 0.88;
  const cardH = h * 0.17;
  const cardY = y + h * 0.5;
  const cardR = cardH * 0.22;
  c.fillStyle = 'rgba(245,246,250,0.92)';
  roundRectPath(c, cardX, cardY, cardW, cardH, cardR);
  c.fill();

  const ipad = cardH * 0.16;

  // Square app-icon (left).
  const iconS = cardH - 2 * ipad;
  const iconX = cardX + ipad;
  const iconY = cardY + ipad;
  const grad = c.createLinearGradient(iconX, iconY, iconX, iconY + iconS);
  grad.addColorStop(0, '#ff5e62');
  grad.addColorStop(1, '#ff2d55');
  c.fillStyle = grad;
  roundRectPath(c, iconX, iconY, iconS, iconS, iconS * 0.24);
  c.fill();
  // Icon glyph (white "N" for News).
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `700 ${Math.round(iconS * 0.55)}px system-ui, -apple-system, sans-serif`;
  c.fillText('N', iconX + iconS / 2, iconY + iconS * 0.54);

  // Tiny photo THUMBNAIL on the right.
  const thumbS = cardH - 2 * ipad;
  const thumbX = cardX + cardW - ipad - thumbS;
  const thumbY = cardY + ipad;
  const thumbR = thumbS * 0.16;
  c.save();
  roundRectPath(c, thumbX, thumbY, thumbS, thumbS, thumbR);
  c.clip();
  c.fillStyle = '#000';
  c.fillRect(thumbX, thumbY, thumbS, thumbS);
  drawPhotoCover(c, img, thumbX, thumbY, thumbS, thumbS);
  c.restore();

  // Title (bold) + one truncated body line, between icon and thumbnail.
  const textX = iconX + iconS + ipad;
  const textRight = thumbX - ipad;
  const textW = textRight - textX;
  c.textAlign = 'left';

  c.textBaseline = 'alphabetic';
  c.fillStyle = '#101216';
  c.font = `700 ${Math.round(cardH * 0.20)}px system-ui, -apple-system, sans-serif`;
  c.fillText(
    truncateToWidth(c, m.pushTitle || 'NEWS · Eilmeldung', textW),
    textX,
    cardY + cardH * 0.42
  );
  // "now" timestamp top-right of the text block.
  c.fillStyle = '#9aa0ab';
  c.font = `400 ${Math.round(cardH * 0.15)}px system-ui, -apple-system, sans-serif`;
  c.textAlign = 'right';
  c.fillText('jetzt', textRight, cardY + cardH * 0.30);
  c.textAlign = 'left';

  c.fillStyle = '#3a3f47';
  c.font = `400 ${Math.round(cardH * 0.165)}px system-ui, -apple-system, sans-serif`;
  c.fillText(
    truncateToWidth(c, m.pushBody || 'Merz überreicht Trump beim G7-Gipfel ein Trikot mit der …', textW),
    textX,
    cardY + cardH * 0.70
  );
}

/* ============================================================
 * Canvas2D helpers.
 * ============================================================ */

function roundRectPath(c, x, y, w, h, r) {
  r = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  c.beginPath();
  if (typeof c.roundRect === 'function') {
    c.roundRect(x, y, w, h, r);
    return;
  }
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

function withShadow(c, fn) {
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.55)';
  c.shadowBlur = 8;
  c.shadowOffsetX = 0;
  c.shadowOffsetY = 1;
  fn();
  c.restore();
}

function truncateToWidth(c, text, maxW) {
  if (c.measureText(text).width <= maxW) return text;
  const ell = '…';
  let s = text;
  while (s.length > 1 && c.measureText(s + ell).width > maxW) {
    s = s.slice(0, -1);
  }
  return s + ell;
}

function wrapText(c, text, x, y, maxW, lineH, maxLines) {
  const words = text.split(' ');
  let line = '';
  let lines = 0;
  for (let i = 0; i < words.length; i++) {
    const test = line ? line + ' ' + words[i] : words[i];
    if (c.measureText(test).width > maxW && line) {
      // commit current line
      if (lines === maxLines - 1) {
        c.fillText(truncateToWidth(c, test, maxW), x, y + lines * lineH);
        return;
      }
      c.fillText(line, x, y + lines * lineH);
      line = words[i];
      lines++;
      if (lines >= maxLines) return;
    } else {
      line = test;
    }
  }
  if (line && lines < maxLines) c.fillText(line, x, y + lines * lineH);
}

/* --- Simple flat glyphs for the feed action row --- */

function drawHeartGlyph(c, cx, cy, s, color) {
  c.save();
  c.fillStyle = color;
  c.beginPath();
  const top = cy - s * 0.15;
  c.moveTo(cx, cy + s * 0.45);
  c.bezierCurveTo(cx - s * 0.9, cy - s * 0.35, cx - s * 0.45, top - s * 0.55, cx, cy - s * 0.05);
  c.bezierCurveTo(cx + s * 0.45, top - s * 0.55, cx + s * 0.9, cy - s * 0.35, cx, cy + s * 0.45);
  c.closePath();
  c.fill();
  c.restore();
}

function drawCommentGlyph(c, cx, cy, s, color) {
  c.save();
  c.strokeStyle = color;
  c.lineWidth = Math.max(1.5, s * 0.12);
  roundRectPath(c, cx - s * 0.7, cy - s * 0.55, s * 1.4, s * 0.95, s * 0.25);
  c.stroke();
  // little tail
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(cx - s * 0.35, cy + s * 0.4);
  c.lineTo(cx - s * 0.6, cy + s * 0.75);
  c.lineTo(cx - s * 0.1, cy + s * 0.4);
  c.closePath();
  c.fill();
  c.restore();
}

function drawShareGlyph(c, cx, cy, s, color) {
  c.save();
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = Math.max(1.5, s * 0.12);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // arrow
  c.beginPath();
  c.moveTo(cx - s * 0.7, cy + s * 0.6);
  c.lineTo(cx + s * 0.7, cy - s * 0.6);
  c.stroke();
  c.beginPath();
  c.moveTo(cx + s * 0.7, cy - s * 0.6);
  c.lineTo(cx + s * 0.25, cy - s * 0.6);
  c.moveTo(cx + s * 0.7, cy - s * 0.6);
  c.lineTo(cx + s * 0.7, cy - s * 0.15);
  c.stroke();
  c.restore();
}
