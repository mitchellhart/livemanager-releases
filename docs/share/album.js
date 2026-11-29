import { albumRoute, loadAlbum } from './album-data.mjs';
import { AlbumPlayer } from './album-player.mjs';

const element = (id) => document.getElementById(id);
const status = element('album-status');
const time = (seconds) => Number.isFinite(seconds) && seconds >= 0
  ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '—:—';
const route = albumRoute(location.pathname);
if (route) {
  element('artist').textContent = `@${route.username}`;
  element('artist').hidden = false;
  status.textContent = 'Loading shared album…';
  void openAlbum();
}

async function openAlbum() {
  let refresh;
  try {
    await loadAlbum({ pathname: location.pathname, search: location.search, onUpdate: (album) => {
      if (refresh) refresh();
      else refresh = renderAlbum(album);
    } });
  } catch (error) {
    const missing = error.code === 'ALBUM_NOT_FOUND';
    if (missing) element('album-title').textContent = 'Album unavailable';
    status.textContent = missing ? 'This album is no longer available. Ask the sender to share the album again.'
      : 'This album couldn’t be loaded. Check your connection or ask the sender for a new link.';
    if (element('retry-album')) element('retry-album').hidden = missing;
  }
}

element('retry-album')?.addEventListener('click', () => location.reload());

