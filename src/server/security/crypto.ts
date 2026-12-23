import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const VERSION = "v1";

function getEncryptionKey(secret = process.env.APP_ENCRYPTION_KEY): Buffer {
  if (!secret || secret.length < 32) {
    throw new Error(
      "APP_ENCRYPTION_KEY must be configured with at least 32 characters.",
    );
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

/**
 * AES-256-GCM authenticated encryption. Persist only the returned envelope;
 * never log plaintext or the encryption key.
 */
export function encryptText(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

export function decryptText(envelope: string): string {
  const [version, ivText, tagText, encryptedText] = envelope.split(".");
  if (
    version !== VERSION ||
    !ivText ||
    !tagText ||
    encryptedText === undefined
  ) {
    throw new Error("Unsupported encrypted payload format.");
  }

  const decipher = createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(ivText, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

export function encryptJson(value: unknown): string {
  return encryptText(JSON.stringify(value));
}

export function decryptJson<T>(value: string): T {
  return JSON.parse(decryptText(value)) as T;
}
