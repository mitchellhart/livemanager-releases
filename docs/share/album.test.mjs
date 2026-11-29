import assert from 'node:assert/strict';
import test from 'node:test';
import { albumRoute, loadAlbum } from './album-data.mjs';
import { AlbumPlayer } from './album-player.mjs';

const username = 'artist123';
const albumID = 'album-123';
const path = `/${username}/album/${albumID}/`;
const track = (songID, hasAudio = true) => ({ songID, title: `Song ${songID}`, hasAudio, duration: 45 });
const songRecord = (songID, downloadURL = `https://audio.example.com/${songID}/\${f}`) => ({
  recordName: `song-${username}-${songID}`, recordType: 'PublicSongShare',
  fields: { username: { value: username }, songID: { value: songID }, audio: { value: { downloadURL } }, fileExtension: { value: 'm4a' } },
});

async function fixture(manifest, { search = '', songs, artworkURL = 'https://audio.example.com/${f}', mutateAlbum, onUpdate, audioLookup } = {}) {
  const requests = [];
  const album = { recordType: 'PublicAlbumShare', recordName: `album-${username}-${albumID}`,
    fields: { title: { value: '<My album>' }, username: { value: username }, albumID: { value: albumID },
      tracks: { value: JSON.stringify(manifest) }, artwork: { value: { downloadURL: artworkURL } } } };
  mutateAlbum?.(album);
  const fetcher = async (url, options) => {
    requests.push({ url, options });
    if (url === '/share/cloudkit-config.json') return { ok: true, json: async () => ({ enabled: true,
      containerIdentifier: 'iCloud.com.superfort.LiveManager', apiToken: 'production-token', developmentApiToken: 'development-token' }) };
    const { records } = JSON.parse(options.body);
    if (records[0].recordName.startsWith('album-')) return { ok: true, json: async () => ({ records: [album] }) };
    if (audioLookup) return audioLookup(records);
    return { ok: true, json: async () => ({ records: songs ?? records.map(({ recordName }) => songRecord(recordName.slice(`song-${username}-`.length))).reverse() }) };
  };
  return { result: await loadAlbum({ pathname: path, search, fetcher, onUpdate }), requests };
}

test('song titles and artwork are delivered before any audio lookup finishes', async () => {
  let release;
  let started;
  const waiting = new Promise((resolve) => { started = resolve; });
  const snapshots = [];
  const pending = fixture([track('first'), track('later', false)], {
    onUpdate: (album) => snapshots.push({ title: album.title, art: album.artworkURL, loading: album.audioLoading,
      songs: album.tracks.map((track) => track.title) }),
    audioLookup: () => { started(); return new Promise((resolve) => { release = resolve; }); },
  });
  await waiting;
  assert.deepEqual(snapshots, [{ title: '<My album>', art: 'https://audio.example.com/cover.jpg', loading: true,
    songs: ['Song first', 'Song later'] }]);
  release({ ok: true, json: async () => ({ records: [songRecord('first')] }) });
  const { result } = await pending;
  assert.equal(result.audioLoading, false);
  assert.equal(result.tracks[0].audioStatus, 'ready');
});

test('failed audio batches preserve the song list and other playable tracks', async () => {
  const snapshots = [];
  let batch = 0;
  const { result } = await fixture(Array.from({ length: 101 }, (_, index) => track(`track-${index}`)), {
    onUpdate: (album) => snapshots.push(album.tracks.length),
    audioLookup: () => ++batch === 1 ? Promise.reject(new Error('Network interrupted'))
      : { ok: true, json: async () => ({ records: [songRecord('track-100')] }) },
  });
  assert.ok(snapshots.every((count) => count === 101));
  assert.equal(result.audioLoading, false);
  assert.equal(result.tracks[0].audioStatus, 'error');
  assert.equal(result.tracks[100].audioStatus, 'ready');
});

test('album links have their own route and reject malformed IDs', () => {
  assert.deepEqual(albumRoute(path), { username, albumID });
  assert.deepEqual(albumRoute(path.slice(0, -1)), { username, albumID });
  for (const value of ['/user/song/', '/user/album/', '/user/album/id/song.json', '/user/album/%3Cscript%3E/', '/user/album/' + 'x'.repeat(129)]) {
    assert.equal(albumRoute(value), null);
  }
});

test('album lookup preserves track order, includes songs without demos, and refreshes cover/audio URLs', async () => {
  const { result, requests } = await fixture([track('first'), track('missing', false), track('last')]);
  assert.equal(result.title, '<My album>');
  assert.deepEqual(result.tracks.map(({ songID }) => songID), ['first', 'missing', 'last']);
  assert.equal(result.tracks[0].audioURL, 'https://audio.example.com/first/demo.m4a');
  assert.equal(result.tracks[1].audioURL, null);
  assert.equal(result.artworkURL, 'https://audio.example.com/cover.jpg');
  assert.deepEqual(JSON.parse(requests[2].options.body).records, [
    { recordName: `song-${username}-first` }, { recordName: `song-${username}-last` },
  ]);
  assert.ok(requests.slice(1).every(({ url, options }) => url.includes('/production/public/') && options.credentials === 'omit'));
});

