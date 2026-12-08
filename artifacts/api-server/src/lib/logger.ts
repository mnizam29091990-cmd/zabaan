import pino from "pino";

const isProduction = process.env.NODE_ENV === "production";

export const logger = pino({
  level: process.env.LOG_LEVEL ?? "info",
  redact: [
    "req.headers.authorization",
    "req.headers.cookie",
    "req.headers['api-subscription-key']",
    "req.headers['x-api-key']",
    "res.headers['set-cookie']",
    "*.SARVAM_API_KEY",
    "*.WISPR_API_KEY",
    "*.SESSION_SECRET",
  ],
  ...(isProduction
    ? {}
    : {
        transport: {
          target: "pino-pretty",
          options: { colorize: true },
        },
      }),
});
