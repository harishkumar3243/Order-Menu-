# Order Menu

A single-restaurant ordering prototype with a customer menu/cart and a browser-local order dashboard. An Express + SQLite API and Stripe Checkout are also available for backend testing.

The customer menu and dashboard include a shared light/dark theme toggle that remembers the selection in the browser.

## Implementation phases

- **Phase 1 — foundations:** Express server, SQLite schema, seeded menu, and server-side order/price validation.
- **Phase 2 — customer ordering:** category filters, session-persisted cart, pickup details, and Stripe Checkout.
- **Phase 3 — restaurant dashboard:** browser-local order queue and guarded order status transitions, available without login.

Each persisted restaurant, menu item, order, and order line is scoped by `restaurant_id`. This release runs one configured restaurant per server instance; multiple tenants do not yet share one deployment or dashboard.

## Run locally

Requirements: Node.js 20 or newer, npm, and a Stripe test account.

```sh
npm install
cp .env.example .env
```

Edit `.env`:

- Set `ADMIN_PIN` to a private PIN of at least 6 characters. Do not use the example placeholder.
- Set `SESSION_SECRET` to a private random value of at least 32 characters (for example, generate one with `openssl rand -hex 32`).
- Set `STRIPE_SECRET_KEY` to a Stripe **test** secret key.
- Leave `STRIPE_CURRENCY=usd` unless the Stripe account and prices use a different supported currency.
- Keep `HOST=127.0.0.1` and `PUBLIC_URL=http://localhost:3000` for local development.

In another terminal, forward Stripe test webhooks to the local app and copy the printed signing secret into `STRIPE_WEBHOOK_SECRET`:

```sh
stripe listen --forward-to http://localhost:3000/api/stripe/webhook
```

Restart the app after updating `.env`, then run:

```sh
npm run dev
```

Visit `http://localhost:3000` for the customer menu and `http://localhost:3000/dashboard.html` for the browser-local dashboard. The customer flow uses Stripe Checkout when configured; without Stripe configuration it creates a local pickup ticket.

`npm start` runs the same server without watch mode. `npm test` runs the API tests and does not require Stripe credentials.

## Static demo (no backend or Stripe)

For a visual customer-flow demo, run a static server from the menu folder:

```sh
cd "Menu Items"
python3 -m http.server 8000
```

Visit `http://localhost:8000` for the menu or `http://localhost:8000/dashboard.html` for the dashboard. The menu loads locally, checkout displays a printable pickup ticket, and its order appears in the dashboard. No server-side order or payment is created. Orders are stored in that browser's local storage and are not shared across browsers or devices.

## Scope and deployment notes

- Checkout is for pickup; delivery, tax calculation, discounts, refunds, customer accounts, menu editing, and live push updates are not included yet.
- The current dashboard is intentionally unauthenticated and browser-local for prototyping; it does not display orders from the SQLite API. Do not expose it as a production restaurant dashboard.
- The optional API uses a local-MVP PIN gate, not production-grade staff identity or role management. Use HTTPS, production secrets, a durable database backup strategy, and proper staff authentication before public deployment.
- SQLite is suitable for this single-instance starting point. A multi-instance or multi-restaurant deployment should move to a shared database and add explicit tenant membership/authentication before it is exposed to customers.