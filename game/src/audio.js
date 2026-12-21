// audio.js — an engine, the wind, and a few chimes, all synthesised.
//
// No audio files ship with the game: a sawtooth putter through a low-pass
// filter is the little radial engine, filtered noise is the slipstream,
// and sine bells mark rings, landings and the parcel. Everything starts
// on the first user gesture, as browsers insist, and M mutes the lot.

export class SoundBoard {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  // Build the graph lazily on first input; safe to call every frame.
  wake() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a growly low-pass, plus a putter
    // amplitude wobble so it sounds like cylinders, not a synth pad.
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    engineFilter.connect(this.engineGain).connect(this.master);
    this.engineFilter = engineFilter;
    this.engineOsc = [];
    for (const detune of [-6, 5]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 62;
      osc.detune.value = detune;
      osc.connect(engineFilter);
      osc.start();
      this.engineOsc.push(osc);
    }

    // Wind: looping white noise, band-passed, loudness follows airspeed.
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    noise.connect(this.windFilter).connect(this.windGain).connect(this.master);
    noise.start();
  }

  // Per-frame: engine note climbs with throttle, wind with speed.
  fly(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = flying ? 48 + throttle * 96 : 0;
    for (const osc of this.engineOsc) {
      osc.frequency.setTargetAtTime(Math.max(rpm, 1), t, 0.09);
    }
    this.engineFilter.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(flying ? 0.05 + throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(
      flying ? Math.min(0.16, Math.max(0, (speed - 34) / 420)) : 0, t, 0.15);
    this.windFilter.frequency.setTargetAtTime(520 + speed * 7, t, 0.15);
  }

  bell(freq, when = 0, length = 0.5, gain = 0.16) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(env).connect(this.master);
    osc.start(start);
    osc.stop(start + length + 0.05);
  }

  ring() { this.bell(880, 0, 0.45); this.bell(1318, 0.09, 0.6); }
  parcel() { this.bell(659, 0, 0.4); this.bell(988, 0.12, 0.7); }
  landed() { this.bell(523, 0, 0.5); this.bell(784, 0.14, 0.8); }
  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.bell(f, i * 0.16, 0.9, 0.18));
  }
  thud() { this.bell(72, 0, 0.35, 0.3); }

  crash() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.7, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 1.6);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(90, ctx.currentTime + 0.65);
    const gain = ctx.createGain();
    gain.gain.value = 0.5;
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }
}
