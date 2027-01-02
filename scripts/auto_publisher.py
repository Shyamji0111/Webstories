#!/usr/bin/env python3
"""
Bharat Plus Webstorie — Automated News & Google Web Stories Publisher (v4)

Pipeline (GitHub Actions + Cloudflare D1):
1. Fetch cricket headlines from the ESPNcricinfo RSS feed and India trends from Google Trends.
2. Compute MD5 source_hash and check Cloudflare D1 to avoid duplicate cricket topics.
3. Select one new cricket post per run.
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
7. Generate an editorial image with Cloudflare Workers AI and optimize it with Pillow.
8. Store post + keywords_used in Cloudflare D1 via parameterized REST query.

All credentials are strictly read from environment variables.
"""

from __future__ import annotations

import base64
import hashlib
import io
import html
import json
import logging
import os
import re
import sys
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from email.utils import parsedate_to_datetime
from typing import Any
from urllib.parse import quote_plus, urlparse

import requests
from PIL import Image, ImageDraw, ImageFont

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
GOOGLE_NEWS_RSS_HI = "https://news.google.com/rss/search?q={query}+when%3A2h&hl=hi&gl=IN&ceid=IN:hi"
GOOGLE_NEWS_RSS_EN = "https://news.google.com/rss/search?q={query}+when%3A2h&hl=en-IN&gl=IN&ceid=IN:en"
MAX_HIGH_VOLUME_KEYWORDS = 15
MIN_HIGH_VOLUME_KEYWORDS = 10

RSS_FEEDS: list[tuple[str, str]] = [
    ("Cricket", "https://www.espncricinfo.com/rss/content/story/feeds/0.xml"),
]

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
FALLBACK_GEMINI_MODELS: list[str] = []
GEMINI_ENDPOINT_TEMPLATE = (
    "https://generativelanguage.googleapis.com/v1beta/models/"
    "{model}:generateContent"
)
CF_AI_MODEL = "@cf/black-forest-labs/flux-1-schnell"
CRICAPI_ENDPOINT = "https://api.cricapi.com/v1/currentMatches"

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
    """Extract one complete JSON object from Gemini's response."""
    text = (raw_text or "").strip().lstrip("\ufeff")
    text = re.sub(r"^```(?:json)?\s*", "", text, flags=re.IGNORECASE)
    text = re.sub(r"\s*```$", "", text).strip()
    decoder = json.JSONDecoder()
    for start, char in enumerate(text):
        if char != "{":
            continue
        try:
            parsed, _end = decoder.raw_decode(text[start:])
            if isinstance(parsed, dict):
                return parsed
        except json.JSONDecodeError:
            continue
    raise RuntimeError("Gemini returned malformed JSON; no complete JSON object was found.")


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


NEWS_CATEGORIES = ("Cricket", "Bharat Plus")

def classify_news_category(title: str, summary: str = "") -> str:
    """Return one of the two public categories."""
    text = f"{title} {summary}".casefold()
    cricket_terms = ("cricket", "ipl", "t20", "odi", "test match", "bcci", "wicket", "batter", "bowler", "innings", "ranji", "wpl")
    return "Cricket" if any(term in text for term in cricket_terms) else "Bharat Plus"


def fetch_google_news_fresh_items(
    max_age_minutes: int = 15,
    limit: int = 30,
    query_text: str = "cricket",
    default_category: str = "Cricket",
) -> list[dict[str, str]]:
    """Fetch Google News India headlines and locally enforce the strict publication-age window."""
    query = quote_plus(query_text)
    headers = {"User-Agent": USER_AGENT, "Accept": "application/rss+xml, application/xml, text/xml"}
    now = datetime.now(timezone.utc)
    found: list[dict[str, str]] = []
    seen: set[str] = set()
    for lang, template in (("en", GOOGLE_NEWS_RSS_EN), ("hi", GOOGLE_NEWS_RSS_HI)):
        try:
            response = requests.get(template.format(query=query), headers=headers, timeout=REQUEST_TIMEOUT)
            response.raise_for_status()
            root = ET.fromstring(response.content)
            for node in root.findall(".//item"):
                title = strip_html(node.findtext("title") or "")
                link = (node.findtext("link") or "").strip()
                summary = strip_html(node.findtext("description") or "")
                pub_raw = node.findtext("pubDate") or ""
                try:
                    published = parsedate_to_datetime(pub_raw)
                    if published.tzinfo is None:
                        published = published.replace(tzinfo=timezone.utc)
                    age_minutes = (now - published.astimezone(timezone.utc)).total_seconds() / 60
                except Exception:
                    continue
                if age_minutes < -2 or age_minutes > max_age_minutes or not title:
                    continue
                key = re.sub(r"[^a-z0-9]", "", title.casefold())
                if key in seen:
                    continue
                seen.add(key)
                category = "Cricket" if default_category == "Cricket" else classify_news_category(title, summary)
                found.append({
                    "category": category,
                    "title": title,
                    "source_hash": compute_source_hash(title),
                    "link": link,
                    "summary": summary[:900],
                    "published_at": published.astimezone(timezone.utc).isoformat(),
                    "source_language": lang,
                })
        except Exception as exc:
            logger.warning("Fresh Google News (%s, query=%s) fetch failed: %s", lang, query_text, exc)
    found.sort(key=lambda item: item.get("published_at", ""), reverse=True)
    logger.info("Google News: %d %s items published within %d minutes", len(found), default_category, max_age_minutes)
    return found[:limit]


def fetch_cricapi_matches(api_key: str) -> list[dict[str, Any]]:
    """One CricAPI request per manual workflow run; never polls in a loop."""
    if not api_key:
        logger.warning("CRICKET_API_KEY missing; skipping CricAPI match lookup.")
        return []
    try:
        response = requests.get(
            CRICAPI_ENDPOINT,
            params={"apikey": api_key, "offset": 0},
            headers={"User-Agent": USER_AGENT},
            timeout=REQUEST_TIMEOUT,
        )
        response.raise_for_status()
        payload = response.json()
        if payload.get("status") not in (None, "success"):
            logger.warning("CricAPI returned status=%s", payload.get("status"))
        data = payload.get("data") or []
        return data if isinstance(data, list) else []
    except Exception as exc:
        logger.warning("CricAPI lookup failed: %s", exc)
        return []


def classify_cricapi_match(match: dict[str, Any]) -> str:
    """Classify CricAPI match flags into live, recent, upcoming, or unknown."""
    started = match.get("matchStarted")
    ended = match.get("matchEnded")
    if started is True and ended is False:
        return "live"
    if started is True and ended is True:
        return "recent"

    status = str(match.get("status") or "").casefold()
    if any(term in status for term in ("live", "in progress", "innings break", "stumps", "lunch", "tea")):
        return "live"
    if any(term in status for term in ("won", "draw", "tied", "abandoned", "no result", "completed", "finished")):
        return "recent"
    if started is False or any(term in status for term in ("not started", "upcoming", "scheduled")):
        return "upcoming"
    return "unknown"


def summarize_cricapi_matches(matches: list[dict[str, Any]]) -> dict[str, list[dict[str, Any]]]:
    buckets = {"live": [], "recent": [], "upcoming": [], "unknown": []}
    for match in matches or []:
        buckets[classify_cricapi_match(match)].append(match)
    return buckets


class RapidAPIRequestError(RuntimeError):
    """A non-success response from the Cricbuzz RapidAPI gateway."""


RAPIDAPI_MIN_INTERVAL_SECONDS = 1.2
RAPIDAPI_MAX_429_RETRIES = 2
_last_rapidapi_request_at: float | None = None


