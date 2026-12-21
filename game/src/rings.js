// rings.js — the glowing gates and the home strip.
//
// A ring is a fat torus of light hung in the sky: thick gold stroke, a
// white-hot core line, chevrons pointing through it, and a distance tag.
// It is drawn as a projected 3D circle so it foreshortens honestly as you
// approach off-axis, and it pulses so the eye finds it before the HUD.
// The runway is asphalt with threshold bars, centreline dashes and edge
// lights that burn brighter as the light fails.

import { RUNWAY } from './terrain.js';

export const RING_RADIUS = 58; // metres — a barn door, on purpose

// One ring: centre, the heading you should be flying through it, and a
// state the mission layer flips as you thread or miss it.
export function makeRing(x, y, z, heading) {
  return { x, y, z, heading, done: false };
}

export function ringDistance(ring, plane) {
  const dx = ring.x - plane.x, dy = ring.y - plane.y, dz = ring.z - plane.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// Points around the ring's rim in world space. The ring faces its course
// heading, so the rim lies in the plane spanned by "right" and "up".
function rimPoints(ring, segments = 44) {
  const rx = Math.cos(ring.heading), rz = Math.sin(ring.heading);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const side = Math.cos(a) * RING_RADIUS;
    const up = Math.sin(a) * RING_RADIUS;
    pts.push([ring.x + rx * side, ring.y + up, ring.z + rz * side]);
  }
  return pts;
}

