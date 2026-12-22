import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * AES-256-GCM envelope for connector OAuth tokens. Format: `v<keyVersion>.<iv>.<tag>.<ciphertext>` (base64url).
 * The tenant and connection id are bound as additional authenticated data, so a ciphertext copied to another
 * row or organization fails to decrypt.
 */
export const CURRENT_KEY_VERSION = 1;

export class TokenVaultError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenVaultError";
  }
}

export interface TokenVault {
  encrypt(plaintext: string, aad: string): { ciphertext: string; keyVersion: number };
  decrypt(ciphertext: string, aad: string): string;
}

export function createTokenVault(hexKey: string | undefined): TokenVault | null {
  if (!hexKey) return null;
  if (!/^[0-9a-fA-F]{64}$/.test(hexKey)) throw new TokenVaultError("Encryption key must be 32 bytes of hex.");
  const keys = new Map<number, Buffer>([[CURRENT_KEY_VERSION, Buffer.from(hexKey, "hex")]]);
  return {
    encrypt(plaintext, aad) {
      const key = keys.get(CURRENT_KEY_VERSION)!;
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(Buffer.from(aad, "utf8"));
      const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
      const tag = cipher.getAuthTag();
      const ciphertext = [`v${CURRENT_KEY_VERSION}`, iv.toString("base64url"), tag.toString("base64url"), body.toString("base64url")].join(".");
      return { ciphertext, keyVersion: CURRENT_KEY_VERSION };
    },
    decrypt(ciphertext, aad) {
      const parts = ciphertext.split(".");
      if (parts.length !== 4 || !/^v\d+$/.test(parts[0]!)) throw new TokenVaultError("Malformed token ciphertext.");
      const key = keys.get(Number(parts[0]!.slice(1)));
      if (!key) throw new TokenVaultError("Unknown encryption key version.");
      try {
        const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(parts[1]!, "base64url"));
        decipher.setAAD(Buffer.from(aad, "utf8"));
        decipher.setAuthTag(Buffer.from(parts[2]!, "base64url"));
        return Buffer.concat([decipher.update(Buffer.from(parts[3]!, "base64url")), decipher.final()]).toString("utf8");
      } catch {
        throw new TokenVaultError("Token ciphertext failed authentication.");
      }
    },
  };
}

export function connectionAad(tenantId: string, connectionId: string): string {
  return `sci:connection:${tenantId}:${connectionId}`;
}
