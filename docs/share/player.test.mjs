import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(new URL('./player.js', import.meta.url), 'utf8');

function player() {
  const elements = new Map();
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, {
      listeners: {}, attributes: {}, value: 0, hidden: false,
      addEventListener(name, callback) { (this.listeners[name] ??= []).push(callback); },
      setAttribute(name, value) { this.attributes[name] = value; },
      toggleAttribute(name, enabled) { if (enabled) this.attributes[name] = ''; else delete this.attributes[name]; },
      dispatch(name) { return Promise.all((this.listeners[name] || []).map((callback) => callback())); },
    });
    return elements.get(id);
  };
  const audio = get('audio');
  Object.assign(audio, {
    currentTime: 0, duration: NaN, paused: true, ended: false,
    async play() { this.paused = false; this.ended = false; this.dispatch('play'); this.dispatch('playing'); },
    pause() { this.paused = true; this.dispatch('pause'); },
  });
  vm.runInNewContext(source, {
    document: { getElementById: get },
  });
  return { audio, get };
}

test('play, pause and ended events update controls, icons and status', async () => {
  const { audio, get } = player();
  assert.equal(audio.controls, false);
  await get('play').dispatch('click');
  assert.equal(get('play').attributes['aria-label'], 'Pause song');
  assert.equal(get('play-icon').attributes.hidden, '');
  assert.equal(get('pause-icon').attributes.hidden, undefined);
  assert.equal(get('player-status').textContent, 'Now playing.');
  await get('play').dispatch('click');
  assert.equal(get('play').attributes['aria-label'], 'Play song');
  assert.equal(get('pause-icon').attributes.hidden, '');
  assert.equal(get('player-status').textContent, 'Paused.');
  audio.ended = true;
  audio.dispatch('ended');
  assert.equal(get('player-status').textContent, 'Play it again?');
});

test('metadata enables seeking and updates accessible elapsed time', () => {
  const { audio, get } = player();
  assert.equal(get('seek').disabled, true);
  audio.duration = 125;
  audio.dispatch('loadedmetadata');
  assert.equal(get('seek').disabled, false);
  assert.equal(get('duration').textContent, '2:05');
  get('seek').value = '65';
  get('seek').dispatch('input');
  assert.equal(audio.currentTime, 65);
  assert.equal(get('elapsed').textContent, '1:05');
  assert.equal(get('seek').attributes['aria-valuetext'], '1:05 of 2:05');
});

test('media errors and playback rejection are explained to the listener', async () => {
  const { audio, get } = player();
  audio.play = async () => { throw new Error('Unavailable'); };
  await get('play').dispatch('click');
  assert.match(get('player-status').textContent, /couldn’t be loaded/);
  audio.error = { code: 4 };
  audio.dispatch('error');
  assert.match(get('player-status').textContent, /ask the sender/);
});
