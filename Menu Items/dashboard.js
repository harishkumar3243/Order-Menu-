const dashboardMessage = document.querySelector("#dashboard-message");
const orderList = document.querySelector("#order-list");
const filtersContainer = document.querySelector("#order-filters");

let orders = [];
let selectedFilter = "active";

const filters = [
  { id: "active", label: "Active" },
  { id: "all", label: "All orders" },
  { id: "completed", label: "Completed" },
];

const nextAction = {
  new: { status: "accepted", label: "Accept order" },
  accepted: { status: "preparing", label: "Start preparing" },
  preparing: { status: "ready", label: "Mark ready" },
  ready: { status: "completed", label: "Complete order" },
};

function formatMoney(cents, currency) {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

function formatDate(value) {
  const source = value.includes("T") ? value : `${value.replace(" ", "T")}Z`;
  const date = new Date(source);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function loadOrders() {
  try {
    orders = window.OrderMenuOrders.list();
    dashboardMessage.textContent = `Updated ${new Date().toLocaleTimeString()}`;
    renderStats();
    renderFilters();
    renderOrders();
  } catch (error) {
    dashboardMessage.textContent = error.message;
  }
}

function renderStats() {
  document.querySelector("#new-orders-count").textContent = String(
    orders.filter((order) => order.status === "new").length
  );
  document.querySelector("#progress-orders-count").textContent = String(
    orders.filter((order) => ["accepted", "preparing", "ready"].includes(order.status)).length
  );
  document.querySelector("#completed-orders-count").textContent = String(
    orders.filter((order) => order.status === "completed").length
  );
}

function renderFilters() {
  filtersContainer.replaceChildren();
  for (const filter of filters) {
    const count = filter.id === "all"
      ? orders.length
      : filter.id === "completed"
        ? orders.filter((order) => order.status === "completed").length
        : orders.filter((order) => !["completed", "cancelled"].includes(order.status)).length;
    const button = element("button", "filter-tab");
    button.type = "button";
    button.setAttribute("aria-pressed", String(selectedFilter === filter.id));
    button.setAttribute("aria-label", `${filter.label}: ${count}`);
    button.append(
      element("span", "filter-label", filter.label),
      element("span", "filter-count", String(count))
    );
    button.addEventListener("click", () => {
      selectedFilter = filter.id;
      renderFilters();
      renderOrders();
    });
    filtersContainer.append(button);
  }
}

function visibleOrders() {
  if (selectedFilter === "completed") return orders.filter((order) => order.status === "completed");
  if (selectedFilter === "active") {
    return orders.filter((order) => !["completed", "cancelled"].includes(order.status));
  }
  return orders;
}

function renderOrders() {
  orderList.replaceChildren();
  const shown = visibleOrders();
  if (!shown.length) {
    const emptyState = element("div", "empty-state");
    const icon = element("span", "empty-state-icon", "✓");
    icon.setAttribute("aria-hidden", "true");
    emptyState.append(
      icon,
      element("h3", "", "You're all caught up"),
      element("p", "", "New pickup orders will appear here.")
    );
    orderList.append(emptyState);
    return;
  }

  for (const order of shown) {
    const card = element("article", `dashboard-card order-card order-card-${order.status}`);
    const header = element("div", "order-card-header");
    const titleGroup = document.createElement("div");
    titleGroup.append(
      element("h2", "", order.customerName),
      element("div", "order-reference", `Order ${order.id}`)
    );
    header.append(titleGroup, element("span", "status-pill", order.status.replaceAll("_", " ")));

    const meta = element("div", "order-meta");
    meta.append(
      element("span", "order-meta-item", order.customerPhone),
      element("span", "order-meta-item", formatDate(order.createdAt)),
      element("span", "order-meta-item", order.paymentMethod)
    );
    const lines = element("ul", "order-lines");
    for (const item of order.items) {
      const line = document.createElement("li");
      line.append(
        element("span", "", `${item.quantity} × ${item.title}`),
        element("strong", "", formatMoney(item.unitPriceCents * item.quantity, order.currency))
      );
      lines.append(line);
    }

    card.append(header, meta, lines);
    if (order.notes) card.append(element("p", "order-notes", `Customer notes: ${order.notes}`));

    const footer = element("div", "order-card-footer");
    footer.append(
      element("strong", "", `Total ${formatMoney(order.subtotalCents, order.currency)}`)
    );
    const actions = element("div", "order-actions");
    const action = nextAction[order.status];
    if (action) {
      const advanceButton = element("button", "primary-button", action.label);
      advanceButton.type = "button";
      advanceButton.setAttribute("aria-label", `${action.label} for ${order.customerName}`);
      advanceButton.addEventListener("click", () => updateOrder(order.id, action.status));
      actions.append(advanceButton);
    }
    footer.append(actions);
    card.append(footer);
    orderList.append(card);
  }
}

function updateOrder(id, status) {
  dashboardMessage.textContent = "";
  try {
    window.OrderMenuOrders.updateStatus(id, status);
  } catch (error) {
    dashboardMessage.textContent = error.message;
  }
}

document.querySelector("#refresh-orders").addEventListener("click", loadOrders);
window.addEventListener("order-menu-orders-updated", loadOrders);
window.addEventListener("storage", (event) => {
  if (event.key === "order-menu-static-orders") loadOrders();
});

loadOrders();
