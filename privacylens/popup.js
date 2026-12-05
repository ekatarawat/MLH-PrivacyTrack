const FAST  = "gemini-3.1-flash-lite"; // classification + chat (free tier)
const SMART = "gemini-4-hydrogen";     // summary + risk (free tier)

const ALLOWED_CATEGORIES = [
  "Analytics",
  "Advertising",
  "Behavior analytics",
  "Social",
  "Tag management",
  "Customer support",
  "CDN / infrastructure",
  "Payments"
];

const TWO_PART_SUFFIXES = new Set([
  "co.uk",
  "com.au",
  "co.in",
  "co.np",
  "co.jp",
  "co.br",
  "co.nz"
]);

const CATEGORY_COLORS = {
  "Advertising": "#ef4444",
  "Analytics": "#4f46e5",
  "Behavior analytics": "#f59e0b",
  "Social": "#ec4899",
  "Tag management": "#8b5cf6",
  "Customer support": "#0ea5e9",
  "CDN / infrastructure": "#10b981",
  "Payments": "#14b8a6",
  "Other categories": "#6366f1",
  "Unclassified": "#94a3b8"
};

let currentScan = null;
let activeRunId = 0;

const $ = (id) => document.getElementById(id);

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function baseDomain(host) {
  if (!host || typeof host !== "string") {
    return "";
  }
  const clean = host.trim().toLowerCase().replace(/\.+$/, "");
  if (!clean) {
    return "";
  }
  // Return IP addresses untouched
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean) || clean.includes(":")) {
    return clean;
  }
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) {
    return parts.join(".");
  }
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (TWO_PART_SUFFIXES.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join(".");
  }
  return parts.slice(-2).join(".");
}

function classify(hosts, pageHost, db) {
  const pageBase = baseDomain(pageHost);
  const seen = new Set();
  const findings = [];

  for (const rawHost of hosts || []) {
    const host = String(rawHost || "").trim().toLowerCase();
    if (!host || seen.has(host)) {
      continue;
    }
    seen.add(host);

    const hostBase = baseDomain(host);
    if (!hostBase || hostBase === pageBase) {
      continue;
    }

    const hit = db[hostBase];
    if (hit && hit.name && hit.category) {
      findings.push({
        host,
        name: hit.name,
        category: hit.category,
        source: "database"
      });
    } else {
      findings.push({
        host,
        name: host,
        category: "Unclassified",
        source: "none"
      });
    }
  }

  return findings;
}

function parseJSON(text) {
  if (!text || typeof text !== "string") {
    return null;
  }
  const stripped = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(stripped);
  } catch {
    return null;
  }
}

