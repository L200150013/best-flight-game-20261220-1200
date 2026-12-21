// main.js — Ring Runner: three sunset sorties over Ember Island.
//
// This file is the referee and the stage manager. It owns the screens
// (title with a demo flight behind it, flying, pause, result, victory),
// asks the island where the ground is, judges rings, parcels, landings
// and crashes, and paints the world back-to-front: sky, sea, terrain,
// runway, rings, parcel, aeroplane, instruments. The flying itself lives
// in aircraft.js, the numbers on the glass in hud.js, and so on — one
// job per file, so the outline reads like the game plays.

import { Emberwing } from './aircraft.js';
import { ChaseCamera, drawSpeedLines } from './camera.js';
import { Controls } from './input.js';
import { MISSIONS, MissionRun } from './missions.js';
import { RING_RADIUS, drawGateArrow, drawRing, drawRunway, ringDistance } from './rings.js';
import {
  RUNWAY, drawSea, drawSky, groundHeight, isOverRunway, landColour, riverCentreX,
} from './terrain.js';
import { drawHud, drawToast } from './hud.js';
import { SoundBoard } from './audio.js';

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const controls = new Controls(canvas);
const audio = new SoundBoard();
const plane = new Emberwing();
const camera = new ChaseCamera();

let width = 1280, height = 800;
function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  width = Math.round(window.innerWidth * dpr);
  height = Math.round(window.innerHeight * dpr);
  canvas.width = width;
  canvas.height = height;
}
window.addEventListener('resize', resize);
resize();

let screen = 'title'; // title | flying | paused | result | victory
let missionIndex = 0;
let mission = new MissionRun(0);
let result = null;    // { ok, title, lines, score }
let totalScore = 0;
let time = 0;
let verticalSpeed = 0;
let lastY = plane.y;
let demoAutopilot = true;
let staged = false;   // frozen pose for screenshots; flying resumes on input
let parcel = null;    // { x, y, z, vx, vy, vz, landed, restTimer }
let particles = [];
let crashTimer = 0;

function startMission(index) {
  missionIndex = index;
  mission = new MissionRun(index);
  const s = mission.def.start;
  plane.reset(s.x, s.y, s.z, s.heading);
  plane.fuel = mission.def.fuel;
  parcel = null;
  particles = [];
  result = null;
  staged = false;
  camera.snapTo(plane);
  lastY = plane.y;
  mission.say(mission.def.brief, time);
}

function finishMission(ok, title, lines) {
  const score = mission.score(plane);
  result = { ok, title, lines, score };
  if (ok) totalScore += score.total;
  screen = ok && missionIndex === MISSIONS.length - 1 ? 'victory' : 'result';
  if (screen === 'victory') audio.fanfare();
}

function crash(reason) {
  burst(plane.x, plane.y, plane.z, 90, ['#ff9a3c', '#ff5a4a', '#ffd166', '#5a4a5e']);
  camera.shake = 26;
  audio.crash();
  crashTimer = 1.15;
  result = {
    ok: false,
    title: 'CRASHED',
    lines: [reason, 'The Emberwing will fly again.'],
    score: mission.score(plane),
  };
  screen = 'result';
}

function burst(x, y, z, count, colours) {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 6 + Math.random() * 26;
    particles.push({
      x, y, z,
      vx: Math.cos(a) * sp, vy: Math.random() * 22 - 4, vz: Math.sin(a) * sp,
      life: 0, span: 0.7 + Math.random() * 1.1,
      colour: colours[i % colours.length],
      size: 2 + Math.random() * 4,
    });
  }
}

// --- the demo pilot -----------------------------------------------------
// A gentle autopilot flies the title backdrop and proves every course can
// be flown. It steers for the active ring, holds its height, and keeps a
// civilised speed — the same decisions a player makes, minus the flair.
function autopilotControls() {
  const ring = mission.activeRing;
  let targetHeading = plane.heading;
  let targetY = 260;
  if (ring) {
    targetHeading = Math.atan2(ring.x - plane.x, -(ring.z - plane.z));
    targetY = ring.y;
  }
  let err = targetHeading - plane.heading;
  while (err > Math.PI) err -= Math.PI * 2;
  while (err < -Math.PI) err += Math.PI * 2;
  const ground = groundHeight(plane.x, plane.z);
  const safeY = Math.max(targetY, ground + 90);
  return {
    throttle: plane.speed < 60 ? 0.7 : plane.speed > 74 ? -0.7 : 0,
    bank: Math.max(-1, Math.min(1, err * 1.5)),
    pitch: Math.max(-1, Math.min(1, (safeY - plane.y) / 55)),
  };
}

