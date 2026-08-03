// character.js
// Loads a per-character WebP frame sequence and plays it back on a <canvas>,
// looping slowly while idle and a touch livelier while music is playing.

class Companion {
  constructor(canvasEl, glowEl, wrapperEl) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext('2d');
    this.glowEl = glowEl;
    this.wrapperEl = wrapperEl;
    this.frames = [];
    this.manifest = null;
    this.currentFrame = 0;
    this.rafId = null;
    this.lastTs = 0;
    this.isPlaying = false;
    this.charId = null;
    this.speedIdle = 1000 / 6;   // idle: ~6fps subset feel
    this.speedActive = 1000 / 12; // playing: full manifest fps
    this._acc = 0;
  }

  async load(charId) {
    this.charId = charId;
    const base = `assets/characters/${charId}_final`;
    const manifest = await fetch(`${base}/manifest.json`).then((r) => r.json());
    this.manifest = manifest;
    const frames = [];
    const loadPromises = [];
    for (let i = 0; i < manifest.frames; i++) {
      const img = new Image();
      const idx = String(i).padStart(3, '0');
      img.src = `${base}/frame_${idx}.webp`;
      frames.push(img);
      loadPromises.push(new Promise((res) => { img.onload = res; img.onerror = res; }));
    }
    await Promise.all(loadPromises);
    this.frames = frames;
    this.currentFrame = Math.floor(manifest.frames / 2);
    this._resizeCanvas();
    this._draw();
  }

  _resizeCanvas() {
    if (!this.manifest || !this.wrapperEl) return;
    const wrapH = this.wrapperEl.clientHeight || 420;
    const aspect = this.manifest.width / this.manifest.height;
    const h = Math.min(wrapH * 0.94, 520);
    const w = h * aspect;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.style.height = h + 'px';
    this.canvas.style.width = w + 'px';
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _draw() {
    if (!this.frames.length) return;
    const img = this.frames[this.currentFrame];
    if (!img || !img.complete) return;
    const w = this.canvas.width / (window.devicePixelRatio || 1);
    const h = this.canvas.height / (window.devicePixelRatio || 1);
    this.ctx.clearRect(0, 0, w, h);
    this.ctx.drawImage(img, 0, 0, w, h);
  }

  setPlaying(playing) {
    this.isPlaying = playing;
    this.canvas.classList.toggle('bob', playing);
    if (this.glowEl) this.glowEl.classList.toggle('playing', playing);
    if (!this.rafId) this._startLoop();
  }

  _startLoop() {
    const step = (ts) => {
      if (!this.lastTs) this.lastTs = ts;
      const dt = ts - this.lastTs;
      this.lastTs = ts;
      this._acc += dt;
      const interval = this.isPlaying ? this.speedActive : this.speedIdle;
      if (this._acc >= interval && this.frames.length) {
        this._acc = 0;
        if (this.isPlaying) {
          this.currentFrame = (this.currentFrame + 1) % this.frames.length;
        } else {
          // idle: gentle back-and-forth drift through a small window of frames
          const mid = Math.floor(this.frames.length / 2);
          const span = Math.max(3, Math.floor(this.frames.length * 0.12));
          const t = (Date.now() / 1800) % (Math.PI * 2);
          this.currentFrame = Math.max(0, Math.min(this.frames.length - 1, mid + Math.round(Math.sin(t) * span)));
        }
        this._draw();
      }
      this.rafId = requestAnimationFrame(step);
    };
    this.rafId = requestAnimationFrame(step);
  }

  onResize() {
    this._resizeCanvas();
    this._draw();
  }
}

window.Companion = Companion;
