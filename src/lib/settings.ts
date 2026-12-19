import path from "node:path";
import { prisma, parseJson } from "./db";

export interface AppSettings {
  companyName: string;
  companyBin: string;
  docsDir: string;
  threshold: number;
  reviewThreshold: number;
  collectEnabled: boolean;
  collectIntervalMinutes: number;
  maxSearchPages: number;
  externalLlmEnabled: boolean;
  telegramChatIds: string;
  docExpiringDays: number;
}

export function envDefaults(): AppSettings {
  return {
    companyName: process.env.COMPANY_NAME ?? "Компания",
    companyBin: process.env.COMPANY_BIN ?? "",
    docsDir: path.resolve(process.env.COMPANY_DOCS_DIR ?? "./demo/company-docs"),
    threshold: 50,
    reviewThreshold: 25,
    collectEnabled: process.env.COLLECT_ENABLED === "1",
    collectIntervalMinutes: Number(process.env.COLLECT_INTERVAL_MINUTES ?? 60),
    maxSearchPages: 3,
    externalLlmEnabled: false,
    telegramChatIds: process.env.TELEGRAM_CHAT_IDS ?? "",
    docExpiringDays: 30,
  };
}

export async function getSettings(): Promise<AppSettings> {
  const row = await prisma.setting.findUnique({ where: { key: "app" } });
  return { ...envDefaults(), ...parseJson<Partial<AppSettings>>(row?.value, {}) };
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const cur = await getSettings();
  const next = { ...cur, ...patch };
  await prisma.setting.upsert({ where: { key: "app" }, create: { key: "app", value: JSON.stringify(next) }, update: { value: JSON.stringify(next) } });
  return next;
}

export async function getState<T>(key: string, fallback: T): Promise<T> {
  const row = await prisma.setting.findUnique({ where: { key: `state:${key}` } });
  return parseJson<T>(row?.value, fallback);
}

export async function setState(key: string, value: unknown): Promise<void> {
  const v = JSON.stringify(value);
  await prisma.setting.upsert({ where: { key: `state:${key}` }, create: { key: `state:${key}`, value: v }, update: { value: v } });
}
