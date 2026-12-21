// missions.js — three sorties, three different reasons to fly.
//
// 1. Ring Tour: thread five gates over the island. Teaches bank and
//    throttle with nothing else at stake.
// 2. Parcel Run: skim the river valley through low gates, then drop a
//    parcel on the beacon meadow. Height discipline is the whole job.
// 3. Home Before Dark: three gates on a short tank, then land on the
//    strip. Fuel turns every detour into a decision.
//
// Each definition carries its own start pose, fuel load and scoring so
// main.js stays a referee rather than a storyteller.

import { makeRing } from './rings.js';
import { riverCentreX } from './terrain.js';

const DEG = Math.PI / 180;

export const MISSIONS = [
  {
    id: 'ring-tour',
    title: 'MISSION 1 — RING TOUR',
    brief: 'Thread all five rings over Ember Island.',
    start: { x: -60, y: 255, z: 980, heading: -8 * DEG },
    fuel: 100,
    landToFinish: false,
    rings: () => [
      makeRing(-140, 270, 430, -10 * DEG),
      makeRing(-330, 320, -60, -24 * DEG),
      makeRing(-120, 360, -560, 18 * DEG),
      makeRing(300, 300, -430, 52 * DEG),
      makeRing(560, 305, 60, 8 * DEG),
    ],
    objective: (m) => `Thread ring ${Math.min(m.ringsDone + 1, 5)} of 5`,
  },
  {
    id: 'parcel-run',
    title: 'MISSION 2 — PARCEL RUN',
    brief: 'Low through the river gates, drop the parcel on the beacon.',
    start: { x: riverCentreX(1050), y: 150, z: 1050, heading: 0 },
    fuel: 85,
    landToFinish: false,
    parcel: { x: riverCentreX(-820), z: -820 },
    rings: () => [
      makeRing(riverCentreX(520), 95, 520, 4 * DEG),
      makeRing(riverCentreX(40), 80, 40, -6 * DEG),
      makeRing(riverCentreX(-430), 85, -430, 5 * DEG),
    ],
    objective: (m) => (m.ringsDone < 3
      ? `River gate ${m.ringsDone + 1} of 3 — stay low`
      : 'SPACE to drop the parcel on the beacon'),
  },
  {
    id: 'home-before-dark',
    title: 'MISSION 3 — HOME AT DUSK',
    brief: 'Three rings on a short tank, then land on the strip.',
    start: { x: -520, y: 300, z: 760, heading: 24 * DEG },
    fuel: 58,
    landToFinish: true,
    rings: () => [
      makeRing(-260, 320, 260, 20 * DEG),
      makeRing(90, 290, -240, 38 * DEG),
      makeRing(470, 292, -60, 30 * DEG),
    ],
    objective: (m) => (m.ringsDone < 3
      ? `Ring ${m.ringsDone + 1} of 3 — mind the tank`
      : 'Land on the lit strip — gentle and slow'),
  },
];

// Live state for one attempt at a sortie.
export class MissionRun {
  constructor(index) {
    this.index = index;
    this.def = MISSIONS[index];
    this.rings = this.def.rings();
    this.ringsDone = 0;
    this.elapsed = 0;
    this.parcelDropped = false;
    this.parcelScore = 0;
    this.landed = false;
    this.landingBonus = 0;
    this.message = '';
    this.messageUntil = 0;
  }

  get activeRing() {
    return this.rings[this.ringsDone] || null;
  }

  get title() { return this.def.title; }

  get objective() { return this.def.objective(this); }

  get pipsTotal() {
    return this.rings.length + (this.def.parcel || this.def.landToFinish ? 1 : 0);
  }

  get pipsDone() {
    let done = this.ringsDone;
    if (this.def.parcel && this.parcelDropped) done++;
    if (this.def.landToFinish && this.landed) done++;
    return done;
  }

  say(text, now) {
    this.message = text;
    this.messageUntil = now + 3.4;
  }

  // Score rewards the flying, not the waiting: rings and a clean parcel
  // or landing are the money, leftover fuel and an unbent hull are the
  // tip, and dawdling quietly taxes the lot.
  score(plane) {
    const parts = {
      rings: this.ringsDone * 200,
      parcel: this.parcelScore,
      landing: this.landingBonus,
      fuel: Math.round(plane.fuel) * 3,
      hull: Math.round(plane.hull) * 2,
      time: -Math.round(this.elapsed) * 2,
    };
    parts.total = Math.max(0,
      parts.rings + parts.parcel + parts.landing +
      parts.fuel + parts.hull + parts.time);
    return parts;
  }
}