export function drawRing(ctx, camera, ring, width, height, style, time) {
  // style: 'active' (next gate), 'ahead' (later gates), 'done'
  const centre = camera.project(ring.x, ring.y, ring.z, width, height);
  if (!centre || centre.depth > 2600) return null;
  if (style === 'done' && centre.depth > 850) return centre;

  const pulse = style === 'active' ? 1 + Math.sin(time * 4.2) * 0.045 : 1;
  const pts = rimPoints(ring).map(([x, y, z]) => {
    const px = ring.x + (x - ring.x) * pulse;
    const py = ring.y + (y - ring.y) * pulse;
    const pz = ring.z + (z - ring.z) * pulse;
    return camera.project(px, py, pz, width, height);
  });
  if (pts.some((p) => !p)) return centre;

  const path = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  };

  if (style === 'done') {
    ctx.strokeStyle = 'rgba(110,255,170,0.4)';
    ctx.lineWidth = Math.max(2, centre.scale * 2.2);
    path(); ctx.stroke();
    return centre;
  }

  const active = style === 'active';
  // Outer halo, main band, hot core: three strokes read as one fat tube
  // of light even shrunk to a contact-sheet thumbnail.
  ctx.lineJoin = 'round';
  ctx.strokeStyle = active ? 'rgba(255,150,40,0.30)' : 'rgba(255,170,80,0.14)';
  ctx.lineWidth = Math.max(6, centre.scale * (active ? 13 : 8));
  path(); ctx.stroke();
  ctx.strokeStyle = active ? '#ffb02e' : 'rgba(255,176,46,0.55)';
  ctx.lineWidth = Math.max(4, centre.scale * (active ? 7.5 : 4.5));
  path(); ctx.stroke();
  ctx.strokeStyle = active ? '#fff3cf' : 'rgba(255,243,207,0.6)';
  ctx.lineWidth = Math.max(1.6, centre.scale * 2.4);
  path(); ctx.stroke();

  if (active) {
    // Chevrons inside the gate pointing the way through, plus corner
    // brackets like a targeting reticle — the goal, unmistakable.
    const r = RING_RADIUS * centre.scale * pulse;
    ctx.strokeStyle = 'rgba(255,220,150,0.95)';
    ctx.lineWidth = Math.max(3, centre.scale * 2.6);
    ctx.lineCap = 'round';
    for (const f of [-0.3, 0.02, 0.34]) {
      const yy = centre.y + f * r;
      const w = r * 0.2, h = r * 0.13;
      ctx.beginPath();
      ctx.moveTo(centre.x - w, yy - h);
      ctx.lineTo(centre.x, yy + h * 0.4);
      ctx.lineTo(centre.x + w, yy - h);
      ctx.stroke();
    }
    const b = r * 1.18, arm = Math.min(34, r * 0.34);
    ctx.strokeStyle = 'rgba(255,240,200,0.85)';
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(centre.x + sx * b - sx * arm, centre.y + sy * b);
      ctx.lineTo(centre.x + sx * b, centre.y + sy * b);
      ctx.lineTo(centre.x + sx * b, centre.y + sy * b - sy * arm);
      ctx.stroke();
    }
    // Distance tag under the gate, big enough to survive downscaling.
    const label = `${Math.round(centre.depth)} m`;
    ctx.font = `800 ${Math.max(20, Math.min(34, centre.scale * 15))}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(26,10,34,0.85)';
    ctx.strokeText(label, centre.x, centre.y - r - 22);
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText(label, centre.x, centre.y - r - 22);
  }
  return centre;
}

// An off-screen arrow when the next gate is behind or beside you, so the
// mission never becomes a search party.
export function drawGateArrow(ctx, width, height, bearingError, time) {
  if (Math.abs(bearingError) < 0.5) return;
  const side = bearingError > 0 ? 1 : -1;
  const x = width / 2 + side * width * 0.4;
  const y = height * 0.42 + Math.sin(time * 5) * 5;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(side * Math.PI / 2);
  ctx.fillStyle = '#ffb02e';
  ctx.strokeStyle = 'rgba(26,10,34,0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -26); ctx.lineTo(20, 14); ctx.lineTo(6, 14);
  ctx.lineTo(6, 30); ctx.lineTo(-6, 30); ctx.lineTo(-6, 14); ctx.lineTo(-20, 14);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
}

// The strip: dark asphalt slab, white threshold piano keys, centreline
// dashes, touchdown markers, and amber edge lights. Drawn as projected
// quads so it lies in the world with everything else.
export function drawRunway(ctx, camera, width, height, time) {
  const { x, z, length, width: w, elevation } = RUNWAY;
  const y = elevation + 0.6;
  const quad = (x0, z0, x1, z1, fill) => {
    const corners = [
      camera.project(x0, y, z0, width, height),
      camera.project(x1, y, z0, width, height),
      camera.project(x1, y, z1, width, height),
      camera.project(x0, y, z1, width, height),
    ];
    if (corners.some((c) => !c)) return;
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(corners[0].x, corners[0].y);
    for (let i = 1; i < 4; i++) ctx.lineTo(corners[i].x, corners[i].y);
    ctx.closePath();
    ctx.fill();
  };

  // Apron of pale gravel, then the asphalt itself.
  quad(x - w / 2 - 16, z - length / 2 - 26, x + w / 2 + 16, z + length / 2 + 26, '#b8a888');
  quad(x - w / 2, z - length / 2, x + w / 2, z + length / 2, '#33313d');

  // Threshold bars at both ends.
  for (const end of [-1, 1]) {
    const zc = z + end * (length / 2 - 16);
    for (let i = -2; i <= 2; i++) {
      quad(x + i * 7 - 2.2, zc - 11, x + i * 7 + 2.2, zc + 11, '#f2ead8');
    }
  }
  // Centreline dashes and touchdown zone marks.
  for (let d = -length / 2 + 44; d < length / 2 - 30; d += 44) {
    quad(x - 1.1, z + d, x + 1.1, z + d + 22, 'rgba(242,234,216,0.92)');
  }
  for (const end of [-1, 1]) {
    for (const side of [-1, 1]) {
      const zc = z + end * (length / 2 - 74);
      quad(x + side * 9 - 2.4, zc - 13, x + side * 9 + 2.4, zc + 13, '#f2ead8');
    }
  }

  // Edge lights: amber dots with halos, plus green threshold lights.
  const light = (lx, lz, colour, halo) => {
    const p = camera.project(lx, y + 1.2, lz, width, height);
    if (!p || p.depth > 2200) return;
    const r = Math.max(2.2, p.scale * 2.6);
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 4);
    g.addColorStop(0, halo);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(p.x - r * 4, p.y - r * 4, r * 8, r * 8);
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (let d = -length / 2; d <= length / 2; d += 46) {
    light(x - w / 2 - 3, z + d, '#ffc46b', 'rgba(255,170,60,0.5)');
    light(x + w / 2 + 3, z + d, '#ffc46b', 'rgba(255,170,60,0.5)');
  }
  const blink = (time % 1.4) < 0.75;
  for (let i = -2; i <= 2; i++) {
    light(x + i * 8, z - length / 2 - 4, blink ? '#4dff9d' : '#1d7a4a', 'rgba(60,255,140,0.45)');
    light(x + i * 8, z + length / 2 + 4, '#ff5a5a', 'rgba(255,80,80,0.45)');
  }
}