def _rapidapi_get(path: str, api_key: str) -> dict[str, Any] | None:
    """Call Cricbuzz through RapidAPI with a shared 1.2s spacing and bounded 429 retries."""
    global _last_rapidapi_request_at
    url = "https://cricbuzz-cricket.p.rapidapi.com" + path
    headers = {
        "x-rapidapi-key": api_key,
        "x-rapidapi-host": "cricbuzz-cricket.p.rapidapi.com",
        "User-Agent": USER_AGENT,
    }

    response = None
    for attempt in range(RAPIDAPI_MAX_429_RETRIES + 1):
        if _last_rapidapi_request_at is not None:
            elapsed = time.monotonic() - _last_rapidapi_request_at
            remaining = RAPIDAPI_MIN_INTERVAL_SECONDS - elapsed
            if remaining > 0:
                time.sleep(remaining)

        _last_rapidapi_request_at = time.monotonic()
        response = requests.get(url, headers=headers, timeout=REQUEST_TIMEOUT)
        if response.status_code != 429 or attempt >= RAPIDAPI_MAX_429_RETRIES:
            break

        # Retry-After is optional and may be either seconds or an HTTP date.
        retry_after = (response.headers or {}).get("Retry-After", "").strip()
        wait_seconds = 2.0 * (2 ** attempt)
        if retry_after:
            try:
                wait_seconds = max(1.2, min(float(retry_after), 30.0))
            except ValueError:
                try:
                    retry_date = parsedate_to_datetime(retry_after)
                    wait_seconds = max(
                        1.2,
                        min((retry_date - datetime.now(timezone.utc)).total_seconds(), 30.0),
                    )
                except (TypeError, ValueError, OverflowError):
                    pass
        logger.warning(
            "Cricbuzz RapidAPI returned HTTP 429 for %s; retrying after %.1f seconds (attempt %d/%d).",
            path, wait_seconds, attempt + 1, RAPIDAPI_MAX_429_RETRIES,
        )
        time.sleep(wait_seconds)

    assert response is not None
    if response.status_code == 204 or not response.content:
        return None
    if response.status_code in (401, 403, 429):
        # Never log the API key or the raw gateway body; it may contain provider details.
        reason = {
            401: "RapidAPI rejected authentication. Confirm RAPIDAPI_KEY is an active key from the app subscribed to Cricbuzz Cricket.",
            403: "RapidAPI denied access. Confirm the RapidAPI app used by RAPIDAPI_KEY is subscribed to the Cricbuzz Cricket API and its plan is active.",
            429: "RapidAPI quota or rate limit was reached after bounded retries. Check the Cricbuzz API plan quota and usage.",
        }[response.status_code]
        raise RapidAPIRequestError(
            f"Cricbuzz RapidAPI HTTP {response.status_code} for {path}. {reason}"
        )
    response.raise_for_status()
    payload = response.json()
    return payload if isinstance(payload, dict) else None


def _flatten_cricbuzz_matches(payload: dict[str, Any] | None) -> list[dict[str, Any]]:
    matches: list[dict[str, Any]] = []
    if not payload:
        return matches
    for key in ("typeMatches", "matches", "matchDetails"):
        groups = payload.get(key) or []
        if not isinstance(groups, list):
            continue
        for group in groups:
            if not isinstance(group, dict):
                continue
            series = group.get("seriesAdWrapper") or group
            entries = series.get("matches") or ([series] if series.get("matchInfo") else [])
            for entry in entries:
                info = entry.get("matchInfo") if isinstance(entry, dict) else None
                if isinstance(info, dict) and info.get("matchId"):
                    matches.append({"matchInfo": info, "matchScore": entry.get("matchScore") or {}})
    return matches


def _match_priority(match: dict[str, Any]) -> int:
    """Rank high-profile India and major international/tournament fixtures first."""
    info = match.get("matchInfo") or {}

    def team_text(value: Any) -> str:
        if isinstance(value, dict):
            return " ".join(str(value.get(key) or "") for key in ("teamName", "teamSName", "teamShortName"))
        return str(value or "")

    text = " ".join([
        team_text(info.get("team1")),
        team_text(info.get("team2")),
        *(str(info.get(k) or "") for k in ("seriesName", "matchDesc", "matchFormat")),
    ]).casefold()
    score = 0
    if "india" in text:
        score += 120
    if any(word in text for word in ("world cup", "champions trophy", "ipl", "world test championship", "ashes", "asia cup", "women's premier league", "wpl")):
        score += 80
    if any(word in text for word in ("australia", "england", "pakistan", "new zealand", "south africa", "sri lanka", "bangladesh", "west indies")):
        score += 35
    if any(word in text for word in ("international", "test", "odi", "t20")):
        score += 10
    return score


def _cricbuzz_match_date(match: dict[str, Any]) -> datetime.date | None:
    """Read Cricbuzz startDate (usually epoch milliseconds) as an India-local date."""
    info = match.get("matchInfo") or {}
    raw = info.get("startDate") or info.get("start_date") or info.get("date")
    if raw is None:
        return None
    try:
        if isinstance(raw, (int, float)) or str(raw).strip().isdigit():
            stamp = float(raw)
            if stamp > 10_000_000_000:
                stamp /= 1000.0
            return datetime.fromtimestamp(stamp, tz=timezone.utc).astimezone(ZoneInfo("Asia/Kolkata")).date()
        parsed = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=timezone.utc)
        return parsed.astimezone(ZoneInfo("Asia/Kolkata")).date()
    except (ValueError, TypeError, OverflowError, OSError):
        return None


def _is_completed_cricbuzz_match(match: dict[str, Any]) -> bool:
    info = match.get("matchInfo") or {}
    state = str(info.get("state") or "").casefold()
    status = str(info.get("status") or "").casefold()
    return state in {"complete", "completed", "finished", "abandoned"} or any(
        phrase in status for phrase in (" won ", " won by", "match tied", "match drawn", "no result", "abandoned", "completed", "finished")
    )


def fetch_cricbuzz_live_and_scorecard(api_key: str) -> tuple[list[dict[str, Any]], dict[str, Any] | None]:
    """On manual run archive the highest-profile match completed today in India."""
    if not api_key:
        raise RuntimeError("RAPIDAPI_KEY is missing; manual Cricbuzz publishing cannot continue.")
    # Recent endpoint is the source of completed matches. Live list is also checked
    # for provider consistency, but an in-progress match is never archived as today's result.
    recent_payload = _rapidapi_get("/matches/v1/recent", api_key)
    recent_matches = _flatten_cricbuzz_matches(recent_payload)
    live_payload = _rapidapi_get("/matches/v1/live", api_key)
    live_matches = _flatten_cricbuzz_matches(live_payload)
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    # Some provider responses expose a just-finished match in the live feed briefly
    # before moving it to recent. Inspect both feeds, but keep the strict completed-today
    # gate so an in-progress or older match can never become a result story.
    all_matches: list[dict[str, Any]] = []
    seen_match_ids: set[str] = set()
    for match in recent_matches + live_matches:
        info = match.get("matchInfo") or {}
        match_id = str(info.get("matchId") or "")
        dedupe_key = match_id or json.dumps(info, sort_keys=True, default=str)
        if dedupe_key not in seen_match_ids:
            seen_match_ids.add(dedupe_key)
            all_matches.append(match)
    candidates = [
        match for match in all_matches
        if _is_completed_cricbuzz_match(match) and _cricbuzz_match_date(match) == today
    ]
    candidates.sort(key=_match_priority, reverse=True)
    logger.info(
        "Cricbuzz completed-today filter: %d/%d combined recent+live matches qualify for %s (India time); recent=%d, live=%d.",
        len(candidates), len(all_matches), today.isoformat(), len(recent_matches), len(live_matches),
    )
    if not candidates:
        logger.warning(
            "No completed-today match is available in either Cricbuzz feed; refusing to invent a scorecard or publish an unverified match story."
        )
        return all_matches, None
    chosen = candidates[0]
    priority = _match_priority(chosen)
    if priority < 35:
        logger.info("Today's completed matches contain no India or major international/tournament fixture; skipping archive.")
        return candidates, None
    info = chosen.get("matchInfo") or {}
    match_id = str(info.get("matchId") or "")
    if not match_id:
        logger.warning("Today's selected Cricbuzz match has no matchId; cannot fetch scorecard.")
        return candidates, None
    scorecard = _rapidapi_get(f"/mcenter/v1/{match_id}/scard", api_key)
    if not scorecard:
        raise RuntimeError(f"Cricbuzz returned an empty scorecard for today's completed match {match_id}.")
    record = {
        "match_id": match_id,
        "captured_at": datetime.now(timezone.utc).isoformat(),
        "match_state": "completed_today",
        "match_date_india": today.isoformat(),
        "match_priority": priority,
        "match": chosen,
        "candidate_matches": candidates[:10],
        "scorecard": scorecard,
        "source": "Cricbuzz via RapidAPI",
    }
    logger.info("Cricbuzz fetched today's completed famous match scorecard: %s (match %s).", info.get("matchDesc") or info.get("seriesName") or "Cricket match", match_id)
    return candidates, record


