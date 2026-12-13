import { choices } from './choices.mjs';
import { preferences } from './preferences.mjs?v=worlds';
import {
  advanceBall, clamp, mapIndexTips, seatBall, surface, targetHits,
} from './physics.mjs?v=worlds';
import {
  HEIGHT, WIDTH, MAX_ATTEMPTS, buildCourse, courseOptions, courseStep, dailyKey, dailyStore, windAt,
} from './courses.mjs?v=worlds';
import { renderer } from './render.mjs?v=worlds';

const $ = id => document.getElementById(id);
const stage = $('stage');
const canvas = $('arena');
const video = $('video');
const ctx = canvas.getContext('2d');
const paint = renderer(ctx);
const visionRoot = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const model = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const lerp = (from, to, weight) => from + (to - from) * weight;
const isTerminal = phase => phase === 'won' || phase === 'lost';
const keys = new Set();
let storage;
try { storage = window.localStorage; } catch { /* Camera and practice still work without storage. */ }
const daily = dailyStore(storage, navigator.locks);

let kind = 'daily';
let day = dailyKey();
let preset = '';
let course = buildCourse(day);
let input = null;
let phase = 'idle';
let stream;
let detector;
let detectorPromise;
let generation = 0;
let dailyRun = null;
let lastDetection = -Infinity;
let lastPair = -Infinity;
let videoFrame = -1;
let tips = [];
let deck;
let fingertipVelocity;
let ball = null;
let elapsed = 0;
let readyAt = null;
let lastFrame = null;
let lastDayCheck = 0;
let state = {};
let trail = [];
let effects = [];
let lastTrail = 0;
let aim = null;
let drag = null;
let liftAt = -Infinity;
let failure = '';
let keyboardMoved = false;
let paused = false;
let lesson = false;
let pausedByPanel = false;
let result = null;
const panel = $('panel');
const { prefs, activate, play } = preferences(storage, updateDisplay);

function updateDisplay() {
  syncChoices();
  const visible = prefs.display === 'camera' && Boolean(stream) && input === 'camera' && phase !== 'loading';
  video.hidden = !visible;
  stage.classList.toggle('live', visible);
  if (!$('preferences').hidden) {
    $('preferences').querySelector('p').textContent = prefs.display === 'theme' ? 'Themed view hides the video. Hand tracking still uses your camera locally.' : 'Camera view shows your mirrored video behind the course. Tracking runs on this device.';
  }
  if (!panel.open && phase === 'idle' && !$('helper').matches('[data-tone=error]')) updateUI();
}

function openPanel(section, title) {
  if(section!=='results') panel.classList.remove('victory');
  if (!panel.open) {
    pausedByPanel = !paused && ['playing','ready','recovering'].includes(phase);
    if (pausedByPanel) setPaused(true);
  }
  for (const item of panel.querySelectorAll('section')) item.hidden = item.id !== section;
  $('panel-title').textContent = title;
  if(section==='preferences')updateDisplay();
  if (!panel.open) panel.showModal();
  $('close').focus();
}

function setPaused(value) {
  paused = value;
  keys.clear();
  drag = null;
  lastFrame = null;
  if (!paused && input === 'camera' && phase === 'playing') pauseTracking();
  if (phase === 'ready') readyAt = input === 'manual' ? performance.now() : null;
  notice(paused ? 'Paused' : '');
  updateUI();
}

function refreshDay() {
  const today = dailyKey();
  if (today === day) return;
  day = today;
  showCourse();
  endCurrent('A new daily course is ready.');
}

