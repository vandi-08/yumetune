// app.js — bootstraps YumeTune and wires all the pieces together.

const CHARACTERS = ['char1', 'char2', 'char3', 'char4'];
const THEMES = {
  Twilight: { accent: '#a596ff', accent2: '#ffb199' },
  Sakura:   { accent: '#ff9fc0', accent2: '#a6e3ff' },
  Mint:     { accent: '#7fe0c4', accent2: '#c9a6ff' },
  Sunset:   { accent: '#ffb199', accent2: '#a596ff' }
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

async function main() {
  // ---------- Window controls ----------
  $('#btn-min').addEventListener('click', () => window.yume.minimize());
  $('#btn-max').addEventListener('click', () => window.yume.maximize());
  $('#btn-close').addEventListener('click', () => window.yume.close());

  // ---------- Rail navigation ----------
  $$('.rail-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.rail-btn').forEach((b) => b.classList.remove('active'));
      $$('.view').forEach((v) => v.classList.remove('active'));
      btn.classList.add('active');
      $('#view-' + btn.dataset.view).classList.add('active');
      if (btn.dataset.view === 'home') companion.onResize();
    });
  });

  // ---------- Settings (load first: theme + character + api key) ----------
  const settings = (await window.yume.loadSettings()) || {};
  const state = {
    character: settings.character || 'char1',
    theme: settings.theme || 'Twilight',
    ytApiKey: settings.ytApiKey || ''
  };

  applyTheme(state.theme);

  // ---------- Companion ----------
  const companion = new Companion($('#char-canvas'), $('#companion-glow'), $('#companion-panel'));
  await companion.load(state.character);
  window.addEventListener('resize', () => companion.onResize());

  // ---------- Player ----------
  const audioEl = new Audio();
  audioEl.preload = 'metadata';
  const player = new YumePlayer(audioEl);

  // ---------- Library ----------
  const library = new Library();
  await library.loadPersisted();
  renderPlaylist(library, player);
  player.setQueue(library.songs);

  // ---------- YouTube ----------
  const youtube = new YouTubePanel({
    resultsEl: $('#yt-results'),
    playerFrameEl: $('#yt-player-frame'),
    apiHintEl: $('#yt-api-hint')
  });
  youtube.setApiKey(state.ytApiKey);

  // ================= Now Playing wiring =================
  function refreshNowPlaying(song) {
    if (!song) {
      $('#np-title').textContent = 'No song loaded';
      $('#np-artist').textContent = 'Add music to get started';
      $('#np-album').textContent = '';
      $('#art-img').style.display = 'none';
      $('#art-fallback').style.display = 'flex';
      return;
    }
    $('#np-title').textContent = song.title;
    $('#np-artist').textContent = song.artist;
    $('#np-album').textContent = song.album || '';
    if (song.artDataUrl) {
      $('#art-img').src = song.artDataUrl;
      $('#art-img').style.display = 'block';
      $('#art-fallback').style.display = 'none';
    } else {
      $('#art-img').style.display = 'none';
      $('#art-fallback').style.display = 'flex';
    }
    $$('.song-row').forEach((r) => r.classList.toggle('active', r.dataset.id === song.id));
  }

  player.on('songchange', refreshNowPlaying);

  player.on('playstate', (playing) => {
    $('#icon-play').style.display = playing ? 'none' : 'block';
    $('#icon-pause').style.display = playing ? 'block' : 'none';
    $('#np-status').textContent = playing ? 'Now Playing' : 'Paused';
    $('#np-pulse').style.display = playing ? 'inline-block' : 'none';
    companion.setPlaying(playing);
  });

  player.on('stopped-after-once', () => {
    refreshNowPlaying(null);
    toast('Played once — stopped. ✧');
  });

  player.on('timeupdate', () => {
    const cur = audioEl.currentTime, dur = audioEl.duration;
    $('#time-current').textContent = formatTime(cur);
    if (isFinite(dur)) {
      $('#time-total').textContent = formatTime(dur);
      const pct = (cur / dur) * 100;
      $('#progress-fill').style.width = pct + '%';
      $('#progress-thumb').style.left = pct + '%';
      $('#progress-range').value = Math.round((cur / dur) * 1000);
    }
  });

  $('#btn-play').addEventListener('click', () => { player.resumeAudioContext(); player.togglePlay(); });
  $('#btn-next').addEventListener('click', () => player.next(true));
  $('#btn-prev').addEventListener('click', () => player.prev());

  let shuffleOn = false;
  $('#btn-shuffle').addEventListener('click', () => {
    shuffleOn = !shuffleOn;
    $('#btn-shuffle').classList.toggle('on', shuffleOn);
    if (shuffleOn) {
      $('#btn-playonce').classList.remove('on');
      player.setMode('shuffle');
    } else {
      player.setMode('normal');
    }
  });

  $('#btn-playonce').addEventListener('click', () => {
    const isOn = $('#btn-playonce').classList.toggle('on');
    if (isOn) {
      $('#btn-shuffle').classList.remove('on');
      shuffleOn = false;
      player.resumeAudioContext();
      player.playOnceRandom();
    } else {
      player.setMode('normal');
    }
  });

  $('#progress-range').addEventListener('input', (e) => {
    player.seekTo(e.target.value / 1000);
  });

  $('#vol-range').addEventListener('input', (e) => {
    const v = e.target.value / 100;
    player.setVolume(v);
    $('#vol-fill').style.width = e.target.value + '%';
  });
  player.setVolume(0.7);

  // ================= Playlist wiring =================
  async function handleAddFiles() {
    const paths = await window.yume.openFiles();
    if (!paths.length) return;
    const added = await library.addPaths(paths);
    player.setQueue(library.songs);
    renderPlaylist(library, player);
    if (added.length) toast(`Added ${added.length} song${added.length > 1 ? 's' : ''} ✧`);
  }
  async function handleAddFolder() {
    const paths = await window.yume.openFolder();
    if (!paths.length) return;
    const added = await library.addPaths(paths);
    player.setQueue(library.songs);
    renderPlaylist(library, player);
    if (added.length) toast(`Added ${added.length} song${added.length > 1 ? 's' : ''} from folder ✧`);
  }
  $('#btn-add-files').addEventListener('click', handleAddFiles);
  $('#btn-add-files-empty').addEventListener('click', handleAddFiles);
  $('#btn-add-folder').addEventListener('click', handleAddFolder);

  // ================= Equalizer wiring =================
  buildEqualizerUI(player);

  // ================= YouTube wiring =================
  $('#yt-search-btn').addEventListener('click', () => youtube.search($('#yt-search-input').value));
  $('#yt-search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') youtube.search($('#yt-search-input').value);
  });
  $('#yt-console-link').addEventListener('click', (e) => {
    e.preventDefault();
    window.open('https://console.cloud.google.com/apis/library/youtube.googleapis.com', '_blank');
  });

  // ================= Settings wiring =================
  buildCharacterPicker(state, companion);
  buildThemePicker(state);
  $('#yt-api-key-input').value = state.ytApiKey;
  $('#btn-save-key').addEventListener('click', async () => {
    state.ytApiKey = $('#yt-api-key-input').value.trim();
    youtube.setApiKey(state.ytApiKey);
    await window.yume.saveSettings(state);
    toast('API key saved ✧');
  });

  // expose for playlist re-render closures
  window.__yumeInternal = { library, player, companion };
}

