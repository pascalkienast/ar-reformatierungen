// js/ar.js
// MindARThree engine + state machine for the WebAR "Schrumpf-Reise".
// Builds a single floating plane above marker index 0, textured by a
// procedurally drawn composite canvas (buildCompositeCanvas). Two modes:
//   - 'journey'  : tap-through Schrumpf-Reise walking JOURNEY[0..4]
//   - 'explorer' : free combine via external setComposite() calls
//
// Loader pinned per spec section 0.1 (three@0.160.0 + mind-ar@1.2.5).
// THREE is imported ONLY here (and not in ui.js). MindARThree usage shape
// follows spec 0.2.

import * as THREE from 'three';
import { MindARThree } from 'mindar-image-three';

import { buildCompositeCanvas } from './renderers.js';
import { JOURNEY, DEVICES, CONTEXTS, getDevice, getContext } from './data.js';

// --- Plane base size in MindAR world units (spec 3.3) ---
// Basis-Weltbreite der Plane. Skaliert ALLE Geräte gleichmäßig (poster..watch),
// der relative Schrumpf-Verlauf bleibt. Größer = aus mehr Abstand sichtbar.
const BASE_WIDTH = 1.5;

// Float height of the plane above the marker, along the marker normal (+Z).
const HOVER = 0.55;

// --- Single active session singleton ---
let session = null;

/**
 * Build (or rebuild) the composite canvas for the given ids, swap the plane
 * texture, re-apply the plane scale, and fire onState.
 * No-op if there is no active session.
 */