def archive_match_json(record: dict[str, Any]) -> bool:
    """Create/update data/matches/<id>.json in this repository using the workflow token."""
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    match_id = str(record.get("match_id") or "").strip()
    if not token or not repo or not match_id:
        logger.warning("GitHub match archive skipped: GITHUB_TOKEN/REPOSITORY/match_id missing.")
        return False
    path = f"data/matches/{match_id}.json"
    api_url = f"https://api.github.com/repos/{repo}/contents/{path}"
    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    existing_sha = None
    check = requests.get(api_url, headers=headers, timeout=REQUEST_TIMEOUT)
    if check.status_code == 200:
        existing_sha = (check.json() or {}).get("sha")
    elif check.status_code != 404:
        logger.warning("GitHub archive lookup failed HTTP %s: %s", check.status_code, check.text[:200])
        return False
    content = base64.b64encode((json.dumps(record, ensure_ascii=False, indent=2) + "\n").encode("utf-8")).decode("ascii")
    body = {"message": f"Update cricket match scorecard {match_id}", "content": content}
    if existing_sha:
        body["sha"] = existing_sha
    saved = requests.put(api_url, headers=headers, json=body, timeout=REQUEST_TIMEOUT)
    if saved.status_code not in (200, 201):
        logger.warning("GitHub match archive write failed HTTP %s: %s", saved.status_code, saved.text[:300])
        return False
    logger.info("Archived Cricbuzz match JSON at %s", path)
    return True



MATCH_ARCHIVE_RETENTION_DAYS = 30



def is_expired_match_archive(captured_at: str, now: datetime | None = None, retention_days: int = MATCH_ARCHIVE_RETENTION_DAYS) -> bool:
    """Return True only when a valid UTC timestamp is older than the retention window."""
    if retention_days < 1:
        raise ValueError("retention_days must be at least 1")
    try:
        captured = datetime.fromisoformat(str(captured_at or "").replace("Z", "+00:00"))
        if captured.tzinfo is None:
            captured = captured.replace(tzinfo=timezone.utc)
        current = now or datetime.now(timezone.utc)
        if current.tzinfo is None:
            current = current.replace(tzinfo=timezone.utc)
        return (current - captured).total_seconds() > retention_days * 86400
    except (TypeError, ValueError):
        return False

def cleanup_expired_match_archives(retention_days: int = MATCH_ARCHIVE_RETENTION_DAYS) -> int:
    """Delete only valid match JSON files whose captured_at is older than retention_days."""
    token = os.environ.get("GITHUB_TOKEN", "").strip()
    repo = os.environ.get("GITHUB_REPOSITORY", "").strip()
    if not token or not repo:
        logger.warning("Match archive cleanup skipped: GitHub token/repository unavailable.")
        return 0
    if retention_days < 1:
        raise ValueError("retention_days must be at least 1")

    headers = {
        "Authorization": f"Bearer {token}",
        "Accept": "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    directory_url = f"https://api.github.com/repos/{repo}/contents/data/matches?per_page=1000"
    response = requests.get(directory_url, headers=headers, timeout=REQUEST_TIMEOUT)
    if response.status_code == 404:
        logger.info("No match archive directory exists yet; cleanup skipped.")
        return 0
    response.raise_for_status()
    entries = response.json()
    if not isinstance(entries, list):
        logger.warning("Match archive cleanup skipped: GitHub returned an unexpected directory payload.")
        return 0

    deleted = 0
    for entry in entries:
        if not isinstance(entry, dict) or entry.get("type") != "file":
            continue
        name = str(entry.get("name") or "")
        sha = str(entry.get("sha") or "")
        if not re.fullmatch(r"[A-Za-z0-9_-]+\.json", name) or not sha:
            continue
        download_url = entry.get("download_url")
        if not download_url:
            continue
        try:
            data_response = requests.get(download_url, headers={"User-Agent": USER_AGENT}, timeout=REQUEST_TIMEOUT)
            data_response.raise_for_status()
            record = data_response.json()
            if not is_expired_match_archive(record.get("captured_at"), retention_days=retention_days):
                continue
        except Exception as exc:
            # Never delete a file when its timestamp or JSON cannot be verified.
            logger.warning("Keeping match archive %s because its age could not be verified: %s", name, exc)
            continue

        delete_url = f"https://api.github.com/repos/{repo}/contents/data/matches/{name}"
        deleted_response = requests.delete(
            delete_url,
            headers=headers,
            json={"message": f"Remove match archive older than {retention_days} days: {name}", "sha": sha},
            timeout=REQUEST_TIMEOUT,
        )
        if deleted_response.status_code == 200:
            deleted += 1
            logger.info("Deleted expired match archive %s", name)
        else:
            logger.warning("Could not delete expired archive %s (HTTP %s)", name, deleted_response.status_code)
    logger.info("Match archive cleanup finished: %d file(s) deleted.", deleted)
    return deleted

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
        "landmark", "year", "capped", "season", "record", "records", "player", "players",
    }
    raw_words = re.sub(r"[^a-zA-Z0-9\s]", " ", title or "").split()
    picked = [w for w in raw_words if len(w) > 2 and w.lower() not in stop]
    if len(picked) >= 2:
        return " ".join(picked[:3])
    fallback = [w for w in raw_words if len(w) > 1]
    return " ".join(fallback[:3]) or (title or "").strip()[:40]



def _keyword_tokens(value: str) -> set[str]:
    stop = {
        "the", "and", "for", "with", "from", "that", "this", "into", "over",
        "after", "says", "said", "how", "why", "what", "will", "new", "here",
        "all", "now", "more", "about", "ahead", "amid", "back", "live", "watch",
        "read", "full", "latest", "update", "updates", "breaking", "report",
        "india", "indian", "news", "hindi", "english", "vs", "are", "was",
        "has", "have", "can", "not", "year", "landmark", "capped", "season",
    }
    return {
        token for token in re.findall(r"[a-z0-9]+", (value or "").lower())
        if len(token) > 2 and token not in stop
    }


def is_relevant_keyword(seed_keyword: str, candidate: str) -> bool:
    seed_tokens = _keyword_tokens(seed_keyword)
    candidate_tokens = _keyword_tokens(candidate)
    if not seed_tokens:
        return False
    required = 2 if len(seed_tokens) >= 2 else 1
    return len(seed_tokens & candidate_tokens) >= required


def filter_relevant_keywords(title: str, candidates: list[str]) -> list[str]:
    seed = extract_seed_keyword(title)
    output: list[str] = []
    seen: set[str] = set()
    for candidate in candidates or []:
        clean = re.sub(r"\s+", " ", strip_html(str(candidate))).strip(" -|:,.")
        if not clean or not is_relevant_keyword(seed, clean):
            continue
        key = clean.casefold()
        if key not in seen:
            seen.add(key)
            output.append(clean)
        if len(output) >= MAX_HIGH_VOLUME_KEYWORDS:
            break
    if seed and seed.casefold() not in seen:
        output.insert(0, seed)
    return output[:MAX_HIGH_VOLUME_KEYWORDS]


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
    """Collect suggestions, then retain only phrases tied to the exact source subject."""
    seed_keyword = extract_seed_keyword(title)
    google_hi = fetch_autocomplete_suggestions(GOOGLE_SUGGEST_HI, seed_keyword, limit=6)
    google_en = fetch_autocomplete_suggestions(GOOGLE_SUGGEST_EN, seed_keyword, limit=6)
    youtube_hi = fetch_autocomplete_suggestions(YOUTUBE_SUGGEST_HI, seed_keyword, limit=6)

    candidates: list[str] = [seed_keyword]
    if trends_india:
        candidates.extend(
            trend for trend in trends_india
            if trend and trend.casefold() in (title or "").casefold()
        )
    for bucket_idx in range(6):
        for bucket in (google_en, google_hi, youtube_hi):
            if bucket_idx < len(bucket):
                candidates.append(bucket[bucket_idx])

    relevant = filter_relevant_keywords(title, candidates)[:max_keywords]
    logger.info(
        "Relevant keyword filter for '%s': kept %d suggestions",
        title[:60], len(relevant)
    )
    # Fetch fresh Google News headlines in both Indian Hindi and English editions.
    # This was previously defined but never called, leaving news_grounding permanently empty.
    news_grounding = fetch_google_news_grounding(seed_keyword)

    return {
        "seed_keyword": seed_keyword,
        "keywords": relevant,
        "news_grounding": news_grounding,
    }

def _trend_words(value: str) -> set[str]:
    """Normalize meaningful words for conservative headline/trend matching."""
    ignored = {
        "the", "and", "for", "with", "from", "into", "over", "after", "before",
        "latest", "news", "update", "updates", "live", "today", "india", "cricket",
        "match", "matches", "team", "teams", "vs", "versus", "2027", "2026",
    }
    words = re.findall(r"[a-z0-9]+", (value or "").casefold())
    return {word for word in words if len(word) >= 3 and word not in ignored}


