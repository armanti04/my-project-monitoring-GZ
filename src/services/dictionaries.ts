// Начальные справочники: ключевые слова, подсказки «Где получить», общие требования.
import { prisma } from "@/lib/db";
import { DEFAULT_KEYWORDS } from "@/core/scoring";

const SRC_PRD = "Начальный справочник из PRD. Требует проверки по официальным источникам перед запуском.";

export const HINTS = [
  {
    docType: "license_telecom", title: "Лицензия на услуги в области связи", authority: "elicense.kz через egov.kz",
    url: "https://egov.kz/cms/ru/services/pass630_mic",
    steps: ["Войти на elicense.kz с ЭЦП руководителя", "Выбрать услугу выдачи лицензии на деятельность в области связи", "Заполнить заявление и приложить документы", "Оплатить лицензионный сбор", "Дождаться решения лицензиара"],
    prepare: ["ЭЦП юридического лица", "Сведения о технических средствах и сети", "Квитанция об оплате сбора"],
    durationDays: 21, cost: "Лицензионный сбор (размер уточнить на egov.kz)",
  },
  {
    docType: "notification", title: "Уведомление о начале деятельности", authority: "elicense.kz", url: "https://elicense.kz",
    steps: ["Войти на elicense.kz с ЭЦП", "Выбрать уведомление о начале деятельности по нужному подвиду", "Подписать и отправить"],
    prepare: ["ЭЦП юридического лица"], durationDays: 1, cost: "Без оплаты (уточнить)",
  },
  {
    docType: "spectrum_permit", title: "Разрешение на использование радиочастотного спектра", authority: "elicense.kz через egov.kz", url: "https://elicense.kz",
    steps: ["Подать заявление на elicense.kz", "Пройти расчёт электромагнитной совместимости", "Получить разрешение"],
    prepare: ["ЭЦП", "Технические параметры радиоэлектронных средств"], durationDays: 30, cost: "Уточнить на egov.kz",
  },
  {
    docType: "registration_cert", title: "Справка о регистрации юридического лица", authority: "egov.kz", url: "https://egov.kz/cms/ru/services/e_084",
    steps: ["Открыть услугу на egov.kz", "Подписать запрос ЭЦП", "Скачать справку"], prepare: ["ЭЦП"], durationDays: 1, cost: "Бесплатно",
  },
  {
    docType: "legal_info", title: "Сведения о зарегистрированном юридическом лице", authority: "egov.kz", url: "https://egov.kz/cms/ru/services/e_032",
    steps: ["Открыть услугу на egov.kz", "Подписать запрос ЭЦП", "Скачать сведения"], prepare: ["ЭЦП"], durationDays: 1, cost: "Бесплатно",
  },
  {
    docType: "tax_debt", title: "Сведения о налоговой задолженности", authority: "egov.kz или сервисы kgd.gov.kz", url: "https://kgd.gov.kz",
    steps: ["Проверить задолженность в кабинете налогоплательщика", "При наличии - погасить", "Сформировать сведения об отсутствии задолженности"],
    prepare: ["ЭЦП"], durationDays: 1, cost: "Бесплатно",
  },
  {
    docType: "experience", title: "Подтверждение опыта", authority: "Свои договоры, акты, электронные счета-фактуры", url: null,
    steps: ["Собрать договоры по аналогичным услугам", "Приложить акты оказанных услуг и ЭСФ"], prepare: ["Договоры", "Акты", "ЭСФ"],
    durationDays: null, obtainable: false, cost: null,
  },
  {
    docType: "staff_doc", title: "Документы работников", authority: "Отдел кадров, учебный или сертификационный центр", url: null,
    steps: ["Проверить дипломы и сертификаты в отделе кадров", "При необходимости - направить работника на обучение/сертификацию"],
    prepare: ["Дипломы", "Сертификаты", "Трудовые договоры"], durationDays: null, cost: null,
  },
  {
    docType: "equipment", title: "Наличие оборудования", authority: "Бухгалтерия: баланс, накладные, договор аренды", url: null,
    steps: ["Сформировать ведомость основных средств", "Или заключить договор аренды оборудования"], prepare: ["Ведомость ОС", "Накладные", "Договор аренды"],
    durationDays: null, cost: null,
  },
  {
    docType: "financial", title: "Финансовая отчётность", authority: "Бухгалтерия", url: null,
    steps: ["Запросить у бухгалтерии бухгалтерский баланс за последний год"], prepare: [], durationDays: 1, cost: null,
  },
  {
    docType: "bank_guarantee", title: "Обеспечение заявки", authority: "Банк или внесение денег (способы сверить с Правилами)", url: null,
    steps: ["Выбрать способ: гарантийный денежный взнос или банковская гарантия", "Для гарантии - обратиться в банк с реквизитами закупки", "Приложить документ к заявке"],
    prepare: ["Реквизиты закупки", "Сумма обеспечения"], durationDays: 3, cost: "Комиссия банка за гарантию или замороженные средства",
  },
  {
    docType: "auth_letter", title: "Авторизационное письмо", authority: "Производитель или дистрибьютор", url: null,
    steps: ["Связаться с дистрибьютором производителя", "Запросить письмо под конкретную закупку"], prepare: ["Номер и наименование закупки"],
    durationDays: null, cost: null,
  },
];

const LAW = "Закон РК «О государственных закупках» от 01.07.2024 № 106-VIII, ст. 11; Правила осуществления госзакупок (adilet.zan.kz). Требует проверки.";
export const COMMON_REQS = [
  { type: "legal", title: "Правоспособность (регистрация юридического лица)", text: "Потенциальный поставщик должен обладать гражданской правоспособностью. Портал проверяет регистрационные данные по ГБД ЮЛ.", portalChecked: true },
  { type: "tax", title: "Отсутствие налоговой задолженности", text: "У потенциального поставщика не должно быть налоговой задолженности сверх установленного размера. Портал получает сведения из органов госдоходов.", portalChecked: true },
  { type: "bankruptcy", title: "Не подлежит банкротству или ликвидации", text: "Потенциальный поставщик не должен подлежать процедуре банкротства либо ликвидации. Проверяется порталом.", portalChecked: true },
];

export async function seedDictionaries() {
  for (const k of DEFAULT_KEYWORDS) {
    await prisma.keyword.upsert({ where: { kind_value: { kind: k.kind, value: k.value } }, create: k, update: {} });
  }
  for (const h of HINTS) {
    const data = { ...h, steps: JSON.stringify(h.steps), prepare: JSON.stringify(h.prepare), obtainable: h.obtainable ?? true, source: SRC_PRD };
    await prisma.hint.upsert({ where: { docType: h.docType }, create: data, update: {} });
  }
  for (const c of COMMON_REQS) {
    await prisma.commonRequirement.upsert({ where: { type: c.type }, create: { ...c, source: LAW }, update: {} });
  }
}

