
import type { DatabaseProvider } from "./database/database.types.ts";

const requiredEnv = ["DATABASE_URL", "JWT_SECRET"];

for (const key of requiredEnv) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

const supportedProviders = [
  "prisma",
  "postgres",
  "mongodb",
] as const satisfies readonly DatabaseProvider[];

const rawProvider = process.env.DATABASE_PROVIDER || "prisma";

if (!supportedProviders.includes(rawProvider as DatabaseProvider)) {
  throw new Error(
    `Invalid DATABASE_PROVIDER: ${rawProvider}. Supported providers: ${supportedProviders.join(", ")}`,
  );
}

const databaseProvider: DatabaseProvider = rawProvider as DatabaseProvider;

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  databaseUrl: process.env.DATABASE_URL!,
  jwtSecret: process.env.JWT_SECRET!,
  accessTokenExpiresIn: process.env.ACCESS_TOKEN_EXPIRES_IN || "15m",
  refreshTokenExpiresInDays:
    Number(process.env.REFRESH_TOKEN_EXPIRES_IN_DAYS) || 7,
  clientUrl: process.env.CLIENT_URL || "http://localhost:3000",
  databaseProvider,
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || "",
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || "",
  stripeCurrency: (process.env.STRIPE_CURRENCY || "").toLowerCase(),
};

export default env;