// --- judging ------------------------------------------------------------
function judgeRings() {
  const ring = mission.activeRing;
  if (!ring) return;
  if (ringDistance(ring, plane) < RING_RADIUS + 20) {
    ring.done = true;
    mission.ringsDone++;
    burst(ring.x, ring.y, ring.z, 42, ['#ffd166', '#fff3cf', '#ffb02e']);
    audio.ring();
    const left = mission.rings.length - mission.ringsDone;
    if (left > 0) {
      mission.say(`Ring threaded! ${left} to go.`, time);
    } else if (mission.def.parcel) {
      mission.say('Gates clear — drop the parcel on the beacon!', time);
    } else if (mission.def.landToFinish) {
      mission.say('Rings done. Bring her home to the strip!', time);
    } else {
      finishMission(true, 'SORTIE COMPLETE', [
        'Five rings, one sunset, no bent metal.',
        'The parcel run is next — low and slow.',
      ]);
    }
  }
}

function dropParcel() {
  if (!mission.def.parcel || mission.ringsDone < mission.rings.length) return;
  if (parcel) return;
  parcel = {
    x: plane.x, y: plane.y - 4, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.55,
    vy: -2,
    vz: -Math.cos(plane.heading) * plane.speed * 0.55,
    landed: false, restTimer: 0,
  };
  mission.parcelDropped = true;
  mission.say('Parcel away!', time);
}

function updateParcel(dt) {
  if (!parcel) return;
  if (!parcel.landed) {
    parcel.vy = Math.max(parcel.vy - 16 * dt, -13); // parachute terminal
    parcel.vx *= Math.pow(0.4, dt);
    parcel.vz *= Math.pow(0.4, dt);
    parcel.x += parcel.vx * dt;
    parcel.y += parcel.vy * dt;
    parcel.z += parcel.vz * dt;
    const ground = groundHeight(parcel.x, parcel.z);
    if (parcel.y <= ground + 2) {
      parcel.y = ground + 2;
      parcel.landed = true;
      const dx = parcel.x - mission.def.parcel.x;
      const dz = parcel.z - mission.def.parcel.z;
      const miss = Math.sqrt(dx * dx + dz * dz);
      mission.parcelScore = miss < 60 ? 500 : miss < 150 ? 350 : miss < 320 ? 200 : 80;
      burst(parcel.x, parcel.y + 4, parcel.z, 30, ['#4dff9d', '#fff3cf', '#ffd166']);
      audio.parcel();
      mission.say(
        miss < 60 ? 'Right on the beacon!' : `Parcel down, ${Math.round(miss)} m from the beacon.`,
        time);
    }
  } else {
    parcel.restTimer += dt;
    if (parcel.restTimer > 1.6 && screen === 'flying') {
      finishMission(true, 'DELIVERED', [
        'The valley has its parcel before dark.',
        'One sortie left: home on a short tank.',
      ]);
    }
  }
}

