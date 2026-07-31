/**
 * Cartsy - Target content script (Phase 1)
 *
 * Describes how to find things on a Target product detail page, then
 * hands that off to CartsyShared.init() (see shared.js).
 */

(function () {
  "use strict";

  if (window.__cartsyInjected) return;
  window.__cartsyInjected = true;

  /** The container that holds Target's own "Add to cart" button. */
  function findAddToCartAnchor() {
    return (
      document.querySelector('[data-test="@web/AddToCart/Fulfillment/ShippingSection"]') ||
      document.querySelector('button[aria-label^="Add to cart"]')
    );
  }

  function isProductPage() {
    return Boolean(document.querySelector('[data-test="product-title"]')) && Boolean(findAddToCartAnchor());
  }

  /**
   * Target bakes the selected size/color straight into the product title
   * (e.g. "... Crewneck Shirt - Goodfellow & Co™ Cream S"), rather than
   * keeping it in a separate element like Amazon does. We read the title
   * as-is here; getSelectedVariant() below strips the matching suffix back
   * off so the two don't end up duplicated in what we save.
   */
  function getProductName() {
    const el = document.querySelector('h1[data-test="product-title"]');
    if (!el) return null;

    let name = el.textContent.trim();
    const variant = getSelectedVariant();
    const variantSuffix = [variant.color, variant.size].filter(Boolean).join(" ");
    if (variantSuffix && name.endsWith(variantSuffix)) {
      name = name.slice(0, name.length - variantSuffix.length).trim();
    }
    return name;
  }

  function getPrice() {
    const el = document.querySelector('[data-test="product-price"]');
    return el ? el.textContent.trim() : null;
  }

  function getImageUrl() {
    const img = document.querySelector("picture img");
    return img ? img.src : null;
  }

  /**
   * Target marks the currently chosen size/color swatch with an
   * aria-label like "Color, Cream, selected" or
   * "Size, S  - Out of Stock, selected". We match on that pattern rather
   * than a CSS class, since Target's class names are auto-generated and
   * change on every deploy.
   */
  function getSelectedVariant() {
    const selectedButtons = document.querySelectorAll('button[aria-label*=", selected"]');
    const variant = { size: null, color: null };

    for (const button of selectedButtons) {
      const label = button.getAttribute("aria-label") || "";
      const match = label.match(/^(Color|Size),\s*(.+?)\s*,\s*selected$/i);
      if (!match) continue;

      const [, type, rawValue] = match;
      const value = rawValue.replace(/\s*-\s*Out of Stock$/i, "").trim();

      if (/color/i.test(type)) variant.color = value;
      if (/size/i.test(type)) variant.size = value;
    }

    return variant;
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
    findAnchor: findAddToCartAnchor,
    extractProductData,
    siteName: "Target",
    watchSelector: "main",
  });
})();
