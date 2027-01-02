/**
 * Homepage route (/)
 * - Dual-language support (?lang=hi | ?lang=en) with 1-click toggle and hreflang tags
 * - Category filter tabs (All, Cricket) via parameterized D1 queries
 * - Cloudflare D1 smart-cropped WebP thumbnails (1200x675)
 * - AdSense-ready header & in-feed ad slots
 * - 24h edge cache (Cache-Control: public, max-age=86400, s-maxage=86400)
 */

const CACHE_CONTROL = "public, max-age=300, s-maxage=900";
const SITE_ORIGIN = "https://webstorie.site";
const SITE_NAME = "Bharat Plus Webstorie";
const ALLOWED_CATEGORIES = ["All", "Cricket", "Bharat Plus"];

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

function formatDate(dateStr) {
  if (!dateStr) return "";
  const iso = String(dateStr).replace(" ", "T") + (String(dateStr).includes("Z") ? "" : "Z");
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function buildHomeUrl(cat, lang) {
  const params = new URLSearchParams();
  if (cat && cat !== "All") params.set("cat", cat);
  if (lang === "en") params.set("lang", "en");
  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

function resolvePostTitle(post, lang) {
  if (lang === "en") {
    return post.title_en || post.title_hi || "Latest Update";
  }
  return post.title_hi || post.title_en || "ताज़ा ख़बर";
}

function resolvePostLangSuffix(post, lang) {
  if (lang === "en" && post.title_en) return "?lang=en";
  if (lang === "hi" && !post.title_hi && post.title_en) return "?lang=en";
  return "";
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const reqUrl = new URL(request.url);
  const origin = SITE_ORIGIN;

  const rawLang = (reqUrl.searchParams.get("lang") || "hi").toLowerCase();
  const lang = rawLang === "en" ? "en" : "hi";
  const otherLang = lang === "hi" ? "en" : "hi";

  const rawCat = reqUrl.searchParams.get("cat") || "All";
  const category = ALLOWED_CATEGORIES.includes(rawCat) ? rawCat : "All";

  const stmt =
    category === "All"
      ? env.DB.prepare(
          "SELECT id, slug, category, title_hi, title_en, slides_hi_json, slides_en_json, images_json, created_at FROM posts ORDER BY created_at DESC LIMIT 24"
        )
      : category === "Cricket"
        ? env.DB.prepare(
            "SELECT id, slug, category, title_hi, title_en, slides_hi_json, slides_en_json, images_json, created_at FROM posts WHERE category = 'Cricket' ORDER BY created_at DESC LIMIT 24"
          )
        : env.DB.prepare(
            "SELECT id, slug, category, title_hi, title_en, slides_hi_json, slides_en_json, images_json, created_at FROM posts WHERE category <> 'Cricket' OR category IS NULL ORDER BY created_at DESC LIMIT 24"
          );

  const { results } = await stmt.all();
  const posts = Array.isArray(results) ? results : [];

  const canonicalUrl = `${origin}${buildHomeUrl(category, lang)}`;
  const hiAltUrl = `${origin}${buildHomeUrl(category, "hi")}`;
  const enAltUrl = `${origin}${buildHomeUrl(category, "en")}`;

  const tabsHtml = ALLOWED_CATEGORIES.map((cat) => {
    const active = cat === category ? ' class="tab active" aria-current="page"' : ' class="tab"';
    const label =
      lang === "hi"
        ? { All: "सभी", Cricket: "क्रिकेट", "Bharat Plus": "भारत प्लस" }[cat]
        : cat;
    return `<a${active} href="${escapeHtml(buildHomeUrl(cat, lang))}">${escapeHtml(label)}</a>`;
  }).join("\n        ");

  const cards = [];
  posts.forEach((post, index) => {
    const slug = encodeURIComponent(String(post.slug || ""));
    const title = escapeHtml(resolvePostTitle(post, lang));
    const suffix = resolvePostLangSuffix(post, lang);
    const hasStoryHi = Boolean(post.title_hi && hasEightSlides(post.slides_hi_json));
    const hasStoryEn = Boolean(post.title_en && hasEightSlides(post.slides_en_json));
    const storyAvailable = hasStoryHi || hasStoryEn;
    const storySuffix = lang === "en" && hasStoryEn ? "?lang=en" : hasStoryHi ? "" : "?lang=en";
    const storyLink = storyAvailable
      ? '<a class="link-story" href="/story/' + slug + storySuffix + '">' + (lang === "hi" ? "वेब स्टोरी" : "Web Story") + '</a>'
      : "";
    const catLabel = escapeHtml(post.category || "News");
    const dateLabel = escapeHtml(formatDate(post.created_at));
    const images = parseImagesJson(post.images_json);
    const thumbUrl = images.length ? images[0] : "";
    const loading = index < 3 ? "eager" : "lazy";
    const fetchPriority = index === 0 ? ' fetchpriority="high"' : "";

    cards.push(`
      <article class="card">
        <a class="thumb-link" href="/post/${slug}${suffix}" aria-label="${title}">
          ${
            thumbUrl
              ? `<img src="${escapeHtml(thumbUrl)}" alt="${title}" width="1200" height="675" loading="${loading}"${fetchPriority} decoding="async" referrerpolicy="no-referrer" />`
              : `<div class="thumb-fallback" aria-hidden="true">${catLabel}</div>`
          }
        </a>
        <div class="card-body">
          <div class="meta">
            <span class="cat">${catLabel}</span>
            <span aria-hidden="true">&middot;</span>
            <time datetime="${escapeHtml(post.created_at || "")}">${dateLabel}</time>
          </div>
          <h2 class="card-title"><a href="/post/${slug}${suffix}">${title}</a></h2>
          <div class="card-actions">
            <a class="link-read" href="/post/${slug}${suffix}">${lang === "hi" ? "पूरा लेख पढ़ें" : "Read Article"}</a>
            ${storyLink}
          </div>
        </div>
      </article>`);

    if (index === 5) {
      cards.push(renderBannerAd("ad-slot ad-infeed"));
    }
  });

  const gridBody = cards.length
    ? cards.join("\n")
    : `
      <div class="empty">
        <h2>${lang === "hi" ? "अभी कोई खबर उपलब्ध नहीं है" : "No stories published yet"}</h2>
        <p>${
          lang === "hi"
            ? "GitHub Actions ऑटो-इंजन चलाकर अपनी पहली हिंदी/अंग्रेज़ी स्टोरी प्रकाशित करें।"
            : "Run the GitHub Actions workflow to populate Cloudflare D1 with your first bilingual story."
        }</p>
      </div>`;

  const html = `<!doctype html>
<html lang="${lang}">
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
  
  <title>${escapeHtml(SITE_NAME)} — ${lang === "hi" ? "ताज़ा ख़बरें" : "Latest News"}</title>
  <meta name="description" content="${
    lang === "hi"
      ? "भारत और दुनिया की ताज़ा हिंदी व अंग्रेज़ी ख़बरें और 8-स्लाइड वेब स्टोरीज़।"
      : "Hindi and English cricket coverage with 8-slide Google Web Stories."
  }" />
  <meta name="robots" content="index, follow, max-image-preview:large" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <link rel="alternate" hreflang="hi-IN" href="${escapeHtml(hiAltUrl)}" />
  <link rel="alternate" hreflang="en-IN" href="${escapeHtml(enAltUrl)}" />
  <link rel="alternate" hreflang="x-default" href="${escapeHtml(hiAltUrl)}" />
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(SITE_NAME)} RSS" href="${escapeHtml(origin)}/rss.xml${lang === "en" ? "?lang=en" : ""}" />
  <meta property="og:type" content="website" />
  <meta property="og:site_name" content="${escapeHtml(SITE_NAME)}" />
  <meta property="og:title" content="${escapeHtml(SITE_NAME)}" />
  <meta property="og:description" content="Latest news in Hindi and English with 8-slide Google Web Stories." />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <style>
    :root { --bg: #fafaf9; --surface: #ffffff; --ink: #1c1917; --muted: #57534e; --line: #e7e5e4; --accent: #b91c1c; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; background: var(--bg); color: var(--ink); line-height: 1.5; }
    a { color: inherit; }
    .topbar { background: var(--surface); border-bottom: 1px solid var(--line); position: sticky; top: 0; z-index: 20; }
    .topbar-inner { max-width: 1200px; margin: 0 auto; padding: 12px 20px; display: flex; align-items: center; justify-content: space-between; gap: 16px; }
    .brand { display: inline-flex; flex-direction: column; align-items: flex-start; text-decoration: none; color: var(--ink); line-height: 1; white-space: nowrap; flex-shrink: 0; }
    .brand-main { font-size: 20px; font-weight: 800; letter-spacing: -0.02em; line-height: 1; }
    .brand-main span { color: var(--accent); }
    .brand-sub { font-size: 10px; font-weight: 700; letter-spacing: 0.14em; color: var(--accent); margin-top: 3px; line-height: 1.1; }
    .tabs { display: flex; align-items: center; gap: 20px; overflow-x: auto; scrollbar-width: none; }
    .tabs::-webkit-scrollbar { display: none; }
    .tab { text-decoration: none; font-size: 14px; font-weight: 600; color: var(--muted); padding: 6px 0; border-bottom: 2px solid transparent; white-space: nowrap; }
    .tab:hover { color: var(--ink); }
    .tab.active { color: var(--ink); border-bottom-color: var(--accent); }
    .lang-toggle { display: inline-flex; align-items: center; text-decoration: none; font-size: 12px; font-weight: 700; padding: 7px 12px; border: 1px solid #d6d3d1; border-radius: 6px; background: var(--surface); color: var(--ink); white-space: nowrap; flex-shrink: 0; }
    .lang-toggle:hover { border-color: var(--accent); color: var(--accent); }
    .mobile-tabs { display: none; border-top: 1px solid #f5f5f4; padding: 8px 16px; gap: 18px; overflow-x: auto; scrollbar-width: none; }
    .mobile-tabs::-webkit-scrollbar { display: none; }
    main { max-width: 1200px; margin: 0 auto; padding: 24px 20px 56px; }
    .ad-slot { min-height: 50px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; margin-bottom: 24px; overflow: hidden; }
    .ad-banner-content { width: 320px; max-width: 100%; min-height: 50px; display: flex; align-items: center; justify-content: center; }
    .ad-banner-content iframe { max-width: 100%; border: 0; }
    .ad-infeed { grid-column: 1 / -1; margin: 0; min-height: 50px; }
    .ad-label { display: block; font-size: 10px; line-height: 1.2; letter-spacing: 0.08em; text-transform: uppercase; color: #78716c; }
    .hero-head { margin-bottom: 22px; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
    .hero-head h1 { margin: 0; font-size: clamp(24px, 3vw, 32px); letter-spacing: -0.02em; line-height: 1.2; }
    .hero-head p { margin: 6px 0 0; color: var(--muted); font-size: 14px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 22px; }
    .card { background: var(--surface); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; display: flex; flex-direction: column; transition: border-color 150ms ease, transform 150ms ease; }
    .card:hover { border-color: #d6d3d1; transform: translateY(-2px); }
    .thumb-link { display: block; aspect-ratio: 16 / 9; background: #e7e5e4; overflow: hidden; }
    .thumb-link img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .thumb-fallback { width: 100%; height: 100%; display: grid; place-items: center; color: var(--muted); font-weight: 700; font-size: 14px; }
    .card-body { padding: 16px 18px; display: flex; flex-direction: column; flex: 1; }
    .meta { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); margin-bottom: 8px; }
    .cat { font-weight: 700; color: var(--accent); text-transform: uppercase; letter-spacing: 0.04em; }
    .card-title { margin: 0 0 14px; font-size: 17px; line-height: 1.4; font-weight: 700; flex: 1; }
    .card-title a { text-decoration: none; }
    .card-title a:hover { color: var(--accent); }
    .card-actions { display: flex; align-items: center; justify-content: space-between; padding-top: 12px; border-top: 1px solid #f5f5f4; font-size: 13px; font-weight: 600; }
    .link-read { text-decoration: none; color: var(--ink); }
    .link-read:hover { text-decoration: underline; }
    .link-story { text-decoration: none; color: var(--accent); }
    .link-story:hover { text-decoration: underline; }
    .empty { grid-column: 1 / -1; background: var(--surface); border: 1px solid var(--line); border-radius: 10px; padding: 48px 24px; text-align: center; }
    footer { background: var(--surface); border-top: 1px solid var(--line); padding: 26px 20px; }
    .footer-inner { max-width: 1200px; margin: 0 auto; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 16px; font-size: 13px; color: var(--muted); }
    .footer-links { display: flex; flex-wrap: wrap; gap: 18px; }
    .footer-links a { text-decoration: none; }
    .footer-links a:hover { color: var(--ink); text-decoration: underline; }
    @media (max-width: 720px) {
      .topbar-inner .tabs { display: none; }
      .mobile-tabs { display: flex; }
      main { padding: 18px 14px 40px; }
    }
  </style>
</head>
<body>
  
  <header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="${escapeHtml(buildHomeUrl("All", lang))}"><span class="brand-main">Bharat <span>Plus</span></span><span class="brand-sub">Webstorie</span></a>
      <nav class="tabs" aria-label="Categories">
        ${tabsHtml}
      </nav>
      <a class="lang-toggle" href="${escapeHtml(buildHomeUrl(category, otherLang))}" hreflang="${otherLang === "hi" ? "hi-IN" : "en-IN"}">
        ${lang === "hi" ? "हिंदी / English" : "English / हिंदी"}
      </a>
    </div>
    <nav class="mobile-tabs" aria-label="Mobile Categories">
      ${tabsHtml}
    </nav>
  </header>
  <main>
    ${renderBannerAd("ad-slot ad-top")}

    <div class="hero-head">
      <h1>${
        category === "All"
          ? lang === "hi"
            ? "ताज़ा ख़बरें और वेब स्टोरीज़"
            : "Latest News & Visual Web Stories"
          : escapeHtml(category)
      }</h1>
      <p>${
        lang === "hi"
          ? "भारत और दुनिया की ताज़ा खबरें — हिंदी व अंग्रेज़ी में।"
          : "News across categories — switch between Hindi and English anytime."
      }</p>
    </div>

    <section class="grid" aria-label="Latest articles">
      ${gridBody}
    </section>
  </main>
  <footer>
    <div class="footer-inner">
      <span>&copy; ${new Date().getUTCFullYear()} ${escapeHtml(SITE_NAME)}. All rights reserved.</span>
      <div class="footer-links">
        <a href="/about.html">About Us</a>
        <a href="/privacy.html">Privacy Policy</a>
        <a href="/disclaimer.html">Disclaimer</a>
        <a href="/contact.html">Contact Us</a>
        <a href="/scoreboard">Cricket Scoreboard</a>
        <a href="/rss.xml">RSS</a>
        <a href="/sitemap.xml">Sitemap</a>
      </div>
    </div>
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
