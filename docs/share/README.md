# Song share pages

Songs live at `https://livemanager.app/<username>/<song-id>/`. Until accounts
exist, the publishing helper generates a random username. Save that username
with the sender's app settings and pass it again for their next song. A real
username can use the same URL structure later. Keep the song ID stable when
updating a demo.

The player follows the main site's typography and colors, works on phones and
desktops, and supports playback and seeking. Native audio
controls remain available without JavaScript. Each generated page includes song
metadata for link previews and is excluded from search engine indexing.

## Generate a page

Requires Node.js 18.3 or newer. From the `docs` directory:

```sh
node share/publish-song.mjs \
  --username m7k2p9x4 \
  --id 6f118ecd-8b6d-4b88-a1bf-4db4233a8181 \
  --title "Late night idea" \
  --description "A first pass at the new track." \
  --audio /absolute/path/to/demo.m4a
```

Omit `--username` to generate a random string. Alternatively, pass
`--audio-url https://your-audio-host.example/demo.m4a` in place of `--audio`.
That URL must be publicly playable, allow browser playback, and remain valid
for the lifetime of the share. An iCloud Drive filesystem path is not a public
audio URL. Use MP3 or M4A for broad browser support.

The command prints the username, song ID, final URL and output directory. It
creates a real `username/song-id/index.html` and, for `--audio`, a copy of the
demo alongside it. Re-running with the same username and song ID updates that
share. It does not change the original audio. Relative asset URLs also work
on a GitHub Pages project-domain mirror.

Deploy the generated directory and `share` assets through this repository's
existing deployment workflow. `livemanager.app` is hosted on Netlify; the
repository also publishes a separate GitHub Pages mirror. There is no server or upload endpoint here;
the native app's current file-sharing action is not yet connected to this
publisher. That integration must publish the audio/page before sharing the URL.
All published audio is public to anyone with its URL. Removing a share means
removing its generated directory and deploying again. If changing audio formats
or switching to an external URL, also remove any old copied `demo.*` files.

## App integration

The live shell at `/share/` contains no sample audio. Netlify's `_redirects`
serves it at `/<username>/<song-id>/` when a generated song page does not already
exist. It reads `/<username>/<song-id>/song.json`, then loads the audio URL:

```json
{
  "title": "Song title",
  "description": "An optional note.",
  "audioURL": "https://your-audio-host.example/demo.m4a"
}
```

The publishing helper also writes this metadata, and supports relative audio
URLs such as `./demo.m4a`. App sharing must publish the audio and this metadata
before sending its link. Upload storage and an authenticated upload endpoint
remain part of the native app integration; the website does not create these.
Until a song is published, its landing page explains that it is unavailable.
Never send private library data or account credentials in song metadata.

To regenerate the shell after editing `song-page.mjs`, run:

```sh
node share/build-shell.mjs
```

## Verify

```sh
node --test share/*.test.mjs
python3 -m http.server 8000
```

Open the generated `/username/song-id/` URL on the local server. Pages are real
directories, so direct links and refreshes work on GitHub Pages without a
custom 404 router or changes to the download page and update feed.