function renderPlaylist(library, player) {
  const listEl = $('#song-list');
  const emptyEl = $('#playlist-empty');
  $('#song-count').textContent = `${library.songs.length} song${library.songs.length === 1 ? '' : 's'}`;

  listEl.querySelectorAll('.song-row').forEach((r) => r.remove());

  if (!library.songs.length) {
    emptyEl.style.display = 'flex';
    return;
  }
  emptyEl.style.display = 'none';

  library.songs.forEach((song) => {
    const row = document.createElement('div');
    row.className = 'song-row';
    row.dataset.id = song.id;
    row.innerHTML = `
      ${song.artDataUrl ? `<img class="song-thumb" src="${song.artDataUrl}" />` : `<div class="song-thumb"></div>`}
      <div class="song-info">
        <div class="t">${escapeHtml(song.title)}</div>
        <div class="a">${escapeHtml(song.artist)}</div>
      </div>
      <div class="song-dur">${song.duration ? formatTime(song.duration) : ''}</div>
      <button class="song-remove" title="Remove from library">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 6l12 12M18 6L6 18" stroke-linecap="round"/></svg>
      </button>`;
    row.addEventListener('click', (e) => {
      if (e.target.closest('.song-remove')) return;
      player.resumeAudioContext();
      player.playSong(song);
    });
    row.querySelector('.song-remove').addEventListener('click', (e) => {
      e.stopPropagation();
      library.removeSong(song.id);
      player.setQueue(library.songs);
      renderPlaylist(library, player);
    });
    listEl.appendChild(row);
  });
}

