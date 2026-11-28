import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { JSDOM } from "jsdom";

test("home and mobile navigation reach both bilingual challenge and city discovery", async () => {
  for (const lang of ["en", "zh"]) {
    const file = (page) =>
      readFile(
        new URL(`../dist/${lang}/${page}index.html`, import.meta.url),
        "utf8",
      );
    const home = new JSDOM(await file(""));
    const { document } = home.window;
    assert.ok(
      document.querySelector(
        `.hero-actions a[href="/${lang}/chapters/#explore"]`,
      ),
    );
    assert.ok(
      document.querySelector(`.hero-actions a[href="/${lang}/challenges/"]`),
    );
    assert.ok(
      document.querySelector(`#mobile-nav a[href="/${lang}/challenges/"]`),
    );
    home.window.close();
    const fallback = new JSDOM(await file("challenges/"));
    const fallbackPage = fallback.window.document;
    assert.equal(
      fallbackPage.querySelector('meta[name="robots"]').content,
      "noindex",
    );
    assert.ok(
      fallbackPage.querySelector(`main a[href="/${lang}/chapters/#explore"]`),
    );
    assert.ok(
      fallbackPage.querySelector(`main a[href="/${lang}/join/#application"]`),
    );
    fallback.window.close();
  }
});
