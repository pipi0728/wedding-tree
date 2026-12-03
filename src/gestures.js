import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

/**
 * MediaPipe Hands controller with temporal debouncing & EMA smoothing
 * so screen-recording transitions stay buttery smooth without jitter.
 */
export function createGestureController({ videoEl, canvasEl, onGestureState, onSwipeVelocity, onStatus }) {
  const ctx = canvasEl.getContext('2d');
  let landmarker = null;
  let stream = null;
  let running = false;
  let rafId = null;
  let lastDetectTime = 0;

  // Debounce & smoothing state
  let candidateGesture = null;
  let candidateSince = 0;
  let confirmedGesture = null;
  let lastPalmX = null;
  let smoothedVx = 0;
  let smoothedNdcX = 0;
  let smoothedNdcY = 0;

  async function initLandmarker() {
    if (landmarker) return landmarker;
    onStatus?.('正在加载本地 AI 手势模型...');

    const vision = await FilesetResolver.forVisionTasks('./mediapipe/wasm');
    const options = {
      baseOptions: {
        modelAssetPath: './mediapipe/hand_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.45,
      minHandPresenceConfidence: 0.45,
      minTrackingConfidence: 0.45,
    };

    try {
      landmarker = await HandLandmarker.createFromOptions(vision, options);
    } catch {
      // Fallback to CPU delegate for mobile browsers lacking WebGL delegate support
      options.baseOptions.delegate = 'CPU';
      landmarker = await HandLandmarker.createFromOptions(vision, options);
    }
    return landmarker;
  }

  function dist2D(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  function classifyHand(landmarks) {
    const wrist = landmarks[0];
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const middleMcp = landmarks[9];

    // Hand scale reference: wrist -> middle MCP
    const palmScale = Math.max(0.045, dist2D(middleMcp, wrist));

    // Normalized pinch distance between thumb & index fingertips
    const pinchDist = dist2D(thumbTip, indexTip) / palmScale;

    // Evaluate all 4 fingers (index=0, middle=1, ring=2, pinky=3)
    const fingerTips = [8, 12, 16, 20];
    const fingerPips = [6, 10, 14, 18];
    const fingerMcps = [5, 9, 13, 17];

    let extendedCount = 0;
    let curledCount = 0;
    let backThreeExtended = 0; // middle, ring, pinky
    let tipToPalmSum = 0;

    for (let i = 0; i < fingerTips.length; i++) {
      const tip = landmarks[fingerTips[i]];
      const pip = landmarks[fingerPips[i]];
      const mcp = landmarks[fingerMcps[i]];

      const dTipWrist = dist2D(tip, wrist);
      const dPipWrist = dist2D(pip, wrist);
      const dMcpWrist = dist2D(mcp, wrist);
      const dTipPalm = dist2D(tip, middleMcp);
      tipToPalmSum += dTipPalm / palmScale;

      const isExtended = dTipWrist > dPipWrist * 1.08 && dTipWrist > dMcpWrist * 1.15;
      // Require fingertips to clearly tuck toward palm/knuckles so sideways open waves don't misfire as fist
      const isCurled =
        (dTipWrist < dPipWrist * 1.03 && dTipPalm < palmScale * 0.82) ||
        dTipWrist < dMcpWrist * 1.12;

      if (isExtended) {
        extendedCount++;
        if (i >= 1) backThreeExtended++;
      }
      if (isCurled) {
        curledCount++;
      }
    }

    const avgTipPalmRatio = tipToPalmSum / 4;

    // 1. Check FIST first: all/most fingers tucked into palm
    if (curledCount >= 3 || (extendedCount === 0 && avgTipPalmRatio < 0.88)) {
      return 'fist';
    }

    // 2. Check PINCH (👌): thumb & index close AND at least one of middle/ring/pinky extended
    if (pinchDist < 0.48 && backThreeExtended >= 1) {
      return 'pinch';
    }

    // 3. Check OPEN PALM (🖐): 3+ fingers clearly extended
    if (extendedCount >= 3) {
      return 'open';
    }

    return null;
  }

  function drawSkeleton(landmarks, gesture) {
    const w = (canvasEl.width = videoEl.videoWidth || 320);
    const h = (canvasEl.height = videoEl.videoHeight || 240);
    ctx.clearRect(0, 0, w, h);
    if (!landmarks) return;

    const lineColor =
      gesture === 'pinch' ? '#ffe082' : gesture === 'open' ? '#58f2dc' : '#f7b267';

    ctx.strokeStyle = lineColor;
    ctx.lineWidth = 2.2;
    ctx.shadowColor = lineColor;
    ctx.shadowBlur = 8;

    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = landmarks[a];
      const pb = landmarks[b];
      ctx.beginPath();
      ctx.moveTo(pa.x * w, pa.y * h);
      ctx.lineTo(pb.x * w, pb.y * h);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    for (const pt of landmarks) {
      ctx.beginPath();
      ctx.arc(pt.x * w, pt.y * h, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop() {
    if (!running) return;

    const now = performance.now();
    // Throttle AI hand inference to ~25fps (40ms) so main WebGL loop keeps buttery 60fps
    if (now - lastDetectTime >= 40 && videoEl.readyState >= 2 && landmarker) {
      lastDetectTime = now;
      const result = landmarker.detectForVideo(videoEl, now);
      const hand = result?.landmarks?.[0];

      if (hand) {
        const rawGesture = classifyHand(hand);
        drawSkeleton(hand, rawGesture);

        // Palm center smoothed cursor in NDC (-1..1, mirrored horizontally)
        const palm = hand[9];
        const targetNdcX = (1.0 - palm.x) * 2.0 - 1.0;
        const targetNdcY = -(palm.y * 2.0 - 1.0);
        smoothedNdcX = smoothedNdcX * 0.72 + targetNdcX * 0.28;
        smoothedNdcY = smoothedNdcY * 0.72 + targetNdcY * 0.28;

        // Horizontal wave velocity -> responsive orbital spin boost
        let isWaving = false;
        if (lastPalmX !== null) {
          const dx = (1.0 - palm.x) - lastPalmX;
          if (Math.abs(dx) < 0.25) {
            smoothedVx = smoothedVx * 0.45 + dx * 0.55;
          }
          if (Math.abs(smoothedVx) > 0.005) {
            onSwipeVelocity?.(smoothedVx * 36.0);
          }
          isWaving = Math.abs(smoothedVx) > 0.011;
        }
        lastPalmX = 1.0 - palm.x;

        // Motion Gate: while actively swiping/waving, spin the star trails without triggering fist/pinch
        if (isWaving) {
          candidateGesture = null;
          onStatus?.('识别到：👋 挥手 · 星轨加速旋转');
        } else if (rawGesture && rawGesture !== candidateGesture) {
          candidateGesture = rawGesture;
          candidateSince = now;
        } else if (rawGesture && rawGesture === candidateGesture) {
          if (now - candidateSince > 160 && rawGesture !== confirmedGesture) {
            confirmedGesture = rawGesture;
            onGestureState?.(confirmedGesture, smoothedNdcX, smoothedNdcY);
          }
        } else if (!rawGesture) {
          candidateGesture = null;
        }
      } else {
        drawSkeleton(null, null);
        lastPalmX = null;
        candidateGesture = null;
        confirmedGesture = null;
        smoothedVx *= 0.85;
        onStatus?.('未检测到手部 · 请将手掌置于镜头前');
      }
    }

    rafId = requestAnimationFrame(loop);
  }

  return {
    async start() {
      if (running) return true;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 480, height: 360, facingMode: 'user' },
          audio: false,
        });
        videoEl.srcObject = stream;
        await videoEl.play();
        await initLandmarker();
        running = true;
        confirmedGesture = null;
        onStatus?.('手势追踪已开启');
        loop();
        return true;
      } catch (err) {
        console.warn('Gesture camera error:', err);
        onStatus?.('摄像头不可用，已切换为鼠标/键盘控制');
        return false;
      }
    },
    stop() {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
        stream = null;
      }
      videoEl.srcObject = null;
      ctx.clearRect(0, 0, canvasEl.width, canvasEl.height);
    },
    resetConfirmed() {
      confirmedGesture = null;
    },
    isRunning: () => running,
  };
}
