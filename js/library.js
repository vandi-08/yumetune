// library.js
// Manages the song collection: adding files/folders, reading tags,
// persisting to disk via the main process, and rendering the playlist list.

class Library {
  constructor() {
    this.songs = []; // { id, path, url, title, artist, album, artDataUrl, duration }
  }

  async loadPersisted() {
    const data = await window.yume.loadLibrary();
    this.songs = (data && data.songs) || [];
    // re-derive streaming URLs (not persisted, computed fresh each launch)
    for (const s of this.songs) {
      s.url = await window.yume.toFileURL(s.path);
    }
    return this.songs;
  }

  async persist() {
    const slim = this.songs.map((s) => ({
      id: s.id, path: s.path, title: s.title, artist: s.artist,
      album: s.album, artDataUrl: s.artDataUrl, duration: s.duration
    }));
    await window.yume.saveLibrary({ songs: slim, playlists: [] });
  }

  async addPaths(paths) {
    const existing = new Set(this.songs.map((s) => s.path));
    const newPaths = paths.filter((p) => !existing.has(p));
    if (!newPaths.length) return [];

    const metas = await window.yume.readMetaBatch(newPaths);
    const added = [];
    for (const { path: p, meta } of metas) {
      const url = await window.yume.toFileURL(p);
      const artDataUrl = meta.art ? `data:${meta.art.mime};base64,${meta.art.base64}` : null;
      const song = {
        id: 'song_' + Math.random().toString(36).slice(2, 10),
        path: p,
        url,
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        artDataUrl,
        duration: null
      };
      this.songs.push(song);
      added.push(song);
    }
    await this.persist();
    return added;
  }

  removeSong(id) {
    this.songs = this.songs.filter((s) => s.id !== id);
    this.persist();
  }

  getById(id) {
    return this.songs.find((s) => s.id === id);
  }
}

function formatTime(sec) {
  if (!isFinite(sec) || sec == null) return '0:00';
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

window.Library = Library;
window.formatTime = formatTime;
