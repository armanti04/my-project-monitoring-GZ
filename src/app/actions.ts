"use server";
// Все изменения данных. Роль проверяется на сервере в каждом действии.
import { promises as fs } from "node:fs";
import path from "node:path";
import { redirect } from "next/navigation";
import { clearSession, requireAdmin, requireUser, setSession } from "@/lib/auth";
import { prisma, parseJson } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/password";
import { saveSettings } from "@/lib/settings";
import { scoreLot } from "@/core/scoring";
import { MATCH_STATUSES, STAGES } from "@/core/types";
import { analyzeLot, matchLot, rematchActiveLots } from "@/services/analysis";
import { createEvent } from "@/services/events";
import { UPLOAD_DIR, refreshDocStatuses, scanFolder } from "@/services/folderScan";
import { loadScoring } from "@/services/pipeline";
import { scheduleCollect } from "@/services/scheduler";
import { ingestTenderFile } from "@/services/tenderFiles";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const num = (f: FormData, k: string) => {
  const v = str(f, k);
  return v === "" ? null : Number(v);
};
const back = (to: string, msg: string): never => redirect(`${to}${to.includes("?") ? "&" : "?"}msg=${encodeURIComponent(msg)}`);
const safeName = (n: string) => path.basename(n).replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 150) || "file";

// ---------- Вход ----------
export async function loginAction(f: FormData) {
  const user = await prisma.user.findUnique({ where: { email: str(f, "email").toLowerCase() } });
  if (!user || !user.active || !verifyPassword(str(f, "password"), user.passwordHash)) redirect("/login?error=1");
  await setSession(user.id);
  redirect("/");
}

export async function logoutAction() {
  await clearSession();
  redirect("/login");
}

// ---------- Сбор и папка ----------
export async function runCollectNowAction(f: FormData) {
  await requireUser();
  const ok = await scheduleCollect(true);
  back(str(f, "back") || "/system", ok ? "Сбор поставлен в очередь, его выполнит фоновый процесс" : "Сбор уже выполняется или стоит в очереди");
}

export async function rescanFolderAction(f: FormData) {
  await requireUser();
  const r = await scanFolder();
  const n = await rematchActiveLots();
  back(str(f, "back") || "/documents", `Папка просканирована: всего ${r.total}, новых ${r.added}, изменённых ${r.changed}, удалённых ${r.removed}, ошибок ${r.errors}. Пересчитано лотов: ${n}`);
}

/** Загрузка документа компании: файл сохраняется в data/uploads, папка компании не изменяется. */
export async function uploadCompanyDocAction(f: FormData) {
  await requireUser();
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) back("/documents", "Выберите файл");
  const fl = file as File;
  await fs.mkdir(UPLOAD_DIR, { recursive: true });
  await fs.writeFile(path.join(UPLOAD_DIR, `${Date.now()}_${safeName(fl.name)}`), Buffer.from(await fl.arrayBuffer()));
  await scanFolder();
  await rematchActiveLots();
  back("/documents", `Документ «${fl.name}» загружен и распознан`);
}

export async function editCompanyDocAction(f: FormData) {
  const u = await requireUser();
  const id = Number(str(f, "id"));
  const doc = await prisma.companyDoc.findUniqueOrThrow({ where: { id } });
  const manual = parseJson<Record<string, unknown>>(doc.manual, {});
  // Значение, совпадающее с распознанным, убирает ручную правку; отличающееся - сохраняет её.
  for (const k of ["type", "number", "ownerName", "ownerBin", "subject", "title"]) {
    const v = str(f, k);
    const raw = String((doc as Record<string, unknown>)[k] ?? "");
    if (v === raw) delete manual[k];
    else manual[k] = v || null;
  }
  const almatyDay = (d: Date | null) => (d ? new Date(d.getTime() + 5 * 3600_000).toISOString().slice(0, 10) : "");
  for (const k of ["issuedAt", "validUntil", "periodFrom", "periodTo"]) {
    const v = str(f, k);
    if (v === almatyDay((doc as Record<string, unknown>)[k] as Date | null)) delete manual[k];
    else manual[k] = v ? new Date(`${v}T00:00:00+05:00`).toISOString() : null;
  }
  manual.perpetual = f.get("perpetual") === "on";
  if (manual.perpetual === doc.perpetual) delete manual.perpetual;
  manual.editedBy = u.name;
  manual.editedAt = new Date().toISOString();
  await prisma.companyDoc.update({ where: { id }, data: { manual: JSON.stringify(manual) } });
  await refreshDocStatuses();
  await rematchActiveLots();
  back(`/documents/${id}`, "Ручные правки сохранены. Они не будут перезаписаны при повторном сканировании");
}