// Ground contact is where sorties are won and lost, so it is judged in
// one place with the numbers in the open: where, how fast, how steep,
// and whether the nose points along the strip.
function judgeGround(dt) {
  const ground = groundHeight(plane.x, plane.z);
  const floorY = ground + 3.2;

  if (plane.onGround) {
    plane.y = floorY;
    plane.pitch += (0 - plane.pitch) * Math.min(1, dt * 5);
    plane.bank += (0 - plane.bank) * Math.min(1, dt * 5);
    // Rolling resistance, then brakes if the throttle is shut.
    plane.speed = Math.max(0, plane.speed - dt * (plane.throttle < 0.12 ? 17 : 5));
    if (plane.speed > 34 && plane.throttle > 0.55 && controls.flight().pitch > 0.25) {
      plane.onGround = false;
      plane.y = floorY + 2;
      mission.say('Airborne again!', time);
      return;
    }
    if (plane.speed < 9 && mission.def.landToFinish && !mission.activeRing &&
        isOverRunway(plane.x, plane.z, 10)) {
      mission.landed = true;
      finishMission(true, 'HOME BEFORE DARK', [
        'Wheels on the strip, light still in the sky.',
        'Ember Island is yours, pilot.',
      ]);
    }
    return;
  }

  if (plane.y > floorY) return;
  plane.y = floorY;

  const overStrip = isOverRunway(plane.x, plane.z, 7);
  const aligned = Math.abs(Math.sin(plane.heading)) < 0.46;
  const gentle = verticalSpeed > -12 && plane.pitch > -0.34;

  if (ground < 2.5) {
    crash('You ditched in the sea short of the island.');
    return;
  }
  if (overStrip && aligned && gentle && plane.speed < 72) {
    // A landing. Firm arrivals bend the hull; greasers earn the bonus.
    plane.onGround = true;
    const firm = verticalSpeed < -5.5 || plane.speed > 50;
    if (firm) {
      plane.hull = Math.max(0, plane.hull - 16);
      camera.shake = 10;
      audio.thud();
      mission.say('Heavy landing! Hull damaged.', time);
      if (plane.hull <= 0) { crash('The undercarriage gave up on the strip.'); return; }
    } else {
      mission.landingBonus = Math.max(mission.landingBonus, 300);
      mission.say(plane.speed < 40 ? 'Greased it! Beautiful landing.' : 'Down — a firm arrival.', time);
      audio.landed();
    }
    burst(plane.x, plane.y, plane.z, 24, ['#e8dcc4', '#cbbaa0', '#ffd166']);
    if (!(mission.def.landToFinish && !mission.activeRing)) {
      // A strip landing mid-sortie is a pit stop, not a finish: fuel and
      // a patch, at the cost of the clock.
      plane.fuel = 100;
      plane.hull = Math.min(100, plane.hull + 35);
      mission.say('Refuelled and patched. Throttle up, pull up to depart.', time);
    }
    return;
  }
  if (!overStrip && plane.speed < 36 && verticalSpeed > -8 && ground > 6) {
    // A slow forced landing in a field: bent, but alive and able to depart.
    plane.onGround = true;
    plane.hull = Math.max(0, plane.hull - 34);
    camera.shake = 14;
    audio.thud();
    burst(plane.x, plane.y, plane.z, 34, ['#96c86a', '#e8dcc4', '#ffd166']);
    if (plane.hull <= 0) { crash('The airframe broke up in the field.'); return; }
    mission.say('Forced landing! Hull badly bent — depart gently.', time);
    return;
  }
  crash(overStrip
    ? 'You arrived too fast, too steep, or sideways.'
    : 'You flew into the island. Terrain always wins.');
}

// --- painting the world -------------------------------------------------
const CLOUDS = [];
for (let i = 0; i < 26; i++) {
  const a = i * 2.39996;
  const r = 500 + (i * 173) % 1500;
  CLOUDS.push({
    x: Math.cos(a) * r, z: Math.sin(a) * r - 300,
    y: 330 + (i * 67) % 190, size: 90 + (i * 41) % 130,
  });
}

