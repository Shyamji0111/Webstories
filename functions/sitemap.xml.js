/**
 * Dynamic XML Sitemap (/sitemap.xml)
 * Includes Hindi (/post/{slug}), English (/post/{slug}?lang=en), and Web Story (/story/{slug})
 * URLs with <lastmod> and hreflang xhtml:link alternates.
 */

const SITE_ORIGIN = "https://webstorie.site";
const CACHE_CONTROL = "public, max-age=900, s-maxage=900";

function escapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;",
  })[ch]);
}

function hasEightSlides(slidesJson) {
  try {
    const slides = JSON.parse(String(slidesJson || "[]"));
    return Array.isArray(slides) && slides.length === 8 && slides.every((slide) => slide && String(slide.heading || "").trim() && String(slide.caption || "").trim());
  } catch {
    return false;
  }
}

function toIsoDate(value) {
  if (!value) return new Date().toISOString();
  const parsed = new Date(String(value).replace(" ", "T") + (String(value).includes("Z") ? "" : "Z"));
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const origin = SITE_ORIGIN;

  const { results } = await env.DB.prepare(
    "SELECT slug, title_hi, slides_hi_json, title_en, slides_en_json, created_at FROM posts WHERE category = 'Cricket' ORDER BY created_at DESC LIMIT 12000"
  ).all();

  const posts = Array.isArray(results) ? results : [];

  const staticUrls = [
    { loc: `${origin}/`, changefreq: "hourly", priority: "1.0" },
    { loc: `${origin}/?lang=en`, changefreq: "hourly", priority: "0.9" },
    { loc: `${origin}/about.html`, changefreq: "monthly", priority: "0.4" },
    { loc: `${origin}/privacy.html`, changefreq: "monthly", priority: "0.3" },
    { loc: `${origin}/disclaimer.html`, changefreq: "monthly", priority: "0.3" },
    { loc: `${origin}/contact.html`, changefreq: "monthly", priority: "0.3" },
  ];

  const entries = [
    ...staticUrls.map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
    ),
    ...posts.flatMap((post) => {
      const slug = encodeURIComponent(String(post.slug || ""));
      const lastmod = escapeXml(toIsoDate(post.created_at));
      const hiUrl = `${origin}/post/${slug}`;
      const enUrl = `${origin}/post/${slug}?lang=en`;
      const storyHiUrl = `${origin}/story/${slug}`;
      const storyEnUrl = `${origin}/story/${slug}?lang=en`;
      const urls = [];

      if (post.title_hi) {
        urls.push(`  <url>
    <loc>${escapeXml(hiUrl)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>${
      post.title_en
        ? `
    <xhtml:link rel="alternate" hreflang="hi-IN" href="${escapeXml(hiUrl)}" />
    <xhtml:link rel="alternate" hreflang="en-IN" href="${escapeXml(enUrl)}" />`
        : ""
    }
  </url>`);
      }

      if (post.title_en) {
        urls.push(`  <url>
    <loc>${escapeXml(enUrl)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.9</priority>${
      post.title_hi
        ? `
    <xhtml:link rel="alternate" hreflang="hi-IN" href="${escapeXml(hiUrl)}" />
    <xhtml:link rel="alternate" hreflang="en-IN" href="${escapeXml(enUrl)}" />`
        : ""
    }
  </url>`);
      }

      if (post.title_hi && hasEightSlides(post.slides_hi_json)) {
        urls.push(`  <url>
    <loc>${escapeXml(storyHiUrl)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`);
      }
      if (post.title_en && hasEightSlides(post.slides_en_json)) {
        urls.push(`  <url>
    <loc>${escapeXml(storyEnUrl)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`);
      }

      return urls;
    }),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join("\n")}
</urlset>`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": CACHE_CONTROL,
    },
  });
}
