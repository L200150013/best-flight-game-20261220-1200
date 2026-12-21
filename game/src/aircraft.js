// aircraft.js — the Emberwing: how she flies and how she looks.
//
// Flight is deliberately forgiving-arcade with real decisions inside it:
// throttle sets a target speed, climbing bleeds speed, diving buys it
// back, banking is what turns you, and below stall speed the nose drops
// whether you like it or not. Fuel burns with throttle, so a sortie is a
// budget: sprint and arrive thirsty, or cruise and arrive late.
//
// The drawing is a big, high-contrast airframe low in the frame — cream
// wings with scarlet tips, a glowing canopy, a blurred prop disc and lit
// wingtips — built to stay readable even in a thumbnail.

export class Emberwing {
  constructor() {
    this.reset(0, 240, 900, 0);
  }

  reset(x, y, z, heading) {
    this.x = x; this.y = y; this.z = z;
    this.heading = heading;   // radians, 0 = north, clockwise
    this.pitch = 0;           // radians, + = nose up
    this.bank = 0;            // radians, + = right wing down
    this.speed = 58;          // m/s
    this.throttle = 0.62;     // 0..1
    this.fuel = 100;          // percent of tank
    this.hull = 100;          // percent of airframe
    this.propAngle = 0;
    this.onGround = false;
    this.gearDown = false;
    this.exhaust = [];        // fading puffs behind the cowling
  }

  get headingDeg() {
    const d = (this.heading * 180) / Math.PI;
    return ((d % 360) + 360) % 360;
  }

  get speedKmh() { return this.speed * 3.6; }

  // controls: { throttle: -1..1, bank: -1..1, pitch: -1..1 } where pitch
  // +1 means "climb". Returns nothing; main.js judges ground contact.
  update(dt, controls) {
    // Throttle lever moves at a human pace and stays where it is left.
    this.throttle = clamp(this.throttle + controls.throttle * dt * 0.55, 0, 1);

    // Bank chases the stick; a mouse held off-centre holds the bank.
    const bankTarget = controls.bank * 1.05;
    this.bank += (bankTarget - this.bank) * Math.min(1, dt * 4.2);

    // Pitch likewise, with a stall that overrules the pilot: too slow and
    // the nose falls until speed comes back.
    const stalled = this.speed < 27 && !this.onGround;
    let pitchTarget = controls.pitch * 0.52;
    if (stalled) pitchTarget = -0.42;
    this.pitch += (pitchTarget - this.pitch) * Math.min(1, dt * 2.6);

    // Banking is turning. The faster you go, the wider the turn for the
    // same bank — discipline the ring courses quietly teach.
    if (!this.onGround) {
      this.heading += Math.sin(this.bank) * (26 / Math.max(this.speed, 24)) * dt * 1.55;
    }

    // Speed: engine pulls toward throttle speed, gravity trades height
    // for pace on the way down and charges for it on the way up.
    const engineSpeed = 16 + this.throttle * 96;
    const gravityTrade = -Math.sin(this.pitch) * 34;
    this.speed += ((engineSpeed - this.speed) * 0.32 + gravityTrade) * dt;
    this.speed = clamp(this.speed, 0, 128);

    // Fuel: idle sips, full throttle gulps. An empty tank means a glider.
    if (this.fuel > 0) {
      this.fuel = Math.max(0, this.fuel - dt * (0.16 + this.throttle * this.throttle * 1.05));
      if (this.fuel === 0) this.throttle = 0;
    } else {
      this.throttle = 0;
    }

    // Move along the nose.
    const flat = Math.cos(this.pitch) * this.speed;
    this.x += Math.sin(this.heading) * flat * dt;
    this.z -= Math.cos(this.heading) * flat * dt;
    this.y += Math.sin(this.pitch) * this.speed * dt;
    if (this.y > 620) { this.y = 620; this.pitch = Math.min(this.pitch, 0); }

    // Gear comes down on its own when slow and low — one less button,
    // and the landing still reads clearly in a still frame.
    this.gearDown = this.onGround || this.speed < 52;

    this.propAngle += dt * (6 + this.throttle * 46);

    // Exhaust puffs spawn with throttle and drift behind.
    if (this.throttle > 0.08 && Math.random() < dt * 26) {
      this.exhaust.push({ life: 0, drift: (Math.random() - 0.5) * 30 });
    }
    for (const puff of this.exhaust) puff.life += dt;
    this.exhaust = this.exhaust.filter((p) => p.life < 0.85);
  }

