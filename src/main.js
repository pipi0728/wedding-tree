import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

import { DEFAULT_PHOTOS, SCENE_CONFIG, THEMES } from './config.js';
import { createParticleSystem } from './particles.js';
import { createStarTrails } from './starTrails.js';
import { createPhotoGallery } from './photos.js';
import { createGestureController } from './gestures.js';
import { createAudioPlayer } from './audio.js';

const container = document.getElementById('canvas-container');
const hudLayer = document.getElementById('hud-layer');
const pureHint = document.getElementById('pure-hint');
const modeLabelEl = document.getElementById('mode-label');
const gestureTextEl = document.getElementById('gesture-detected');
const webcamPip = document.getElementById('webcam-pip');
const btnCamera = document.getElementById('btn-camera');
const btnPureMode = document.getElementById('btn-pure-mode');
const dropOverlay = document.getElementById('drop-overlay');
const photoInput = document.getElementById('photo-input');
const audioInput = document.getElementById('audio-input');
const btnAudioToggle = document.getElementById('btn-audio-toggle');
const dockBtns = Array.from(document.querySelectorAll('.dock-btn[data-mode]'));
const themeChips = Array.from(document.querySelectorAll('.theme-chip'));

// 1. Core Three.js Scene & Post-Processing
let activeTheme = THEMES.champagne;

const scene = new THREE.Scene();
scene.background = new THREE.Color(activeTheme.bgHex);
scene.fog = new THREE.FogExp2(activeTheme.bgHex, 0.014);

const initialAspect = window.innerWidth / window.innerHeight;
const isPortraitStart = initialAspect < 0.85;
const camera = new THREE.PerspectiveCamera(
  isPortraitStart ? 58 : 50,
  initialAspect,
  0.1,
  160
);
camera.position.set(0, 2.0, isPortraitStart ? 31.5 : 23.5);

