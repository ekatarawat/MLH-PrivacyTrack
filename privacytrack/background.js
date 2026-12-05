// PrivacyTrack background service worker (observe-only)
// Stores ONLY hostnames per tab; never stores URLs, query strings, headers, or bodies.

let tabs = {};
let writeQueue = Promise.resolve();

const ready = (async () => {
  try {
    const stored = await chrome.storage.session.get("tabs");
    if (stored && stored.tabs && typeof stored.tabs === "object") {
      tabs = stored.tabs;
    }
  } catch (err) {
    console.warn("PrivacyTrack: failed to rehydrate session state", err);
  }
})();

function saveTabs() {
  const snapshot = tabs;
  writeQueue = writeQueue
    .then(() => chrome.storage.session.set({ tabs: snapshot }))
    .catch((err) => {
      console.warn("PrivacyTrack: failed to save session state", err);
    });
  return writeQueue;
}

chrome.webRequest.onBeforeRequest.addListener(
  async (details) => {
    await ready;

    if (details.tabId < 0) {
      return;
    }

    let host = "";
    try {
      const parsed = new URL(details.url);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return;
      }
      host = parsed.hostname.toLowerCase();
    } catch {
      return;
    }

    if (!host) {
      return;
    }

    const tabKey = String(details.tabId);

    if (details.type === "main_frame") {
      tabs[tabKey] = {
        pageHost: host,
        hosts: [host]
      };
      await saveTabs();
      return;
    }

    if (!tabs[tabKey]) {
      return;
    }

    if (!tabs[tabKey].hosts.includes(host)) {
      tabs[tabKey].hosts.push(host);
      await saveTabs();
    }
  },
  { urls: ["<all_urls>"] }
);

chrome.tabs.onRemoved.addListener(async (tabId) => {
  await ready;
  const tabKey = String(tabId);
  if (Object.prototype.hasOwnProperty.call(tabs, tabKey)) {
    delete tabs[tabKey];
    await saveTabs();
  }
});
