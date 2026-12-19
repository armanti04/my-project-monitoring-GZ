import { describe, expect, it } from "vitest";
import { parseAnnounceGeneral, parseFileLinks, parseSearchPage } from "@/scraper/goszakup";
import { StructureError } from "@/scraper/http";

const SEARCH = `<html><body><table id="search-result" class="table table-bordered">
<thead><tr><th>№ лота</th><th>Объявление</th><th>Заказчик</th><th>Наименование и описание лота</th><th>Кол-во</th><th>Сумма, тг.</th><th>Способ закупки</th><th>Статус</th></tr></thead>
<tbody>
<tr><td>12345-ЗЦП1</td><td><a href="/ru/announce/index/987654">987654-1</a></td><td>ГУ Аппарат акима Карагандинской области</td>
<td><a href="/ru/subpriceoffer/index/1">Услуги по доступу к сети Интернет</a> услуги доступа</td><td>1</td><td>7 200 000,00</td><td>Запрос ценовых предложений</td><td>Опубликовано</td></tr>
</tbody></table></body></html>`;

describe("разбор страниц портала (C-2, C-6)", () => {
  it("разбирает таблицу поиска по названиям колонок", () => {
    const [r] = parseSearchPage(SEARCH);
    expect(r).toMatchObject({ announceId: "987654", title: "Услуги по доступу к сети Интернет", amount: 7200000, region: "Карагандинская обл.", method: "Запрос ценовых предложений" });
  });

  it("пустой результат - не ошибка", () => {
    expect(parseSearchPage("<html><body>По вашему запросу ничего не найдено</body></html>")).toEqual([]);
  });

  it("изменение структуры страницы - ошибка, а не отсутствие закупок", () => {
    expect(() => parseSearchPage("<html><body><div class='new-layout'>…</div></body></html>")).toThrow(StructureError);
  });

  it("страница объявления: даты в часовом поясе портала переводятся в UTC", () => {
    const html = `<div class="form-group"><label>Номер объявления</label><input value="987654-1"></div>
      <div class="form-group"><label>Наименование объявления</label><input value="Интернет"></div>
      <div class="form-group"><label>Срок окончания приема заявок</label><input value="2027-01-10 10:00:00"></div>`;
    const a = parseAnnounceGeneral(html, "987654", "https://goszakup.gov.kz", 5);
    expect(a.acceptEnd!.toISOString()).toBe("2027-01-10T05:00:00.000Z");
  });

  it("находит ссылки на файлы и окна со списком файлов", () => {
    const r = parseFileLinks(`<a href="https://v3bl.goszakup.gov.kz/files/download_file/1/">ТС.pdf</a><button onclick="actionModalShowFiles(987654, 55)">Файлы</button>`, "https://goszakup.gov.kz");
    expect(r.files).toHaveLength(1);
    expect(r.modals).toEqual([["987654", "55"]]);
  });
});
