#!/usr/bin/env python3
"""
Bharat Plus Webstorie — Automated News & Google Web Stories Publisher (v4)

Pipeline (100% Free on GitHub Actions + Cloudflare D1):
1. Fetch trending topics from Google Trends India Live RSS plus latest items from
   ESPNcricinfo, Autocar India, and Gadgets360 RSS feeds.
2. Compute MD5 source_hash of each normalized headline and check Cloudflare D1
   (`SELECT id FROM posts WHERE source_hash = ?`) so duplicate topics are never published.
3. Select 2 unique posts per run: 1 Cricket/Trending + 1 Automobile/Tech,
   waiting 10 seconds between API calls to respect free-tier RPM limits.
4. Run the Real Live High-Volume Keyword Engine (no login required):
   - Extract a clean 2-3 word seed_keyword from the headline.
   - Query Google Live Autocomplete (hl=hi & hl=en, gl=IN),
     YouTube Viral Search Suggestions (ds=yt, hl=hi, gl=IN),
     and Google News Top Headlines RSS (hl=hi & en-IN).
   - Collect 10-15 real, live high-volume search keywords.
5. Optionally enrich Cricket topics with CricAPI live match status.
6. Call Gemini REST API with automatic fallback across
   [GEMINI_MODEL, "gemini-3.5-flash-lite", "gemini-3.8-flash"] on HTTP 429 / 404 / 500 / 503,
   weaving extracted keywords into headlines, <h2> subheadings, comparison <table>,
   and 3 FAQ <details> blocks (750+ words SEO HTML), respecting POST_LANGUAGE.
7. Fetch up to 4 distinct 1200px+ HD images from Wikimedia Commons (Pexels fallback).
8. Store post + keywords_used in Cloudflare D1 via parameterized REST query.
9. Ping Google Web Search Indexing API for /post/{slug}, /post/{slug}?lang=en, and /story/{slug}.

All credentials are strictly read from environment variables.
"""

from __future__ import annotations

import hashlib
import html
import json
import logging
import os
import re
import sys
import time
import xml.etree.ElementTree as ET
from typing import Any
from urllib.parse import quote_plus, urlparse

import requests
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import service_account

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger("bharat-plus-publisher")

REQUEST_TIMEOUT = 25
API_CALL_DELAY_SECONDS = 10
USER_AGENT = "BharatPlusWebstorieBot/4.0 (https://github.com/; automated news publisher)"

GOOGLE_TRENDS_RSS = "https://trends.google.com/trending/rss?geo=IN"
GOOGLE_SUGGEST_HI = (
    "https://suggestqueries.google.com/complete/search"
    "?client=firefox&hl=hi&gl=IN&q={query}"
)
GOOGLE_SUGGEST_EN = (
    "https://suggestqueries.google.com/complete/search"
    "?client=firefox&hl=en&gl=IN&q={query}"
)
YOUTUBE_SUGGEST_HI = (
    "https://suggestqueries.google.com/complete/search"
    "?client=firefox&ds=yt&hl=hi&gl=IN&q={query}"
)
GOOGLE_NEWS_RSS_HI = "https://news.google.com/rss/search?q={query}&hl=hi&gl=IN&ceid=IN:hi"
GOOGLE_NEWS_RSS_EN = "https://news.google.com/rss/search?q={query}&hl=en-IN&gl=IN&ceid=IN:en"
MAX_HIGH_VOLUME_KEYWORDS = 15
MIN_HIGH_VOLUME_KEYWORDS = 10

RSS_FEEDS: list[tuple[str, str]] = [
    ("Cricket", "https://www.espncricinfo.com/rss/content/story/feeds/0.xml"),
    ("Automobile", "https://www.autocarindia.com/rss/all"),
    ("Tech", "https://www.gadgets360.com/rss/feeds"),
]

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
FALLBACK_GEMINI_MODELS: list[str] = [
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash",
]
GEMINI_ENDPOINT_TEMPLATE = (
    "https://generativelanguage.googleapis.com/v1beta/models/"
    "{model}:generateContent"
)
WIKIMEDIA_ENDPOINT = "https://commons.wikimedia.org/w/api.php"
PEXELS_ENDPOINT = "https://api.pexels.com/v1/search"
CRICAPI_ENDPOINT = "https://api.cricapi.com/v1/currentMatches"
GOOGLE_INDEXING_ENDPOINT = "https://indexing.googleapis.com/v3/urlNotifications:publish"
GOOGLE_INDEXING_SCOPE = "https://www.googleapis.com/auth/indexing"

ALLOWED_HTML_TAGS = {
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
}


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def normalize_post_language(raw: str | None) -> str:
    value = (raw or "BOTH").strip().upper()
    if value in {"HINDI", "HI"}:
        return "HINDI"
    if value in {"ENGLISH", "EN"}:
        return "ENGLISH"
    return "BOTH"


def compute_source_hash(title: str) -> str:
    normalized = re.sub(r"\s+", " ", (title or "").strip().lower())
    return hashlib.md5(normalized.encode("utf-8")).hexdigest()


def slugify(text: str) -> str:
    lowered = (text or "").lower().strip()
    lowered = re.sub(r"[^a-z0-9\s-]", "", lowered)
    lowered = re.sub(r"[\s_-]+", "-", lowered).strip("-")
    return lowered[:76] or "news-update"


