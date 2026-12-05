# PrivacyTrack

PrivacyTrack is a Manifest V3 Chrome extension for hackathon demos that shows which third-party domains a website contacts while you browse.

**Core principle:** Measured facts come strictly from browser network observation and the local `trackers.json` database. AI is used only to explain those facts in plain language and suggest categories for unclassified domains, with every AI output visibly labelled. Observing a network request does **not** prove what data a provider receives or how it is used.

---

## Install (Load Unpacked)

1. Open Chrome and navigate to `chrome://extensions`.
2. Toggle **Developer mode** on in the top-right corner.
3. Click **Load unpacked** and select the `privacylens/` folder.
4. Pin **PrivacyTrack** from the Chrome extensions toolbar menu for quick access.

---

## Adding Your Free Gemini API Key (Optional)

PrivacyTrack works completely offline/without an API key using local classification, the SVG connection graph, rule-based privacy tips, and a template summary. To enable AI-generated summaries, AI-suggested categories for unknown domains, and the **Ask PrivacyTrack** chat using a free-tier Gemini API key:

1. Create a free Gemini API key in Google AI Studio.
2. Click the **PrivacyTrack** icon to open the popup.
3. Click the gear icon (or use the settings box if shown automatically on first open).
4. Paste your Gemini API key (`AIza...`) and click **Save**.
5. Check the `FAST` and `SMART` model constants at the top of `popup.js` (`gemini-3.1-flash-lite` and `gemini-4-hydrogen`) against your Gemini API tier if needed.

> **Security Warning (Demo Use Only):**
> - Your API key is stored in `chrome.storage.local` inside your browser for local hackathon demo use only.
> - **Never** share, zip, commit, or publish your extension profile or local storage after entering an API key.
> - Use a free-tier key with strict quota/spending limits before testing.
> - A production deployment must route API requests through a **backend proxy** rather than calling Gemini directly from the browser.

To clear a saved key, open settings, leave the input blank, and click **Save**.

---

## How to Test

1. **Verify background capture:**
   - On `chrome://extensions`, click **Service worker** under PrivacyTrack to open DevTools.
   - Visit a news website in a tab, then run in the service worker console:
     ```js
     chrome.storage.session.get("tabs", console.log);
     ```
   - Confirm each tab entry stores only `{ pageHost, hosts: [...] }` with hostnames only (no URLs, paths, or query strings).
2. **Test a third-party-heavy site (e.g. a news site):**
   - Open PrivacyTrack. Within ~1 second you should see the third-party count, the **Observed connections** SVG graph, grouped domains, recommendations, and either the template summary (no key) or **Thinking…** followed by the AI summary.
3. **Test a minimal site (e.g. Wikipedia):**
   - Open `https://en.wikipedia.org` and open PrivacyTrack. You should see zero or very few third-party domains and an honest empty-state message when none are observed.
4. **Test two-part TLDs (e.g. `bbc.co.uk`):**
   - Verify subdomains like `static.bbc.co.uk` are treated as first-party and excluded from third-party counts.
5. **Test offline / missing / invalid key fallback:**
   - Remove the key or enter an invalid key; confirm the extension never crashes and falls back to the template summary.
6. **Test restricted pages:**
   - Open `chrome://extensions` or the Chrome Web Store and open PrivacyTrack; confirm a friendly notice is shown.

---

## How It Works

1. **`webRequest` observation (`background.js`):** Listens in observe-only mode to `chrome.webRequest.onBeforeRequest` across `<all_urls>`. On `main_frame` navigations it resets the tab's record; on sub-requests it appends unique hostnames only.
2. **Session persistence (`chrome.storage.session`):** Because MV3 service workers go idle, state is persisted to `chrome.storage.session` and rehydrated via a `ready` promise before handling events.
3. **Popup & local classification (`popup.js`, `trackers.json`):** The popup queries the active tab, filters out first-party domains using `baseDomain()` (with two-part public suffix handling), and matches remaining hosts against `trackers.json`. Unknown domains are labelled `Unclassified`.
4. **Visualisation & tips:** Renders measured facts immediately—count, inline SVG category graph, scrollable domain list, and rule-based tips—so AI never blocks the UI.
5. **Optional Gemini API enrichment:** Sends only hostnames/categories (never full URLs or page content) to `generativelanguage.googleapis.com` to suggest categories for up to 15 unknown domains (cached locally in `aiCache`), write a hedged summary/risk level, and power the **Ask PrivacyTrack** Q&A box.

---

## Known Limitations

- **Cannot see request contents:** PrivacyTrack records only destination hostnames; it never inspects URLs, query parameters, headers, payloads, or responses.
- **Cannot prove tracking:** Contacting a third-party domain does not prove personal data was sent or how it was processed.
- **Cannot see server-to-server sharing:** Data exchanged between a website's backend and third parties is invisible to the browser.
- **CNAME-cloaked trackers look first-party:** Subdomains of the visited site that alias to third-party servers via DNS CNAME records share the same base domain and appear first-party.
- **No cookie analysis:** PrivacyTrack does not read `document.cookie` or `chrome.cookies`.
- **Observe-only:** Requests are never blocked or modified.

---

## Future Work

- Optional tracker blocking via `declarativeNetRequest`.
- Cookie and storage-access analysis.
- Automated comparison between observed third parties and a site's privacy policy.
- Backend API proxy to keep AI credentials off client browsers.
- Integration with larger open datasets such as DuckDuckGo Tracker Radar.