export async function resetCompanyDocManualAction(f: FormData) {
  await requireUser();
  const id = Number(str(f, "id"));
  await prisma.companyDoc.update({ where: { id }, data: { manual: "{}" } });
  await refreshDocStatuses();
  await rematchActiveLots();
  back(`/documents/${id}`, "Ручные правки сброшены");
}

// ---------- Лот ----------
export async function setMatchStatusAction(f: FormData) {
  const u = await requireUser();
  const reqId = Number(str(f, "requirementId"));
  const status = str(f, "status");
  const req = await prisma.requirement.findUniqueOrThrow({ where: { id: reqId }, include: { match: true } });
  const manualStatus = status === "auto" ? null : status in MATCH_STATUSES ? status : null;
  await prisma.match.upsert({
    where: { requirementId: reqId },
    create: { requirementId: reqId, status: "review", explanation: "", manualStatus, manualNote: str(f, "note") || null, changedBy: u.name, changedAt: new Date() },
    update: { manualStatus, manualNote: str(f, "note") || null, changedBy: u.name, changedAt: new Date() },
  });
  await createEvent({
    key: `manual_status:${reqId}:${Date.now()}`, objectType: "lot", objectId: req.lotId, type: "manual_status", notify: false,
    title: `${u.name}: статус «${req.title}» → ${manualStatus ? MATCH_STATUSES[manualStatus as keyof typeof MATCH_STATUSES] : "автоматический"}`,
    oldValue: req.match?.manualStatus ?? req.match?.status ?? null, newValue: manualStatus,
  });
  await matchLot(req.lotId);
  back(`/lots/${req.lotId}`, "Статус требования изменён");
}

export async function reanalyzeLotAction(f: FormData) {
  await requireUser();
  const id = Number(str(f, "lotId"));
  await analyzeLot(id);
  back(`/lots/${id}`, "Требования извлечены заново и сопоставлены с документами");
}

/** Ручная загрузка документации, если файл недоступен без входа (D-5). */
export async function uploadTenderFileAction(f: FormData) {
  await requireUser();
  const lotId = Number(str(f, "lotId"));
  const lot = await prisma.lot.findUniqueOrThrow({ where: { id: lotId } });
  const file = f.get("file");
  if (!(file instanceof File) || file.size === 0) back(`/lots/${lotId}`, "Выберите файл");
  const fl = file as File;
  await ingestTenderFile({ purchaseId: lot.purchaseId, lotId, name: safeName(fl.name), buf: Buffer.from(await fl.arrayBuffer()), manual: true });
  await prisma.tenderFile.updateMany({ where: { purchaseId: lot.purchaseId, status: "needs_login" }, data: { status: "replaced" } });
  await analyzeLot(lotId);
  back(`/lots/${lotId}`, `Файл «${fl.name}» загружен, требования извлечены`);
}

export async function setStageAction(f: FormData) {
  const u = await requireUser();
  const lotId = Number(str(f, "lotId"));
  const stage = str(f, "stage");
  if (!(STAGES as readonly string[]).includes(stage)) back(`/lots/${lotId}`, "Неизвестный этап");
  const lot = await prisma.lot.findUniqueOrThrow({ where: { id: lotId } });
  const assigneeId = num(f, "assigneeId");
  await prisma.lot.update({ where: { id: lotId }, data: { stage, ...(f.has("assigneeId") ? { assigneeId } : {}) } });
  if (lot.stage !== stage) {
    await createEvent({ key: `stage:${lotId}:${Date.now()}`, objectType: "lot", objectId: lotId, type: "stage", notify: false, title: `${u.name}: этап «${lot.stage}» → «${stage}»`, oldValue: lot.stage, newValue: stage });
  }
  back(str(f, "back") || `/lots/${lotId}`, "Сохранено");
}

