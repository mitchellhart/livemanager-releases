import assert from 'node:assert/strict';
import test from 'node:test';
import worker from './worker.mjs';

test('www song links redirect to the origin allowed by CloudKit', async () => {
  const response = await worker.fetch(new Request('https://www.livemanager.app/user/song/?environment=development'), {
    ASSETS: { fetch: () => { throw new Error('Redirect must happen before lookup'); } },
  });
  assert.equal(response.status, 308);
  assert.equal(response.headers.get('Location'), 'https://livemanager.app/user/song/?environment=development');
});

async function route(path, method = 'GET') {
  let forwarded;
  const response = await worker.fetch(new Request(`https://livemanager.app${path}`, { method }), {
    ASSETS: { fetch: async (request) => {
      forwarded = request;
      return new Response(request.method === 'HEAD' ? null : 'asset', { status: 200 });
    } },
  });
  return { url: new URL(forwarded.url), method: forwarded.method, response };
}

test('shared song URLs serve the player while retaining the environment query', async () => {
  for (const path of ['/m7k2p9x4/song-123', '/m7k2p9x4/song-123/']) {
    const result = await route(`${path}?environment=development`);
    assert.equal(result.url.pathname, '/share/');
    assert.equal(result.url.search, '?environment=development');
    assert.equal(result.response.status, 200);
  }
});

test('album URLs serve the album shell and keep missing album assets as 404s', async () => {
  for (const path of ['/user/album/id', '/user/album/id/']) {
    const result = await route(`${path}?environment=development`);
    assert.equal(result.url.pathname, '/share/album/');
    assert.equal(result.url.search, '?environment=development');
  }
  for (const path of ['/user/album/id/album.json', '/share/album/missing', '/user/album/id/cover.jpg']) {
    assert.equal((await route(path)).url.pathname, path);
  }
});

test('asset and metadata requests are never rewritten into song pages', async () => {
  for (const path of ['/', '/share/', '/share/player.css', '/share/player.js', '/share/cloudkit-config.json',
    '/assets/site-image.png', '/assets/fonts/PPObjectSans-Bold.ttf', '/appcast.xml',
    '/user/song/song.json', '/user/song/demo.m4a', '/assets/missing', '/SHARE/missing',
    '/user/song%20name', '/user/' + 'x'.repeat(129)]) {
    assert.equal((await route(path)).url.pathname, path);
  }
});

test('HEAD preserves its method and unsupported methods are not rewritten', async () => {
  const head = await route('/user/song/', 'HEAD');
  assert.equal(head.url.pathname, '/share/');
  assert.equal(head.method, 'HEAD');
  assert.equal(await head.response.text(), '');
  const post = await route('/user/song/', 'POST');
  assert.equal(post.url.pathname, '/user/song/');
  assert.equal(post.method, 'POST');
});