function renderAlbum(album) {
  element('album-title').textContent = album.title;
  document.title = `${album.title} · @${album.username} · LiveManager`;
  element('album-count').textContent = `${album.tracks.length} ${album.tracks.length === 1 ? 'song' : 'songs'}`;
  const shareURL = new URL(`https://livemanager.app/${album.username}/album/${album.albumID}/`);
  if (new URLSearchParams(location.search).get('environment') === 'development') shareURL.searchParams.set('environment', 'development');
  const copyButton = element('copy-link');
  if (copyButton) copyButton.hidden = false;
  let copyReset;
  copyButton?.addEventListener('click', async () => {
    copyButton.disabled = true;
    clearTimeout(copyReset);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(shareURL.href);
      element('copy-label').textContent = 'Link copied';
      element('copy-status').textContent = 'Album link copied.';
      element('copy-fallback').hidden = true;
      copyReset = setTimeout(() => { element('copy-label').textContent = 'Copy link'; }, 2500);
    } catch {
      element('copy-label').textContent = 'Copy link';
      element('copy-status').textContent = 'Select the album link below and copy it.';
      element('copy-fallback').hidden = false;
      const input = element('album-link');
      input.value = shareURL.href;
      input.focus();
      input.select();
    } finally {
      copyButton.disabled = false;
    }
  });
  if (album.artworkURL) {
    const cover = element('album-cover');
    cover.alt = `Cover art for ${album.title}`;
    cover.addEventListener('load', () => { cover.hidden = false; element('cover-fallback').hidden = true; });
    cover.addEventListener('error', () => { cover.hidden = true; element('cover-fallback').hidden = false; });
    cover.src = album.artworkURL;
  }
  const audio = element('audio');
  const rows = album.tracks.map((track, index) => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'track';
    button.disabled = !track.audioURL;
    button.setAttribute('aria-label', track.audioURL ? `Play ${track.title}` : `${track.title}, no demo shared`);
    const number = document.createElement('span');
    number.className = 'track-number';
    number.textContent = String(index + 1).padStart(2, '0');
    number.setAttribute('aria-hidden', 'true');
    const title = document.createElement('span');
    title.className = 'track-title';
    title.textContent = track.title;
    const duration = document.createElement('span');
    duration.className = 'track-duration';
    duration.textContent = track.audioURL ? time(track.duration) : 'No demo shared';
    duration.setAttribute('aria-hidden', 'true');
    button.append(number, title, duration);
    row.append(button);
    element('tracks').append(row);
    button.addEventListener('click', () => { void player.select(index); });
    return button;
  });
  let playbackFailed = false;
  const player = new AlbumPlayer(audio, album.tracks, {
    changed: update,
    failed: () => { playbackFailed = true; status.textContent = 'This song couldn’t be played. Try again or choose another song.'; },
  });
  function update() {
    const available = album.tracks.filter((track) => track.audioURL).length;
    const index = player.index;
    const playing = index >= 0 && !audio.paused && !audio.ended;
    const ready = index >= 0 && Number.isFinite(audio.duration) && audio.duration > 0;
    const current = album.tracks[index];
    element('now-playing').textContent = current?.title || 'Choose a song';
    element('player-caption').textContent = current ? `Track ${index + 1} of ${album.tracks.length}` : 'Listen right here. No app needed.';
    audio.setAttribute('aria-label', current ? `Listen to ${current.title}` : `Listen to ${album.title}`);
    for (const id of ['play', 'play-album']) {
      element(id).disabled = !available;
      element(id).setAttribute('aria-label', playing ? 'Pause album' : 'Play album');
    }
    element('album-play-label').textContent = playing ? 'Pause album' : 'Play album';
    element('play-icon').hidden = playing;
    element('pause-icon').hidden = !playing;
    element('album-play-icon').hidden = playing;
    element('album-pause-icon').hidden = !playing;
    element('previous').disabled = index < 0;
    element('next').disabled = player.find(1) < 0;
    element('seek').disabled = !ready;
    element('seek').max = ready ? audio.duration : 100;
    element('seek').value = ready ? audio.currentTime : 0;
    element('seek').setAttribute('aria-valuetext', `${time(audio.currentTime)} of ${ready ? time(audio.duration) : 'unknown duration'}`);
    element('elapsed').textContent = time(audio.currentTime);
    element('duration').textContent = ready ? time(audio.duration) : '—:—';
    rows.forEach((button, rowIndex) => {
      const selected = rowIndex === index;
      const track = album.tracks[rowIndex];
      const availability = track.audioStatus === 'loading' ? 'Loading demo…'
        : track.hasAudio ? 'Demo unavailable' : 'No demo shared';
      button.disabled = !track.audioURL;
      if (!selected || !ready) button.querySelector('.track-duration').textContent = track.audioURL ? time(track.duration) : availability;
      button.toggleAttribute('data-current', selected);
      button.setAttribute('aria-label', album.tracks[rowIndex].audioURL
        ? `${selected && playing ? 'Pause' : 'Play'} ${album.tracks[rowIndex].title}`
        : `${track.title}, ${availability}`);
      if (selected) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
      button.querySelector('.track-number').textContent = selected && playing ? 'Ⅱ' : String(rowIndex + 1).padStart(2, '0');
      if (selected && ready) button.querySelector('.track-duration').textContent = time(audio.duration);
    });
    if (element('retry-album')) element('retry-album').hidden = !album.tracks.some((track) => track.audioStatus === 'error');
    if (!playbackFailed) status.textContent = !available ? album.audioLoading ? 'Songs are listed below. Loading demos…'
      : album.tracks.some((track) => track.hasAudio) ? 'The song list is ready, but audio couldn’t be loaded. Try loading the album again.'
      : 'These songs don’t have shared demos yet.'
      : index < 0 ? 'Press play to listen.' : audio.ended ? 'You’ve reached the end of the album.'
      : playing ? 'Now playing.' : 'Paused.';
  }
  audio.addEventListener('playing', () => { playbackFailed = false; update(); });
  audio.addEventListener('waiting', () => { if (!playbackFailed) status.textContent = 'Loading audio…'; });
  element('play').addEventListener('click', () => { playbackFailed = false; void player.toggle(); });
  element('play-album').addEventListener('click', () => { playbackFailed = false; void player.playAlbum(); });
  element('next').addEventListener('click', () => { playbackFailed = false; void player.next(); });
  element('previous').addEventListener('click', () => { playbackFailed = false; void player.previous(); });
  element('seek').addEventListener('input', () => { if (!element('seek').disabled) audio.currentTime = Number(element('seek').value); });
  element('track-section').hidden = false;
  element('album-player').hidden = false;
  update();
  return update;
}