export async function addCommentAction(f: FormData) {
  const u = await requireUser();
  const lotId = Number(str(f, "lotId"));
  const text = str(f, "text");
  if (text) await prisma.comment.create({ data: { lotId, userId: u.id, text: text.slice(0, 5000) } });
  back(`/lots/${lotId}`, "Комментарий добавлен");
}

export async function createTaskAction(f: FormData) {
  await requireUser();
  const due = str(f, "dueDate");
  await prisma.task.create({
    data: {
      title: str(f, "title") || "Получить документ",
      docType: str(f, "docType") || null,
      lotId: num(f, "lotId"),
      assigneeId: num(f, "assigneeId"),
      dueDate: due ? new Date(`${due}T18:00:00+05:00`) : null,
    },
  });
  back(str(f, "back") || "/missing", "Задача создана");
}

export async function toggleTaskAction(f: FormData) {
  await requireUser();
  const id = Number(str(f, "id"));
  const t = await prisma.task.findUniqueOrThrow({ where: { id } });
  await prisma.task.update({ where: { id }, data: { state: t.state === "open" ? "done" : "open" } });
  back(str(f, "back") || "/missing", t.state === "open" ? "Задача выполнена" : "Задача снова открыта");
}

// ---------- Ключевые слова ----------
async function rescoreAll() {
  const cfg = await loadScoring();
  const lots = await prisma.lot.findMany({ where: { scoreReasons: { not: '["Демо-история участия"]' } } });
  let changed = 0;
  for (const l of lots) {
    const s = scoreLot(l, cfg);
    if (s.score !== l.score || s.relevance !== l.relevance) changed++;
    await prisma.lot.update({ where: { id: l.id }, data: { score: s.score, relevance: s.relevance, scoreReasons: JSON.stringify(s.reasons) } });
  }
  return changed;
}

export async function addKeywordAction(f: FormData) {
  await requireUser();
  const kind = str(f, "kind");
  const value = str(f, "value");
  const weight = num(f, "weight") ?? 30;
  if (!["code", "ru", "kk", "minus"].includes(kind) || !value) back("/keywords", "Заполните тип и значение");
  await prisma.keyword.upsert({ where: { kind_value: { kind, value } }, create: { kind, value, weight }, update: { weight } });
  const n = await rescoreAll();
  back("/keywords", `Добавлено «${value}». Пересчитано баллов, изменилось: ${n}`);
}

export async function updateKeywordAction(f: FormData) {
  await requireUser();
  await prisma.keyword.update({ where: { id: Number(str(f, "id")) }, data: { weight: num(f, "weight") ?? 0 } });
  const n = await rescoreAll();
  back("/keywords", `Вес сохранён. Изменилось лотов: ${n}`);
}

export async function deleteKeywordAction(f: FormData) {
  await requireUser();
  await prisma.keyword.delete({ where: { id: Number(str(f, "id")) } });
  const n = await rescoreAll();
  back("/keywords", `Удалено. Изменилось лотов: ${n}`);
}

export async function saveThresholdsAction(f: FormData) {
  await requireUser();
  const threshold = num(f, "threshold") ?? 50;
  const reviewThreshold = num(f, "reviewThreshold") ?? 25;
  if (reviewThreshold > threshold) back("/keywords", "Порог «На проверку» должен быть не больше порога отбора");
  await saveSettings({ threshold, reviewThreshold });
  const n = await rescoreAll();
  back("/keywords", `Пороги сохранены. Изменилось лотов: ${n}`);
}

