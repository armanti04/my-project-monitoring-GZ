// Схема: сбор -> отбор -> скачивание и чтение документов -> извлечение требований -> сравнение -> события.
import { prisma } from "@/lib/db";
import { getSettings, setState } from "@/lib/settings";
import { scoreLot, type KeywordRule, type ScoringConfig } from "@/core/scoring";
import { VERDICTS, type Verdict } from "@/core/types";
import { fmtDateTime, fmtMoney } from "@/lib/format";
import { createGoszakupAdapter, type Adapter, type AnnounceInfo, type AnnounceLot, type SearchRow } from "@/scraper/goszakup";
import { BlockedError, StructureError } from "@/scraper/http";
import { analyzeLot } from "./analysis";
import { createEvent } from "./events";
import { ingestTenderFile } from "./tenderFiles";

export async function loadScoring(): Promise<ScoringConfig> {
  const s = await getSettings();
  const kws = await prisma.keyword.findMany();
  return { keywords: kws.map((k) => ({ kind: k.kind as KeywordRule["kind"], value: k.value, weight: k.weight })), threshold: s.threshold, reviewThreshold: s.reviewThreshold };
}

/** Сохраняет закупку и лот без дублей (уникальные номер закупки и номер лота) и фиксирует изменения (C-7). */
export async function upsertPurchaseAndLot(info: AnnounceInfo & { source?: string }, lot: AnnounceLot, cfg: ScoringConfig) {
  const existing = await prisma.purchase.findUnique({ where: { number: info.number } });
  const pData = {
    externalId: info.externalId, title: info.title, customerName: info.customerName, customerBin: info.customerBin,
    method: info.method, status: info.status, publishedAt: info.publishedAt, acceptStart: info.acceptStart, acceptEnd: info.acceptEnd, url: info.url,
  };
  const purchase = existing
    ? await prisma.purchase.update({ where: { id: existing.id }, data: pData })
    : await prisma.purchase.create({ data: { number: info.number, source: info.source ?? "goszakup", ...pData } });

  const score = scoreLot(lot, cfg);
  const prevLot = await prisma.lot.findUnique({ where: { purchaseId_lotNumber: { purchaseId: purchase.id, lotNumber: lot.lotNumber } } });
  const lData = {
    title: lot.title, description: lot.description, code: lot.code, amount: lot.amount, region: lot.region,
    score: score.score, scoreReasons: JSON.stringify(score.reasons), relevance: score.relevance,
  };
  const saved = prevLot
    ? await prisma.lot.update({ where: { id: prevLot.id }, data: lData })
    : await prisma.lot.create({ data: { purchaseId: purchase.id, lotNumber: lot.lotNumber, ...lData } });

  // Изменения срока, суммы, статуса: одно событие на каждое новое значение.
  const changes: string[] = [];
  if (existing && prevLot && saved.relevance !== "reject") {
    const track = async (field: string, label: string, oldV: string, newV: string) => {
      if (oldV === newV) return;
      changes.push(field);
      await createEvent({
        key: `lot_change:${saved.id}:${field}:${newV}`, objectType: "lot", objectId: saved.id, type: "lot_change",
        title: `${label} изменён(а): ${info.number} «${lot.title}»`, oldValue: oldV, newValue: newV,
      });
    };
    await track("acceptEnd", "Срок окончания приёма", fmtDateTime(existing.acceptEnd), fmtDateTime(purchase.acceptEnd));
    await track("amount", "Сумма", fmtMoney(prevLot.amount), fmtMoney(saved.amount));
    await track("status", "Статус", existing.status ?? "-", purchase.status ?? "-");
  }
  return { purchase, lot: saved, isNew: !prevLot, changes };
}

export async function emitNewLotEvent(lotId: number) {
  const lot = await prisma.lot.findUniqueOrThrow({ where: { id: lotId }, include: { purchase: true, requirements: { include: { match: true } } } });
  if (lot.relevance !== "match") return;
  const missing = lot.requirements.filter((r) => r.mandatory && r.match && ["missing", "expired", "partial"].includes(r.match.manualStatus ?? r.match.status)).map((r) => r.title);
  await createEvent({
    key: `new_lot:${lot.id}`, objectType: "lot", objectId: lot.id, type: "new_lot",
    title: `Новая закупка: ${lot.purchase.number} «${lot.title}»`,
    newValue: [
      `Сумма: ${fmtMoney(lot.amount)}`,
      `Окончание приёма: ${fmtDateTime(lot.purchase.acceptEnd)}`,
      `Итог: ${lot.verdict ? VERDICTS[lot.verdict as Verdict] : "анализ не выполнен"}`,
      missing.length ? `Не хватает: ${missing.join(", ")}` : "",
    ].filter(Boolean).join("\n"),
  });
}

export interface CollectProgress {
  queries: string[];
  queryIndex: number;
  page: number;
  doneAnnounces: string[];
}