def prioritize_by_trends(items: list[dict[str, str]], trends: list[str]) -> list[dict[str, str]]:
    """Rank headlines by exact trend phrases or meaningful token overlap."""
    if not trends or not items:
        return []
    trend_sets = [
        (re.sub(r"\s+", " ", trend).strip().casefold(), _trend_words(trend))
        for trend in trends if len(trend.strip()) >= 3
    ]
    # Distinctive cricket-player names can trend as a full name while headlines
    # use only the surname/short form. Keep this allowlist narrow to avoid
    # matching generic cricket vocabulary on a single word.
    distinctive_player_tokens = {
        "kohli", "rohit", "dhoni", "bumrah", "jadeja", "shami", "siraj",
        "hardik", "gill", "pant", "rahul", "surya", "suryakumar", "ashwin",
        "warner", "smith", "root", "stokes", "buttler", "babar", "shaheen",
        "shakib", "rashid", "maxwell", "starc", "cummins", "head",
    }

    def _score(item: dict[str, str]) -> int:
        haystack = f"{item.get('title', '')} {item.get('summary', '')}".casefold()
        item_words = _trend_words(haystack)
        score = 0
        for phrase, words in trend_sets:
            if phrase and phrase in haystack:
                score += 3 + len(words)
                continue
            overlap = words & item_words
            if len(overlap) >= 2:
                score += 2 * len(overlap)
            elif len(overlap) == 1:
                token = next(iter(overlap))
                if token in distinctive_player_tokens:
                    score += 3
        return score

    scored = [(item, _score(item)) for item in items]
    matched = [(item, score) for item, score in scored if score > 0]
    return [item for item, _score_value in sorted(matched, key=lambda pair: pair[1], reverse=True)]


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



def ensure_images_table(account_id: str, database_id: str, api_token: str) -> None:
    """Create the image table if a fresh D1 database has only the posts table."""
    d1_query(
        account_id,
        database_id,
        api_token,
        """
        CREATE TABLE IF NOT EXISTS images (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
            image_data BLOB NOT NULL,
            mime_type TEXT NOT NULL DEFAULT 'image/webp',
            image_size INTEGER NOT NULL,
            width INTEGER NOT NULL,
            height INTEGER NOT NULL,
            alt_text TEXT,
            image_prompt TEXT,
            image_source TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        """,
    )
    d1_query(
        account_id,
        database_id,
        api_token,
        "CREATE INDEX IF NOT EXISTS idx_images_post_id ON images (post_id);",
    )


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
        """
        SELECT p.id
        FROM posts AS p
        WHERE p.source_hash = ?
          AND CASE WHEN json_valid(p.images_json) = 1 THEN json_array_length(p.images_json) ELSE 0 END = 4
          AND (SELECT COUNT(*) FROM images AS i WHERE i.post_id = p.id) = 4
        LIMIT 1;
        """,
        [source_hash],
    )
    # An incomplete post is deliberately considered retryable. This allows a later
    # workflow run to repair a previous partial D1 image write instead of skipping it.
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
    images: list[dict[str, Any]],
    keywords_used: str,
) -> None:
    if len(images) != 4:
        raise RuntimeError(f"Expected exactly 4 images before D1 insert; received {len(images)}.")
    for image_index, image in enumerate(images):
        image_bytes = image.get("data") or b""
        if not image_bytes or len(image_bytes) > 100 * 1024:
            raise ValueError(f"Image {image_index + 1} is empty or exceeds the 100 KB limit.")
        if not image.get("width") or not image.get("height"):
            raise ValueError(f"Image {image_index + 1} is missing valid dimensions.")

    sql = """
        INSERT OR IGNORE INTO posts (
            source_hash, slug, category,
            title_hi, content_hi, slides_hi_json,
            title_en, content_en, slides_en_json,
            images_json, keywords_used
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
    """
    params = [
        source_hash, slug, category, title_hi, content_hi,
        json.dumps(slides_hi, ensure_ascii=False) if slides_hi else None,
        title_en, content_en,
        json.dumps(slides_en, ensure_ascii=False) if slides_en else None,
        "[]", keywords_used[:1000] if keywords_used else None,
    ]
    d1_query(account_id, database_id, api_token, sql, params)
    rows = d1_query(
        account_id, database_id, api_token,
        "SELECT id FROM posts WHERE source_hash = ? LIMIT 1;", [source_hash],
    )
    if not rows:
        raise RuntimeError("D1 did not return the post after INSERT OR IGNORE.")

    post_id = int(rows[0]["id"])
    # Clear partial image rows left by a previous interrupted attempt. A post is
    # considered published only after all four image rows and image URLs are saved.
    d1_query(account_id, database_id, api_token,
        "DELETE FROM images WHERE post_id = ?;", [post_id])
    d1_query(account_id, database_id, api_token,
        "UPDATE posts SET images_json = '[]' WHERE id = ?;", [post_id])

    image_urls: list[str] = []
    for image_index, image in enumerate(images):
        image_bytes = image["data"]
        alt = str(image.get("alt") or title_hi or title_en or category)[:300]
        prompt = str(image.get("prompt") or "")[:1000]
        d1_query(
            account_id, database_id, api_token,
            "INSERT INTO images "
            "(post_id, image_data, mime_type, image_size, width, height, alt_text, image_prompt, image_source) "
            "VALUES (?, unhex(?), 'image/webp', ?, ?, ?, ?, ?, 'workers_ai');",
            [post_id, image_bytes.hex(), len(image_bytes), int(image["width"]), int(image["height"]), alt, prompt],
        )
        image_rows = d1_query(
            account_id, database_id, api_token,
            "SELECT id FROM images WHERE post_id = ? ORDER BY id DESC LIMIT 1;", [post_id],
        )
        if not image_rows:
            raise RuntimeError(f"D1 did not return the ID for stored image {image_index + 1}.")
        image_urls.append("/image/" + str(image_rows[0]["id"]))

    if len(image_urls) != 4:
        raise RuntimeError(f"Expected 4 stored images, stored {len(image_urls)}.")
    d1_query(
        account_id, database_id, api_token,
        "UPDATE posts SET images_json = ? WHERE id = ?;",
        [json.dumps(image_urls), post_id],
    )
    logger.info("Saved post %s (%s) with %d WebP images (1 cover + 3 Web Story)", slug, category, len(image_urls))

