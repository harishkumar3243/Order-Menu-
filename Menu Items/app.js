const menuContainer = document.querySelector("#menu-items");
const filtersContainer = document.querySelector("#category-filters");
const cartContainer = document.querySelector("#cart-items");
const cartCount = document.querySelector("#cart-count");
const cartLink = document.querySelector("#cart-link");
const emptyCartMessage = document.querySelector("#empty-cart");
const totalElement = document.querySelector("#cart-total");
const checkoutForm = document.querySelector("#checkout-form");
const checkoutButton = document.querySelector("#checkout-button");
const checkoutMessage = document.querySelector("#checkout-message");
const menuMessage = document.querySelector("#menu-message");
const customerPhoneInput = document.querySelector("#customer-phone");
const ticketPanel = document.querySelector("#order-ticket");
const cartStorageKey = "order-menu-cart";

let menuItems = [];
let currency = "usd";
let isDemoMode = false;
let cart = loadCart();

customerPhoneInput.addEventListener("input", () => {
  customerPhoneInput.value = customerPhoneInput.value.replace(/[^0-9]/g, "").slice(0, 15);
});

function loadCart() {
  try {
    const stored = JSON.parse(sessionStorage.getItem(cartStorageKey) || "{}");
    if (!stored || typeof stored !== "object" || Array.isArray(stored)) return new Map();
    return new Map(
      Object.entries(stored).filter(
        ([id, quantity]) =>
          /^[a-zA-Z0-9_-]{1,40}$/.test(id) &&
          Number.isInteger(quantity) &&
          quantity > 0 &&
          quantity <= 20
      )
    );
  } catch {
    return new Map();
  }
}

function saveCart() {
  try {
    sessionStorage.setItem(cartStorageKey, JSON.stringify(Object.fromEntries(cart)));
  } catch {
    checkoutMessage.textContent = "Your browser could not save the cart between checkout steps.";
  }
}

function formatMoney(cents) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

function makeButton(label, className, onClick, disabled = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.disabled = disabled;
  button.addEventListener("click", onClick);
  return button;
}

function renderMenu(category = "all") {
  menuContainer.replaceChildren();
  const visibleItems = category === "all"
    ? menuItems
    : menuItems.filter((item) => item.category === category);

  for (const item of visibleItems) {
    const article = document.createElement("article");
    article.className = "menu-item";

    const image = document.createElement("img");
    image.src = item.img;
    image.alt = item.title;
    image.className = "photo";
    image.loading = "lazy";

    const info = document.createElement("div");
    info.className = "item-info";
    const header = document.createElement("header");
    const title = document.createElement("h3");
    title.textContent = item.title;
    const price = document.createElement("strong");
    price.className = "price";
    price.textContent = formatMoney(item.priceCents);
    header.append(title, price);

    const description = document.createElement("p");
    description.className = "item-text";
    description.textContent = item.desc;

    const addButton = makeButton("Add to order", "secondary-button", () => updateCart(item.id, 1));
    info.append(header, description, addButton);
    article.append(image, info);
    menuContainer.append(article);
  }
}

function renderFilters() {
  filtersContainer.replaceChildren();
  const categories = ["all", ...new Set(menuItems.map((item) => item.category))];
  for (const category of categories) {
    const button = makeButton(category, "filter-btn", () => renderMenu(category));
    button.setAttribute("aria-label", `Show ${category} menu items`);
    filtersContainer.append(button);
  }
}

function updateCart(id, delta) {
  const next = (cart.get(id) || 0) + delta;
  if (next < 1) cart.delete(id);
  else cart.set(id, Math.min(next, 20));
  saveCart();
  renderCart();
}

