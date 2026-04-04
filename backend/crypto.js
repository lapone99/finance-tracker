import crypto from "node:crypto";

function getKeyMaterial() {
  const seed = process.env.APP_ENCRYPTION_KEY || "northstar-dev-encryption-key";
  return crypto.createHash("sha256").update(seed).digest();
}

export function encryptValue(value) {
  if (!value) {
    return "";
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getKeyMaterial(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptValue(value) {
  if (!value) {
    return "";
  }

  const [ivEncoded, tagEncoded, payloadEncoded] = String(value).split(".");
  if (!ivEncoded || !tagEncoded || !payloadEncoded) {
    return "";
  }

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getKeyMaterial(),
    Buffer.from(ivEncoded, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagEncoded, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payloadEncoded, "base64url")),
    decipher.final()
  ]);
  return decrypted.toString("utf8");
}
