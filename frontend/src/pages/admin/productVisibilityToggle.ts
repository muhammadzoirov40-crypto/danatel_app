import { api } from "../../api/client";

const BUTTON_CLASS = "admin-product-visibility-toggle";
const ERROR_CLASS = "admin-product-visibility-error";

function activeBadge(card: Element): HTMLElement | null {
  return card.querySelector<HTMLElement>(".admin-product-badge.active, .admin-product-badge.off");
}

function isActive(card: Element): boolean {
  return activeBadge(card)?.classList.contains("active") ?? true;
}

function setState(card: Element, button: HTMLButtonElement, active: boolean) {
  const badge = activeBadge(card);
  if (badge) {
    badge.classList.toggle("active", active);
    badge.classList.toggle("off", !active);
    badge.textContent = active ? "Фаъол" : "Хомӯш";
  }
  button.classList.toggle("btn-primary", !active);
  button.classList.toggle("btn-ghost", active);
  button.setAttribute("aria-pressed", String(active));
  button.textContent = active ? "Хомӯш кардан" : "Фаъол кардан";
}

function attach(card: Element) {
  if (!(card instanceof HTMLElement) || card.querySelector(`.${BUTTON_CLASS}`)) return;
  const productId = Number(card.dataset.productId);
  const actions = card.querySelector<HTMLElement>(".admin-product-actions");
  if (!Number.isInteger(productId) || !actions) return;

  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn-ghost flex-1 " + BUTTON_CLASS;
  button.setAttribute("aria-pressed", String(isActive(card)));
  button.setAttribute("aria-label", "Ҳолати маҳсулотро иваз кардан");
  setState(card, button, isActive(card));

  button.addEventListener("click", async (event) => {
    event.stopPropagation();
    if (button.disabled) return;
    const next = !isActive(card);
    button.disabled = true;
    button.textContent = "Сабт шуда истодааст…";
    card.querySelector(`.${ERROR_CLASS}`)?.remove();
    try {
      await api.updateProduct(productId, { is_active: next });
      setState(card, button, next);
      window.dispatchEvent(new CustomEvent("admin-product-visibility-changed", { detail: { productId, active: next } }));
    } catch (exception) {
      const error = document.createElement("div");
      error.className = "text-xs text-rose-700 mt-2 " + ERROR_CLASS;
      error.setAttribute("role", "alert");
      error.textContent = (exception as Error).message || "Ҳолати маҳсулот сабт нашуд";
      card.appendChild(error);
      setState(card, button, isActive(card));
    } finally {
      button.disabled = false;
    }
  });
  actions.prepend(button);
}

function scan() {
  document.querySelectorAll<HTMLElement>(".admin-product-card[data-product-id]").forEach(attach);
}

function start() {
  scan();
  const observer = new MutationObserver(scan);
  observer.observe(document.body, { childList: true, subtree: true });
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
else start();
