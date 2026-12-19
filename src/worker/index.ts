// Фоновый процесс: планировщик сбора, наблюдение за папкой, напоминания, отправка уведомлений.
import { watch } from "chokidar";
import { prisma } from "@/lib/db";
import { getSettings, setState } from "@/lib/settings";
import { recoverStaleJobs, runNextJob } from "@/services/jobs";
import { dispatchPending } from "@/services/notify";
import { checkReminders, dailyDigest } from "@/services/reminders";
import { scheduleCollect, scheduleFolderScan } from "@/services/scheduler";
import { UPLOAD_DIR } from "@/services/folderScan";

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

async function main() {
  log("Worker запущен");
  await recoverStaleJobs();
  const s = await getSettings();

  // Наблюдение за папкой компании (только чтение) + ручные загрузки: новый файл меняет статусы без перезапуска (F-3).
  let debounce: NodeJS.Timeout | null = null;
  const trigger = () => {
    if (debounce) clearTimeout(debounce);
    debounce = setTimeout(() => scheduleFolderScan("watch").catch((e) => log("scan enqueue", e)), 3000);
  };
  const watcher = watch([s.docsDir, UPLOAD_DIR], { ignoreInitial: true, awaitWriteFinish: { stabilityThreshold: 2000 }, usePolling: process.env.WATCH_POLLING === "1" });
  watcher.on("add", trigger).on("change", trigger).on("unlink", trigger).on("error", (e) => log("watch error", e));
  await scheduleFolderScan("startup");

  let busy = false;
  let lastReminders = 0;
  let lastFolderScan = Date.now();
  let lastDigestDay = "";

  // Сигнал «жив» не зависит от длинных задач (сбор может идти минутами).
  const beat = () => setState("workerHeartbeat", new Date().toISOString()).catch(() => {});
  await beat();
  setInterval(beat, 30_000);

  setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await scheduleCollect(false);
      if (Date.now() - lastFolderScan > 10 * 60_000) {
        lastFolderScan = Date.now();
        await scheduleFolderScan("periodic");
      }
      while (await runNextJob()) {
        /* выполняем очередь по одной задаче */
      }
      if (Date.now() - lastReminders > 5 * 60_000) {
        lastReminders = Date.now();
        await checkReminders();
        const almatyHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Almaty", hour: "2-digit", hour12: false }).format(new Date()));
        const today = new Date().toISOString().slice(0, 10);
        if (almatyHour === 9 && lastDigestDay !== today) {
          lastDigestDay = today;
          await dailyDigest();
        }
      }
      await dispatchPending();
    } catch (e) {
      log("Ошибка цикла:", (e as Error).message);
    } finally {
      busy = false;
    }
  }, 10_000);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
