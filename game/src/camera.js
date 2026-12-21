// camera.js — the chase camera and the one projection everything uses.
//
// The camera trails behind and above the Emberwing, easing toward the
// plane's heading instead of snapping to it, so turns feel like the world
// swinging around a steady pilot. Speed widens the field of view a touch:
// fast flight literally opens up at the edges. Every 3D thing on screen —
// terrain, rings, runway, clouds — goes through project() so they can
// never disagree about where anything is.

export class ChaseCamera {
  constructor() {
    this.x = 0; this.y = 200; this.z = 0;
    this.heading = 0;      // smoothed, lags the plane in a turn
    this.pitch = 0;        // smoothed look angle
    this.fovBoost = 0;     // 0..1, grows with airspeed
    this.shake = 0;        // impact rattle, decays fast
  }

  snapTo(plane) {
    this.heading = plane.heading;
    this.pitch = plane.pitch;
    this.place(plane, 0);
  }

  place(plane, dt) {
    // Sit back far enough that the whole airframe fits low in the frame
    // with the next ring clear above it.
    const back = 46 + plane.speed * 0.16;
    const up = 13 + plane.speed * 0.03;
    const fx = Math.sin(this.heading), fz = -Math.cos(this.heading);
    this.x = plane.x - fx * back;
    this.z = plane.z - fz * back;
    this.y = plane.y + up - plane.pitch * 18;
    if (this.shake > 0.01) {
      this.x += (Math.random() - 0.5) * this.shake;
      this.y += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.pow(0.02, dt || 0.016);
    }
  }

  follow(plane, dt) {
    // Shortest-arc easing: the camera catches up over about half a second,
    // which reads as weight without ever fighting the controls.
    let dh = plane.heading - this.heading;
    while (dh > Math.PI) dh -= Math.PI * 2;
    while (dh < -Math.PI) dh += Math.PI * 2;
    const k = 1 - Math.pow(0.0015, dt);
    this.heading += dh * k;
    this.pitch += (plane.pitch - this.pitch) * (1 - Math.pow(0.01, dt));
    const targetBoost = Math.max(0, Math.min(1, (plane.speed - 55) / 55));
    this.fovBoost += (targetBoost - this.fovBoost) * Math.min(1, dt * 2.2);
    this.place(plane, dt);
  }

  // Focal length in pixels for a frame of this size. The base value keeps
  // the horizon calm; the boost stretches the edges when the throttle is
  // wide open.
  focal(width) {
    return width * (0.86 - this.fovBoost * 0.16);
  }

  horizonY(height) {
    return height * 0.46 + this.pitch * height * 0.55;
  }

  // World point -> screen point. Returns null behind the camera; `depth`
  // is metres ahead, `scale` turns metres into pixels at that depth.
  project(wx, wy, wz, width, height) {
    const dx = wx - this.x, dy = wy - this.y, dz = wz - this.z;
    const sinH = Math.sin(this.heading), cosH = Math.cos(this.heading);
    const ahead = dx * sinH - dz * cosH;
    if (ahead < 4) return null;
    const right = dx * cosH + dz * sinH;
    const focal = this.focal(width);
    return {
      x: width / 2 + (right / ahead) * focal,
      y: this.horizonY(height) - (dy / ahead) * focal,
      depth: ahead,
      scale: focal / ahead,
    };
  }
}

// Speed lines: short streaks rushing past the frame edges. They only show
// when the plane is genuinely fast, and they are drawn in screen space so
// they cost nothing and never hide the instruments.
export function drawSpeedLines(ctx, width, height, speed, time) {
  const strength = Math.max(0, Math.min(1, (speed - 62) / 48));
  if (strength <= 0.02) return;
  ctx.save();
  ctx.strokeStyle = `rgba(255,240,214,${0.34 * strength})`;
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  const cx = width / 2, cy = height * 0.52;
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + 0.13;
    // Each streak lives on a loop: born near the middle distance, rushing
    // outward and fading. The offset is seeded per streak.
    const phase = (time * (0.9 + strength) + i * 0.618) % 1;
    const r0 = Math.min(width, height) * (0.34 + phase * 0.5);
    const r1 = r0 + 26 + phase * 90 * strength;
    ctx.globalAlpha = Math.sin(phase * Math.PI) * strength;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * r0 * 1.35, cy + Math.sin(angle) * r0);
    ctx.lineTo(cx + Math.cos(angle) * r1 * 1.35, cy + Math.sin(angle) * r1);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;
}