def strip_html(raw: str) -> str:
    cleaned = re.sub(r"<[^>]+>", " ", raw or "")
    cleaned = html.unescape(cleaned)
    return re.sub(r"\s+", " ", cleaned).strip()


def sanitize_article_html(raw_html: str) -> str:
    """Keep only safe editorial/SEO tags and strip all attributes & active content."""
    if not raw_html:
        return ""
    cleaned = re.sub(r"<!--[\s\S]*?-->", "", str(raw_html))
    cleaned = re.sub(
        r"<(script|style|iframe|object|embed|svg|math)[\s\S]*?</\1>",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"<(script|style|iframe|object|embed|svg|math)[^>]*?/?>",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )

    def _filter_tag(match: re.Match[str]) -> str:
        full = match.group(0)
        tag = match.group(1).lower()
        if tag not in ALLOWED_HTML_TAGS:
            return ""
        if tag == "br":
            return "<br />"
        if full.startswith("</"):
            return f"</{tag}>"
        return f"<{tag}>"

    return re.sub(r"</?([a-zA-Z0-9]+)(?:\s[^>]*)?>", _filter_tag, cleaned).strip()


def is_safe_http_url(url: str) -> bool:
    try:
        parsed = urlparse((url or "").strip())
        return parsed.scheme in {"http", "https"} and bool(parsed.netloc)
    except Exception:
        return False


def trim_words(text: str, max_words: int = 12) -> str:
    words = strip_html(str(text or "")).split()
    return " ".join(words[:max_words])


def require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"Missing required environment variable: {name}")
    return value