function showResult() {
  const runs = daily.load(day)?.runs ?? [];
  const win = result.result === 'win';
  const left = MAX_ATTEMPTS - runs.length;
  const finalDay=kind==='daily' && (win || !left);
  panel.classList.toggle('victory',win);
  const attemptInfo=win?'Cleared on attempt '+(runs.findIndex(run=>run.result==='win')+1 || runs.length)+' of '+MAX_ATTEMPTS:left + (left === 1 ? ' attempt left' : ' attempts left');
  $('summary').textContent = (kind==='daily'?prettyDay()+' · '+course.name+'\n':'') + (win ? 'You reached the flag.' : result.reason || 'Run ended.') +
    '\n' + (result.seconds == null ? '' : formatSeconds(result.seconds) + 's · ') +
    (kind === 'daily' ? attemptInfo : 'Unlimited practice') +
    (finalDay?'\n'+(day===dailyKey()?'Next course at midnight ET.':'A new course is ready.')+' Saved in this browser.':'');
  $('again').textContent = day !== dailyKey() ? 'Open today’s course' :
    kind === 'daily' && (win || !left) ? 'Play in Practice' : 'Try again';
  $('copy').hidden = kind !== 'daily';
  $('copied').textContent = '';
  openPanel('results', win ? (kind==='daily'?'Daily Complete':'Course clear!') : left || kind === 'practice' ? 'Run over' : 'Out of tries');
}

function restoreDaily() {
  if (kind !== 'daily' || phase !== 'idle') return;
  const runs = daily.load(day)?.runs ?? [];
  result = runs.find(run => run.result === 'win') ?? runs.at(-1);
  $('next').hidden=!result;
  $('next').textContent='View result';
}

function prettyDay(){
  return new Date(day+'T12:00:00Z').toLocaleDateString('en-US',{dateStyle:'medium',timeZone:'America/New_York'});
}

