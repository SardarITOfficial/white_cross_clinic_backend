import env from "../../config/env.js";
import logger from "../logger/logger.js";

const deliver = async (to: string, subject: string, link: string) => {
  if (env.nodeEnv === "production") {
    logger.warn({ to, subject }, "Mail provider not configured, email not sent");
    return;
  }
  logger.info({ to, subject, link }, "Email (stub)");
};

export const sendVerificationEmail = (to: string, token: string) =>
  deliver(to, "Verify your email", `${env.clientUrl}/verify-email?token=${token}`);

export const sendPasswordResetEmail = (
  to: string,
  token: string,
  kind: "patient" | "staff",
) =>
  deliver(
    to,
    "Reset your password",
    `${env.clientUrl}/${kind}/reset-password?token=${token}`,
  );