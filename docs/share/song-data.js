(async () => {
  const segments = location.pathname.split('/').filter(Boolean);
  const component = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
  if (segments.length !== 2 || !segments.every((part) => component.test(part))) return;
  const [username, songID] = segments;
  const status = document.getElementById('player-status');
  const artist = document.getElementById('artist');
  const route = `/${username}/${songID}/`;
  artist.textContent = `@${username}`;
  artist.hidden = false;
  status.textContent = 'Loading shared song…';
  try {
    const response = await fetch(`${route}song.json`, { cache: 'no-cache' });
    if (!response.ok) throw new Error('Song unavailable');
    const song = await response.json();
    if (typeof song.title !== 'string' || !song.title.trim() || typeof song.audioURL !== 'string' || !song.audioURL) throw new Error('Invalid song');
    const audioURL = new URL(song.audioURL, new URL(route, location.origin));
    if (audioURL.protocol !== 'https:' || audioURL.username || audioURL.password) throw new Error('Invalid audio URL');
    document.getElementById('song-title').textContent = song.title;
    document.querySelector('.song').dataset.songId = songID;
    const description = document.getElementById('song-description');
    description.textContent = typeof song.description === 'string' ? song.description : '';
    description.hidden = !description.textContent;
    document.title = `${song.title} · @${username} · LiveManager`;
    const audio = document.getElementById('audio');
    audio.setAttribute('aria-label', `Listen to ${song.title}`);
    audio.src = audioURL.href;
    document.getElementById('play').disabled = false;
    status.textContent = 'Press play to listen.';
  } catch {
    status.textContent = 'This song isn’t available yet. Ask the sender to finish sharing it or send a new link.';
  }
})();