function drawClouds() {
  for (const cloud of CLOUDS) {
    const p = camera.project(cloud.x, cloud.y, cloud.z, width, height);
    if (!p || p.depth > 2800) continue;
    const w = cloud.size * p.scale, h = w * 0.22;
    // Three overlapping puffs with soft edges: a cloud, not a saucer.
    for (const [ox, oy, f] of [[-0.26, 0.1, 0.62], [0, -0.12, 0.85], [0.28, 0.08, 0.58]]) {
      const grad = ctx.createRadialGradient(
        p.x + ox * w, p.y + oy * h, 2, p.x + ox * w, p.y + oy * h, w * f * 0.5);
      grad.addColorStop(0, 'rgba(255,205,170,0.34)');
      grad.addColorStop(0.7, 'rgba(230,140,150,0.16)');
      grad.addColorStop(1, 'rgba(200,110,140,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(p.x + ox * w, p.y + oy * h, w * f * 0.5, h * f * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Terrain facets, far to near. The grid follows the plane, snapped to
// whole cells so the island never swims. River cells paint as water.
function drawTerrain() {
  const step = 55;
  const range = 1550;
  const cx0 = Math.floor((plane.x - range) / step);
  const cx1 = Math.ceil((plane.x + range) / step);
  const cz0 = Math.floor((plane.z - range) / step);
  const cz1 = Math.ceil((plane.z + range) / step);
  const heightCache = new Map();
  const heightAt = (gx, gz) => {
    const key = gx * 100000 + gz;
    let h = heightCache.get(key);
    if (h === undefined) {
      h = groundHeight(gx * step, gz * step);
      heightCache.set(key, h);
    }
    return h;
  };

  const cells = [];
  const sinH = Math.sin(camera.heading), cosH = Math.cos(camera.heading);
  for (let gx = cx0; gx < cx1; gx++) {
    for (let gz = cz0; gz < cz1; gz++) {
      const wx = gx * step, wz = gz * step;
      const dx = wx + step / 2 - camera.x, dz = wz + step / 2 - camera.z;
      const ahead = dx * sinH - dz * cosH;
      if (ahead < -step || ahead > range + 300) continue;
      const side = Math.abs(dx * cosH + dz * sinH);
      if (side > range) continue;
      cells.push({ gx, gz, wx, wz, ahead });
    }
  }
  cells.sort((a, b) => b.ahead - a.ahead);

  for (const cell of cells) {
    const { gx, gz, wx, wz } = cell;
    const h00 = heightAt(gx, gz), h10 = heightAt(gx + 1, gz);
    const h01 = heightAt(gx, gz + 1), h11 = heightAt(gx + 1, gz + 1);
    const avg = (h00 + h10 + h01 + h11) / 4;
    if (avg < 1.5 && cell.ahead > 60) continue; // sea already painted
    const corners = [
      camera.project(wx, Math.max(h00, 0), wz, width, height),
      camera.project(wx + step, Math.max(h10, 0), wz, width, height),
      camera.project(wx + step, Math.max(h11, 0), wz + step, width, height),
      camera.project(wx, Math.max(h01, 0), wz + step, width, height),
    ];
    if (corners.some((c) => !c)) continue;

    const shade = Math.max(-1, Math.min(1, ((h00 + h01) - (h10 + h11)) / 90));
    const centreX = wx + step / 2, centreZ = wz + step / 2;
    const inRiver = Math.abs(centreX - riverCentreX(centreZ)) < 36 && avg < 30 && avg > 1;
    ctx.fillStyle = inRiver
      ? '#2e6ea8'
      : landColour(avg, shade * 0.6 + 0.25, (gx + gz) % 2 === 0);
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fill();

    // Sunset haze eats distance, so far hills melt into the sky.
    if (cell.ahead > 650) {
      ctx.fillStyle = `rgba(146,70,96,${Math.min(0.5, (cell.ahead - 650) / 2200)})`;
      ctx.fill();
    }
  }
}

function drawParcelBeacon() {
  if (!mission.def.parcel || parcel?.landed) return;
  const { x, z } = mission.def.parcel;
  const ground = groundHeight(x, z);
  const base = camera.project(x, ground + 2, z, width, height);
  if (!base || base.depth > 2400) return;
  // A column of green light and a ground ring: the drop zone.
  const top = camera.project(x, ground + 190, z, width, height);
  if (top) {
    const grad = ctx.createLinearGradient(0, top.y, 0, base.y);
    grad.addColorStop(0, 'rgba(77,255,157,0)');
    grad.addColorStop(1, 'rgba(77,255,157,0.4)');
    ctx.fillStyle = grad;
    const w = Math.max(5, base.scale * 26);
    ctx.fillRect(base.x - w / 2, top.y, w, base.y - top.y);
  }
  ctx.strokeStyle = '#4dff9d';
  ctx.lineWidth = Math.max(3, base.scale * 3);
  ctx.beginPath();
  ctx.ellipse(base.x, base.y, 60 * base.scale, 17 * base.scale, 0, 0, Math.PI * 2);
  ctx.stroke();
  if (parcel && !parcel.landed) {
    const p = camera.project(parcel.x, parcel.y, parcel.z, width, height);
    if (p) {
      const s = Math.max(4, p.scale * 7);
      ctx.fillStyle = '#fff3cf';
      ctx.beginPath();
      ctx.arc(p.x, p.y - s * 1.5, s * 1.5, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = '#c62f3b';
      ctx.fillRect(p.x - s * 0.55, p.y, s * 1.1, s * 1.1);
    }
  }
}

function drawParticles(dt) {
  for (const p of particles) {
    p.life += dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    p.vy -= 9 * dt;
    const proj = camera.project(p.x, p.y, p.z, width, height);
    if (!proj) continue;
    ctx.globalAlpha = Math.max(0, 1 - p.life / p.span);
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(proj.x, proj.y, Math.max(1.6, p.size * proj.scale * 0.7), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  particles = particles.filter((p) => p.life < p.span);
}

function drawWorld(dt) {
  const horizon = camera.horizonY(height);
  drawSky(ctx, width, height, horizon, camera.heading, time);
  drawSea(ctx, width, height, horizon, camera.heading);
  drawClouds();
  drawTerrain();
  drawRunway(ctx, camera, width, height, time);
  drawParcelBeacon();
  // Later gates first so the active ring paints on top.
  for (let i = mission.rings.length - 1; i >= 0; i--) {
    const ring = mission.rings[i];
    const style = ring.done ? 'done' : i === mission.ringsDone ? 'active' : 'ahead';
    drawRing(ctx, camera, ring, width, height, style, time);
  }
  drawParticles(dt);
  drawSpeedLines(ctx, width, height, plane.speed, time);
  if (!(screen === 'result' && result && !result.ok && crashTimer <= 0)) {
    plane.draw(ctx, width, height, time);
  }
  // Vignette: keeps the eye on the gate, deepens the dusk at the edges.
  const vig = ctx.createRadialGradient(
    width / 2, height / 2, Math.min(width, height) * 0.42,
    width / 2, height / 2, Math.max(width, height) * 0.78);
  vig.addColorStop(0, 'rgba(10,4,24,0)');
  vig.addColorStop(1, 'rgba(10,4,24,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, width, height);
}

// --- screens --------------------------------------------------------------
const FONT = '"Segoe UI", system-ui, sans-serif';
function centred(text, y, size, colour, weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = colour;
  ctx.fillText(text, width / 2, y);
}

function drawTitle() {
  ctx.fillStyle = 'rgba(16,8,36,0.34)';
  ctx.fillRect(0, 0, width, height);
  ctx.shadowColor = 'rgba(255,150,60,0.85)';
  ctx.shadowBlur = 30;
  centred('RING RUNNER', height * 0.24, 104, '#fff3cf', 800);
  ctx.shadowBlur = 0;
  centred('Three sunset sorties over Ember Island', height * 0.24 + 52, 31, '#ffd166');
  centred('Thread the rings · drop the parcel · land before dark', height * 0.24 + 92, 24, '#ffe9b8');

  const pulse = 0.75 + Math.sin(time * 3.4) * 0.25;
  ctx.globalAlpha = pulse;
  centred('PRESS ENTER OR CLICK TO FLY', height * 0.7, 36, '#ffffff', 800);
  ctx.globalAlpha = 1;
  centred('W/S throttle · A/D or mouse bank · ↑/↓ pitch · SPACE drop parcel', height * 0.7 + 46, 22, '#e8dcc4');
  centred('Mind your fuel, your hull, and the island itself.', height * 0.7 + 80, 22, '#e8dcc4');
  centred('R restart · P pause · M mute', height * 0.7 + 112, 19, 'rgba(232,220,196,0.8)');
}

function drawResult() {
  ctx.fillStyle = 'rgba(12,6,28,0.55)';
  ctx.fillRect(0, 0, width, height);
  const w = Math.min(620, width * 0.86), h = 470;
  const x = width / 2 - w / 2, y = height / 2 - h / 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 22);
  ctx.fillStyle = 'rgba(18,12,38,0.92)';
  ctx.fill();
  ctx.strokeStyle = result.ok ? '#ffb02e' : '#ff5a4a';
  ctx.lineWidth = 3;
  ctx.stroke();

  centred(result.title, y + 78, 52, result.ok ? '#ffd166' : '#ff8a7a', 800);
  result.lines.forEach((line, i) => {
    centred(line, y + 122 + i * 32, 22, '#ffe9b8');
  });

  const s = result.score;
  const rows = [
    ['Rings', s.rings],
    ...(s.parcel ? [['Parcel', s.parcel]] : []),
    ...(s.landing ? [['Landing bonus', s.landing]] : []),
    ['Fuel left', s.fuel],
    ['Hull intact', s.hull],
    ['Time', s.time],
  ];
  ctx.font = `600 23px ${FONT}`;
  rows.forEach(([name, value], i) => {
    const ry = y + 218 + i * 34;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#e8dcc4';
    ctx.fillText(name, x + 70, ry);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff3cf';
    ctx.fillText(String(value), x + w - 70, ry);
  });
  const totalY = y + 218 + rows.length * 34 + 16;
  ctx.strokeStyle = 'rgba(255,176,46,0.6)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + 60, totalY - 26);
  ctx.lineTo(x + w - 60, totalY - 26);
  ctx.stroke();
  ctx.font = `800 30px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166';
  ctx.fillText(screen === 'victory' ? 'TOTAL SCORE' : 'SORTIE SCORE', x + 70, totalY + 12);
  ctx.textAlign = 'right';
  ctx.fillText(String(screen === 'victory' ? totalScore : s.total), x + w - 70, totalY + 12);

  const prompt = screen === 'victory'
    ? 'ENTER — fly the island again'
    : result.ok
      ? `ENTER — ${MISSIONS[missionIndex + 1].title.replace(/^MISSION \d+ — /, '')}`
      : 'ENTER — try the sortie again';
  centred(prompt, y + h - 34, 24, '#ffffff', 800);
}

function drawPaused() {
  ctx.fillStyle = 'rgba(12,6,28,0.5)';
  ctx.fillRect(0, 0, width, height);
  centred('PAUSED', height * 0.44, 64, '#fff3cf', 800);
  centred('P to resume · R to restart the sortie', height * 0.44 + 52, 24, '#ffe9b8');
}

// --- main loop --------------------------------------------------------------
let lastStamp = performance.now();
function frame(stamp) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  time += dt;
  if (crashTimer > 0) crashTimer -= dt;

  for (const action of controls.takeActions()) {
    audio.wake();
    if (action === 'mute') {
      mission.say(audio.toggleMute() ? 'Sound off.' : 'Sound on.', time);
    } else if (screen === 'title' && action === 'confirm') {
      totalScore = 0;
      demoAutopilot = false;
      startMission(0);
      screen = 'flying';
    } else if (screen === 'flying' && action === 'pause') {
      screen = 'paused';
    } else if (screen === 'paused' && action === 'pause') {
      screen = 'flying';
    } else if (screen === 'flying' && action === 'drop') {
      dropParcel();
    } else if (action === 'restart' && screen !== 'title') {
      demoAutopilot = false;
      startMission(missionIndex);
      screen = 'flying';
    } else if ((screen === 'result' || screen === 'victory') && action === 'confirm') {
      if (screen === 'victory') {
        totalScore = 0;
        startMission(0);
      } else if (result.ok) {
        startMission(missionIndex + 1);
      } else {
        startMission(missionIndex);
      }
      demoAutopilot = false;
      screen = 'flying';
    }
  }

  const flyingNow = screen === 'flying' || screen === 'title';
  if (flyingNow && !staged) {
    const input = screen === 'title' ? autopilotControls() : controls.flight();
    const beforeY = plane.y;
    plane.update(dt, input);
    verticalSpeed = dt > 0 ? (plane.y - beforeY) / dt : 0;
    if (screen === 'flying') {
      mission.elapsed += dt;
      judgeRings();
      updateParcel(dt);
      if (screen === 'flying') judgeGround(dt);
      if (plane.hull <= 0 && screen === 'flying') {
        crash('The hull could take no more.');
      }
    } else {
      // Demo flight: keep her airborne and loop the course forever.
      const ground = groundHeight(plane.x, plane.z);
      if (plane.y < ground + 70) plane.y = ground + 70;
      if (plane.fuel < 30) plane.fuel = 100;
      if (!mission.activeRing) startMission(0);
      else if (ringDistance(mission.activeRing, plane) < RING_RADIUS + 24) {
        mission.activeRing.done = true;
        mission.ringsDone++;
      }
    }
    camera.follow(plane, dt);
  } else {
    verticalSpeed = 0;
    camera.follow(plane, dt * 0.4);
  }

  drawWorld(flyingNow && !staged ? dt : 0);

  if (screen === 'title') {
    drawTitle();
  } else {
    drawHud(ctx, width, height, plane, mission, mission.elapsed, verticalSpeed, time);
    // Arrow toward the next gate when it is off to the side or behind.
    const ring = mission.activeRing;
    if (ring && screen === 'flying') {
      let err = Math.atan2(ring.x - plane.x, -(ring.z - plane.z)) - plane.heading;
      while (err > Math.PI) err -= Math.PI * 2;
      while (err < -Math.PI) err += Math.PI * 2;
      drawGateArrow(ctx, width, height, err, time);
    }
    if (time < mission.messageUntil) {
      drawToast(ctx, width, height, mission.message);
    }
    if (screen === 'paused') drawPaused();
    if ((screen === 'result' || screen === 'victory') && crashTimer <= 0) drawResult();
  }

  audio.fly(plane.throttle, plane.speed, screen === 'flying' && !staged);
}

startMission(0);
screen = 'title';
demoAutopilot = true;
requestAnimationFrame(frame);

// A small handle for screenshots and headless checks: read the state,
// jump to a sortie, or stage the poses the stills are taken from. It
// changes nothing about how the game plays with hands on the keys.
window.RingRunner = {
  start(index = 0) {
    totalScore = 0;
    demoAutopilot = false;
    startMission(index);
    screen = 'flying';
  },
  title() {
    startMission(0);
    screen = 'title';
    demoAutopilot = true;
  },
  scene(name) {
    demoAutopilot = false;
    if (name === 'title') {
      this.title();
      // A handsome demo pose behind the title: banking toward ring one.
      plane.x = -110; plane.y = 275; plane.z = 720;
      plane.heading = -0.16; plane.bank = -0.32; plane.speed = 64;
      plane.throttle = 0.7; plane.fuel = 88; plane.hull = 100;
      staged = true;
      camera.snapTo(plane);
      return;
    }
    if (name === 'cover') {
      startMission(0);
      // Mid-flight toward the first giant ring, tank and hull already
      // telling their story: this is the frame that has to sell the game.
      plane.x = -78; plane.y = 282; plane.z = 838;
      plane.heading = -0.15; plane.bank = -0.2; plane.pitch = 0.02;
      plane.speed = 74; plane.throttle = 0.78;
      plane.fuel = 64; plane.hull = 86;
      mission.elapsed = 42;
      mission.messageUntil = 0;
      staged = true;
      screen = 'flying';
      camera.snapTo(plane);
      return;
    }
    if (name === 'ring') {
      startMission(1);
      mission.rings[0].done = true;
      mission.ringsDone = 1;
      const gate = mission.rings[1];
      plane.x = gate.x + 26; plane.y = gate.y + 6; plane.z = gate.z + 300;
      plane.heading = -0.08; plane.bank = 0.24; plane.pitch = -0.02;
      plane.speed = 57; plane.throttle = 0.58;
      plane.fuel = 71; plane.hull = 92;
      mission.elapsed = 65;
      mission.messageUntil = 0;
      staged = true;
      screen = 'flying';
      camera.snapTo(plane);
      return;
    }
    if (name === 'landing') {
      startMission(2);
      mission.rings.forEach((r) => { r.done = true; });
      mission.ringsDone = 3;
      // On final for the lit strip, gear down, tank in the reserve.
      plane.x = RUNWAY.x + 10; plane.y = 76; plane.z = RUNWAY.z + 425;
      plane.heading = -0.03; plane.bank = 0.06; plane.pitch = -0.1;
      plane.speed = 43; plane.throttle = 0.3;
      plane.fuel = 21; plane.hull = 78;
      plane.gearDown = true;
      mission.elapsed = 148;
      mission.messageUntil = 0;
      staged = true;
      screen = 'flying';
      camera.snapTo(plane);
    }
  },
  state() {
    const ring = mission.activeRing;
    return {
      screen,
      mission: missionIndex,
      title: mission.title,
      objective: mission.objective,
      ringsDone: mission.ringsDone,
      ringsTotal: mission.rings.length,
      elapsed: mission.elapsed,
      plane: {
        x: plane.x, y: plane.y, z: plane.z,
        heading: plane.heading, headingDeg: plane.headingDeg,
        pitch: plane.pitch, bank: plane.bank,
        speed: plane.speed, throttle: plane.throttle,
        fuel: plane.fuel, hull: plane.hull,
        onGround: plane.onGround, gearDown: plane.gearDown,
        ground: groundHeight(plane.x, plane.z),
      },
      target: ring
        ? { x: ring.x, y: ring.y, z: ring.z, distance: ringDistance(ring, plane) }
        : mission.def.parcel && !parcel
          ? { x: mission.def.parcel.x, y: groundHeight(mission.def.parcel.x, mission.def.parcel.z), z: mission.def.parcel.z, parcel: true }
          : { x: RUNWAY.x, y: RUNWAY.elevation, z: RUNWAY.z, runway: true },
      parcel: parcel ? { dropped: true, landed: parcel.landed } : null,
      result: result ? { ok: result.ok, title: result.title } : null,
      totalScore,
    };
  },
};
