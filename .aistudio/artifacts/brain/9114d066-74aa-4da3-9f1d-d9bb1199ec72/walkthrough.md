# Security Summary

**Reviewed Files**: 5 (`privacytrack/manifest.json`, `privacytrack/popup.html`, `privacytrack/popup.js`, `privacytrack/background.js`, `src/App.tsx`)
**Issues Resolved**: 3

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Local/Private Network URL & Redirect Access | `privacytrack/popup.js` | 712–914 | User-entered URLs or server redirects could reach loopback, private LAN, or metadata IP addresses via extension host permissions. | High | Fixed | Added `isBlockedHost()` blocking loopback, private, link-local/metadata, and `.local`/`.internal` hosts, blocked URL credentials, and switched `fetch` to manual redirect validation (max 3 public hops). |
| Unbounded Response Body | `privacytrack/popup.js` | 833–950 | `response.text()` read arbitrary-size remote HTML responses into memory without a byte cap. | Medium | Fixed | Added a 2 MB `content-length` check and streaming `readBoundedText()` reader that cancels oversized streams. |
| Privacy Leakage on Link Fetch | `privacytrack/popup.js` | 875–881 | Default referrer behavior on manual fetches could include extension context headers. | Low | Fixed | Set `credentials: "omit"` and `referrerPolicy: "no-referrer"` on all static link inspection fetches. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Inert HTML Parsing & XSS Prevention | `privacytrack/popup.js` | Parses fetched HTML using `DOMParser` (inert document, no script execution or subresource loading), extracts only validated `http:`/`https:` hostnames, and HTML-escapes all dynamic values with `esc()` before rendering. |
| Extension Content Security Policy | `privacytrack/popup.html`, `privacytrack/manifest.json` | MV3 extension uses external scripts only with zero inline `<script>` tags, zero inline event handlers, and no `eval`. |
| Credential Storage & API Hygiene | `privacytrack/popup.js` | Reads the user's Gemini API key from `chrome.storage.local` without logging or displaying it, and sends only hostnames and categories to Gemini. |
| Dependency Audit | `bun.lock` | `bun audit` completed with 0 vulnerabilities across 261 packages. |

## PoC Verification

### Local Network / Metadata Redirect Guard

#### Summary
| Field | Value |
|---|---|
| Issue Type | Local/Private Network Fetch & Unsafe Redirect |
| Impact | High |
| Affected File | `privacytrack/popup.js:712` |
| Test Scenario | `http://169.254.169.254/latest/meta-data/`, `http://127.0.0.1:8080/admin`, and `302` redirect to `http://169.254.169.254/latest/meta-data/` |

#### How It Was Fixed
Added `isBlockedHost()` inside `normalizeInputUrl()` and replaced automatic redirect following with `fetchHtmlSafely()` using `redirect: "manual"`, validating every redirect hop against `normalizeInputUrl()`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Input arrives at `scanUrlWithoutLoading(rawUrl)` | Passed to `normalizeInputUrl()` |
| 2 | `isBlockedHost()` checks IPv4/IPv6 ranges and local suffixes at `privacytrack/popup.js:712` | Direct local/metadata URLs rejected before `fetch()` |
| 3 | Redirect response inspected at `privacytrack/popup.js:886` | Redirect to `169.254.169.254` blocked before second `fetch()` |

#### Conclusion
**Fix Verified** - Neither direct user input nor external HTTP redirects can reach loopback, private LAN, or metadata addresses.
