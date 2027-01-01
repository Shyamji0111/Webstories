/**
 * Read-only scoreboard page (/scoreboard).
 * Reads the public match JSON archive in GitHub; it does not use D1.
 */
const REPO = "Shyamji0111/Webstories";
const API = "https://api.github.com/repos/" + REPO + "/contents/data/matches";
const CACHE = "public, max-age=120, s-maxage=300";

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[ch]);
}

function dateValue(value) {
  const date = new Date(value || "");
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(value) {
  const date = dateValue(value);
  return date ? date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST" : "Date unavailable";
}

function objectValues(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? Object.values(value) : [];
}

function renderBatterTable(team) {
  const rows = objectValues(team?.batsmenData);
  if (!rows.length) return "";
  return `<h3>Batting — ${esc(team.batTeamName || "Innings")}</h3>
  <div class="table-wrap"><table><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>
  ${rows.map((p) => `<tr><td>${esc(p.batName || p.name || "—")}${p.outDesc ? `<small>${esc(p.outDesc)}</small>` : ""}</td><td>${esc(p.runs ?? "—")}</td><td>${esc(p.balls ?? "—")}</td><td>${esc(p.fours ?? "—")}</td><td>${esc(p.sixes ?? "—")}</td><td>${esc(p.strikeRate ?? p.strike_rate ?? "—")}</td></tr>`).join("")}
  </tbody></table></div>`;
}

function renderBowlerTable(team) {
  const rows = objectValues(team?.bowlersData);
  if (!rows.length) return "";
  return `<h3>Bowling — ${esc(team.bowlTeamName || "Bowling")}</h3>
  <div class="table-wrap"><table><thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>Eco</th></tr></thead><tbody>
  ${rows.map((p) => `<tr><td>${esc(p.bowlName || p.name || "—")}</td><td>${esc(p.overs ?? "—")}</td><td>${esc(p.maidens ?? "—")}</td><td>${esc(p.runs ?? "—")}</td><td>${esc(p.wickets ?? "—")}</td><td>${esc(p.economy ?? "—")}</td></tr>`).join("")}
  </tbody></table></div>`;
}

function renderInnings(scorecard) {
  const innings = Array.isArray(scorecard?.scorecard) ? scorecard.scorecard : [];
  if (!innings.length) {
    return '<p class="muted">Detailed innings tables are not available in this saved Cricbuzz response yet.</p>';
  }
  return innings.map((inn, index) => {
    const details = inn.scoreDetails || {};
    const team = inn.batTeamDetails || {};
    const title = team.batTeamName || inn.batTeamName || `Innings ${index + 1}`;
    const total = [details.runs, details.wickets == null ? null : details.wickets, details.overs]
      .filter((v) => v !== null && v !== undefined && v !== "").join("/");
    return `<section class="innings"><h2>${esc(title)} ${total ? `<span>${esc(total)}</span>` : ""}</h2>
      ${renderBatterTable(team)}
      ${renderBowlerTable(inn.bowlTeamDetails || {})}
      ${inn.extrasData ? `<p class="muted">Extras: ${esc(inn.extrasData.total ?? "—")}</p>` : ""}
    </section>`;
  }).join("");
}

export async function onRequestGet() {
  try {
    const response = await fetch(API, { headers: { Accept: "application/vnd.github+json" } });
    if (response.status === 404) return new Response(page('<p class="muted">अभी कोई मैच स्कोरकार्ड archive नहीं है।</p>'), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": CACHE } });
    if (!response.ok) throw new Error("GitHub archive listing failed: " + response.status);
    const entries = await response.json();
    const files = Array.isArray(entries) ? entries.filter((e) => e.type === "file" && /^[A-Za-z0-9_-]+\.json$/.test(e.name)).slice(0, 30) : [];
    const records = await Promise.all(files.map(async (entry) => {
      try {
        const item = await fetch(entry.download_url, { headers: { Accept: "application/json" } });
        if (!item.ok) return null;
        const record = await item.json();
        const captured = dateValue(record.captured_at);
        if (!captured || Date.now() - captured.getTime() > 30 * 86400000) return null;
        return record;
      } catch { return null; }
    }));
    const recent = records.filter(Boolean).sort((a, b) => new Date(b.captured_at) - new Date(a.captured_at));
    const body = recent.length ? recent.map((record) => {
      const info = record.match?.matchInfo || {};
      const teams = [info.team1?.teamName || info.team1?.teamSName, info.team2?.teamName || info.team2?.teamSName].filter(Boolean).join(" vs ");
      const score = record.scorecard || {};
      return `<article class="match"><div class="meta">${esc(record.match_state === "live" ? "LIVE SNAPSHOT" : "MATCH SNAPSHOT")} · ${esc(formatDate(record.captured_at))}</div>
        <h1>${esc(teams || info.seriesName || "Cricket Match")}</h1>
        <p class="muted">${esc([info.seriesName, info.matchDesc, info.venueInfo?.ground].filter(Boolean).join(" · "))}</p>
        ${score.status ? `<p class="status">${esc(score.status)}</p>` : ""}
        ${renderInnings(score)}
        <p class="source">Source: Cricbuzz via RapidAPI · Snapshot only; not a live ball-by-ball feed.</p>
      </article>`;
    }).join("") : '<p class="muted">पिछले 30 दिनों का कोई verified scorecard archive उपलब्ध नहीं है।</p>';
    return new Response(page(body), { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": CACHE } });
  } catch (error) {
    return new Response(page('<p class="muted">Scoreboard अभी उपलब्ध नहीं है। कृपया थोड़ी देर बाद फिर कोशिश करें।</p>'), { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
  }
}

function page(body) {
  return `<!doctype html><html lang="hi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cricket Scoreboards | Bharat Plus Webstorie</title><meta name="robots" content="index,follow"><style>
  *{box-sizing:border-box}body{margin:0;background:#f5f5f4;color:#1c1917;font-family:Arial,sans-serif}.top{background:#fff;border-bottom:1px solid #e7e5e4;padding:16px 20px}.top a{color:#991b1b;text-decoration:none;font-weight:700}.wrap{max-width:900px;margin:28px auto;padding:0 16px}.match{background:#fff;border:1px solid #e7e5e4;border-radius:12px;padding:20px;margin-bottom:20px}.meta,.muted,.source{color:#78716c;font-size:13px}.match h1{font-size:24px;margin:10px 0}.status{font-weight:700}.innings{margin-top:22px}.innings h2{font-size:18px;border-bottom:1px solid #e7e5e4;padding-bottom:8px}.innings h2 span{font-size:14px;color:#991b1b}.innings h3{font-size:15px;margin:18px 0 8px}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px;min-width:450px}th,td{text-align:left;padding:9px 8px;border-bottom:1px solid #e7e5e4;white-space:nowrap}th{background:#fafaf9}td small{display:block;color:#78716c;white-space:normal;max-width:180px}.source{margin-top:20px;border-top:1px solid #e7e5e4;padding-top:12px}
  </style></head><body><header class="top"><a href="/">Bharat Plus Webstorie</a> · <a href="/scoreboard">Cricket Scoreboards</a></header><main class="wrap"><h1>क्रिकेट स्कोरबोर्ड</h1><p class="muted">Cricbuzz से लिए गए saved match snapshots. यह live refresh scoreboard नहीं है।</p>${body}</main></body></html>`;
}
