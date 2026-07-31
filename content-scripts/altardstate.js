/**
 * Cartsy - Altar'd State content script (Phase 1)
 *
 * Describes how to find things on an Altar'd State product detail page,
 * then hands that off to CartsyShared.init() (see shared.js).
 */

(function () {
  "use strict";

  if (window.__cartsyInjected) return;
  window.__cartsyInjected = true;

  function findAddToCartButton() {
    return document.querySelector("button.add-to-cart");
  }

  function isProductPage() {
    return Boolean(document.querySelector("h1")) && Boolean(findAddToCartButton());
  }

  function getProductName() {
    const el = document.querySelector("h1");
    return el ? el.textContent.trim() : null;
  }

  function getPrice() {
    const el = document.querySelector(".price.offer-price");
    return el ? el.textContent.trim() : null;
  }

  function getImageUrl() {
    const img = document.querySelector(".primary-images img");
    return img ? img.src : null;
  }

  /**
   * Size and color swatches are both `.selectable` buttons, distinguished
   * by a `data-gtm-product-variant` attribute ("size" or "color"). The
   * one currently picked gets a `.selected` class added to it, and its
   * aria-label holds the human-readable value (e.g. "Size MEDIUM",
   * "BROWN-MULTI").
   */
  function getSelectedVariant() {
    const selectedSize = document.querySelector('.selectable.selected[data-gtm-product-variant="size"]');
    const selectedColor = document.querySelector('.selectable.selected[data-gtm-product-variant="color"]');

    return {
      size: selectedSize ? (selectedSize.getAttribute("aria-label") || "").replace(/^Size\s*/i, "").trim() || null : null,
      color: selectedColor ? selectedColor.getAttribute("aria-label") : null,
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
    siteName: "Altar'd State",
  });
})();
