import * as THREE from 'three';
import { SCENE_CONFIG } from './config.js';
import { buildPolaroidCanvasTexture, loadOptimizedImage } from './textures.js';

/**
 * Manages floating 3D Polaroid wedding photo frames across Tree, Star-Trail Galaxy, and Focus states.
 * Zero-allocation update loop + texture deduplication for smooth 60fps animation.
 */
export function createPhotoGallery(initialItems, theme) {
  const group = new THREE.Group();
  const planeGeo = new THREE.PlaneGeometry(1.7, 2.02);
  const backGeo = new THREE.PlaneGeometry(1.74, 2.06);
  const backMat = new THREE.MeshBasicMaterial({
    color: 0x1a1d26,
    side: THREE.FrontSide,
  });

  let cards = [];
  let ownedTextures = [];
  let currentTheme = theme;
  let currentItems = initialItems;
  let focusedIndex = 0;
  let loadGeneration = 0;

  function computeTargets(index, total) {
    const H = SCENE_CONFIG.treeHeight;
    const R = SCENE_CONFIG.treeRadius;

    // 1) Tree ornament spiral position
    const yNorm = 0.14 + (index / Math.max(1, total)) * 0.72;
    const treeAngle = index * 2.39996; // Golden angle distribution around cone
    const treeRadius = R * (1.0 - yNorm * 0.92) + 0.88;
    const treePos = new THREE.Vector3(
      Math.cos(treeAngle) * treeRadius,
      yNorm * H - H * 0.48,
      Math.sin(treeAngle) * treeRadius
    );

    // 2) Star-Trail Galaxy orbital position along tilted ring
    const orbitAngle = (index / Math.max(1, total)) * Math.PI * 2.0;
    const rx = 10.6 + (index % 2 === 0 ? 1.2 : -0.9);
    const rz = 8.8 + (index % 2 === 0 ? 0.9 : -0.8);
    const orbitPos = new THREE.Vector3(
      Math.cos(orbitAngle) * rx,
      Math.sin(orbitAngle * 2.0) * 1.15,
      Math.sin(orbitAngle) * rz
    );
    orbitPos.applyEuler(new THREE.Euler(0.32, 0, 0.18));

    return { treePos, orbitPos, treeAngle, orbitAngle };
  }

  function clearCards() {
    for (const c of cards) {
      group.remove(c.mesh);
      c.material.dispose();
    }
    for (const tex of ownedTextures) {
      tex.dispose();
    }
    cards = [];
    ownedTextures = [];
  }

  async function setPhotos(photoItems) {
    const gen = ++loadGeneration;

    // Deduplicate identical sources (e.g. padded items or sample photos)
    const uniqueMap = new Map();
    for (const item of photoItems) {
      const key = item.file ? `${item.file.name}:${item.file.size}:${item.caption}` : `${item.url}:${item.caption}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, item);
      }
    }

    const uniqueEntries = Array.from(uniqueMap.entries());
    const textureByKey = new Map();

    // Decode & build GPU textures in small chunks of 3 so frame rate stays smooth
    for (let i = 0; i < uniqueEntries.length; i += 3) {
      if (gen !== loadGeneration) return;
      const chunk = uniqueEntries.slice(i, i + 3);
      await Promise.all(
        chunk.map(async ([key, item]) => {
          try {
            const bitmap = await loadOptimizedImage(item.file || item.url);
            if (gen !== loadGeneration) {
              bitmap.close?.();
              return;
            }
            const tex = buildPolaroidCanvasTexture(bitmap, item.caption, currentTheme.frameBorder);
            bitmap.close?.();
            textureByKey.set(key, tex);
          } catch {
            // Skip invalid/corrupt image gracefully
          }
        })
      );
      // Yield 1 animation frame between chunks
      await new Promise((r) => requestAnimationFrame(r));
    }

    if (gen !== loadGeneration) {
      for (const tex of textureByKey.values()) tex.dispose();
      return;
    }

    clearCards();
    currentItems = photoItems;
    ownedTextures = Array.from(textureByKey.values());

    const resolvedItems = photoItems
      .map((item) => {
        const key = item.file ? `${item.file.name}:${item.file.size}:${item.caption}` : `${item.url}:${item.caption}`;
        const tex = textureByKey.get(key);
        return tex ? { tex, caption: item.caption } : null;
      })
      .filter(Boolean);

    const total = resolvedItems.length;

    resolvedItems.forEach((entry, i) => {
      // Slightly dimmed tint (0.86) preserves white wedding gown highlights under UnrealBloomPass
      const mat = new THREE.MeshBasicMaterial({
        map: entry.tex,
        color: new THREE.Color(0.88, 0.88, 0.88),
        side: THREE.FrontSide,
        transparent: false,
        opacity: 1.0,
      });

      const container = new THREE.Group();
      const front = new THREE.Mesh(planeGeo, mat);
      const back = new THREE.Mesh(backGeo, backMat);
      back.rotation.y = Math.PI;
      back.position.z = -0.015;

      container.add(front);
      container.add(back);
      container.userData.photoIndex = i;
      front.userData.photoIndex = i;

      const targets = computeTargets(i, total);
      container.position.copy(targets.treePos);

      group.add(container);
      cards.push({
        mesh: container,
        frontMesh: front,
        material: mat,
        ...targets,
        hoverPhase: Math.random() * Math.PI * 2,
      });
    });

    focusedIndex = 0;
  }

  // Initialize immediately
  setPhotos(initialItems);

  // Pre-allocated scratch objects for zero-GC 60fps loop
  const tmpCamForward = new THREE.Vector3();
  const tmpFocusWorld = new THREE.Vector3();
  const tmpFocusLocal = new THREE.Vector3();
  const tmpParentQuatInv = new THREE.Quaternion();
  const tmpBillboardQuat = new THREE.Quaternion();
  const tmpTargetPos = new THREE.Vector3();
  const tmpTargetScale = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();

  return {
    group,
    setPhotos,
    getCount: () => cards.length,
    getFocusedIndex: () => focusedIndex,
    setFocusedIndex(idx) {
      if (cards.length === 0) return;
      focusedIndex = ((idx % cards.length) + cards.length) % cards.length;
    },
    stepFocus(delta) {
      this.setFocusedIndex(focusedIndex + delta);
    },
    pickFrontMostPhoto(camera, ndcX = 0, ndcY = 0) {
      if (cards.length === 0) return 0;
      let bestIdx = 0;
      let bestScore = Infinity;

      cards.forEach((card, idx) => {
        card.mesh.getWorldPosition(tmpProj);
        const distToCam = tmpProj.distanceTo(camera.position);
        tmpProj.project(camera);
        const screenDist = Math.hypot(tmpProj.x - ndcX, tmpProj.y - ndcY);
        const score = screenDist * 14.0 + distToCam * 0.25;
        if (score < bestScore) {
          bestScore = score;
          bestIdx = idx;
        }
      });
      focusedIndex = bestIdx;
      return bestIdx;
    },
    getPickableMeshes() {
      return cards.map((c) => c.frontMesh);
    },
    update(time, dt, morph, isFocusMode, camera) {
      if (cards.length === 0) return;

      // Ensure parent matrixWorld reflects current frame's worldGroup rotation
      group.updateMatrixWorld();

      const posAlpha = 1.0 - Math.exp(-7.5 * dt);
      const rotAlpha = 1.0 - Math.exp(-10.0 * dt);

      const isPortrait = camera.aspect < 0.9;
      const focusDistance = isPortrait ? 8.8 : 7.6;
      const focusScale = isPortrait
        ? Math.min(2.35, Math.max(1.55, camera.aspect * 2.55 + 0.5))
        : 2.45;

      tmpCamForward.set(0, 0, -1).applyQuaternion(camera.quaternion);
      tmpFocusWorld.copy(camera.position).addScaledVector(tmpCamForward, focusDistance);
      tmpFocusLocal.copy(tmpFocusWorld);
      group.worldToLocal(tmpFocusLocal);

      group.getWorldQuaternion(tmpParentQuatInv).invert();
      tmpBillboardQuat.copy(camera.quaternion).premultiply(tmpParentQuatInv);

      for (let idx = 0; idx < cards.length; idx++) {
        const card = cards[idx];
        const isFocused = isFocusMode && idx === focusedIndex;

        if (isFocused) {
          tmpTargetPos.copy(tmpFocusLocal);
          tmpTargetScale.setScalar(focusScale);
          card.material.opacity = THREE.MathUtils.lerp(card.material.opacity, 1.0, posAlpha);
        } else {
          tmpTargetPos.lerpVectors(card.treePos, card.orbitPos, morph);
          tmpTargetPos.y += Math.sin(time * 1.4 + card.hoverPhase) * 0.14;

          const baseScale = THREE.MathUtils.lerp(0.88, 1.32, morph);
          const dimScale = isFocusMode ? 0.72 : 1.0;
          tmpTargetScale.setScalar(baseScale * dimScale);

          const targetOpacity = isFocusMode ? 0.28 : 1.0;
          card.material.opacity = THREE.MathUtils.lerp(card.material.opacity, targetOpacity, posAlpha);
        }

        const needsBlend = card.material.opacity < 0.99;
        if (card.material.transparent !== needsBlend) {
          card.material.transparent = needsBlend;
          card.material.needsUpdate = true;
        }

        card.mesh.position.lerp(tmpTargetPos, posAlpha);
        card.mesh.scale.lerp(tmpTargetScale, posAlpha);
        card.mesh.quaternion.slerp(tmpBillboardQuat, rotAlpha);
      }
    },
    applyTheme(nextTheme) {
      currentTheme = nextTheme;
      setPhotos(currentItems);
    },
  };
}
