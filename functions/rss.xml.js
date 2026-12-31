/**
 * Dynamic RSS 2.0 Feed (/rss.xml and /rss.xml?lang=en)
 * Ready for Microsoft Start, Dailyhunt, Flipboard, and standard news aggregators.
 */

const SITE_ORIGIN = "https://webstorie.site";
const CACHE_CONTROL = "public, max-age=900, s-maxage=900";
const SITE_NAME = "Bharat Plus Webstorie";

function escapeXml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;",
  })[ch]);
}

function safeImageUrl(rawUrl) {
  const value = String(rawUrl || "").trim();
  if (value.startsWith("/image/") && /^[0-9]+$/.test(value.slice(7))) return `${SITE_ORIGIN}${value}`;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
    return parsed.toString();
  } catch {
    return "";
  }
}

function asCdata(value) {
  return `<![CDATA[${String(value ?? "").replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
}

function parseFirstImage(imagesJson) {
  try {
    const parsed = JSON.parse(String(imagesJson || "[]"));
    if (Array.isArray(parsed)) {
      const clean = parsed.map(safeImageUrl).filter(Boolean);
      return clean[0] || "";
    }
  } catch {
    // ignore malformed JSON
  }
  return "";
}

function stripTags(rawHtml) {
  return String(rawHtml || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toRfc822(dateStr) {
  if (!dateStr) return new Date().toUTCString();
  const parsed = new Date(String(dateStr).replace(" ", "T") + (String(dateStr).includes("Z") ? "" : "Z"));
  return Number.isNaN(parsed.getTime()) ? new Date().toUTCString() : parsed.toUTCString();
}

export async function onRequestGet(context) {
  const { env, request } = context;
  const reqUrl = new URL(request.url);
  const origin = SITE_ORIGIN;
  const lang = (reqUrl.searchParams.get("lang") || "hi").toLowerCase() === "en" ? "en" : "hi";

  const titleColumn = lang === "en" ? "title_en" : "title_hi";
  const contentColumn = lang === "en" ? "content_en" : "content_hi";
  const sql = "SELECT slug, category, title_hi, content_hi, title_en, content_en, images_json, created_at FROM posts WHERE " + titleColumn + " IS NOT NULL AND " + titleColumn + " != \"\" AND " + contentColumn + " IS NOT NULL AND " + contentColumn + " != \"\" ORDER BY created_at DESC LIMIT 15";
  const { results } = await env.DB.prepare(sql).all();

  const posts = Array.isArray(results) ? results : [];

  const itemsXml = posts
    .map((post) => {
      const slug = encodeURIComponent(String(post.slug || ""));
      const useEn = lang === "en";
      const link = `${origin}/post/${slug}${useEn ? "?lang=en" : ""}`;
      const title = escapeXml(useEn ? post.title_en : post.title_hi);
      const rawContent = useEn ? post.content_en : post.content_hi;
      const description = escapeXml(stripTags(rawContent).slice(0, 280));
      const fullArticle = String(rawContent || "");
      const category = escapeXml(post.category || "News");
      const pubDate = escapeXml(toRfc822(post.created_at));
      const firstImg = parseFirstImage(post.images_json);
      const imageUrl = firstImg
        ? `https://wsrv.nl/?url=${encodeURIComponent(firstImg)}&w=1200&h=675&fit=cover&a=attention&output=webp`
        : "";

      return `    <item>
      <title>${title}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <category>${category}</category>
      <pubDate>${pubDate}</pubDate>
      <description>${description}</description>
      <content:encoded>${asCdata(fullArticle)}</content:encoded>
      ${
        imageUrl
          ? `<media:content url="${escapeXml(imageUrl)}" medium="image" type="image/webp" width="1200" height="675" />
      <enclosure url="${escapeXml(imageUrl)}" length="0" type="image/webp" />`
          : ""
      }
    </item>`;
    })
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:media="http://search.yahoo.com/mrss/" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>${escapeXml(SITE_NAME)}</title>
    <link>${escapeXml(origin)}/</link>
    <description>Automated Hindi &amp; English news covering Cricket, Automobile, and Tech with Google Web Stories.</description>
    <language>${lang === "en" ? "en-IN" : "hi-IN"}</language>
    <lastBuildDate>${escapeXml(new Date().toUTCString())}</lastBuildDate>
    <atom:link href="${escapeXml(origin)}/rss.xml${lang === "en" ? "?lang=en" : ""}" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": CACHE_CONTROL,
    },
  });
}
