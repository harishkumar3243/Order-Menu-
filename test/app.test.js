const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { afterEach, test } = require("node:test");
const request = require("supertest");
const { createApp } = require("../server/app");
const { openDatabase } = require("../server/database");
const { loadConfig } = require("../server/config");

const fixtures = [];

function createFixture() {
  const db = openDatabase(":memory:");
  const sessions = new Map();
  const stripe = {
    checkout: {
      sessions: {
        create: async (params) => {
          const session = {
            id: `cs_test_${sessions.size + 1}`,
            url: "https://checkout.stripe.test/session",
            payment_status: "unpaid",
            metadata: params.metadata,
          };
          sessions.set(session.id, { params, session });
          return session;
        },
        retrieve: async (id) => sessions.get(id)?.session || { id, metadata: {} },
      },
    },
    webhooks: {
      constructEvent: (body, signature) => {
        if (signature !== "test-signature") throw new Error("Invalid signature.");
        return JSON.parse(body.toString());
      },
    },
  };
  const config = {
    host: "127.0.0.1",
    port: 3000,
    restaurantId: "test-restaurant",
    restaurantName: "Test Restaurant",
    databasePath: ":memory:",
    adminPin: "test-pin-123",
    sessionSecret: "test-session-secret-with-more-than-32-characters",
    stripeSecretKey: "sk_test_placeholder",
    stripeWebhookSecret: "whsec_test_placeholder",
    currency: "usd",
    publicUrl: "http://localhost:3000",
    production: false,
  };
  const app = createApp({ config, db, stripeClient: stripe });
  fixtures.push(db);
  return { app, config, db, sessions };
}

afterEach(() => {
  while (fixtures.length) fixtures.pop().close();
});

test("menu API returns active restaurant menu with prices in cents", async () => {
  const { app } = createFixture();
  const response = await request(app).get("/api/menu").expect(200);

  assert.equal(response.body.restaurantName, "Test Restaurant");
  assert.equal(response.body.currency, "usd");
  assert.equal(response.body.items.length, 10);
  assert.equal(response.body.items.find((item) => item.id === "1").priceCents, 1599);
});

test("customer and restaurant pages are served by the app", async () => {
  const { app } = createFixture();
  await request(app).get("/").expect(200).expect("Content-Type", /html/);
  await request(app).get("/dashboard.html").expect(200).expect("Content-Type", /html/);
  await request(app).get("/dashboard.js").expect(200).expect("Content-Type", /javascript/);
  await request(app).get("/menu-data.js").expect(200).expect("Content-Type", /javascript/);
  await request(app).get("/theme.js").expect(200).expect("Content-Type", /javascript/);
  await request(app).get("/navigation.js").expect(200).expect("Content-Type", /javascript/);
  await request(app).get("/orders-store.js").expect(200).expect("Content-Type", /javascript/);
});

test("browser-local orders can be listed and advanced through allowed statuses", () => {
  const saved = new Map();
  const dispatchedEvents = [];
  const browserWindow = {
    localStorage: {
      getItem: (key) => saved.get(key) ?? null,
      setItem: (key, value) => saved.set(key, value),
    },
    dispatchEvent: (event) => dispatchedEvents.push(event.type),
  };
  class BrowserEvent {
    constructor(type) {
      this.type = type;
    }
  }
  const source = fs.readFileSync(
    require.resolve("../Menu Items/orders-store.js"),
    "utf8"
  );
  vm.runInNewContext(source, { window: browserWindow, Event: BrowserEvent });

  browserWindow.OrderMenuOrders.add({
    id: "ticket-1",
    status: "new",
    createdAt: "2026-12-29T11:00:00.000Z",
  });
  browserWindow.OrderMenuOrders.updateStatus("ticket-1", "accepted");

  assert.equal(browserWindow.OrderMenuOrders.list()[0].status, "accepted");
  assert.equal(dispatchedEvents.length, 2);
  assert.throws(
    () => browserWindow.OrderMenuOrders.updateStatus("ticket-1", "completed"),
    /transition is not allowed/
  );
});

test("checkout validates cart contents and calculates prices from the menu", async () => {
  const { app, db, sessions } = createFixture();
  await request(app)
    .post("/api/checkout")
    .send({ customerName: "Ada Lovelace", customerPhone: "12abc45", items: [{ id: "1", quantity: 1 }] })
    .expect(400, { error: "Phone number must contain 5 to 15 digits." });

  await request(app)
    .post("/api/checkout")
    .send({ customerName: "Ada", customerPhone: "12345", items: [{ id: "unknown", quantity: 1 }] })
    .expect(400);

  const response = await request(app)
    .post("/api/checkout")
    .send({
      customerName: "  Ada Lovelace ",
      customerPhone: "12345",
      notes: "",
      items: [{ id: "1", quantity: 2, priceCents: 1, title: "tampered" }],
    })
    .expect(201);

  assert.match(response.body.checkoutUrl, /^https:\/\/checkout\.stripe\.test/);
  const order = db.prepare("SELECT * FROM orders").get();
  const item = db.prepare("SELECT * FROM order_items").get();
  assert.equal(order.customer_name, "Ada Lovelace");
  assert.equal(order.subtotal_cents, 3198);
  assert.equal(order.status, "pending_payment");
  assert.equal(item.unit_price_cents, 1599);
  assert.equal(item.title_snapshot, "Buttermilk pancakes");
  assert.equal([...sessions.values()][0].params.line_items[0].price_data.unit_amount, 1599);
});

