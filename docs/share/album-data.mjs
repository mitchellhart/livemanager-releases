const component = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;

export function albumRoute(pathname) {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length !== 3 || parts[1] !== 'album' || !component.test(parts[0]) || !component.test(parts[2])) return null;
  return { username: parts[0], albumID: parts[2] };
}

function secureURL(value, filename) {
  if (typeof value !== 'string') return null;
  try {
    const url = new URL(value.replace('${f}', filename));
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export async function loadAlbum({ pathname, search = '', fetcher = fetch }) {
  const route = albumRoute(pathname);
  if (!route) throw new Error('Invalid album link');
  const { username, albumID } = route;
  const configResponse = await fetcher('/share/cloudkit-config.json', { cache: 'no-cache' });
  if (!configResponse.ok) throw new Error('Sharing unavailable');
  const config = await configResponse.json();
  const isDevelopment = new URLSearchParams(search).get('environment') === 'development';
  const token = isDevelopment ? (config.developmentApiToken || config.apiToken) : config.apiToken;
  if (!config.enabled || config.containerIdentifier !== 'iCloud.com.superfort.LiveManager' || !token) throw new Error('Sharing unavailable');
  const environment = isDevelopment ? 'development' : 'production';
  const lookupURL = new URL(`https://api.apple-cloudkit.com/database/1/${config.containerIdentifier}/${environment}/public/records/lookup`);
  lookupURL.searchParams.set('ckAPIToken', token);
  async function lookup(names, desiredKeys) {
    const response = await fetcher(lookupURL.href, {
      method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ records: names.map((recordName) => ({ recordName })), desiredKeys }),
    });
    if (!response.ok) throw new Error('Album unavailable');
    const result = await response.json();
    if (!Array.isArray(result.records)) throw new Error('Album unavailable');
    return result.records;
  }
  const recordName = `album-${username}-${albumID}`;
  const [record] = await lookup([recordName], ['title', 'username', 'albumID', 'tracks', 'artwork']);
  if (!record || record.serverErrorCode || record.recordType !== 'PublicAlbumShare' || record.recordName !== recordName) throw new Error('Album unavailable');
  const fields = record.fields;
  if (fields?.username?.value !== username || fields?.albumID?.value !== albumID || typeof fields.title?.value !== 'string' || !fields.title.value.trim()) throw new Error('Invalid album');
  const manifest = JSON.parse(fields.tracks?.value);
  if (!Array.isArray(manifest) || !manifest.length || manifest.length > 1000) throw new Error('Invalid track list');
  const seen = new Set();
  const tracks = manifest.map((track) => {
    if (!track || typeof track.songID !== 'string' || !component.test(track.songID) || seen.has(track.songID) ||
        typeof track.title !== 'string' || !track.title.trim() || typeof track.hasAudio !== 'boolean') throw new Error('Invalid track');
    seen.add(track.songID);
    return { songID: track.songID, title: track.title, hasAudio: track.hasAudio,
      duration: Number.isFinite(track.duration) && track.duration > 0 ? track.duration : null, audioURL: null };
  });
  const playable = tracks.filter((track) => track.hasAudio);
  // CloudKit limits records per request. Preserve manifest order even when
  // lookup results arrive out of order or a previously shared demo is gone.
  for (let offset = 0; offset < playable.length; offset += 100) {
    const batch = playable.slice(offset, offset + 100);
    const records = await lookup(batch.map((track) => `song-${username}-${track.songID}`), ['username', 'songID', 'audio', 'fileExtension']);
    const byName = new Map(records.map((item) => [item.recordName, item]));
    for (const track of batch) {
      const audioRecord = byName.get(`song-${username}-${track.songID}`);
      const audioFields = audioRecord?.fields;
      if (!audioRecord || audioRecord.serverErrorCode || audioRecord.recordType !== 'PublicSongShare' ||
          audioFields?.username?.value !== username || audioFields?.songID?.value !== track.songID) continue;
      const extension = audioFields.fileExtension?.value === 'mp3' ? 'mp3' : 'm4a';
      track.audioURL = secureURL(audioFields.audio?.value?.downloadURL, `demo.${extension}`);
    }
  }
  return { username, albumID, title: fields.title.value, tracks,
    artworkURL: secureURL(fields.artwork?.value?.downloadURL, 'cover.jpg') };
}
