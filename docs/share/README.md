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
existing deployment workflow. The Cloudflare Worker `livemanager-releases`
is configured by the repository's root `wrangler.jsonc`; the
repository also publishes a separate GitHub Pages mirror. The helper is an
optional static publisher; native app shares use the CloudKit path below.
All published audio is public to anyone with its URL. Removing a share means
removing its generated directory and deploying again. If changing audio formats
or switching to an external URL, also remove any old copied `demo.*` files.

## App integration

The live shell at `/share/` contains no sample audio. Cloudflare serves static
assets first; `cloudflare/worker.mjs` serves the shell for missing
`/<username>/<song-id>/` routes. Missing metadata and assets retain HTTP 404
so the player can fall back to CloudKit. The original Netlify `_redirects`
is retained for rollback and is excluded from Cloudflare's upload.
Static shares can supply `/<username>/<song-id>/song.json`:

```json
{
  "title": "Song title",
  "description": "An optional note.",
  "audioURL": "https://your-audio-host.example/demo.m4a"
}
```

The publishing helper writes this metadata and supports relative audio URLs
such as `./demo.m4a`.

Mac and iOS share through `SongShareService` in the app repository. It saves
the selected demo as a `CKAsset` in the `PublicSongShare` record type in
`iCloud.com.superfort.LiveManager`'s **public** database. Only the song title,
opaque username, song ID, file extension and update date accompany the audio.
Private library records, notes, paths and ratings are not copied.

The username is a 12-character digest of the container-scoped iCloud user ID;
the raw account ID never appears in the URL. `Song.publicShareID` is created
once and synced privately, so sharing again updates the same link. A Mac
song's selected alternate bounce replaces the audio at that song's URL.

When static metadata is absent, `song-data.js` looks up the public record
named `song-<username>-<song-id>` through Apple's CloudKit Web Services API.
It fetches a fresh asset download URL on each visit instead of storing an
expiring asset URL in the shared link. Recipients need no iCloud sign-in.
Development builds include `?environment=development`; normal links read
Production. There is no developer management token or server signing key in
the website or either app.

`cloudkit-config.json` contains the domain-restricted **browser API tokens**:
`apiToken` for Production and `developmentApiToken` for Development.
The app checks that configuration before upload and verifies the published
record through the same anonymous web lookup before presenting its share
sheet. Until a song is published, its page shows an unavailable state.

CloudKit setup requires an additive `PublicSongShare` record type with `title`,
`username`, `songID`, and `fileExtension` as STRING, `audio` as ASSET, and
`updatedAt` as TIMESTAMP. Grant READ to `_world`, CREATE to `_icloud`, and WRITE
to `_creator`. Add the optional STRING field `CD_publicShareID` to `CD_Song`
and promote the additive schema to Production before distributing the apps.
Preserve existing fields, indexes and permissions when importing a schema.

Shared audio remains published when a local song is deleted. To revoke a
share, delete its exact `PublicSongShare` record in CloudKit Console. The app
does not currently offer an unshare control. Never publish private library data
or account credentials in a public record or in static song metadata.

## Album sharing

Open an album in either app and choose **Share Album** in the toolbar. The
Mac album context menu also offers **Share Album**. The app opens a modal with
the album cover when present, publishing progress, and the finished selectable
link. **Copy Link** leaves a visible confirmation in the modal until it closes.
Use **Open Album Page** to view the published album. The publisher includes
the complete album in track order, independent of search
text, filters or selected songs. The album's default demos are published
through the same `PublicSongShare` service as individual song shares. Songs
without demos remain in the list with playback disabled; a demo that exists
but is unavailable on the current device stops publishing with an error.

Album links use `https://livemanager.app/<username>/album/<album-id>/`.
`Album.publicShareID` is optional and privately synced, so re-sharing keeps the
same link. The manifest is published after the demos and replaces the previous
track order and membership. Re-sharing also updates the cover, or removes the
public cover when the album no longer has artwork. Already published song
records remain available through their existing individual links.

`PublicAlbumShare` contains `title`, `username`, `albumID`, and `tracks` as
STRING, optional `artwork` as ASSET, and `updatedAt` as TIMESTAMP. `tracks` is a
JSON array of song IDs, display titles, demo availability and optional duration.
It contains no private library paths, notes, tags, ratings or account IDs.
Grant READ to `_world`, CREATE to `_icloud`, and WRITE to `_creator`. Add
`CD_Album.CD_publicShareID` as optional STRING and promote both additions to
Production before distributing app builds.

The web player looks up the exact album record and its listed public song
records, fetching fresh asset URLs on every visit. It preserves unavailable
tracks and displays the complete song list before audio lookups finish. A
failed audio batch affects those demos without hiding the album's other songs.
Network failures offer a retry; deleted album records show an unavailable state
instead of suggesting that publishing is still in progress. The player
uses one audio element for individual playback, pause/resume,
seeking, previous/next, and automatic advancement to the next playable song.
Artwork is optional and falls back to the site's record illustration if absent
or unavailable. The publisher currently supports up to 1,000 songs per album.

To regenerate the shell after editing `song-page.mjs`, run:

```sh
node share/build-shell.mjs
```

## Verify

```sh
node --test share/*.test.mjs cloudflare/*.test.mjs
python3 -m http.server 8000
```

Open the generated `/username/song-id/` URL on the local server. Pages are real
directories, so direct links and refreshes work on GitHub Pages without a
custom 404 router or changes to the download page and update feed.

## Cloudflare deployment

The existing Worker is connected to `mitchellhart/livemanager-releases`,
production branch `main`. Its root directory is `/`, its build command is
empty, and its deploy command is `npx wrangler deploy`. Wrangler automatically
runs `node docs/share/build-cloudflare.mjs` from the root configuration.
That script stages the homepage, update feed, shared player, browser token
configuration, fonts/images and generated static song pages in `docs/dist`.
It excludes source files, tests and Netlify-specific redirects.

For a local Cloudflare preview, run from the repository root:

```sh
npx wrangler dev
```

The shared player is available at `/share/` and at any valid song route.
CloudKit playback requires the `https://livemanager.app` origin because the
browser tokens are domain-restricted. Use the preview to verify layout,
routing, asset content types and missing-metadata HTTP 404s. Verify actual
song playback on the custom domain after attaching it to the Worker.

The production routes are `livemanager.app/*` and `www.livemanager.app/*` in
the Cloudflare zone. Both hostnames use proxied DNS records; requests are
served by the Worker and its asset binding without fetching a Netlify origin.
Dynamic song links on `www` redirect to the apex domain allowed by CloudKit.

Keep the existing Netlify site until the custom domain and real song playback
have been verified on Cloudflare. The apps keep the same website URLs and
CloudKit database, so a hosting migration requires no app rebuild or audio move.
