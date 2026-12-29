const crypto = require("node:crypto");
const path = require("node:path");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const helmet = require("helmet");
const Stripe = require("stripe");
const { seedRestaurant } = require("./database");

const SESSION_COOKIE = "restaurant_session";
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const allowedTransitions = {
  new: ["accepted", "cancelled"],
  accepted: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["completed"],
  completed: [],
  cancelled: [],
};

function safeEqual(left, right) {
  const leftHash = crypto.createHash("sha256").update(left).digest();
  const rightHash = crypto.createHash("sha256").update(right).digest();
  return crypto.timingSafeEqual(leftHash, rightHash);
}

function createSessionToken(secret, now = Date.now()) {
  const expiresAt = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  const payload = `${expiresAt}.${crypto.randomBytes(24).toString("base64url")}`;
  const signature = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
}

function hasValidSession(req, secret, now = Date.now()) {
  const cookie = (req.headers.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) return false;

  let token;
  try {
    token = decodeURIComponent(cookie.slice(SESSION_COOKIE.length + 1));
  } catch {
    return false;
  }
  const [expiresAtText, nonce, signature, extra] = token.split(".");
  if (!expiresAtText || !nonce || !signature || extra !== undefined) return false;
  const expiresAt = Number(expiresAtText);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Math.floor(now / 1000)) return false;

  const payload = `${expiresAtText}.${nonce}`;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("base64url");
  return safeEqual(signature, expected);
}

function validateOrderInput(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { error: "Submit a valid order." };
  }

  const customerName = typeof body.customerName === "string" ? body.customerName.trim() : "";
  const customerPhone = typeof body.customerPhone === "string" ? body.customerPhone.trim() : "";
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  if (customerName.length < 2 || customerName.length > 80) {
    return { error: "Name must be between 2 and 80 characters." };
  }
  if (!/^[0-9]{5,15}$/.test(customerPhone)) {
    return { error: "Phone number must contain 5 to 15 digits." };
  }
  if (notes.length > 500) return { error: "Order notes must be 500 characters or fewer." };
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 20) {
    return { error: "Add between 1 and 20 menu items to your order." };
  }

  const quantities = new Map();
  for (const item of body.items) {
    const id = typeof item?.id === "string" ? item.id : "";
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(id) || !Number.isInteger(item.quantity)) {
      return { error: "Your cart contains an invalid menu item." };
    }
    const nextQuantity = (quantities.get(id) || 0) + item.quantity;
    if (item.quantity < 1 || nextQuantity > 20) {
      return { error: "Each menu item quantity must be between 1 and 20." };
    }
    quantities.set(id, nextQuantity);
  }

  return {
    customerName,
    customerPhone,
    notes,
    items: [...quantities].map(([id, quantity]) => ({ id, quantity })),
  };
}

