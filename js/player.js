// player.js
// Wraps an <audio> element with:
//  - a playback queue supporting linear / shuffle / play-once modes
//  - a Web Audio equalizer chain (10-band graphic EQ)
//  - simple pub/sub events consumed by app.js

const EQ_BANDS = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];

const EQ_PRESETS = {
  Flat:        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost':[6, 5, 4, 2, 0, -1, -1, 0, 0, 0],
  Vocal:       [-2, -1, 0, 2, 4, 4, 2, 1, 0, 0],
  Treble:      [-1, -1, 0, 0, 1, 2, 3, 4, 4, 5],
  Pop:         [2, 3, 2, 0, -1, -1, 0, 1, 2, 2],
  'Lo-fi':     [3, 2, 0, -1, -2, -1, 0, -2, -3, -4]
};

class YumePlayer {
  constructor(audioEl) {
    this.audio = audioEl;
    this.queue = [];        // full song list (order as added)
    this.order = [];        // playback order (indices into queue) - for shuffle
    this.orderPos = -1;
    this.mode = 'normal';   // 'normal' | 'shuffle' | 'once'
    this.currentSong = null;
    this.listeners = {};

    this._audioCtx = null;
    this._sourceNode = null;
    this._filters = [];
    this._gainNode = null;

    this.audio.addEventListener('timeupdate', () => this._emit('timeupdate'));
    this.audio.addEventListener('loadedmetadata', () => this._emit('duration'));
    this.audio.addEventListener('play', () => this._emit('playstate', true));
    this.audio.addEventListener('pause', () => this._emit('playstate', false));
    this.audio.addEventListener('ended', () => this._onEnded());
  }

  on(evt, cb) {
    (this.listeners[evt] = this.listeners[evt] || []).push(cb);
  }
  _emit(evt, payload) {
    (this.listeners[evt] || []).forEach((cb) => cb(payload));
  }

  // --- Web Audio EQ graph (created lazily, must follow a user gesture in Chromium) ---
  _ensureAudioGraph() {
    if (this._audioCtx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    this._audioCtx = new Ctx();
    this._sourceNode = this._audioCtx.createMediaElementSource(this.audio);
    let node = this._sourceNode;
    this._filters = EQ_BANDS.map((freq, i) => {
      const f = this._audioCtx.createBiquadFilter();
      f.type = i === 0 ? 'lowshelf' : (i === EQ_BANDS.length - 1 ? 'highshelf' : 'peaking');
      f.frequency.value = freq;
      f.Q.value = 1.1;
      f.gain.value = 0;
      node.connect(f);
      node = f;
      return f;
    });
    this._gainNode = this._audioCtx.createGain();
    node.connect(this._gainNode);
    this._gainNode.connect(this._audioCtx.destination);
  }

  setEQBand(index, gainDb) {
    this._ensureAudioGraph();
    if (this._filters[index]) this._filters[index].gain.value = gainDb;
  }

  applyEQPreset(name) {
    const vals = EQ_PRESETS[name] || EQ_PRESETS.Flat;
    this._ensureAudioGraph();
    vals.forEach((v, i) => { if (this._filters[i]) this._filters[i].gain.value = v; });
    return vals;
  }

  resumeAudioContext() {
    this._ensureAudioGraph();
    if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
  }

  // --- Queue management ---
  setQueue(songs) {
    this.queue = songs;
    this._rebuildOrder();
  }

  _rebuildOrder() {
    const idxs = this.queue.map((_, i) => i);
    if (this.mode === 'shuffle') {
      for (let i = idxs.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [idxs[i], idxs[j]] = [idxs[j], idxs[i]];
      }
    }
    this.order = idxs;
    if (this.currentSong) {
      const pos = this.order.indexOf(this.queue.indexOf(this.currentSong));
      this.orderPos = pos === -1 ? -1 : pos;
    }
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'shuffle') this._rebuildOrder();
    this._emit('mode', mode);
  }

  playOnceRandom() {
    if (!this.queue.length) return;
    const idx = Math.floor(Math.random() * this.queue.length);
    this.mode = 'once';
    this._emit('mode', 'once');
    this.orderPos = -1; // once mode doesn't advance through `order`
    this.playSong(this.queue[idx]);
  }

  playSong(song) {
    if (!song) return;
    this.currentSong = song;
    this.audio.src = song.url;
    this._ensureAudioGraph();
    this.audio.play().catch(() => {});
    const pos = this.order.indexOf(this.queue.indexOf(song));
    if (pos !== -1) this.orderPos = pos;
    this._emit('songchange', song);
  }

  playAtQueueIndex(i) {
    const song = this.queue[i];
    if (song) this.playSong(song);
  }

  togglePlay() {
    if (!this.currentSong && this.queue.length) {
      this.playAtQueueIndex(this.order[0] ?? 0);
      return;
    }
    if (this.audio.paused) {
      this._ensureAudioGraph();
      this.audio.play().catch(() => {});
    } else {
      this.audio.pause();
    }
  }

  next(userTriggered = true) {
    if (this.mode === 'once') {
      if (userTriggered) this.playOnceRandom();
      return;
    }
    if (!this.order.length) return;
    this.orderPos = (this.orderPos + 1) % this.order.length;
    this.playAtQueueIndex(this.order[this.orderPos]);
  }

  prev() {
    if (this.mode === 'once') { this.playOnceRandom(); return; }
    if (!this.order.length) return;
    if (this.audio.currentTime > 3) { this.audio.currentTime = 0; return; }
    this.orderPos = (this.orderPos - 1 + this.order.length) % this.order.length;
    this.playAtQueueIndex(this.order[this.orderPos]);
  }

  _onEnded() {
    if (this.mode === 'once') {
      // Play Once / Random One: stop completely after the single track.
      this.currentSong = null;
      this.audio.removeAttribute('src');
      this._emit('stopped-after-once');
      return;
    }
    this.next(false);
  }

  seekTo(fraction) {
    if (!isFinite(this.audio.duration)) return;
    this.audio.currentTime = fraction * this.audio.duration;
  }

  setVolume(v) {
    this.audio.volume = Math.max(0, Math.min(1, v));
  }
}

window.YumePlayer = YumePlayer;
window.EQ_BANDS = EQ_BANDS;
window.EQ_PRESETS = EQ_PRESETS;
