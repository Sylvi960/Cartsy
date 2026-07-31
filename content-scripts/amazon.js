/**
 * Cartsy - Amazon content script (Phase 1)
 *
 * Describes how to find things on an Amazon product detail page, then
 * hands that off to CartsyShared.init() (see shared.js), which handles
 * injecting the button, the click, the toast, and re-injection.
 */

(function () {
  "use strict";

  // Avoid double-injecting if the content script somehow runs twice
  // (e.g. Amazon's SPA-like navigation re-triggering things).
  if (window.__cartsyInjected) return;
  window.__cartsyInjected = true;

  /**
   * Amazon's "Add to Cart" button. We try the most common id first and
   * fall back to a couple of alternates seen on different Amazon layouts
   * (e.g. subscribe-and-save pages, some international layouts).
   */
  function findAddToCartButton() {
    return (
      document.getElementById("add-to-cart-button") ||
      document.getElementById("buy-now-button") ||
      document.querySelector("#addToCart_feature_div input[type='submit']")
    );
  }

  /**
   * Amazon serves lots of page types (search results, cart, account, etc.)
   * from *.amazon.com. Since our manifest matches all of amazon.com, we
   * need to double check we're actually on a product detail page before
   * doing anything. The most reliable signal isn't the URL (Amazon uses
   * several URL shapes: /dp/, /gp/product/, /product-reviews/ etc.) but
   * simply whether the page has the elements a product page always has.
   */
  function isProductPage() {
    return Boolean(document.getElementById("productTitle")) && Boolean(findAddToCartButton());
  }

  /**
   * Pulls the product title. Amazon puts it in a specific element that's
   * usually full of extra whitespace/newlines, so we trim it.
   */
  function getProductName() {
    const el = document.getElementById("productTitle");
    return el ? el.textContent.trim() : null;
  }

  /**
   * Price markup on Amazon is notoriously inconsistent between page types
   * (regular price, deal price, "coupon" pricing, subscribe & save, etc.).
   * We try a list of known selectors, in priority order, and return the
   * first one that actually has text in it.
   */
  function getPrice() {
    const selectors = [
      "#corePriceDisplay_desktop_feature_div .a-price .a-offscreen",
      "#corePrice_feature_div .a-price .a-offscreen",
      "#apex_desktop .a-price .a-offscreen",
      ".priceToPay .a-offscreen",
      "#priceblock_ourprice",
      "#priceblock_dealprice",
      "#priceblock_saleprice",
      ".a-price .a-offscreen",
    ];

    for (const selector of selectors) {
      const el = document.querySelector(selector);
      if (el && el.textContent.trim()) {
        return el.textContent.trim();
      }
    }
    return null;
  }

  /**
   * Grabs the main product image. `data-old-hires` holds a high resolution
   * version when available; otherwise we fall back to whatever is in `src`.
   */
  function getImageUrl() {
    const img =
      document.getElementById("landingImage") ||
      document.querySelector("#imgTagWrapperId img") ||
      document.querySelector("#main-image-container img");

    if (!img) return null;
    return img.getAttribute("data-old-hires") || img.src || null;
  }

  /**
   * Reads whichever size/color options are currently selected, if the
   * product has them. Amazon renders these as "variation" dropdowns/swatches
   * with a ".selection" span showing the current pick. Not every product
   * has these, so both may come back null.
   */
  function getSelectedVariant() {
    const size = document.querySelector("#variation_size_name .selection");
    const color = document.querySelector("#variation_color_name .selection");

    return {
      size: size ? size.textContent.trim() : null,
      color: color ? color.textContent.trim() : null,
    };
  }

  function extractProductData() {
    const variant = getSelectedVariant();

    return {
      name: getProductName(),
      price: getPrice(),
      imageUrl: getImageUrl(),
      url: window.location.href,
      size: variant.size,
      color: variant.color,
    };
  }

  window.CartsyShared.init({
    isProductPage,
    findAnchor: findAddToCartButton,
    extractProductData,
    siteName: "Amazon",
    watchSelector: "#centerCol",
  });
})();