def pick_targets_for_run(
    account_id: str,
    database_id: str,
    api_token: str,
    cricket_items: list[dict[str, str]],
    max_candidates: int = 5,
) -> list[dict[str, str]]:
    """Return a short deduplicated candidate queue; publisher still posts at most one."""
    if not cricket_items:
        logger.info("Google News D1 duplicate check: 0 candidates, 0 duplicates, 0 new candidates.")
        return []
    duplicate_count = 0
    new_items: list[dict[str, str]] = []
    seen_hashes: set[str] = set()
    for item in cricket_items:
        source_hash = item.get("source_hash") or compute_source_hash(item.get("title", ""))
        if source_hash in seen_hashes:
            duplicate_count += 1
            continue
        seen_hashes.add(source_hash)
        if post_exists_by_hash(account_id, database_id, api_token, source_hash):
            duplicate_count += 1
            continue
        new_items.append(item)
        if len(new_items) >= max(1, max_candidates):
            break
    logger.info(
        "Google News D1 duplicate check: %d candidates, %d duplicates, %d new candidates queued (max %d).",
        len(cricket_items), duplicate_count, len(new_items), max_candidates,
    )
    return new_items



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
            "\nSubject-matched search phrases (optional editorial hints only):\n"
            f"{formatted}\n"
            "Use a phrase only when it describes this exact source subject and reads naturally. "
            "Never force keywords into sentences, headings, tables, or FAQs. "
            "Never copy an autocomplete phrase as a fragment.\n"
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

    return f"""You are the careful, fact-checking news editor of Bharat Plus Webstorie. Accuracy, clarity, and reader value come before search ranking.

Category: {item['category']}
Source Headline: {item['title']}
Source Summary: {item['summary']}
{keywords_block}
POST_LANGUAGE Mode: {mode}
{lang_rules}

Return ONLY a single valid JSON object with these EXACT keys:
- "slug": Short SEO-friendly English lowercase slug with hyphens (ASCII letters/numbers only, max 65 chars).
- "image_prompts": Array of EXACTLY 4 ultra-detailed, distinct English image-generation prompts, in this order: one landscape cover, then three vertical story images. Each prompt directly visualizes THIS source headline and summary, is purpose-written for this exact event and is not a generic category illustration. Specify the primary subject and its appearance, a clear action/frozen moment, relevant environment and objects, foreground/midground/background, framing and subject placement, camera angle/lens feel, depth of field, lighting direction and quality, color palette, atmosphere, and editorial visual storytelling. Aim for 65-100 words per prompt. Use only facts supported by the source; unknown specifics must remain neutral and must not falsely depict a real person/event. No text, typography, logos, jersey numbers, watermarks, split panels, collages, repeated scene, distorted anatomy, extra limbs, or unrelated props. When the source does not identify a precise location, person, object, or event detail, use a neutral plausible editorial reconstruction and do not imply it is an actual documentary photograph of a real event. No text, typography, logos, jersey numbers, watermarks, split panels, collages, or repeated scene. Cover prompt: landscape 16:9 with a strong focal subject and clear negative space. Story prompts: vertical 9:16, each a different visual moment/aspect of the SAME event, with subject positioned safely inside the frame.
- "image_keywords": Array of EXACTLY 3 short English subject keywords for accessibility/metadata only; these are NOT image prompts.
- "image_subject": One JSON object with keys "player_name", "jersey_number", "team", "role", and "action". Use the main player only when clearly identified by the source. "jersey_number" must be a verified number explicitly supported by the supplied source; otherwise null. Never guess a jersey number. Use null for unknown player/team/number, and concise strings for role/action.
- "title_hi": Accurate, natural Hindi headline (ideally under 70 characters; never over 90) or null.
- "content_hi": Reader-first Hindi HTML article, target 180-300 useful words (never below 120 words), using ONLY these tags: <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <details>, <summary>.
  Include clear descriptive headings and key points. Add a table only when the source provides enough verified facts; otherwise omit it. Include 2-3 FAQs only when each answer is supported by the source.
  Do NOT include <html>, <head>, <body>, <h1>, <script>, <style>, or inline attributes.
- "slides_hi": Array of EXACTLY 8 objects {{"heading": "...", "caption": "..."}}. Keep each slide's combined heading+caption <= 200 characters (ideally 180 or fewer), around 25-30 words maximum, in natural Hindi.
- "title_en": Accurate, natural Indian English headline (ideally under 70 characters; never over 90) or null.
- "content_en": Reader-first Indian English HTML article, target 180-300 useful words (never below 120 words), Use clear headings and key points; add a table only when facts support it and 2-3 FAQs only when answers are source-grounded, or null.
- "slides_en": Array of EXACTLY 8 objects {{"heading": "...", "caption": "..."}}. Keep each slide's combined heading+caption <= 200 characters (ideally 180 or fewer), around 25-30 words maximum, in natural English (or [] if mode is HINDI).

GOOGLE DISCOVER & GOOGLE NEWS EDITORIAL CHECKLIST — MUST FOLLOW:
- Write for people first: deliver a genuinely useful, accurate explanation, not text made primarily to attract clicks or search traffic.
- Use a clear, specific headline that faithfully describes the verified story; never use sensational, exaggerated, misleading, or curiosity-gap clickbait.
- Put the most important verified development and its context near the beginning. Explain who/what happened and why it matters only when the supplied source supports that explanation.
- Keep the article original in wording and structure. Do not lightly rewrite or spin the source summary, repeat the same point to inflate length, or mass-produce near-duplicate copy.
- Use descriptive, natural section headings. Do not stuff keywords, add unrelated trending terms, or write search-engine-facing filler.
- Clearly distinguish confirmed facts from uncertainty. If the source does not establish a detail, say it is not specified only when that clarification helps; otherwise omit it.
- Do not invent quotes, eyewitness accounts, first-hand reporting, expert opinions, sources, author credentials, or claims of independent verification.
- Do not imply the article is an official announcement or exclusive report unless the supplied source establishes that.
- FAQs and tables are optional: include them only when they add useful information supported by the source; never add them just for SEO.
- The headline, article, image concept, and 8 story slides must all describe the same single news event.
- These editorial checks do not guarantee Google Discover or Google News inclusion; accuracy and reader value take priority over search visibility.

EDITORIAL QUALITY RULES — MUST FOLLOW:
- This article is ONLY about the one event/person/team named in the Source Headline and belongs to the supplied category; do not reclassify it as Cricket.
- Use the Source Summary only for facts that clearly describe that same event/person/team.
- Do not add a second news story, unrelated match, unrelated player, unrelated award, unrelated team, or trending topic.
- Do not introduce another person's name merely because it appears in search suggestions or general cricket news.
- Do not use outside knowledge to fill missing facts. Omit unsupported details.
- Do not invent scores, dates, records, quotes, prices, rankings, venues, statistics, or causes.
- Do not pad the article to reach a word count. A shorter accurate article is better than repetitive or speculative text.
- Every sentence must be complete, grammatical, and natural in its target language.
- In Hindi, write complete Hindi sentences in Devanagari. Do not leave unfinished English headline fragments or half-translated phrases inside Hindi sentences.
- Preserve proper names accurately; translate the surrounding sentence naturally.
- Search phrases are optional hints, not facts or instructions. Never keyword-stuff.
- Use the shortest length that fully explains the verified facts; never pad the article.
SEO & GOOGLE DISCOVER RULES — MUST FOLLOW:
- Use the real subject-matched search phrases supplied from Google/YouTube autocomplete as natural wording only; do not claim search volume or ranking data that the system did not measure.
- Choose one clear primary keyword relevant to the supplied category and a few genuinely relevant secondary phrases. Use the primary phrase naturally only where it fits.
- Write a concise, accurate search snippet/intro sentence that explains the confirmed development; never add clickbait, keyword stuffing, repetitive variants, or unrelated trending terms.
- Use descriptive headings that answer readers' likely questions only when the supplied facts support the answer.
- Match headline, article, story slides, and image concept to the same news event. Never label an old story as breaking or update its publication date without substantial new information.
- Discover eligibility is not guaranteed. Prioritize helpful original context, precise attribution, and accurate dates over SEO tricks.
Strict factual rule: Use only the source headline, summary, and any supplied source-grounded context. For Cricket, use verified CricAPI/Cricbuzz data only when supplied. Never invent scores, prices, statistics, quotes, dates, or outcomes."""


def normalize_slides(raw_slides: Any, fallback_title: str, lang: str) -> list[dict[str, str]]:
    if not isinstance(raw_slides, list) or len(raw_slides) != 8:
        raise RuntimeError(f"Gemini must return exactly 8 {lang} slides; filler slides are not allowed.")

    normalized: list[dict[str, str]] = []
    for idx, entry in enumerate(raw_slides):
        if not isinstance(entry, dict):
            raise RuntimeError(f"Slide {idx + 1} must be a heading/caption object.")
        heading = re.sub(r"\s+", " ", strip_html(str(entry.get("heading") or ""))).strip()
        caption = re.sub(r"\s+", " ", strip_html(str(entry.get("caption") or ""))).strip()
        if not heading or not caption:
            raise RuntimeError(f"Slide {idx + 1} has an empty heading or caption.")
        combined = heading + " " + caption
        if len(combined) > 200:
            raise RuntimeError(f"Slide {idx + 1} exceeds the 200-character limit.")
        if len(combined.split()) > 30:
            raise RuntimeError(f"Slide {idx + 1} exceeds the 30-word readability limit.")
        slide_tokens = re.findall(r"[A-Za-z]+|[ऀ-ॿ]+", heading + " " + caption)
        latin_tokens = sum(1 for token in slide_tokens if re.fullmatch(r"[A-Za-z]+", token))
        hindi_tokens = sum(1 for token in slide_tokens if re.fullmatch(r"[ऀ-ॿ]+", token))
        if lang == "hi" and hindi_tokens < latin_tokens:
            raise RuntimeError(f"Hindi slide {idx + 1} contains too much English text.")
        if lang == "en" and hindi_tokens > latin_tokens:
            raise RuntimeError(f"English slide {idx + 1} contains too much Hindi text.")
        normalized.append({"heading": heading, "caption": caption})
    return normalized


