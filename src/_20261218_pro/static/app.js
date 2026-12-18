import { GestureDetector } from "./gestures.js";
import { EXPRESSION_LABELS, ExpressionTracker } from "./expressions.js";

const VISION_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32";
const HAND_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const FACE_MODEL_URL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const DETECTION_MODES = {
  gesture: { label: "手勢", prompt: "請將單手放入畫面中。" },
  expression: { label: "表情", prompt: "請將臉部放入畫面中。" },
};
const COMMAND_LABELS = {
  first: "食指手勢 · 第一張",
  previous: "向左揮動 · 上一張",
  next: "向右揮動 · 下一張",
  last: "小指手勢 · 最後一張",
  flip: "OK 手勢 · 上下翻轉",
};

const slideImage = document.querySelector("#slide-image");
const slideCaption = document.querySelector("#slide-caption");
const slideCount = document.querySelector("#slide-count");
const galleryMessage = document.querySelector("#gallery-message");
const playback = [...document.querySelectorAll("[data-slide]")];
let slides = [];
let slideIndex = 0;

function showSlide() {
  const slide = slides[slideIndex];
  const digits = Math.max(2, String(slides.length).length);
  const position = String(slideIndex + 1).padStart(digits, "0");
  slideCount.textContent = `${position} / ${String(slides.length).padStart(digits, "0")}`;

  galleryMessage.hidden = true;
  slideImage.alt = slide.title;
  slideImage.removeAttribute("data-flipped");
  slideImage.hidden = false;
  slideCaption.textContent = slide.title;
  slideCaption.hidden = false;
  slideImage.src = slide.url;

  for (const button of playback) {
    const command = button.dataset.slide;
    button.disabled = slides.length === 1
      || (command === "first" && slideIndex === 0)
      || (command === "last" && slideIndex === slides.length - 1);
  }
}

function navigate(command) {
  const count = slides.length;
  if (count < 2) return;

  const destinations = {
    first: 0,
    previous: (slideIndex + count - 1) % count,
    next: (slideIndex + 1) % count,
    last: count - 1,
  };
  const target = destinations[command];
  if (target === undefined || target === slideIndex) return;
  slideIndex = target;
  showSlide();
}

for (const button of playback) {
  button.addEventListener("click", () => navigate(button.dataset.slide));
}

slideImage.addEventListener("error", () => {
  slideImage.hidden = true;
  slideCaption.hidden = true;
  galleryMessage.textContent = "這張圖片無法顯示";
  galleryMessage.hidden = false;
});

async function loadSlides() {
  try {
    const response = await fetch("/api/slides", { cache: "no-cache" });
    if (!response.ok) throw new Error(`Slide list request failed (${response.status})`);
    slides = await response.json();
    if (slides.length) showSlide();
    else galleryMessage.textContent = "目前沒有可播放的圖片";
  } catch (error) {
    galleryMessage.textContent = "圖片清單載入失敗，請重新整理頁面。";
    console.error(error);
  }
}

const cameraStage = document.querySelector(".camera-stage");
const video = document.querySelector("#camera");
const overlay = document.querySelector("#landmarks");
const drawing = overlay.getContext("2d");
const cameraStatus = document.querySelector("#camera-status");
const cameraMessage = document.querySelector("#camera-message");
const cameraPlaceholder = document.querySelector("#camera-placeholder");
const cameraToggle = document.querySelector("#camera-toggle");
const toggleLabel = document.querySelector("#camera-toggle-label");
const toggleIcon = document.querySelector("#camera-toggle-icon");
const cameraFooter = document.querySelector(".camera-footer");
const detectionStatus = document.querySelector("#detection-status");
const modeButtons = [...document.querySelectorAll("[data-mode]")];
const expressionOptions = document.querySelector("#expression-options");
const expressionButtons = [...expressionOptions.querySelectorAll("[data-expression]")];
const gestures = new GestureDetector();
let detectionMode = "gesture";
let selectedExpression = "all";
let cameraSession = null;
let visionPromise = null;
let handModelPromise = null;
let faceModelPromise = null;

function setCameraStatus(state, label) {
  cameraStatus.dataset.state = state;
  cameraStatus.textContent = label;
}

function setDetectionStatus(message, detected = false) {
  cameraFooter.dataset.detected = String(detected);
  if (detectionStatus.textContent !== message) detectionStatus.textContent = message;
}

function setToggle(label, icon) {
  toggleLabel.textContent = label;
  toggleIcon.setAttribute("href", `#icon-${icon}`);
}

function releaseStream(stream) {
  stream?.getTracks().forEach((track) => track.stop());
}