// ---------- Справочники (администратор) ----------
export async function saveHintAction(f: FormData) {
  await requireAdmin();
  const id = Number(str(f, "id"));
  const lines = (k: string) => JSON.stringify(str(f, k).split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
  await prisma.hint.update({
    where: { id },
    data: {
      title: str(f, "title"), authority: str(f, "authority"), url: str(f, "url") || null, steps: lines("steps"), prepare: lines("prepare"),
      durationDays: num(f, "durationDays"), obtainable: f.get("obtainable") === "on", cost: str(f, "cost") || null, source: str(f, "source") || null,
      checkedAt: f.get("checked") === "on" ? new Date() : undefined,
    },
  });
  await rematchActiveLots();
  back("/hints", "Подсказка сохранена, итоги лотов пересчитаны");
}

export async function saveCommonReqAction(f: FormData) {
  await requireAdmin();
  await prisma.commonRequirement.update({
    where: { id: Number(str(f, "id")) },
    data: { title: str(f, "title"), text: str(f, "text"), source: str(f, "source"), portalChecked: f.get("portalChecked") === "on", mandatory: f.get("mandatory") === "on" },
  });
  back("/settings", "Общее требование сохранено. Новые значения применятся при следующем анализе лотов");
}

export async function saveSettingsAction(f: FormData) {
  await requireAdmin();
  await saveSettings({
    companyName: str(f, "companyName"),
    companyBin: str(f, "companyBin").replace(/\D/g, ""),
    docsDir: str(f, "docsDir"),
    collectEnabled: f.get("collectEnabled") === "on",
    collectIntervalMinutes: Math.max(30, num(f, "collectIntervalMinutes") ?? 60),
    maxSearchPages: Math.min(10, Math.max(1, num(f, "maxSearchPages") ?? 3)),
    telegramChatIds: str(f, "telegramChatIds"),
    docExpiringDays: num(f, "docExpiringDays") ?? 30,
    externalLlmEnabled: f.get("externalLlmEnabled") === "on",
  });
  await refreshDocStatuses();
  await rematchActiveLots();
  back("/settings", "Настройки сохранены");
}

// ---------- Пользователи ----------
export async function createUserAction(f: FormData) {
  await requireAdmin();
  const email = str(f, "email").toLowerCase();
  const pw = str(f, "password");
  if (!email || pw.length < 8) back("/users", "Укажите email и пароль не короче 8 символов");
  if (await prisma.user.findUnique({ where: { email } })) back("/users", "Пользователь с таким email уже есть");
  await prisma.user.create({ data: { name: str(f, "name") || email, email, passwordHash: hashPassword(pw), role: str(f, "role") === "admin" ? "admin" : "manager" } });
  back("/users", "Пользователь создан");
}

export async function updateUserAction(f: FormData) {
  const admin = await requireAdmin();
  const id = Number(str(f, "id"));
  const role = str(f, "role") === "admin" ? "admin" : "manager";
  const active = f.get("active") === "on";
  if (id === admin.id && (role !== "admin" || !active)) back("/users", "Нельзя снять с себя роль администратора или отключить себя");
  const pw = str(f, "password");
  if (pw && pw.length < 8) back("/users", "Пароль не короче 8 символов");
  await prisma.user.update({ where: { id }, data: { role, active, ...(pw ? { passwordHash: hashPassword(pw) } : {}) } });
  back("/users", "Пользователь обновлён");
}

export async function updateProfileAction(f: FormData) {
  const u = await requireUser();
  const pw = str(f, "password");
  if (pw && pw.length < 8) back("/profile", "Пароль не короче 8 символов");
  await prisma.user.update({
    where: { id: u.id },
    data: {
      name: str(f, "name") || u.name,
      telegramChatId: str(f, "telegramChatId") || null,
      notifyTelegram: f.get("notifyTelegram") === "on",
      notifyEmail: f.get("notifyEmail") === "on",
      ...(pw ? { passwordHash: hashPassword(pw) } : {}),
    },
  });
  back("/profile", "Настройки уведомлений сохранены");
}
