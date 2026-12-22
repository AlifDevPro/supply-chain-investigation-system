/**
 * Prints fresh random values for the server secrets. It writes nothing: paste the lines into `.env.local`
 * (or your host's secret manager) yourself. Rotating INTEGRATIONS_ENCRYPTION_KEY makes stored connector tokens
 * and organization OAuth app secrets unreadable, so only set it once per environment.
 */
import { randomBytes } from "node:crypto";

const lines = [
  `SESSION_SECRET=${randomBytes(48).toString("base64url")}`,
  `INTEGRATIONS_ENCRYPTION_KEY=${randomBytes(32).toString("hex")}`,
];

process.stdout.write(`${lines.join("\n")}\n`);
process.stderr.write("\nNothing was written. Copy these into .env.local or your secret manager; do not commit them.\n");
