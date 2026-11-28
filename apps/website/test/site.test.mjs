import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { resolve, dirname } from "node:path";
import { JSDOM } from "jsdom";
import sharp from "sharp";
const dist = resolve(import.meta.dirname, "../dist");
const langs = ["en", "zh"];
const pages = [
  "",
  "practice",
  "chapters",
  "join",
  "partners",
  "governance",
  "resources",
];
const load = (lang, page) =>
  readFile(resolve(dist, lang, page, "index.html"), "utf8");
test("14 localized documents have one h1, correct language and reciprocal alternates", async () => {
  for (const lang of langs)
    for (const page of pages) {
      const text = await load(lang, page);
      assert.equal((text.match(/<h1\b/g) || []).length, 1);
      assert.ok(text.includes(`lang="${lang === "zh" ? "zh-CN" : "en"}"`));
      for (const other of langs)
        assert.ok(
          text.includes(
            `hreflang="${other === "zh" ? "zh-CN" : "en"}" href="https://createx.us/${other}/${page ? page + "/" : ""}"`,
          ),
        );
    }
});
test("every internal link, asset and fragment resolves to a real target", async () => {
  for (const lang of langs)
    for (const page of pages) {
      const html = await load(lang, page);
      for (const [, ref] of html.matchAll(/(?:href|src)="([^"<>]+)"/g)) {
        if (!ref.startsWith("/") && !ref.startsWith("#")) continue;
        const [pathWithQuery, fragment] = ref.split("#");
        const path = pathWithQuery.split("?")[0];
        // These exact routes belong to the separate production operations Worker.
        // Static release smoke verifies the real delegation on both public hosts.
        if (path === "/portal/") {
          const u = new URL(ref.replaceAll("&amp;", "&"), "https://createx.us");
          assert.ok(["zh", "en"].includes(u.searchParams.get("lang")), ref);
          assert.ok(["myTasks", "hub", "launchCity"].includes(u.searchParams.get("view")), ref);
          continue;
        }
        if (/^\/(zh|en)\/cities\/$/.test(path)) {
          assert.ok(fragment === "participate", ref);
          continue;
        }
        let file = path
          ? resolve(dist, "." + path)
          : resolve(dist, lang, page, "index.html");
        if ((await stat(file)).isDirectory())
          file = resolve(file, "index.html");
        assert.ok((await stat(file)).isFile(), ref);
        if (fragment) {
          const target = await readFile(file, "utf8");
          assert.ok(
            target.includes(`id="${fragment}"`),
            `${lang}/${page}: missing ${ref}`,
          );
        }
      }
    }
});
test("public download templates are complete, localized and exclude signing drafts", async () => {
  for (const lang of langs)
    for (const slug of [
      "overview",
      "application",
      "chapter-checklist",
      "collaboration",
    ]) {
      const t = await readFile(
        resolve(dist, `downloads/createx-${slug}-${lang}.txt`),
        "utf8",
      );
      assert.ok(t.length > 200);
      assert.ok(!t.includes("[填写联系人]"));
      assert.ok(!t.includes("BEGIN PRIVATE KEY"));
      if (slug === "application")
        assert.ok(
          t.includes(lang === "zh" ? "尚未接入" : "not yet been connected"),
        );
    }
});
test("public site distinguishes proposals from issued rights and achieved scale", async () => {
  for (const lang of langs) {
    const home = await load(lang, "");
    assert.ok(
      home.includes(
        lang === "zh" ? "不是已经实现的规模" : "not our current footprint",
      ),
    );
    const governance = await load(lang, "governance");
    assert.ok(
      governance.includes(
        lang === "zh" ? "不证明已发行" : "does not establish issuance",
      ),
    );
    assert.ok(
      governance.includes(
        lang === "zh" ? "不当然形成母子公司" : "does not establish a parent",
      ),
    );
    const join = await load(lang, "join");
    assert.ok(
      join.includes(lang === "zh" ? "不向网站发送" : "No application is sent"),
    );
    assert.ok(!join.includes("mailto:"));
    assert.ok(!join.includes('action="http'));
  }
});
test("release directory contains only website assets and no private source material", async () => {
  const allowed = new Set([
    "index.html",
    "404.html",
    "_headers",
    "_redirects",
    "robots.txt",
    "sitemap.xml",
    "assets",
    "downloads",
    "data",
    "en",
    "zh",
  ]);
  for (const name of await readdir(dist)) assert.ok(allowed.has(name), name);
  async function walk(dir) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = resolve(dir, e.name);
      if (e.isDirectory()) await walk(p);
      else {
        assert.ok(!/\.(docx|pdf|zip|env|pptx)$/.test(e.name), p);
        assert.ok(!/(secret|testdata|credential)/i.test(e.name));
      }
    }
  }
  await walk(dist);
  assert.ok(dirname(dist).endsWith("website"));
});
test("semantic headings, labels, IDs and page-specific descriptions are valid", async () => {
  for (const lang of langs) {
    const descriptions = new Set();
    for (const page of pages) {
      const dom = new JSDOM(await load(lang, page));
      const d = dom.window.document;
      const ids = [...d.querySelectorAll("[id]")].map((e) => e.id);
      assert.equal(
        ids.length,
        new Set(ids).size,
        `${lang}/${page} duplicate id`,
      );
      let previous = 0;
      for (const h of d.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
        const level = Number(h.tagName[1]);
        assert.ok(
          level <= previous + 1,
          `${lang}/${page}: heading jump ${h.textContent}`,
        );
        previous = level;
      }
      for (const e of d.querySelectorAll("input,select,textarea"))
        assert.ok(d.querySelector(`label[for="${e.id}"]`));
      descriptions.add(d.querySelector("meta[name=description]").content);
      assert.equal(d.querySelectorAll("main").length, 1);
      dom.window.close();
    }
    assert.equal(
      descriptions.size,
      pages.length,
      "each page needs its own description",
    );
  }
  const image = await sharp(resolve(dist, "assets/social.png")).metadata();
  assert.equal(image.width, 1200);
  assert.equal(image.height, 630);
});
test("reading and action colors meet WCAG AA normal-text contrast", async () => {
  const css = await readFile(resolve(dist, "assets/styles.css"), "utf8");
  const token = (name) =>
    css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`))[1].slice(1);
  const luminance = (hex) => {
    const rgb = hex
      .match(/\w\w/g)
      .map((v) => parseInt(v, 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
  };
  for (const [fg, bg] of [
    [token("ink"), token("paper")],
    [token("muted"), token("paper")],
    [token("accent"), token("paper")],
    [token("white"), token("accent")],
    [token("ink"), token("wash")],
    [token("accent"), token("wash")],
    ["d4ebee", token("ink")],
  ]) {
    const values = [luminance(fg), luminance(bg)].sort((a, b) => b - a);
    const ratio = (values[0] + 0.05) / (values[1] + 0.05);
    assert.ok(ratio >= 4.5, `${fg}/${bg}: ${ratio}`);
  }
});

test("Chinese homepage uses the revised clear invitation without claiming existing community scale", async () => {
  const html = await load("zh", "");
  const dom = new JSDOM(html);
  try {
    assert.equal(
      dom.window.document.querySelector("h1").textContent,
      "AI × 设计思维，一起解决身边的真实问题。",
    );
    assert.ok(
      html.includes(
        "CreateX 让不同背景的人走到一起，用设计思维理解需求，用 AI 探索创意，通过工作坊和本地项目，把想法变成解决方案。",
      ),
    );
    assert.ok(html.includes("从人的需要出发，用 AI 探索，用实践验证。"));
    assert.ok(!html.includes("共解身边的真实问题"));
    assert.ok(html.includes("这是努力的方向，不是已经实现的规模。"));
  } finally {
    dom.window.close();
  }
});

test("challenge proposal connects local/global practice without claiming a live platform or partnership", async () => {
  for (const lang of langs) {
    const practice = new JSDOM(await load(lang, "practice")).window.document;
    const chapters = new JSDOM(await load(lang, "chapters")).window.document;
    const partners = new JSDOM(await load(lang, "partners")).window.document;
    const pathway = practice.querySelector("#challenges");
    assert.equal(pathway.querySelectorAll("article").length, 6);
    assert.match(pathway.textContent, /D-Challenger/);
    assert.match(
      pathway.textContent,
      lang === "zh" ? /挑战平台尚未上线/ : /challenge platform is not live/,
    );
    assert.match(
      pathway.textContent,
      lang === "zh" ? /人负责确认/ : /people confirm/,
    );
    const network = chapters.querySelector("#network");
    assert.equal(network.querySelectorAll("article").length, 3);
    for (const term of lang === "zh"
      ? ["非营利", "企业", "公共机构", "大学", "居民", "全球"]
      : [
          "nonprofits",
          "companies",
          "public agencies",
          "universities",
          "residents",
          "Global",
        ])
      assert.ok(network.textContent.includes(term), term);
    assert.ok(network.querySelector(`a[href="/${lang}/join/#application"]`));
    const collaboration = partners.querySelector("#challenge-partners");
    assert.equal(collaboration.querySelectorAll("article").length, 3);
    assert.match(collaboration.textContent, /12–16/);
    assert.match(
      collaboration.textContent,
      lang === "zh"
        ? /课程通过不等于方案已被采用/
        : /Passing a course does not mean a solution has been adopted/,
    );
    assert.ok(
      collaboration.querySelector(
        `a[href="/downloads/createx-collaboration-${lang}.txt"]`,
      ),
    );
    const brief = await readFile(
      resolve(dist, `downloads/createx-collaboration-${lang}.txt`),
      "utf8",
    );
    assert.match(
      brief,
      lang === "zh"
        ? /接收机构及实施决策人/
        : /Adopting organization and implementation decision owner/,
    );
    assert.match(
      brief,
      lang === "zh" ? /可见范围：内部/ : /Visibility: internal/,
    );
    const home = new JSDOM(await load(lang, "")).window.document;
    assert.ok(home.querySelector(`a[href="/${lang}/practice/#challenges"]`));
  }
});
