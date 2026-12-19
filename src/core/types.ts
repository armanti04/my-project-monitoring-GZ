// Общие типы и справочники статусов. Чистый модуль без зависимостей от БД.

export const REQUIREMENT_TYPES = {
  legal: "Правоспособность",
  license: "Лицензия / разрешение / уведомление",
  experience: "Опыт",
  personnel: "Персонал",
  material: "Материальные ресурсы",
  financial: "Финансовая устойчивость",
  tax: "Налоговая задолженность",
  salary: "Задолженность по зарплате",
  bankruptcy: "Банкротство или ликвидация",
  technical: "Техническое соответствие",
  other: "Прочее",
} as const;
export type RequirementType = keyof typeof REQUIREMENT_TYPES;

export const MATCH_STATUSES = {
  have: "Есть",
  partial: "Частично",
  expired: "Просрочен / истекает",
  missing: "Нет",
  portal: "Проверяется порталом",
  review: "Нужна проверка человеком",
} as const;
export type MatchStatus = keyof typeof MATCH_STATUSES;

export const VERDICTS = {
  can: "Можно участвовать",
  can_if: "Можно, если успеть дополучить документы",
  cannot: "Не проходим",
  review: "Нужна проверка",
} as const;
export type Verdict = keyof typeof VERDICTS;

export const DOC_TYPES = {
  license_telecom: "Лицензия на услуги в области связи",
  notification: "Уведомление о начале деятельности",
  spectrum_permit: "Разрешение на радиочастотный спектр",
  registration_cert: "Справка о регистрации юридического лица",
  legal_info: "Сведения о зарегистрированном юридическом лице",
  tax_debt: "Сведения о налоговой задолженности",
  contract: "Договор (подтверждение опыта)",
  act: "Акт оказанных услуг (подтверждение опыта)",
  staff_doc: "Документы работников",
  equipment: "Наличие оборудования",
  financial: "Финансовая отчётность",
  bank_guarantee: "Обеспечение заявки",
  auth_letter: "Авторизационное письмо",
  other: "Прочее",
} as const;
export type DocType = keyof typeof DOC_TYPES;

export const DOC_STATUSES = {
  valid: "Действует",
  expiring: "Истекает",
  expired: "Просрочен",
  unknown: "Срок не определён",
  needs_review: "Требует проверки",
} as const;
export type DocStatus = keyof typeof DOC_STATUSES;

export const STAGES = [
  "Новый",
  "Изучаем",
  "Собираем документы",
  "Готовим заявку",
  "Подана",
  "Выиграли",
  "Проиграли",
  "Отказались",
] as const;

export type Tone = "green" | "yellow" | "red" | "blue" | "gray";

export const MATCH_TONE: Record<MatchStatus, Tone> = {
  have: "green",
  portal: "blue",
  partial: "yellow",
  expired: "red",
  missing: "red",
  review: "yellow",
};
export const VERDICT_TONE: Record<Verdict, Tone> = {
  can: "green",
  can_if: "yellow",
  cannot: "red",
  review: "gray",
};
export const DOC_STATUS_TONE: Record<DocStatus, Tone> = {
  valid: "green",
  expiring: "yellow",
  expired: "red",
  unknown: "gray",
  needs_review: "yellow",
};

/** Документ компании в виде, нужном для сопоставления. */
export interface CompanyDocInfo {
  id: number;
  type: DocType;
  title?: string | null;
  number?: string | null;
  ownerName?: string | null;
  ownerBin?: string | null;
  issuedAt?: Date | null;
  validUntil?: Date | null;
  perpetual?: boolean;
  periodFrom?: Date | null;
  periodTo?: Date | null;
  subject?: string | null;
  path?: string;
  deleted?: boolean;
}

export interface RequirementParams {
  years?: number;
  count?: number;
  licenseKind?: "telecom" | "notification" | "spectrum";
  kind?: "bid_security" | "auth_letter";
  wholeContract?: boolean;
  [k: string]: unknown;
}

export interface RequirementInfo {
  id?: number;
  type: RequirementType;
  title: string;
  quote: string;
  fileName?: string | null;
  page?: number | null;
  params: RequirementParams;
  mandatory: boolean;
  confidence: number;
  source?: "extracted" | "common";
}

export interface HintInfo {
  docType: string;
  title: string;
  authority: string;
  url?: string | null;
  steps: string[];
  prepare: string[];
  durationDays: number | null;
  obtainable: boolean;
  cost?: string | null;
  source?: string | null;
  checkedAt?: Date | null;
}
