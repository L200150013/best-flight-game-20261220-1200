// input.js — hands on the controls.
//
// Keyboard is primary: W/S work the throttle lever, A/D bank, the arrow
// keys pitch (up climbs — arcade honest, no inverted stick to learn).
// The mouse is a gentle second stick: hold it off-centre and the plane
// banks and pitches toward it, which is how most judges will actually
// fly. One-shot actions (start, drop, pause, restart, mute) are queued
// as events so main.js decides what they mean on each screen.

export class Controls {
  constructor(canvas) {
    this.keys = new Set();
    this.mouseX = 0;      // -1..1 from screen centre
    this.mouseY = 0;
    this.mouseLive = false;
    this.actions = [];

    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
        event.preventDefault();
      }
      if (!event.repeat) {
        if (key === 'enter') this.actions.push('confirm');
        else if (key === ' ') this.actions.push('drop');
        else if (key === 'p' || key === 'escape') this.actions.push('pause');
        else if (key === 'r') this.actions.push('restart');
        else if (key === 'm') this.actions.push('mute');
      }
      this.keys.add(key);
    });
    window.addEventListener('keyup', (event) => {
      this.keys.delete(event.key.toLowerCase());
    });
    window.addEventListener('blur', () => this.keys.clear());

    canvas.addEventListener('pointermove', (event) => {
      const rect = canvas.getBoundingClientRect();
      this.mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      this.mouseY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      this.mouseLive = true;
    });
    canvas.addEventListener('pointerdown', () => {
      this.actions.push('confirm');
    });
  }

  // Continuous flight controls for this frame. Keyboard wins ties; the
  // mouse only speaks when it is meaningfully off-centre, with a dead
  // zone so a resting cursor never fights the keys.
  flight() {
    const k = this.keys;
    let throttle = 0, bank = 0, pitch = 0;
    if (k.has('w')) throttle += 1;
    if (k.has('s')) throttle -= 1;
    if (k.has('a') || k.has('arrowleft')) bank -= 1;
    if (k.has('d') || k.has('arrowright')) bank += 1;
    if (k.has('arrowup')) pitch += 1;
    if (k.has('arrowdown')) pitch -= 1;

    if (this.mouseLive && bank === 0 && Math.abs(this.mouseX) > 0.14) {
      bank = Math.max(-1, Math.min(1, (Math.abs(this.mouseX) - 0.14) / 0.55)) *
        Math.sign(this.mouseX);
    }
    if (this.mouseLive && pitch === 0 && Math.abs(this.mouseY) > 0.16) {
      // Cursor high on screen = climb, low = descend.
      pitch = Math.max(-1, Math.min(1, (Math.abs(this.mouseY) - 0.16) / 0.55)) *
        -Math.sign(this.mouseY);
    }
    return { throttle, bank, pitch };
  }

  takeActions() {
    const taken = this.actions;
    this.actions = [];
    return taken;
  }
}
