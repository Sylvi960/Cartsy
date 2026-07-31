/**
 * Cartsy - generic (fallback) content script
 *
 * Runs on every site that doesn't have a hand-tuned content script (see
 * manifest.json's "exclude_matches" for the dedicated ones: Amazon,
 * Target, Sephora, Ulta, Altar'd State, Garage). Instead of custom CSS
 * selectors for one store, this reads the structured product data most
 * e-commerce platforms already publish for search engines:
 *
 *  - JSON-LD "Product" schema (a <script type="application/ld+json">
 *    block containing name/image/offers.price) - used by most modern
 *    storefronts (Shopify, WooCommerce, BigCommerce, Magento, ...).
 *  - Open Graph meta tags (og:title, og:image, product:price:amount) as
 *    a fallback when there's no JSON-LD.
 *
 * Because this is a best-effort fallback rather than a page we've
 * actually inspected, it can't promise a specific "Add to Cart" button to
 * sit next to - see findAddToCartButton() and the floatingFallback option
 * in shared.js for how we handle that.
 */

(function () {
  "use strict";

  if (window.__cartsyInjected) return;
  window.__cartsyInjected = true;

  function getMetaContent(property) {
    const el = document.querySelector(`meta[property="${property}"], meta[name="${property}"]`);
    return el ? el.getAttribute("content") : null;
  }

  /**
   * Finds the first JSON-LD block describing a Product, and normalizes it
   * to a plain { name, image, offers, size, color } shape. Sites sometimes
   * publish several JSON-LD blocks (breadcrumbs, organization info, etc.),
   * and sometimes wrap them in an array or a "@graph" list, so we check
   * all the shapes we're likely to see.
   *
   * Some storefronts (Dick's Sporting Goods among them) publish a
   * "ProductGroup" instead of a plain "Product" for items with size/color
   * variants - the group itself has no price, just a `hasVariant` list of
   * individual Products that each have their own offers/size/color. We
   * pick whichever variant matches the page's `?sku=` URL parameter (the
   * one actually being viewed), or just the first one if there's no such
   * parameter.
   */
  function getProductJsonLd() {
    const scripts = document.querySelectorAll('script[type="application/ld+json"]');

    for (const script of scripts) {
      let data;
      try {
        data = JSON.parse(script.textContent);
      } catch (error) {
        continue; // malformed JSON-LD on the page - skip it, not our problem to fix
      }

      const candidates = Array.isArray(data) ? data : data["@graph"] || [data];

      for (const entry of candidates) {
        const type = entry && entry["@type"];
        if (type === "Product" || (Array.isArray(type) && type.includes("Product"))) {
          return entry;
        }
        if (type === "ProductGroup" && Array.isArray(entry.hasVariant) && entry.hasVariant.length > 0) {
          return pickVariant(entry);
        }
      }
    }

    return null;
  }

  function pickVariant(productGroup) {
    const skuParam = new URLSearchParams(window.location.search).get("sku");
    const variants = productGroup.hasVariant;
    const selected =
      (skuParam && variants.find((v) => String(v.sku) === skuParam || String(v.productID) === skuParam)) ||
      variants[0];

    return {
      name: productGroup.name || selected.name,
      image: selected.image,
      offers: selected.offers,
      size: selected.size || null,
      color: selected.color || null,
    };
  }

  function getOffer(productLd) {
    if (!productLd || !productLd.offers) return null;
    return Array.isArray(productLd.offers) ? productLd.offers[0] : productLd.offers;
  }

  const CURRENCY_SYMBOLS = { USD: "$", CAD: "$", AUD: "$", NZD: "$", GBP: "£", EUR: "€", JPY: "¥" };

  function formatPrice(amount, currency) {
    if (amount === undefined || amount === null || amount === "") return null;
    const symbol = currency && CURRENCY_SYMBOLS[currency.toUpperCase()];
    return symbol ? `${symbol}${amount}` : currency ? `${amount} ${currency}` : `${amount}`;
  }

  function isProductPage() {
    const productLd = getProductJsonLd();
    const isProductType = Boolean(productLd) || getMetaContent("og:type") === "product";
    const hasPrice = Boolean(getOffer(productLd)) || Boolean(getMetaContent("product:price:amount") || getMetaContent("og:price:amount"));
    return isProductType && hasPrice;
  }

  /**
   * There's no standard markup for a store's "Add to Cart" button, but
   * "add to cart/bag/basket" as the visible label is extremely common
   * across storefront themes, so a text match catches a good chunk of
   * sites. When it doesn't, shared.js falls back to a floating button
   * instead of not showing one at all.
   */
  function findAddToCartButton() {
    const candidates = Array.from(document.querySelectorAll("button, input[type='submit'], a"));
    return (
      candidates.find((el) => /add to (cart|bag|basket)/i.test((el.textContent || el.value || "").trim())) || null
    );
  }

  function getProductName(productLd) {
    return (
      (productLd && productLd.name) ||
      getMetaContent("og:title") ||
      (document.querySelector("h1") && document.querySelector("h1").textContent.trim()) ||
      document.title ||
      null
    );
  }

  function getPrice(productLd) {
    const offer = getOffer(productLd);
    if (offer && (offer.price || offer.lowPrice)) {
      return formatPrice(offer.price || offer.lowPrice, offer.priceCurrency);
    }

    const amount = getMetaContent("product:price:amount") || getMetaContent("og:price:amount");
    const currency = getMetaContent("product:price:currency") || getMetaContent("og:price:currency");
    return formatPrice(amount, currency);
  }

  function getImageUrl(productLd) {
    if (productLd && productLd.image) {
      return Array.isArray(productLd.image) ? productLd.image[0] : productLd.image;
    }
    return getMetaContent("og:image");
  }

  function extractProductData() {
    const productLd = getProductJsonLd();

    return {
      name: getProductName(productLd),
      price: getPrice(productLd),
      imageUrl: getImageUrl(productLd),
      url: window.location.href,
      size: (productLd && productLd.size) || null,
      color: (productLd && productLd.color) || null,
    };
  }

  window.CartsyShared.init({
    isProductPage,
    findAnchor: findAddToCartButton,
    extractProductData,
    siteName: window.location.hostname.replace(/^www\./, ""),
    floatingFallback: true,
  });
})();
