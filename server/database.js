const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const menu = require("./menu");

function openDatabase(databasePath) {
  if (databasePath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(databasePath)), { recursive: true });
  }
  const db = new Database(databasePath);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  initializeDatabase(db);
  return db;
}

function initializeDatabase(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'usd',
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS menu_items (
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
      image_path TEXT NOT NULL,
      description TEXT NOT NULL,
      available INTEGER NOT NULL DEFAULT 1 CHECK (available IN (0, 1)),
      PRIMARY KEY (restaurant_id, id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      customer_name TEXT NOT NULL,
      customer_phone TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK (status IN (
        'pending_payment', 'new', 'accepted', 'preparing', 'ready',
        'completed', 'cancelled', 'payment_failed'
      )),
      payment_status TEXT NOT NULL CHECK (payment_status IN (
        'unpaid', 'paid', 'failed', 'refunded'
      )),
      currency TEXT NOT NULL,
      subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
      stripe_session_id TEXT UNIQUE,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (id, restaurant_id)
    );

    CREATE TABLE IF NOT EXISTS order_items (
      order_id TEXT NOT NULL,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      menu_item_id TEXT NOT NULL,
      title_snapshot TEXT NOT NULL,
      unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
      quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 20),
      PRIMARY KEY (order_id, menu_item_id),
      FOREIGN KEY (order_id, restaurant_id)
        REFERENCES orders(id, restaurant_id) ON DELETE CASCADE,
      FOREIGN KEY (restaurant_id, menu_item_id)
        REFERENCES menu_items(restaurant_id, id)
    );

    CREATE INDEX IF NOT EXISTS orders_by_restaurant_date
      ON orders(restaurant_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS order_items_by_restaurant
      ON order_items(restaurant_id, order_id);
  `);
}

function seedRestaurant(db, { id, name, currency }) {
  const seed = db.transaction(() => {
    db.prepare(`
      INSERT INTO restaurants (id, name, currency)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, currency = excluded.currency
    `).run(id, name, currency);

    const insertItem = db.prepare(`
      INSERT OR IGNORE INTO menu_items
        (restaurant_id, id, title, category, price_cents, image_path, description)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const item of menu) {
      insertItem.run(
        id,
        item.id,
        item.title,
        item.category,
        item.priceCents,
        item.img,
        item.desc
      );
    }
  });
  seed();
}

module.exports = { initializeDatabase, openDatabase, seedRestaurant };
