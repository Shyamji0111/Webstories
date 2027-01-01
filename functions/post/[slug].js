/**
 * Article route (/post/[slug])
 * - Dual-language support (?lang=hi | ?lang=en) with 1-click toggle & hreflang tags
 * - NewsArticle + FAQPage JSON-LD structured data (auto-extracted from <details> FAQs)
 * - max-image-preview:large for Google Discover
 * - 1200x675 Cloudflare D1 WebP hero image
 * - Allowlist HTML sanitizer preserving h2/h3/table/ul/details/summary safely
 * - Adsterra banner ad placements & D1 Related Stories internal links
 */

const CACHE_CONTROL = "public, max-age=300, s-maxage=900";
const SITE_ORIGIN = "https://webstorie.site";
const SITE_NAME = "Bharat Plus Webstorie";

const ALLOWED_TAGS = new Set([
  "h2",
  "h3",
  "p",
  "ul",
  "ol",
  "li",
  "strong",
  "b",
  "em",
  "i",
  "blockquote",
  "br",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "details",
  "summary",
]);

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[ch]);
}

function safeJsonLd(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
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

function parseImagesJson(imagesJson) {
  try {
    const parsed = JSON.parse(String(imagesJson || "[]"));
    const selected = Array.isArray(parsed) ? parsed : (parsed && Array.isArray(parsed.article) ? parsed.article : []);
    return selected.map((item) => {
      const value = String(item || "").trim();
      if (value.startsWith("/image/") && /^[0-9]+$/.test(value.slice(7))) return value;
      return safeImageUrl(value);
    }).filter(Boolean);
  } catch {
    return [];
  }
}

function hasEightSlides(slidesJson) {
  try {
    const slides = JSON.parse(String(slidesJson || "[]"));
    return Array.isArray(slides) && slides.length === 8 && slides.every((slide) => slide && String(slide.heading || "").trim() && String(slide.caption || "").trim());
  } catch {
    return false;
  }
}

function stripTagsToText(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function sanitizeArticleHtml(rawHtml) {
  let cleaned = String(rawHtml || "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|iframe|object|embed|svg|math)[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed|svg|math)[^>]*\/?>/gi, "");

  cleaned = cleaned.replace(/<\/?([a-z0-9]+)(?:\s[^>]*)?>/gi, (match, tagName) => {
    const lower = tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(lower)) return "";
    if (lower === "br") return "<br />";
    if (match.startsWith("</")) return `</${lower}>`;
    return `<${lower}>`;
  });

  return cleaned;
}

function extractFaqs(sanitizedHtml) {
  const faqs = [];
  const pattern = /<details>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi;
  let match;
  while ((match = pattern.exec(sanitizedHtml)) !== null && faqs.length < 10) {
    const question = stripTagsToText(match[1]);
    const answer = stripTagsToText(match[2]);
    if (question && answer) {
      faqs.push({
        "@type": "Question",
        name: question,
        acceptedAnswer: {
          "@type": "Answer",
          text: answer,
        },
      });
    }
  }
  return faqs;
}

function renderBannerAd(className = "ad-slot") {
  return `
    <aside class="${className} ad-banner" aria-label="Advertisement">
      <span class="ad-label">Advertisement</span>
      <div class="ad-banner-content">
        <script data-cfasync="false" type="text/javascript">
          atOptions = {
            'key' : 'd9bf1d40050746ee138da2aeb9a38890',
            'format' : 'iframe',
            'height' : 50,
            'width' : 320,
            'params' : {}
          };
        </script>
        <script data-cfasync="false" type="text/javascript" src="https://bauval.org/22/d9bf1d40050746ee138da2aeb9a38890"></script>
      </div>
    </aside>`;
}

function injectMidArticleAd(sanitizedHtml) {
  const marker = "</p>";
  let count = 0;
  let idx = -1;
  let searchFrom = 0;
  while (count < 3) {
    const found = sanitizedHtml.indexOf(marker, searchFrom);
    if (found === -1) break;
    idx = found + marker.length;
    searchFrom = idx;
    count += 1;
  }
  if (idx === -1) return sanitizedHtml;
  const adBlock = renderBannerAd("ad-slot ad-in-article");
  return sanitizedHtml.slice(0, idx) + adBlock + sanitizedHtml.slice(idx);
}

function toIstIsoDate(dateStr) {
  const raw = String(dateStr || "").trim();
  if (!raw) return "";
  const normalized = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)
    ? raw.replace(" ", "T") + "Z"
    : raw.replace(" ", "T");
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return "";
  const ist = new Date(date.getTime() + 330 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${ist.getUTCFullYear()}-${pad(ist.getUTCMonth() + 1)}-${pad(ist.getUTCDate())}T${pad(ist.getUTCHours())}:${pad(ist.getUTCMinutes())}:${pad(ist.getUTCSeconds())}+05:30`;
}

export async function onRequestGet(context) {
  const { params, env, request } = context;
  const reqUrl = new URL(request.url);
  const origin = SITE_ORIGIN;
  const slugParam = String(params.slug || "").trim();
  const requestedLang = (reqUrl.searchParams.get("lang") || "hi").toLowerCase() === "en" ? "en" : "hi";

  if (!slugParam) {
    return new Response("Article not found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const post = await env.DB.prepare(
    `SELECT id, slug, category, title_hi, content_hi, slides_hi_json, title_en, content_en, slides_en_json, images_json, keywords_used, created_at
     FROM posts WHERE slug = ? LIMIT 1`
  )
    .bind(slugParam)
    .first();

  if (!post) {
    const html404 = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <!-- Google Analytics 4 -->
  <script async src="https://www.googletagmanager.com/gtag/js?id=G-7NM2GQXXR5"></script>
  <script>
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('js', new Date());
    gtag('config', 'G-7NM2GQXXR5');
  </script>
  
  <title>Article Not Found | ${escapeHtml(SITE_NAME)}</title>
  <meta name="robots" content="noindex" />
  <style>
    body { margin: 0; font-family: system-ui, sans-serif; background: #fafaf9; color: #1c1917; display: grid; place-items: center; min-height: 100vh; padding: 24px; }
    main { max-width: 480px; background: #fff; border: 1px solid #e7e5e4; border-radius: 10px; padding: 32px; text-align: center; }
    a { display: inline-block; margin-top: 16px; padding: 10px 18px; background: #1c1917; color: #fff; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 14px; }
  </style>
</head>
<body>
  
  <main>
    <h1>Article not found</h1>
    <p>This story may have moved or is not yet published.</p>
    <a href="/">Browse latest news</a>
  </main>
</body>
</html>`;
    return new Response(html404, {
      status: 404,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  }

  const hasHi = Boolean(post.title_hi && post.content_hi);
  const hasEn = Boolean(post.title_en && post.content_en);

  let activeLang = requestedLang;
  if (activeLang === "en" && !hasEn && hasHi) activeLang = "hi";
  if (activeLang === "hi" && !hasHi && hasEn) activeLang = "en";

  const title = String((activeLang === "en" ? post.title_en : post.title_hi) || post.title_hi || post.title_en || "News Update");
  const rawBody = (activeLang === "en" ? post.content_en : post.content_hi) || post.content_hi || post.content_en || "";
  const sanitizedContent = sanitizeArticleHtml(rawBody);
  const bodyWithAd = injectMidArticleAd(sanitizedContent);
  const faqs = extractFaqs(sanitizedContent);
  const plainSummary = stripTagsToText(sanitizedContent).slice(0, 158);

  const slug = String(post.slug);
  const encodedSlug = encodeURIComponent(slug);
  const category = String(post.category || "News");
  const images = parseImagesJson(post.images_json);
  const keywordsList = String(post.keywords_used || "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 15);
  const heroUrl = images.length ? images[0] : "";

  const hiUrl = `${origin}/post/${encodedSlug}`;
  const enUrl = `${origin}/post/${encodedSlug}?lang=en`;
  const canonicalUrl = activeLang === "en" && hasEn ? enUrl : hiUrl;
  const hasStoryHi = Boolean(post.title_hi && hasEightSlides(post.slides_hi_json));
  const hasStoryEn = Boolean(post.title_en && hasEightSlides(post.slides_en_json));
  const storyAvailable = hasStoryHi || hasStoryEn;
  const storyLang = activeLang === "en" && hasStoryEn ? "en" : hasStoryHi ? "hi" : "en";
  const storyUrl = `${origin}/story/${encodedSlug}${storyLang === "en" ? "?lang=en" : ""}`;
  const storyCtaHtml = storyAvailable
    ? '<div class="story-cta"><div><strong>' + (activeLang === "hi" ? "तेज़ विज़ुअल रीकैप देखना चाहते हैं?" : "Prefer a quick visual recap?") + '</strong><span>' + (activeLang === "hi" ? "8-स्लाइड Google Web Story में मुख्य बातें स्वाइप करें।" : "Swipe through all 8 highlights in Google Web Story format.") + '</span></div><a href="' + escapeHtml(storyUrl) + '">' + (activeLang === "hi" ? "8-स्लाइड वेब स्टोरी देखें" : "View 8-Slide Web Story") + '</a></div>'
    : "";

  const isoDate = toIstIsoDate(post.created_at);
  // Publication time is stored in created_at; no updated_at column is currently available.
  const authorName = "Shyam Ji Pandey";
  const authorUrl = `${origin}/author/shyam-ji-pandey`;
  const absoluteHeroUrl = heroUrl ? (heroUrl.startsWith("/") ? `${origin}${heroUrl}` : heroUrl) : "";
  const readableDateTime = new Date(isoDate || Date.now()).toLocaleString("en-IN", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });

  // Related stories from D1 (same category first)
  const { results: relatedRows } = await env.DB.prepare(
    `SELECT slug, category, title_hi, title_en, images_json, created_at
     FROM posts
     WHERE slug != ?
     ORDER BY CASE WHEN category = ? THEN 0 ELSE 1 END, created_at DESC
     LIMIT 3`
  )
    .bind(slug, category)
    .all();

  const related = Array.isArray(relatedRows) ? relatedRows : [];
  const relatedHtml = related.length
    ? related
        .map((rel) => {
          const rSlug = encodeURIComponent(String(rel.slug || ""));
          const rTitle = escapeHtml(
            activeLang === "en"
              ? rel.title_en || rel.title_hi || "Story"
              : rel.title_hi || rel.title_en || "ख़बर"
          );
          const rSuffix = activeLang === "en" && rel.title_en ? "?lang=en" : "";
          const rImgs = parseImagesJson(rel.images_json);
          const rThumb = rImgs.length ? rImgs[0] : "";
          return `
        <article class="rel-card">
          ${
            rThumb
              ? `<a href="/post/${rSlug}${rSuffix}" class="rel-thumb"><img src="${escapeHtml(rThumb)}" alt="${rTitle}" width="640" height="360" loading="lazy" decoding="async" referrerpolicy="no-referrer" /></a>`
              : ""
          }
          <div class="rel-body">
            <span class="rel-cat">${escapeHtml(rel.category || "News")}</span>
            <h3><a href="/post/${rSlug}${rSuffix}">${rTitle}</a></h3>
          </div>
        </article>`;
        })
        .join("\n")
    : "";

  const newsArticleLd = {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    inLanguage: activeLang === "hi" ? "hi-IN" : "en-IN",
    mainEntityOfPage: { "@type": "WebPage", "@id": canonicalUrl },
    headline: title,
    description: plainSummary,
    ...(absoluteHeroUrl ? { image: [absoluteHeroUrl] } : {}),
    ...(isoDate ? { datePublished: isoDate, dateModified: isoDate } : {}),
    articleSection: category,
    ...(keywordsList.length ? { keywords: keywordsList } : {}),
    author: { "@type": "Person", name: authorName, url: authorUrl },
    publisher: {
      "@type": "Organization",
      name: SITE_NAME,
      url: origin,
      logo: { "@type": "ImageObject", url: heroUrl || `${origin}/favicon.ico` },
    },
  };

  const faqPageLd = faqs.length
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: faqs,
      }
    : null;

  const hreflangTags = [
    hasHi ? `<link rel="alternate" hreflang="hi-IN" href="${escapeHtml(hiUrl)}" />` : "",
    hasEn ? `<link rel="alternate" hreflang="en-IN" href="${escapeHtml(enUrl)}" />` : "",
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(hasHi ? hiUrl : enUrl)}" />`,
  ]
    .filter(Boolean)
    .join("\n  ");

  const toggleHtml =
    hasHi && hasEn
      ? `<a class="lang-toggle" href="${escapeHtml(activeLang === "hi" ? enUrl : hiUrl)}" hreflang="${activeLang === "hi" ? "en-IN" : "hi-IN"}">${activeLang === "hi" ? "हिंदी / English" : "English / हिंदी"}</a>`
      : "";

  const html = `<!doctype html>
<html lang="${activeLang}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} | ${escapeHtml(SITE_NAME)}</title>
  <meta name="description" content="${escapeHtml(plainSummary)}" />
  ${keywordsList.length ? `<meta name="keywords" content="${escapeHtml(keywordsList.join(", "))}" />` : ""}
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  ${hreflangTags}
  <meta property="og:type" content="article" />
  <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(plainSummary)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  ${absoluteHeroUrl ? `<meta property="og:image" content="${escapeHtml(absoluteHeroUrl)}" />` : ""}
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="675" />
  ${isoDate ? `<meta property="article:published_time" content="${escapeHtml(isoDate)}" />` : ""}
  <meta property="article:section" content="${escapeHtml(category)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(plainSummary)}" />
  ${absoluteHeroUrl ? `<meta name="twitter:image" content="${escapeHtml(absoluteHeroUrl)}" />` : ""}
  <script type="application/ld+json">${safeJsonLd(newsArticleLd)}</script>
  ${faqPageLd ? `<script type="application/ld+json">${safeJsonLd(faqPageLd)}</script>` : ""}
  <style>
    :root { --bg: #fafaf9; --surface: #ffffff; --ink: #1c1917; --muted: #57534e; --line: #e7e5e4; --accent: #b91c1c; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--ink); line-height: 1.72; }
    .topbar { background: var(--surface); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 20; }
    .topbar-inner { max-width: 860px; margin: 0 auto; padding: 12px 20px; display: flex; align-items: center; justify-content: space-between; gap: 14px; }
    .brand { display: inline-flex; flex-direction: column; align-items: flex-start; text-decoration: none; color: var(--ink); line-height: 1; white-space: nowrap; }
    .brand-main { font-size: 19px; font-weight: 800; letter-spacing: -0.02em; line-height: 1; }
    .brand-main span { color: var(--accent); }
    .brand-sub { font-size: 10px; font-weight: 700; letter-spacing: 0.14em; color: var(--accent); margin-top: 3px; line-height: 1.1; }
    .top-actions { display: flex; align-items: center; gap: 14px; }
    .back-link { font-size: 13px; font-weight: 600; color: var(--muted); text-decoration: none; white-space: nowrap; }
    .back-link:hover { color: var(--ink); }
    .lang-toggle { font-size: 12px; font-weight: 700; padding: 6px 12px; border: 1px solid #d6d3d1; border-radius: 6px; text-decoration: none; color: var(--ink); background: var(--surface); white-space: nowrap; }
    .lang-toggle:hover { border-color: var(--accent); color: var(--accent); }
    main { max-width: 860px; margin: 0 auto; padding: 28px 20px 64px; }
    .kicker { font-size: 12px; font-weight: 700; color: var(--accent); text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 8px; }
    h1 { font-size: clamp(25px, 4vw, 37px); line-height: 1.24; letter-spacing: -0.02em; margin: 0 0 12px; }
    .byline { font-size: 14px; color: var(--muted); margin-bottom: 20px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .hero { margin: 0 0 20px; border-radius: 10px; overflow: hidden; border: 1px solid var(--line); background: #e7e5e4; aspect-ratio: 16 / 9; }
    .hero img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .story-cta { background: #1c1917; color: #ffffff; border-radius: 10px; padding: 18px 22px; margin: 0 0 24px; display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
    .story-cta strong { display: block; font-size: 16px; margin-bottom: 2px; }
    .story-cta span { font-size: 13px; color: #d6d3d1; }
    .story-cta a { background: #dc2626; color: #ffffff; text-decoration: none; font-weight: 700; font-size: 14px; padding: 10px 18px; border-radius: 6px; white-space: nowrap; }
    .story-cta a:hover { background: #b91c1c; }
    .ad-slot { min-height: 50px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; margin: 22px 0; overflow: hidden; }
    .ad-banner-content { width: 320px; max-width: 100%; min-height: 50px; display: flex; align-items: center; justify-content: center; }
    .ad-banner-content iframe { max-width: 100%; border: 0; }
    .ad-label { display: block; font-size: 10px; line-height: 1.2; letter-spacing: 0.08em; text-transform: uppercase; color: #78716c; }
    .article-body { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 28px 32px; font-size: 17.5px; }
    .article-body h2 { font-size: 23px; line-height: 1.32; margin: 28px 0 12px; }
    .article-body h3 { font-size: 19px; line-height: 1.36; margin: 22px 0 10px; }
    .article-body p { margin: 0 0 16px; }
    .article-body ul, .article-body ol { margin: 0 0 18px; padding-left: 22px; }
    .article-body li { margin-bottom: 8px; }
    .article-body blockquote { margin: 22px 0; padding: 14px 18px; background: #fafaf9; border: 1px solid var(--line); border-radius: 8px; font-style: italic; color: #44403c; }
    .article-body table { width: 100%; border-collapse: collapse; margin: 22px 0; font-size: 15px; display: block; overflow-x: auto; }
    .article-body th, .article-body td { border: 1px solid var(--line); padding: 10px 12px; text-align: left; }
    .article-body th { background: #f5f5f4; font-weight: 700; }
    .article-body details { margin: 12px 0; border: 1px solid var(--line); border-radius: 8px; padding: 12px 16px; background: #fafaf9; }
    .article-body summary { font-weight: 700; cursor: pointer; font-size: 16px; }
    .article-body details p { margin: 10px 0 0; font-size: 15.5px; color: #44403c; }
    .related { margin-top: 40px; }
    .related h2 { font-size: 22px; margin: 0 0 16px; }
    .rel-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 18px; }
    .rel-card { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
    .rel-thumb { display: block; aspect-ratio: 16 / 9; background: #e7e5e4; }
    .rel-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .rel-body { padding: 12px 14px; }
    .rel-cat { font-size: 11px; font-weight: 700; color: var(--accent); text-transform: uppercase; letter-spacing: 0.05em; }
    .rel-card h3 { margin: 4px 0 0; font-size: 15px; line-height: 1.38; }
    .rel-card h3 a { text-decoration: none; color: var(--ink); }
    .rel-card h3 a:hover { color: var(--accent); }
    footer { border-top: 1px solid var(--line); background: var(--surface); padding: 24px 20px; text-align: center; font-size: 13px; color: var(--muted); }
    footer a { color: var(--muted); text-decoration: none; margin: 0 10px; }
    footer a:hover { color: var(--ink); text-decoration: underline; }
    @media (max-width: 600px) {
      main { padding: 18px 14px 48px; }
      .article-body { padding: 20px 18px; font-size: 16px; }
      .back-link { display: none; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="${activeLang === "en" ? "/?lang=en" : "/"}"><span class="brand-main">Bharat <span>Plus</span></span><span class="brand-sub">Webstorie</span></a>
      <div class="top-actions">
        <a class="back-link" href="${activeLang === "en" ? "/?lang=en" : "/"}">${activeLang === "hi" ? "सभी ख़बरें" : "All Stories"}</a>
        ${toggleHtml}
      </div>
    </div>
  </header>
  <main>
    <article>
      <div class="kicker">${escapeHtml(category)}</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="byline">
        <span>By <a href="${escapeHtml(authorUrl)}">${escapeHtml(authorName)}</a></span>
        <span aria-hidden="true">&middot;</span>
        <time datetime="${escapeHtml(isoDate)}">${activeLang === "hi" ? "प्रकाशित: " : "Published: "}${escapeHtml(readableDateTime)} IST</time>
      </div>
      ${
        heroUrl
          ? `<figure class="hero"><img src="${escapeHtml(heroUrl)}" alt="${escapeHtml(title)}" width="1200" height="675" fetchpriority="high" decoding="async" referrerpolicy="no-referrer" /></figure>`
          : ""
      }
      ${renderBannerAd("ad-slot ad-article-slot")}
      ${storyCtaHtml}
      <div class="article-body">
        ${bodyWithAd}
      </div>
      ${renderBannerAd("ad-slot ad-article-slot")}
    </article>

    ${
      relatedHtml
        ? `<section class="related" aria-label="Related Stories">
      <h2>${activeLang === "hi" ? "संबंधित ख़बरें" : "Related Stories"}</h2>
      <div class="rel-grid">
        ${relatedHtml}
      </div>
    </section>`
        : ""
    }
  </main>
  <footer>
    <a href="/">Home</a>
    <a href="/about.html">About</a>
    <a href="/privacy.html">Privacy Policy</a>
    <a href="/disclaimer.html">Disclaimer</a>
    <a href="/contact.html">Contact</a>
  </footer>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": CACHE_CONTROL,
    },
  });
}
