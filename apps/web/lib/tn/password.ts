import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
export const passwordMin = 12;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(password, salt, 64) as Buffer;
  return `${salt}:${hash.toString("hex")}`;
}

export async function checkPassword(password: string, stored?: string) {
  const [salt, digest] = (stored ?? "").split(":");
  const expected = digest ? Buffer.from(digest, "hex") : Buffer.alloc(64);
  const actual = await derive(password, salt || "kours-missing-account", 64) as Buffer;
  return expected.length === actual.length && timingSafeEqual(actual, expected) && Boolean(stored);
}