function stopCamera(errorMessage) {
  const session = cameraSession;
  cameraSession = null;
  cancelAnimationFrame(session?.frame ?? 0);
  releaseStream(session?.stream);
  slideImage.removeAttribute("data-transparent");
  video.srcObject = null;
  video.hidden = true;
  overlay.hidden = true;
  drawing.clearRect(0, 0, overlay.width, overlay.height);
  delete cameraStage.dataset.streaming;
  cameraPlaceholder.hidden = false;
  cameraMessage.textContent = errorMessage ?? "";
  cameraMessage.hidden = !errorMessage;
  setToggle("開啟攝影機", "video");
  setCameraStatus(errorMessage ? "error" : "idle", errorMessage ? "啟用失敗" : "未開啟");
  setDetectionStatus(errorMessage ? "你仍可用播放器按鈕切換圖片。" : `開啟後，${DETECTION_MODES[detectionMode].prompt}`);
  gestures.reset();
}

function loadVisionTasks() {
  visionPromise ??= (async () => {
    const { FilesetResolver, HandLandmarker, FaceLandmarker } = await import(`${VISION_CDN}/vision_bundle.mjs`);
    const vision = await FilesetResolver.forVisionTasks(`${VISION_CDN}/wasm`);
    return { vision, HandLandmarker, FaceLandmarker };
  })().catch((error) => {
    visionPromise = null;
    throw error;
  });
  return visionPromise;
}

function loadHandModel() {
  handModelPromise ??= (async () => {
    const { vision, HandLandmarker } = await loadVisionTasks();
    const model = await HandLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: "CPU" },
      runningMode: "VIDEO",
      numHands: 1,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.55,
      minTrackingConfidence: 0.55,
    });
    return { model, connections: HandLandmarker.HAND_CONNECTIONS };
  })().catch((error) => {
    handModelPromise = null;
    throw error;
  });
  return handModelPromise;
}

function loadFaceModel() {
  faceModelPromise ??= (async () => {
    const { vision, FaceLandmarker } = await loadVisionTasks();
    return FaceLandmarker.createFromOptions(vision, {
      baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: "CPU" },
      runningMode: "VIDEO",
      numFaces: 1,
      outputFaceBlendshapes: true,
    });
  })().catch((error) => {
    faceModelPromise = null;
    throw error;
  });
  return faceModelPromise;
}

function cameraError(error) {
  switch (error.name) {
    case "NotAllowedError": return "請在瀏覽器的網站設定中允許使用攝影機。";
    case "NotFoundError": return "找不到攝影機，請確認裝置已連接。";
    case "NotReadableError":
    case "AbortError": return "攝影機無法讀取，請檢查是否被其他程式占用。";
    default: return "無法啟用攝影機，請檢查裝置後重試。";
  }
}

async function startCamera() {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    stopCamera("請用支援攝影機的瀏覽器，以 HTTPS 或 localhost 開啟。");
    return;
  }

  const session = { frame: 0, stream: null, playing: false, detection: null };
  cameraSession = session;
  setToggle("取消", "stop");
  setCameraStatus("loading", "等待授權");
  cameraMessage.textContent = "請允許瀏覽器使用攝影機";
  cameraMessage.hidden = false;
  setDetectionStatus("等待攝影機啟用…");

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    if (cameraSession !== session) {
      releaseStream(stream);
      return;
    }

    session.stream = stream;
    stream.getVideoTracks()[0].addEventListener("ended", () => {
      if (cameraSession === session) stopCamera("攝影機已中斷，請重新開啟。");
    }, { once: true });
    video.srcObject = stream;
    video.hidden = false;
    cameraPlaceholder.hidden = true;
    cameraStage.dataset.streaming = "true";
    setToggle("關閉攝影機", "stop");
    await video.play();
    if (cameraSession !== session) return;
    session.playing = true;
    void startDetection(session);
  } catch (error) {
    if (cameraSession !== session) return;
    console.error(error);
    stopCamera(cameraError(error));
  }
}

function isCurrentDetection(session, detection) {
  return cameraSession === session && session.detection === detection;
}

async function startDetection(session) {
  cancelAnimationFrame(session.frame);
  const detection = { mode: detectionMode };
  session.detection = detection;
  const { label, prompt } = DETECTION_MODES[detection.mode];
  const isExpression = detection.mode === "expression";

  gestures.reset();
  slideImage.removeAttribute("data-transparent");
  overlay.hidden = true;
  drawing.clearRect(0, 0, overlay.width, overlay.height);
  setCameraStatus("loading", "載入模型中");
  setDetectionStatus(`正在準備${label}辨識…`);

  try {
    const detector = await (isExpression ? loadFaceModel() : loadHandModel());
    if (!isCurrentDetection(session, detection)) return;

    const processFrame = isExpression
      ? expressionFrameProcessor(detector)
      : gestureFrameProcessor(detector);
    overlay.hidden = false;
    setCameraStatus("active", "偵測中");
    setDetectionStatus(prompt);
    detectFrames(session, detection, processFrame, isExpression ? 110 : 40);
  } catch (error) {
    if (!isCurrentDetection(session, detection)) return;
    console.error(error);
    stopCamera(`${label}模型載入失敗，請確認網路連線後重試。`);
  }
}

function prepareOverlay() {
  if (overlay.width !== video.videoWidth || overlay.height !== video.videoHeight) {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }
  drawing.clearRect(0, 0, overlay.width, overlay.height);
}