function rebuild(deviceId, contextId) {
  const s = session;
  if (!s) return;

  s.currentDeviceId = deviceId;
  s.currentContextId = contextId;

  const device = getDevice(deviceId);
  const context = getContext(contextId);

  // renderers.buildCompositeCanvas never throws and tolerates a null/incomplete
  // photoImage (draws a "Bild fehlt" placeholder). device/context come straight
  // from our data tables, so they are defined here.
  const c = buildCompositeCanvas(s.photoImage, device, context);

  // --- Swap texture (dispose the old one to avoid GPU leaks) ---
  if (s.texture) {
    s.texture.dispose();
    s.texture = null;
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  s.texture = texture;

  s.material.map = texture;
  s.material.needsUpdate = true;

  // --- Plane math (spec 3.3): scale the unit PlaneGeometry ---
  const canvasAspect = c.width / c.height;
  // device may be undefined only for a bad id; guard defensively.
  const relScale = device && typeof device.relScale === 'number' ? device.relScale : 1.0;
  const worldWidth = BASE_WIDTH * relScale;
  const worldHeight = worldWidth / canvasAspect;
  s.plane.scale.set(worldWidth, worldHeight, 1);

  fireState();
}

/**
 * Compose and fire the onState payload (spec 3.2 — EXACT fields).
 */
function fireState() {
  const s = session;
  if (!s || typeof s.onState !== 'function') return;

  const device = getDevice(s.currentDeviceId);
  const context = getContext(s.currentContextId);

  let stageIndex;
  let stageCount;
  let isLast;

  if (s.mode === 'journey') {
    const len = JOURNEY.length;
    stageIndex = s.stageIndex;
    stageCount = len;
    isLast = s.stageIndex === len - 1;
  } else {
    // explorer
    stageIndex = -1;
    stageCount = 0;
    isLast = false;
  }

  s.onState({
    mode: s.mode,
    stageIndex,
    stageCount,
    deviceId: s.currentDeviceId,
    contextId: s.currentContextId,
    deviceLabel: device ? device.label : '',
    contextLabel: context ? context.label : '',
    isLast,
    tracking: s.tracking
  });
}

/**
 * Tap handler for the Schrumpf-Reise (journey only). Advances one JOURNEY
 * stage per tap; from the last stage (smartwatch) it LOOPS back to the first
 * (the big press photo), so the Schrumpf-Reise restarts. Explorer taps do
 * nothing (handler is only attached in journey mode).
 */
function handleTap() {
  const s = session;
  if (!s || s.mode !== 'journey') return;

  const len = JOURNEY.length;
  // Advance one stage; wrap from the last stage back to the first.
  s.stageIndex = (s.stageIndex + 1) % len;
  const stage = JOURNEY[s.stageIndex];
  rebuild(stage.deviceId, stage.contextId);
}

/**
 * Start an AR session. Idempotent: stops any existing session first.
 *
 * @param {Object}        opts
 * @param {HTMLImageElement|null} opts.photoImage  loaded image or null (placeholder)
 * @param {'journey'|'explorer'} opts.mode
 * @param {string}        opts.deviceId   initial device id (explorer); ignored by journey
 * @param {string}        opts.contextId  initial context id (explorer); ignored by journey
 * @param {(state:Object)=>void} opts.onState  state callback
 * @returns {Promise<void>}
 */
export async function startAR({ photoImage, mode, deviceId, contextId, onState }) {
  // Single active singleton: restart cleanly if one already exists.
  stopAR();

  const container = document.querySelector('#ar-container');

  const mindarThree = new MindARThree({
    container,
    imageTargetSrc: 'targets.mind'
  });

  const { renderer, scene, camera } = mindarThree;
  const anchor = mindarThree.addAnchor(0);

  // --- Plane: unit geometry created ONCE, scaled per rebuild (spec 3.3) ---
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.MeshBasicMaterial({ map: null, transparent: true, side: THREE.DoubleSide });
  const plane = new THREE.Mesh(geometry, material);

  const baseY = 0;
  plane.position.set(0, 0, HOVER);
  anchor.group.add(plane);

  // --- Determine the initial composite ids per mode ---
  // journey IGNORES the passed device/context and starts at JOURNEY[0]
  // (args still accepted, no crash). explorer uses the passed ids.
  let startDeviceId;
  let startContextId;
  let stageIndex;

  if (mode === 'journey') {
    startDeviceId = JOURNEY[0].deviceId;
    startContextId = JOURNEY[0].contextId;
    stageIndex = 0;
  } else {
    // explorer (or any non-journey value falls back to explorer semantics)
    startDeviceId = deviceId;
    startContextId = contextId;
    stageIndex = -1;
  }

  const clock = new THREE.Clock();

  session = {
    mindarThree,
    renderer,
    scene,
    camera,
    anchor,
    plane,
    geometry,
    material,
    texture: null,
    clock,
    baseY,
    photoImage: photoImage || null,
    mode,
    onState,
    currentDeviceId: startDeviceId,
    currentContextId: startContextId,
    stageIndex,
    tracking: false,
    onTap: null,
    container
  };

  // --- Tracking events drive the HUD hint via onState ---
  anchor.onTargetFound = () => {
    if (!session) return;
    session.tracking = true;
    fireState();
  };
  anchor.onTargetLost = () => {
    if (!session) return;
    session.tracking = false;
    fireState();
  };

  // --- Build the initial composite (also fires the first onState) ---
  rebuild(startDeviceId, startContextId);

  // --- Tap state machine (journey only). iOS tap fires 'click'. ---
  if (mode === 'journey') {
    const onTap = handleTap;
    session.onTap = onTap;
    container.addEventListener('pointerup', onTap);
  }

  // --- Start MindAR, then drive the render loop with idle float ---
  await mindarThree.start();

  const _camQ = new THREE.Quaternion();
  const _grpQ = new THREE.Quaternion();
  const render = () => {
    if (!session) return;
    const t = clock.getElapsedTime();
    // Gentle float above the marker (along the marker normal, +Z).
    plane.position.set(0, 0, HOVER + Math.sin(t * 1.5) * 0.04);
    // Billboard: always orient the plane to face the camera, so the image
    // "schwebt über dem Marker" and stays readable from any angle.
    camera.getWorldQuaternion(_camQ);
    anchor.group.getWorldQuaternion(_grpQ);
    plane.quaternion.copy(_grpQ.invert()).multiply(_camQ);
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(render);

  // iOS Safari can settle layout / safe-area only AFTER start(); nudge MindAR to
  // recompute the camera video + renderer size against the full-size container.
  const nudgeResize = () => window.dispatchEvent(new Event('resize'));
  nudgeResize();
  setTimeout(nudgeResize, 250);
  setTimeout(nudgeResize, 800);
}

/**
 * Explorer hook: rebuild the composite for the given device/context.
 * No-op if there is no active session.
 */
export function setComposite(deviceId, contextId) {
  if (!session) return;
  rebuild(deviceId, contextId);
}

/**
 * Stop the active session and release all resources. Safe to call twice
 * (and safe to call when no session exists).
 */
export function stopAR() {
  const s = session;
  if (!s) return;

  // Null the singleton FIRST so any in-flight render() / tracking callback
  // bails out cleanly while we tear down.
  session = null;

  // Stop the render loop.
  try {
    if (s.renderer) s.renderer.setAnimationLoop(null);
  } catch (e) { /* ignore */ }

  // Remove the tap listener.
  try {
    if (s.onTap && s.container) {
      s.container.removeEventListener('pointerup', s.onTap);
    }
  } catch (e) { /* ignore */ }

  // Detach tracking callbacks.
  try {
    if (s.anchor) {
      s.anchor.onTargetFound = null;
      s.anchor.onTargetLost = null;
    }
  } catch (e) { /* ignore */ }

  // Stop MindAR (camera + processing).
  try {
    if (s.mindarThree) s.mindarThree.stop();
  } catch (e) { /* ignore */ }

  // Dispose GPU resources.
  try { if (s.texture) s.texture.dispose(); } catch (e) { /* ignore */ }
  try { if (s.material) s.material.dispose(); } catch (e) { /* ignore */ }
  try { if (s.geometry) s.geometry.dispose(); } catch (e) { /* ignore */ }

  // Detach the plane from the anchor group.
  try {
    if (s.anchor && s.anchor.group && s.plane) {
      s.anchor.group.remove(s.plane);
    }
  } catch (e) { /* ignore */ }

  // Dispose the WebGL renderer so we don't leak GL contexts across restarts.
  try { if (s.renderer) s.renderer.dispose(); } catch (e) { /* ignore */ }

  // Remove the DOM nodes MindAR injected (camera <video>, three <canvas>,
  // scanning overlay). MindAR.stop() leaves them in place, so without this the
  // previous session's last frame (e.g. the smartwatch) lingers on restart.
  try {
    if (s.container) s.container.replaceChildren();
  } catch (e) { /* ignore */ }
  try {
    document.querySelectorAll('.mindar-ui-overlay').forEach((n) => n.remove());
  } catch (e) { /* ignore */ }
}

// Silence "unused import" linters: DEVICES/CONTEXTS are part of the spec's
// ar.js import set but are reached only via getDevice/getContext at runtime.
void DEVICES;
void CONTEXTS;
