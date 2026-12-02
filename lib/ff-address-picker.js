// Fact-find security postcode picker. Credentials stay on /api/address-lookup.
// The results list is a body-level overlay so a card cannot clip it.
export const FINDER_MARKUP = '<button type="button" id="findAddress" class="btn btn-teal" aria-haspopup="listbox" aria-expanded="false">Find address</button><label class="l address-choices-label" for="addressChoices" hidden>Choose your address</label><select id="addressChoices" hidden disabled><option value="">Enter a postcode, then choose Find address</option></select><p id="addressMessage" class="address-message" role="status" aria-live="polite"></p>';

const DEFAULT_PLACEHOLDER = "Building number and street, or edit the line above";
const BUTTON_LABEL = "Find address";

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

function fieldError(input) {
  const doc = input && input.ownerDocument;
  if (!doc || typeof doc.getElementById !== "function" || !input.id) return null;
  return doc.getElementById("e_" + input.id);
}

function clearFieldError(input) {
  if (!input) return;
  input.classList.remove("bad");
  const error = fieldError(input);
  if (error) error.textContent = "";
}

function canPortal(node) {
  const doc = node && node.ownerDocument;
  return !!(doc && doc.body && typeof doc.createElement === "function" && typeof node.getBoundingClientRect === "function");
}

let popover = null;
let popoverDoc = null;
let onDocPointer = null;
let onDocKey = null;
let onMove = null;

function closePopout() {
  if (!popover) return;
  popover.hidden = true;
  popover.innerHTML = "";
  const anchor = popover._anchor;
  if (anchor && typeof anchor.setAttribute === "function") anchor.setAttribute("aria-expanded", "false");
  popover._anchor = null;
  popover._onSelect = null;
  const doc = popoverDoc;
  if (doc && onDocPointer) doc.removeEventListener("pointerdown", onDocPointer, true);
  if (doc && onDocKey) doc.removeEventListener("keydown", onDocKey, true);
  if (onMove) {
    doc.defaultView?.removeEventListener("scroll", onMove, true);
    doc.defaultView?.removeEventListener("resize", onMove);
  }
  onDocPointer = null;
  onDocKey = null;
  onMove = null;
}

function placePopout(anchor) {
  if (!popover || !anchor || typeof anchor.getBoundingClientRect !== "function") return;
  const rect = anchor.getBoundingClientRect();
  const view = anchor.ownerDocument.defaultView;
  const width = view.innerWidth || 1024;
  const height = view.innerHeight || 800;
  const mobile = width <= 640;
  popover.classList.toggle("is-sheet", mobile);
  popover.style.position = "fixed";
  popover.style.zIndex = "200";
  popover.style.maxHeight = "60vh";
  if (mobile) {
    popover.style.left = "8px";
    popover.style.right = "8px";
    popover.style.width = "auto";
    popover.style.bottom = "auto";
    const top = Math.min(Math.max(rect.bottom + 6, 8), Math.round(height * 0.32));
    popover.style.top = top + "px";
    return;
  }
  const box = Math.max(rect.width, 280);
  const left = Math.min(Math.max(8, rect.left), Math.max(8, width - box - 8));
  popover.style.left = left + "px";
  popover.style.width = box + "px";
  popover.style.right = "auto";
  const below = height - rect.bottom;
  if (below < 200 && rect.top > below) {
    popover.style.top = "auto";
    popover.style.bottom = (height - rect.top + 6) + "px";
  } else {
    popover.style.bottom = "auto";
    popover.style.top = (rect.bottom + 6) + "px";
  }
}

function paintPopout(filter) {
  const list = popover.querySelector(".address-popout-list");
  const items = popover._items || [];
  const q = String(filter || "").trim().toLowerCase();
  const shown = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !q || String(item.label).toLowerCase().includes(q));
  popover._shown = shown;
  popover._active = shown.length ? Math.min(popover._active || 0, shown.length - 1) : -1;
  if (!shown.length) {
    list.innerHTML = '<p class="address-popout-empty">No matching address. You can type the line in the field below.</p>';
    return;
  }
  list.innerHTML = shown.map(({ item }, i) => {
    const selected = i === popover._active ? ' aria-selected="true"' : "";
    return `<button type="button" role="option" data-i="${i}"${selected}>${escapeHtml(item.label)}</button>`;
  }).join("");
  list.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
}