test('missing, mismatched, or unsafe audio stays unavailable without removing album rows', async () => {
  const impostor = songRecord('wrong-owner');
  impostor.fields.username.value = 'other-user';
  const { result } = await fixture([track('deleted'), track('wrong-owner'), track('unsafe')], {
    songs: [impostor, songRecord('unsafe', 'javascript:alert(1)')], artworkURL: 'https://user:password@example.com/cover.jpg',
  });
  assert.equal(result.artworkURL, null);
  assert.equal(result.tracks.length, 3);
  assert.ok(result.tracks.every(({ audioURL }) => audioURL === null));
  assert.equal((await fixture([track('no-art', false)], { artworkURL: undefined, mutateAlbum: (album) => { delete album.fields.artwork; } })).result.artworkURL, null);
});

test('development albums use the development token and batch large track lists', async () => {
  const { result, requests } = await fixture(Array.from({ length: 205 }, (_, index) => track(`track-${index}`)), { search: '?environment=development' });
  assert.equal(result.tracks.length, 205);
  const lookups = requests.slice(1);
  assert.ok(lookups.every(({ url }) => url.includes('/development/public/') && new URL(url).searchParams.get('ckAPIToken') === 'development-token'));
  assert.deepEqual(lookups.map(({ options }) => JSON.parse(options.body).records.length), [1, 100, 100, 5]);
});

test('malformed manifests and album identity mismatches fail closed', async () => {
  for (const manifest of [[], [track('../bad')], [track('same'), track('same')], [track('a'), { songID: 'b', title: 'Bad' }]]) {
    await assert.rejects(fixture(manifest));
  }
  await assert.rejects(fixture([track('a')], { mutateAlbum: (album) => { album.fields.albumID.value = 'other'; } }));
  await assert.rejects(fixture([track('a')], { mutateAlbum: (album) => { album.recordType = 'CD_Album'; } }));
  for (const code of ['NOT_FOUND', 'UNKNOWN_ITEM']) {
    await assert.rejects(fixture([track('a')], { mutateAlbum: (album) => { album.serverErrorCode = code; } }),
      { code: 'ALBUM_NOT_FOUND' });
  }
});

class Audio {
  constructor() { this.events = new Map(); this.paused = true; this.ended = false; this.currentTime = 0; this.played = []; }
  addEventListener(event, callback) { this.events.set(event, [...(this.events.get(event) ?? []), callback]); }
  emit(event) { for (const callback of this.events.get(event) ?? []) callback(); }
  pause() { this.paused = true; this.emit('pause'); }
  load() { this.currentTime = 0; this.ended = false; }
  async play() { this.paused = false; this.played.push(this.src); this.emit('playing'); }
}
const queueTracks = [
  { title: 'First', audioURL: 'https://audio.example.com/1.m4a' },
  { title: 'No demo', audioURL: null },
  { title: 'Last', audioURL: 'https://audio.example.com/3.m4a' },
];

test('album playback uses one audio element and advances past unavailable tracks', async () => {
  const audio = new Audio();
  const player = new AlbumPlayer(audio, queueTracks);
  await player.toggle();
  assert.equal(player.index, 0);
  await player.toggle();
  assert.equal(audio.paused, true);
  await player.toggle();
  audio.ended = true;
  audio.emit('ended');
  await Promise.resolve();
  assert.equal(player.index, 2);
  assert.equal(audio.src, queueTracks[2].audioURL);
  audio.ended = true;
  audio.emit('ended');
  assert.equal(player.index, 2, 'The last song does not loop back unexpectedly');
  await player.select(1);
  assert.equal(player.index, 2, 'Unavailable songs cannot take over the player');
  await player.playAlbum();
  assert.equal(player.index, 0, 'Playing a finished album starts again from its first playable song');
});

test('previous restarts a song after three seconds, then returns to the preceding playable song', async () => {
  const audio = new Audio();
  const player = new AlbumPlayer(audio, queueTracks);
  await player.select(2);
  audio.currentTime = 10;
  await player.previous();
  assert.equal(player.index, 2);
  assert.equal(audio.currentTime, 0);
  await player.previous();
  assert.equal(player.index, 0);
  await player.next();
  assert.equal(player.index, 2);
});

test('play rejection is reported and stale song failures cannot overwrite the new selection', async () => {
  const audio = new Audio();
  let failFirst;
  let failures = 0;
  audio.play = () => audio.src === queueTracks[0].audioURL
    ? new Promise((_, reject) => { failFirst = reject; }) : Promise.resolve();
  const player = new AlbumPlayer(audio, queueTracks, { failed: () => { failures += 1; } });
  const first = player.select(0);
  await player.select(2);
  failFirst(new Error('Interrupted'));
  await first;
  assert.equal(failures, 0);
  audio.play = async () => { throw new Error('Unavailable'); };
  await player.toggle();
  assert.equal(failures, 1);
});
