import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Library } from "./Library";

test("shows both complete Bombora game-design series with official pages and local covers", () => {
  const html = renderToStaticMarkup(<Library />);
  const ids = [...html.matchAll(/href="https:\/\/bombora\.ru\/book\/(\d+)\//g)].map((match) => match[1]!);

  expect(ids).toHaveLength(45);
  expect(new Set(ids).size).toBe(45);
  expect(ids).toContain("188239");
  expect(ids).toContain("54541");
  expect(ids).toContain("187009");
  expect(ids).toContain("44063");
  expect(html.match(/class="library-shelf"/g)).toHaveLength(2);
  expect(html.match(/<img src="\/media\/bombora-\d+\.jpg"/g)).toHaveLength(45);
});

test("keeps the school offer and an author-question preview for every book", () => {
  const html = renderToStaticMarkup(<Library />);

  expect(html).toContain("скидка 25%");
  expect(html).toContain("есть шанс получить книгу бесплатно");
  expect(html.match(/Спросить автора/g)).toHaveLength(45);
  expect(html.match(/Предпросмотр: вопрос не будет отправлен/g)).toHaveLength(45);
  expect(html.match(/<button type="button" disabled="">Отправить<\/button>/g)).toHaveLength(45);
});
