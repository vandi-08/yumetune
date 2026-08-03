// youtube.js
// Thin wrapper around the YouTube Data API v3 (search.list) for results,
// and the official YouTube IFrame embed for playback. No audio extraction —
// this only ever renders Google's own iframe player.

class YouTubePanel {
  constructor({ resultsEl, playerFrameEl, apiHintEl }) {
    this.resultsEl = resultsEl;
    this.playerFrameEl = playerFrameEl;
    this.apiHintEl = apiHintEl;
    this.apiKey = '';
  }

  setApiKey(key) {
    this.apiKey = key || '';
  }

  async search(query) {
    if (!query.trim()) return;
    if (!this.apiKey) {
      this.resultsEl.innerHTML = '';
      this.resultsEl.appendChild(this.apiHintEl);
      return;
    }
    this.resultsEl.innerHTML = '<div class="yt-empty">Searching…</div>';
    try {
      const url = new URL('https://www.googleapis.com/youtube/v3/search');
      url.searchParams.set('part', 'snippet');
      url.searchParams.set('type', 'video');
      url.searchParams.set('maxResults', '15');
      url.searchParams.set('videoCategoryId', '10'); // Music category
      url.searchParams.set('q', query);
      url.searchParams.set('key', this.apiKey);
      const res = await fetch(url.toString());
      const data = await res.json();
      if (data.error) {
        this.resultsEl.innerHTML = `<div class="yt-empty">${escapeHtml(data.error.message || 'Search failed. Check your API key in Settings.')}</div>`;
        return;
      }
      this._renderResults(data.items || []);
    } catch (e) {
      this.resultsEl.innerHTML = '<div class="yt-empty">Couldn\'t reach YouTube. Check your connection and try again.</div>';
    }
  }

  _renderResults(items) {
    this.resultsEl.innerHTML = '';
    if (!items.length) {
      this.resultsEl.innerHTML = '<div class="yt-empty">No results found.</div>';
      return;
    }
    for (const item of items) {
      const vid = item.id.videoId;
      const sn = item.snippet;
      const row = document.createElement('div');
      row.className = 'yt-result';
      row.innerHTML = `
        <img src="${sn.thumbnails?.default?.url || ''}" alt="" />
        <div>
          <div class="yt-title">${escapeHtml(sn.title)}</div>
          <div class="yt-channel">${escapeHtml(sn.channelTitle)}</div>
        </div>`;
      row.addEventListener('click', () => this.play(vid));
      this.resultsEl.appendChild(row);
    }
  }

  play(videoId) {
    this.playerFrameEl.innerHTML = '';
    const iframe = document.createElement('iframe');
    iframe.src = `https://www.youtube.com/embed/${videoId}?autoplay=1`;
    iframe.title = 'YouTube video player';
    iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
    iframe.allowFullscreen = true;
    this.playerFrameEl.appendChild(iframe);
  }
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

window.YouTubePanel = YouTubePanel;
