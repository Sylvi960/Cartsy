/**
 * Cartsy - dashboard page script
 *
 * Reads saved items (and folders) via CartsyShared (see
 * content-scripts/shared.js, loaded before this file in dashboard.html)
 * and renders them as a grid of cards, with a row of folder chips above
 * for sorting items into categories. Everything is built with
 * createElement/textContent (rather than innerHTML) since the data here
 * is scraped from arbitrary web pages and shouldn't be trusted as HTML.
 */

const itemsGrid = document.getElementById("items-grid");
const emptyState = document.getElementById("empty-state");
const itemCount = document.getElementById("item-count");
const foldersList = document.getElementById("folders-list");
const addFolderButton = document.getElementById("add-folder-button");

const DEFAULT_EMPTY_MESSAGE = emptyState.textContent;
const FOLDER_EMPTY_MESSAGE = "No items in this folder yet - assign one from any item's folder dropdown below its price.";

// Which folder is currently being viewed. null means "All" (every item,
// folder or no folder). This is just view state - it isn't saved, so the
// dashboard always opens back on "All".
let activeFolderId = null;

function getData(callback) {
  CartsyShared.getAllItems((items) => {
    CartsyShared.getFolders((folders) => callback(items, folders));
  });
}

function addFolder() {
  const name = prompt("Name this folder:");
  if (!name || !name.trim()) return;
  CartsyShared.addFolder(name.trim(), render);
}

function removeFolder(id) {
  if (!confirm("Delete this folder? Its items will move back to “All”, not get deleted.")) return;
  if (activeFolderId === id) activeFolderId = null;
  CartsyShared.removeFolder(id, render);
}

function createFolderChip({ id, name, count, isActive }) {
  const chip = document.createElement("button");
  chip.type = "button";
  chip.className = "folder-chip" + (isActive ? " active" : "");
  chip.addEventListener("click", () => {
    activeFolderId = id;
    render();
  });

  const label = document.createElement("span");
  label.textContent = `${name} (${count})`;
  chip.appendChild(label);

  if (id !== null) {
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.className = "folder-remove";
    removeButton.title = "Delete this folder";
    removeButton.textContent = "×";
    removeButton.addEventListener("click", (event) => {
      event.stopPropagation(); // don't also select the chip we're deleting
      removeFolder(id);
    });
    chip.appendChild(removeButton);
  }

  return chip;
}

function renderFolderBar(folders, items) {
  foldersList.innerHTML = "";
  foldersList.appendChild(createFolderChip({ id: null, name: "All", count: items.length, isActive: activeFolderId === null }));

  for (const folder of folders) {
    const count = items.filter((item) => item.folderId === folder.id).length;
    foldersList.appendChild(
      createFolderChip({ id: folder.id, name: folder.name, count, isActive: activeFolderId === folder.id })
    );
  }
}

function createFolderSelect(item, folders) {
  const select = document.createElement("select");
  select.className = "item-folder-select";

  const noneOption = document.createElement("option");
  noneOption.value = "";
  noneOption.textContent = "No folder";
  select.appendChild(noneOption);

  for (const folder of folders) {
    const option = document.createElement("option");
    option.value = folder.id;
    option.textContent = folder.name;
    if (item.folderId === folder.id) option.selected = true;
    select.appendChild(option);
  }

  select.addEventListener("change", () => CartsyShared.setItemFolder(item.id, select.value, render));
  return select;
}

function createItemCard(item, folders) {
  const card = document.createElement("div");
  card.className = "item-card";

  const removeButton = document.createElement("button");
  removeButton.className = "remove-button";
  removeButton.type = "button";
  removeButton.textContent = "×";
  removeButton.title = "Remove from Cartsy";
  removeButton.addEventListener("click", () => CartsyShared.removeItem(item.id, render));
  card.appendChild(removeButton);

  const imageWrap = document.createElement("div");
  imageWrap.className = "item-image-wrap";
  if (item.imageUrl) {
    const img = document.createElement("img");
    img.src = item.imageUrl;
    img.alt = item.name || "";
    imageWrap.appendChild(img);
  } else {
    const noImage = document.createElement("span");
    noImage.className = "no-image";
    noImage.textContent = "No image";
    imageWrap.appendChild(noImage);
  }
  card.appendChild(imageWrap);

  const body = document.createElement("div");
  body.className = "item-body";

  const site = document.createElement("span");
  site.className = "item-site";
  site.textContent = item.site || "";
  body.appendChild(site);

  const name = document.createElement("a");
  name.className = "item-name";
  name.href = item.url;
  name.target = "_blank";
  name.rel = "noopener noreferrer";
  name.textContent = item.name || "(untitled product)";
  body.appendChild(name);

  const variantText = [item.size, item.color].filter(Boolean).join(" / ");
  if (variantText) {
    const variant = document.createElement("span");
    variant.className = "item-variant";
    variant.textContent = variantText;
    body.appendChild(variant);
  }

  const price = document.createElement("span");
  price.className = "item-price";
  price.textContent = item.price || "";
  body.appendChild(price);

  body.appendChild(createFolderSelect(item, folders));

  card.appendChild(body);
  return card;
}

function render() {
  getData((rawItems, folders) => {
    const items = rawItems.slice().sort((a, b) => new Date(b.capturedAt) - new Date(a.capturedAt));

    renderFolderBar(folders, items);

    const visibleItems = activeFolderId === null ? items : items.filter((item) => item.folderId === activeFolderId);

    itemsGrid.innerHTML = "";
    visibleItems.forEach((item) => itemsGrid.appendChild(createItemCard(item, folders)));

    emptyState.hidden = visibleItems.length > 0;
    emptyState.textContent = items.length === 0 ? DEFAULT_EMPTY_MESSAGE : FOLDER_EMPTY_MESSAGE;

    itemCount.textContent =
      activeFolderId === null
        ? items.length === 1
          ? "1 item saved"
          : `${items.length} items saved`
        : visibleItems.length === 1
          ? "1 item in this folder"
          : `${visibleItems.length} items in this folder`;
  });
}

/**
 * One-time upgrade: earlier versions of Cartsy stored everything in
 * chrome.storage.local under flat "cartsyItems"/"cartsyFolders" arrays.
 * Storage now lives in chrome.storage.sync (so carts follow you across
 * signed-in Chrome browsers) under per-item keys instead. This copies any
 * old local data over on first load after updating, then clears it out so
 * it only runs once.
 */
function migrateLegacyLocalData(done) {
  chrome.storage.local.get({ cartsyItems: [], cartsyFolders: [] }, (legacy) => {
    if (legacy.cartsyItems.length === 0 && legacy.cartsyFolders.length === 0) {
      done();
      return;
    }

    const updates = { cartsyFolders: legacy.cartsyFolders };
    legacy.cartsyItems.forEach((item) => {
      updates[`cartsyItem_${item.id}`] = item;
    });

    chrome.storage.sync.set(updates, () => {
      chrome.storage.local.remove(["cartsyItems", "cartsyFolders"], done);
    });
  });
}

addFolderButton.addEventListener("click", addFolder);

// Keep the dashboard in sync if items/folders change from another tab (or
// another synced Chrome browser) while this page is open.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "sync") render();
});

migrateLegacyLocalData(render);