function buildEqualizerUI(player) {
  const presetsEl = $('#eq-presets');
  const bandsEl = $('#eq-bands');
  presetsEl.innerHTML = '';
  Object.keys(EQ_PRESETS).forEach((name, i) => {
    const chip = document.createElement('button');
    chip.className = 'eq-chip' + (name === 'Flat' ? ' active' : '');
    chip.textContent = name;
    chip.addEventListener('click', () => {
      $$('.eq-chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      const vals = player.applyEQPreset(name);
      vals.forEach((v, idx) => {
        $(`#eq-slider-${idx}`).value = v;
        $(`#eq-val-${idx}`).textContent = (v > 0 ? '+' : '') + v;
      });
    });
    presetsEl.appendChild(chip);
  });

  bandsEl.innerHTML = '';
  EQ_BANDS.forEach((freq, i) => {
    const band = document.createElement('div');
    band.className = 'eq-band';
    const label = freq >= 1000 ? (freq / 1000) + 'k' : freq + '';
    band.innerHTML = `
      <div class="val" id="eq-val-${i}">0</div>
      <div class="eq-slider-wrap">
        <input type="range" id="eq-slider-${i}" min="-12" max="12" value="0" step="1" />
      </div>
      <div class="freq">${label}</div>`;
    bandsEl.appendChild(band);
    band.querySelector('input').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      player.setEQBand(i, v);
      $(`#eq-val-${i}`).textContent = (v > 0 ? '+' : '') + v;
      $$('.eq-chip').forEach((c) => c.classList.remove('active'));
    });
  });
}

function buildCharacterPicker(state, companion) {
  const el = $('#char-picker');
  el.innerHTML = '';
  CHARACTERS.forEach((cid) => {
    const opt = document.createElement('div');
    opt.className = 'char-option' + (cid === state.character ? ' active' : '');
    opt.innerHTML = `<img src="assets/characters/${cid}_final/cover.webp" />`;
    opt.addEventListener('click', async () => {
      $$('.char-option').forEach((o) => o.classList.remove('active'));
      opt.classList.add('active');
      state.character = cid;
      await window.yume.saveSettings(state);
      await companion.load(cid);
      toast('Companion changed ✧');
    });
    el.appendChild(opt);
  });
}

function buildThemePicker(state) {
  const el = $('#theme-picker');
  el.innerHTML = '';
  Object.entries(THEMES).forEach(([name, colors]) => {
    const sw = document.createElement('div');
    sw.className = 'theme-swatch' + (name === state.theme ? ' active' : '');
    sw.style.background = `linear-gradient(135deg, ${colors.accent}, ${colors.accent2})`;
    sw.title = name;
    sw.addEventListener('click', async () => {
      $$('.theme-swatch').forEach((s) => s.classList.remove('active'));
      sw.classList.add('active');
      state.theme = name;
      applyTheme(name);
      await window.yume.saveSettings(state);
    });
    el.appendChild(sw);
  });
}

function applyTheme(name) {
  const colors = THEMES[name] || THEMES.Twilight;
  document.documentElement.style.setProperty('--accent', colors.accent);
  document.documentElement.style.setProperty('--accent-2', colors.accent2);
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

document.addEventListener('DOMContentLoaded', main);
