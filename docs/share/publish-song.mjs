#!/usr/bin/env node
import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, realpath, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { renderSongPage } from './song-page.mjs';

const siteDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const help = `Create a shareable song page for the existing static website.

node share/publish-song.mjs --id SONG_ID --title "Song title" --audio /path/to/demo.m4a

Options:
  --username NAME    URL username; defaults to a random 12-character string.
                    Reuse the returned username for the same person.
  --audio FILE       Copy a browser-playable demo into the song's directory.
  --audio-url URL    Use an existing public HTTPS audio URL instead of a file.
  --description TEXT Optional note from the sender.
  --help            Show this help.

Outputs /USERNAME/SONG_ID/index.html. Deploy docs with the existing GitHub Pages
workflow to make the printed URL live. This command does not upload or deploy.
`;

export async function publishSong(options, outputDirectory = siteDirectory) {
  const { title, id, description = '' } = options;
  const username = options.username || randomBytes(6).toString('hex');
  // Two safe path components; never accept paths from native app identifiers.
  const component = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
  if (!component.test(username) || !component.test(id || '')) throw new Error('Username and song ID must be 1–128 letters, numbers, hyphens or underscores, starting with a letter or number.');
  if (['assets', 'share', 'scripts', 'tests'].includes(username.toLowerCase())) throw new Error('That username is reserved.');
  if (typeof title !== 'string' || !title.trim()) throw new Error('A song title is required.');
  if (Boolean(options.audio) === Boolean(options['audio-url'])) throw new Error('Provide exactly one of --audio or --audio-url.');

  let audioURL, source, extension;
  if (options['audio-url']) {
    const url = new URL(options['audio-url']);
    if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Audio URLs must use HTTPS without embedded credentials.');
    audioURL = url.href;
  } else {
    source = path.resolve(options.audio);
    extension = path.extname(source).toLowerCase();
    if (!['.mp3', '.m4a', '.wav', '.ogg', '.aac', '.mp4', '.webm', '.flac'].includes(extension)) throw new Error('Use a browser-playable audio file (MP3, M4A, WAV, OGG, AAC, MP4, WebM or FLAC).');
    if (!(await stat(source)).isFile()) throw new Error('The audio source must be a file.');
    audioURL = `./demo${extension}`;
  }

  // Check each parent before creating children, including existing symlinks.
  const root = await realpath(outputDirectory);
  const userDirectory = path.join(root, username);
  await mkdir(userDirectory, { recursive: true });
  const resolvedUser = await realpath(userDirectory);
  if (!resolvedUser.startsWith(root + path.sep)) throw new Error('The username directory must be inside the website.');
  const directory = path.join(userDirectory, id);
  await mkdir(directory, { recursive: true });
  const resolved = await realpath(directory);
  if (!resolved.startsWith(root + path.sep)) throw new Error('The song directory must be inside the website.');
  if (source) {
    const target = path.join(directory, `demo${extension}`);
    // An atomic replacement keeps an existing share playable during updates.
    const temporary = path.join(directory, `.audio-${randomBytes(6).toString('hex')}`);
    await copyFile(source, temporary);
    await rename(temporary, target);
  }
  const canonicalURL = `https://livemanager.app/${username}/${id}/`;
  const html = renderSongPage({ title: title.trim(), username, songID: id, audioURL, description, canonicalURL });
  const metadata = { title: title.trim(), username, songID: id, audioURL, description };
  const metadataTemporary = path.join(directory, `.metadata-${randomBytes(6).toString('hex')}`);
  await writeFile(metadataTemporary, `${JSON.stringify(metadata, null, 2)}\n`);
  await rename(metadataTemporary, path.join(directory, 'song.json'));
  const temporary = path.join(directory, `.page-${randomBytes(6).toString('hex')}`);
  await writeFile(temporary, html);
  await rename(temporary, path.join(directory, 'index.html'));
  return { username, songID: id, url: canonicalURL, directory };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { values } = parseArgs({ options: {
      id: { type: 'string' }, title: { type: 'string' }, username: { type: 'string' },
      audio: { type: 'string' }, 'audio-url': { type: 'string' }, description: { type: 'string' },
      help: { type: 'boolean' },
    } });
    if (values.help) process.stdout.write(help);
    else process.stdout.write(`${JSON.stringify(await publishSong(values), null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error.message}\nRun with --help for usage.\n`);
    process.exitCode = 1;
  }
}
