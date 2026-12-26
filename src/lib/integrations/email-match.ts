import { createHash } from "node:crypto";

/** Normalize conservatively and hash addresses so supplier matching does not retain plaintext email PII. */
export function supplierEmailHash(raw: string): string | null {
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return null;
  return createHash("sha256").update(email).digest("hex");
}