const pixelRatio = Math.min(window.devicePixelRatio, 1.5);
const renderer = new THREE.WebGLRenderer({
  antialias: false,
  powerPreference: 'high-performance',
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(pixelRatio);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const composer = new EffectComposer(renderer);
composer.setPixelRatio(pixelRatio);
composer.addPass(new RenderPass(scene, camera));

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
  SCENE_CONFIG.bloomStrength,
  SCENE_CONFIG.bloomRadius,
  SCENE_CONFIG.bloomThreshold
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.enablePan = false;
controls.minDistance = 9;
controls.maxDistance = 42;

// 2. Scene World Group (rotates smoothly with gesture swipe or ambient spin)
const worldGroup = new THREE.Group();
scene.add(worldGroup);

const particles = createParticleSystem(activeTheme);
const starTrails = createStarTrails(activeTheme);
const gallery = createPhotoGallery(DEFAULT_PHOTOS, activeTheme);

worldGroup.add(particles.group);
worldGroup.add(starTrails.group);
worldGroup.add(gallery.group);

// 3. Interactive State Machine ('tree' | 'galaxy' | 'focus')
let currentMode = 'tree';
let previousNonFocusMode = 'tree';
let targetMorph = 0; // 0 = tree, 1 = star-trail galaxy
let currentMorph = 0;
let currentFocusDim = 1.0;
let angularVelocity = 0.16; // gentle idle rotation

function updateModeUI(mode) {
  dockBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  const labels = {
    tree: '圣诞树模式 · 粒子聚拢与星轨环绕',
    galaxy: '星轨星河模式 · 婚纱照轨道漫游',
    focus: '特写放大模式 · 点击空白或按 1 / 2 返回',
  };
  modeLabelEl.textContent = labels[mode] || '';
}

function setMode(nextMode, ndcX = 0, ndcY = 0, fromGesture = false) {
  if (nextMode === 'tree') {
    previousNonFocusMode = 'tree';
    targetMorph = 0.0;
  } else if (nextMode === 'galaxy') {
    previousNonFocusMode = 'galaxy';
    targetMorph = 1.0;
  } else if (nextMode === 'focus') {
    if (currentMode !== 'focus') {
      gallery.pickFrontMostPhoto(camera, ndcX, ndcY);
    }
  }
  currentMode = nextMode;
  updateModeUI(nextMode);
  if (!fromGesture) {
    gestureCtrl?.resetConfirmed();
  }
}

// 4. Gesture Controller (MediaPipe)
const gestureCtrl = createGestureController({
  videoEl: document.getElementById('webcam-video'),
  canvasEl: document.getElementById('hand-canvas'),
  onGestureState(gesture, ndcX, ndcY) {
    if (gesture === 'fist') {
      gestureTextEl.textContent = '识别到：✊ 握拳 · 聚拢圣诞树';
      setMode('tree', 0, 0, true);
    } else if (gesture === 'open') {
      gestureTextEl.textContent = '识别到：🖐 张掌 · 散开星轨星河';
      setMode('galaxy', 0, 0, true);
    } else if (gesture === 'pinch') {
      gestureTextEl.textContent = '识别到：👌 捏合 · 放大婚纱照';
      setMode('focus', ndcX, ndcY, true);
    }
  },
  onSwipeVelocity(vx) {
    angularVelocity = THREE.MathUtils.clamp(angularVelocity + vx, -7.5, 7.5);
  },
  onStatus(msg) {
    gestureTextEl.textContent = msg;
  },
});

btnCamera.addEventListener('click', async () => {
  if (gestureCtrl.isRunning()) {
    gestureCtrl.stop();
    webcamPip.classList.add('hidden');
    btnCamera.classList.remove('active');
    btnCamera.innerHTML = '<span>🖐 开启手势</span>';
  } else {
    webcamPip.classList.remove('hidden');
    btnCamera.innerHTML = '<span>⏳ 启动中...</span>';
    const ok = await gestureCtrl.start();
    if (ok) {
      btnCamera.classList.add('active');
      btnCamera.innerHTML = '<span>🖐 关闭手势</span>';
    } else {
      btnCamera.innerHTML = '<span>🖐 开启手势</span>';
    }
  }
});

// 5. Photo Import (File Picker + Drag & Drop)
async function importImageFiles(fileList) {
  const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
  if (files.length === 0) return;

  const selected = files.slice(0, 24);
  modeLabelEl.textContent = `正在压缩优化 ${selected.length} 张婚纱照...`;

  const items = selected.map((file, idx) => {
    const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
    return {
      file,
      caption: cleanName.length > 24 ? `Moment #${idx + 1}` : cleanName,
    };
  });

  // Pad to at least 8 cards (textures are deduplicated automatically)
  const padded = [...items];
  while (padded.length < 8) {
    padded.push(...items.slice(0, 8 - padded.length));
  }

  await gallery.setPhotos(padded);
  modeLabelEl.textContent = `已导入 ${selected.length} 张专属婚纱照 ✨`;
}

photoInput.addEventListener('change', (e) => {
  if (e.target.files?.length) importImageFiles(e.target.files);
});

window.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropOverlay.classList.remove('hidden');
});

window.addEventListener('dragleave', (e) => {
  if (e.relatedTarget === null) {
    dropOverlay.classList.add('hidden');
  }
});

window.addEventListener('drop', (e) => {
  e.preventDefault();
  dropOverlay.classList.add('hidden');
  if (e.dataTransfer?.files?.length) {
    importImageFiles(e.dataTransfer.files);
  }
});

// 6. Audio Player
const audioPlayer = createAudioPlayer();

audioInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const playing = await audioPlayer.loadFile(file);
  btnAudioToggle.classList.remove('hidden');
  btnAudioToggle.textContent = playing ? '🔊' : '🔇';
});

btnAudioToggle.addEventListener('click', () => {
  const playing = audioPlayer.toggle();
  btnAudioToggle.textContent = playing ? '🔊' : '🔇';
});

