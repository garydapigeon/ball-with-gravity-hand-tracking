export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (from, to, amount) => from + (to - from) * amount;

function blendPoint(from, to, amount) {
  return { x: lerp(from.x, to.x, amount), y: lerp(from.y, to.y, amount) };
}

export function blendPlatform(from, to, amount) {
  return {
    left: blendPoint(from.left, to.left, amount),
    right: blendPoint(from.right, to.right, amount),
  };
}

export function surface({ left, right }) {
  const dx = right.x - left.x;
  const dy = right.y - left.y;
  const length = Math.max(0.001, Math.hypot(dx, dy));
  return {
    x: (left.x + right.x) / 2, y: (left.y + right.y) / 2,
    length, ux: dx / length, uy: dy / length,
  };
}

export function seatBall(platform, radius) {
  const deck = surface(platform);
  return {
    x: deck.x + radius * deck.uy,
    y: deck.y - radius * deck.ux,
    vx: 0, vy: 0, grounded: true,
  };
}

function signedHeight(deck, x, y) {
  return (x - deck.x) * deck.uy - (y - deck.y) * deck.ux;
}

function alongSurface(deck, x, y) {
  return (x - deck.x) * deck.ux + (y - deck.y) * deck.uy;
}

function integrate(ball, from, to, radius, dt, gravity, drift, wind) {
  const previouslyGrounded = ball.grounded;
  const before = surface(from);
  const after = surface(to);
  const startHeight = signedHeight(before, ball.x, ball.y);
  const startX = ball.x;
  const startY = ball.y;
  if (previouslyGrounded) {
    // Mild rolling resistance and a gradually increasing disturbance.
    const drag = 1 - Math.exp(-0.34 * dt);
    const tangentSpeed = ball.vx * before.ux + ball.vy * before.uy;
    const change = drift * dt - tangentSpeed * drag;
    ball.vx += change * before.ux;
    ball.vy += change * before.uy;
  }
  ball.vx += (wind?.ax ?? 0) * dt;
  ball.vy += (gravity + (wind?.ay ?? 0)) * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.grounded = false;

  const endHeight = signedHeight(after, ball.x, ball.y);
  if (after.ux < 0.12 || startHeight < radius - 0.4 || endHeight > radius) return;

  // Check where the ball crossed the top face as both endpoints moved.
  const crossing = clamp((startHeight - radius) / Math.max(0.001, startHeight - endHeight), 0, 1);
  const impact = surface(blendPlatform(from, to, crossing));
  const along = alongSurface(impact, lerp(startX, ball.x, crossing), lerp(startY, ball.y, crossing));
  if (Math.abs(along) > impact.length / 2) return;

  const hitFraction = along / impact.length + 0.5;
  const previousPoint = blendPoint(from.left, from.right, hitFraction);
  const nextPoint = blendPoint(to.left, to.right, hitFraction);
  const platformNormalSpeed = ((nextPoint.x - previousPoint.x) * after.uy
    - (nextPoint.y - previousPoint.y) * after.ux) / dt;
  const ballNormalSpeed = ball.vx * after.uy - ball.vy * after.ux;

  // The surface can push upward but cannot pull the ball down with it.
  const push = Math.max(0, platformNormalSpeed - ballNormalSpeed);
  ball.vx += push * after.uy;
  ball.vy -= push * after.ux;
  const correction = radius - endHeight;
  ball.x += correction * after.uy;
  ball.y -= correction * after.ux;
  ball.grounded = Math.abs(alongSurface(after, ball.x, ball.y)) <= after.length / 2;
  if (ball.grounded && previouslyGrounded) {
    const platformSpeed = ((nextPoint.x - previousPoint.x) * after.ux
      + (nextPoint.y - previousPoint.y) * after.uy) / dt;
    const ballSpeed = ball.vx * after.ux + ball.vy * after.uy;
    const change = clamp((platformSpeed - ballSpeed) * (1 - Math.exp(-5.2 * dt)), -gravity * dt, gravity * dt);
    ball.vx += change * after.ux;
    ball.vy += change * after.uy;
  }
}

export function advanceBall(ball, from, to, radius, dt, gravity, elapsed, windAt, checkStep) {
  if (dt <= 0) return null;
  const steps = Math.ceil(dt * 360);
  const step = dt / steps;
  const drift = gravity * 0.008 * Math.cos(elapsed * 1.17);
  let prior = from;
  for (let i = 1; i <= steps; i++) {
    const next = blendPlatform(from, to, i / steps);
    const previousBall = { x: ball.x, y: ball.y };
    integrate(ball, prior, next, radius, step, gravity, drift, windAt?.(ball));
    const outcome = checkStep?.(next, previousBall, ball, elapsed + i * step);
    if (outcome === 'win' || outcome === 'loss') return { outcome, elapsed: elapsed + i * step, platform: next };
    prior = next;
  }
  return null;
}

export function mapIndexTips(hands, width, height, videoWidth, videoHeight) {
  const scale = Math.max(width / videoWidth, height / videoHeight);
  const coverWidth = videoWidth * scale;
  const coverHeight = videoHeight * scale;
  return hands.map(hand => ({
    x: (1 - hand[8].x) * coverWidth + (width - coverWidth) / 2,
    y: hand[8].y * coverHeight + (height - coverHeight) / 2,
  })).filter(point => point.x >= 0 && point.x <= width && point.y >= 0 && point.y <= height)
    .sort((a, b) => a.x - b.x);
}

export function targetHits(tips, targets, tolerance) {
  const hits = (point, target) => point && Math.hypot(point.x - target.x, point.y - target.y) <= tolerance;
  return {
    left: tips.length === 2 ? hits(tips[0], targets.left) : tips.some(point => hits(point, targets.left)),
    right: tips.length === 2 ? hits(tips[1], targets.right) : tips.some(point => hits(point, targets.right)),
  };
}
