/**
 * AMP Web Story route (/story/[slug])
 * - 100% valid AMP HTML (<html ⚡ lang="...">)
 * - Dual-language support (?lang=hi | ?lang=en)
 * - Rotates through multiple HD images in images_json cropped to 720x1280 via wsrv.nl
 * - Supports <amp-story-auto-ads> (configure your AdSense/Ad Manager slot via env or inline JSON)
 * - Bottom gradient scrim text overlays & <amp-story-page-outlink> on slide 8
 */

const CACHE_CONTROL = "public, max-age=86400, s-maxage=86400";
const SITE_ORIGIN = "https://webstorie.site";
const SITE_NAME = "Bharat Plus Webstorie";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function safeImageUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || "").trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function parseImagesJson(imagesJson) {
  try {
    const parsed = JSON.parse(String(imagesJson || "[]"));
    if (Array.isArray(parsed)) return parsed.map(safeImageUrl).filter(Boolean);
  } catch {
    // ignore malformed JSON
  }
  return [];
}

function buildVerticalWsrvUrl(rawUrl) {
  const clean = safeImageUrl(rawUrl);
  if (!clean) return "";
  return `https://wsrv.nl/?url=${encodeURIComponent(clean)}&w=720&h=1280&fit=cover&a=attention&output=webp&q=80`;
}

function parseSlides(slidesJson, fallbackTitle) {
  let list = [];
  try {
    const parsed = JSON.parse(String(slidesJson || "[]"));
    if (Array.isArray(parsed)) list = parsed;
  } catch {
    list = [];
  }

  const normalized = list.slice(0, 8).map((item, idx) => ({
    heading: String(item && item.heading ? item.heading : `${idx + 1} / 8`).slice(0, 80),
    caption: String(item && item.caption ? item.caption : "").slice(0, 180),
  }));

  while (normalized.length < 8) {
    const n = normalized.length + 1;
    normalized.push({
      heading: String(fallbackTitle).slice(0, 54),
      caption: `Slide ${n} of 8 — read the complete analysis in the full article.`,
    });
  }
  return normalized.slice(0, 8);
}

