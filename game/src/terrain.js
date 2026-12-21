// terrain.js — Ember Island: one heightfield, one sunset.
//
// The island is a pure function of (x, z): a broad volcanic dome, a couple
// of named peaks, a river valley carved through the middle, and a flat
// shelf where the home strip sits. Because height is a function and not a
// stored mesh, the flight model, the renderer and the crash test all read
// exactly the same ground. North is -z, east is +x, heights are metres.

export const RUNWAY = {
  x: 640, z: 560,          // centre of the strip
  heading: 0,              // strip runs due north/south
  length: 460, width: 54,  // metres of asphalt
  elevation: 16,           // flattened shelf height
};

// Deterministic value noise from layered sines — no tables, no random
// state, so every run grows the identical island.
function ridge(x, z) {
  return (
    Math.sin(x * 0.0016 + 1.7) * Math.cos(z * 0.0013 - 0.6) * 46 +
    Math.sin(x * 0.0042 - 0.4) * Math.sin(z * 0.0037 + 2.1) * 20 +
    Math.sin((x + z) * 0.0091) * 6
  );
}

function peak(x, z, px, pz, height, radius) {
  const dx = x - px, dz = z - pz;
  const d2 = (dx * dx + dz * dz) / (radius * radius);
  return height * Math.exp(-d2 * 1.9);
}

// The river bends down the middle of the island; the valley floor is where
// the parcel sortie flies low, so it must stay readable from the air.
export function riverCentreX(z) {
  return 150 * Math.sin(z * 0.0011 + 0.5) - 60;
}

export function groundHeight(x, z) {
  // Island dome: an ellipse that falls away to the sea on every side.
  const ex = x / 1650, ez = z / 1350;
  const dome = Math.max(0, 1 - (ex * ex + ez * ez));
  let h = Math.pow(dome, 1.35) * 148 + ridge(x, z) * dome * 0.8;

  // Two landmarks a pilot can navigate by: the big cone north-west of the
  // river and a shoulder hill guarding the strip.
  h += peak(x, z, -430, -520, 215, 520);
  h += peak(x, z, 520, -180, 78, 430);
  h += peak(x, z, -150, 620, 46, 380);

  // Carve the river valley and lay the water ribbon in it.
  const riverDist = Math.abs(x - riverCentreX(z));
  const valley = Math.exp(-(riverDist * riverDist) / (2 * 130 * 130));
  h = h * (1 - valley * 0.82) + 4 * valley;

  // Flatten the shelf under the home strip, blending at the edges so the
  // approach does not hit a cliff of arithmetic.
  const along = Math.abs(z - RUNWAY.z) - RUNWAY.length / 2;
  const across = Math.abs(x - RUNWAY.x) - RUNWAY.width / 2;
  const stripDist = Math.max(along, across);
  if (stripDist < 340) {
    const t = Math.max(0, Math.min(1, (stripDist + 60) / 400));
    const smooth = t * t * (3 - 2 * t);
    h = RUNWAY.elevation * (1 - smooth) + h * smooth;
  }

  return Math.max(-6, h);
}

export function isOverRunway(x, z, margin = 0) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + margin &&
    Math.abs(z - RUNWAY.z) <= RUNWAY.length / 2 + margin
  );
}

// Sunset palette, low ground to summit. One family of colours for land,
// sea and sky is what makes the stills read as one painted place.
const LAND_STOPS = [
  [-6, [38, 92, 140]],     // sea floor shallows
  [2, [214, 183, 120]],    // sand
  [14, [96, 168, 74]],     // meadow
  [70, [62, 140, 66]],     // pasture
  [140, [44, 104, 62]],    // forest
  [220, [96, 96, 84]],     // rock
  [330, [238, 214, 190]],  // sunlit summit
];

