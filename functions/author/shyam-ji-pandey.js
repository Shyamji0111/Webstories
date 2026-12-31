const SITE_ORIGIN = "https://webstorie.site";
const SITE_NAME = "Bharat Plus Webstorie";
const AUTHOR_NAME = "Shyam Ji Pandey";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

export async function onRequestGet() {
  const canonicalUrl = `${SITE_ORIGIN}/author/shyam-ji-pandey`;
  const personLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: AUTHOR_NAME,
    url: canonicalUrl,
    worksFor: { "@type": "Organization", name: SITE_NAME, url: SITE_ORIGIN },
  };
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${AUTHOR_NAME} | ${SITE_NAME}</title>
  <meta name="description" content="Author page for ${AUTHOR_NAME}, whose byline appears on articles published by ${SITE_NAME}." />
  <meta name="robots" content="index, follow" />
  <link rel="canonical" href="${canonicalUrl}" />
  <script type="application/ld+json">${JSON.stringify(personLd).replace(/</g, "\\\\u003c")}</script>
  <style>
    body { margin: 0; padding: 32px 18px; font-family: system-ui, sans-serif; line-height: 1.65; color: #1c1917; background: #fafaf9; }
    main { max-width: 720px; margin: 8vh auto; padding: 28px; background: #fff; border: 1px solid #e7e5e4; border-radius: 12px; }
    h1 { line-height: 1.2; }
    a { color: #b91c1c; font-weight: 650; }
    .role { color: #57534e; }
  </style>
</head>
<body>
  <main>
    <p><a href="/">Bharat Plus Webstorie</a></p>
    <h1>${AUTHOR_NAME}</h1>
    <p class="role">Author · Bharat Plus Webstorie</p>
    <p>This page identifies the author byline used on articles published by Bharat Plus Webstorie. Article details and publication dates are shown on each individual story page.</p>
    <p><a href="/">Browse the latest articles</a></p>
  </main>
</body>
</html>`;
  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=900",
    },
  });
}
