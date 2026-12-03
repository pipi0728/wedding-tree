import * as THREE from 'three';

const TRAIL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const TRAIL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    // 2 luminous comets chasing along each elliptical star-trail ring
    float arcPos = fract(vUv.x - uTime * uSpeed);
    float trail1 = smoothstep(0.18, 0.98, arcPos) * (1.0 - smoothstep(0.98, 1.0, arcPos));

    float arcPos2 = fract(vUv.x - uTime * uSpeed + 0.5);
    float trail2 = smoothstep(0.28, 0.98, arcPos2) * (1.0 - smoothstep(0.98, 1.0, arcPos2));

    float coreGlow = max(trail1, trail2 * 0.82);
    // Faint continuous background orbital filament
    float baseLine = 0.08;
    float alpha = (baseLine + coreGlow * 0.92) * uOpacity;

    // Cross-section falloff across tube circumference
    float edgeFade = sin(vUv.y * 3.14159265);
    alpha *= pow(max(0.0, edgeFade), 0.7);

    vec3 col = uColor * (1.0 + coreGlow * 1.45);
    gl_FragColor = vec4(col, alpha);
  }
`;

/**
 * Creates 3 glowing, long-exposure style elliptical star-trail rings that wrap the tree
 * and expand outward into intersecting celestial orbits in Galaxy mode.
 */
export function createStarTrails(theme) {
  const group = new THREE.Group();
  const trails = [];

  const configs = [
    {
      treeScale: 0.72,
      galaxyScale: 1.32,
      rx: 8.8,
      rz: 7.4,
      tiltX: 0.38,
      tiltZ: 0.22,
      speed: 0.14,
      radius: 0.048,
    },
    {
      treeScale: 0.85,
      galaxyScale: 1.52,
      rx: 9.6,
      rz: 8.1,
      tiltX: -0.44,
      tiltZ: -0.28,
      speed: -0.11,
      radius: 0.042,
    },
    {
      treeScale: 0.58,
      galaxyScale: 1.08,
      rx: 8.2,
      rz: 7.0,
      tiltX: 0.16,
      tiltZ: -0.42,
      speed: 0.18,
      radius: 0.036,
    },
  ];

  const baseColor = new THREE.Color(theme.trailColor);

  for (const cfg of configs) {
    const pts = [];
    const segments = 160;
    for (let i = 0; i <= segments; i++) {
      const t = (i / segments) * Math.PI * 2;
      pts.push(new THREE.Vector3(Math.cos(t) * cfg.rx, 0, Math.sin(t) * cfg.rz));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const geo = new THREE.TubeGeometry(curve, 180, cfg.radius, 8, true);

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: 1.0 },
        uOpacity: { value: 0.65 },
        uColor: { value: baseColor.clone() },
      },
      vertexShader: TRAIL_VERT,
      fragmentShader: TRAIL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.set(cfg.tiltX, 0, cfg.tiltZ);
    group.add(mesh);

    trails.push({ mesh, mat, cfg, phase: 0 });
  }

  return {
    group,
    update(dt, morph, focusDim, spinVelocity = 0.16) {
      const spinFactor = 1.0 + Math.min(Math.abs(spinVelocity) * 0.85, 4.5);
      for (const item of trails) {
        const { mesh, mat, cfg } = item;
        item.phase += dt * cfg.speed * spinFactor;
        mat.uniforms.uTime.value = item.phase;
        const scale = THREE.MathUtils.lerp(cfg.treeScale, cfg.galaxyScale, morph);
        mesh.scale.setScalar(scale);
        mesh.rotation.y += dt * cfg.speed * 0.45 * spinFactor;
        // Stronger presence in galaxy mode, delicate halo in tree mode
        mat.uniforms.uOpacity.value = THREE.MathUtils.lerp(0.45, 0.92, morph) * focusDim;
      }
    },
    applyTheme(nextTheme) {
      const nextColor = new THREE.Color(nextTheme.trailColor);
      for (const item of trails) {
        item.mat.uniforms.uColor.value.copy(nextColor);
      }
    },
  };
}
