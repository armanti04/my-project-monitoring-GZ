import { prisma, parseJson } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { enqueue } from "./jobs";

/** Ставит сбор в очередь: раз в интервал (по умолчанию 60 минут) или по кнопке. Ключ исключает дубли. */
export async function scheduleCollect(manual = false, now = new Date()): Promise<boolean> {
  const s = await getSettings();
  if (!manual && !s.collectEnabled) return false;
  const running = await prisma.job.findFirst({ where: { type: "collect", status: { in: ["queued", "running"] } } });
  if (running) return false;
  // Продолжение после сбоя: берём прогресс последней упавшей задачи.
  const lastFailed = await prisma.job.findFirst({ where: { type: "collect" }, orderBy: { createdAt: "desc" } });
  const resume = lastFailed?.status === "error" && lastFailed.progress !== "{}" ? parseJson(lastFailed.progress, null) : null;
  const bucket = Math.floor(now.getTime() / (s.collectIntervalMinutes * 60_000));
  const key = manual ? `collect:manual:${now.toISOString().slice(0, 16)}` : `collect:auto:${bucket}`;
  return enqueue("collect", key, resume ? { resume } : {});
}

export async function scheduleFolderScan(reason: string, now = new Date()): Promise<boolean> {
  const pending = await prisma.job.findFirst({ where: { type: "scan_folder", status: "queued" } });
  if (pending) return false;
  return enqueue("scan_folder", `scan:${reason}:${now.getTime()}`);
}
