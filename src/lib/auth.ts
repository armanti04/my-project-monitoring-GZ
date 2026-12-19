import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "./db";

const COOKIE = "zm_session";
const TTL_MS = 7 * 24 * 3600_000;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET не задан или слишком короткий");
    return "dev-only-secret-change-me-please";
  }
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function makeSessionToken(userId: number): string {
  const payload = Buffer.from(JSON.stringify({ u: userId, e: Date.now() + TTL_MS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readSessionToken(token: string | undefined): number | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(payload));
  const got = Buffer.from(sig);
  if (expected.length !== got.length || !timingSafeEqual(expected, got)) return null;
  try {
    const { u, e } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof u === "number" && e > Date.now() ? u : null;
  } catch {
    return null;
  }
}

export async function setSession(userId: number) {
  (await cookies()).set(COOKIE, makeSessionToken(userId), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.COOKIE_SECURE === "1",
    path: "/",
    maxAge: TTL_MS / 1000,
  });
}

export async function clearSession() {
  (await cookies()).delete(COOKIE);
}

export async function currentUser() {
  const id = readSessionToken((await cookies()).get(COOKIE)?.value);
  if (!id) return null;
  const user = await prisma.user.findUnique({ where: { id } });
  return user && user.active ? user : null;
}

/** Проверка входа на сервере. */
export async function requireUser() {
  const u = await currentUser();
  if (!u) redirect("/login");
  return u;
}

/** Проверка роли администратора на сервере. */
export async function requireAdmin() {
  const u = await requireUser();
  if (u.role !== "admin") redirect("/?denied=1");
  return u;
}