function createApp({ config, db, stripeClient } = {}) {
  if (!config || !db) throw new Error("App configuration and database are required.");
  seedRestaurant(db, {
    id: config.restaurantId,
    name: config.restaurantName,
    currency: config.currency,
  });
  const stripe = stripeClient || (config.stripeSecretKey ? new Stripe(config.stripeSecretKey) : null);
  const app = express();

  app.disable("x-powered-by");
  app.use(helmet());

  app.post(
    "/api/stripe/webhook",
    express.raw({ type: "application/json", limit: "1mb" }),
    (req, res) => {
      if (!stripe || !config.stripeWebhookSecret) {
        return res.status(503).json({ error: "Stripe webhook is not configured." });
      }

      let event;
      try {
        event = stripe.webhooks.constructEvent(
          req.body,
          req.headers["stripe-signature"],
          config.stripeWebhookSecret
        );
      } catch {
        return res.status(400).json({ error: "Invalid Stripe webhook signature." });
      }

      const session = event.data.object;
      if (
        session.metadata?.restaurantId === config.restaurantId &&
        typeof session.metadata?.orderId === "string" &&
        typeof session.id === "string"
      ) {
        const order = db.prepare(`
          SELECT id, status FROM orders
          WHERE id = ? AND restaurant_id = ? AND stripe_session_id = ?
        `).get(session.metadata.orderId, config.restaurantId, session.id);

        if (
          order &&
          ["checkout.session.completed", "checkout.session.async_payment_succeeded"].includes(
            event.type
          ) &&
          session.payment_status === "paid"
        ) {
          db.prepare(`
            UPDATE orders
            SET status = 'new', payment_status = 'paid', updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND status = 'pending_payment'
          `).run(order.id);
        } else if (order && event.type === "checkout.session.expired" && order.status === "pending_payment") {
          db.prepare(`
            UPDATE orders
            SET status = 'cancelled', updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND status = 'pending_payment'
          `).run(order.id);
        } else if (order && event.type === "checkout.session.async_payment_failed") {
          db.prepare(`
            UPDATE orders
            SET status = 'payment_failed', payment_status = 'failed', updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND status = 'pending_payment'
          `).run(order.id);
        }
      }
      return res.json({ received: true });
    }
  );

  app.use(express.json({ limit: "32kb" }));

  app.get("/api/menu", (req, res) => {
    const items = db.prepare(`
      SELECT id, title, category, price_cents AS priceCents,
        image_path AS img, description AS desc
      FROM menu_items
      WHERE restaurant_id = ? AND available = 1
      ORDER BY CAST(id AS INTEGER)
    `).all(config.restaurantId);
    res.json({ restaurantName: config.restaurantName, currency: config.currency, items });
  });

  app.post(
    "/api/checkout",
    rateLimit({ windowMs: 60_000, limit: 10, standardHeaders: "draft-8", legacyHeaders: false }),
    async (req, res, next) => {
      if (!stripe) return res.status(503).json({ error: "Online payments are not configured yet." });

      const validated = validateOrderInput(req.body);
      if (validated.error) return res.status(400).json({ error: validated.error });

      try {
        const menuItems = validated.items.map(({ id, quantity }) => {
          const item = db.prepare(`
            SELECT id, title, price_cents AS priceCents
            FROM menu_items
            WHERE restaurant_id = ? AND id = ? AND available = 1
          `).get(config.restaurantId, id);
          return item ? { ...item, quantity } : null;
        });
        if (menuItems.some((item) => item === null)) {
          return res.status(400).json({ error: "An item in your cart is no longer available." });
        }

        const orderId = crypto.randomUUID();
        const subtotalCents = menuItems.reduce(
          (subtotal, item) => subtotal + item.priceCents * item.quantity,
          0
        );
        const createOrder = db.transaction(() => {
          db.prepare(`
            INSERT INTO orders (
              id, restaurant_id, customer_name, customer_phone, notes,
              status, payment_status, currency, subtotal_cents
            ) VALUES (?, ?, ?, ?, ?, 'pending_payment', 'unpaid', ?, ?)
          `).run(
            orderId,
            config.restaurantId,
            validated.customerName,
            validated.customerPhone,
            validated.notes,
            config.currency,
            subtotalCents
          );
          const insertLine = db.prepare(`
            INSERT INTO order_items (
              order_id, restaurant_id, menu_item_id, title_snapshot,
              unit_price_cents, quantity
            ) VALUES (?, ?, ?, ?, ?, ?)
          `);
          for (const item of menuItems) {
            insertLine.run(
              orderId,
              config.restaurantId,
              item.id,
              item.title,
              item.priceCents,
              item.quantity
            );
          }
        });
        createOrder();

        try {
          const session = await stripe.checkout.sessions.create({
            mode: "payment",
            customer_creation: "always",
            line_items: menuItems.map((item) => ({
              quantity: item.quantity,
              price_data: {
                currency: config.currency,
                unit_amount: item.priceCents,
                product_data: { name: item.title },
              },
            })),
            metadata: { orderId, restaurantId: config.restaurantId },
            success_url: `${config.publicUrl}/?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
            cancel_url: `${config.publicUrl}/?checkout=cancelled`,
          });
          if (!session.id || !session.url) throw new Error("Stripe did not return a checkout URL.");
          db.prepare(`
            UPDATE orders SET stripe_session_id = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND restaurant_id = ?
          `).run(session.id, orderId, config.restaurantId);
          return res.status(201).json({ checkoutUrl: session.url });
        } catch (error) {
          db.prepare(`
            UPDATE orders
            SET status = 'payment_failed', payment_status = 'failed', updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND restaurant_id = ?
          `).run(orderId, config.restaurantId);
          return next(error);
        }
      } catch (error) {
        return next(error);
      }
    }
  );

  app.get(
    "/api/orders/checkout/:sessionId",
    rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: "draft-8", legacyHeaders: false }),
    async (req, res, next) => {
      if (!stripe) return res.status(503).json({ error: "Online payments are not configured yet." });
      if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(req.params.sessionId)) {
        return res.status(404).json({ error: "Paid order was not found." });
      }
      try {
        const session = await stripe.checkout.sessions.retrieve(req.params.sessionId);
        if (
          session.metadata?.restaurantId !== config.restaurantId ||
          typeof session.metadata?.orderId !== "string" ||
          session.payment_status !== "paid"
        ) {
          return res.status(404).json({ error: "Paid order was not found." });
        }
        const order = db.prepare(`
          SELECT id, status, payment_status AS paymentStatus, created_at AS createdAt
          FROM orders
          WHERE id = ? AND restaurant_id = ? AND stripe_session_id = ?
        `).get(session.metadata.orderId, config.restaurantId, session.id);
        if (!order) return res.status(404).json({ error: "Paid order was not found." });
        return res.json({ order });
      } catch (error) {
        return next(error);
      }
    }
  );

  const loginLimiter = rateLimit({
    windowMs: 15 * 60_000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });
  app.post("/api/admin/login", loginLimiter, (req, res) => {
    const suppliedPin = typeof req.body?.pin === "string" ? req.body.pin : "";
    if (!safeEqual(suppliedPin, config.adminPin)) {
      return res.status(401).json({ error: "Incorrect PIN." });
    }
    const secure = config.production ? "; Secure" : "";
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE}=${createSessionToken(config.sessionSecret)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SECONDS}${secure}`
    );
    return res.json({ authenticated: true });
  });

  app.post("/api/admin/logout", (req, res) => {
    res.setHeader(
      "Set-Cookie",
      `${SESSION_COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${config.production ? "; Secure" : ""}`
    );
    return res.status(204).end();
  });

  const requireAdmin = (req, res, next) => {
    if (!hasValidSession(req, config.sessionSecret)) {
      return res.status(401).json({ error: "Restaurant dashboard login is required." });
    }
    return next();
  };

  app.get("/api/admin/orders", requireAdmin, (req, res) => {
    const orders = db.prepare(`
      SELECT id, customer_name AS customerName, customer_phone AS customerPhone,
        notes, status, payment_status AS paymentStatus, currency,
        subtotal_cents AS subtotalCents, created_at AS createdAt
      FROM orders
      WHERE restaurant_id = ? AND payment_status = 'paid'
      ORDER BY created_at DESC
      LIMIT 200
    `).all(config.restaurantId);
    const itemsByOrder = db.prepare(`
      SELECT order_id AS orderId, title_snapshot AS title,
        unit_price_cents AS unitPriceCents, quantity
      FROM order_items
      WHERE restaurant_id = ? AND order_id = ?
    `);
    return res.json({
      orders: orders.map((order) => ({
        ...order,
        items: itemsByOrder.all(config.restaurantId, order.id),
      })),
    });
  });

  app.patch("/api/admin/orders/:id/status", requireAdmin, (req, res) => {
    const nextStatus = req.body?.status;
    const order = db.prepare(`
      SELECT id, status FROM orders
      WHERE id = ? AND restaurant_id = ? AND payment_status = 'paid'
    `).get(req.params.id, config.restaurantId);
    if (!order) return res.status(404).json({ error: "Order was not found." });
    if (!allowedTransitions[order.status]?.includes(nextStatus)) {
      return res.status(400).json({ error: "That order status transition is not allowed." });
    }
    const result = db.prepare(`
      UPDATE orders SET status = ?, updated_at = CURRENT_TIMESTAMP
      WHERE id = ? AND restaurant_id = ? AND status = ?
    `).run(nextStatus, order.id, config.restaurantId, order.status);
    if (result.changes !== 1) {
      return res.status(409).json({ error: "The order changed; refresh and try again." });
    }
    return res.json({ id: order.id, status: nextStatus });
  });

  app.use(express.static(path.join(__dirname, "..", "Menu Items")));
  app.use((req, res) => res.status(404).json({ error: "Not found." }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error(error);
    return res.status(500).json({ error: "An unexpected server error occurred." });
  });

  return app;
}

module.exports = { createApp, validateOrderInput };
