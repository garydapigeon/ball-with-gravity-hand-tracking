export const WIDTH = 1000;
export const HEIGHT = 600;
export const MAX_ATTEMPTS = 3;
export const DAILY_ZONE = 'America/New_York';
const dayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: DAILY_ZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const firstDay = Date.UTC(2026, 11, 12);

export function dailyKey(date = new Date()) {
  const fields = Object.fromEntries(dayFormatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return [fields.year, fields.month, fields.day].join('-');
}

function randomFor(text) {
  let state = 2166136261;
  for (const char of text) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const point = (x, y) => ({ x, y });
const ring = (x, y, radius) => ({ x, y, radius });
const spawn = (x, y, width = 208) => ({ left: point(x - width / 2, y), right: point(x + width / 2, y) });
const wall = (x, y, length, direction = 'vertical', motion) => ({ x, y, length, direction, motion });

const courses = [
  {
    id: 'needle-run', name: 'Needle Run', feature: 'Spike slalom', size: 'Standard orb',
    tip: 'Go under the first wall, then climb over the second. The whole platform has to fit.',
    build: (_, move) => ({
      spawn: spawn(167, 357), radius: 19, gravity: 960, goal: ring(874 + move(19), 420 + move(24), 44),
      walls: [wall(347 + move(14), 0, 237 + move(14)), wall(649 + move(18), 365 + move(14), 254)],
    }),
  },
  {
    id: 'violet-relay', name: 'Violet Relay', feature: 'Teleport', size: 'Small orb',
    tip: 'Roll the orb into IN to unlock the goal. The exit sends it across the divider.',
    build: (_, move) => {
      const goal = ring(861 + move(16), 423 + move(14), 45);
      const entry = ring(363 + move(12), 327 + move(16), 34);
      const exit = ring(650 + move(12), 226 + move(12), 34);
      const flight = .81;
      const gravity = 900;
      return {
        spawn: spawn(152, 345), radius: 15, gravity, goal,
        walls: [wall(500 + move(12), 0, 411 + move(14)), wall(755, 0, 138 + move(15))],
        portals: [{
          entry, exit, vx: (goal.x - exit.x) / flight,
          vy: (goal.y - exit.y) / flight - gravity * flight / 2,
        }],
        needsPortal: true,
      };
    },
  },
  {
    id: 'pocket-gate', name: 'Pocket Gate', feature: 'Tight clearance', size: 'Heavy orb',
    tip: 'Guide the large orb through the gate. A level, short platform gives you extra clearance.',
    build: (_, move) => ({
      spawn: spawn(179, 330), radius: 28, gravity: 1130, goal: ring(857 + move(20), 234 + move(22), 47),
      walls: [wall(485 + move(11), 0, 221 + move(13)), wall(485 + move(11), 374 + move(13), 245),
        wall(672, 463 + move(15), 190, 'horizontal')],
    }),
  },
  {
    id: 'crosswind', name: 'Crosswind', feature: 'Wind field', size: 'Standard orb',
    tip: 'The cyan current pushes the orb up and right. Use it to clear the ridge, then catch up with the platform.',
    build: (_, move) => ({
      spawn: spawn(153, 399), radius: 18, gravity: 920, goal: ring(885 + move(16), 272 + move(24), 45),
      walls: [wall(353, 0, 254 + move(18)), wall(659 + move(14), 398 + move(14), 220)],
      winds: [{ x: 404 + move(14), y: 178, width: 210, height: 297, ax: 310, ay: -630 }],
    }),
  },
  {
    id: 'pendulum-pass', name: 'Pendulum Pass', feature: 'Moving spikes', size: 'Standard orb',
    tip: 'Wait for the sliding spike column to rise, then carry the orb through the lower gap.',
    build: (random, move) => ({
      spawn: spawn(157, 430), radius: 21, gravity: 1000, goal: ring(859 + move(20), 428 + move(25), 44),
      walls: [wall(495 + move(12), 149, 237, 'vertical', { x: 0, y: 127, period: 5.1 + random() * 1.5, phase: random() * 6.28 }),
        wall(720 + move(13), 0, 289 + move(22))],
    }),
  },
  {
    id: 'moon-drop', name: 'Moon Drop', feature: 'Low gravity', size: 'Tiny orb',
    tip: 'Small flicks go far here. Keep the orb under the hanging spikes, then lift it toward the high goal.',
    build: (_, move) => ({
      spawn: spawn(164, 360), radius: 13, gravity: 535, goal: ring(849 + move(18), 158 + move(17), 42),
      walls: [wall(362, 0, 235 + move(14)), wall(565 + move(14), 426, 195), wall(668, 76 + move(13), 96, 'horizontal')],
    }),
  },
  {
    id: 'spring-vault', name: 'Spring Vault', feature: 'Bounce pad', size: 'Large orb',
    tip: 'Drop the orb onto the amber strip for a high bounce, or carry it around the spikes to the goal.',
    build: (_, move) => ({
      spawn: spawn(176, 328), radius: 24, gravity: 1010, goal: ring(864 + move(15), 191 + move(20), 47),
      walls: [wall(367, 0, 205 + move(19)), wall(681 + move(15), 412, 205)],
      pads: [{ x: 472 + move(13), y: 493 + move(12), width: 155, boost: 810 }],
    }),
  },
];

export const courseOptions = courses.map(({ id, name }) => ({ id, name }));

export function buildCourse(key, preset) {
  const days = Math.round((Date.parse(key + 'T00:00:00Z') - firstDay) / 86400000);
  const index = ((days % courses.length) + courses.length) % courses.length;
  const definition = courses.find(course => course.id === preset) ?? courses[index];
  const random = randomFor(key + '/' + definition.id);
  const move = range => Math.round((random() * 2 - 1) * range);
  const map = definition.build(random, move);
  return {
    ...definition, winds: [], portals: [], pads: [], ...map,
    number: days + 1, walls: map.walls.map(makeSpikes),
  };
}

function makeSpikes(spec) {
  const { length, direction } = spec;
  const vertical = direction === 'vertical';
  const local = (along, across) => vertical ? point(across, along) : point(along, across);
  const spine = [local(0, -7), local(length, -7), local(length, 7), local(0, 7)];
  const count = Math.ceil(length / 23);
  const polys = [spine];
  for (let i = 0; i < count; i++) {
    const min = i * length / count;
    const max = (i + 1) * length / count;
    for (const sign of [-1, 1]) {
      polys.push([local(min, 7 * sign), local((min + max) / 2, 21 * sign), local(max, 7 * sign)]);
    }
  }
  return {
    ...spec, polys, bounds: vertical ? [-21, 0, 21, length] : [0, -21, length, 21],
  };
}

export function wallOffset(wall, time) {
  const { motion } = wall;
  const d = motion ? Math.sin(time * Math.PI * 2 / motion.period + motion.phase) : 0;
  return { x: wall.x + (motion?.x ?? 0) * d, y: wall.y + (motion?.y ?? 0) * d };
}

function segmentDistanceSquared(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared)) : 0;
  return (p.x - a.x - dx * t) ** 2 + (p.y - a.y - dy * t) ** 2;
}

