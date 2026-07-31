/**
 * Cartsy - Garage content script (Phase 1)
 *
 * Describes how to find things on a Garage (garageclothing.com) product
 * detail page, then hands that off to CartsyShared.init() (see shared.js).
 */

(function () {
  "use strict";

  if (window.__cartsyInjected) return;
  window.__cartsyInjected = true;

  /**
   * Garage renders a second, hidden ".PDP_btn_AddToBag" for its sticky
   * mobile header before the real one in DOM order, so a plain
   * querySelector grabs the wrong (invisible, mis-positioned) button.
   * Scope to the actual buy-box container to get the visible one.
   */
  function findAddToBagButton() {
    return (
      document.querySelector(".PDP_div_action_container .PDP_btn_AddToBag") ||
      document.querySelector(".PDP_btn_AddToBag")
    );
  }

  function isProductPage() {
    return Boolean(document.querySelector("h1")) && Boolean(findAddToBagButton());
  }

  function getProductName() {
    const el = document.querySelector("h1");
    return el ? el.textContent.trim() : null;
  }

  function getPrice() {
    const el = document.querySelector(".PDP_p_SalePrice");
    return el ? el.textContent.trim() : null;
  }

  /**
   * The main product photo's alt text is "Garage  <product name> in
   * <color>" (note: two spaces after "Garage"). The header logo and social
   * links also start with "Garage ", so matching on the product name
   * itself - rather than just the "Garage" prefix - is what tells them apart.
   * Thumbnails further down the gallery repeat the same alt text prefixed
   * with "Alternative view # N of ...", so we exclude those too.
   */
  function getImageUrl(productName) {
    if (!productName) return null;
    const images = Array.from(document.querySelectorAll("img"));
    const main = images.find(
      (img) => (img.alt || "").includes(productName) && !/Alternative view/i.test(img.alt || "")
    );
    return main ? main.src : null;
  }

  /**
   * Color swatches mark the selected one clearly: its aria-label ends with
   * ", label.swatch.selected". Size buttons don't have anything that
   * explicit - Garage's site framework generates a new CSS class hash for
   * whichever size is selected, but that hash isn't predictable ahead of
   * time. As a workaround, we compare all size buttons' class names: the
   * selected one is the odd-one-out whose class differs from the rest.
   */
  function getSelectedVariant() {
    const selectedColorButton = document.querySelector('.PDP_btn_Color[aria-label*="selected"]');
    const color = selectedColorButton ? selectedColorButton.getAttribute("title") : null;

    const sizeButtons = Array.from(document.querySelectorAll(".PDP_btn_Size"));
    const classCounts = new Map();
    for (const button of sizeButtons) {
      classCounts.set(button.className, (classCounts.get(button.className) || 0) + 1);
    }

    let size = null;
    if (classCounts.size > 1) {
      const majorityClass = [...classCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      const oddOneOut = sizeButtons.find((button) => button.className !== majorityClass);
      size = oddOneOut ? oddOneOut.textContent.trim() : null;
    }

    return { size, color };
  }

  function extractProductData() {
    const variant = getSelectedVariant();
    const name = getProductName();

    return {
      name,
      price: getPrice(),
      imageUrl: getImageUrl(name),
      url: window.location.href,
      size: variant.size,
      color: variant.color,
    };
  }

  window.CartsyShared.init({
    isProductPage,
    findAnchor: findAddToBagButton,
    extractProductData,
    siteName: "Garage",
  });
})();
