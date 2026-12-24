// Teclado + mouse com pointer lock.

const GAME_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'KeyC', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight',
  'KeyR', 'KeyB', 'KeyE', 'KeyG', 'KeyQ', 'KeyY', 'KeyT', 'KeyM', 'Tab', 'Enter',
  'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Backspace',
]);

export class Input {
  constructor(target) {
    this.target = target;
    this.down = new Set();
    this.pressed = new Set();
    this.mouseDown = [false, false, false];
    this.mousePressed = [false, false, false];
    this.mouseReleased = [false, false, false];
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
    this.locked = false;
    this.typing = false;
    this.raw = true;
    this.rawActive = false;     // o navegador aceitou a entrada bruta
    this.onKey = null;          // (code, event) => boolean (true = consumido)
    this.onLockChange = null;   // (locked) => void
    this.handlers = [];

    const on = (el, ev, fn, opt) => { el.addEventListener(ev, fn, opt); this.handlers.push([el, ev, fn, opt]); };

    on(document, 'keydown', (e) => {
      if (this.typing) return;
      if (this.onKey && this.onKey(e.code, e)) { e.preventDefault(); return; }
      if (GAME_KEYS.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.down.add(e.code);
    });
    on(document, 'keyup', (e) => {
      this.down.delete(e.code);
    });
    on(document, 'mousedown', (e) => {
      if (!this.locked) return;
      if (e.button < 3) { this.mouseDown[e.button] = true; this.mousePressed[e.button] = true; }
      e.preventDefault();
    });
    on(document, 'mouseup', (e) => {
      if (e.button < 3) {
        if (this.mouseDown[e.button]) this.mouseReleased[e.button] = true;
        this.mouseDown[e.button] = false;
      }
    });
    on(document, 'mousemove', (e) => {
      if (!this.locked) return;
      const mx = e.movementX || 0, my = e.movementY || 0;
      // Sem entrada bruta o navegador às vezes inventa um pico; com ela, valor alto é giro rápido de verdade
      const max = this.rawActive ? 6000 : 600;
      if (Math.abs(mx) > max || Math.abs(my) > max) return;
      this.dx += mx;
      this.dy += my;
    });
    on(document, 'wheel', (e) => {
      if (!this.locked) return;
      this.wheel += Math.sign(e.deltaY);
    }, { passive: true });
    on(document, 'contextmenu', (e) => e.preventDefault());
    on(document, 'pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.target;
      if (!this.locked) this.releaseAll();
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    on(window, 'blur', () => this.releaseAll());
  }

  releaseAll() {
    this.down.clear();
    for (let i = 0; i < 3; i++) {
      if (this.mouseDown[i]) this.mouseReleased[i] = true;
      this.mouseDown[i] = false;
    }
  }

  lock() {
    if (this.locked) return;
    this.rawActive = false;
    try {
      const p = this.raw ? this.target.requestPointerLock({ unadjustedMovement: true }) : this.target.requestPointerLock();
      if (p && typeof p.then === 'function') {
        p.then(() => { this.rawActive = this.raw; }, () => {
          try {
            const p2 = this.target.requestPointerLock();
            if (p2 && typeof p2.catch === 'function') p2.catch(() => {});
          } catch { /* ignore */ }
        });
      }
    } catch {
      try { this.target.requestPointerLock(); } catch { /* ignore */ }
    }
  }

  unlock() {
    if (document.pointerLockElement) document.exitPointerLock();
  }

  isDown(code) { return !this.typing && this.down.has(code); }
  wasPressed(code) { return !this.typing && this.pressed.has(code); }

  endFrame() {
    this.pressed.clear();
    this.mousePressed[0] = this.mousePressed[1] = this.mousePressed[2] = false;
    this.mouseReleased[0] = this.mouseReleased[1] = this.mouseReleased[2] = false;
    this.dx = 0;
    this.dy = 0;
    this.wheel = 0;
  }

  dispose() {
    for (const [el, ev, fn, opt] of this.handlers) el.removeEventListener(ev, fn, opt);
    this.handlers = [];
  }
}