for (const option of courseOptions) $('course-select').add(new Option(option.name, option.id));
const syncChoices=choices(Object.fromEntries(courseOptions.map(({id})=>{
  const c=buildCourse(day,id);
  return [id,c.feature+' · '+c.size];
})));
$('practice-now').onclick=()=>changeKind('practice');
$('expand').hidden=!document.fullscreenEnabled;
$('expand').onclick=async()=>{
  try {
    if(document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch { $('expand').hidden=true; }
};
document.onfullscreenchange=()=>$('expand').title=document.fullscreenElement?'Exit fullscreen':'Fullscreen';
const attemptMarks = Array.from({ length: MAX_ATTEMPTS }, () => {
  const element = document.createElement('i');
  $('attempt-marks').append(element);
  return element;
});

function resize() {
  const rect = canvas.getBoundingClientRect();
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(rect.width * ratio));
  const height = Math.max(1, Math.round(rect.height * ratio));
  if (canvas.width === width && canvas.height === height) return;
  canvas.width = width;
  canvas.height = height;
  ctx.setTransform(width / WIDTH, 0, 0, height / HEIGHT, 0, 0);
  drag=null;
  if (phase === 'playing' && input === 'camera' && !paused) pauseTracking();
  tips = [];
  videoFrame = -1;
}

const formatSeconds = value => (Math.round(value*10)/10).toFixed(1);

function notice(text = '', tone = '') {
  const element = $('notice');
  if (element.textContent !== text) element.textContent = text;
  element.hidden = !text;
  element.dataset.tone = tone;
}

function showCourse() {
  course = buildCourse(day, kind === 'practice' ? preset : undefined);
  $('course-name').textContent = course.name;
  const date = new Date(day + 'T12:00:00Z');
  const dateLabel = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  $('course-date').textContent = kind === 'daily' ? 'DAILY COURSE · ' + dateLabel.toUpperCase() : 'PRACTICE COURSE';
  $('course-tip').textContent = course.tip;
  stage.classList.remove('enter');
  void stage.offsetWidth;
  stage.classList.add('enter');
  $('course-select').value = preset;
}

function updateUI(message, error = false) {
  const dailyMode = kind === 'daily';
  const runs = dailyMode ? daily.load(day)?.runs : [];
  const cleared = runs?.find(run => run.result === 'win');
  const remaining = MAX_ATTEMPTS - (runs?.length ?? 0);
  const busy = phase !== 'idle' && !isTerminal(phase);
  const active = phase === 'playing' || phase === 'recovering';
  const unavailable = dailyMode && (!runs || cleared || remaining <= 0);
  const immersive=busy && phase!=='loading';
  const done=dailyMode && runs && (cleared || !remaining);
  $('recap').hidden=busy || !done;
  document.body.classList.toggle('resolved',!busy && Boolean(done));
  if(done){
    $('recap').classList.toggle('success',!!cleared);
    $('outcome').textContent=cleared?'Daily Complete · '+formatSeconds(cleared.seconds)+'s':'Out of attempts';
    $('record').textContent=prettyDay()+' · '+(cleared?'Flag reached':'3 runs, no finish')+' · Next course at midnight ET';
  }
  $('objective').textContent=course.needsPortal&&!state.portalUsed?'Enter IN to unlock the flag':'Reach the flag';
  $('daily-tab').disabled = active;
  $('practice-tab').disabled = active;
  $('lesson').hidden = busy;
  $('daily-tab').setAttribute('aria-pressed', String(dailyMode));
  $('practice-tab').setAttribute('aria-pressed', String(!dailyMode));
  $('daily-status').hidden = !dailyMode;
  $('practice-status').hidden = dailyMode;
  $('course-select').disabled = busy;
  syncChoices();
  $('attempt-label').textContent = !runs ? 'Unavailable' : cleared ? 'Cleared' : immersive ? 'Run '+Math.min(MAX_ATTEMPTS,runs.length+(active?0:1))+'/'+MAX_ATTEMPTS : remaining===MAX_ATTEMPTS?'3 left':remaining ? 'In progress · '+remaining+' left':'0 left';
  attemptMarks.forEach((mark, index) => { mark.dataset.result = runs?.[index]?.result ?? 'available'; });
  $('pause').hidden = !active;
  $('pause').textContent = paused ? 'Resume' : 'Pause';
  $('next').hidden = !isTerminal(phase) && !(phase === 'idle' && result);
  $('next').textContent = isTerminal(phase) && day !== dailyKey() ? 'New daily' : 'View result';
  document.body.classList.toggle('running', immersive);
  document.body.classList.toggle('hands',input==='camera');
  $('pause').setAttribute('aria-pressed',String(paused));
  $('camera').hidden = busy || Boolean(unavailable);
  $('manual').hidden = busy || Boolean(unavailable);
  $('camera-label').textContent = isTerminal(phase) && input === 'camera' ? 'Retry with camera' : 'Play with camera';
  $('manual').textContent = isTerminal(phase) && input === 'manual' ? 'Retry manually' : 'Keyboard / touch';
  $('exit').hidden = !busy && !stream;
  $('exit').textContent = active ? 'End run' : 'Cancel setup';
  $('manual-controls').hidden = !(immersive && input === 'manual');
  $('manual-controls').inert=paused||!active;
  video.hidden = !(prefs.display === 'camera' && stream && input === 'camera' && phase !== 'loading');
  stage.classList.toggle('live', !video.hidden);
  stage.classList.toggle('manual', active && input === 'manual');
  const helper = $('helper');
  helper.dataset.tone = error ? 'error' : '';
  $('reset').textContent = dailyMode ? 'Midnight ET reset · Saved in this browser' : 'Unlimited practice';
  helper.textContent = message ?? (
    !runs ? 'Daily play needs browser storage. Practice is available.' :
    active && input === 'manual' ? 'Drag or WASD to move · ← → tilt · Q/E resize · ↑ toss' :
    active ? 'Carry, tilt or flick. Keep the ball and platform clear of spikes.' :
    cleared ? 'Today’s flag is yours. Practice is unlimited.' :
    unavailable ? 'No attempts left. Switch to Practice to keep playing.' :
    (prefs.display === 'camera' ? 'Camera view shows live video during tracking. ' : '') +
    (dailyMode ? (course.needsPortal ? 'Enter IN to unlock the flag. Each launch uses one attempt.' : 'Reach the flag. Avoid spikes. Each launch uses one attempt.') : course.tip)
  );
}

function closeCamera() {
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  video.srcObject = null;
  lastDetection = -Infinity;
  lastPair = -Infinity;
  videoFrame = -1;
  tips = [];
}

function endCurrent(message, error = false) {
  generation++;
  paused = false;
  result = null;
  lesson = false;
  closeCamera();
  keys.clear();
  drag = null;
  input = null;
  phase = 'idle';
  dailyRun = null;
  deck = null;
  ball = null;
  elapsed = 0;
  state = {};
  trail = [];
  effects = [];
  readyAt = null;
  fingertipVelocity = null;
  notice();
  updateUI(message, error);
  restoreDaily();
}

function changeKind(next) {
  if (next === kind && day === dailyKey()) return;
  if (phase === 'playing' || phase === 'recovering') return;
  kind = next;
  day = dailyKey();
  preset = '';
  showCourse();
  endCurrent();
}

function getDetector() {
  detectorPromise ??= (async () => {
    const { FilesetResolver, HandLandmarker } = await import(visionRoot + '/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(visionRoot + '/wasm');
    return HandLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: model },
      runningMode: 'VIDEO',
      numHands: 2,
      minHandDetectionConfidence: 0.55,
      minHandPresenceConfidence: 0.52,
      minTrackingConfidence: 0.52,
    });
  })().catch(error => {
    detectorPromise = null;
    throw error;
  });
  return detectorPromise;
}

