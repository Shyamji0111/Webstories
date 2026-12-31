/**
 * AMP Web Story route (/story/[slug])
 * - 100% valid AMP HTML (<html ⚡ lang="...">)
 * - Dual-language support (?lang=hi | ?lang=en)
 * - Uses portrait-cropped images from the stored D1 editorial image
 * - Supports <amp-story-auto-ads> (configure your AdSense/Ad Manager slot via env or inline JSON)
 * - Bottom gradient scrim text overlays & <amp-story-page-outlink> on slide 8
 */

const CACHE_CONTROL = "public, max-age=300, s-maxage=900";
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
  const value = String(rawUrl || "").trim();
  if (value.startsWith("/image/") && /^[0-9]+$/.test(value.slice(7))) return value;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function storyImageUrl(rawUrl) {
  const safe = safeImageUrl(rawUrl);
  if (!safe) return "";
  const absolute = safe.startsWith("/") ? SITE_ORIGIN + safe : safe;
  return "https://wsrv.nl/?url=" + encodeURIComponent(absolute) + "&w=720&h=1280&fit=cover&output=webp";
}

function storyPosterImageUrl(rawUrl) {
  const safe = safeImageUrl(rawUrl);
  if (!safe) return "";
  const absolute = safe.startsWith("/") ? SITE_ORIGIN + safe : safe;
  return "https://wsrv.nl/?url=" + encodeURIComponent(absolute) + "&w=640&h=853&fit=cover&output=webp";
}

function parseImagesJson(imagesJson) {
  try {
    const parsed = JSON.parse(String(imagesJson || "[]"));
    const selected = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.story) ? parsed.story : []);
    return selected.map((item) => {
      const value = String(item || "").trim();
      if (value.startsWith("/image/") && /^[0-9]+$/.test(value.slice(7))) return value;
      return safeImageUrl(value);
    }).filter(Boolean);
  } catch {
    return [];
  }
}

function toIsoDate(value) {
  const raw = String(value || "").trim();
  if (!raw) return "";
  const normalized = raw.replace(" ", "T");
  const date = new Date(/[zZ]|[+-]\d{2}:\d{2}$/.test(normalized) ? normalized : normalized + "Z");
  return Number.isNaN(date.getTime()) ? "" : date.toISOString();
}

function parseSlides(slidesJson) {
  try {
    const parsed = JSON.parse(String(slidesJson || "[]"));
    if (!Array.isArray(parsed) || parsed.length !== 8) return [];
    const normalized = parsed.map((item) => ({
      heading: String(item && item.heading ? item.heading : "").trim().slice(0, 80),
      caption: String(item && item.caption ? item.caption : "").trim().slice(0, 180),
    }));
    if (normalized.some((slide) => !slide.heading || !slide.caption)) return [];
    return normalized;
  } catch {
    return [];
  }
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

  const slidesHi = parseSlides(post.slides_hi_json);
  const slidesEn = parseSlides(post.slides_en_json);
  const hasHi = Boolean(post.title_hi && slidesHi.length === 8);
  const hasEn = Boolean(post.title_en && slidesEn.length === 8);
  if (!hasHi && !hasEn) {
    return new Response("This post does not have a complete 8-slide Web Story yet.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
    });
  }
  let activeLang = requestedLang;
  if (activeLang === "en" && !hasEn && hasHi) activeLang = "hi";
  if (activeLang === "hi" && !hasHi && hasEn) activeLang = "en";

  const slug = String(post.slug);
  const encodedSlug = encodeURIComponent(slug);
  const title = String(
    (activeLang === "en" ? post.title_en : post.title_hi) || post.title_hi || post.title_en || "Visual Story"
  );
  const category = String(post.category || "News");
  const slides = activeLang === "en" ? slidesEn : slidesHi;
  const images = parseImagesJson(post.images_json);
  // New posts store [1200x675 article cover, portrait story image 1, 2, 3].
  // Older posts with a single image keep their backward-compatible fallback.
  const storyImages = images.length >= 4 ? images.slice(1, 4) : images;
  if (!images.length) {
    return new Response("Web Story image is not available yet.", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
    });
  }

  const suffix = activeLang === "en" && hasEn ? "?lang=en" : "";
  const storyCanonical = `${origin}/story/${encodedSlug}${suffix}`;
  const articleUrl = `${origin}/post/${encodedSlug}${suffix}`;

  const posterPortrait = storyPosterImageUrl(storyImages[0]);
  const publisherLogo = `${origin}/story-publisher-logo.png`;
  const publishedAt = toIsoDate(post.created_at);
  const storyStructuredData = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: title,
    image: [posterPortrait],
    mainEntityOfPage: { "@type": "WebPage", "@id": storyCanonical },
    ...(publishedAt ? { datePublished: publishedAt, dateModified: publishedAt } : {}),
    author: { "@type": "Person", name: "Shyam Ji Pandey" },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      logo: { "@type": "ImageObject", url: publisherLogo },
    },
  };
  const storyJsonLd = JSON.stringify(storyStructuredData).replace(/</g, "\\u003c");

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
      : null;
  const autoAdsScript = autoAdsConfig
    ? '<script async custom-element="amp-story-auto-ads" src="https://cdn.ampproject.org/v0/amp-story-auto-ads-0.1.js"></script>'
    : "";
  const autoAdsMarkup = autoAdsConfig
    ? '<amp-story-auto-ads><script type="application/json">' + JSON.stringify(autoAdsConfig).replace(/</g, "\\u003c") + '</script></amp-story-auto-ads>'
    : "";

  const pagesHtml = slides
    .map((slide, index) => {
      const pageNum = index + 1;
      const isLast = pageNum === 8;
      const rawImg = storyImages.length ? storyImages[index % storyImages.length] : "";
      const imgSrc = rawImg ? storyImageUrl(rawImg) : "";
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
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:image" content="${escapeHtml(posterPortrait)}" />
  <script type="application/ld+json">${storyJsonLd}</script>
  <script async src="https://cdn.ampproject.org/v0.js"></script>
  <script async custom-element="amp-story" src="https://cdn.ampproject.org/v0/amp-story-1.0.js"></script>
  ${autoAdsScript}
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
    ${autoAdsMarkup}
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