test("verified paid checkout becomes visible in the restaurant dashboard", async () => {
  const { app, db, sessions } = createFixture();
  await request(app)
    .post("/api/checkout")
    .send({
      customerName: "Ada Lovelace",
      customerPhone: "12345",
      items: [{ id: "1", quantity: 1 }],
    })
    .expect(201);

  const [sessionId, stored] = [...sessions.entries()][0];
  const paidSession = {
    ...stored.session,
    payment_status: "paid",
  };
  sessions.set(sessionId, { ...stored, session: paidSession });
  const event = {
    type: "checkout.session.completed",
    data: { object: paidSession },
  };

  await request(app)
    .post("/api/stripe/webhook")
    .set("stripe-signature", "test-signature")
    .set("Content-Type", "application/json")
    .send(JSON.stringify(event))
    .expect(200);

  assert.equal(db.prepare("SELECT status FROM orders").get().status, "new");
  await request(app).get("/api/admin/orders").expect(401);
  const login = await request(app)
    .post("/api/admin/login")
    .send({ pin: "test-pin-123" })
    .expect(200);
  const cookie = login.headers["set-cookie"][0].split(";")[0];

  db.prepare("INSERT INTO restaurants (id, name, currency) VALUES (?, ?, ?)")
    .run("another-restaurant", "Another Restaurant", "usd");
  db.prepare(`
    INSERT INTO menu_items (restaurant_id, id, title, category, price_cents, image_path, description)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run("another-restaurant", "1", "Other menu item", "lunch", 500, "/other.jpeg", "");
  db.prepare(`
    INSERT INTO orders (
      id, restaurant_id, customer_name, customer_phone, status,
      payment_status, currency, subtotal_cents
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run("other-order", "another-restaurant", "Other customer", "5551234", "new", "paid", "usd", 500);
  db.prepare(`
    INSERT INTO order_items (
      order_id, restaurant_id, menu_item_id, title_snapshot, unit_price_cents, quantity
    ) VALUES (?, ?, ?, ?, ?, ?)
  `).run("other-order", "another-restaurant", "1", "Other menu item", 500, 1);
  const primaryOrderId = db.prepare(
    "SELECT id FROM orders WHERE restaurant_id = ?"
  ).get("test-restaurant").id;
  assert.throws(() => {
    db.prepare(`
      INSERT INTO order_items (
        order_id, restaurant_id, menu_item_id, title_snapshot, unit_price_cents, quantity
      ) VALUES (?, ?, ?, ?, ?, ?)
    `).run(primaryOrderId, "another-restaurant", "1", "Wrong tenant", 1, 1);
  });

  const orders = await request(app)
    .get("/api/admin/orders")
    .set("Cookie", cookie)
    .expect(200);

  assert.equal(orders.body.orders.length, 1);
  assert.equal(orders.body.orders[0].items[0].quantity, 1);
  assert.equal(orders.body.orders[0].paymentStatus, "paid");
  assert.equal(orders.body.orders.some((order) => order.id === "other-order"), false);

  await request(app)
    .patch(`/api/admin/orders/${orders.body.orders[0].id}/status`)
    .set("Cookie", cookie)
    .send({ status: "accepted" })
    .expect(200, { id: orders.body.orders[0].id, status: "accepted" });
  await request(app)
    .patch(`/api/admin/orders/${orders.body.orders[0].id}/status`)
    .set("Cookie", cookie)
    .send({ status: "completed" })
    .expect(400);
});

test("invalid admin PINs and malformed session cookies are rejected", async () => {
  const { app } = createFixture();
  await request(app).post("/api/admin/login").send({ pin: "wrong-pin" }).expect(401);
  await request(app)
    .get("/api/admin/orders")
    .set("Cookie", "restaurant_session=%E0%A4%A")
    .expect(401);
});

test("configuration refuses the example credentials", () => {
  assert.throws(
    () => loadConfig({
      ADMIN_PIN: "replace-with-a-private-pin",
      SESSION_SECRET: "replace-with-at-least-32-random-characters",
    }),
    /Replace the example ADMIN_PIN/
  );
});
