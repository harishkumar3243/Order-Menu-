function loadConfig(env = process.env) {
  const config = {
    host: env.HOST || "127.0.0.1",
    port: Number(env.PORT || 3000),
    restaurantId: env.RESTAURANT_ID || "main",
    restaurantName: env.RESTAURANT_NAME || "Order Menu",
    databasePath: env.DATABASE_PATH || "./data/orders.sqlite",
    adminPin: env.ADMIN_PIN || "",
    sessionSecret: env.SESSION_SECRET || "",
    stripeSecretKey: env.STRIPE_SECRET_KEY || "",
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET || "",
    currency: (env.STRIPE_CURRENCY || "usd").toLowerCase(),
    publicUrl: (env.PUBLIC_URL || `http://${env.HOST || "127.0.0.1"}:${env.PORT || 3000}`)
      .replace(/\/+$/, ""),
    production: env.NODE_ENV === "production",
  };

  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }
  if (!/^[a-z]{3}$/.test(config.currency)) {
    throw new Error("STRIPE_CURRENCY must be a three-letter currency code.");
  }
  if (config.adminPin.length < 6) {
    throw new Error("Set ADMIN_PIN to a private value of at least 6 characters.");
  }
  if (config.adminPin.startsWith("replace-with-")) {
    throw new Error("Replace the example ADMIN_PIN with a private value before starting the server.");
  }
  if (config.sessionSecret.length < 32) {
    throw new Error("Set SESSION_SECRET to a private value of at least 32 characters.");
  }
  if (config.sessionSecret.startsWith("replace-with-")) {
    throw new Error("Replace the example SESSION_SECRET before starting the server.");
  }
  let publicUrl;
  try {
    publicUrl = new URL(config.publicUrl);
  } catch {
    throw new Error("PUBLIC_URL must be an absolute http or https URL.");
  }
  if (!["http:", "https:"].includes(publicUrl.protocol)) {
    throw new Error("PUBLIC_URL must use http or https.");
  }

  return config;
}

module.exports = { loadConfig };
