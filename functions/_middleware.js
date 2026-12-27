/**
 * Global Cloudflare Pages Functions middleware.
 * - Verifies context.env.DB binding exists on dynamic routes.
 * - Catches unhandled errors gracefully without leaking stack traces.
 * - Enforces edge caching (24h CDN TTL) and security headers.
 */

const CACHE_CONTROL = "public, max-age=86400, s-maxage=86400";
const SITE_NAME = "Bharat Plus Webstorie";
const STATIC_EXTENSIONS = /\.(?:html|txt|css|js|json|png|jpe?g|webp|svg|ico|woff2?)$/i;

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function renderErrorPage(status, title, message) {
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} | ${escapeHtml(SITE_NAME)}</title>
  <meta name="robots" content="noindex" />
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #fafaf9; color: #1c1917; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
    main { max-width: 520px; width: 100%; background: #ffffff; border: 1px solid #e7e5e4; border-radius: 10px; padding: 32px; }
    p.code { font-size: 13px; color: #b91c1c; font-weight: 700; margin: 0 0 8px; }
    h1 { font-size: 24px; margin: 0 0 12px; line-height: 1.3; }
    p.msg { font-size: 15px; line-height: 1.6; color: #57534e; margin: 0 0 24px; }
    a { display: inline-block; padding: 10px 18px; background: #1c1917; color: #ffffff; text-decoration: none; border-radius: 6px; font-size: 14px; font-weight: 600; }
  </style>
</head>
<body>
  <main>
    <p class="code">HTTP ${status}</p>
    <h1>${escapeHtml(title)}</h1>
    <p class="msg">${escapeHtml(message)}</p>
    <a href="/">Back to Homepage</a>
  </main>
</body>
</html>`;

  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}

export async function onRequest(context) {
  const { request, env, next } = context;
  const path = new URL(request.url).pathname;

  const isStaticAsset =
    STATIC_EXTENSIONS.test(path) &&
    path !== "/sitemap.xml" &&
    path !== "/rss.xml";

  if (!isStaticAsset && (!env || !env.DB)) {
    console.error("Missing Cloudflare D1 binding: context.env.DB is undefined");
    if (path.endsWith(".xml")) {
      return new Response(
        '<?xml version="1.0" encoding="UTF-8"?><error>Database binding unavailable</error>',
        {
          status: 503,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "no-store",
          },
        }
      );
    }
    return renderErrorPage(
      503,
      "Service temporarily unavailable",
      "Cloudflare D1 binding (DB) is not configured for this environment. Attach your D1 database in Pages Settings > Functions > D1 Database Bindings."
    );
  }

  try {
    const response = await next();
    const headers = new Headers(response.headers);

    if (response.ok && !headers.has("Cache-Control")) {
      headers.set("Cache-Control", CACHE_CONTROL);
    }
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (err) {
    console.error("Unhandled route error:", err && err.message ? err.message : err);
    if (path.endsWith(".xml")) {
      return new Response(
        '<?xml version="1.0" encoding="UTF-8"?><error>Internal Server Error</error>',
        {
          status: 500,
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "no-store",
          },
        }
      );
    }
    return renderErrorPage(
      500,
      "Something went wrong",
      "We could not load this page right now. Please try again in a moment."
    );
  }
}
