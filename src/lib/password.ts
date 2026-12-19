import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString("hex");
  const h = scryptSync(pw, salt, 64).toString("hex");
  return `scrypt:${salt}:${h}`;
}

export function verifyPassword(pw: string, stored: string): boolean {
  const [alg, salt, h] = stored.split(":");
  if (alg !== "scrypt" || !salt || !h) return false;
  const a = Buffer.from(h, "hex");
  const b = scryptSync(pw, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}
