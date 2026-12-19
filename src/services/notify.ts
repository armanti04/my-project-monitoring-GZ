// Отправка уведомлений в Telegram и на email. Каждое событие отправляется не более одного раза (поле sentAt).
import { prisma } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { EVENT_LABELS } from "./events";

async function sendTelegram(chatIds: string[], text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || chatIds.length === 0) return false;
  for (const chat of chatIds) {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`Telegram: ${r.status} ${await r.text()}`);
  }
  return true;
}

async function sendEmail(to: string[], subject: string, text: string) {
  if (!process.env.SMTP_HOST || to.length === 0) return false;
  const nodemailer = await import("nodemailer");
  const t = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  await t.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: to.join(", "), subject, text });
  return true;
}

/** Системные события (ошибки сбора) получают только администраторы. */
const ADMIN_ONLY = new Set(["collect_error", "stale", "structure_changed"]);

export async function dispatchPending(): Promise<{ sent: number; failed: number }> {
  const events = await prisma.event.findMany({ where: { notify: true, sentAt: null }, orderBy: { createdAt: "asc" }, take: 50 });
  if (!events.length) return { sent: 0, failed: 0 };
  const s = await getSettings();
  const users = await prisma.user.findMany({ where: { active: true } });
  const appUrl = process.env.APP_URL ?? "http://localhost:3000";
  let sent = 0;
  let failed = 0;

  for (const e of events) {
    const recipients = users.filter((u) => !ADMIN_ONLY.has(e.type) || u.role === "admin");
    const chats = [
      ...s.telegramChatIds.split(/[,\s]+/).filter(Boolean),
      ...recipients.filter((u) => u.notifyTelegram && u.telegramChatId).map((u) => u.telegramChatId!),
    ];
    const emails = recipients.filter((u) => u.notifyEmail).map((u) => u.email);
    const link = e.objectType === "lot" && e.objectId ? `\n${appUrl}/lots/${e.objectId}` : "";
    const body = [e.title, e.oldValue && e.newValue ? `Было: ${e.oldValue}\nСтало: ${e.newValue}` : e.newValue ?? "", link].filter(Boolean).join("\n");
    try {
      const tg = await sendTelegram([...new Set(chats)], body);
      const em = await sendEmail([...new Set(emails)], `[Госзакупки] ${EVENT_LABELS[e.type] ?? e.type}`, body);
      // Если каналы не настроены, событие всё равно помечается обработанным - оно видно в интерфейсе.
      await prisma.event.update({ where: { id: e.id }, data: { sentAt: new Date(), sendError: tg || em ? null : "Каналы уведомлений не настроены" } });
      sent++;
    } catch (err) {
      failed++;
      await prisma.event.update({ where: { id: e.id }, data: { sendError: (err as Error).message } });
    }
  }
  return { sent, failed };
}
