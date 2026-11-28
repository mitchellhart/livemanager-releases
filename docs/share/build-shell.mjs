import { writeFile } from 'node:fs/promises';
import { renderSongPage } from './song-page.mjs';

await writeFile(new URL('./index.html', import.meta.url), renderSongPage({
  title: 'Shared song', username: '', songID: '', audioURL: '',
  canonicalURL: 'https://livemanager.app/share/', assetPrefix: '/', resolveSong: true,
}));