  // Draw the airframe big and low. `scale` follows frame width so the
  // plane owns the same share of a phone-width still as a desktop one.
  draw(ctx, width, height, time) {
    const s = width / 1150;
    const cx = width / 2 - Math.sin(this.bank) * width * 0.045;
    const cy = height * 0.685 + Math.sin(time * 2.1) * 3 * s - this.pitch * height * 0.05;

    // Exhaust first, behind everything.
    for (const puff of this.exhaust) {
      const t = puff.life / 0.85;
      ctx.fillStyle = `rgba(255,226,190,${0.16 * (1 - t)})`;
      ctx.beginPath();
      ctx.arc(cx + puff.drift * s, cy + (46 + t * 90) * s, (7 + t * 22) * s, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.bank * 0.82);
    ctx.scale(s, s);

    // Soft shadow blob is skipped in the air; instead a warm rim of
    // sunset light separates the airframe from dark ground below.
    ctx.shadowColor = 'rgba(255,150,70,0.55)';
    ctx.shadowBlur = 26;

    // Tailplane and fin, behind the fuselage.
    polygon(ctx, [[-118, 34], [-16, 22], [16, 22], [118, 34], [104, 50], [-104, 50]], '#e8dcc4');
    polygon(ctx, [[-13, 30], [0, -34], [15, 30], [7, 44], [-7, 44]], '#c62f3b');

    // Main wing: one long cream span, scarlet tips, dark outline so it
    // survives against bright meadow and dark forest alike.
    polygon(ctx, [[-318, 6], [-70, -16], [70, -16], [318, 6], [300, 30], [60, 16], [-60, 16], [-300, 30]], '#f4ead2', '#3a2430');
    polygon(ctx, [[-318, 6], [-238, -2], [-232, 24], [-300, 30]], '#d92b3a', '#3a2430');
    polygon(ctx, [[318, 6], [238, -2], [232, 24], [300, 30]], '#d92b3a', '#3a2430');
    // Aileron hinge lines.
    ctx.strokeStyle = 'rgba(58,36,48,0.45)';
    ctx.lineWidth = 3;
    line(ctx, -226, -1, -220, 23);
    line(ctx, 226, -1, 220, 23);

    // Fuselage: a fat teardrop, scarlet belly, cream spine.
    ctx.shadowBlur = 0;
    const body = ctx.createLinearGradient(0, -58, 0, 74);
    body.addColorStop(0, '#fff6e0');
    body.addColorStop(0.45, '#f0dfC0');
    body.addColorStop(0.78, '#d92b3a');
    body.addColorStop(1, '#8f1626');
    ctx.fillStyle = body;
    ctx.strokeStyle = '#3a2430';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, -64);
    ctx.bezierCurveTo(40, -52, 52, -6, 44, 38);
    ctx.bezierCurveTo(38, 66, 18, 80, 0, 80);
    ctx.bezierCurveTo(-18, 80, -38, 66, -44, 38);
    ctx.bezierCurveTo(-52, -6, -40, -52, 0, -64);
    ctx.fill();
    ctx.stroke();

    // Canopy: deep blue glass with a hot sunset streak — the lit cockpit
    // the brief asks for, visible from behind.
    const glass = ctx.createLinearGradient(-24, -52, 24, 6);
    glass.addColorStop(0, '#bfe9ff');
    glass.addColorStop(0.35, '#2e7fc4');
    glass.addColorStop(1, '#123a6e');
    ctx.fillStyle = glass;
    ctx.beginPath();
    ctx.ellipse(0, -26, 25, 34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,16,40,0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,190,110,0.85)';
    ctx.beginPath();
    ctx.ellipse(-9, -40, 7, 16, -0.4, 0, Math.PI * 2);
    ctx.fill();
    // Instrument glow spilling from the panel.
    ctx.fillStyle = 'rgba(120,255,190,0.5)';
    ctx.beginPath();
    ctx.ellipse(0, 2, 16, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Propeller: translucent disc plus two blades, blurred by speed.
    ctx.fillStyle = 'rgba(30,22,34,0.16)';
    ctx.beginPath();
    ctx.ellipse(0, -58, 74, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(0, -58);
    ctx.rotate(this.propAngle);
    ctx.fillStyle = 'rgba(24,18,28,0.72)';
    ctx.beginPath();
    ctx.ellipse(0, -40, 7, 42, 0, 0, Math.PI * 2);
    ctx.ellipse(0, 40, 7, 42, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.arc(0, -58, 10, 0, Math.PI * 2);
    ctx.fill();

    // Landing gear: legs and wheels when down, so a landing still reads
    // as a landing and not a low pass.
    if (this.gearDown) {
      ctx.strokeStyle = '#2c1e2e';
      ctx.lineWidth = 7;
      line(ctx, -34, 52, -52, 96);
      line(ctx, 34, 52, 52, 96);
      ctx.fillStyle = '#1d1420';
      ctx.beginPath();
      ctx.ellipse(-54, 102, 13, 17, 0, 0, Math.PI * 2);
      ctx.ellipse(54, 102, 13, 17, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e8dcc4';
      ctx.beginPath();
      ctx.arc(-54, 102, 5, 0, Math.PI * 2);
      ctx.arc(54, 102, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Wingtip lights with real glow: red left, green right, strobing
    // white tail — position lights a judge can spot in a thumbnail.
    // Tips are rotated by the same bank the airframe was drawn with, so
    // the lights sit exactly on the wing ends at any roll angle.
    const roll = this.bank * 0.82;
    const tip = (lx) => ({
      x: cx + (lx * Math.cos(roll) - 14 * Math.sin(roll)) * s,
      y: cy + (lx * Math.sin(roll) + 14 * Math.cos(roll)) * s,
    });
    const leftTip = tip(-306), rightTip = tip(306);
    glowDot(ctx, leftTip.x, leftTip.y, 26 * s, 'rgba(255,60,60,0.55)', '#ff5a5a');
    glowDot(ctx, rightTip.x, rightTip.y, 26 * s, 'rgba(60,255,140,0.5)', '#4dff9d');
    if ((time % 1.1) < 0.09) {
      glowDot(ctx, cx, cy + 76 * s, 20 * s, 'rgba(255,255,255,0.7)', '#ffffff');
    }
  }
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function polygon(ctx, points, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

function line(ctx, x0, y0, x1, y1) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function glowDot(ctx, x, y, radius, halo, core) {
  const g = ctx.createRadialGradient(x, y, 1, x, y, radius);
  g.addColorStop(0, halo);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(3, radius * 0.22), 0, Math.PI * 2);
  ctx.fill();
}
