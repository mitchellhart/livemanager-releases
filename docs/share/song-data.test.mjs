import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const script = await readFile(new URL('./song-data.js', import.meta.url), 'utf8');
async function resolveSong(response, pathname = '/m7k2p9x4/song-123/', search = '') {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, { dataset: {}, setAttribute() {} });
    return elements.get(id);
  };
  let requested;
  await vm.runInNewContext(script, {
    document: { getElementById: element, querySelector: element },
    location: { pathname, search, origin: 'https://livemanager.app' }, URL, URLSearchParams,
    fetch: async (url, options) => { requested = url; return typeof response === 'function' ? response(url, options) : response; },
  });
  return { element, requested };
}

test('loads a published song and resolves relative audio at its clean URL', async () => {
  const result = await resolveSong({ ok: true, json: async () => ({ title: '<A song>', audioURL: './demo.m4a', description: 'A note.' }) });
  assert.equal(result.requested, '/m7k2p9x4/song-123/song.json');
  assert.equal(result.element('song-title').textContent, '<A song>');
  assert.equal(result.element('audio').src, 'https://livemanager.app/m7k2p9x4/song-123/demo.m4a');
  assert.equal(result.element('play').disabled, false);
  assert.equal(result.element('artist').textContent, '@m7k2p9x4');
});

test('unpublished and malformed songs never enable playback', async () => {
  for (const response of [
    { ok: false },
    { ok: true, json: async () => ({ title: 'A song', audioURL: 'javascript:alert(1)' }) },
    { ok: true, json: async () => ({ title: '', audioURL: 'https://example.com/demo.mp3' }) },
    { ok: true, json: async () => ({ title: 'A song', audioURL: 'https://user:password@example.com/demo.mp3' }) },
  ]) {
    const result = await resolveSong(response);
    assert.match(result.element('player-status').textContent, /isn’t available yet/);
    assert.notEqual(result.element('play').disabled, false);
    assert.equal(result.element('audio').src, undefined);
  }
});

test('the generic share page does not request placeholder audio or song data', async () => {
  const result = await resolveSong(null, '/share/');
  assert.equal(result.requested, undefined);
});

test('app shares load anonymous public records and fresh asset URLs from CloudKit', async () => {
  let request;
  const result = await resolveSong(async (url, options) => {
    if (url.endsWith('song.json')) return { ok: false };
    if (url === '/share/cloudkit-config.json') return { ok: true, json: async () => ({ enabled: true, containerIdentifier: 'iCloud.com.superfort.LiveManager', apiToken: 'browser-token', developmentApiToken: 'development-browser-token' }) };
    request = { url, ...options };
    return { ok: true, json: async () => ({ records: [{
      recordType: 'PublicSongShare', recordName: 'song-m7k2p9x4-song-123',
      fields: { title: { value: 'App demo' }, username: { value: 'm7k2p9x4' }, songID: { value: 'song-123' },
        audio: { value: { downloadURL: 'https://example.com/${f}?signed=123' } }, fileExtension: { value: 'm4a' } },
    }] }) };
  }, '/m7k2p9x4/song-123/', '?environment=development');
  assert.match(request.url, /\/development\/public\/records\/lookup/);
  assert.equal(new URL(request.url).searchParams.get('ckAPIToken'), 'development-browser-token');
  assert.equal(request.credentials, 'omit');
  assert.deepEqual(JSON.parse(request.body).records, [{ recordName: 'song-m7k2p9x4-song-123' }]);
  assert.equal(result.element('song-title').textContent, 'App demo');
  assert.equal(result.element('audio').src, 'https://example.com/demo.m4a?signed=123');
});

test('CloudKit lookup errors never enable the player or request a private database', async () => {
  const requested = [];
  const result = await resolveSong(async (url) => {
    requested.push(url);
    if (url.endsWith('song.json')) return { ok: false };
    if (url === '/share/cloudkit-config.json') return { ok: true, json: async () => ({ enabled: true, containerIdentifier: 'iCloud.com.superfort.LiveManager', apiToken: 'browser-token' }) };
    return { ok: true, json: async () => ({ records: [{ recordName: 'song-m7k2p9x4-song-123', serverErrorCode: 'UNKNOWN_ITEM' }] }) };
  });
  assert.match(result.element('player-status').textContent, /isn’t available yet/);
  assert.equal(result.element('audio').src, undefined);
  assert.ok(requested.every((url) => !url.includes('/private/')));
  assert.match(requested.at(-1), /\/production\/public\/records\/lookup/);
});
