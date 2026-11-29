import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { AlbumPlayer } from './album-player.mjs';
import { albumRoute } from './album-data.mjs';

const source = (await readFile(new URL('./album.js', import.meta.url), 'utf8')).replace(/^import .*;\n/gm, '');
const html = await readFile(new URL('./album/index.html', import.meta.url), 'utf8');

class Element {
  constructor() { this.children = []; this.attributes = {}; this.listeners = {}; this.hidden = true; }
  addEventListener(event, callback) { (this.listeners[event] ??= []).push(callback); }
  async dispatch(event) { for (const callback of this.listeners[event] ?? []) await callback(); }
  setAttribute(name, value) { this.attributes[name] = value; }
  removeAttribute(name) { delete this.attributes[name]; }
  toggleAttribute(name, value) { if (value) this.attributes[name] = ''; else delete this.attributes[name]; }
  append(...children) { this.children.push(...children); }
  querySelector(selector) {
    for (const child of this.children) {
      if (child.className === selector.slice(1)) return child;
      const nested = child.querySelector(selector);
      if (nested) return nested;
    }
    return null;
  }
}

function albumPage({ legacyShell = false } = {}) {
  const elements = new Map([...html.matchAll(/\bid="([^"]+)"/g)].map((match) => [match[1], new Element()]));
  if (legacyShell) { elements.delete('retry-album'); elements.delete('copy-link'); }
  const get = (id) => elements.get(id) ?? null;
  const audio = get('audio');
  Object.assign(audio, { paused: true, ended: false, currentTime: 0, duration: NaN,
    pause() { this.paused = true; void this.dispatch('pause'); },
    load() { this.currentTime = 0; this.ended = false; },
    async play() { this.paused = false; void this.dispatch('playing'); },
  });
  const album = { username: 'artist', albumID: 'album123', title: '<An album>', audioLoading: true, artworkURL: null,
    tracks: [
      { songID: 'first', title: '<First song>', hasAudio: true, audioURL: null, audioStatus: 'loading', duration: 90 },
      { songID: 'second', title: 'An idea', hasAudio: false, audioURL: null, audioStatus: 'none', duration: null },
    ] };
  let release;
  const audioPending = new Promise((resolve) => { release = resolve; });
  vm.runInNewContext(source, {
    document: { getElementById: get, createElement: () => new Element() },
    location: { pathname: '/artist/album/album123/', search: '', reload() {} },
    albumRoute, AlbumPlayer, URL, URLSearchParams, navigator: {}, setTimeout, clearTimeout,
    loadAlbum: async ({ onUpdate }) => {
      onUpdate(album);
      await audioPending;
      album.audioLoading = false;
      onUpdate(album);
      return album;
    },
  });
  return { get, album, release, rows: () => get('tracks').children.map((row) => row.children[0]) };
}

test('the actual album page renders its complete song list while audio is still pending', async () => {
  const page = albumPage();
  assert.equal(page.get('album-title').textContent, '<An album>');
  assert.equal(page.get('track-section').hidden, false);
  assert.equal(page.rows().length, 2);
  assert.equal(page.rows()[0].querySelector('.track-title').textContent, '<First song>');
  assert.equal(page.rows()[0].querySelector('.track-duration').textContent, 'Loading demo…');
  assert.equal(page.rows()[0].disabled, true);
  page.album.tracks[0].audioURL = 'https://audio.example.com/demo.m4a';
  page.album.tracks[0].audioStatus = 'ready';
  page.release();
  await new Promise(setImmediate);
  assert.equal(page.rows().length, 2, 'Refreshing availability must not duplicate song rows');
  assert.equal(page.rows()[0].disabled, false);
  assert.equal(page.rows()[1].disabled, true);
  assert.equal(page.get('play-album').disabled, false);
  await page.rows()[0].dispatch('click');
  assert.equal(page.get('now-playing').textContent, '<First song>');
});

test('audio failure keeps song titles visible and offers a retry', async () => {
  const page = albumPage();
  page.album.tracks[0].audioStatus = 'error';
  page.release();
  await new Promise(setImmediate);
  assert.equal(page.get('track-section').hidden, false);
  assert.equal(page.rows().length, 2);
  assert.equal(page.get('retry-album').hidden, false);
  assert.match(page.get('album-status').textContent, /song list is ready/);
  assert.equal(page.rows()[0].querySelector('.track-duration').textContent, 'Demo unavailable');
});

test('an older cached shell without optional sharing or retry controls still renders songs', async () => {
  const page = albumPage({ legacyShell: true });
  page.album.tracks[0].audioStatus = 'error';
  page.release();
  await new Promise(setImmediate);
  assert.equal(page.get('track-section').hidden, false);
  assert.equal(page.rows().length, 2);
  assert.match(page.get('album-status').textContent, /song list is ready/);
});