function mix(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

// Colour for one terrain facet. `shade` comes from the facet normal against
// the low sun; a checkerboard mowing pattern keeps speed readable low down.
export function landColour(height, shade, checker) {
  let i = 0;
  while (i < LAND_STOPS.length - 2 && height > LAND_STOPS[i + 1][0]) i++;
  const [h0, c0] = LAND_STOPS[i];
  const [h1, c1] = LAND_STOPS[i + 1];
  const t = Math.max(0, Math.min(1, (height - h0) / (h1 - h0)));
  const base = mix(c0, c1, t);
  const light = Math.max(0.84, Math.min(1.16, 0.98 + shade * 0.34)) +
    (checker ? 0.04 : -0.04);
  return `rgb(${Math.min(255, base[0] * light) | 0},${Math.min(255, base[1] * light) | 0},${Math.min(255, base[2] * light) | 0})`;
}

// Sky: deep violet overhead melting through magenta to a hot horizon band,
// with a low sun disc and a few early stars up where it is already night.
export function drawSky(ctx, width, height, horizonY, heading, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, 1));
  grad.addColorStop(0, '#1b0f3d');
  grad.addColorStop(0.42, '#4b1d63');
  grad.addColorStop(0.72, '#93356b');
  grad.addColorStop(0.92, '#e2603f');
  grad.addColorStop(1, '#ffb347');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, Math.max(horizonY, 0) + 2);

  // Sun sits west-northwest; it slides across the frame as you turn.
  const sunBearing = -0.85; // radians, compass-style from north
  let rel = sunBearing - heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const sunX = width / 2 + Math.tan(rel) * width * 0.62;
  const sunY = horizonY - height * 0.055;
  if (sunX > -220 && sunX < width + 220) {
    const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 260);
    glow.addColorStop(0, 'rgba(255,214,140,0.95)');
    glow.addColorStop(0.18, 'rgba(255,160,80,0.55)');
    glow.addColorStop(1, 'rgba(255,120,60,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(sunX - 260, sunY - 260, 520, 520);
    ctx.fillStyle = '#ffe9b8';
    ctx.beginPath();
    ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
    ctx.fill();
  }

  // Stars only in the dark upper band, fixed to the sky by heading.
  ctx.fillStyle = 'rgba(255,244,214,0.8)';
  for (let i = 0; i < 70; i++) {
    const seed = i * 137.508;
    const sx = ((seed * 7.13 - heading * 420) % (width + 40) + width + 40) % (width + 40) - 20;
    const sy = (seed * 3.71) % (height * 0.3);
    const tw = 0.45 + 0.55 * Math.abs(Math.sin(time * 0.7 + i));
    ctx.globalAlpha = tw * Math.max(0, 1 - sy / (height * 0.32));
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
}

// Sea fills everything below the horizon first; terrain facets paint over
// it. A warm glitter path under the sun sells the water at a glance.
export function drawSea(ctx, width, height, horizonY, heading) {
  const grad = ctx.createLinearGradient(0, horizonY, 0, height);
  grad.addColorStop(0, '#7a3d63');
  grad.addColorStop(0.25, '#33507e');
  grad.addColorStop(1, '#173a5e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  const sunBearing = -0.85;
  let rel = sunBearing - heading;
  while (rel > Math.PI) rel -= Math.PI * 2;
  while (rel < -Math.PI) rel += Math.PI * 2;
  const sunX = width / 2 + Math.tan(rel) * width * 0.62;
  if (sunX > -160 && sunX < width + 160) {
    const glitter = ctx.createLinearGradient(0, horizonY, 0, height);
    glitter.addColorStop(0, 'rgba(255,170,90,0.5)');
    glitter.addColorStop(1, 'rgba(255,140,70,0)');
    ctx.fillStyle = glitter;
    ctx.beginPath();
    ctx.moveTo(sunX - 26, horizonY);
    ctx.lineTo(sunX + 26, horizonY);
    ctx.lineTo(sunX + 150, height);
    ctx.lineTo(sunX - 150, height);
    ctx.closePath();
    ctx.fill();
  }
}
