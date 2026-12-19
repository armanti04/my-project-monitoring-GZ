// Очередь задач в БД: без дублей (уникальный ключ), по одной задаче за раз, продолжение после сбоя.
import { Prisma } from "@prisma/client";
import { prisma, parseJson } from "@/lib/db";
import { rematchActiveLots } from "./analysis";
import { scanFolder } from "./folderScan";
import { runCollect, type CollectProgress } from "./pipeline";

export type JobType = "collect" | "scan_folder" | "rematch";

export async function enqueue(type: JobType, key: string, payload: object = {}): Promise<boolean> {
  try {
    await prisma.job.create({ data: { type, key, payload: JSON.stringify(payload) } });
    return true;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
    throw e;
  }
}

/** Задачи, оставшиеся «running» после падения процесса, возвращаются в очередь и продолжаются с сохранённого прогресса. */
export async function recoverStaleJobs() {
  await prisma.job.updateMany({ where: { status: "running" }, data: { status: "queued" } });
}

export async function runNextJob(): Promise<boolean> {
  const job = await prisma.job.findFirst({ where: { status: "queued" }, orderBy: { createdAt: "asc" } });
  if (!job) return false;
  const claimed = await prisma.job.updateMany({ where: { id: job.id, status: "queued" }, data: { status: "running", startedAt: new Date() } });
  if (!claimed.count) return true;

  try {
    let result: unknown;
    if (job.type === "collect") {
      const resume = parseJson<{ resume?: CollectProgress }>(job.payload, {}).resume ?? null;
      const progress = job.progress !== "{}" ? parseJson<CollectProgress | null>(job.progress, null) : resume;
      result = await runCollect(progress, async (p) => {
        await prisma.job.update({ where: { id: job.id }, data: { progress: JSON.stringify(p) } });
      });
    } else if (job.type === "scan_folder") {
      const r = await scanFolder();
      const rematched = r.added || r.changed || r.removed ? await rematchActiveLots() : 0;
      result = { ...r, rematched };
    } else if (job.type === "rematch") {
      result = { rematched: await rematchActiveLots() };
    }
    await prisma.job.update({ where: { id: job.id }, data: { status: "done", result: JSON.stringify(result ?? null), finishedAt: new Date() } });
  } catch (e) {
    await prisma.job.update({ where: { id: job.id }, data: { status: "error", error: (e as Error).message, finishedAt: new Date() } });
  }
  return true;
}