export async function onRequestGet(context) {
  const { params, env, request } = context;
  const reqUrl = new URL(request.url);
  const origin = SITE_ORIGIN;
  const slugParam = String(params.slug || "").trim();
  const requestedLang = (reqUrl.searchParams.get("lang") || "hi").toLowerCase() === "en" ? "en" : "hi";

  if (!slugParam) {
    return new Response("Story not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const post = await env.DB.prepare(
    `SELECT id, slug, category, title_hi, slides_hi_json, title_en, slides_en_json, images_json, created_at
     FROM posts WHERE slug = ? LIMIT 1`
  )
    .bind(slugParam)
    .first();

  if (!post) {
    return new Response("Web Story not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const hasHi = Boolean(post.title_hi || post.slides_hi_json);
  const hasEn = Boolean(post.title_en || post.slides_en_json);
  let activeLang = requestedLang;
  if (activeLang === "en" && !hasEn && hasHi) activeLang = "hi";
  if (activeLang === "hi" && !hasHi && hasEn) activeLang = "en";

  const slug = String(post.slug);
  const encodedSlug = encodeURIComponent(slug);
  const title = String(
    (activeLang === "en" ? post.title_en : post.title_hi) || post.title_hi || post.title_en || "Visual Story"
  );
  const category = String(post.category || "News");
  const slidesRaw = activeLang === "en" ? post.slides_en_json || post.slides_hi_json : post.slides_hi_json || post.slides_en_json;
  const slides = parseSlides(slidesRaw, title);
  const images = parseImagesJson(post.images_json);

  const suffix = activeLang === "en" && hasEn ? "?lang=en" : "";
  const storyCanonical = `${origin}/story/${encodedSlug}${suffix}`;
  const articleUrl = `${origin}/post/${encodedSlug}${suffix}`;

  const posterPortrait = images.length ? buildVerticalWsrvUrl(images[0]) : "";
  const publisherLogo = images.length
    ? `https://wsrv.nl/?url=${encodeURIComponent(images[0])}&w=96&h=96&fit=cover&output=webp&q=80`
    : `${origin}/favicon.ico`;

  // Optional AdSense auto-ads client/slot injected purely from Cloudflare env vars
  const adClient = env && env.ADSENSE_CLIENT ? String(env.ADSENSE_CLIENT).trim() : "";
  const adSlot = env && env.ADSENSE_STORY_SLOT ? String(env.ADSENSE_STORY_SLOT).trim() : "";
  const autoAdsConfig =
    adClient && adSlot
      ? {
          "ad-attributes": {
            type: "adsense",
            "data-ad-client": adClient,
            "data-ad-slot": adSlot,
          },
        }
      : {
          "ad-attributes": {
            type: "doubleclick",
            "data-slot": "/30497360/a4a/amp_story_dfp_example",
          },
        };

  const pagesHtml = slides
    .map((slide, index) => {
      const pageNum = index + 1;
      const isLast = pageNum === 8;
      const rawImg = images.length ? images[index % images.length] : "";
      const imgSrc = rawImg ? buildVerticalWsrvUrl(rawImg) : "";
      const heading = escapeHtml(slide.heading);
      const caption = escapeHtml(slide.caption);

      return `
    <amp-story-page id="slide-${pageNum}"${isLast ? "" : ' auto-advance-after="6s"'}>
      <amp-story-grid-layer template="fill">
        ${
          imgSrc
            ? `<amp-img src="${escapeHtml(imgSrc)}" width="720" height="1280" layout="responsive" alt="${heading}"></amp-img>`
            : ""
        }
      </amp-story-grid-layer>
      <amp-story-grid-layer template="vertical" class="overlay-layer">
        <div class="story-copy">
          <p class="story-kicker">${escapeHtml(category)} &middot; ${pageNum} / 8</p>
          <h1>${heading}</h1>
          ${caption ? `<p class="story-caption">${caption}</p>` : ""}
        </div>
      </amp-story-grid-layer>
      ${
        isLast
          ? `<amp-story-page-outlink layout="nodisplay">
        <a href="${escapeHtml(articleUrl)}">${activeLang === "hi" ? "पूरा लेख पढ़ें" : "Read Full Article"}</a>
      </amp-story-page-outlink>`
          : ""
      }
    </amp-story-page>`;
    })
    .join("\n");

  const ampHtml = `<!doctype html>
<html ⚡ lang="${activeLang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,minimum-scale=1,initial-scale=1" />
  <title>${escapeHtml(title)} | ${escapeHtml(SITE_NAME)}</title>
  <link rel="canonical" href="${escapeHtml(storyCanonical)}" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <script async src="https://cdn.ampproject.org/v0.js"></script>
  <script async custom-element="amp-story" src="https://cdn.ampproject.org/v0/amp-story-1.0.js"></script>
  <script async custom-element="amp-story-auto-ads" src="https://cdn.ampproject.org/v0/amp-story-auto-ads-0.1.js"></script>
  <style amp-boilerplate>body{-webkit-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-moz-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-ms-animation:-amp-start 8s steps(1,end) 0s 1 normal both;animation:-amp-start 8s steps(1,end) 0s 1 normal both}@-webkit-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-moz-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-ms-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-o-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}</style><noscript><style amp-boilerplate>body{-webkit-animation:none;-moz-animation:none;-ms-animation:none;animation:none}</style></noscript>
  <style amp-custom>
    amp-story {
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #ffffff;
    }
    amp-story-page {
      background-color: #0c0a09;
    }
    .overlay-layer {
      align-content: end;
      padding: 0;
    }
    .story-copy {
      padding: 96px 24px 60px;
      background: linear-gradient(180deg, rgba(12,10,9,0) 0%, rgba(12,10,9,0.72) 45%, rgba(12,10,9,0.95) 100%);
    }
    .story-kicker {
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #fca5a5;
      margin: 0 0 8px;
    }
    h1 {
      font-size: 26px;
      line-height: 1.24;
      font-weight: 800;
      margin: 0 0 10px;
      color: #ffffff;
    }
    .story-caption {
      font-size: 16px;
      line-height: 1.48;
      color: #f5f5f4;
      margin: 0;
    }
  </style>
</head>
<body>
  <amp-story standalone
    title="${escapeHtml(title)}"
    publisher="${escapeHtml(SITE_NAME)}"
    publisher-logo-src="${escapeHtml(publisherLogo)}"
    poster-portrait-src="${escapeHtml(posterPortrait)}">
    <amp-story-auto-ads>
      <script type="application/json">${JSON.stringify(autoAdsConfig).replace(/</g, "\\u003c")}</script>
    </amp-story-auto-ads>
    ${pagesHtml}
  </amp-story>
</body>
</html>`;

  return new Response(ampHtml, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": CACHE_CONTROL,
    },
  });
}