def validate_article_language(content: str, lang: str) -> None:
    plain = strip_html(content)
    if len(plain.split()) < 120:
        raise RuntimeError(f"{lang} article is too short; minimum is 120 words for a complete article.")

    tokens = re.findall(r"[A-Za-z]+(?:['’-][A-Za-z]+)?|[\u0900-\u097F]+", plain)
    latin_count = sum(1 for token in tokens if re.fullmatch(r"[A-Za-z]+(?:['’-][A-Za-z]+)?", token))
    devanagari_count = sum(1 for token in tokens if re.fullmatch(r"[\u0900-\u097F]+", token))
    total = latin_count + devanagari_count
    if total == 0:
        raise RuntimeError(f"{lang} article contains no readable words.")

    if lang == "hi":
        if devanagari_count / total < 0.55:
            raise RuntimeError("Hindi article contains too much English or mixed-language text.")
        english_glue_words = {
            "the", "and", "for", "with", "from", "to", "of", "in", "on", "at",
            "as", "but", "because", "while", "after", "before", "over", "under",
            "into", "is", "are", "was", "were", "has", "have", "had", "will",
            "would", "could", "should", "their", "they", "this", "that", "vs",
        }
        found_glue = {token.lower() for token in tokens if re.fullmatch(r"[A-Za-z]+", token)} & english_glue_words
        if found_glue:
            raise RuntimeError("Hindi article contains untranslated English connector words: " + ", ".join(sorted(found_glue)))
        artifact_patterns = (
            r"\bas an ai\b",
            r"\bhere(?:'s| is) (?:the|your) (?:article|story)\b",
            r"\bgoogle trends\b",
            r"\bautocomplete\b",
            r"\bplaceholder\b",
            r"\bundefined\b",
        )
        if any(re.search(pattern, plain, flags=re.IGNORECASE) for pattern in artifact_patterns):
            raise RuntimeError("Hindi article contains AI prompt artifacts or editorial placeholders.")
        blocks = re.split(r"</(?:p|h2|h3|li|summary)>", content, flags=re.IGNORECASE)
        for block in blocks:
            block_text = strip_html(block)
            block_tokens = re.findall(r"[A-Za-z]+(?:['’-][A-Za-z]+)?|[\u0900-\u097F]+", block_text)
            if len(block_tokens) >= 10:
                latin = sum(1 for token in block_tokens if re.fullmatch(r"[A-Za-z]+(?:['’-][A-Za-z]+)?", token))
                devanagari = sum(1 for token in block_tokens if re.fullmatch(r"[\u0900-\u097F]+", token))
                if latin > devanagari:
                    raise RuntimeError("A Hindi paragraph contains a predominantly English fragment.")
            if re.search(r"\b(?:[A-Za-z][A-Za-z'’-]*\s+){5,}[A-Za-z][A-Za-z'’-]*\b", block_text):
                raise RuntimeError("Hindi article contains a long untranslated English fragment.")
    elif latin_count / total < 0.65:
        raise RuntimeError("English article contains excessive non-English or mixed-language text.")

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
                timeout=60,
            )
        except Exception as exc:
            safe_err = str(exc).replace(gemini_api_key, "[REDACTED]")
            last_error = f"Model '{model}' request error: {safe_err}"
            logger.warning("%s — trying next fallback model.", last_error)
            if idx < len(models) - 1:
                time.sleep(2)
            continue

        if resp.status_code in {408, 404, 429, 500, 502, 503, 504}:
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
    quality_feedback: str = "",
) -> dict[str, Any]:
    prompt = build_gemini_prompt(
        item,
        live_cricket_context,
        post_language,
        news_grounding=news_grounding,
        high_volume_keywords=high_volume_keywords,
    )
    if quality_feedback:
        prompt += (
            "\n\nMANDATORY EDITORIAL REPAIR PASS:\n"
            "Your previous draft failed automated checks for these exact reasons:\n"
            + quality_feedback[:1800]
            + "\nRegenerate the COMPLETE JSON from scratch. Fix every listed issue, preserve all verified facts, "
              "and re-check both language versions, exactly 8 slides per requested language, and exactly 4 detailed image prompts. "
              "Do not mention the repair or validation in the published article.\n"
        )
    payload = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.65,
            "maxOutputTokens": 8192,
        },
    }
    parsed: dict[str, Any] | None = None
    last_json_error = ""
    for attempt in range(1, 4):
        try:
            raw_text, _used_model = call_gemini_with_fallback(gemini_api_key, payload, preferred_model)
            parsed = extract_json_object(raw_text)
            break
        except (RuntimeError, json.JSONDecodeError) as exc:
            last_json_error = str(exc)
            logger.warning("Gemini JSON attempt %d/3 failed: %s", attempt, last_json_error)
            if attempt < 3:
                time.sleep(min(10 * attempt, 30))
                retry_prompt = (
                    prompt
                    + "\n\nReturn exactly one complete valid JSON object. "
                    "Escape double quotes inside JSON strings. Do not include markdown fences or commentary."
                )
                payload = {**payload, "contents": [{"parts": [{"text": retry_prompt}]}]}
                time.sleep(2)
    if parsed is None:
        raise RuntimeError(f"Gemini 3.5 Flash Lite JSON failed after 3 attempts: {last_json_error}")

    mode = normalize_post_language(post_language)
    raw_keywords = parsed.get("image_keywords")
    image_keywords = (
        [str(k).strip()[:100] for k in raw_keywords if str(k).strip()][:3]
        if isinstance(raw_keywords, list) else []
    )
    while len(image_keywords) < 3:
        image_keywords.append(item["title"][:80])

    raw_image_prompts = parsed.get("image_prompts")
    if not isinstance(raw_image_prompts, list) or len(raw_image_prompts) != 4:
        raise RuntimeError("Gemini must return exactly 4 story-specific image prompts.")
    image_prompts: list[str] = []
    for image_index, raw_prompt in enumerate(raw_image_prompts):
        prompt_text = re.sub(r"\s+", " ", strip_html(str(raw_prompt or ""))).strip()
        if len(prompt_text.split()) < 45 or len(prompt_text) > 1400:
            raise RuntimeError(f"Gemini image prompt {image_index + 1} is too short or too long.")
        required_visual_terms = ("camera", "lighting", "composition")
        if not all(term in prompt_text.casefold() for term in required_visual_terms):
            raise RuntimeError(f"Gemini image prompt {image_index + 1} lacks camera, lighting, or composition direction.")
        if re.search(r"\b(?:generic news|random|unrelated|stock photo)\b", prompt_text, re.I):
            raise RuntimeError(f"Gemini image prompt {image_index + 1} contains a generic image instruction.")
        image_prompts.append(prompt_text)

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

    if mode in {"HINDI", "BOTH"} and not (title_hi and content_hi and slides_hi and len(slides_hi) == 8):
        raise RuntimeError("Gemini omitted required Hindi title/content or exactly 8 slides.")
    if mode in {"ENGLISH", "BOTH"} and not (title_en and content_en and slides_en and len(slides_en) == 8):
        raise RuntimeError("Gemini omitted required English title/content or exactly 8 slides.")
    for label, headline in (("Hindi", title_hi), ("English", title_en)):
        if headline and len(headline) > 90:
            raise RuntimeError(f"{label} title exceeds the 90-character maximum.")
    if content_hi:
        validate_article_language(content_hi, "hi")
    if content_en:
        validate_article_language(content_en, "en")

    raw_subject = parsed.get("image_subject") if isinstance(parsed.get("image_subject"), dict) else {}
    player_name = strip_html(str(raw_subject.get("player_name") or "")).strip()[:80] if item["category"] == "Cricket" else ""
    jersey_raw = raw_subject.get("jersey_number")
    jersey_number = str(jersey_raw).strip() if jersey_raw is not None else ""
    if not re.fullmatch(r"[0-9]{1,2}", jersey_number):
        jersey_number = ""
    image_subject = {
        "player_name": player_name,
        "jersey_number": jersey_number,
        "team": strip_html(str(raw_subject.get("team") or "")).strip()[:80],
        "role": strip_html(str(raw_subject.get("role") or "")).strip()[:60],
        "action": strip_html(str(raw_subject.get("action") or "")).strip()[:160],
    }

    return {
        "slug": slugify(str(parsed.get("slug") or item["title"])),
        "image_keywords": image_keywords,
        "image_prompts": image_prompts,
        "image_subject": image_subject,
        "title_hi": title_hi,
        "content_hi": content_hi,
        "slides_hi": slides_hi,
        "title_en": title_en,
        "content_en": content_en,
        "slides_en": slides_en,
    }


# ---------------------------------------------------------------------------
# Step 4: Cloudflare Workers AI image generation + Pillow optimization