const orient = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

function inside(p, poly) {
  let positive = false;
  let negative = false;
  for (let i = 0; i < poly.length; i++) {
    const o = orient(poly[i], poly[(i + 1) % poly.length], p);
    positive ||= o > 0;
    negative ||= o < 0;
    if (positive && negative) return false;
  }
  return true;
}

function hitsPoly(a, b, radius, poly) {
  if (inside(a, poly) || inside(b, poly)) return true;
  const r2 = radius * radius;
  for (let i = 0; i < poly.length; i++) {
    const c = poly[i];
    const d = poly[(i + 1) % poly.length];
    if (orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0) return true;
    if (segmentDistanceSquared(a, c, d) <= r2 || segmentDistanceSquared(b, c, d) <= r2
      || segmentDistanceSquared(c, a, b) <= r2 || segmentDistanceSquared(d, a, b) <= r2) return true;
  }
  return false;
}

function hitsWall(a, b, radius, wall, offset) {
  const [lowX, lowY, highX, highY] = wall.bounds;
  if (Math.max(a.x, b.x) + radius < lowX + offset.x || Math.min(a.x, b.x) - radius > highX + offset.x
    || Math.max(a.y, b.y) + radius < lowY + offset.y || Math.min(a.y, b.y) - radius > highY + offset.y) return false;
  const localA = point(a.x - offset.x, a.y - offset.y);
  const localB = point(b.x - offset.x, b.y - offset.y);
  return wall.polys.some(poly => hitsPoly(localA, localB, radius, poly));
}

