/**
 * Cartsy - shared content script helpers
 *
 * Every site we support (Amazon, Target, Sephora, Ulta, Altar'd State,
 * Garage, ...) needs the same three things: a button injected near the
 * store's own Add to Cart button, a click handler that logs + confirms
 * the save, and a toast popup. Only *finding the right elements on the
 * page* differs from site to site.
 *
 * This file holds the common pieces. Each site's content script (see
 * amazon.js, target.js, etc.) just describes how to find things on that
 * particular site, then hands that description to `CartsyShared.init()`.
 */

(function () {
  "use strict";

  /** Creates (once) and returns the toast element used for confirmations. */
  function getToastElement() {
    let toast = document.getElementById("cartsy-toast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "cartsy-toast";
      document.body.appendChild(toast);
    }
    return toast;
  }

  /** Shows a small toast message in the corner of the screen for a couple seconds. */
  function showToast(message) {
    const toast = getToastElement();
    toast.innerHTML = message;

    // Restart the CSS transition by toggling the class on the next frame.
    toast.classList.remove("cartsy-visible");
    requestAnimationFrame(() => {
      toast.classList.add("cartsy-visible");
    });

    clearTimeout(showToast._hideTimer);
    showToast._hideTimer = setTimeout(() => {
      toast.classList.remove("cartsy-visible");
    }, 2500);
  }

  /** Minimal HTML escaping since we're inserting scraped text via innerHTML. */
  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  /**
   * Storage layer - shared by the content scripts (which save items) and
   * the dashboard page (which lists, edits, and removes them).
   *
   * We use chrome.storage.sync rather than chrome.storage.local so a
   * user's cart follows them across any Chrome browser they're signed
   * into - no accounts or backend needed. The tradeoff is that sync has
   * real quota limits (about 100KB total, ~8KB per individual key). To
   * stay well under the per-key limit, each item is stored under its own
   * key ("cartsyItem_<id>") instead of one giant array under a single
   * key - a single product's data is tiny, but a few hundred of them
   * serialized together as one array could not be.
   */
  const ITEM_KEY_PREFIX = "cartsyItem_";

  function itemStorageKey(id) {
    return ITEM_KEY_PREFIX + id;
  }

  function logIfStorageError(context) {
    if (chrome.runtime.lastError) {
      console.error(`[Cartsy] Storage error (${context}):`, chrome.runtime.lastError.message);
      return true;
    }
    return false;
  }

  /** Reads every saved item back out of storage (order not guaranteed). */
  function getAllItems(callback) {
    chrome.storage.sync.get(null, (data) => {
      const items = Object.keys(data)
        .filter((key) => key.startsWith(ITEM_KEY_PREFIX))
        .map((key) => data[key]);
      callback(items);
    });
  }

  function getFolders(callback) {
    chrome.storage.sync.get({ cartsyFolders: [] }, (data) => callback(data.cartsyFolders));
  }

  /**
   * Saves (or updates) a product. Products are keyed by page URL:
   * clicking the button again on the same page (e.g. after picking a
   * different size) updates the existing entry instead of creating a
   * duplicate, and keeps whatever folder it was already filed under.
   */
  function saveProduct(product, callback) {
    getAllItems((items) => {
      const existing = items.find((item) => item.url === product.url);
      product.id = existing ? existing.id : crypto.randomUUID();
      product.folderId = existing ? existing.folderId || null : null;

      chrome.storage.sync.set({ [itemStorageKey(product.id)]: product }, () => {
        const failed = logIfStorageError("saveProduct");
        callback(!failed);
      });
    });
  }

  function removeItem(id, callback) {
    chrome.storage.sync.remove(itemStorageKey(id), () => {
      logIfStorageError("removeItem");
      if (callback) callback();
    });
  }

  function setItemFolder(id, folderId, callback) {
    chrome.storage.sync.get(itemStorageKey(id), (data) => {
      const item = data[itemStorageKey(id)];
      if (!item) return;
      item.folderId = folderId || null;
      chrome.storage.sync.set({ [itemStorageKey(id)]: item }, () => {
        logIfStorageError("setItemFolder");
        if (callback) callback();
      });
    });
  }

  function addFolder(name, callback) {
    getFolders((folders) => {
      const updated = folders.concat([{ id: crypto.randomUUID(), name }]);
      chrome.storage.sync.set({ cartsyFolders: updated }, () => {
        logIfStorageError("addFolder");
        if (callback) callback();
      });
    });
  }

  /** Deletes a folder and un-assigns any items that were filed under it (the items themselves are kept). */
  function removeFolder(id, callback) {
    getFolders((folders) => {
      getAllItems((items) => {
        const updatedFolders = folders.filter((folder) => folder.id !== id);
        const orphaned = items.filter((item) => item.folderId === id);

        const updates = { cartsyFolders: updatedFolders };
        orphaned.forEach((item) => {
          item.folderId = null;
          updates[itemStorageKey(item.id)] = item;
        });

        chrome.storage.sync.set(updates, () => {
          logIfStorageError("removeFolder");
          if (callback) callback();
        });
      });
    });
  }

  /**
   * Sets up Cartsy on the current page.
   *
   * @param {Object} config
   * @param {() => boolean} config.isProductPage - true if this page is a
   *   product detail page worth injecting a button into.
   * @param {() => Element|null} config.findAnchor - unused by init() itself;
   *   site scripts still define it (usually the store's own Add to Cart
   *   button) since some also use it inside their own isProductPage check.
   * @param {() => Object} config.extractProductData - returns
   *   { name, price, imageUrl, url, size, color }.
   * @param {string} config.siteName - human-readable store name (e.g.
   *   "Amazon"), shown in the dashboard.
   * @param {string} [config.watchSelector] - a CSS selector for the part of
   *   the page to watch for changes (defaults to <body>). Many stores
   *   re-render their buy box when you change size/color without a full
   *   page reload, which can wipe out our injected button.
   */
  function init(config) {
    // How many times (and how long to wait between tries) we'll re-scrape
    // the page if the name/price aren't there yet. Some stores are still
    // fetching the price a moment after their Add to Cart button first
    // appears, so a click right when the button shows up can otherwise
    // catch the page mid-render.
    const MAX_EXTRACTION_ATTEMPTS = 4;
    const RETRY_DELAY_MS = 350;

    function handleAddToCartsy(event) {
      event.preventDefault();
      const button = event.currentTarget;

      function attemptExtraction(attemptsLeft) {
        const product = config.extractProductData();
        product.site = config.siteName;
        product.capturedAt = new Date().toISOString();

        // The product name is the one thing we won't save without - it's
        // what identifies the item in the dashboard. Everything else
        // (price, image, size/color) is saved as-is even if a site's page
        // didn't have it, rather than blocking the save entirely.
        if (!product.name && attemptsLeft > 0) {
          setTimeout(() => attemptExtraction(attemptsLeft - 1), RETRY_DELAY_MS);
          return;
        }

        console.log("[Cartsy] Captured product:", product);

        if (!product.name) {
          showToast("Cartsy: couldn't find this product's name on the page - check the console.");
          return;
        }

        saveProduct(product, (success) => {
          if (!success) {
            showToast("Cartsy: couldn't save this item - your synced storage may be full.");
            return;
          }

          const variantText = [product.size, product.color].filter(Boolean).join(" / ");
          showToast(
            `Saved to Cartsy: <strong>${escapeHtml(product.name)}</strong>` +
              (variantText ? ` (${escapeHtml(variantText)})` : "")
          );

          // Quick visual feedback directly on the button itself.
          button.classList.add("cartsy-saved");
          setTimeout(() => button.classList.remove("cartsy-saved"), 1200);
        });
      }

      attemptExtraction(MAX_EXTRACTION_ATTEMPTS);
    }

    function createCartsyButton() {
      const button = document.createElement("button");
      button.id = "cartsy-add-button";
      button.type = "button";
      button.textContent = "Add to Cartsy";
      button.addEventListener("click", handleAddToCartsy);
      return button;
    }

    /** Adds our button as a floating pill in the bottom-left corner, if it's not already there. */
    function injectButton() {
      if (document.getElementById("cartsy-add-button")) return; // already injected

      const button = createCartsyButton();
      button.classList.add("cartsy-floating");
      document.body.appendChild(button);
    }

    if (!config.isProductPage()) return;

    injectButton();

    // Many stores re-render their buy box (e.g. when you pick a different
    // size/color) without a full page reload, which can wipe out our
    // button. Watching that area lets us re-inject it whenever that happens.
    const watchRoot = (config.watchSelector && document.querySelector(config.watchSelector)) || document.body;
    const observer = new MutationObserver(() => injectButton());
    observer.observe(watchRoot, { childList: true, subtree: true });
  }

  window.CartsyShared = {
    init,
    showToast,
    escapeHtml,
    getAllItems,
    getFolders,
    saveProduct,
    removeItem,
    setItemFolder,
    addFolder,
    removeFolder,
  };
})();