function drawHand(points, connections) {
  prepareOverlay();
  const { width, height } = overlay;
  if (!points) return;

  drawing.strokeStyle = "#b9f3b1";
  drawing.fillStyle = "#e5ffdf";
  drawing.lineWidth = Math.max(2, width / 280);
  drawing.beginPath();
  for (const { start, end } of connections) {
    drawing.moveTo(points[start].x * width, points[start].y * height);
    drawing.lineTo(points[end].x * width, points[end].y * height);
  }
  drawing.stroke();

  for (const point of points) {
    drawing.beginPath();
    drawing.arc(point.x * width, point.y * height, Math.max(2.5, width / 210), 0, Math.PI * 2);
    drawing.fill();
  }
}

function drawFace(points) {
  prepareOverlay();
  if (!points) return;

  let left = 1;
  let right = 0;
  let top = 1;
  let bottom = 0;
  for (const { x, y } of points) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  drawing.strokeStyle = "#b9f3b1";
  drawing.lineWidth = Math.max(2, overlay.width / 240);
  drawing.strokeRect(
    left * overlay.width,
    top * overlay.height,
    (right - left) * overlay.width,
    (bottom - top) * overlay.height,
  );
}

function gestureFrameProcessor({ model, connections }) {
  let hadHand = false;
  let hadFist = false;
  return (now) => {
    const result = model.detectForVideo(video, now);
    const points = result.landmarks[0];
    drawHand(points, connections);

    const command = gestures.update(points, result.worldLandmarks[0], now, video.videoHeight / video.videoWidth);
    const hasHand = Boolean(points);
    const hasFist = gestures.fistHeld;
    if (hasFist !== hadFist) slideImage.toggleAttribute("data-transparent", hasFist);
    if (hasHand !== hadHand || hasFist !== hadFist) {
      let message = DETECTION_MODES.gesture.prompt;
      if (hasHand) message = hasFist ? "握拳 · 圖片半透明" : "已偵測到手部。";
      setDetectionStatus(message, hasHand);
    }
    hadHand = hasHand;
    hadFist = hasFist;

    if (command === "flip") {
      if (!slideImage.hidden) {
        slideImage.toggleAttribute("data-flipped");
        setDetectionStatus(COMMAND_LABELS.flip, true);
      }
    } else if (command) {
      navigate(command);
      setDetectionStatus(COMMAND_LABELS[command], true);
    }
  };
}

function expressionFrameProcessor(model) {
  const tracker = new ExpressionTracker();

  return (now) => {
    const result = model.detectForVideo(video, now);
    const points = result.faceLandmarks[0];
    const expression = tracker.update(result, now, video.videoHeight / video.videoWidth);
    drawFace(points);

    const matches = expression && (selectedExpression === "all" || selectedExpression === expression);
    let message = DETECTION_MODES.expression.prompt;
    if (matches) {
      message = `表情 · ${EXPRESSION_LABELS[expression]}`;
    } else if (points) {
      message = selectedExpression === "all"
        ? "未偵測到明顯的指定表情。"
        : `未偵測到${EXPRESSION_LABELS[selectedExpression]}的表情。`;
    }
    setDetectionStatus(message, Boolean(points));
  };
}

function detectFrames(session, detection, processFrame, interval) {
  let lastVideoTime = -1;
  let lastInference = -Infinity;

  function detect(now) {
    if (!isCurrentDetection(session, detection)) return;

    if (video.readyState >= 2 && video.currentTime !== lastVideoTime && now - lastInference >= interval) {
      lastVideoTime = video.currentTime;
      lastInference = now;
      try {
        processFrame(now);
      } catch (error) {
        if (!isCurrentDetection(session, detection)) return;
        console.error(error);
        stopCamera("即時偵測已中斷，請重新開啟攝影機。");
        return;
      }
    }
    if (isCurrentDetection(session, detection)) session.frame = requestAnimationFrame(detect);
  }

  session.frame = requestAnimationFrame(detect);
}

for (const button of modeButtons) {
  button.addEventListener("click", () => {
    const mode = button.dataset.mode;
    if (mode === detectionMode) return;
    detectionMode = mode;
    expressionOptions.hidden = mode !== "expression";
    for (const option of modeButtons) {
      option.setAttribute("aria-pressed", String(option === button));
    }

    if (cameraSession?.playing) void startDetection(cameraSession);
    else if (!cameraSession) setDetectionStatus(`開啟後，${DETECTION_MODES[mode].prompt}`);
  });
}

for (const button of expressionButtons) {
  button.addEventListener("click", () => {
    selectedExpression = button.dataset.expression;
    for (const option of expressionButtons) {
      option.setAttribute("aria-pressed", String(option === button));
    }
  });
}

cameraToggle.addEventListener("click", () => {
  if (cameraSession) stopCamera();
  else void startCamera();
});
window.addEventListener("pagehide", () => {
  if (cameraSession) stopCamera();
});

void loadSlides();