// 7. Theme Switcher
themeChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    const key = chip.dataset.theme;
    if (!THEMES[key]) return;
    activeTheme = THEMES[key];
    themeChips.forEach((c) => c.classList.toggle('active', c === chip));

    scene.background.setHex(activeTheme.bgHex);
    scene.fog.color.setHex(activeTheme.bgHex);
    particles.applyTheme(activeTheme);
    starTrails.applyTheme(activeTheme);
    gallery.applyTheme(activeTheme);
  });
});

// 8. Click Raycaster to Focus/Unfocus Individual Photos
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let pointerDownPos = { x: 0, y: 0 };

renderer.domElement.addEventListener('pointerdown', (e) => {
  pointerDownPos = { x: e.clientX, y: e.clientY };
});

renderer.domElement.addEventListener('pointerup', (e) => {
  const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (moveDist > 6) return; // Ignore orbit drag gestures

  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  const hits = raycaster.intersectObjects(gallery.getPickableMeshes(), false);
  if (hits.length > 0) {
    const idx = hits[0].object.userData.photoIndex;
    gallery.setFocusedIndex(idx);
    setMode('focus');
  } else if (currentMode === 'focus') {
    setMode(previousNonFocusMode);
  }
});

// 9. Dock Buttons & Keyboard Shortcuts (including Pure Screen-Recording Mode)
dockBtns.forEach((btn) => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
});

document.getElementById('btn-prev-photo').addEventListener('click', () => {
  if (currentMode !== 'focus') setMode('focus');
  gallery.stepFocus(-1);
});

document.getElementById('btn-next-photo').addEventListener('click', () => {
  if (currentMode !== 'focus') setMode('focus');
  gallery.stepFocus(1);
});

function togglePureRecordingMode() {
  const hidden = hudLayer.classList.toggle('is-hidden');
  if (hidden) {
    pureHint.classList.remove('hidden');
  } else {
    pureHint.classList.add('hidden');
  }
}

btnPureMode.addEventListener('click', togglePureRecordingMode);

window.addEventListener('keydown', (e) => {
  if (document.activeElement?.isContentEditable) return;

  if (e.key === '1') setMode('tree');
  else if (e.key === '2') setMode('galaxy');
  else if (e.key === '3') setMode('focus');
  else if (e.key === 'ArrowLeft') {
    if (currentMode !== 'focus') setMode('focus');
    gallery.stepFocus(-1);
  } else if (e.key === 'ArrowRight') {
    if (currentMode !== 'focus') setMode('focus');
    gallery.stepFocus(1);
  } else if (e.key === 'h' || e.key === 'H') {
    togglePureRecordingMode();
  } else if (e.key === 'Escape' && currentMode === 'focus') {
    setMode(previousNonFocusMode);
  }
});

// 10. Resize Handling (keeps portrait mobile framing clean)
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const aspect = w / h;
  camera.aspect = aspect;
  camera.fov = aspect < 0.85 ? 58 : 50;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  bloomPass.setSize(Math.floor(w * 0.5), Math.floor(h * 0.5));
});

// 11. Main Animation Loop
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // Update camera controls first so billboard & focus positions have zero 1-frame lag
  controls.update();

  // Smooth morph & background dim interpolation
  currentMorph = THREE.MathUtils.lerp(currentMorph, targetMorph, 1 - Math.exp(-4.2 * dt));
  const targetDim = currentMode === 'focus' ? 0.34 : 1.0;
  currentFocusDim = THREE.MathUtils.lerp(currentFocusDim, targetDim, 1 - Math.exp(-5.5 * dt));

  // Smooth orbital spin with long physical inertia coasting back to gentle idle spin
  const idleSpin = currentMode === 'focus' ? 0.03 : currentMode === 'galaxy' ? 0.19 : 0.15;
  angularVelocity = THREE.MathUtils.lerp(angularVelocity, idleSpin, 1 - Math.exp(-0.9 * dt));
  worldGroup.rotation.y += angularVelocity * dt;

  particles.update(elapsed, currentMorph, currentFocusDim);
  starTrails.update(dt, currentMorph, currentFocusDim, angularVelocity);
  gallery.update(elapsed, dt, currentMorph, currentMode === 'focus', camera);

  composer.render();
}

animate();