def _fallback_image(title: str, category: str, prompt: str, width: int = 1200, height: int = 675) -> Image.Image:
    image = Image.new("RGB", (width, height), (18, 30, 48))
    draw = ImageDraw.Draw(image)
    try:
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", 42)
        small = ImageFont.truetype("DejaVuSans.ttf", 24)
    except OSError:
        font, small = ImageFont.load_default(), ImageFont.load_default()
    draw.rounded_rectangle((38, 38, 922, 502), radius=28, fill=(28, 49, 72), outline=(80, 160, 190), width=3)
    draw.text((72, 88), category.upper()[:32], font=small, fill=(105, 220, 220))
    words = (title or category).split()
    lines, line = [], ""
    for word in words:
        candidate = (line + " " + word).strip()
        if draw.textbbox((0, 0), candidate, font=font)[2] > 790 and line:
            lines.append(line); line = word
        else:
            line = candidate
    if line: lines.append(line)
    y = 190
    for item in lines[:4]:
        draw.text((72, y), item[:58], font=font, fill=(255, 255, 255)); y += 62
    draw.text((72, 440), "BHARAT PLUS WEBSTORIE", font=small, fill=(170, 190, 210))
    return image

def _fit_image(picture: Image.Image, width: int, height: int) -> Image.Image:
    """Normalize model output to the exact story canvas before adding any overlays."""
    from PIL import ImageOps
    return ImageOps.fit(
        picture.convert("RGB"),
        (width, height),
        method=Image.Resampling.LANCZOS,
        centering=(0.5, 0.42),
    )


def _encode_webp(picture: Image.Image, width: int, height: int) -> dict[str, Any]:
    """Encode a crisp WebP, aiming for 85 KB and never exceeding the 100 KB D1 limit."""
    fitted = _fit_image(picture, width, height)
    best_data: bytes | None = None
    # Start with good visual quality and step down only as far as file size requires.
    for quality in (84, 78, 72, 66, 60, 54, 48, 42, 36, 30, 24, 20, 16, 12):
        output = io.BytesIO()
        fitted.save(
            output,
            format="WEBP",
            quality=quality,
            method=6,
            lossless=False,
            exact=False,
        )
        data = output.getvalue()
        if best_data is None or len(data) < len(best_data):
            best_data = data
        if len(data) <= 85 * 1024:
            best_data = data
            break

    if best_data is None or len(best_data) > 100 * 1024:
        raise ValueError(
            f"Could not compress WebP below the 100 KB hard limit "
            f"({len(best_data) if best_data else 0} bytes)"
        )
    if len(best_data) > 85 * 1024:
        logger.warning(
            "WebP is within the 100 KB hard limit but above the 85 KB target: %d bytes",
            len(best_data),
        )
    return {"data": best_data, "width": width, "height": height}


