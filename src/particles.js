import * as THREE from 'three';
import { SCENE_CONFIG } from './config.js';
import { createGlowTexture } from './textures.js';

const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uMorph;
  uniform float uPixelRatio;
  uniform float uFocusDim;

  attribute vec3 aTreePos;
  attribute vec3 aOrbitPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aDelay;
  attribute float aRingTilt;

  varying vec3 vColor;
  varying float vAlpha;

  mat3 rotateY(float angle) {
    float c = cos(angle);
    float s = sin(angle);
    return mat3(
      c, 0.0, s,
      0.0, 1.0, 0.0,
     -s, 0.0, c
    );
  }

  void main() {
    // Staggered cubic ease-in-out so top/outer particles flow like silk
    float localT = clamp((uMorph - aDelay * 0.38) / 0.62, 0.0, 1.0);
    float eased = localT * localT * (3.0 - 2.0 * localT);

    // Subtle breathing in tree form, orbital drift in galaxy form
    vec3 treeP = aTreePos;
    treeP.y += sin(uTime * 1.4 + aPhase) * 0.08;

    vec3 orbitP = aOrbitPos;
    orbitP = rotateY(uTime * (0.12 + aRingTilt * 0.06)) * orbitP;
    orbitP.y += cos(uTime * 0.9 + aPhase) * 0.16;

    vec3 finalPos = mix(treeP, orbitP, eased);

    // Gentle swirl arc during transition
    float swirl = sin(eased * 3.14159265) * 1.4;
    finalPos = rotateY(swirl * (0.4 + aDelay * 0.6)) * finalPos;

    vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.72 + 0.38 * sin(uTime * 2.8 + aPhase * 3.1);
    gl_PointSize = aSize * uPixelRatio * twinkle * (18.0 / max(1.0, -mvPosition.z));

    vColor = aColor * (1.0 + 0.35 * twinkle) * uFocusDim;
    vAlpha = (0.58 + 0.42 * twinkle) * uFocusDim;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uTexture;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec4 tex = texture2D(uTexture, gl_PointCoord);
    if (tex.a < 0.02) discard;
    gl_FragColor = vec4(vColor * tex.rgb, tex.a * vAlpha);
  }