function chooseActive() {
  const shown = popover && popover._shown;
  if (!shown || popover._active < 0) return;
  const hit = shown[popover._active];
  if (!hit) return;
  const fn = popover._onSelect;
  closePopout();
  if (typeof fn === "function") fn(hit.item, hit.index);
}

export function openPopout(anchor, items, onSelect, placeholder) {
  if (!canPortal(anchor)) return null;
  const doc = anchor.ownerDocument;
  if (!popover || popoverDoc !== doc) {
    popover = doc.createElement("div");
    popover.className = "address-popout";
    popover.hidden = true;
    doc.body.appendChild(popover);
    popoverDoc = doc;
  }
  closePopout();
  popover._anchor = anchor;
  popover._items = (items || []).map((item, index) => (
    typeof item === "string" ? { label: item, value: item, index } : { label: item.label, value: item.value, index }
  ));
  popover._onSelect = onSelect;
  popover._active = 0;
  popover.innerHTML = `<input class="address-popout-filter" type="text" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${escapeHtml(placeholder || "Type a house number or name")}" aria-label="Filter the list"><div class="address-popout-list" role="listbox" tabindex="-1"></div>`;
  popover.hidden = false;
  if (typeof anchor.setAttribute === "function") anchor.setAttribute("aria-expanded", "true");
  placePopout(anchor);
  paintPopout("");
  const filter = popover.querySelector(".address-popout-filter");
  const list = popover.querySelector(".address-popout-list");
  filter.addEventListener("input", () => { popover._active = 0; paintPopout(filter.value); });
  filter.addEventListener("keydown", (event) => {
    const shown = popover._shown || [];
    if (event.key === "ArrowDown") {
      event.preventDefault();
      popover._active = Math.min(shown.length - 1, (popover._active < 0 ? 0 : popover._active + 1));
      paintPopout(filter.value);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      popover._active = Math.max(0, popover._active - 1);
      paintPopout(filter.value);
    } else if (event.key === "Enter") {
      event.preventDefault();
      chooseActive();
    } else if (event.key === "Escape") {
      event.preventDefault();
      closePopout();
    }
  });
  list.addEventListener("click", (event) => {
    const button = event.target.closest ? event.target.closest("button") : null;
    if (!button) return;
    popover._active = Number(button.dataset.i);
    chooseActive();
  });
  onMove = () => placePopout(anchor);
  doc.defaultView.addEventListener("scroll", onMove, true);
  doc.defaultView.addEventListener("resize", onMove);
  onDocPointer = (event) => {
    if (popover.contains(event.target) || anchor.contains?.(event.target)) return;
    closePopout();
  };
  onDocKey = (event) => {
    if (event.key === "Escape") closePopout();
  };
  doc.addEventListener("pointerdown", onDocPointer, true);
  doc.addEventListener("keydown", onDocKey, true);
  if (typeof filter.focus === "function") filter.focus();
  return { close: closePopout };
}

export function addressIsConfirmed({ postcode, address, editing } = {}) {
  return !editing && String(postcode || "").trim().length > 0 && String(address || "").trim().length > 0;
}

