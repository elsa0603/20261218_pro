const EXPRESSION_HOLD_MS = 200;

export const EXPRESSION_LABELS = {
  happy: "開心",
  sad: "難過",
  angry: "生氣",
};

const FACE_POINTS = {
  forehead: 10,
  chin: 152,
  leftMouthCorner: 61,
  rightMouthCorner: 291,
  upperLipCenter: 13,
  lowerLipCenter: 14,
};

function bothCornersDrop(points, aspect) {
  const forehead = points[FACE_POINTS.forehead];
  const chin = points[FACE_POINTS.chin];
  const left = points[FACE_POINTS.leftMouthCorner];
  const right = points[FACE_POINTS.rightMouthCorner];
  const upperLip = points[FACE_POINTS.upperLipCenter];
  const lowerLip = points[FACE_POINTS.lowerLipCenter];

  // Project onto the face's vertical axis to account for a tilted head.
  const verticalX = chin.x - forehead.x;
  const verticalY = (chin.y - forehead.y) * aspect;
  const faceHeight = Math.hypot(verticalX, verticalY);
  const mouthWidth = Math.hypot(right.x - left.x, (right.y - left.y) * aspect);
  if (!faceHeight || !mouthWidth) return 0;

  const centerX = (upperLip.x + lowerLip.x) / 2;
  const centerY = (upperLip.y + lowerLip.y) / 2;
  const cornerDrop = ({ x, y }) =>
    ((x - centerX) * verticalX + (y - centerY) * aspect * verticalY) / (faceHeight * mouthWidth);
  return Math.min(cornerDrop(left), cornerDrop(right));
}

export function classifyExpression(points, scores, aspect) {
  const score = (feature) => scores[feature] ?? 0;
  const bilateral = (feature) => Math.min(score(`${feature}Left`), score(`${feature}Right`));
  const smile = bilateral("mouthSmile");
  const jawOpen = score("jawOpen");
  const cornerDrop = bothCornersDrop(points, aspect);
  const downturnedMouth = cornerDrop >= 0.045 || (cornerDrop >= 0.02 && bilateral("mouthFrown") >= 0.16);
  if (downturnedMouth && smile < 0.30 && jawOpen < 0.45) return "sad";

  const furrow = bilateral("browDown") >= 0.32;
  const blinking = Math.max(score("eyeBlinkLeft"), score("eyeBlinkRight")) >= 0.62;
  const squint = bilateral("eyeSquint") >= 0.32 && !blinking && smile < 0.32;
  if (furrow || squint) return "angry";

  if (smile >= 0.37 && (jawOpen < 0.60 || smile >= 0.80)) return "happy";
  return null;
}

export class ExpressionTracker {
  constructor() {
    this.current = null;
    this.candidate = null;
    this.candidateSince = 0;
  }

  update(result, now, aspect) {
    const points = result.faceLandmarks[0];
    const categories = result.faceBlendshapes[0]?.categories;
    if (!points || !categories?.length) {
      this.current = null;
      this.candidate = null;
      return null;
    }

    const scores = Object.fromEntries(categories.map(({ categoryName, score }) => [categoryName, score]));
    const candidate = classifyExpression(points, scores, aspect);
    if (candidate !== this.candidate) {
      this.candidate = candidate;
      this.candidateSince = now;
    }
    if (now - this.candidateSince >= EXPRESSION_HOLD_MS) this.current = this.candidate;
    return this.current;
  }
}
