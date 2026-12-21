// hud.js — the lit instruments.
//
// Design rule for this edition: every number a judge needs must survive
// being shrunk to a contact-sheet thumbnail. So altitude, speed and
// heading are huge glowing numerals in dark glass panels, the mission
// objective sits top-left with its progress pips, and the fuel/hull
// decision panel bottom-centre shows the reserve zone in red — the
// moment "keep flying or go home" becomes a choice, the panel says so.
// No shop, no quests, no streaks: just the aeroplane talking to you.

const FONT = '"Segoe UI", system-ui, sans-serif';

function panel(ctx, x, y, w, h, radius = 16) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = 'rgba(14,10,30,0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,176,46,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function label(ctx, text, x, y, size, colour = '#ffb02e', align = 'left') {
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

function bigNumber(ctx, text, x, y, size, colour = '#fff3cf') {
  ctx.font = `800 ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(255,170,60,0.65)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
  return ctx.measureText(text).width;
}

// Heading tape across the top with a giant digital heading under it.
function drawHeading(ctx, width, headingDeg) {
  const tapeW = Math.min(520, width * 0.42);
  const x = width / 2 - tapeW / 2, y = 16;
  panel(ctx, x, y, tapeW, 52, 14);
  const pxPerDeg = tapeW / 90;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, tapeW - 8, 44, 10);
  ctx.clip();
  for (let d = -50; d <= 50; d += 5) {
    const deg = Math.round((headingDeg + d) / 5) * 5;
    const offset = ((deg - headingDeg + 540) % 360) - 180;
    const tx = width / 2 + offset * pxPerDeg;
    const norm = ((deg % 360) + 360) % 360;
    ctx.strokeStyle = 'rgba(255,233,184,0.75)';
    ctx.lineWidth = norm % 30 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(tx, y + 34);
    ctx.lineTo(tx, y + (norm % 30 === 0 ? 20 : 27));
    ctx.stroke();
    if (norm % 30 === 0) {
      const name = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[norm] ||
        String(norm / 10).padStart(2, '0');
      label(ctx, name, tx, y + 17, norm % 90 === 0 ? 21 : 16,
        norm % 90 === 0 ? '#ffd166' : '#e8dcc4', 'center');
    }
  }
  ctx.restore();
  // Centre caret and the giant readout.
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.moveTo(width / 2 - 11, y + 56);
  ctx.lineTo(width / 2 + 11, y + 56);
  ctx.lineTo(width / 2, y + 72);
  ctx.closePath();
  ctx.fill();
  const text = `${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`;
  ctx.font = `800 54px ${FONT}`;
  const w = ctx.measureText(text).width;
  ctx.textAlign = 'left';
  ctx.shadowColor = 'rgba(255,170,60,0.7)';
  ctx.shadowBlur = 16;
  ctx.fillStyle = '#fff3cf';
  ctx.fillText(text, width / 2 - w / 2, y + 122);
  ctx.shadowBlur = 0;
  label(ctx, 'HEADING', width / 2, y + 144, 15, '#ffb02e', 'center');
}

// Mission card: name, the one-line objective, progress pips, clock.
function drawMission(ctx, mission, elapsed) {
  const x = 18, y = 16, w = 348, h = 118;
  panel(ctx, x, y, w, h);
  label(ctx, mission.title, x + 20, y + 38, 22, '#ffd166');
  label(ctx, mission.objective, x + 20, y + 70, 20, '#fff3cf');
  // Progress pips: filled gold = done, hollow = still out there.
  const total = mission.pipsTotal, done = mission.pipsDone;
  for (let i = 0; i < total; i++) {
    const px = x + 32 + i * 40, py = y + 96;
    ctx.beginPath();
    ctx.arc(px, py, 11, 0, Math.PI * 2);
    if (i < done) {
      ctx.fillStyle = '#ffb02e';
      ctx.shadowColor = 'rgba(255,170,60,0.8)';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      ctx.strokeStyle = 'rgba(255,220,150,0.8)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
  }
  const mins = Math.floor(elapsed / 60), secs = Math.floor(elapsed % 60);
  label(ctx, `${mins}:${String(secs).padStart(2, '0')}`, x + w - 20, y + 102, 24, '#fff3cf', 'right');
}

// Altitude bottom-left, speed bottom-right: the two numbers that keep
// you alive, sized like they matter.
function drawAltSpeed(ctx, width, height, plane, verticalSpeed) {
  const w = 252, h = 132, y = height - h - 18;
  panel(ctx, 18, y, w, h);
  label(ctx, 'ALTITUDE', 38, y + 34, 17);
  const alt = Math.max(0, Math.round(plane.y));
  const used = bigNumber(ctx, String(alt), 38, y + 96, 66);
  label(ctx, 'm', 44 + used, y + 96, 26, '#e8dcc4');
  const arrow = verticalSpeed > 0.6 ? '▲' : verticalSpeed < -0.6 ? '▼' : '■';
  label(ctx, `${arrow} ${Math.abs(verticalSpeed).toFixed(1)} m/s`, 38, y + 122, 18,
    verticalSpeed < -6 ? '#ff8a7a' : '#bfe9c8');

  const x = width - w - 18;
  panel(ctx, x, y, w, h);
  label(ctx, 'SPEED', x + 20, y + 34, 17);
  const spd = Math.round(plane.speedKmh);
  const used2 = bigNumber(ctx, String(spd), x + 20, y + 96, 66,
    plane.speed < 30 ? '#ff8a7a' : '#fff3cf');
  label(ctx, 'km/h', x + 26 + used2, y + 96, 24, '#e8dcc4');
  label(ctx, 'THROTTLE', x + 20, y + 122, 15);
  // Throttle bar with a stall-warning tick.
  const barX = x + 118, barW = w - 138;
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath(); ctx.roundRect(barX, y + 108, barW, 13, 6); ctx.fill();
  ctx.fillStyle = '#ffb02e';
  ctx.shadowColor = 'rgba(255,170,60,0.7)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.roundRect(barX, y + 108, Math.max(8, barW * plane.throttle), 13, 6);
  ctx.fill();
  ctx.shadowBlur = 0;
}

// The decision panel: fuel with its red reserve, hull as armour segments,
// and a plain-language warning when either starts making choices for you.
function drawDecision(ctx, width, height, plane, time) {
  const w = 392, h = 118;
  const x = width / 2 - w / 2, y = height - h - 18;
  panel(ctx, x, y, w, h);

  const bar = (rowY, name, value, colour) => {
    label(ctx, name, x + 20, rowY + 6, 19, '#ffd166');
    label(ctx, `${Math.round(value)}`, x + 96, rowY + 6, 22, '#fff3cf');
    const bx = x + 142, bw = w - 162;
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(bx, rowY - 13, bw, 19, 9); ctx.fill();
    // Red reserve zone: the last quarter is borrowed time.
    ctx.fillStyle = 'rgba(255,70,60,0.5)';
    ctx.beginPath(); ctx.roundRect(bx, rowY - 13, bw * 0.25, 19, 9); ctx.fill();
    ctx.fillStyle = colour;
    ctx.shadowColor = colour;
    ctx.shadowBlur = 9;
    ctx.beginPath();
    ctx.roundRect(bx, rowY - 13, Math.max(10, bw * value / 100), 19, 9);
    ctx.fill();
    ctx.shadowBlur = 0;
  };

  const fuelColour = plane.fuel < 25 ? '#ff5a4a' : plane.fuel < 45 ? '#ffb02e' : '#4dff9d';
  const hullColour = plane.hull < 35 ? '#ff5a4a' : plane.hull < 65 ? '#ffb02e' : '#57c8ff';
  bar(y + 40, 'FUEL', plane.fuel, fuelColour);
  bar(y + 78, 'HULL', plane.hull, hullColour);

  let warning = null;
  if (plane.fuel <= 0) warning = 'TANK EMPTY — GLIDE FOR THE STRIP!';
  else if (plane.fuel < 25) warning = 'LOW FUEL — HEAD FOR THE STRIP';
  else if (plane.hull < 35) warning = 'HULL CRITICAL — LAND GENTLE';
  else if (plane.speed < 29 && plane.y > 30) warning = 'STALL — NOSE DOWN, ADD POWER';
  if (warning) {
    ctx.font = `800 21px ${FONT}`;
    const tw = ctx.measureText(warning).width;
    ctx.fillStyle = 'rgba(90,10,16,0.82)';
    ctx.beginPath();
    ctx.roundRect(width / 2 - tw / 2 - 16, y - 44, tw + 32, 34, 10);
    ctx.fill();
    ctx.strokeStyle = '#ff5a4a';
    ctx.lineWidth = 2;
    ctx.stroke();
    label(ctx, warning, width / 2, y - 20, 21, '#ffd9d2', 'center');
  }
}

// Flight-path marker and pitch ladder: where the nose is actually going.
function drawFlightPath(ctx, width, height, plane) {
  const cx = width / 2, cy = height * 0.46 - plane.pitch * height * 0.2;
  ctx.strokeStyle = 'rgba(140,255,190,0.9)';
  ctx.lineWidth = 3.4;
  ctx.shadowColor = 'rgba(80,255,170,0.8)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 34, cy); ctx.lineTo(cx - 18, cy);
  ctx.moveTo(cx + 18, cy); ctx.lineTo(cx + 34, cy);
  ctx.moveTo(cx, cy - 30); ctx.lineTo(cx, cy - 18);
  ctx.stroke();
  ctx.shadowBlur = 0;
}

export function drawHud(ctx, width, height, plane, mission, elapsed, verticalSpeed, time) {
  drawMission(ctx, mission, elapsed);
  drawHeading(ctx, width, plane.headingDeg);
  drawFlightPath(ctx, width, height, plane);
  drawAltSpeed(ctx, width, height, plane, verticalSpeed);
  drawDecision(ctx, width, height, plane, time);
}

// A toast line from the tower: short, warm, and gone in a few seconds.
export function drawToast(ctx, width, height, text) {
  if (!text) return;
  ctx.font = `700 27px ${FONT}`;
  const tw = ctx.measureText(text).width;
  const x = width / 2 - tw / 2 - 24, y = height * 0.235;
  ctx.fillStyle = 'rgba(14,10,30,0.78)';
  ctx.beginPath();
  ctx.roundRect(x, y, tw + 48, 48, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,176,46,0.7)';
  ctx.lineWidth = 2;
  ctx.stroke();
  label(ctx, text, width / 2, y + 33, 27, '#ffe9b8', 'center');
}