/** Один проход сбора. Прогресс сохраняется, поэтому после сбоя проход продолжается с места остановки (C-4). */
export async function runCollect(progress: CollectProgress | null, saveProgress: (p: CollectProgress) => Promise<void>, adapter: Adapter = createGoszakupAdapter()) {
  const s = await getSettings();
  const cfg = await loadScoring();
  const queries = progress?.queries ?? [
    ...cfg.keywords.filter((k) => k.kind === "code").map((k) => `code:${k.value}`),
    ...cfg.keywords.filter((k) => k.kind === "ru" || k.kind === "kk").map((k) => k.value),
  ];
  const p: CollectProgress = progress ?? { queries, queryIndex: 0, page: 1, doneAnnounces: [] };
  const stats = { pages: 0, rows: 0, relevant: 0, newLots: 0, updated: 0, files: 0, errors: [] as string[] };

  try {
    for (; p.queryIndex < p.queries.length; p.queryIndex++, p.page = 1) {
      const q = p.queries[p.queryIndex];
      for (; p.page <= s.maxSearchPages; p.page++) {
        const rows: SearchRow[] = await adapter.search(q.startsWith("code:") ? { code: q.slice(5) } : { text: q }, p.page);
        stats.pages++;
        stats.rows += rows.length;
        const relevant = rows.filter((r) => scoreLot(r, cfg).relevance !== "reject");
        const announces = [...new Set(relevant.map((r) => r.announceId))].filter((a) => !p.doneAnnounces.includes(a));
        for (const aid of announces) {
          await processAnnounce(adapter, aid, cfg, relevant.filter((r) => r.announceId === aid), stats);
          p.doneAnnounces.push(aid);
          await saveProgress(p);
        }
        await saveProgress(p);
        if (rows.length < 50) break;
      }
    }
    await setState("lastCollectOk", new Date().toISOString());
    await setState("lastCollectStats", stats);
    return stats;
  } catch (e) {
    const err = e as Error;
    const hourKey = new Date().toISOString().slice(0, 13);
    if (err instanceof StructureError) {
      await createEvent({ key: `structure:${hourKey}`, objectType: "system", type: "structure_changed", title: `Изменилась структура страницы портала: ${err.message}` });
    } else {
      await createEvent({ key: `collect_error:${hourKey}`, objectType: "system", type: "collect_error", title: `Ошибка сбора${err instanceof BlockedError ? " (блокировка)" : ""}: ${err.message}` });
    }
    await setState("lastCollectError", { at: new Date().toISOString(), message: err.message });
    throw e;
  }
}

async function processAnnounce(adapter: Adapter, aid: string, cfg: ScoringConfig, rows: SearchRow[], stats: { relevant: number; newLots: number; updated: number; files: number; errors: string[] }) {
  const { info, lots, files, filesNeedLogin } = await adapter.announce(aid);
  const candidates: AnnounceLot[] = lots.length
    ? lots
    : rows.map((r) => ({ lotNumber: r.lotNumber, title: r.title, description: r.description, code: r.code, amount: r.amount, customerName: r.customerName, region: r.region }));

  const touched: { id: number; isNew: boolean }[] = [];
  for (const l of candidates) {
    const row = rows.find((r) => r.lotNumber === l.lotNumber);
    const merged: AnnounceLot = { ...l, code: l.code ?? row?.code ?? null, region: l.region ?? row?.region ?? null };
    const res = await upsertPurchaseAndLot(info, merged, cfg);
    if (res.lot.relevance === "reject") continue;
    stats.relevant++;
    if (res.isNew) stats.newLots++;
    else stats.updated++;
    touched.push({ id: res.lot.id, isNew: res.isNew });
  }
  if (!touched.length) return;

  const purchase = await prisma.purchase.findUniqueOrThrow({ where: { number: info.number } });
  if (filesNeedLogin) {
    await prisma.tenderFile.upsert({
      where: { id: (await prisma.tenderFile.findFirst({ where: { purchaseId: purchase.id, status: "needs_login" } }))?.id ?? -1 },
      create: { purchaseId: purchase.id, name: "Документация закупки", status: "needs_login", error: "Файлы недоступны без входа на портал. Загрузите их вручную в карточке лота." },
      update: {},
    });
  }

  let filesChanged = false;
  for (const f of files) {
    try {
      const d = await adapter.download(f.url);
      if (d.needsLogin) {
        await prisma.tenderFile.create({ data: { purchaseId: purchase.id, name: f.name, url: f.url, status: "needs_login", error: "Файл недоступен без входа. Загрузите вручную." } });
        continue;
      }
      const r = await ingestTenderFile({ purchaseId: purchase.id, name: d.fileName ?? f.name, buf: d.buf, url: f.url });
      if (r.changed) {
        filesChanged = true;
        stats.files++;
      }
    } catch (e) {
      stats.errors.push(`${f.name}: ${(e as Error).message}`);
      await prisma.tenderFile.create({ data: { purchaseId: purchase.id, name: f.name, url: f.url, status: "error", error: (e as Error).message } });
    }
  }

  for (const t of touched) {
    const lot = await prisma.lot.findUniqueOrThrow({ where: { id: t.id } });
    if (filesChanged || !lot.analyzedAt) await analyzeLot(t.id);
    if (filesChanged && !t.isNew) {
      await createEvent({ key: `files_changed:${t.id}:${Date.now()}`, objectType: "lot", objectId: t.id, type: "files_changed", title: `Изменилась документация: ${info.number} «${lot.title}»` });
    }
    if (t.isNew) await emitNewLotEvent(t.id);
  }
}
