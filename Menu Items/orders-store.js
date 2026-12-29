(() => {
  const storageKey = "order-menu-static-orders";
  const transitions = {
    new: ["accepted"],
    accepted: ["preparing"],
    preparing: ["ready"],
    ready: ["completed"],
    completed: [],
  };

  function readOrders() {
    const saved = window.localStorage.getItem(storageKey);
    if (saved === null) return [];
    try {
      const orders = JSON.parse(saved);
      if (!Array.isArray(orders)) throw new Error();
      return orders;
    } catch {
      throw new Error("Saved orders could not be read from this browser.");
    }
  }

  function saveOrders(orders) {
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(orders));
    } catch {
      throw new Error("Orders could not be saved in this browser.");
    }
    window.dispatchEvent(new Event("order-menu-orders-updated"));
  }

  window.OrderMenuOrders = {
    list() {
      return readOrders().sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    },
    add(order) {
      const orders = readOrders();
      orders.unshift(order);
      saveOrders(orders);
    },
    updateStatus(id, status) {
      const orders = readOrders();
      const order = orders.find((entry) => entry.id === id);
      if (!order) throw new Error("Order was not found in this browser.");
      if (!transitions[order.status]?.includes(status)) {
        throw new Error("That order status transition is not allowed.");
      }
      order.status = status;
      saveOrders(orders);
    },
  };
})();