export function spikeContact(course, platform, previousBall, ball, time) {
  for (const wall of course.walls) {
    const offset = wallOffset(wall, time);
    const { left, right } = platform;
    if (hitsWall(left, right, 3, wall, offset)
      || hitsWall(left, left, 9, wall, offset) || hitsWall(right, right, 9, wall, offset)) return 'Platform hit the spikes';
    if (hitsWall(previousBall, ball, course.radius, wall, offset)) return 'Orb hit the spikes';
  }
  return '';
}

export function windAt(winds, ball) {
  return winds.find(wind => ball.x >= wind.x && ball.x <= wind.x + wind.width
    && ball.y >= wind.y && ball.y <= wind.y + wind.height);
}

export function courseStep(course, state, platform, previousBall, ball, time) {
  const message = spikeContact(course, platform, previousBall, ball, time);
  if (message) return { kind: 'loss', message };
  const r = course.radius;
  if (ball.x < -r || ball.x > WIDTH + r || ball.y < -r || ball.y > HEIGHT + r) {
    return { kind: 'loss', message: 'Orb left the course' };
  }
  for (const portal of course.portals) {
    if (time >= (state.portalReady ?? 0)
      && segmentDistanceSquared(portal.entry, previousBall, ball) <= (portal.entry.radius - r * 0.3) ** 2) {
      Object.assign(ball, { x: portal.exit.x, y: portal.exit.y, vx: portal.vx, vy: portal.vy, grounded: false });
      state.portalReady = time + 0.65;
      state.portalUsed = true;
      return { kind: 'portal', entry: portal.entry, exit: portal.exit };
    }
  }
  for (const pad of course.pads) {
    if (ball.vy > 0 && previousBall.y + r <= pad.y && ball.y + r >= pad.y
      && ball.x >= pad.x && ball.x <= pad.x + pad.width) {
      ball.y = pad.y - r;
      ball.vy = -pad.boost;
      ball.grounded = false;
      return { kind: 'bounce', point: { x: ball.x, y: pad.y } };
    }
  }
  if ((!course.needsPortal || state.portalUsed)
    && segmentDistanceSquared(course.goal, previousBall, ball) <= course.goal.radius ** 2) {
    return { kind: 'win' };
  }
  return null;
}

export function dailyStore(storage, locks) {
  const prefix = 'fingertip-course/';
  const load = day => {
    try {
      const raw = storage.getItem(prefix + day);
      const state = raw ? JSON.parse(raw) : { runs: [] };
      return Array.isArray(state.runs) ? state : null;
    } catch {
      return null;
    }
  };
  const change = (day, modify) => {
    const transaction = () => {
      const state = load(day);
      if (!state) return null;
      const result = modify(state.runs);
      if (!result) return null;
      try { storage.setItem(prefix + day, JSON.stringify(state)); }
      catch { return null; }
      return result;
    };
    return locks ? locks.request(prefix + day, transaction) : Promise.resolve(transaction());
  };
  return {
    load,
    begin: (day, uniqueId, stillCurrent = () => true) => change(day, runs => {
      if (!stillCurrent() || runs.length >= MAX_ATTEMPTS || runs.some(run => run.result === 'win')) return null;
      const run = { id: uniqueId, result: 'used' };
      runs.push(run);
      return run;
    }),
    finish: (day, uniqueId, result, seconds, reason, input) => change(day, runs => {
      const run = runs.find(entry => entry.id === uniqueId);
      if (!run || run.result !== 'used') return null;
      Object.assign(run, { result, seconds, reason, input });
      return run;
    }),
  };
}
