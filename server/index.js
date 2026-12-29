require("dotenv").config();

const { loadConfig } = require("./config");
const { openDatabase } = require("./database");
const { createApp } = require("./app");

const config = loadConfig();
const db = openDatabase(config.databasePath);
const app = createApp({ config, db });

app.listen(config.port, config.host, () => {
  console.log(`Order Menu listening on http://${config.host}:${config.port}`);
  if (!config.stripeSecretKey || !config.stripeWebhookSecret) {
    console.warn("Stripe checkout is unavailable until API and webhook secrets are configured.");
  }
});