`;

/**
 * Builds the morphing 3D Christmas Tree <-> Star-Trail Galaxy particle system
 * plus a faceted glowing topper star and ambient snowfall stardust.
 */
export function createParticleSystem(theme) {
  const group = new THREE.Group();
  const count = SCENE_CONFIG.particleCount;
  const H = SCENE_CONFIG.treeHeight;
  const R = SCENE_CONFIG.treeRadius;

  const treePositions = new Float32Array(count * 3);
  const orbitPositions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const delays = new Float32Array(count);
  const ringTilts = new Float32Array(count);

  const cPrimary = new THREE.Color(theme.primaryColor);
  const cSecondary = new THREE.Color(theme.secondaryColor);
  const cAccent = new THREE.Color(theme.accentColor);

  // 3 intersecting tilted elliptical star-trail planes for galaxy mode
  const ringConfigs = [
    { rx: 11.5, rz: 9.2, tiltX: 0.38, tiltZ: 0.22 },
    { rx: 14.5, rz: 11.4, tiltX: -0.44, tiltZ: -0.28 },
    { rx: 8.6, rz: 7.4, tiltX: 0.16, tiltZ: -0.42 },
  ];

  const tmpVec = new THREE.Vector3();
  const tmpEuler = new THREE.Euler();

  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    const isSpiralRibbon = i < count * 0.28;

    // 1) Tree Cone + Wrapping Light Ribbon
    let yNorm;
    let angle;
    let radius;

    if (isSpiralRibbon) {
      yNorm = i / (count * 0.28);
      angle = yNorm * Math.PI * 16.0 + (Math.random() - 0.5) * 0.22;
      radius = R * (1.0 - yNorm * 0.96) + 0.18 + (Math.random() - 0.5) * 0.18;
      sizes[i] = 1.8 + Math.random() * 1.9;
    } else {
      // Bias slightly denser toward lower/mid branches
      yNorm = 1.0 - Math.pow(Math.random(), 0.72);
      const layerMod = 0.84 + 0.16 * Math.sin(yNorm * Math.PI * 10.0);
      const fillRatio = 0.35 + 0.65 * Math.sqrt(Math.random());
      radius = R * (1.0 - yNorm * 0.95) * layerMod * fillRatio;
      angle = Math.random() * Math.PI * 2.0;
      sizes[i] = 1.1 + Math.random() * 1.65;
    }

    treePositions[i3] = Math.cos(angle) * radius;
    treePositions[i3 + 1] = yNorm * H - H * 0.48;
    treePositions[i3 + 2] = Math.sin(angle) * radius;

    // 2) Star-Trail Galaxy Orbit Positions
    const ringIdx = i % ringConfigs.length;
    const rc = ringConfigs[ringIdx];
    const orbitAngle = (i / count) * Math.PI * 24.0 + Math.random() * 0.35;
    const radialJitter = (Math.random() - 0.5) * 2.4;
    const verticalSpread = (Math.random() - 0.5) * 0.95;

    tmpVec.set(
      Math.cos(orbitAngle) * (rc.rx + radialJitter),
      verticalSpread,
      Math.sin(orbitAngle) * (rc.rz + radialJitter)
    );
    tmpEuler.set(rc.tiltX, 0, rc.tiltZ);
    tmpVec.applyEuler(tmpEuler);

    // 12% of particles float freely as cosmic dust
    if (i % 8 === 0) {
      tmpVec.multiplyScalar(1.15 + Math.random() * 0.45);
      tmpVec.y += (Math.random() - 0.5) * 7.0;
    }

    orbitPositions[i3] = tmpVec.x;
    orbitPositions[i3 + 1] = tmpVec.y;
    orbitPositions[i3 + 2] = tmpVec.z;

    // Color mix (HDR intensity > 1.0 on highlights triggers UnrealBloomPass)
    const mixRand = Math.random();
    const col = new THREE.Color();
    if (isSpiralRibbon) {
      col.copy(cSecondary).multiplyScalar(1.35);
    } else if (mixRand < 0.65) {
      col.copy(cPrimary).lerp(cSecondary, Math.random() * 0.4).multiplyScalar(1.1);
    } else {
      col.copy(cAccent).multiplyScalar(1.05);
    }

    colors[i3] = col.r;
    colors[i3 + 1] = col.g;
    colors[i3 + 2] = col.b;

    phases[i] = Math.random() * Math.PI * 2.0;
    // Top particles unfold first (1 - yNorm)
    delays[i] = 1.0 - yNorm;
    ringTilts[i] = ringIdx - 1;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(treePositions.slice(), 3));
  geometry.setAttribute('aTreePos', new THREE.BufferAttribute(treePositions, 3));
  geometry.setAttribute('aOrbitPos', new THREE.BufferAttribute(orbitPositions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aDelay', new THREE.BufferAttribute(delays, 1));
  geometry.setAttribute('aRingTilt', new THREE.BufferAttribute(ringTilts, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMorph: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio, 1.5) },
      uFocusDim: { value: 1.0 },
      uTexture: { value: createGlowTexture() },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  group.add(points);

  // Tree Topper Geometric Star
  const starGeo = new THREE.OctahedronGeometry(0.72, 0);
  const starMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(theme.starColor).multiplyScalar(1.8),
    wireframe: false,
    transparent: true,
    opacity: 0.95,
  });
  const topperStar = new THREE.Mesh(starGeo, starMat);
  topperStar.position.set(0, H * 0.54, 0);

  // Outer wireframe halo on topper star
  const haloStar = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.05, 0),
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(theme.primaryColor).multiplyScalar(1.5),
      wireframe: true,
      transparent: true,
      opacity: 0.65,
    })
  );
  topperStar.add(haloStar);
  group.add(topperStar);

  // Deep Background Ambient Stardust
  const ambientCount = SCENE_CONFIG.ambientStarCount;
  const ambientPos = new Float32Array(ambientCount * 3);
  for (let i = 0; i < ambientCount; i++) {
    ambientPos[i * 3] = (Math.random() - 0.5) * 70;
    ambientPos[i * 3 + 1] = (Math.random() - 0.5) * 45;
    ambientPos[i * 3 + 2] = (Math.random() - 0.5) * 70;
  }
  const ambientGeo = new THREE.BufferGeometry();
  ambientGeo.setAttribute('position', new THREE.BufferAttribute(ambientPos, 3));
  const ambientMat = new THREE.PointsMaterial({
    size: 0.14,
    map: material.uniforms.uTexture.value,
    color: 0xd9e4ff,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ambientStars = new THREE.Points(ambientGeo, ambientMat);
  group.add(ambientStars);

  return {
    group,
    update(time, morph, focusDim) {
      material.uniforms.uTime.value = time;
      material.uniforms.uMorph.value = morph;
      material.uniforms.uFocusDim.value = focusDim;

      topperStar.rotation.y = time * 0.85;
      topperStar.rotation.z = Math.sin(time * 0.7) * 0.15;
      // Gently lift & fade topper star into cosmos during Galaxy mode
      topperStar.position.y = THREE.MathUtils.lerp(H * 0.54, H * 0.75, morph);
      const starScale = THREE.MathUtils.lerp(1.0, 0.35, morph) * (1.0 + 0.08 * Math.sin(time * 3.0));
      topperStar.scale.setScalar(starScale);
      starMat.opacity = THREE.MathUtils.lerp(0.95, 0.25, morph) * focusDim;

      ambientStars.rotation.y = time * 0.015;
    },
    applyTheme(nextTheme) {
      const nextPrimary = new THREE.Color(nextTheme.primaryColor);
      const nextSecondary = new THREE.Color(nextTheme.secondaryColor);
      const nextAccent = new THREE.Color(nextTheme.accentColor);
      const attr = geometry.getAttribute('aColor');
      for (let i = 0; i < count; i++) {
        const isRibbon = i < count * 0.28;
        const c = new THREE.Color();
        if (isRibbon) {
          c.copy(nextSecondary).multiplyScalar(1.35);
        } else if (i % 3 !== 0) {
          c.copy(nextPrimary).lerp(nextSecondary, 0.25).multiplyScalar(1.1);
        } else {
          c.copy(nextAccent).multiplyScalar(1.05);
        }
        attr.setXYZ(i, c.r, c.g, c.b);
      }
      attr.needsUpdate = true;
      starMat.color.set(nextTheme.starColor).multiplyScalar(1.8);
    },
  };
}
