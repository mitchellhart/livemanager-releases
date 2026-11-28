(async () => {
  const segments = location.pathname.split('/').filter(Boolean);
  const component = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
  if (segments.length !== 2 || !segments.every((part) => component.test(part))) return;
  const [username, songID] = segments;
  const status = document.getElementById('player-status');
  const artist = document.getElementById('artist');
  const route = `/${username}/${songID}/`;
  const isDevelopment = new URLSearchParams(location.search).get('environment') === 'development';
  artist.textContent = `@${username}`;
  artist.hidden = false;
  status.textContent = 'Loading shared song…';
  try {
    let song;
    // Existing statically published pages can keep using their song.json.
    // App shares are fetched directly from CloudKit's public database so
    // each share needs no website deployment or upload credential in the app.
    const response = await fetch(`${route}song.json`, { cache: 'no-cache' });
    if (response.ok && !isDevelopment) {
      song = await response.json();
    } else {
      const configResponse = await fetch('/share/cloudkit-config.json', { cache: 'no-cache' });
      if (!configResponse.ok) throw new Error('Sharing unavailable');
      const config = await configResponse.json();
      const apiToken = isDevelopment ? (config.developmentApiToken || config.apiToken) : config.apiToken;
      if (!config.enabled || config.containerIdentifier !== 'iCloud.com.superfort.LiveManager' || !apiToken) throw new Error('Sharing unavailable');
      const environment = isDevelopment ? 'development' : 'production';
      const lookup = new URL(`https://api.apple-cloudkit.com/database/1/${config.containerIdentifier}/${environment}/public/records/lookup`);
      lookup.searchParams.set('ckAPIToken', apiToken);
      const recordName = `song-${username}-${songID}`;
      const recordResponse = await fetch(lookup.href, {
        method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ records: [{ recordName }], desiredKeys: ['title', 'username', 'songID', 'audio', 'fileExtension'] }),
      });
      if (!recordResponse.ok) throw new Error('Song unavailable');
      const result = await recordResponse.json();
      const record = result.records?.[0];
      if (!record || record.serverErrorCode || record.recordType !== 'PublicSongShare' || record.recordName !== recordName) throw new Error('Song unavailable');
      const fields = record.fields;
      if (fields?.username?.value !== username || fields?.songID?.value !== songID) throw new Error('Song unavailable');
      const download = fields.audio?.value?.downloadURL;
      if (typeof download !== 'string') throw new Error('Audio unavailable');
      const extension = fields.fileExtension?.value === 'mp3' ? 'mp3' : 'm4a';
      song = { title: fields.title?.value, audioURL: download.replace('${f}', `demo.${extension}`) };
    }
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
