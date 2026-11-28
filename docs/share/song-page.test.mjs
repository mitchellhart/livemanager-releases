import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { publishSong } from './publish-song.mjs';

async function fixture(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'livemanager-share-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

const song = { username: 'm7k2p9x4', id: 'song-123', title: 'Late night idea', 'audio-url': 'https://example.com/demo.m4a' };

test('generates a real song route, static metadata and escaped sender content', async (t) => {
  const root = await fixture(t);
  const result = await publishSong({ ...song, title: '<script>alert("title")</script>', description: '" onload="bad & <note>' }, root);
  assert.equal(result.url, 'https://livemanager.app/m7k2p9x4/song-123/');
  const html = await readFile(path.join(result.directory, 'index.html'), 'utf8');
  assert.match(html, /<h1 id="song-title">&lt;script&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /property="og:title" content="&lt;script&gt;/);
  assert.match(html, /&quot; onload=&quot;bad &amp; &lt;note&gt;/);
  assert.match(html, /href="\.\.\/\.\.\/share\/player.css"/);
  assert.match(html, /controls preload="metadata"/);
  assert.doesNotMatch(html, /copy-link|copy-button|manual-copy/);
  const metadata = JSON.parse(await readFile(path.join(result.directory, 'song.json'), 'utf8'));
  assert.equal(metadata.audioURL, song['audio-url']);
});

test('copies local audio and updates the same URL without modifying the source', async (t) => {
  const root = await fixture(t);
  const source = path.join(root, 'source.mp3');
  await writeFile(source, 'first audio');
  const { 'audio-url': unused, ...localSong } = song;
  const first = await publishSong({ ...localSong, audio: source }, root);
  assert.equal(await readFile(path.join(first.directory, 'demo.mp3'), 'utf8'), 'first audio');
  await writeFile(source, 'updated audio');
  const second = await publishSong({ ...localSong, title: 'Updated song', audio: source }, root);
  assert.equal(first.url, second.url);
  assert.equal(await readFile(path.join(second.directory, 'demo.mp3'), 'utf8'), 'updated audio');
  assert.equal(await readFile(source, 'utf8'), 'updated audio');
  assert.match(await readFile(path.join(second.directory, 'index.html'), 'utf8'), /src="\.\/demo.mp3"/);
});

test('generates a random username when omitted', async (t) => {
  const root = await fixture(t);
  const result = await publishSong({ ...song, username: undefined }, root);
  assert.match(result.username, /^[a-f0-9]{12}$/);
  assert.equal(result.songID, song.id);
});

test('rejects invalid paths, reserved usernames, unsafe URLs and ambiguous audio', async (t) => {
  const root = await fixture(t);
  for (const overrides of [
    { username: '../outside' }, { id: '../../outside' }, { username: 'share' },
    { id: '' }, { title: '   ' }, { 'audio-url': 'javascript:alert(1)' },
    { 'audio-url': 'https://user:password@example.com/demo.mp3' },
    { audio: '/tmp/demo.mp3' }, { 'audio-url': undefined },
  ]) await assert.rejects(publishSong({ ...song, ...overrides }, root));
  assert.deepEqual(await readdir(root), []);
});

test('rejects a symlinked username before creating files outside the site', async (t) => {
  const root = await fixture(t);
  const outside = await fixture(t);
  await symlink(outside, path.join(root, song.username));
  await assert.rejects(publishSong(song, root), /inside the website/);
  assert.deepEqual(await readdir(outside), []);
});
