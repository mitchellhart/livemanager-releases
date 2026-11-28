import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const script = await readFile(new URL('./song-data.js', import.meta.url), 'utf8');
async function resolveSong(response, pathname = '/m7k2p9x4/song-123/') {
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, { dataset: {}, setAttribute() {} });
    return elements.get(id);
  };
  let requested;
  await vm.runInNewContext(script, {
    document: { getElementById: element, querySelector: element },
    location: { pathname, origin: 'https://livemanager.app' }, URL,
    fetch: async (url) => { requested = url; return response; },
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
