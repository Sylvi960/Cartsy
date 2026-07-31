/**
 * Cartsy - background service worker
 *
 * The toolbar icon has no popup (see manifest.json), so clicking it fires
 * this listener instead. We open the dashboard page in its own tab, or
 * just switch to it if it's already open, so users don't end up with a
 * pile of duplicate dashboard tabs.
 */

chrome.action.onClicked.addListener(() => {
  const dashboardUrl = chrome.runtime.getURL("dashboard.html");

  chrome.tabs.query({ url: dashboardUrl }, (tabs) => {
    if (tabs.length > 0) {
      chrome.tabs.update(tabs[0].id, { active: true });
      chrome.windows.update(tabs[0].windowId, { focused: true });
    } else {
      chrome.tabs.create({ url: dashboardUrl });
    }
  });
});

/**
 * Chrome's normal declarative content scripts (manifest "content_scripts")
 * sometimes silently fail to inject - first spotted on Target and Sephora,
 * then also on Urban Outfitters, with no permission, policy, or console
 * error to explain any of them. It isn't tied to one site, so instead of
 * chasing it domain by domain, every page gets a programmatic backstop via
 * chrome.scripting here. Each content script already no-ops if it detects
 * it's already run (see the __cartsyInjected guard in every content
 * script), so this is a harmless no-op on the (most) pages where
 * declarative injection worked fine, and a safety net on the pages where
 * it didn't.
 */
const SITE_SCRIPTS = [
  { hostSuffix: "amazon.com", files: ["content-scripts/shared.js", "content-scripts/amazon.js"] },
  { hostSuffix: "target.com", files: ["content-scripts/shared.js", "content-scripts/target.js"] },
  { hostSuffix: "sephora.com", files: ["content-scripts/shared.js", "content-scripts/sephora.js"] },
  { hostSuffix: "ulta.com", files: ["content-scripts/shared.js", "content-scripts/ulta.js"] },
  { hostSuffix: "altardstate.com", files: ["content-scripts/shared.js", "content-scripts/altardstate.js"] },
  { hostSuffix: "garageclothing.com", files: ["content-scripts/shared.js", "content-scripts/garage.js"] },
];
const GENERIC_FILES = ["content-scripts/shared.js", "content-scripts/generic.js"];

function filesForHostname(hostname) {
  const site = SITE_SCRIPTS.find((s) => hostname === s.hostSuffix || hostname.endsWith("." + s.hostSuffix));
  return site ? site.files : GENERIC_FILES;
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url || !tab.url.startsWith("http")) return;
  if (tab.url.startsWith(chrome.runtime.getURL(""))) return; // skip our own dashboard

  const hostname = new URL(tab.url).hostname;
  const files = filesForHostname(hostname);

  chrome.scripting.insertCSS({ target: { tabId }, files: ["content-scripts/cartsy.css"] }).catch(() => {});
  chrome.scripting.executeScript({ target: { tabId }, files }).catch(() => {});
});