async function askGemini(model, system, user, timeoutMs = 15000) {
  let apiKey = "";
  try {
    const stored = await chrome.storage.local.get("apiKey");
    apiKey = typeof stored.apiKey === "string" ? stored.apiKey.trim() : "";
  } catch (err) {
    console.warn("PrivacyTrack: failed to read API key", err);
    return null;
  }

  if (!apiKey) {
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": apiKey
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: system }]
        },
        contents: [
          {
            role: "user",
            parts: [{ text: user }]
          }
        ]
      }),
      signal: controller.signal
    });

    if (!response.ok) {
      console.warn(`PrivacyTrack: Gemini API status ${response.status}`);
      return null;
    }

    const payload = await response.json();
    const parts =
      payload &&
      Array.isArray(payload.candidates) &&
      payload.candidates[0] &&
      payload.candidates[0].content &&
      Array.isArray(payload.candidates[0].content.parts)
        ? payload.candidates[0].content.parts
        : null;

    if (!parts) {
      return null;
    }

    const text = parts
      .filter((part) => part && typeof part.text === "string" && !part.thought)
      .map((part) => part.text)
      .join("");

    return text || null;
  } catch (err) {
    console.warn("PrivacyTrack: Gemini request failed", err && err.name ? err.name : err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function aiClassify(findings) {
  const unknown = findings.filter((f) => f.source === "none").slice(0, 15);
  if (unknown.length === 0) {
    return { attempted: false, failed: false };
  }

  let cache = {};
  try {
    const stored = await chrome.storage.local.get("aiCache");
    if (stored && stored.aiCache && typeof stored.aiCache === "object") {
      cache = stored.aiCache;
    }
  } catch (err) {
    console.warn("PrivacyTrack: failed to read aiCache", err);
  }

  const uncachedFindings = [];
  for (const item of unknown) {
    const key = baseDomain(item.host);
    const cached = cache[key];
    if (cached && typeof cached.category === "string") {
      if (ALLOWED_CATEGORIES.includes(cached.category)) {
        item.category = cached.category;
        item.source = "ai";
      }
    } else {
      uncachedFindings.push(item);
    }
  }

  if (uncachedFindings.length === 0) {
    return { attempted: false, failed: false };
  }

  const uncachedHosts = uncachedFindings.map((f) => f.host);
  const systemPrompt = [
    "You classify third-party domain hostnames for a browser privacy viewer.",
    "Given a JSON array of hostnames, return ONLY a valid JSON array of objects with keys: host, category, confidence.",
    "Allowed category values: Analytics, Advertising, Behavior analytics, Social, Customer support, CDN / infrastructure, Payments, Other.",
    "Allowed confidence values: low, medium, high.",
    "If you are unsure what a domain is used for, set category to \"Other\". Never invent facts."
  ].join(" ");

  const raw = await askGemini(FAST, systemPrompt, JSON.stringify(uncachedHosts));
  if (!raw) {
    return { attempted: true, failed: true };
  }

  const parsed = parseJSON(raw);
  if (!Array.isArray(parsed)) {
    return { attempted: true, failed: true };
  }

  const byHost = new Map();
  for (const entry of parsed) {
    if (!entry || typeof entry.host !== "string" || typeof entry.category !== "string") {
      continue;
    }
    byHost.set(entry.host.trim().toLowerCase(), entry);
  }

  let cacheChanged = false;
  for (const item of uncachedFindings) {
    const match = byHost.get(item.host);
    if (!match) {
      continue;
    }
    const category = match.category.trim();
    const key = baseDomain(item.host);
    if (ALLOWED_CATEGORIES.includes(category)) {
      item.category = category;
      item.source = "ai";
      cache[key] = { category };
      cacheChanged = true;
    } else if (category === "Other") {
      cache[key] = { category: "Other" };
      cacheChanged = true;
    }
  }

  if (cacheChanged) {
    try {
      await chrome.storage.local.set({ aiCache: cache });
    } catch (err) {
      console.warn("PrivacyTrack: failed to write aiCache", err);
    }
  }

  return { attempted: true, failed: false };
}

function drawGraph(pageHost, findings) {
  if (!findings || findings.length === 0) {
    return `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Observed connections</h2>
        </div>
        <div class="graph-empty">No third-party domains observed on this page.</div>
      </section>
    `;
  }

  const counts = new Map();
  for (const item of findings) {
    counts.set(item.category, (counts.get(item.category) || 0) + 1);
  }

  let nodes = Array.from(counts.entries()).map(([category, count]) => ({
    category,
    count
  }));

  // Keep graph readable even when every category is active
  if (nodes.length > 7) {
    const unclassified = nodes.find((n) => n.category === "Unclassified");
    const classified = nodes
      .filter((n) => n.category !== "Unclassified")
      .sort((a, b) => b.count - a.count);

    const keepLimit = unclassified ? 5 : 6;
    const kept = classified.slice(0, keepLimit);
    const merged = classified.slice(keepLimit);
    if (merged.length > 0) {
      const mergedCount = merged.reduce((sum, n) => sum + n.count, 0);
      kept.push({ category: "Other categories", count: mergedCount });
    }
    if (unclassified) {
      kept.push(unclassified);
    }
    nodes = kept;
  }

  const width = 376;
  const height = 250;
  const cx = width / 2;
  const cy = height / 2;
  const rx = 114;
  const ry = 80;

  const siteLabel = pageHost.length > 22 ? `${pageHost.slice(0, 20)}…` : pageHost;

  const lines = [];
  const circles = [];
  const labels = [];

  nodes.forEach((node, idx) => {
    const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / nodes.length;
    const nx = cx + rx * Math.cos(angle);
    const ny = cy + ry * Math.sin(angle);
    const radius = Math.min(24, 10 + Math.sqrt(node.count) * 4);
    const color = CATEGORY_COLORS[node.category] || "#64748b";

    lines.push(
      `<line x1="${cx}" y1="${cy}" x2="${nx.toFixed(1)}" y2="${ny.toFixed(1)}" stroke="#cbd5e1" stroke-width="1.5" />`
    );

    circles.push(
      `<circle cx="${nx.toFixed(1)}" cy="${ny.toFixed(1)}" r="${radius.toFixed(1)}" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="2" />`
    );

    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let anchor = "middle";
    let lx = nx;
    let ly = ny + radius + 13;

    if (sin < -0.55) {
      ly = Math.max(14, ny - radius - 7);
    } else if (sin > 0.55) {
      ly = Math.min(height - 8, ny + radius + 14);
    } else if (cos > 0.25) {
      anchor = "start";
      lx = Math.min(width - 8, nx + radius + 6);
      ly = ny + 4;
      if (lx > width - 85) {
        anchor = "middle";
        lx = Math.min(width - 56, nx);
        ly = ny + radius + 13;
      }
    } else if (cos < -0.25) {
      anchor = "end";
      lx = Math.max(8, nx - radius - 6);
      ly = ny + 4;
      if (lx < 85) {
        anchor = "middle";
        lx = Math.max(56, nx);
        ly = ny + radius + 13;
      }
    }

    const shortCat =
      node.category === "CDN / infrastructure"
        ? "CDN / infra"
        : node.category === "Behavior analytics"
          ? "Behavior"
          : node.category === "Customer support"
            ? "Support"
            : node.category === "Tag management"
              ? "Tag mgmt"
              : node.category;

    labels.push(
      `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" font-size="10.5" font-weight="600" fill="#1e293b">${esc(shortCat)} (${node.count})</text>`
    );
  });

  return `
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Observed connections</h2>
      </div>
      <div class="graph-wrap">
        <svg class="graph-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="Observed third-party category connections for ${esc(pageHost)}">
          ${lines.join("")}
          ${circles.join("")}
          <circle cx="${cx}" cy="${cy}" r="30" fill="#eef2ff" stroke="#4f46e5" stroke-width="2.2" />
          <text x="${cx}" y="${cy - 3}" text-anchor="middle" font-size="10" font-weight="700" fill="#4f46e5">SITE</text>
          <text x="${cx}" y="${cy + 10}" text-anchor="middle" font-size="9.5" font-weight="600" fill="#0f172a">${esc(siteLabel)}</text>
          ${labels.join("")}
        </svg>
      </div>
    </section>
  `;
}

function drawGroups(findings) {
  if (!findings || findings.length === 0) {
    return "";
  }

  const grouped = new Map();
  for (const item of findings) {
    if (!grouped.has(item.category)) {
      grouped.set(item.category, []);
    }
    grouped.get(item.category).push(item);
  }

  const sortedGroups = Array.from(grouped.entries()).sort((a, b) => {
    if (a[0] === "Unclassified") return 1;
    if (b[0] === "Unclassified") return -1;
    return b[1].length - a[1].length;
  });

  const blocks = sortedGroups.map(([category, items]) => {
    const rows = items
      .map((item) => {
        const showName = item.name && item.name !== item.host;
        const badge =
          item.source === "ai"
            ? `<span class="badge badge-ai">AI-suggested</span>`
            : "";

        return `
          <li class="domain-item">
            <div class="domain-meta">
              <span class="domain-name">${esc(showName ? item.name : item.host)}</span>
              ${showName ? `<span class="domain-host">${esc(item.host)}</span>` : ""}
            </div>
            ${badge}
          </li>
        `;
      })
      .join("");

    return `
      <div class="group-block">
        <div class="group-head">
          <span>${esc(category)}</span>
          <span class="group-count">${items.length}</span>
        </div>
        <ul class="domain-list">${rows}</ul>
      </div>
    `;
  });

  return `
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Domains by category</h2>
      </div>
      <div class="groups-scroll">
        ${blocks.join("")}
      </div>
    </section>
  `;
}

function recommend(findings) {
  const tips = [];
  const categories = new Set((findings || []).map((f) => f.category));

  if (categories.has("Advertising")) {
    tips.push("Review your third-party cookie settings.");
  }
  if (categories.has("Behavior analytics")) {
    tips.push("Consider a privacy-focused extension to limit session tracking.");
  }
  if ((findings || []).length > 0) {
    tips.push("Revisit your cookie consent choices on this site.");
  }
  tips.push("Avoid granting unnecessary location or notification permissions.");

  return tips;
}

function templateSummary(count) {
  const risk = count > 15 ? "High" : count > 5 ? "Medium" : "Low";
  const summary =
    count === 0
      ? "No third-party domains were observed while this page loaded. Connections stayed within the site's own base domain. Observing network requests alone does not prove what data any server receives or how it is used."
      : `PrivacyTrack observed ${count} third-party ${count === 1 ? "domain" : "domains"} contacted during this page load. These domains may support services such as analytics, advertising, or content delivery, and can receive basic network metadata such as your IP address and requested host. Observing a request does not prove what data a provider receives or how it is used.`;

  const reason =
    count === 0
      ? "Rated Low because zero third-party domains were observed."
      : `Rated ${risk} based on ${count} observed third-party ${count === 1 ? "domain" : "domains"}.`;

  return { risk, summary, reason, ai: false };
}

async function aiSummary(site, findings) {
  const payload = {
    site,
    findings: findings.map((f) => ({
      host: f.host,
      name: f.name,
      category: f.category
    }))
  };

  const systemPrompt = [
    "You explain observed browser network connections to non-technical users.",
    "Return ONLY valid JSON with exact keys: {\"risk\":\"Low|Medium|High\",\"summary\":\"3-4 short sentences\",\"reason\":\"one sentence\"}.",
    "Use cautious, hedged wording such as \"observed\", \"may\", \"typically\", or \"may use identifiers\".",
    "Always state clearly that observing a request does not prove exactly what data the provider receives or how it is used.",
    "Never accuse any company of wrongdoing or speculate beyond the provided hostnames and categories."
  ].join(" ");

  const raw = await askGemini(SMART, systemPrompt, JSON.stringify(payload));
  if (!raw) {
    return templateSummary(findings.length);
  }

  const parsed = parseJSON(raw);
  if (
    !parsed ||
    !["Low", "Medium", "High"].includes(parsed.risk) ||
    typeof parsed.summary !== "string" ||
    !parsed.summary.trim() ||
    typeof parsed.reason !== "string" ||
    !parsed.reason.trim()
  ) {
    return templateSummary(findings.length);
  }

  return {
    risk: parsed.risk,
    summary: parsed.summary.trim(),
    reason: parsed.reason.trim(),
    ai: true
  };
}

function renderSummaryCard(summaryState) {
  if (summaryState.thinking) {
    return `
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Summary</h2>
        </div>
        <p class="thinking-text">Thinking…</p>
      </section>
    `;
  }

  const riskClass =
    summaryState.risk === "High"
      ? "badge-risk-high"
      : summaryState.risk === "Medium"
        ? "badge-risk-medium"
        : "badge-risk-low";

  const aiBadge = summaryState.ai
    ? `<span class="badge badge-ai">AI-generated</span>`
    : "";

  const noteHtml = summaryState.note
    ? `<p class="ai-note">${esc(summaryState.note)}</p>`
    : "";

  return `
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Summary</h2>
        <div class="summary-badges">
          <span class="badge ${riskClass}">${esc(summaryState.risk)} risk</span>
          ${aiBadge}
        </div>
      </div>
      <p class="summary-text">${esc(summaryState.summary)}</p>
      <p class="summary-reason">${esc(summaryState.reason)}</p>
      ${noteHtml}
    </section>
  `;
}

function renderResults(pageHost, findings, summaryState) {
  const tips = recommend(findings)
    .map((tip) => `<li>${esc(tip)}</li>`)
    .join("");

  $("app").innerHTML = `
    <section class="card hero-card">
      <div class="hero-left">
        <div class="site-pill" title="${esc(pageHost)}">${esc(pageHost)}</div>
        <div class="hero-caption">Third-party domains observed</div>
      </div>
      <div class="hero-count">${findings.length}</div>
    </section>
    ${renderSummaryCard(summaryState)}
    ${drawGraph(pageHost, findings)}
    ${drawGroups(findings)}
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Privacy tips</h2>
      </div>
      <ul class="tips-list">${tips}</ul>
    </section>
  `;
}

function isRestrictedUrl(url) {
  if (!url || typeof url !== "string") {
    return false;
  }
  const lower = url.toLowerCase();
  if (
    lower.startsWith("chrome://") ||
    lower.startsWith("chrome-extension://") ||
    lower.startsWith("edge://") ||
    lower.startsWith("about:") ||
    lower.startsWith("view-source:") ||
    lower.startsWith("devtools://")
  ) {
    return true;
  }
  return (
    lower.startsWith("https://chromewebstore.google.com") ||
    lower.startsWith("https://chrome.google.com/webstore")
  );
}

function showMessage(message) {
  currentScan = null;
  $("chatBox").classList.add("hidden");
  $("app").innerHTML = `<div class="card notice-card">${esc(message)}</div>`;
}

function appendChatMessage(role, text, withBadge = false) {
  const log = $("chatLog");
  const item = document.createElement("div");
  item.className =
    role === "user"
      ? "chat-msg chat-msg-user"
      : role === "note"
        ? "chat-msg chat-msg-note"
        : "chat-msg chat-msg-bot";

  if (withBadge) {
    item.innerHTML = `<div class="chat-badge-row"><span class="badge badge-ai">AI-generated</span></div><div>${esc(text)}</div>`;
  } else {
    item.textContent = text;
  }

  log.appendChild(item);
  log.scrollTop = log.scrollHeight;
}

async function updateKeyBadge() {
  try {
    const stored = await chrome.storage.local.get("apiKey");
    const hasKey = Boolean(stored && typeof stored.apiKey === "string" && stored.apiKey.trim());
    const badge = $("keyStatusBadge");
    if (hasKey) {
      badge.textContent = "Saved";
      badge.className = "badge badge-risk-low";
    } else {
      badge.textContent = "Not set";
      badge.className = "badge badge-muted";
    }
    return hasKey;
  } catch {
    return false;
  }
}

async function main() {
  const runId = ++activeRunId;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || typeof tab.id !== "number") {
    showMessage("Unable to inspect the active tab.");
    return;
  }

  if (isRestrictedUrl(tab.url)) {
    showMessage("PrivacyTrack cannot observe browser-internal pages or the Chrome Web Store.");
    return;
  }

  const sessionData = await chrome.storage.session.get("tabs");
  const allTabs = (sessionData && sessionData.tabs) || {};
  const tabData = allTabs[String(tab.id)];

  if (!tabData || !tabData.pageHost) {
    showMessage("No data yet. Reload the page, then reopen PrivacyTrack.");
    return;
  }

  let db = {};
  try {
    const res = await fetch(chrome.runtime.getURL("trackers.json"));
    if (res.ok) {
      db = await res.json();
    }
  } catch (err) {
    console.warn("PrivacyTrack: failed to load trackers.json", err);
  }

  if (runId !== activeRunId) {
    return;
  }

  const pageHost = tabData.pageHost;
  const findings = classify(tabData.hosts || [], pageHost, db);

  currentScan = {
    site: pageHost,
    findings: findings.map((f) => ({
      host: f.host,
      name: f.name,
      category: f.category
    }))
  };

  const hasKey = await updateKeyBadge();
  if (runId !== activeRunId) {
    return;
  }

  // Render measured facts immediately (AI never blocks initial display)
  if (hasKey) {
    renderResults(pageHost, findings, { thinking: true });
  } else {
    renderResults(pageHost, findings, templateSummary(findings.length));
  }

  $("chatBox").classList.remove("hidden");

  if (!hasKey) {
    return;
  }

  const classifyStatus = await aiClassify(findings);
  if (runId !== activeRunId) {
    return;
  }

  currentScan = {
    site: pageHost,
    findings: findings.map((f) => ({
      host: f.host,
      name: f.name,
      category: f.category
    }))
  };

  const summary = await aiSummary(pageHost, findings);
  if (runId !== activeRunId) {
    return;
  }

  if (!summary.ai || classifyStatus.failed) {
    summary.note = "AI summary unavailable right now (network or API issue). Showing template summary instead.";
  }

  renderResults(pageHost, findings, summary);
}

async function handleAsk() {
  const input = $("chatInput");
  const askBtn = $("askBtn");
  const question = input.value.trim();

  if (!question || !currentScan) {
    return;
  }

  input.value = "";
  appendChatMessage("user", question);
  askBtn.disabled = true;

  try {
    const systemPrompt =
      "You are PrivacyTrack. Answer using only the scan results provided. Under 80 words, plain language, hedged. Never claim certainty about what data is collected. If the scan can't answer, say so.";
    const userPrompt = `Scan: ${JSON.stringify(currentScan)}\n\nQuestion: ${question}`;

    const reply = await askGemini(FAST, systemPrompt, userPrompt);
    if (!reply) {
      appendChatMessage("note", "AI is unavailable. Add your free Gemini API key via the settings button.");
    } else {
      appendChatMessage("bot", reply.trim(), true);
    }
  } finally {
    askBtn.disabled = false;
    input.focus();
  }
}

async function init() {
  const gearBtn = $("gearBtn");
  const settingsBox = $("settingsBox");
  const apiKeyInput = $("apiKeyInput");
  const saveKeyBtn = $("saveKeyBtn");
  const askBtn = $("askBtn");
  const chatInput = $("chatInput");

  const hasKey = await updateKeyBadge();
  if (!hasKey) {
    settingsBox.classList.remove("hidden");
    gearBtn.setAttribute("aria-expanded", "true");
  }

  gearBtn.addEventListener("click", () => {
    const willShow = settingsBox.classList.contains("hidden");
    settingsBox.classList.toggle("hidden", !willShow);
    gearBtn.setAttribute("aria-expanded", String(willShow));
  });

  saveKeyBtn.addEventListener("click", async () => {
    const val = apiKeyInput.value.trim();
    if (val) {
      await chrome.storage.local.set({ apiKey: val });
    } else {
      await chrome.storage.local.remove("apiKey");
    }
    apiKeyInput.value = "";
    settingsBox.classList.add("hidden");
    gearBtn.setAttribute("aria-expanded", "false");
    await updateKeyBadge();
    await main();
  });

  askBtn.addEventListener("click", handleAsk);
  chatInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAsk();
    }
  });

  await main();
}

document.addEventListener("DOMContentLoaded", init);