export function bindSecurityAddressPicker({ postcodeInput, addressInput, button, choices, message, fetchImpl } = {}) {
  let rows = [];
  let version = 0;
  const fetchFn = fetchImpl || ((...args) => globalThis.fetch(...args));

  function setMessage(text, tone) {
    message.textContent = text || "";
    message.classList.remove("is-guide", "is-error");
    if (tone === "error") message.classList.add("is-error");
    else if (tone === "guide") message.classList.add("is-guide");
  }

  function restoreButton() {
    button.disabled = false;
    if (typeof button.removeAttribute === "function") button.removeAttribute("aria-busy");
    button.textContent = button.dataset.label || BUTTON_LABEL;
  }

  function labelOf() {
    const doc = choices.ownerDocument;
    if (doc && typeof doc.querySelector === "function") return doc.querySelector('label[for="addressChoices"]');
    return null;
  }

  function revealChoices() {
    if (typeof choices.removeAttribute === "function") choices.removeAttribute("hidden");
    const label = labelOf();
    if (label && typeof label.removeAttribute === "function") label.removeAttribute("hidden");
  }

  function concealChoices() {
    if (typeof choices.setAttribute === "function") choices.setAttribute("hidden", "");
    const label = labelOf();
    if (label && typeof label.setAttribute === "function") label.setAttribute("hidden", "");
  }

  function resetChoices() {
    version += 1;
    rows = [];
    closePopout();
    choices.disabled = true;
    choices.size = 1;
    choices.innerHTML = '<option value="">Find addresses for this postcode</option>';
    concealChoices();
    setMessage("");
    if (addressInput) addressInput.placeholder = DEFAULT_PLACEHOLDER;
    restoreButton();
  }

  function applyAddress(address) {
    if (!addressInput || !address) return;
    addressInput.value = address;
    if (typeof addressInput.setAttribute === "function") {
      addressInput.setAttribute("autocomplete", "new-password");
    }
    clearFieldError(addressInput);
    clearFieldError(postcodeInput);
    addressInput.dispatchEvent(new Event("input", { bubbles: true }));
    addressInput.dispatchEvent(new Event("change", { bubbles: true }));
    addressInput.value = address;
  }

  function showRows(addresses) {
    choices.innerHTML = '<option value="">Select your address</option>' + addresses.map((row, index) => `<option value="${index}">${escapeHtml(row.address)}</option>`).join("");
    choices.disabled = false;
    choices.size = Math.min(8, addresses.length + 1);
    revealChoices();
    if (typeof choices.setAttribute === "function") choices.setAttribute("aria-expanded", "true");
  }

  async function find() {
    const pc = String(postcodeInput.value || "").trim().toUpperCase();
    const current = ++version;
    button.disabled = true;
    if (typeof button.setAttribute === "function") button.setAttribute("aria-busy", "true");
    button.dataset.label = BUTTON_LABEL;
    button.textContent = "Finding addresses…";
    choices.disabled = true;
    choices.size = 1;
    closePopout();
    setMessage("Finding addresses…", "guide");
    try {
      const response = await fetchFn("/api/address-lookup?postcode=" + encodeURIComponent(pc));
      let result = {};
      try { result = await response.json(); } catch { result = {}; }
      if (current !== version) return;
      const addresses = Array.isArray(result.addresses) ? result.addresses.filter((row) => row && row.address) : [];
      if (response.ok && addresses.length) {
        rows = addresses;
        showRows(addresses);
        clearFieldError(postcodeInput);
        if (addressInput) addressInput.placeholder = DEFAULT_PLACEHOLDER;
        setMessage("Choose from the list, or enter your address manually below.", "guide");
        return;
      }
      rows = [];
      const reason = result.reason || (response.ok ? "no_addresses" : "provider_unavailable");
      const unavailable = !response.ok && reason !== "invalid_postcode" && reason !== "no_addresses";
      choices.innerHTML = unavailable
        ? '<option value="">Address list unavailable — enter it manually</option>'
        : '<option value="">No addresses found — enter it manually</option>';
      choices.disabled = true;
      choices.size = 1;
      if (reason === "invalid_postcode") {
        concealChoices();
        const text = result.error || "Enter a full UK postcode.";
        setMessage(text, "error");
        postcodeInput.classList.add("bad");
        const error = fieldError(postcodeInput);
        if (error) error.textContent = text;
        return;
      }
      revealChoices();
      const locality = String(result.locality || "").trim();
      const shown = String(result.postcode || pc).trim();
      const guidance = result.error || (locality
        ? `${shown} is in ${locality}. Please enter the building number and street manually.`
        : "Address search is unavailable. Please enter your address manually.");
      setMessage(guidance, "guide");
      clearFieldError(postcodeInput);
      if (addressInput) {
        addressInput.placeholder = locality ? `Building number and street, ${locality}` : "Enter the building number and street manually";
        if (!addressInput.value && typeof addressInput.focus === "function") addressInput.focus();
      }
    } catch {
      if (current !== version) return;
      rows = [];
      choices.disabled = true;
      choices.size = 1;
      choices.innerHTML = '<option value="">Address list unavailable — enter it manually</option>';
      revealChoices();
      setMessage("Address search is unavailable. Please enter your address manually.", "error");
    } finally {
      if (current === version) restoreButton();
    }
  }

  postcodeInput.addEventListener("input", resetChoices);
  postcodeInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter") return;
    if (typeof event.preventDefault === "function") event.preventDefault();
    if (!button.disabled) find();
  });
  button.addEventListener("click", () => { find(); });
  choices.addEventListener("change", () => {
    const selected = rows[choices.value];
    if (!selected) return;
    applyAddress(selected.address);
    setMessage("Address added. You can still edit it below.", "guide");
    closePopout();
  });

  return { find, resetChoices, applyAddress };
}
