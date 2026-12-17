import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "crypto";

const PREFIX = "enc:v1:";

function keyBytes(): Buffer | null {
  const raw = process.env.DATA_ENCRYPTION_KEY || process.env.AUTH_SECRET;
  if (!raw) return null;
  return createHash("sha256").update(raw).digest();
}

export function isEncrypted(value: string | null | undefined): boolean {
  return Boolean(value && value.startsWith(PREFIX));
}

/** AES-256-GCM. Empty strings stay empty. Already-encrypted values pass through. */
export function encryptField(value: string | null | undefined): string {
  if (value == null) return "";
  if (value === "") return "";
  if (isEncrypted(value)) return value;
  const key = keyBytes();
  if (!key) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("DATA_ENCRYPTION_KEY missing");
    }
    return value;
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${enc.toString("base64url")}`;
}

export function decryptField(value: string | null | undefined): string {
  if (value == null) return "";
  if (!isEncrypted(value)) return value;
  const key = keyBytes();
  if (!key) return "";
  try {
    const parts = value.slice(PREFIX.length).split(":");
    if (parts.length !== 3) return "";
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivB64, "base64url")
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return "";
  }
}

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
