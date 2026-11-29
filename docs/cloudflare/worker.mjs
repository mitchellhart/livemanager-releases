const component = '[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}';
const songRoute = new RegExp(`^/(${component})/(${component})/?$`);
const albumRoute = new RegExp(`^/(${component})/album/(${component})/?$`);
const reserved = new Set(['assets', 'share', 'cloudflare', 'dist', 'scripts', 'tests']);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'www.livemanager.app') {
      url.hostname = 'livemanager.app';
      return Response.redirect(url, 308);
    }
    const match = url.pathname.match(songRoute);
    const album = url.pathname.match(albumRoute);
    // Wrangler serves existing assets before invoking this handler. Only a
    // missing song route receives the shared player; missing JSON, scripts,
    // fonts and images must retain their normal 404 responses.
    const owner = album?.[1] || match?.[1];
    if ((request.method === 'GET' || request.method === 'HEAD') && owner && !reserved.has(owner.toLowerCase())) {
      url.pathname = album ? '/share/album/' : '/share/';
      return env.ASSETS.fetch(new Request(url, request));
    }
    return env.ASSETS.fetch(request);
  },
};