async function playWith(nextInput) {
  if (phase !== 'idle' && !isTerminal(phase)) return;
  if (day !== dailyKey()) { refreshDay(); return; }
  if (kind === 'daily') {
    const runs = daily.load(day)?.runs;
    if (!runs || runs.length >= MAX_ATTEMPTS || runs.some(run => run.result === 'win')) {
      updateUI();
      return;
    }
  }
  activate();
  result = null;
  const request = ++generation;
  lastFrame=null;
  input = nextInput;
  phase = 'ready';
  dailyRun = null;
  elapsed = 0;
  state = {};
  trail = [];
  effects = [];
  readyAt = null;
  failure = '';
  ball = null;
  deck = null;
  fingertipVelocity = null;
  liftAt = -Infinity;
  keyboardMoved = false;
  keys.clear();
  if (input === 'manual') {
    closeCamera();
    const start = surface(course.spawn);
    $('narrow').textContent = 'Narrow';
    aim = { x: start.x, y: start.y, width: start.length, angle: 0 };
    readyAt = performance.now();
    notice('Starting in 2');
    updateUI();
    if (lesson) {
      phase = 'playing';
      deck = course.spawn;
      ball = seatBall(deck, course.radius);
      updateUI('Free warm-up · Tilt, then toss. End the run whenever you’re ready.');
      notice('Try tilting the platform');
    }
    return;
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    endCurrent('Camera access needs a secure browser. Keyboard and touch still work.', true);
    return;
  }
  phase = 'loading';
  notice('Starting camera…');
  updateUI('Allow camera access when your browser asks.');
  try {
    const capture = await navigator.mediaDevices.getUserMedia({
      audio: false, video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
    });
    if (request !== generation) {
      capture.getTracks().forEach(track => track.stop());
      return;
    }
    stream = capture;
    stream.getVideoTracks()[0].addEventListener('ended', () => {
      if (stream === capture) endCurrent('Camera disconnected. Reconnect it or switch to keyboard and touch.', true);
    });
    video.srcObject = capture;
    await video.play();
    if (request !== generation) return;
    updateUI('Loading hand tracking…');
    let timeout;
    try {
      detector = await Promise.race([
        getDetector(),
        new Promise((_, reject) => {
          timeout = setTimeout(() => reject(new Error('Hand tracking timed out')), 20000);
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
    if (request !== generation) return;
    phase = 'ready';
    updateUI('Your video is processed in your browser.');
  } catch (error) {
    if (request !== generation) return;
    const message = {
      NotAllowedError: 'Camera access was denied. Allow it in your browser or use keyboard and touch.',
      NotFoundError: 'No camera found. Connect one or use keyboard and touch.',
      NotReadableError: 'Your camera is busy. Close other apps using it and retry.',
    }[error.name] ?? 'Hand tracking could not start. Check your connection and retry.';
    endCurrent(message, true);
  }
}

async function begin(platform) {
  const request = generation;
  phase = 'claiming';
  notice('Starting…');
  if (kind === 'daily') {
    if (dailyKey() !== day) {
      day = dailyKey();
      showCourse();
      endCurrent('A new daily course is ready.');
      return;
    }
    const id = crypto.randomUUID();
    const saved = await daily.begin(day, id, () => request === generation).catch(() => null);
    if (request !== generation) return;
    if (!saved) {
      endCurrent('No daily attempt could be started. Check the attempts above or switch to Practice.');
      return;
    }
    dailyRun = { day, id };
  }
  play('start');
  ball = seatBall(platform, course.radius);
  deck = platform;
  phase = 'playing';
  lastTrail = -Infinity;
  notice();
  updateUI();
}

function finish(outcome, message) {
  phase = outcome === 'win' ? 'won' : 'lost';
  result = { result: outcome, seconds: elapsed, reason: message };
  closeCamera();
  play(outcome);
  const text = outcome === 'win' ? 'Course cleared · ' + formatSeconds(elapsed) + 's' : message;
  notice(text, outcome);
  if (outcome === 'win') effects.push({ ...course.goal, color: '#dcff90', time: performance.now() });
  if (outcome === 'loss' && !message.startsWith('Platform')) effects.push({ ...ball, color: '#ff7791', time: performance.now() });
  // Let the impact render before the dialog covers the stage.
  const finished=result;
  setTimeout(()=>{if(result===finished && !panel.open)showResult();},prefs.reduce?0:240);
  const round = dailyRun;
  dailyRun = null;
  updateUI();
  if (round) {
    daily.finish(round.day, round.id, outcome, elapsed, message, input).then(saved => {
      if (kind !== 'daily' || day !== round.day || !isTerminal(phase)) return;
      updateUI(saved ? undefined : 'The result could not be saved in this browser.', !saved);
    }).catch(() => {
      if (kind === 'daily' && day === round.day && isTerminal(phase)) {
        updateUI('The result could not be saved in this browser.', true);
      }
    });
  }
}

function trackHands(now) {
  if (video.readyState < 2 || video.currentTime === videoFrame || now - lastDetection < 30) return;
  videoFrame = video.currentTime;
  lastDetection = now;
  try {
    const result = detector.detectForVideo(video, now);
    const rect = canvas.getBoundingClientRect();
    tips = mapIndexTips(result.landmarks, rect.width, rect.height, video.videoWidth, video.videoHeight)
      .map(point => ({ x: point.x * WIDTH / rect.width, y: point.y * HEIGHT / rect.height }));
    if (tips.length === 2) lastPair = now;
  } catch {
    endCurrent('Hand tracking stopped. Enable the camera to try again.', true);
  }
}

function smoothCamera(from, target, dt) {
  if (!dt) return from;
  const velocity = fingertipVelocity ?? { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
  const result = {};

  for (const side of ['left', 'right']) {
    const old = velocity[side];
    const ox = from[side].x - target[side].x;
    const oy = from[side].y - target[side].y;
    if (Math.hypot(ox, oy) < 2.3 && Math.hypot(old.x, old.y) < 11) {
      result[side] = from[side];
      velocity[side] = { x: 0, y: 0 };
      continue;
    }
    const rate=22+12*Math.min(1,Math.hypot(ox,oy)/45);
    const decay=Math.exp(-rate*dt);
    const ix = old.x + rate * ox;
    const iy = old.y + rate * oy;
    const dx = (ox + ix * dt) * decay - ox;
    const dy = (oy + iy * dt) * decay - oy;
    const limit = Math.min(1, 1220 * dt / Math.max(0.001, Math.hypot(dx, dy)));
    result[side] = { x: from[side].x + dx * limit, y: from[side].y + dy * limit };
    velocity[side] = { x: (old.x - rate * ix * dt) * decay * limit, y: (old.y - rate * iy * dt) * decay * limit };
  }
  fingertipVelocity = velocity;
  return result;
}

function pauseTracking() {
  phase = 'recovering';
  fingertipVelocity = null;
  readyAt = null;
  trail = [];
}

function guideCamera(now, raw, visibleTips) {
  const recovering = phase === 'recovering';
  const targets = recovering ? deck : course.spawn;
  const tolerance = recovering ? 30 : 41;
  const hits = targetHits(visibleTips, targets, tolerance);
  const both = raw && hits.left && hits.right && (recovering || Math.abs(raw.left.y - raw.right.y) < 42);
  if (both) readyAt ??= now;
  else readyAt = null;
  const progress = readyAt === null ? 0 : Math.min(1, (now - readyAt) / (recovering ? 420 : 880));
  if (progress >= 1) {
    if (recovering) {
      // Resume from the frozen geometry so the first motion still checks every spike.
      fingertipVelocity = null;
      phase = 'playing';
      notice();
    } else {
      void begin(raw);
    }
    return null;
  }
  notice(both ? 'Hold both fingertips steady'
    : recovering ? 'Paused · Return your fingertips to the rings' : !visibleTips.length ? 'Show both index fingers' : !raw ? 'One finger found · Show the other' : 'Line up both fingertips in the rings');
  return { targets, hits, tolerance, progress, tips: visibleTips };
}

function manualDeck(now, dt) {
  const right = Number(keys.has('d')) - Number(keys.has('a'));
  const down = Number(keys.has('s')) - Number(keys.has('w'));
  const tilt = Number(keys.has('arrowright')) - Number(keys.has('arrowleft'));
  if (lesson && tilt && liftAt === -Infinity) notice('Now press ↑ or Toss');
  const resize = Number(keys.has('e')) - Number(keys.has('q'));
  keyboardMoved = right !== 0 || down !== 0;
  aim.x += right * 275 * dt;
  aim.y += down * 248 * dt;
  aim.width = clamp(aim.width + resize * 160 * dt, 94, 310);
  aim.angle = lerp(aim.angle, tilt * 0.57, 1 - Math.exp(-13 * dt));
  const since = (now - liftAt) / 1000;
  const jump = since <= 0.1 ? since / 0.1 : Math.max(0, 1 - (since - 0.1) / 0.37);
  const x = Math.cos(aim.angle) * aim.width / 2;
  const y = Math.sin(aim.angle) * aim.width / 2;
  aim.x = clamp(aim.x, x + 10, WIDTH - x - 10);
  aim.y = clamp(aim.y, Math.abs(y) + 11, HEIGHT - Math.abs(y) - 11);
  const centerY = Math.max(aim.y - jump * 55, Math.abs(y) + 11);
  return { left: { x: aim.x - x, y: centerY - y }, right: { x: aim.x + x, y: centerY + y } };
}

function moveManual(next, dt) {
  const distance = Math.max(Math.hypot(next.left.x - deck.left.x, next.left.y - deck.left.y),
    Math.hypot(next.right.x - deck.right.x, next.right.y - deck.right.y));
  const weight = Math.min(1, 780 * dt / Math.max(1, distance));
  return {
    left: { x: lerp(deck.left.x, next.left.x, weight), y: lerp(deck.left.y, next.left.y, weight) },
    right: { x: lerp(deck.right.x, next.right.x, weight), y: lerp(deck.right.y, next.right.y, weight) },
  };
}

function simulate(next, dt, now) {
  const progression = advanceBall(ball, deck, next, course.radius, dt, course.gravity, elapsed,
    current => windAt(course.winds, current),
    (platform, lastBall, current, time) => {
      const event = courseStep(course, state, platform, lastBall, current, time);
      if (event?.kind === 'portal') {
        play('portal');
        $('objective').textContent='Flag unlocked';
        effects.push({...course.goal,color:'#d6ff82',time:now});
        trail = [];
        effects.push({ ...event.entry, color: '#cf9dff', time: now }, { ...event.exit, color: '#8fceff', time: now });
      } else if (event?.kind === 'bounce') {
        play('bounce');
        effects.push({ ...event.point, color: '#ffc46c', time: now });
      } else if (event) {
        failure = event.message;
        return event.kind;
      }
      return null;
    });
  elapsed = progression?.elapsed ?? elapsed + dt;
  deck = progression?.platform ?? next;
  if (progression) finish(progression.outcome, failure);
}

let slow=0, lastPaint=-Infinity;
function tick(now) {
  const gap = lastFrame === null ? 0 : now - lastFrame;
  const dt = Math.min(gap / 1000, 0.09);
  lastFrame = now;
  if (now - lastDayCheck > 1000 && !panel.open && (phase === 'idle' || isTerminal(phase))) {
    lastDayCheck = now;
    refreshDay();
  }
  if (!paused && !panel.open && input === 'camera' && detector && stream && phase !== 'loading' && !document.hidden) {
    if (gap > 220 && phase === 'playing') pauseTracking();
    trackHands(now);
  }

  const visibleTips = input === 'camera' && now - lastDetection < 155 ? tips : [];
  const raw = visibleTips.length === 2 ? { left: visibleTips[0], right: visibleTips[1] } : null;
  let guide = null;
  if (!paused && !panel.open && !document.hidden) {
    if (input === 'camera' && phase === 'playing' && !raw && now - lastPair > 160) pauseTracking();
    if (input === 'camera' && (phase === 'ready' || phase === 'recovering')) {
      guide = guideCamera(now, raw, visibleTips);
    } else if (input === 'manual' && phase === 'ready') {
      const seconds = Math.ceil((readyAt + 1500 - now) / 1000);
      if (seconds <= 0) void begin(course.spawn);
      else notice('Starting in ' + seconds);
    } else if (phase === 'playing') {
      if (input === 'camera' && raw) simulate(smoothCamera(deck, raw, dt), dt, now);
      else if (input === 'manual') simulate(moveManual(manualDeck(now, dt), dt), dt, now);
    }
  }
  if (!paused && ball && phase === 'playing' && !ball.grounded && now - lastTrail > 27) {
    trail.push({ x: ball.x, y: ball.y, time: now });
    lastTrail = now;
  }
  trail = trail.filter(point => now - point.time <= 190);
  effects = effects.filter(effect => now - effect.time <= 450);
  const current = formatSeconds(elapsed);
  if ($('time').firstChild.nodeValue !== current) $('time').firstChild.nodeValue = current;
  slow=clamp(slow+(gap>26?2:-1),0,60);
  if((phase==='idle'||paused||isTerminal(phase))&&!effects.length && now-lastPaint<32){
    requestAnimationFrame(tick);
    return;
  }
  lastPaint=now;
  const restoredWin=phase==='idle' && result?.result==='win';
  const preview = !guide && !deck && !restoredWin;
  paint({
    course, time: elapsed, now: prefs.reduce ? 0 : now, quiet: slow>35,
    theme: prefs.theme === 'auto' ? (course.portals.length || course.id === 'moon-drop' ? 'night' :
      course.pads.length || course.id === 'pocket-gate' ? 'desert' : 'summit') : prefs.theme,
    live: stage.classList.contains('live'), phase: restoredWin?'won':phase,
    ball: restoredWin?course.goal:ball ?? (preview ? seatBall(course.spawn, course.radius) : null),
    platform: deck ?? (preview ? course.spawn : null),
    guide, portalUsed: restoredWin||state.portalUsed, trail: prefs.reduce || slow>35 ? [] : trail, effects: prefs.reduce ? [] : effects,
  });
  requestAnimationFrame(tick);
}

function toss() {
  const now = performance.now();
  if (!paused && input === 'manual' && phase === 'playing' && now - liftAt >= 470) {
    liftAt = now;
    if (lesson) notice('Catch it, then guide it to the flag');
  }
}

function arenaPoint(event) {
  const bounds = canvas.getBoundingClientRect();
  return { x: (event.clientX - bounds.left) * WIDTH / bounds.width,
    y: (event.clientY - bounds.top) * HEIGHT / bounds.height };
}

$('daily-tab').addEventListener('click', () => changeKind('daily'));
$('practice-tab').addEventListener('click', () => changeKind('practice'));
$('course-select').addEventListener('change', event => {
  preset = event.target.value;
  showCourse();
  endCurrent();
});
function requestCamera() {
  $('privacy').textContent = (prefs.display === 'theme' ? 'Themed view tracks your fingertips with the camera and keeps the video hidden.' :
    'Camera view shows a mirrored live feed behind your course.') +
    ' Video is processed on this device. Hold both start rings to launch' + (kind === 'daily' ? ' and use one attempt.' : '.');
  openPanel('permission', 'Hand tracking');
}
$('camera').onclick = requestCamera;
$('close').onclick = () => panel.close();
$('help').onclick = () => openPanel('instructions', 'How to play');
$('settings').onclick = () => openPanel('preferences', 'Settings');
$('pause').onclick = () => setPaused(!paused);
$('next').onclick = () => day !== dailyKey() ? refreshDay() : showResult();
$('allow').onclick = () => { panel.close(); void playWith('camera'); };
$('fallback').onclick = () => { panel.close(); void playWith('manual'); };
$('lesson').onclick = () => {
  pausedByPanel = false;
  panel.close();
  if (kind === 'daily') changeKind('practice');
  endCurrent();
  lesson = true;
  void playWith('manual');
};
$('again').onclick = () => {
  panel.close();
  if (day !== dailyKey()) { refreshDay(); return; }
  if (kind === 'daily' && (result.result === 'win' || daily.load(day)?.runs.length >= MAX_ATTEMPTS)) { changeKind('practice'); return; }
  if (input === 'camera' || result?.input === 'camera') requestCamera();
  else void playWith('manual');
};
$('copy').onclick = async () => {
  const runs = daily.load(day)?.runs ?? [];
  const marks = runs.map(run => run.result === 'win' ? '★' : '×').join(' ');
  const text = 'Fingertip Balance · ' + day + ' · ' + marks +
    (result.seconds != null ? ' · ' + formatSeconds(result.seconds) + 's' : '') + '\n' + location.origin;
  try { await navigator.clipboard.writeText(text); $('copied').textContent = 'Result copied'; }
  catch { $('copied').textContent = text; }
};
panel.onclose = () => {
  if (pausedByPanel && !document.hidden) setPaused(false);
  if (phase==='idle') updateDisplay();
  pausedByPanel = false;
};

$('manual').addEventListener('click', () => void playWith('manual'));
$('exit').addEventListener('click', () => endCurrent());
$('toss').addEventListener('click', toss);
$('narrow').addEventListener('click', () => {
  if (!aim) return;
  aim.width = aim.width > 145 ? 110 : surface(course.spawn).length;
  $('narrow').textContent = aim.width > 145 ? 'Narrow' : 'Widen';
});

const manualKeys = new Set(['w', 'a', 's', 'd', 'q', 'e', 'arrowleft', 'arrowright', 'arrowup']);
window.addEventListener('keydown', event => {
  if (panel.open) return;
  if (event.key === 'Escape' && ['playing','recovering'].includes(phase)) setPaused(!paused);
  if (paused) return;
  const key = event.key.toLowerCase();
  if (input !== 'manual' || phase !== 'playing' || !manualKeys.has(key) || event.metaKey || event.ctrlKey || event.altKey) return;
  event.preventDefault();
  if (key === 'arrowup') {
    if (!event.repeat) toss();
  } else keys.add(key);
});
window.addEventListener('keyup', event => keys.delete(event.key.toLowerCase()));
window.addEventListener('blur', () => keys.clear());

for (const [id, key] of [['tilt-left', 'arrowleft'], ['tilt-right', 'arrowright']]) {
  const button = $(id);
  button.addEventListener('pointerdown', event => {
    button.setPointerCapture(event.pointerId);
    keys.add(key);
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) {
    button.addEventListener(event, () => keys.delete(key));
  }
  button.addEventListener('keydown', event => {
    if (event.key === ' ' || event.key === 'Enter') keys.add(key);
  });
  button.addEventListener('keyup', () => keys.delete(key));
}

stage.addEventListener('pointerdown', event => {
  if (paused || phase !== 'playing' || input !== 'manual' || drag) return;
  stage.setPointerCapture(event.pointerId);
  drag = { point: arenaPoint(event), id: event.pointerId };
});
stage.addEventListener('pointermove', event => {
  if (!drag || event.pointerId !== drag.id || phase !== 'playing' || keyboardMoved) return;
  const next = arenaPoint(event);
  aim.x += next.x - drag.point.x;
  aim.y += next.y - drag.point.y;
  drag.point = next;
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  stage.addEventListener(type, event => {
    if (drag?.id === event.pointerId) drag = null;
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && phase === 'playing') setPaused(true);
  if (!document.hidden && phase === 'ready' && input === 'manual') readyAt = performance.now();
  if (document.hidden && input === 'camera') {
    if (phase === 'playing') pauseTracking();
    readyAt = null;
    tips = [];
    videoFrame = -1;
  }
  lastFrame = null;
});
window.addEventListener('pagehide', () => endCurrent());
window.addEventListener('storage', event => {
  if (kind === 'daily' && (event.key === 'fingertip-course/' + day || event.key === null)) {
    updateUI();
    restoreDaily();
  }
});

new ResizeObserver(resize).observe(canvas);
resize();
showCourse();
updateUI();
restoreDaily();
requestAnimationFrame(tick);
