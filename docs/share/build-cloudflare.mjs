import { cp, mkdir, readdir, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'dist');
await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, 'share'), { recursive: true });
await mkdir(path.join(output, 'share/album'), { recursive: true });

// Publish browser assets only. Netlify's broad _redirects rules must not be
// parsed by Cloudflare, where they would also rewrite matching asset URLs.
for (const file of ['index.html', 'appcast.xml', 'share/index.html', 'share/player.css',
  'share/player.js', 'share/song-data.js', 'share/cloudkit-config.json',
  'share/album/index.html', 'share/album.css', 'share/album.js', 'share/album-data.mjs', 'share/album-player.mjs']) {
  await cp(path.join(root, file), path.join(output, file));
}
await cp(path.join(root, 'assets'), path.join(output, 'assets'), {
  recursive: true, filter: (source) => path.basename(source) !== '.DS_Store',
});

// Preserve any static shares produced by publish-song.mjs. Cloudflare's
// asset-first routing gives these pages priority over the generic player.
const component = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const reserved = new Set(['assets', 'share', 'cloudflare', 'dist', 'scripts', 'tests']);
for (const user of await readdir(root, { withFileTypes: true })) {
  if (!user.isDirectory() || !component.test(user.name) || reserved.has(user.name.toLowerCase())) continue;
  for (const song of await readdir(path.join(root, user.name), { withFileTypes: true })) {
    if (!song.isDirectory() || !component.test(song.name)) continue;
    const directory = path.join(root, user.name, song.name);
    if (!(await stat(path.join(directory, 'index.html')).catch(() => null))?.isFile()) continue;
    await cp(directory, path.join(output, user.name, song.name), { recursive: true });
  }
}
console.log(`Prepared Cloudflare website assets in ${output}`);
