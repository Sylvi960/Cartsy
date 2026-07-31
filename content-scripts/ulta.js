/**
 * Cartsy - Ulta content script (Phase 1)
 *
 * Describes how to find things on an Ulta product detail page, then
 * hands that off to CartsyShared.init() (see shared.js).
 */

(function () {
  "use strict";

  if (window.__cartsyInjected) return;
  window.__cartsyInjected = true;

  function findAddToBagButton() {
    return document.querySelector('button[class*="AddToBagButton"]');
  }

  function isProductPage() {
    return Boolean(document.querySelector('[class*="ProductHero"]')) && Boolean(findAddToBagButton());
  }

  function getProductName() {
    const el = document.querySelector("h1");
    return el ? el.textContent.trim() : null;
  }

  /**
   * The crossed-out "was" price and the current price both live under
   * .ProductPricing, so we grab the first price span inside it, which is
   * always the current (sale) price on Ulta's layout.
   */
  function getPrice() {
    const el = document.querySelector(".ProductPricing .pal-c-Price__priceContainer span");
    return el ? el.textContent.trim() : null;
  }

  function getImageUrl() {
    // Note: must require the `img` tag specifically - a class *containing*
    // "ZoomController__mainImage" also matches its wrapper <div> (whose
    // class is "ZoomController__mainImageWrapper"), and that div would
    // win the match since it's the img's ancestor.
    const img = document.querySelector('[class*="ProductHero"] img, img[class*="ZoomController__mainImage"]');
    return img ? img.src : null;
  }

  /**
   * The currently selected shade/size shows up as a name + description
   * pair of <span>s inside the swatch dropdown header, e.g.
   * ["FU$$Y", "sparkling dusty pink"]. We join them into one readable
   * string. Not every product has shade options, so this can come back null.
   */
  function getSelectedVariant() {
    const nameDescription = document.querySelector(".SwatchDropDown__nameDescription");
    if (!nameDescription) return { size: null, color: null };

    const text = Array.from(nameDescription.querySelectorAll("span"))
      .map((span) => span.textContent.trim())
      .filter(Boolean)
      .join(" ");

    return { size: null, color: text || null };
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
    findAnchor: findAddToBagButton,
    extractProductData,
    siteName: "Ulta",
  });
})();