def generate_workers_ai_image(
    account_id: str,
    api_token: str,
    title: str,
    category: str,
    image_prompt: str,
    width: int = 1200,
    height: int = 675,
    image_subject: dict[str, str] | None = None,
) -> dict[str, Any]:
    subject = image_subject or {}
    player_name = str(subject.get("player_name") or "").strip()
    team = str(subject.get("team") or "").strip()
    role = str(subject.get("role") or "").strip()
    action = str(subject.get("action") or "").strip()

    subject_prompt = ""
    if category == "Cricket" and player_name:
        subject_prompt = (
            f" Main subject: {player_name}; team: {team or 'not specified'}; "
            f"role: {role or 'cricketer'}; action: {action or 'dynamic cricket action'}. "
            "Create a respectful, plausible editorial likeness, not an exact identity claim. "
        )
    if category == "Cricket":
        visual_style = (
            "Create a premium, photorealistic cricket-editorial photograph. "
            "Use cricket equipment or a stadium only when relevant to this exact story. "
        )
    else:
        visual_style = (
            f"Create a premium, photorealistic editorial news photograph for the {category} category. "
            "Depict only the people, location, subject and context relevant to the supplied news headline. "
            "Do not include cricket players, cricket bats, cricket balls or cricket stadiums. "
        )
    prompt = (
        visual_style
        + "One clear main subject, natural anatomy, believable lighting, sharp subject, "
        "clean uncluttered background, strong foreground-background separation. "
        "Professional photojournalism composition, high detail, natural textures, correct perspective. "
        "No text, no letters, no numbers, no logos, no watermark, no collage, no split panels, "
        "no duplicate people, no extra limbs. "
        + subject_prompt
        + (image_prompt or f"{category} editorial scene about {title}.")
    ).strip()

    endpoint = f"https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/run/{CF_AI_MODEL}"
    headers = {"Authorization": f"Bearer {api_token}", "Content-Type": "application/json"}
    picture: Image.Image | None = None
    last_error = ""
    for attempt in range(1, 3):
        try:
            response = requests.post(
                endpoint,
                headers=headers,
                json={"prompt": prompt},
                timeout=120,
            )
            response.raise_for_status()
            payload = response.json()
            encoded = (payload.get("result") or {}).get("image")
            if not encoded:
                raise ValueError("Workers AI response did not contain result.image")
            raw_image = base64.b64decode(encoded, validate=True)
            with Image.open(io.BytesIO(raw_image)) as decoded:
                decoded.load()
                picture = decoded.convert("RGB")
            break
        except Exception as exc:
            last_error = str(exc)
            logger.warning(
                "Workers AI image attempt %d/2 failed: %s",
                attempt,
                last_error[:240],
            )
            if attempt < 2:
                time.sleep(2)

    if picture is None:
        # Keep the publishing pipeline alive, but make the fallback visible in logs.
        logger.error("Workers AI failed twice; using a text fallback for: %s", title[:100])
        picture = _fallback_image(title, category, prompt, width, height)

    # Fit first, then draw the lower-third in final output coordinates. This avoids
    # misplaced/cropped labels when the model returns a different source resolution.
    fitted = _fit_image(picture, width, height)
    if player_name:
        draw = ImageDraw.Draw(fitted)
        scale = max(1, min(width, height) // 720)
        margin = 18 * scale
        panel_h = 68 * scale
        y0 = height - panel_h - margin
        draw.rounded_rectangle(
            (margin, y0, width - margin, height - margin),
            radius=12 * scale,
            fill=(8, 18, 30),
        )
        try:
            font = ImageFont.truetype("DejaVuSans-Bold.ttf", 23 * scale)
            number_font = ImageFont.truetype("DejaVuSans-Bold.ttf", 27 * scale)
        except OSError:
            font = ImageFont.load_default()
            number_font = font
        label = player_name.upper()
        if team:
            label += f"  |  {team.upper()}"
        draw.text((margin + 14 * scale, y0 + 8 * scale), label[:64], font=font, fill=(255, 255, 255))
        jersey_number = str(subject.get("jersey_number") or "").strip()
        if re.fullmatch(r"[0-9]{1,2}", jersey_number):
            draw.text(
                (margin + 14 * scale, y0 + 36 * scale),
                f"JERSEY  {jersey_number}",
                font=number_font,
                fill=(255, 214, 90),
            )

    optimized = _encode_webp(fitted, width, height)
    logger.info(
        "Image ready: %dx%d, %.1f KB WebP (target <=85 KB, hard limit 100 KB)",
        width,
        height,
        len(optimized["data"]) / 1024,
    )
    return {
        "data": optimized["data"],
        "width": optimized["width"],
        "height": optimized["height"],
        "alt": title,
        "prompt": prompt,
    }


# Entrypoint
# ---------------------------------------------------------------------------


def main() -> int:
    gemini_api_key = require_env("GEMINI_API_KEY")
    cf_account_id = require_env("CF_ACCOUNT_ID")
    cf_db_id = require_env("CF_D1_DATABASE_ID")
    cf_api_token = require_env("CF_API_TOKEN")
    ensure_images_table(cf_account_id, cf_db_id, cf_api_token)
    cleanup_expired_match_archives()

    gemini_model = os.environ.get("GEMINI_MODEL", DEFAULT_GEMINI_MODEL).strip() or DEFAULT_GEMINI_MODEL
    post_language = normalize_post_language(os.environ.get("POST_LANGUAGE", "BOTH"))
    publish_mode = os.environ.get("PUBLISH_MODE", "CRICBUZZ").strip().upper()
    if publish_mode not in {"GOOGLE_NEWS", "CRICBUZZ"}:
        raise RuntimeError("PUBLISH_MODE must be GOOGLE_NEWS or CRICBUZZ")

    logger.info(
        "Starting Bharat Plus Webstorie publisher (MODE=%s, POST_LANGUAGE=%s, GEMINI_MODEL_CHAIN=%s)",
        publish_mode, post_language, build_gemini_model_chain(gemini_model),
    )

    trends_india = fetch_google_trends_india()
    live_cricket_context = ""
    targets: list[dict[str, str]] = []

    if publish_mode == "GOOGLE_NEWS":
        # Scheduled path: Google News only. Never call CricAPI or Cricbuzz in this mode.
        fresh_news = fetch_google_news_fresh_items(max_age_minutes=15, limit=30)
        logger.info("Google News diagnostic: %d fresh candidates returned (15-minute window, max 30).", len(fresh_news))
        trend_matched_news = prioritize_by_trends(fresh_news, trends_india)
        logger.info(
            "Google News trend matching: %d/%d candidates matched %d India trend keywords.",
            len(trend_matched_news), len(fresh_news), len(trends_india),
        )
        targets = pick_targets_for_run(cf_account_id, cf_db_id, cf_api_token, trend_matched_news, max_candidates=5)
        if targets:
            logger.info("Cricket-first rule selected %d eligible cricket story.", len(targets))
        else:
            logger.info("No eligible fresh trending cricket story. Activating all-category fallback.")
            general_news = fetch_google_news_fresh_items(
                max_age_minutes=15, limit=40, query_text="news", default_category="All"
            )
            general_trending = prioritize_by_trends(general_news, trends_india)
            # Trends rank fallback items when possible; no trend overlap must not block fresh news.
            fallback_candidates = general_trending or general_news
            targets = pick_targets_for_run(cf_account_id, cf_db_id, cf_api_token, fallback_candidates, max_candidates=5)
            logger.info(
                "Bharat Plus fallback: %d fresh, %d trend-ranked, %d considered, %d selected.",
                len(general_news), len(general_trending), len(fallback_candidates), len(targets),
            )
        if not targets:
            logger.info("No eligible fresh trend-matched story in Cricket or other categories; nothing published.")
            return 0
        logger.info("Google News mode queued %d candidate(s); will publish at most one, first category=%s.", len(targets), targets[0]["category"])
    else:
        # Manual path: Cricbuzz recent is authoritative for completed-today scoreboards.
        # CricAPI is supplementary context only; it must not block today's completed match lookup.
        cricapi_matches = fetch_cricapi_matches(os.environ.get("CRICKET_API_KEY", "").strip())
        cricapi_status = summarize_cricapi_matches(cricapi_matches)
        logger.info(
            "CricAPI context: live=%d, recent=%d, upcoming=%d, unknown=%d; checking Cricbuzz completed-today list.",
            len(cricapi_status["live"]), len(cricapi_status["recent"]),
            len(cricapi_status["upcoming"]), len(cricapi_status["unknown"]),
        )
        logger.info("Manual Cricbuzz mode: selecting today's completed famous match using India-local date.")
        cricbuzz_matches, match_record = fetch_cricbuzz_live_and_scorecard(
            os.environ.get("RAPIDAPI_KEY", "").strip()
        )
        if match_record:
            if not archive_match_json(match_record):
                raise RuntimeError("Cricbuzz match JSON archive failed; refusing to publish a scorecard story without its archive.")
            info = (match_record.get("match") or {}).get("matchInfo") or {}
            teams = " vs ".join(
                str((info.get(key) or {}).get("teamName") or (info.get(key) or {}).get("teamSName") or "")
                for key in ("team1", "team2")
            ).strip(" vs")
            match_name = " ".join(
                part for part in (str(info.get("seriesName") or ""), str(info.get("matchDesc") or "")) if part
            ).strip()
            title = " ".join(part for part in (teams, match_name) if part).strip() or f"Cricket match {match_record.get('match_id')}"
            item = {
                "category": "Cricket",
                "title": title[:180],
                "source_hash": compute_source_hash("cricbuzz:" + str(match_record.get("match_id"))),
                "link": "",
                "summary": "Verified Cricbuzz match and scorecard snapshot captured during this manual workflow run.",
            }
            if post_exists_by_hash(cf_account_id, cf_db_id, cf_api_token, item["source_hash"]):
                logger.info("This Cricbuzz match already has a post; skipping duplicate publication.")
                return 0
            targets = [item]
        else:
            logger.info("Manual Cricbuzz mode found no eligible India/major match scorecard; no match story created.")
            return 0

        if cricapi_matches:
            live_cricket_context += "CricAPI match status snapshot (fetched during this manual run):\n"
            for match in cricapi_matches[:8]:
                live_cricket_context += (
                    f"- {match.get('name') or match.get('matchType') or 'Cricket match'} | "
                    f"status={match.get('status') or 'not specified'} | "
                    f"date={match.get('dateTimeGMT') or match.get('date') or 'not specified'}\n"
                )
        live_cricket_context += (
            "\nCricbuzz live match and scorecard JSON (source of match statistics; "
            "do not infer missing values):\n"
            + json.dumps(match_record, ensure_ascii=False)[:18000]
        )

    published_count = 0
    attempted_count = 0
    for idx, item in enumerate(targets):
        if publish_mode == "GOOGLE_NEWS" and published_count >= 1:
            break
        attempted_count += 1
        if idx > 0:
            logger.info("Waiting %d seconds before next API call (free-tier RPM guard)...", API_CALL_DELAY_SECONDS)
            time.sleep(API_CALL_DELAY_SECONDS)

        logger.info("Processing [%s] %s", item["category"], item["title"])
        try:
            kw_bundle = collect_live_high_volume_keywords(
                item["title"], item["category"],
                trends_india=trends_india,
                max_keywords=MAX_HIGH_VOLUME_KEYWORDS,
            )
            keywords_list = filter_relevant_keywords(item["title"], kw_bundle["keywords"])
            keywords_csv = ", ".join(keywords_list)

            generated = None
            generation_error = ""
            for generation_attempt in range(1, 3):
                try:
                    generated = generate_content_with_gemini(
                        gemini_api_key, item, live_cricket_context, post_language,
                        preferred_model=gemini_model,
                        news_grounding=kw_bundle["news_grounding"],
                        high_volume_keywords=keywords_list,
                        quality_feedback=generation_error if generation_attempt > 1 else "",
                    )
                    logger.info("Editorial self-check passed on generation attempt %d/2.", generation_attempt)
                    break
                except RuntimeError as exc:
                    generation_error = str(exc)
                    logger.warning(
                        "Editorial self-check found a problem on attempt %d/2; requesting a full repair: %s",
                        generation_attempt, generation_error[:500],
                    )
                    if generation_attempt < 2:
                        time.sleep(3)
            if generated is None:
                raise RuntimeError(f"Gemini could not repair the story after self-check: {generation_error}")
            image_title = generated["title_hi"] or generated["title_en"] or item["title"]
            image_prompts = generated["image_prompts"]
            image_assets = [
                generate_workers_ai_image(
                    cf_account_id, cf_api_token, image_title, item["category"],
                    "LANDSCAPE COVER (16:9, 1200x675). Create this exact source-matched editorial scene: " + image_prompts[0],
                    width=1200, height=675, image_subject=generated.get("image_subject"),
                )
            ]
            for story_index, story_prompt in enumerate(image_prompts[1:4], start=1):
                image_assets.append(
                    generate_workers_ai_image(
                        cf_account_id, cf_api_token, image_title, item["category"],
                        f"VERTICAL WEB STORY IMAGE {story_index} (9:16, 720x1280). Create this distinct source-matched scene: {story_prompt}",
                        width=720, height=1280, image_subject=generated.get("image_subject"),
                    )
                )
            if len(image_assets) != 4:
                raise RuntimeError("Image generation must produce exactly 1 article cover and 3 vertical Web Story images.")
            final_slug = ensure_unique_slug(
                cf_account_id, cf_db_id, cf_api_token, generated["slug"], item["source_hash"]
            )
            insert_post_to_d1(
                cf_account_id, cf_db_id, cf_api_token,
                source_hash=item["source_hash"], slug=final_slug, category=item["category"],
                title_hi=generated["title_hi"], content_hi=generated["content_hi"],
                slides_hi=generated["slides_hi"], title_en=generated["title_en"],
                content_en=generated["content_en"], slides_en=generated["slides_en"],
                images=image_assets, keywords_used=keywords_csv,
            )
            published_count += 1
            logger.info("Publication complete after editorial validation: %s", item["title"])
        except Exception as exc:
            logger.error("Candidate rejected or publication failed for '%s': %s", item["title"], exc)
            if publish_mode == "GOOGLE_NEWS" and idx + 1 < len(targets):
                logger.info("Moving to the next fresh, non-duplicate candidate after the failed self-check/publication.")
                continue

    logger.info(
        "Run finished. Mode=%s Published %d post(s); attempted %d/%d queued candidate(s).",
        publish_mode, published_count, attempted_count, len(targets),
    )
    # No valid editorial candidate is a handled outcome, not an infrastructure crash.
    return 0 if published_count > 0 or publish_mode == "GOOGLE_NEWS" else 1

if __name__ == "__main__":
    sys.exit(main())
