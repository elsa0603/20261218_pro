const FINGERS = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];
const PALM_POINTS = [0, 5, 9, 13, 17];
const HELD_COMMANDS = new Set(["first", "last", "flip"]);
const HOLD_MS = 300;
const RELEASE_MS = 160;
const COOLDOWN_MS = 500;
const SWIPE_WINDOW_MS = 450;
const SWIPE_REST_DISTANCE = 0.025;

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function angle(a, joint, b) {
  const length = distance(a, joint) * distance(b, joint);
  if (length === 0) return 0;

  const dot = (a.x - joint.x) * (b.x - joint.x)
    + (a.y - joint.y) * (b.y - joint.y)
    + (a.z - joint.z) * (b.z - joint.z);
  return Math.acos(Math.max(-1, Math.min(1, dot / length))) * 180 / Math.PI;
}

function fingerState(points, indices) {
  const [base, middle, upper, tip] = indices.map((index) => points[index]);
  const bend = angle(base, middle, upper);
  const reach = distance(points[0], tip) / distance(points[0], middle);

  if (bend >= 150 && angle(middle, upper, tip) >= 140 && reach >= 1.1) return "extended";
  if (bend <= 135 || reach <= 1.02) return "folded";
  return "uncertain";
}

function classifyPose(points) {
  const states = FINGERS.map((indices) => fingerState(points, indices));
  const palmLength = distance(points[0], points[9]);
  const [index, ...otherFingers] = states;
  if (
    index !== "extended"
    && distance(points[4], points[8]) <= palmLength * 0.42
    && otherFingers.filter((state) => state === "extended").length >= 2
  ) {
    return "flip";
  }
  if (states.every((state) => state === "folded")) {
    const thumbNearFingers = FINGERS.some(([base, middle]) =>
      Math.min(distance(points[4], points[base]), distance(points[4], points[middle])) <= palmLength * 0.55,
    );
    return thumbNearFingers ? "fist" : "neutral";
  }
  if (states.every((state) => state === "extended")) return "palm";
  if (states.every((state, index) => state === (index === 0 ? "extended" : "folded"))) {
    return "first";
  }
  if (states.every((state, index) => state === (index === 3 ? "extended" : "folded"))) {
    return "last";
  }
  return "neutral";
}

function mirroredPalmCenter(points, aspect) {
  let x = 0;
  let y = 0;
  for (const index of PALM_POINTS) {
    x += points[index].x;
    y += points[index].y;
  }
  return { x: 1 - x / PALM_POINTS.length, y: y * aspect / PALM_POINTS.length };
}

export class GestureDetector {
  constructor() {
    this.reset();
  }

  reset() {
    this.pose = "neutral";
    this.poseSince = 0;
    this.latchedPose = null;
    this.lastAction = -Infinity;
    this.lastFrame = -Infinity;
    this.lastFistFrame = -Infinity;
    this.fistHeld = false;
    this.clearSwipe();
  }

  clearSwipe() {
    this.samples = [];
    this.restAnchor = null;
  }

  update(landmarks, worldLandmarks, now, aspect = 1) {
    if (now - this.lastFrame > SWIPE_WINDOW_MS) {
      this.pose = "neutral";
      this.latchedPose = null;
      this.fistHeld = false;
      this.clearSwipe();
    }
    this.lastFrame = now;

    const pose = landmarks ? classifyPose(worldLandmarks ?? landmarks) : "neutral";
    if (pose !== this.pose) {
      this.pose = pose;
      this.poseSince = now;
    }

    const held = now - this.poseSince;
    if (pose === "fist") {
      this.lastFistFrame = now;
      if (held >= HOLD_MS) this.fistHeld = true;
    } else if (now - this.lastFistFrame >= RELEASE_MS) {
      this.fistHeld = false;
    }

    if (pose !== this.latchedPose && held >= RELEASE_MS) this.latchedPose = null;

    let action = null;
    if (pose === "palm") {
      action = this.updateSwipe(landmarks, now, aspect);
    } else {
      this.clearSwipe();
      if (HELD_COMMANDS.has(pose) && pose !== this.latchedPose && held >= HOLD_MS) {
        action = pose;
      }
    }

    if (!action || now - this.lastAction < COOLDOWN_MS) return null;
    if (pose === "palm") this.restAnchor = this.samples.at(-1);
    else this.latchedPose = pose;

    this.lastAction = now;
    return action;
  }

  updateSwipe(points, now, aspect) {
    const center = mirroredPalmCenter(points, aspect);
    const sample = { ...center, time: now };
    if (this.restAnchor) {
      const movement = Math.hypot(center.x - this.restAnchor.x, center.y - this.restAnchor.y);
      if (movement >= SWIPE_REST_DISTANCE) this.restAnchor = sample;
      if (now - this.restAnchor.time < RELEASE_MS) return null;
      this.clearSwipe();
    }

    this.samples = this.samples.filter((frame) => now - frame.time <= SWIPE_WINDOW_MS);
    this.samples.push(sample);

    const palmWidth = Math.hypot(points[5].x - points[17].x, (points[5].y - points[17].y) * aspect);
    const threshold = Math.max(0.12, palmWidth * 0.85);
    for (const frame of this.samples) {
      const dx = center.x - frame.x;
      const dy = center.y - frame.y;
      if (now - frame.time >= 80 && Math.abs(dx) >= threshold && Math.abs(dx) >= Math.abs(dy) * 1.4) {
        return dx < 0 ? "previous" : "next";
      }
    }
    return null;
  }
}
