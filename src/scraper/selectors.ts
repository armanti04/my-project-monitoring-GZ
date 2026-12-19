// Все селекторы и адреса портала в одном файле (риск «портал изменит страницы»).
// ВНИМАНИЕ: проверить на этапе 0 по живому порталу - при разработке портал был недоступен из сети разработчика.

export const PORTAL = {
  searchLotsPath: "/ru/search/lots",
  announcePath: (id: string) => `/ru/announce/index/${id}`,
  announceTab: (id: string, tab: "general" | "lots" | "documents") => `/ru/announce/index/${id}?tab=${tab}`,
  modalFilesPath: (announceId: string, docId: string) => `/ru/announce/actionAjaxModalShowFiles/${announceId}/${docId}`,
  searchParams: (query: string, page: number, pageSize: number) => {
    const p = new URLSearchParams();
    p.set("filter[name]", query);
    p.set("count_record", String(pageSize));
    p.set("page", String(page));
    return p;
  },
  searchByCodeParams: (code: string, page: number, pageSize: number) => {
    const p = new URLSearchParams();
    p.set("filter[enstru]", code);
    p.set("count_record", String(pageSize));
    p.set("page", String(page));
    return p;
  },
};

export const SEL = {
  /** Таблица результатов поиска лотов. */
  searchTable: "table#search-result, table.table-bordered",
  /** Признак «ничего не найдено» на странице поиска (чтобы отличить от изменения структуры). */
  emptyMarker: /(?:ничего не найдено|нет данных|записей не найдено|не найдено)/i,
  /** Ссылка на объявление в строке таблицы. */
  announceLink: 'a[href*="/announce/index/"]',
  /** Пары «подпись - значение» на странице объявления. */
  formGroup: ".form-group, tr",
  /** Таблица лотов во вкладке «Лоты». */
  lotsTable: "table",
  /** Ссылки на файлы во вкладке «Документация» и в модальном окне. */
  fileLink: 'a[href*="download"], a[href*="/files/"], a[href$=".pdf"], a[href$=".docx"], a[href$=".doc"], a[href$=".zip"], a[href$=".rar"], a[href$=".xlsx"], a[href$=".xls"]',
  /** Кнопка открытия списка файлов документа: onclick="actionModalShowFiles(announceId, docId)". */
  modalTrigger: /actionModalShowFiles\(\s*['"]?(\d+)['"]?\s*,\s*['"]?(\d+)['"]?\s*\)/,
  /** Признак страницы входа (документы закрыты без авторизации). */
  loginMarker: /(?:войти в систему|авторизац|вход в личный кабинет|ЭЦП)/i,
};

/** Подписи колонок таблиц (поиск по подстроке, регистр не важен). */
export const COLUMNS = {
  lotNumber: ["№ лота", "номер лота", "лот №", "лот"],
  announce: ["объявлени", "закупк"],
  customer: ["заказчик", "организатор"],
  title: ["наименование", "описание"],
  amount: ["сумма", "цена", "стоимост"],
  method: ["способ"],
  status: ["статус"],
  code: ["енс тру", "ктру", "код"],
  region: ["место поставки", "регион", "место оказания"],
};

/** Подписи полей на странице объявления. */
export const FIELDS = {
  number: ["номер объявления"],
  title: ["наименование объявления"],
  status: ["статус объявления"],
  publishedAt: ["дата публикации"],
  acceptStart: ["срок начала приема", "начало приема"],
  acceptEnd: ["срок окончания приема", "окончание приема"],
  method: ["способ проведения", "способ закупки"],
  customer: ["организатор", "заказчик"],
  customerBin: ["бин организатора", "бин заказчика", "бин"],
};
