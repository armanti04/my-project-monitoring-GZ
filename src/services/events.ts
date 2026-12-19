import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export interface NewEvent {
  key: string;
  objectType: "lot" | "purchase" | "doc" | "system";
  objectId?: number | null;
  type: string;
  title: string;
  oldValue?: string | null;
  newValue?: string | null;
  notify?: boolean;
}

/**
 * Создаёт событие с уникальным ключом. Повторное событие с тем же ключом игнорируется,
 * поэтому одно событие не создаётся и не отправляется дважды. Возвращает true, если событие новое.
 */
export async function createEvent(e: NewEvent): Promise<boolean> {
  try {
    await prisma.event.create({
      data: {
        key: e.key,
        objectType: e.objectType,
        objectId: e.objectId ?? null,
        type: e.type,
        title: e.title,
        oldValue: e.oldValue ?? null,
        newValue: e.newValue ?? null,
        notify: e.notify ?? true,
      },
    });
    return true;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") return false;
    throw err;
  }
}

export const EVENT_LABELS: Record<string, string> = {
  new_lot: "Новая подходящая закупка",
  lot_change: "Изменение закупки",
  deadline: "Скоро окончание приёма",
  last_order_day: "Последний день заказать документ",
  doc_expiring: "Документ истекает",
  collect_error: "Ошибка сбора",
  stale: "Нет обновлений",
  structure_changed: "Изменилась структура страницы портала",
  doc_changed: "Изменение в папке документов",
  files_changed: "Изменилась документация закупки",
  digest: "Ежедневная сводка",
  manual_status: "Ручное изменение статуса",
  stage: "Смена этапа",
};