def extract_json_object(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
        text = re.sub(r"\s*```$", "", text)
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError:
        match = re.search(r"\{[\s\S]*\}", text)
        if not match:
            raise RuntimeError("Gemini response did not contain a valid JSON object.")
        parsed = json.loads(match.group(0))
    if not isinstance(parsed, dict):
        raise RuntimeError("Gemini JSON payload must be an object.")
    return parsed


# ---------------------------------------------------------------------------
# Step 1: Fetch RSS Feeds & Optional Live Cricket Context
# ---------------------------------------------------------------------------


def fetch_rss_items(category: str, url: str, limit: int = 10) -> list[dict[str, str]]:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/xml, text/xml"}
    try:
        resp = requests.get(url, headers=headers, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        root = ET.fromstring(resp.content)
    except Exception as exc:
        logger.warning("Failed to fetch RSS %s (%s): %s", category, url, exc)
        return []

    items: list[dict[str, str]] = []
    for node in root.findall(".//item")[:limit]:
        title = strip_html(node.findtext("title") or "")
        link = (node.findtext("link") or "").strip()
        desc = strip_html(node.findtext("description") or "")
        if not title or len(title) < 12:
            continue
        items.append(
            {
                "category": category,
                "title": title,
                "source_hash": compute_source_hash(title),
                "link": link,
                "summary": desc[:900],
            }
        )
    logger.info("Fetched %d items from %s RSS", len(items), category)
    return items


def fetch_google_trends_india(limit: int = 20) -> list[str]:
    headers = {"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/xml, text/xml"}
    try:
        resp = requests.get(GOOGLE_TRENDS_RSS, headers=headers, timeout=REQUEST_TIMEOUT)
        resp.raise_for_status()
        root = ET.fromstring(resp.content)
    except Exception as exc:
        logger.warning("Google Trends India RSS unavailable (continuing): %s", exc)
        return []

    trends: list[str] = []
    for node in root.findall(".//item")[:limit]:
        term = strip_html(node.findtext("title") or "")
        if term and term not in trends:
            trends.append(term)
    logger.info("Fetched %d trending keywords from Google Trends India", len(trends))
    return trends


def extract_seed_keyword(title: str) -> str:
    """Extract a clean 2-3 word seed keyword for live autocomplete queries."""
    stop = {
        "the", "and", "for", "with", "from", "that", "this", "into", "over",
        "after", "says", "said", "how", "why", "what", "will", "new", "here",
        "all", "now", "more", "about", "ahead", "amid", "back", "live", "watch",
        "read", "full", "latest", "update", "updates", "breaking", "report",
        "india", "indian", "vs", "are", "was", "has", "have", "can", "not",
    }
    raw_words = re.sub(r"[^a-zA-Z0-9\s]", " ", title or "").split()
    picked = [w for w in raw_words if len(w) > 2 and w.lower() not in stop]
    if len(picked) >= 2:
        return " ".join(picked[:3])
    fallback = [w for w in raw_words if len(w) > 1]
    return " ".join(fallback[:3]) or (title or "").strip()[:40]


def fetch_autocomplete_suggestions(url_template: str, seed_keyword: str, limit: int = 8) -> list[str]:
    """Query login-free Google or YouTube autocomplete endpoint (client=firefox)."""
    if not seed_keyword:
        return []
    encoded = quote_plus(seed_keyword)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json, text/plain, */*"}
    try:
        resp = requests.get(
            url_template.format(query=encoded),
            headers=headers,
            timeout=REQUEST_TIMEOUT,
        )
        resp.raise_for_status()
        payload = resp.json()
        if isinstance(payload, list) and len(payload) >= 2 and isinstance(payload[1], list):
            results: list[str] = []
            for entry in payload[1]:
                phrase = re.sub(r"\s+", " ", str(entry or "")).strip()
                if phrase and len(phrase) >= 3 and phrase not in results:
                    results.append(phrase)
                if len(results) >= limit:
                    break
            return results
    except Exception as exc:
        logger.warning("Autocomplete lookup failed for '%s': %s", seed_keyword, exc)
    return []


def fetch_google_news_grounding(seed_keyword: str, limit_per_lang: int = 4) -> dict[str, list[str]]:
    """Fetch top real-time headlines from Google News Search RSS (Hindi & English India)."""
    query = quote_plus(seed_keyword)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/xml, text/xml"}
    context: dict[str, list[str]] = {"hi": [], "en": []}

    for lang_key, template in (("hi", GOOGLE_NEWS_RSS_HI), ("en", GOOGLE_NEWS_RSS_EN)):
        try:
            resp = requests.get(template.format(query=query), headers=headers, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            root = ET.fromstring(resp.content)
            for node in root.findall(".//item")[:limit_per_lang]:
                headline = strip_html(node.findtext("title") or "")
                # Strip trailing publisher suffix like " - Times of India"
                headline = re.sub(r"\s+-\s+[^-]{2,45}$", "", headline).strip()
                if headline and headline not in context[lang_key]:
                    context[lang_key].append(headline)
        except Exception as exc:
            logger.warning("Google News RSS (%s) lookup failed for '%s': %s", lang_key, seed_keyword, exc)

    logger.info(
        "Google News grounding for '%s': %d HI, %d EN headlines",
        seed_keyword,
        len(context["hi"]),
        len(context["en"]),
    )
    return context


def collect_live_high_volume_keywords(
    title: str,
    category: str,
    trends_india: list[str] | None = None,
    max_keywords: int = MAX_HIGH_VOLUME_KEYWORDS,
) -> dict[str, Any]:
    """
    Real Live High-Volume Keyword Engine (zero login / zero API key required):
    - Google Trends India Live RSS matches
    - Google Live Autocomplete (Hindi & English India)
    - YouTube Viral Search Suggestions (ds=yt, Hindi India)
    - Google News Top Headlines RSS (Hindi & English India)
    Returns seed_keyword, 10-15 deduplicated keywords, and news headlines for grounding.
    """
    seed_keyword = extract_seed_keyword(title)
    google_hi = fetch_autocomplete_suggestions(GOOGLE_SUGGEST_HI, seed_keyword, limit=6)
    google_en = fetch_autocomplete_suggestions(GOOGLE_SUGGEST_EN, seed_keyword, limit=6)
    youtube_hi = fetch_autocomplete_suggestions(YOUTUBE_SUGGEST_HI, seed_keyword, limit=6)
    news_grounding = fetch_google_news_grounding(seed_keyword, limit_per_lang=4)

    keywords: list[str] = []
    seen_lower: set[str] = set()

    def _add(term: str) -> None:
        clean = re.sub(r"\s+", " ", strip_html(term)).strip(" -|:,.")
        if not clean or len(clean) < 3 or len(clean) > 85:
            return
        key = clean.lower()
        if key not in seen_lower:
            seen_lower.add(key)
            keywords.append(clean)

    # 1. Start with the clean seed keyword and matching Google Trends terms
    _add(seed_keyword)
    if trends_india:
        haystack = title.lower()
        for trend in trends_india:
            if len(trend) >= 3 and trend.lower() in haystack:
                _add(trend)

    # 2. Interleave live autocomplete queries across Google (HI/EN) and YouTube (HI)
    for bucket_idx in range(6):
        for bucket in (google_en, google_hi, youtube_hi):
            if bucket_idx < len(bucket) and len(keywords) < max_keywords:
                _add(bucket[bucket_idx])

    # 3. Top up with concise phrases from Google News headlines if under MIN_HIGH_VOLUME_KEYWORDS
    if len(keywords) < MIN_HIGH_VOLUME_KEYWORDS:
        for headline in news_grounding.get("hi", []) + news_grounding.get("en", []):
            phrase = " ".join(headline.split()[:6])
            if len(keywords) < max_keywords:
                _add(phrase)

    # 4. Safe topical fallback so prompt always receives high-intent Indian queries
    if len(keywords) < MIN_HIGH_VOLUME_KEYWORDS:
        year = time.strftime("%Y")
        for fallback_kw in (
            f"{seed_keyword} latest news",
            f"{seed_keyword} {year}",
            f"{category} news India",
            f"{seed_keyword} hindi news",
            f"{seed_keyword} updates",
        ):
            if len(keywords) < max_keywords:
                _add(fallback_kw)

    final_keywords = keywords[:max_keywords]
    logger.info(
        "Keyword engine for '%s' (seed='%s'): collected %d live keywords "
        "[Google HI=%d, Google EN=%d, YouTube=%d]",
        title[:40],
        seed_keyword,
        len(final_keywords),
        len(google_hi),
        len(google_en),
        len(youtube_hi),
    )
    return {
        "seed_keyword": seed_keyword,
        "keywords": final_keywords,
        "news_grounding": news_grounding,
    }


def prioritize_by_trends(items: list[dict[str, str]], trends: list[str]) -> list[dict[str, str]]:
    if not trends or not items:
        return items
    trend_tokens = [t.lower() for t in trends if len(t) >= 3]

    def _score(item: dict[str, str]) -> int:
        haystack = f"{item['title']} {item['summary']}".lower()
        return sum(1 for tok in trend_tokens if tok in haystack)

    return sorted(items, key=_score, reverse=True)


def fetch_live_cricket_context(api_key: str) -> str:
    if not api_key:
        return ""
    try:
        resp = requests.get(
            CRICAPI_ENDPOINT,
            params={"apikey": api_key, "offset": 0},
            headers={"User-Agent": USER_AGENT},
            timeout=REQUEST_TIMEOUT,
        )
        resp.raise_for_status()
        payload = resp.json()
        matches = payload.get("data") or []
        if not isinstance(matches, list):
            return ""
        lines: list[str] = []
        for match in matches[:5]:
            name = str(match.get("name") or "").strip()
            status = str(match.get("status") or "").strip()
            scores = match.get("score") or []
            score_parts: list[str] = []
            if isinstance(scores, list):
                for s in scores[:2]:
                    inning = str(s.get("inning") or "").strip()
                    r, w, o = s.get("r"), s.get("w"), s.get("o")
                    if inning and r is not None:
                        score_parts.append(f"{inning}: {r}/{w} ({o} ov)")
            line = f"- {name} | Status: {status}"
            if score_parts:
                line += f" | Scores: {'; '.join(score_parts)}"
            lines.append(line)
        return "\n".join(lines)
    except Exception as exc:
        logger.warning("CricAPI fetch failed (continuing without live context): %s", exc)
        return ""


# ---------------------------------------------------------------------------
# Step 2: Cloudflare D1 REST Client & Deduplication
# ---------------------------------------------------------------------------


def d1_query(
    account_id: str,
    database_id: str,
    api_token: str,
    sql: str,
    params: list[Any] | None = None,
) -> list[dict[str, Any]]:
    endpoint = (
        f"https://api.cloudflare.com/client/v4/accounts/{account_id}"
        f"/d1/database/{database_id}/query"
    )
    headers = {
        "Authorization": f"Bearer {api_token}",
        "Content-Type": "application/json",
    }
    body: dict[str, Any] = {"sql": sql}
    if params:
        body["params"] = params

    resp = requests.post(endpoint, headers=headers, json=body, timeout=REQUEST_TIMEOUT)
    if resp.status_code >= 400:
        raise RuntimeError(f"Cloudflare D1 HTTP {resp.status_code}: {resp.text[:400]}")
    data = resp.json()
    if not data.get("success"):
        raise RuntimeError(f"Cloudflare D1 query error: {data.get('errors')}")
    results = data.get("result") or []
    if results and isinstance(results[0], dict):
        rows = results[0].get("results")
        if isinstance(rows, list):
            return rows
    return []


def post_exists_by_hash(
    account_id: str,
    database_id: str,
    api_token: str,
    source_hash: str,
) -> bool:
    rows = d1_query(
        account_id,
        database_id,
        api_token,
        "SELECT id FROM posts WHERE source_hash = ? LIMIT 1;",
        [source_hash],
    )
    return len(rows) > 0


def ensure_unique_slug(
    account_id: str,
    database_id: str,
    api_token: str,
    base_slug: str,
    source_hash: str,
) -> str:
    clean = slugify(base_slug)
    rows = d1_query(
        account_id,
        database_id,
        api_token,
        "SELECT id FROM posts WHERE slug = ? LIMIT 1;",
        [clean],
    )
    if not rows:
        return clean
    return f"{clean[:67]}-{source_hash[:8]}"


def insert_post_to_d1(
    account_id: str,
    database_id: str,
    api_token: str,
    *,
    source_hash: str,
    slug: str,
    category: str,
    title_hi: str | None,
    content_hi: str | None,
    slides_hi: list[dict[str, str]] | None,
    title_en: str | None,
    content_en: str | None,
    slides_en: list[dict[str, str]] | None,
    images: list[str],
    keywords_used: str,
) -> None:
    sql = """
        INSERT OR IGNORE INTO posts (
            source_hash, slug, category,
            title_hi, content_hi, slides_hi_json,
            title_en, content_en, slides_en_json,
            images_json, keywords_used
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    """
    params = [
        source_hash,
        slug,
        category,
        title_hi,
        content_hi,
        json.dumps(slides_hi, ensure_ascii=False) if slides_hi else None,
        title_en,
        content_en,
        json.dumps(slides_en, ensure_ascii=False) if slides_en else None,
        json.dumps(images, ensure_ascii=False),
        keywords_used[:1000] if keywords_used else None,
    ]
    d1_query(account_id, database_id, api_token, sql, params)
    logger.info("Saved post '%s' (%s) with keywords to Cloudflare D1", slug, category)


def pick_targets_for_run(
    account_id: str,
    database_id: str,
    api_token: str,
    cricket_items: list[dict[str, str]],
    auto_items: list[dict[str, str]],
    tech_items: list[dict[str, str]],
) -> list[dict[str, str]]:
    """Select 2 unique posts per run: 1 Cricket + 1 Automobile/Tech."""
    selected: list[dict[str, str]] = []

    for item in cricket_items:
        if not post_exists_by_hash(account_id, database_id, api_token, item["source_hash"]):
            selected.append(item)
            break

    # Interleave Automobile and Tech so both categories stay fresh
    combined_auto_tech: list[dict[str, str]] = []
    max_len = max(len(auto_items), len(tech_items), 0)
    for i in range(max_len):
        if i < len(auto_items):
            combined_auto_tech.append(auto_items[i])
        if i < len(tech_items):
            combined_auto_tech.append(tech_items[i])

    for item in combined_auto_tech:
        if not post_exists_by_hash(account_id, database_id, api_token, item["source_hash"]):
            selected.append(item)
            break

    return selected


# ---------------------------------------------------------------------------
# Step 3: Gemini Multi-Model Fallback & Dual-Language Content Generation
# ---------------------------------------------------------------------------


def build_gemini_model_chain(preferred_model: str | None = None) -> list[str]:
    ordered: list[str] = []
    candidates = [
        (preferred_model or "").strip() or DEFAULT_GEMINI_MODEL,
        *FALLBACK_GEMINI_MODELS,
    ]
    for model in candidates:
        clean = model.strip()
        if clean and clean not in ordered:
            ordered.append(clean)
    return ordered


def build_gemini_prompt(
    item: dict[str, str],
    live_cricket_context: str,
    post_language: str,
    news_grounding: dict[str, list[str]] | None = None,
    high_volume_keywords: list[str] | None = None,
) -> str:
    mode = normalize_post_language(post_language)
    cricket_block = (
        f"\nLive Match Context (use only accurate facts):\n{live_cricket_context}\n"
        if item["category"] == "Cricket" and live_cricket_context
        else ""
    )

    keywords_block = ""
    if high_volume_keywords:
        formatted = "\n".join(f"- {kw}" for kw in high_volume_keywords[:MAX_HIGH_VOLUME_KEYWORDS])
        keywords_block = (
            "\nReal Live High-Volume Search Keywords (from Google Trends, Google Autocomplete, "
            "YouTube Search & Google News India):\n"
            f"{formatted}\n"
            "SEO Mandate: Weave these exact real-world search queries naturally into the headline, "
            "<h2> subheadings, comparison <table>, and the 3 FAQ <details><summary> questions (no keyword stuffing).\n"
        )

    grounding_lines: list[str] = []
    if news_grounding:
        if news_grounding.get("en"):
            grounding_lines.append("Related English Search Headlines:")
            grounding_lines.extend(f"- {h}" for h in news_grounding["en"][:4])
        if news_grounding.get("hi"):
            grounding_lines.append("Related Hindi Search Headlines:")
            grounding_lines.extend(f"- {h}" for h in news_grounding["hi"][:4])
    grounding_block = ("\n" + "\n".join(grounding_lines) + "\n") if grounding_lines else ""

    if mode == "HINDI":
        lang_rules = (
            '- Populate "title_hi", "content_hi", and "slides_hi" completely in natural Hindi (Devanagari script).\n'
            '- Set "title_en": null, "content_en": null, "slides_en": [].'
        )
    elif mode == "ENGLISH":
        lang_rules = (
            '- Populate "title_en", "content_en", and "slides_en" completely in crisp Indian English.\n'
            '- Set "title_hi": null, "content_hi": null, "slides_hi": [].'
        )
    else:
        lang_rules = (
            '- Populate BOTH Hindi (Devanagari script) and Indian English completely:\n'
            '  "title_hi", "content_hi", "slides_hi", "title_en", "content_en", "slides_en".'
        )

    return f"""You are a Principal Digital News Editor & Technical SEO Strategist for Bharat Plus Webstorie, a high-traffic Indian publication built to rank #1 on Google Search and drive Google Discover views.

Category: {item['category']}
Source Headline: {item['title']}
Source Summary: {item['summary']}
{cricket_block}{keywords_block}{grounding_block}
POST_LANGUAGE Mode: {mode}
{lang_rules}

Return ONLY a single valid JSON object with these EXACT keys:
- "slug": Short SEO-friendly English lowercase slug with hyphens (ASCII letters/numbers only, max 65 chars).
- "image_keywords": Array of EXACTLY 3 distinct English photo search queries (2-4 words each, no brand trademarks) suitable for Wikimedia Commons or Pexels.
- "title_hi": High-CTR Hindi headline (55-82 chars, factual, includes primary search keyword) or null.
- "content_hi": 750+ word SEO HTML article in Hindi naturally incorporating the real high-volume search keywords above, using ONLY these tags: <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <details>, <summary>.
  MUST include:
  (1) Multiple descriptive <h2> sections targeting real user searches,
  (2) At least 1 structured comparison/highlights <table> with <thead> and <tbody>,
  (3) Key takeaway bullet points (<ul><li>),
  (4) Exactly 3 FAQ items written as <details><summary>Real search question?</summary><p>Clear concise factual answer.</p></details>.
  Do NOT include <html>, <head>, <body>, <h1>, <script>, <style>, or inline attributes.
- "slides_hi": Array of EXACTLY 8 objects {{"heading": "...", "caption": "..."}} where EVERY slide text (heading + caption combined) is punchy and strictly <= 12 words in Hindi.
- "title_en": High-CTR Indian English headline (55-82 chars, factual, includes primary search keyword) or null.
- "content_en": Same 750+ word SEO HTML structure (<h2> sections, <table>, <ul>, 3 <details><summary> FAQs) in crisp Indian English, or null.
- "slides_en": Array of EXACTLY 8 objects {{"heading": "...", "caption": "..."}} where EVERY slide text is strictly <= 12 words in English (or [] if mode is HINDI).

Strict factual rule: Stick to facts present in the source headline, summary, related Google News headlines, and live scoreboard. Do not invent fake match scores, prices, or quotes."""


def normalize_slides(raw_slides: Any, fallback_title: str, lang: str) -> list[dict[str, str]]:
    items = raw_slides if isinstance(raw_slides, list) else []
    normalized: list[dict[str, str]] = []
    for idx, entry in enumerate(items[:8]):
        if isinstance(entry, str):
            text = trim_words(entry, 12)
            normalized.append({"heading": f"Highlight {idx + 1}", "caption": text})
        elif isinstance(entry, dict):
            heading = trim_words(str(entry.get("heading") or f"Slide {idx + 1}"), 5)
            caption = trim_words(str(entry.get("caption") or ""), 12)
            if not caption:
                caption = trim_words(fallback_title, 10)
            normalized.append({"heading": heading, "caption": caption})

    while len(normalized) < 8:
        n = len(normalized) + 1
        caption = (
            f"मुख्य अपडेट {n}: पूरी जानकारी लेख में पढ़ें।"
            if lang == "hi"
            else f"Key update {n}: read full details inside."
        )
        normalized.append({"heading": f"{n}/8", "caption": trim_words(caption, 12)})
    return normalized[:8]


def call_gemini_with_fallback(
    gemini_api_key: str,
    payload: dict[str, Any],
    preferred_model: str | None = None,
) -> tuple[str, str]:
    models = build_gemini_model_chain(preferred_model)
    last_error = ""

    for idx, model in enumerate(models):
        endpoint = GEMINI_ENDPOINT_TEMPLATE.format(model=model)
        try:
            resp = requests.post(
                endpoint,
                params={"key": gemini_api_key},
                headers={"Content-Type": "application/json"},
                json=payload,
                timeout=90,
            )
        except Exception as exc:
            safe_err = str(exc).replace(gemini_api_key, "[REDACTED]")
            last_error = f"Model '{model}' request error: {safe_err}"
            logger.warning("%s — trying next fallback model.", last_error)
            if idx < len(models) - 1:
                time.sleep(2)
            continue

        if resp.status_code in {404, 429, 500, 503}:
            last_error = f"Model '{model}' HTTP {resp.status_code}: {resp.text[:240]}"
            logger.warning("%s — switching to next fallback model.", last_error)
            if idx < len(models) - 1:
                time.sleep(3 if resp.status_code == 429 else 1)
            continue

        if resp.status_code >= 400:
            raise RuntimeError(f"Gemini API HTTP {resp.status_code} ({model}): {resp.text[:400]}")

        data = resp.json()
        candidates = data.get("candidates") or []
        if not candidates:
            last_error = f"Model '{model}' returned no candidates."
            logger.warning("%s — switching to next fallback model.", last_error)
            continue

        parts = candidates[0].get("content", {}).get("parts") or []
        raw_text = "".join(str(p.get("text") or "") for p in parts)
        if not raw_text.strip():
            last_error = f"Model '{model}' returned empty content."
            logger.warning("%s — switching to next fallback model.", last_error)
            continue

        logger.info("Gemini generation succeeded using model: %s", model)
        return raw_text, model

    raise RuntimeError(f"All Gemini models failed ({models}). Last error: {last_error}")


def generate_content_with_gemini(
    gemini_api_key: str,
    item: dict[str, str],
    live_cricket_context: str,
    post_language: str,
    preferred_model: str | None = None,
    news_grounding: dict[str, list[str]] | None = None,
    high_volume_keywords: list[str] | None = None,
) -> dict[str, Any]:
    prompt = build_gemini_prompt(
        item,
        live_cricket_context,
        post_language,
        news_grounding=news_grounding,
        high_volume_keywords=high_volume_keywords,
    )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.65,
            "maxOutputTokens": 8192,
        },
    }
    raw_text, _used_model = call_gemini_with_fallback(gemini_api_key, payload, preferred_model)
    parsed = extract_json_object(raw_text)

    mode = normalize_post_language(post_language)
    raw_keywords = parsed.get("image_keywords")
    image_keywords: list[str] = []
    if isinstance(raw_keywords, list):
        image_keywords = [str(k).strip() for k in raw_keywords if str(k).strip()][:3]
    if not image_keywords:
        image_keywords = [
            f"{item['category']} india news",
            " ".join(item["title"].split()[:4]),
            f"{item['category']} photography",
        ]

    title_hi = strip_html(str(parsed.get("title_hi") or "")) if mode in {"HINDI", "BOTH"} else None
    content_hi = sanitize_article_html(str(parsed.get("content_hi") or "")) if mode in {"HINDI", "BOTH"} else None
    slides_hi = (
        normalize_slides(parsed.get("slides_hi"), title_hi or item["title"], "hi")
        if mode in {"HINDI", "BOTH"}
        else None
    )

    title_en = strip_html(str(parsed.get("title_en") or "")) if mode in {"ENGLISH", "BOTH"} else None
    content_en = sanitize_article_html(str(parsed.get("content_en") or "")) if mode in {"ENGLISH", "BOTH"} else None
    slides_en = (
        normalize_slides(parsed.get("slides_en"), title_en or item["title"], "en")
        if mode in {"ENGLISH", "BOTH"}
        else None
    )

    if mode in {"HINDI", "BOTH"} and not (title_hi and content_hi):
        raise RuntimeError("Gemini omitted required Hindi title/content.")
    if mode in {"ENGLISH", "BOTH"} and not (title_en and content_en):
        raise RuntimeError("Gemini omitted required English title/content.")

    return {
        "slug": slugify(str(parsed.get("slug") or item["title"])),
        "image_keywords": image_keywords,
        "title_hi": title_hi,
        "content_hi": content_hi,
        "slides_hi": slides_hi,
        "title_en": title_en,
        "content_en": content_en,
        "slides_en": slides_en,
    }


# ---------------------------------------------------------------------------
# Step 4: Multi-Image Fetcher (Wikimedia Commons 1200px+ -> Pexels Fallback)
# ---------------------------------------------------------------------------


def search_wikimedia_images(keyword: str, limit: int = 4) -> list[str]:
    params = {
        "action": "query",
        "generator": "search",
        "gsrnamespace": "6",
        "gsrlimit": "12",
        "gsrsearch": f"{keyword} filetype:bitmap",
        "prop": "imageinfo",
        "iiprop": "url|size|mime",
        "format": "json",
    }
    try:
        resp = requests.get(
            WIKIMEDIA_ENDPOINT,
            params=params,
            headers={"User-Agent": USER_AGENT},
            timeout=REQUEST_TIMEOUT,
        )
        resp.raise_for_status()
        pages = resp.json().get("query", {}).get("pages") or {}
    except Exception as exc:
        logger.warning("Wikimedia search error for '%s': %s", keyword, exc)
        return []

    found: list[str] = []
    for page in pages.values():
        info_list = page.get("imageinfo") or []
        if not info_list:
            continue
        info = info_list[0]
        url = str(info.get("url") or "").strip()
        mime = str(info.get("mime") or "").lower()
        width = int(info.get("width") or 0)
        height = int(info.get("height") or 0)
        if not is_safe_http_url(url):
            continue
        if mime not in {"image/jpeg", "image/png", "image/webp"}:
            continue
        if width < 1200 or height < 675:
            continue
        lowered = url.lower()
        if any(bad in lowered for bad in ("logo", "icon", "flag", "map", "diagram", "svg")):
            continue
        found.append(url)
        if len(found) >= limit:
            break
    return found


def search_pexels_images(keyword: str, pexels_api_key: str, limit: int = 4) -> list[str]:
    if not pexels_api_key:
        return []
    try:
        resp = requests.get(
            PEXELS_ENDPOINT,
            params={"query": keyword, "per_page": max(limit * 2, 6), "orientation": "landscape"},
            headers={"Authorization": pexels_api_key, "User-Agent": USER_AGENT},
            timeout=REQUEST_TIMEOUT,
        )
        resp.raise_for_status()
        photos = resp.json().get("photos") or []
    except Exception as exc:
        logger.warning("Pexels search error for '%s': %s", keyword, exc)
        return []

    found: list[str] = []
    for photo in photos:
        width = int(photo.get("width") or 0)
        src = photo.get("src") or {}
        url = str(src.get("large2x") or src.get("original") or "").strip()
        if width >= 1200 and is_safe_http_url(url):
            found.append(url)
            if len(found) >= limit:
                break
    return found


def fetch_distinct_hd_images(
    keywords: list[str],
    category: str,
    pexels_api_key: str,
    max_images: int = 4,
) -> list[str]:
    collected: list[str] = []
    seen: set[str] = set()

    queries = list(keywords) + [f"{category} stadium india" if category == "Cricket" else f"{category} modern india"]

    for kw in queries:
        if len(collected) >= max_images:
            break
        for url in search_wikimedia_images(kw, limit=max_images):
            if url not in seen:
                seen.add(url)
                collected.append(url)
            if len(collected) >= max_images:
                break

    if len(collected) < max_images and pexels_api_key:
        for kw in queries:
            if len(collected) >= max_images:
                break
            for url in search_pexels_images(kw, pexels_api_key, limit=max_images):
                if url not in seen:
                    seen.add(url)
                    collected.append(url)
                if len(collected) >= max_images:
                    break

    if not collected:
        raise RuntimeError(f"No 1200px+ HD images found for keywords: {keywords}")
    return collected[:max_images]


# ---------------------------------------------------------------------------
# Step 5: Google Web Search Indexing API
# ---------------------------------------------------------------------------


def ping_google_indexing(
    indexing_json: str,
    site_url: str,
    slug: str,
    has_hi: bool,
    has_en: bool,
) -> None:
    if not indexing_json or not site_url:
        logger.info("Skipping Google Indexing API (GOOGLE_INDEXING_JSON or SITE_URL not configured).")
        return

    base = site_url.rstrip("/")
    encoded = quote_plus(slug)
    urls_to_ping: list[str] = []
    if has_hi:
        urls_to_ping.append(f"{base}/post/{encoded}")
    if has_en:
        urls_to_ping.append(f"{base}/post/{encoded}?lang=en")
    urls_to_ping.append(f"{base}/story/{encoded}")

    try:
        creds_info = json.loads(indexing_json)
        credentials = service_account.Credentials.from_service_account_info(
            creds_info, scopes=[GOOGLE_INDEXING_SCOPE]
        )
        credentials.refresh(GoogleAuthRequest())
        headers = {
            "Authorization": f"Bearer {credentials.token}",
            "Content-Type": "application/json",
        }
        for target_url in urls_to_ping:
            resp = requests.post(
                GOOGLE_INDEXING_ENDPOINT,
                headers=headers,
                json={"url": target_url, "type": "URL_UPDATED"},
                timeout=REQUEST_TIMEOUT,
            )
            if resp.status_code == 200:
                logger.info("Indexed URL: %s", target_url)
            else:
                logger.warning("Indexing API HTTP %s for %s: %s", resp.status_code, target_url, resp.text[:240])
    except Exception as exc:
        logger.warning("Google Indexing API error (non-fatal): %s", exc)


# ---------------------------------------------------------------------------
# Entrypoint
# ---------------------------------------------------------------------------


def main() -> int:
    gemini_api_key = require_env("GEMINI_API_KEY")
    cf_account_id = require_env("CF_ACCOUNT_ID")
    cf_db_id = require_env("CF_D1_DATABASE_ID")
    cf_api_token = require_env("CF_API_TOKEN")

    gemini_model = os.environ.get("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL
    pexels_api_key = os.environ.get("PEXELS_API_KEY", "").strip()
    cricket_api_key = os.environ.get("CRICKET_API_KEY", "").strip()
    google_indexing_json = os.environ.get("GOOGLE_INDEXING_JSON", "").strip()
    site_url = os.environ.get("SITE_URL", "").strip()
    post_language = normalize_post_language(os.environ.get("POST_LANGUAGE", "BOTH"))

    logger.info(
        "Starting Bharat Plus Webstorie publisher (POST_LANGUAGE=%s, GEMINI_MODEL_CHAIN=%s)",
        post_language,
        build_gemini_model_chain(gemini_model),
    )

    trends_india = fetch_google_trends_india()
    cricket_items = prioritize_by_trends(fetch_rss_items("Cricket", RSS_FEEDS[0][1]), trends_india)
    auto_items = prioritize_by_trends(fetch_rss_items("Automobile", RSS_FEEDS[1][1]), trends_india)
    tech_items = prioritize_by_trends(fetch_rss_items("Tech", RSS_FEEDS[2][1]), trends_india)

    targets = pick_targets_for_run(
        cf_account_id, cf_db_id, cf_api_token, cricket_items, auto_items, tech_items
    )
    if not targets:
        logger.info("No unseen RSS topics found — skipping run safely.")
        return 0

    live_cricket_context = fetch_live_cricket_context(cricket_api_key)
    published_count = 0

    for idx, item in enumerate(targets):
        if idx > 0:
            logger.info("Waiting %d seconds before next API call (free-tier RPM guard)...", API_CALL_DELAY_SECONDS)
            time.sleep(API_CALL_DELAY_SECONDS)

        logger.info("Processing [%s] %s", item["category"], item["title"])
        try:
            kw_bundle = collect_live_high_volume_keywords(
                item["title"],
                item["category"],
                trends_india=trends_india,
                max_keywords=MAX_HIGH_VOLUME_KEYWORDS,
            )
            keywords_list = kw_bundle["keywords"]
            keywords_csv = ", ".join(keywords_list)

            generated = generate_content_with_gemini(
                gemini_api_key,
                item,
                live_cricket_context,
                post_language,
                preferred_model=gemini_model,
                news_grounding=kw_bundle["news_grounding"],
                high_volume_keywords=keywords_list,
            )
            images = fetch_distinct_hd_images(
                generated["image_keywords"], item["category"], pexels_api_key, max_images=4
            )
            final_slug = ensure_unique_slug(
                cf_account_id, cf_db_id, cf_api_token, generated["slug"], item["source_hash"]
            )
            insert_post_to_d1(
                cf_account_id,
                cf_db_id,
                cf_api_token,
                source_hash=item["source_hash"],
                slug=final_slug,
                category=item["category"],
                title_hi=generated["title_hi"],
                content_hi=generated["content_hi"],
                slides_hi=generated["slides_hi"],
                title_en=generated["title_en"],
                content_en=generated["content_en"],
                slides_en=generated["slides_en"],
                images=images,
                keywords_used=keywords_csv,
            )
            ping_google_indexing(
                google_indexing_json,
                site_url,
                final_slug,
                has_hi=bool(generated["title_hi"]),
                has_en=bool(generated["title_en"]),
            )
            published_count += 1
        except Exception as exc:
            logger.error("Failed to publish '%s': %s", item["title"], exc)

    logger.info("Run finished. Published %d/%d posts.", published_count, len(targets))
    return 0 if published_count > 0 else 1


if __name__ == "__main__":
    sys.exit(main())
