/**
 * Cartsy - Sephora content script (Phase 1)
 *
 * Describes how to find things on a Sephora product detail page, then
 * hands that off to CartsyShared.init() (see shared.js).
 */

(function () {
  "use strict";

  if (window.__cartsyInjected) return;
  window.__cartsyInjected = true;

  function findAddToBasketButton() {
    return document.querySelector('[data-at="add_to_basket_btn"]');
  }

  function isProductPage() {
    return Boolean(document.querySelector('[data-at="product_name"]')) && Boolean(findAddToBasketButton());
  }

  function getProductName() {
    const brand = document.querySelector('[data-at="brand_name"]');
    const name = document.querySelector('[data-at="product_name"]');
    if (!name) return null;
    return [brand ? brand.textContent.trim() : null, name.textContent.trim()].filter(Boolean).join(" ");
  }

  /**
   * Sephora shows a specific "sale price" for whichever size/shade is
   * currently selected, but also renders a "list price" (sometimes a
   * range like "$20.00 - $30.00" covering every size) elsewhere on the
   * page for recommendation carousels. We scope the search to a container
   * near the Add to Basket button and prefer the sale price so we log the
   * price for the exact variant selected, not a range.
   */
  function getPrice() {
    const addToBasketButton = findAddToBasketButton();
    if (!addToBasketButton) return null;

    let container = addToBasketButton;
    for (let i = 0; i < 8 && container.parentElement; i++) {
      container = container.parentElement;
    }

    const salePrice = container.querySelector('[data-at="product_sale_price"]');
    if (salePrice && salePrice.textContent.trim()) return salePrice.textContent.trim();

    const listPrice = container.querySelector('[data-at="product_list_price"]');
    return listPrice ? listPrice.textContent.trim() : null;
  }

  function getImageUrl() {
    const container = document.querySelector('[data-comp*="ProductImage"]');
    const img = container ? container.querySelector("img") || container : null;
    return img && img.tagName === "IMG" ? img.src : null;
  }

  /**
   * The currently selected size/shade is shown in a label like
   * "Size: 5oz/142g". Sephora renders it twice (once for mobile, once for
   * desktop layouts) inside the same element, so we read just the first
   * inner <span> instead of the element's full (duplicated) text.
   */
  function getSelectedVariant() {
    const label = document.querySelector('[data-at="sku_name_label"] span');
    const size = label ? label.textContent.trim().replace(/^Size:\s*/i, "") : null;
    return { size: size || null, color: null };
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
    findAnchor: findAddToBasketButton,
    extractProductData,
    siteName: "Sephora",
  });
})();