function renderCart() {
  cartContainer.replaceChildren();
  let total = 0;
  let count = 0;
  const byId = new Map(menuItems.map((item) => [item.id, item]));

  for (const [id, quantity] of cart) {
    const item = byId.get(id);
    if (!item) continue;
    count += quantity;
    total += item.priceCents * quantity;

    const row = document.createElement("div");
    row.className = "cart-row";
    const details = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = item.title;
    const linePrice = document.createElement("p");
    linePrice.textContent = `${quantity} × ${formatMoney(item.priceCents)}`;
    details.append(title, linePrice);

    const controls = document.createElement("div");
    controls.className = "quantity-controls";
    controls.setAttribute("aria-label", `${item.title} quantity`);
    controls.append(
      makeButton("−", "quantity-button", () => updateCart(id, -1), quantity <= 1),
      Object.assign(document.createElement("span"), { textContent: String(quantity) }),
      makeButton("+", "quantity-button", () => updateCart(id, 1), quantity >= 20)
    );
    const removeButton = makeButton("Remove", "text-button", () => {
      cart.delete(id);
      saveCart();
      renderCart();
    });
    controls.append(removeButton);
    row.append(details, controls);
    cartContainer.append(row);
  }

  emptyCartMessage.hidden = count > 0;
  cartCount.textContent = String(count);
  const cartLabel = `Your order, ${count} ${count === 1 ? "item" : "items"}`;
  cartLink.setAttribute("aria-label", cartLabel);
  cartLink.title = cartLabel;
  totalElement.textContent = formatMoney(total);
  checkoutButton.disabled = count === 0;
}

async function loadMenu() {
  menuMessage.textContent = "Loading menu…";
  try {
    let response;
    try {
      response = await fetch("/api/menu");
    } catch {
      loadStaticMenu();
      return;
    }
    if (response.status === 404) {
      loadStaticMenu();
      return;
    }
    if (!response.ok) {
      throw new Error(`The menu request failed (HTTP ${response.status}). Please try again.`);
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("The ordering server returned an invalid menu response.");
    }
    if (!Array.isArray(data.items) || typeof data.currency !== "string") {
      throw new Error("The ordering server returned incomplete menu data.");
    }
    menuItems = data.items;
    currency = data.currency;
    document.querySelector("#restaurant-name").textContent = data.restaurantName;
    menuMessage.textContent = "";
    renderFilters();
    renderMenu();
    renderCart();
  } catch (error) {
    menuMessage.textContent = error.message;
  }
}

function loadStaticMenu() {
  if (!Array.isArray(window.ORDER_MENU_DATA) || window.ORDER_MENU_DATA.length === 0) {
    menuMessage.textContent = "Local menu data is missing. Reload the page or check the menu-data.js file.";
    return;
  }
  isDemoMode = true;
  menuItems = window.ORDER_MENU_DATA;
  currency = "usd";
  document.querySelector("#restaurant-name").textContent = "Order Menu";
  menuMessage.textContent = "";
  checkoutButton.textContent = "Place pickup order";
  document.querySelector("#checkout-fine-print").textContent = "Payment method: Pay at pickup.";
  renderFilters();
  renderMenu();
  renderCart();
}

function createDemoTicket(order) {
  const ticketId = `T-${Date.now().toString(36).toUpperCase()}-${Math.random()
    .toString(36)
    .slice(2, 6)
    .toUpperCase()}`;
  const ticketLines = document.querySelector("#ticket-lines");
  let total = 0;
  const savedItems = [];
  ticketLines.replaceChildren();

  for (const orderedItem of order.items) {
    const item = menuItems.find((menuItem) => menuItem.id === orderedItem.id);
    if (!item) continue;
    const lineTotal = item.priceCents * orderedItem.quantity;
    total += lineTotal;
    savedItems.push({
      title: item.title,
      unitPriceCents: item.priceCents,
      quantity: orderedItem.quantity,
    });
    const line = document.createElement("li");
    const description = document.createElement("span");
    description.textContent = `${orderedItem.quantity} × ${item.title}`;
    const price = document.createElement("strong");
    price.textContent = formatMoney(lineTotal);
    line.append(description, price);
    ticketLines.append(line);
  }

  const createdAt = new Date().toISOString();
  try {
    window.OrderMenuOrders.add({
      id: ticketId,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      notes: order.notes,
      status: "new",
      paymentStatus: "unpaid",
      paymentMethod: "Pay at pickup",
      currency,
      subtotalCents: total,
      createdAt,
      items: savedItems,
    });
  } catch (error) {
    checkoutMessage.textContent = error.message;
    checkoutButton.disabled = cart.size === 0;
    checkoutButton.textContent = "Place pickup order";
    return;
  }

  document.querySelector("#ticket-number").textContent = ticketId;
  document.querySelector("#ticket-created").textContent = new Intl.DateTimeFormat(undefined, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(createdAt));
  document.querySelector("#ticket-customer").textContent = order.customerName;
  document.querySelector("#ticket-phone").textContent = order.customerPhone;
  document.querySelector("#ticket-notes").textContent = order.notes
    ? `Notes: ${order.notes}`
    : "";
  document.querySelector("#ticket-notes").hidden = !order.notes;
  document.querySelector("#ticket-total").textContent = formatMoney(total);
  ticketPanel.hidden = false;
  document.querySelector("#order-heading").hidden = true;
  document.querySelector("#order-layout").hidden = true;
  checkoutForm.hidden = true;
  checkoutForm.reset();
  cart.clear();
  saveCart();
  renderCart();
  checkoutButton.textContent = "Place pickup order";
  ticketPanel.scrollIntoView({ behavior: "smooth", block: "start" });
}

checkoutForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  checkoutMessage.textContent = "";
  checkoutButton.disabled = true;
  checkoutButton.textContent = "Preparing secure checkout…";

  const formData = new FormData(checkoutForm);
  const order = {
    customerName: formData.get("customerName"),
    customerPhone: formData.get("customerPhone"),
    notes: formData.get("notes"),
    items: [...cart].map(([id, quantity]) => ({ id, quantity })),
  };

  if (isDemoMode) {
    createDemoTicket(order);
    return;
  }

  try {
    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(order),
    });
    const result = await response.json();
    if (response.status === 503 && result.error === "Online payments are not configured yet.") {
      isDemoMode = true;
      menuMessage.textContent = "";
      checkoutButton.textContent = "Place pickup order";
      document.querySelector("#checkout-fine-print").textContent = "Payment method: Pay at pickup.";
      createDemoTicket(order);
      return;
    }
    if (!response.ok) throw new Error(result.error || "Checkout could not be started.");
    window.location.assign(result.checkoutUrl);
  } catch (error) {
    checkoutMessage.textContent = error.message;
    checkoutButton.disabled = cart.size === 0;
    checkoutButton.textContent = "Continue to secure payment";
  }
});

document.querySelector("#print-ticket").addEventListener("click", () => window.print());
document.querySelector("#new-order").addEventListener("click", () => {
  ticketPanel.hidden = true;
  document.querySelector("#order-heading").hidden = false;
  document.querySelector("#order-layout").hidden = false;
  checkoutForm.hidden = false;
  checkoutMessage.textContent = "";
  renderCart();
  document.querySelector("#menu").scrollIntoView({ behavior: "smooth", block: "start" });
});

async function showCheckoutResult() {
  const params = new URLSearchParams(window.location.search);
  const checkoutState = params.get("checkout");
  const sessionId = params.get("session_id");
  if (checkoutState === "cancelled") {
    checkoutMessage.textContent = "Checkout was cancelled. Your cart is still here.";
    document.querySelector("#your-order").scrollIntoView();
    return;
  }
  if (checkoutState !== "success" || !sessionId) return;

  checkoutMessage.textContent = "Verifying your payment and sending your order to the restaurant…";
  document.querySelector("#your-order").scrollIntoView();
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      const response = await fetch(`/api/orders/checkout/${encodeURIComponent(sessionId)}`);
      const result = await response.json();
      if (response.ok && result.order.paymentStatus === "paid") {
        cart.clear();
        saveCart();
        renderCart();
        checkoutMessage.textContent = `Payment received. Your order ${result.order.id} is with the restaurant.`;
        history.replaceState({}, "", "/");
        return;
      }
    } catch {
      checkoutMessage.textContent = "We are still checking payment confirmation. Please keep this page open.";
    }
    await new Promise((resolve) => window.setTimeout(resolve, 1500));
  }
  checkoutMessage.textContent =
    "Payment was submitted. Confirmation is taking longer than usual; the restaurant will receive the order when Stripe confirms it.";
  history.replaceState({}, "", "/");
}

loadMenu().then(showCheckoutResult);
