const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

// Each published song is a real directory, so GitHub Pages serves it with
// HTTP 200 and link previews can read the song metadata without JavaScript.
export function renderSongPage({ title, username, songID, audioURL, description = '', canonicalURL, assetPrefix = '../../', resolveSong = false }) {
  const text = escapeHTML;
  const summary = description || (username ? `Listen to ${title}, shared by @${username} on LiveManager.` : 'Listen to music shared with you on LiveManager.');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="dark">
  <meta name="robots" content="noindex">
  <title>${text(title)}${username ? ` · @${text(username)}` : ''} · LiveManager</title>
  <meta name="description" content="${text(summary)}">
  <link rel="canonical" href="${text(canonicalURL)}">
  <meta property="og:type" content="music.song">
  <meta property="og:site_name" content="LiveManager">
  <meta property="og:title" content="${text(title)}">
  <meta property="og:description" content="${text(summary)}">
  <meta property="og:url" content="${text(canonicalURL)}">
  <meta name="twitter:card" content="summary">
  <link rel="icon" href="${text(assetPrefix)}assets/livemanager-logo.jpg">
  <link rel="stylesheet" href="${text(assetPrefix)}share/player.css">
  ${resolveSong ? `<script defer src="${text(assetPrefix)}share/song-data.js"></script>` : ''}
  <script defer src="${text(assetPrefix)}share/player.js"></script>
</head>
<body>
  <header class="site-header">
    <a class="brand" href="${text(assetPrefix)}" aria-label="LiveManager home">
      <img src="${text(assetPrefix)}assets/livemanager-logo.jpg" alt="" width="44" height="44">
      <span>LiveManager</span>
    </a>
    <span class="header-label">A little music, shared.</span>
  </header>
  <main>
    <article class="song" aria-labelledby="song-title" data-song-id="${text(songID)}">
      <div class="artwork" aria-hidden="true">
        <div class="record"><div class="record-label"><span></span><span></span><span></span><span></span><span></span></div></div>
        <span class="artwork-caption">Made to be heard.</span>
      </div>
      <div class="song-content">
        <p class="eyebrow">Shared with you</p>
        <h1 id="song-title">${text(title)}</h1>
        <p class="artist" id="artist"${username ? '' : ' hidden'}>@${text(username)}</p>
        <p class="description" id="song-description"${description ? '' : ' hidden'}>${text(description)}</p>
        <div class="player">
          <audio id="audio" controls preload="metadata" aria-label="Listen to ${text(title)}"${audioURL ? ` src="${text(audioURL)}"` : ''}></audio>
          <div class="custom-player" id="custom-player" hidden>
            <div class="playback-row">
              <button class="play-button" id="play" type="button" aria-label="Play song"${audioURL ? '' : ' disabled'}>
                <svg id="play-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 5 11 7-11 7z"/></svg>
                <svg id="pause-icon" viewBox="0 0 24 24" aria-hidden="true" hidden><path d="M7 5h4v14H7zm7 0h4v14h-4z"/></svg>
              </button>
              <div class="timeline">
                <label class="sr-only" for="seek">Playback position</label>
                <input id="seek" type="range" min="0" max="100" step="0.1" value="0" disabled aria-valuetext="0:00">
                <div class="time"><span id="elapsed">0:00</span><span id="duration">—:—</span></div>
              </div>
            </div>
          </div>
          <p id="player-status" class="player-status" role="status">${audioURL ? 'Press play to listen.' : 'Songs appear here when someone shares them from LiveManager.'}</p>
        </div>
        <div class="song-actions">
          <span class="listening-note">Listen right here. No app needed.</span>
        </div>
      </div>
    </article>
  </main>
  <footer>
    <p>Good ideas deserve a listen.</p>
    <a href="${text(assetPrefix)}">Organize your music with <strong>LiveManager</strong></a>
  </footer>
</body>
</html>
`;
}
