import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import NavIcon from "@/components/NavIcon";

it("gives common portal destinations distinct icons instead of the fallback chart", () => {
  const ids = ["dashboard", "project", "allocation", "bench", "support", "bell", "calendar", "team"];
  const icons = ids.map(id => renderToStaticMarkup(createElement(NavIcon, {id})));
  expect(new Set(icons).size).toBe(ids.length);
  for (const icon of icons) expect(icon).toContain('aria-hidden="true"');
});
