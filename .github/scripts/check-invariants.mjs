// Asserts the invariants the bug fixes established, one named check per fix.
// Class tokens, CSS declarations and URLs are compared whole: as greps these
// were loose, `dir="rtl"` also matching `data-dir="rtl"`.
//
//   node .github/scripts/check-invariants.mjs <dir> <check> [args...]

import { existsSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { walk, attr, hasToken, tagRe } from "./_lib.mjs";

const hasClass = (tag, want) => hasToken(attr(tag, "class"), want);

const pages = (dir) => [...walk(dir, ".html")];
const text = (html) => html.replace(/<[^>]*>/g, "").trim();

// Up to the matching close. Nesting would widen the slice, never hide it.
function element(html, from, tag) {
  const end = html.indexOf(`</${tag}`, from);
  return end === -1 ? html.slice(from) : html.slice(from, end);
}

// Selectors compared whole, so `.logo` is not `.logopanel`.
function rules(css, selector) {
  const out = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = m[1].split(",").map((s) => s.trim());
    if (sels.includes(selector)) out.push(m[2]);
  }
  return out;
}

const declares = (body, prop, value) =>
  body.split(";").map((d) => d.trim()).some((d) => {
    const i = d.indexOf(":");
    return i > 0 && d.slice(0, i).trim() === prop && d.slice(i + 1).trim() === value;
  });

const [, , dir, check, ...args] = process.argv;
if (!dir || !check) {
  console.error("usage: check-invariants.mjs <dir> <check> [args...]");
  process.exit(2);
}

const fail = (msg, detail) => {
  console.error(`  BAD  ${msg}`);
  if (detail) console.error(detail);
  process.exit(1);
};
const ok = (msg) => console.log(`  ${msg}`);
const rel = (p) => relative(dir, p);
const read = (p) => {
  try { return readFileSync(join(dir, p), "utf8"); }
  catch { return fail(`${p} was not built`); }
};
const css = () => [...walk(dir, ".css")].map((f) => readFileSync(f, "utf8")).join("\n");

// The logo's own div, quoted or not: --minify drops the quotes.
function logoOf(html) {
  const m = [...html.matchAll(/<div\b[^>]*>/gi)].find((d) => hasClass(d[0], "logo"));
  return m ? element(html, m.index, "div") : fail("no logo was rendered");
}

function noEmptyDiv(cls) {
  const empty = [], seen = [];
  for (const p of pages(dir)) {
    const html = readFileSync(p, "utf8");
    for (const m of html.matchAll(/<div\b[^>]*>/gi)) {
      if (!hasClass(m[0], cls)) continue;
      seen.push(p);
      if (!text(element(html, m.index + m[0].length, "div"))) empty.push(rel(p));
    }
  }
  if (empty.length) fail(`a ${cls} with nothing in it was rendered`, empty.slice(0, 3).join("\n"));
  if (!seen.length) fail(`no ${cls} was rendered anywhere`);
}

const checks = {
  "post-info"() {
    noEmptyDiv("post-info");
    ok("a post-info is rendered only where there is something to put in it");
  },

  pagination() {
    noEmptyDiv("pagination");
    ok("a pagination is rendered only where there is another pager to go to");
  },

  // The table lists levels 2..3, so headings are not the test.
  toc() {
    const empty = [], pictured = [], seen = [];
    let headed = 0;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      for (const m of html.matchAll(/<nav\b[^>]*>/gi)) {
        if (attr(m[0], "id") !== "TableOfContents") continue;
        seen.push(p);
        const inner = element(html, m.index + m[0].length, "nav");
        if (!text(inner)) empty.push(rel(p));
        if (/<img\b/i.test(inner) || /<a\b[^>]*>\s*<\/a>/i.test(inner)) pictured.push(rel(p));
        if (/<h[23]\b[^>]*><img\b/i.test(html)) headed++;
      }
    }
    if (empty.length) fail("a table of contents with nothing in it was rendered", empty.slice(0, 3).join("\n"));
    if (pictured.length) fail("a table of contents carries a picture, or a link with no text", pictured.slice(0, 3).join("\n"));
    if (!seen.length) fail("no table of contents was rendered anywhere");
    if (!headed) fail("no heading with a picture has a table of contents, so nothing was tested");
    ok("a table of contents is rendered only where there is something to list, and with no picture");
  },

  // A screen reader lists landmarks by name: two unnamed navs on one page (the
  // menu and the table of contents) cannot be told apart, and an aside inside
  // the article is a complementary landmark nested in another.
  landmarks() {
    const bad = [];
    let navs = 0, tocs = 0;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      const names = [];
      for (const m of html.matchAll(/<nav\b[^>]*>/gi)) {
        navs++;
        const label = attr(m[0], "aria-label");
        const by = attr(m[0], "aria-labelledby");
        let name = label;
        if (!name && by) {
          const target = [...html.matchAll(/<[a-z][^>]*>/gi)].find((t) => attr(t[0], "id") === by);
          if (!target) { bad.push(`${rel(p)}: aria-labelledby="${by}" names no element`); continue; }
          name = text(element(html, target.index + target[0].length, target[0].match(/^<([a-z0-9]+)/i)[1]));
        }
        if (attr(m[0], "id") === "TableOfContents") tocs++;
        if (!name) bad.push(`${rel(p)}: a nav with no name: ${m[0]}`);
        else names.push(name);
      }
      const dup = names.filter((n, i) => names.indexOf(n) !== i);
      if (dup.length) bad.push(`${rel(p)}: two navs named "${dup[0]}"`);
      for (const m of html.matchAll(/<article\b[^>]*>/gi)) {
        if (/<aside\b/i.test(element(html, m.index + m[0].length, "article"))) bad.push(`${rel(p)}: an aside inside the article`);
      }
    }
    if (bad.length) fail("a landmark a screen reader cannot tell apart", bad.slice(0, 5).join("\n"));
    if (!tocs) fail("no table of contents was rendered anywhere");
    ok(`${navs} navs are each named once on their page, ${tocs} of them tables of contents, and no aside sits in an article`);
  },

  // Each id once per page, and each link to "#x", bare or after this page's URL, reaches x.
  "unique-ids"() {
    const bad = [];
    let ids = 0, links = 0;
    for (const p of pages(dir)) {
      const seen = new Set(), frags = [];
      const self = "/" + rel(p).replace(/index\.html$/, "");
      for (const m of readFileSync(p, "utf8").matchAll(tagRe("[a-z][a-z0-9-]*"))) {
        const id = attr(m[0], "id");
        if (id !== null) {
          ids++;
          if (seen.has(id)) bad.push(`${rel(p)}: id="${id}" twice`);
          seen.add(id);
        }
        const href = attr(m[0], "href") ?? "";
        const hash = href.indexOf("#"), frag = href.slice(hash + 1);
        if (hash !== -1 && frag && (hash === 0 || (self !== "/" && href.slice(0, hash).endsWith(self)))) frags.push(frag);
      }
      links += frags.length;
      for (const f of frags) if (!seen.has(decodeURIComponent(f))) bad.push(`${rel(p)}: href="#${f}" reaches no id`);
    }
    if (bad.length) fail("an id is used twice on one page, or a link to it misses", bad.slice(0, 5).join("\n"));
    if (!ids) fail("no id was rendered anywhere");
    ok(`${ids} ids, none used twice on its page, and ${links} links each reach theirs`);
  },

  // .content is the page frame, not a prose wrapper.
  "list-content"() {
    const nested = [];
    let intro = false;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      for (const m of html.matchAll(/<main\b[^>]*>/gi)) {
        const body = element(html, m.index + m[0].length, "main");
        for (const d of body.matchAll(/<div\b[^>]*>/gi)) {
          if (hasClass(d[0], "content")) nested.push(rel(p));
        }
      }
      for (const d of html.matchAll(/<div\b[^>]*>/gi)) {
        if (hasClass(d[0], "list-content")) intro = true;
      }
    }
    if (nested.length) fail(".content nested inside <main>: it is the page frame, not a prose wrapper", nested.slice(0, 3).join("\n"));
    if (!intro) fail("no section introduction was rendered at all");
    ok("the section introduction has a prose class of its own");
  },

  menu() {
    const emptyNav = [], burger = [];
    let header = false;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      for (const m of html.matchAll(/<ul\b[^>]*>/gi)) {
        if (hasClass(m[0], "menu__inner") && !text(element(html, m.index + m[0].length, "ul"))) emptyNav.push(rel(p));
      }
      for (const m of html.matchAll(/<button\b[^>]*>/gi)) {
        if (hasClass(m[0], "menu-trigger")) burger.push(rel(p));
      }
      for (const m of html.matchAll(/<header\b[^>]*>/gi)) {
        if (hasClass(m[0], "header")) header = true;
      }
    }
    if (emptyNav.length) fail("an empty menu__inner was rendered", emptyNav.slice(0, 3).join("\n"));
    if (burger.length) fail("a hamburger was rendered for a site with no main menu", burger.slice(0, 3).join("\n"));
    if (!header) fail("no header was rendered at all");
    ok("a site whose only menu is a footer menu gets no navigation");
  },

  // gitUrl is an optional prefix; without one the hash stays text.
  "git-line"() {
    const bare = [];
    let line = false;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      for (const m of html.matchAll(/<a\b[^>]*>/gi)) {
        if (/^[0-9a-f]{40}$/.test(attr(m[0], "href") ?? "")) bare.push(rel(p));
      }
      // The hash as the text right after the commit icon, not merely somewhere.
      if (/class="?[^">]*feather-git-commit/.test(html) &&
          /<\/svg>\s*[0-9a-f]{7,40}\s*@/.test(html)) line = true;
    }
    if (bare.length) fail("a commit hash shipped as a relative href", bare.slice(0, 3).join("\n"));
    if (!line) fail("no commit line with a plain-text hash was rendered");
    ok("the hash is plain text when there is no gitUrl to link it to");
  },

  "logo-rtl"(page) {
    const html = read(page);
    const tag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
    if (attr(tag, "dir") !== "rtl") fail(`${page} is not marked dir=rtl`, tag.slice(0, 120));
    const bodies = rules(css(), ".logo");
    if (!bodies.some((b) => declares(b, "direction", "ltr") && declares(b, "unicode-bidi", "isolate")))
      fail(".logo does not pin its direction; an RTL page will mirror the mark",
           bodies.map((b) => `.logo{${b}}`).join("\n") || "(no .logo rule)");
    ok("the logo reads left-to-right on an RTL page");
  },

  // logo.js on the page's data-base, as if opened at each "url=text" pair.
  "logo-path"(page, ...want) {
    const html = read(page);
    const span = [...html.matchAll(/<span\b[^>]*>/gi)].find((m) => hasClass(m[0], "logo__pathname"));
    if (!span) fail(`${page}: no logo cursor path`);
    const base = attr(span[0], "data-base") ?? undefined;
    const link = attr([...html.slice(0, span.index).matchAll(tagRe("a"))].pop()[0], "href");
    const src = readFileSync(new URL("../../assets/js/logo.js", import.meta.url), "utf8");
    const bad = [];
    for (const pair of want) {
      const [url, text = ""] = pair.split("=");
      const logo = { dataset: { base }, textContent: "", closest: () => ({ href: new URL(link, url).href }) };
      let load;
      new Function("document", "window", src)({ querySelector: () => logo },
        { location: new URL(url), addEventListener: (_, f) => { load = f; } });
      load();
      if (logo.textContent !== text) bad.push(`${url}: "${logo.textContent}", wanted "${text}"`);
    }
    const from = base === undefined ? `the logo link ${link}` : `data-base="${base}"`;
    if (bad.length) fail(`${page}: ${from} names the wrong section`, bad.join("\n"));
    ok(`${page}: the cursor names the section from ${from}`);
  },

  // Each entry as "Name=page" or "Name=true"; any other must carry no aria-current.
  "menu-current"(page, ...want) {
    const html = read(page);
    const nav = [...html.matchAll(/<nav\b[^>]*>/gi)].find((m) => hasClass(m[0], "menu"));
    if (!nav) fail(`${page} has no main menu`);
    const got = new Map();
    for (const m of element(html, nav.index, "nav").matchAll(/<(a|span)\b([^>]*)>([^<]*)/gi)) {
      if (m[1].toLowerCase() === "span" && !hasClass(m[0], "dropbtn")) continue;
      got.set(m[3].trim(), attr(m[0], "aria-current"));
    }
    const wanted = new Map(want.map((w) => w.split("=")));
    for (const name of wanted.keys()) if (!got.has(name)) fail(`${page}: no menu entry named ${name}`, [...got.keys()].join(", "));
    const bad = [...got].filter(([name, state]) => (wanted.get(name) ?? null) !== state)
      .map(([name, state]) => `${name}: aria-current=${state}, wanted ${wanted.get(name) ?? "none"}`);
    if (bad.length) fail(`${page}: the menu marks the wrong entries`, bad.join("\n"));
    ok(`${page}: ${want.length ? want.join(", ") : "no entry is current"}`);
  },

  // Submenu links fill the panel; Escape hides it on desktop.
  "submenu-panel"() {
    const all = css();
    if (!rules(all, ".submenu .dropdown-content a").some((b) => declares(b, "margin", "0")))
      fail("the submenu's links keep .menu a's margin, so all but the last stop short of the panel");
    if (!rules(all, ".submenu .dropdown.dropdown--dismissed .dropdown-content").some((b) => declares(b, "display", "none")))
      fail("no rule hides a submenu Escape dismissed");
    const js = [...walk(dir, ".js")].map((f) => readFileSync(f, "utf8")).join("\n");
    if (!/classList\.add\(["']dropdown--dismissed["']\)/.test(js)) fail("no script dismisses a submenu on Escape");
    if (!/pointerType\s*===\s*["']touch["'][\s\S]{0,200}display\s*===\s*["']none["']/.test(js))
      fail("no script opens a closed submenu on a first tap: a parent with a url navigates instead");
    ok("every submenu link spans the panel, a first tap opens it, and Escape closes a panel hover or focus opened");
  },

  // Each wanted block as "Name=One|*Two|Three", the current part starred.
  series(page, ...want) {
    const html = read(page);
    const got = [...html.matchAll(/<nav\b[^>]*>/gi)].filter((m) => hasClass(m[0], "series")).map((m) => {
      const block = element(html, m.index, "nav");
      const summary = block.match(/<summary\b[^>]*>([^<]*)<\/summary>/i)
        ?? fail(`${page}: a series block with no summary`, block);
      if (attr(m[0], "aria-labelledby") !== attr(summary[0], "id"))
        fail(`${page}: a series block is not labelled by its summary`, block);
      const parts = [...block.matchAll(/<li>\s*(<(a|span)\b[^>]*>)([^<]*)<\/\2>\s*<\/li>/gi)].map((li) => {
        const here = li[2].toLowerCase() === "span";
        if (here !== (attr(li[1], "aria-current") === "page"))
          fail(`${page}: a part is ${here ? "not a link but not" : "a link and"} marked current`, li[0]);
        return (here ? "*" : "") + li[3].trim();
      });
      return { summary: summary[1].trim(), parts };
    });
    if (got.length !== want.length)
      fail(`${page}: ${got.length} series block(s), wanted ${want.length}`, got.map((g) => g.summary).join("\n"));
    const ids = [...html.matchAll(/<summary\b[^>]*>/gi)].map((m) => attr(m[0], "id")).filter(Boolean);
    if (new Set(ids).size !== ids.length) fail(`${page}: two series blocks share an id`, ids.join(" "));
    want.forEach((w, i) => {
      const [name, list] = w.split("=");
      const parts = list.split("|");
      const summary = `Part ${parts.findIndex((p) => p.startsWith("*")) + 1} of ${parts.length} in ${name}`;
      if (got[i].summary !== summary) fail(`${page}: the summary reads "${got[i].summary}", wanted "${summary}"`);
      if (got[i].parts.join("|") !== list) fail(`${page}: ${name} lists ${got[i].parts.join("|")}, wanted ${list}`);
      const count = read("series/index.html").match(new RegExp(`>${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</span>\\s*<span class="?post-day"?>(\\d+)`))?.[1];
      if (count !== String(parts.length)) fail(`series/: ${name} counts ${count}, wanted ${parts.length}`);
    });
    // og:see_also and related posts name other pages, so only ones that were built.
    const canonical = [...html.matchAll(tagRe("link"))].map((m) => m[0]).find((t) => attr(t, "rel") === "canonical");
    const base = attr(canonical, "href").slice(0, -page.replace(/index\.html$/, "").length);
    const seen = new Set();
    for (const m of html.matchAll(tagRe("meta"))) {
      const url = attr(m[0], "property") === "og:see_also" && attr(m[0], "content");
      if (url && seen.has(url)) fail(`${page}: og:see_also names ${url} twice`);
      if (url) seen.add(url);
      if (url && !existsSync(join(dir, url.slice(base.length), "index.html"))) fail(`${page}: og:see_also names ${url}, which was not built`);
    }
    const related = html.match(/<aside\b[^>]*\brelated\b[^>]*>[\s\S]*?<\/aside>/i)?.[0] ?? "";
    for (const [, url] of related.matchAll(/href="?([^"\s>]+)/g))
      if (!existsSync(join(dir, url.slice(base.length), "index.html"))) fail(`${page}: a related post links ${url}, which was not built`);
    ok(`${page}: ${want.length ? want.join(", ") : "no series block"}`);
  },

  // Pictures written in Markdown, from .github/fixtures/markdown-images.
  "markdown-images"() {
    const imgs = (page) => [...read(page).matchAll(tagRe("img"))].map((m) => m[0]);
    const find = (page, alt) =>
      imgs(page).find((t) => attr(t, "alt") === alt) ?? fail(`${page}: no img with alt "${alt}"`, imgs(page).join("\n"));
    const want = (tag, name, value) => {
      if (attr(tag, name) !== value) fail(`${attr(tag, "alt")}: ${name} is ${attr(tag, name)}, wanted ${value}`, tag);
    };

    const bundle = "posts/2026/10/a-bundle-with-a-picture/index.html";
    const first = find(bundle, "The first picture");
    if (!/\.webp$/.test(attr(first, "src") ?? "")) fail("not served as WebP", first);
    const widths = (attr(first, "srcset") ?? "").split(",").map((c) => c.trim().split(/\s+/)[1]);
    if (widths.join(" ") !== "480w 800w 1200w") fail(`srcset offers ${widths.join(" ") || "nothing"}`, first);
    want(first, "width", "1200");
    want(first, "height", "800");
    want(first, "loading", "eager");
    want(first, "fetchpriority", "high");
    const second = find(bundle, "The second picture");
    if (!/\.webp$/.test(attr(second, "src") ?? "")) fail("<path with a space> not served as WebP", second);
    want(second, "loading", "lazy");
    want(second, "fetchpriority", null);

    const included = find("posts/2026/10/a-page-including-another/index.html", "The first picture");
    if (!/\.webp$/.test(attr(included, "src") ?? "")) fail("an included picture is not served as WebP", included);
    want(included, "width", "1200");

    const after = find("posts/2026/10/a-page-with-a-cover/index.html", "After the cover");
    want(after, "loading", "lazy");
    want(after, "fetchpriority", null);

    const loose = "posts/2026/10/pictures-that-are-not-resources/index.html";
    want(find(loose, "Beside the page"), "src", "notthere.jpg");
    const attrs = find(loose, "With attributes");
    want(attrs, "class", "wide");
    want(attrs, "data-note", "a&amp;b");
    want(attrs, "loading", "lazy");

    const sized = find(bundle, "Sized by hand");
    want(sized, "width", "300");
    want(sized, "height", "200");
    want(find(bundle, "Sized in px"), "width", "300");

    const hard = "posts/2026/10/pictures-written-the-hard-way/index.html";
    find(hard, "A *starred* alt");
    find(hard, "<b> in code");
    want(find(hard, "An entity"), "src", "https://example.com/q.png?a=1&amp;b=2&amp;region=eu");
    find(hard, "A sign © é");
    find(hard, "Escaped &amp;#169; and &amp;#169; stay as written");
    want(find(hard, "A percent"), "src", "100%25.png");
    const answer = find(hard, "In an answer");
    want(answer, "loading", "lazy");
    want(answer, "fetchpriority", null);

    if (!/\.webp$/.test(attr(find(hard, "From assets"), "src") ?? "")) fail("a picture from assets/ is not served as WebP");
    const md = read("posts/2026/10/pictures-written-the-hard-way/index.md");
    if (!md.includes("![From assets](<https://example.com/subpath/img/an%20example.png>)")) fail("the md copy does not link the assets/ original", md);
    const linked = read("posts/2026/10/a-page-with-a-cover/index.md");
    if (!linked.includes("[![A linked badge](<https://example.com/subpath/img/an%20example.png>)](https://ci.example.org/)"))
      fail("the md copy does not link the assets/ original of a linked picture", linked);
    if (!existsSync(join(dir, "img/an example.png"))) fail("the assets/ original the md copy links is not published");

    const cut = find("posts/2026/10/a-picture-that-cannot-be-decoded/index.html", "Cut short");
    if (!/\/cut\.jpg$/.test(attr(cut, "src") ?? "")) fail("an undecodable picture is not served whole", cut);
    want(cut, "srcset", null);
    ok("Markdown pictures are resized and measured, the first fetched first, the rest as written");
  },

  alerts(page) {
    const html = read(page);
    const got = [...html.matchAll(/<(div|details)\b[^>]*>/gi)].filter((m) => hasClass(m[0], "alert")).map((m) => {
      const block = element(html, m.index, m[1]);
      const head = [...block.matchAll(/<(p|summary)\b[^>]*>/gi)].find((t) => hasClass(t[0], "alert-title"));
      const type = (attr(m[0], "class") ?? "").match(/alert-(\w+)/)?.[1];
      const open = /\sopen(?=[\s>])/i.test(m[0]) ? "[open]" : "";
      return `${m[1]}${open}.${type}:${head ? text(element(block, head.index, head[1])) : ""}`;
    });
    const want = ["div.note:Note", "div.tip:Tip", "div.important:Important", "div.warning:Warning",
      "div.caution:Caution", "div.warning:Before you upgrade", "details.tip:The long way round",
      "details[open].note:Open to begin with", "div.important:Important", "div.danger:Danger", "div.tip:Tip"];
    if (got.join("|") !== want.join("|")) fail(`${page}: the alerts read`, got.join("\n"));
    if ([...html.matchAll(tagRe("blockquote"))].length !== 1) fail(`${page}: a plain blockquote was not left alone`);
    // The container classes of > [!TITLE] and > [!ICON].
    for (const sel of [".alert-title", ".alert-icon svg"])
      if (rules(css(), sel).length) fail(`a bare ${sel} rule styles an alert whose type is its name`);
    // The title rule outranks .alert > :last-child, so a title-only alert needs its own.
    if (!rules(css(), ".alert>.alert-title:last-child").some((b) => declares(b, "margin-bottom", "0")))
      fail("no rule takes the bottom margin off a title-only alert");
    ok("each alert gets its type and title, a sign folds it closed or open, a lone title adds no margin, and a plain blockquote stays one");
  },

  submenu(page) {
    const html = read(page);
    const tag = html.match(/<html\b[^>]*>/i)?.[0] ?? "";
    if (attr(tag, "dir") !== "rtl") fail(`${page} is not marked dir=rtl`, tag.slice(0, 120));
    const bodies = rules(css(), ".menu__inner").filter((b) => declares(b, "flex-direction", "column"));
    if (!bodies.some((b) => declares(b, "text-align", "start")))
      fail("the phone menu block does not set text-align:start",
           bodies.map((b) => `.menu__inner{${b}}`).join("\n") || "(no stacked .menu__inner rule)");
    ok("a submenu label follows the writing direction on a phone");
  },

  // The phone header: Tab order, spacing, and the menu without JavaScript.
  header(page) {
    const html = read(page);
    const trigger = html.search(/<button\b[^>]*\bclass="?menu-trigger\b/);
    const nav = html.search(/<nav\b[^>]*\bclass="?menu\b/);
    if (trigger === -1 || nav === -1) fail(`${page}: no menu trigger or no menu to compare`);
    else if (nav < trigger) fail(`${page}: the menu comes before its trigger, so Tab from the trigger skips the open panel`);
    const all = css();
    if (!rules(all, ".header__right").some((b) => declares(b, "gap", "10px")))
      fail("no .header__right rule spaces the phone row with a gap");
    if (!rules(all, ".menu:not(.menu--ready)").some((b) => declares(b, "position", "static")))
      fail("without JavaScript, the phone menu is not in the flow of the header");
    ok("the trigger precedes the menu, the phone row has a gap, and the no-JS menu is in the flow");
  },

  // A strict style-src refuses the attribute; params-css.html writes the rule.
  "cursor-default"() {
    const styled = [];
    for (const p of pages(dir)) {
      for (const m of readFileSync(p, "utf8").matchAll(/<span\b[^>]*>/gi)) {
        if (hasClass(m[0], "logo__cursor") && attr(m[0], "style") !== null) styled.push(rel(p));
      }
    }
    if (styled.length) fail("a style attribute on the logo cursor", styled.slice(0, 3).join("\n"));
    ok("the logo cursor carries no style attribute");
  },

  // ...and the stylesheet carries the configured one.
  "cursor-styled"(...want) {
    const bodies = rules(css(), ".logo__cursor");
    for (const w of want) {
      const [prop, value] = w.split("=");
      if (!bodies.some((b) => declares(b, prop, value)))
        fail(`a configured cursor lost ${prop}:${value}`, bodies.map((b) => `.logo__cursor{${b}}`).join("\n") || "(no rule)");
    }
    ok("the configured logo cursor is styled from the stylesheet");
  },

  // logoCursorColorDark, for the system's dark mode and the toggle's.
  "cursor-dark"(color) {
    const all = css();
    for (const sel of [":root:not([data-theme=light]) .logo__cursor", ":root[data-theme=dark] .logo__cursor"]) {
      if (!rules(all, sel).some((b) => declares(b, "background-color", color)))
        fail(`${sel} does not take background-color:${color}`);
    }
    if (!/@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root:not\(\[data-theme=light\]\) \.logo__cursor\{/.test(all))
      fail("the system's dark preference does not reach the cursor rule");
    ok(`the cursor turns ${color} in dark mode, by the system or the toggle`);
  },

  // params.logo.pathDark: two lazy pictures, the dark one hidden by default.
  "logo-images"(light, dark) {
    const logo = logoOf(read("index.html"));
    const imgs = [...logo.matchAll(/<img\b[^>]*>/gi)].map((m) => m[0]);
    const find = (cls) => imgs.find((t) => hasClass(t, cls));
    for (const [cls, file] of [["logo__img--light", light], ["logo__img--dark", dark]]) {
      const t = find(cls);
      if (!t) fail(`no ${cls} in the logo`, logo);
      if (!(attr(t, "src") ?? "").endsWith(`/${file}`)) fail(`${cls} is not ${file}`, t);
      if (attr(t, "loading") !== "lazy") fail(`${cls} is not lazy, so it is fetched while hidden`, t);
      if (!attr(t, "alt")) fail(`${cls} has no alt, so the home link has no name`, t);
    }
    if (imgs.length !== 2) fail(`the logo carries ${imgs.length} pictures, not 2`, logo);
    const all = css();
    if (!rules(all, ".logo__img--dark").some((b) => declares(b, "display", "none")))
      fail("the dark picture is not hidden by default");
    if (!rules(all, ":root[data-theme=dark] .logo__img--light").some((b) => declares(b, "display", "none")))
      fail("the toggle's dark mode does not hide the light picture");
    ok("the logo has a picture per scheme, and only the one shown is fetched");
  },

  // params.logo.inline: a named inline SVG, cleaned of prolog and comments.
  "logo-inline"(name, ...keep) {
    const logo = logoOf(read("index.html"));
    const svg = logo.match(/<svg\b[^>]*>/i)?.[0];
    if (!svg) fail("no inline svg in the logo", logo);
    if (/<img\b/i.test(logo)) fail("the logo was inlined and also linked", logo);
    if (!hasClass(svg, "logo__svg")) fail("the inline logo lost its class", svg);
    if ((svg.match(/\sclass\s*=/gi) ?? []).length !== 1) fail("the inline logo has more than one class attribute", svg);
    for (const own of keep) {
      if (!hasClass(svg, own)) fail(`the inline logo dropped its own class "${own}"`, svg);
    }
    if (attr(svg, "role") !== "img" || (attr(svg, "aria-label") ?? "").replace(/&amp;/g, "&") !== name)
      fail(`the inline logo is not named "${name}"`, svg);
    if (/<\?xml|<!DOCTYPE|<!--/i.test(logo)) fail("a prolog, doctype or comment reached the page", logo);
    ok(`the logo is inlined and named "${name}"${keep.length ? `, keeping its own ${keep.join(", ")}` : ""}`);
  },

  // No intro or title widens a phone's page.
  prose() {
    const all = css(), bad = [];
    const table = rules(all, ".post-content table td");
    for (const box of [".home-content", ".list-content"]) {
      if (!rules(all, box).some((b) => declares(b, "overflow-wrap", "break-word"))) bad.push(`${box} does not wrap a long word`);
      if (!rules(all, `${box} table td`).some((b) => table.includes(b))) bad.push(`${box} tables are not styled as a post's`);
    }
    for (const box of [".post-title", ".post-excerpt", "#TableOfContents", ".series"])
      if (!rules(all, box).some((b) => declares(b, "overflow-wrap", "anywhere"))) bad.push(`${box} does not wrap a long word`);
    if (!rules(all, ".content-center>main").some((b) => declares(b, "max-width", "100%"))) bad.push("the front page column is not capped at the screen");
    if (bad.length) fail("prose can widen the page", bad.join("\n"));
    ok("intros wrap and set tables as a post does; titles, excerpts, the table of contents and series wrap");
  },

  // contentWidth reaches the stylesheet and image sizes; no argument means unset.
  "content-width"(want) {
    const set = rules(css(), ":root").filter((b) =>
      b.split(";").some((d) => d.trim().startsWith("--content-width:")));
    if (!want) {
      if (set.length) fail("--content-width is set with no contentWidth configured", set.map((b) => `:root{${b}}`).join("\n"));
      ok("no contentWidth, no --content-width: the 800px fallback stands");
      return;
    }
    if (!set.some((b) => declares(b, "--content-width", want)))
      fail(`--content-width:${want} is not in the stylesheet`, set.map((b) => `:root{${b}}`).join("\n") || "(no rule)");
    const sizes = `(max-width: ${want}) 100vw, ${want}`;
    // Covers are 60px wider than the column.
    const cover = `min(calc(${want} + 60px), calc(100vw - 40px))`;
    const off = [];
    let seen = 0;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      const covers = [...html.matchAll(/<figure\b[^>]*post-cover[^>]*>\s*(<img\b[^>]*>)/gi)].map((m) => m[1]);
      for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
        const s = attr(m[0], "sizes");
        if (s === null || hasClass(m[0], "portrait")) continue;
        seen++;
        const wanted = covers.includes(m[0]) ? cover : sizes;
        if (s.replace(/&#43;/g, "+") !== wanted) off.push(`${rel(p)}: sizes="${s}"`);
      }
    }
    if (!seen) fail("no image with a sizes attribute was built");
    if (off.length) fail(`an image is not sized to the ${want} column`, off.slice(0, 3).join("\n"));
    // A cover wider than the column must still fit the viewport.
    if (!rules(css(), ".post-cover").some((b) => /--cover-width:\s*min\(.*100vw/.test(b)))
      fail("the post cover is not bounded by the viewport");
    if (!rules(css(), ".footer__content").some((b) => declares(b, "flex-wrap", "wrap")))
      fail("footer items are squeezed onto one line instead of wrapping");
    ok(`the column is ${want}, and ${seen} images are sized to it`);
  },

  // Every gallery thumbnail is a named link around a measured square.
  gallery() {
    const bad = [];
    let seen = 0;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      for (const g of html.matchAll(/<div\b[^>]*>/gi)) {
        if (!hasClass(g[0], "gallery")) continue;
        const body = element(html, g.index + g[0].length, "div");
        const items = [...body.matchAll(/<a\b[^>]*>\s*(<img\b[^>]*>)/gi)];
        if (!items.length) bad.push(`${rel(p)}: a gallery with no linked picture`);
        for (const [a, img] of items) {
          seen++;
          const href = attr(a.match(/<a\b[^>]*>/i)[0], "href") ?? "";
          const alt = (attr(img, "alt") ?? "").trim();
          const w = attr(img, "width"), h = attr(img, "height");
          if (!alt) bad.push(`${rel(p)}: ${href} has no alt, so its link has no name`);
          if (!w || w !== h) bad.push(`${rel(p)}: ${href} is not a measured square (${w}x${h})`);
          if (!hasClass(img, "gallery__image")) bad.push(`${rel(p)}: ${href} lost the gallery__image class`);
        }
      }
    }
    if (bad.length) fail("a gallery thumbnail is wrong", bad.slice(0, 5).join("\n"));
    if (!seen) fail("no gallery was rendered anywhere");
    ok(`${seen} gallery thumbnails, each a named link around a measured square`);
  },

  // Excerpts and JSON-LD descriptions must show characters, not entities.
  entities() {
    const entity = /&(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);/i;
    const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39);/g,
      (_, e) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e]);
    const bad = [];
    let curly = false, described = false;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      for (const m of html.matchAll(/<span\b[^>]*>/gi)) {
        if (!hasClass(m[0], "post-excerpt")) continue;
        const shown = decode(text(element(html, m.index + m[0].length, "span")));
        if (entity.test(shown)) bad.push(`${rel(p)}: excerpt reads ${shown.match(entity)[0]}`);
        if (/[’“”]/.test(shown)) curly = true;
      }
      for (const m of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
        if (attr(m[0], "type") !== "application/ld+json") continue;
        let data;
        try { data = JSON.parse(m[1]); } catch { continue; }
        const d = data.description;
        if (typeof d !== "string") continue;
        described = true;
        if (entity.test(d)) bad.push(`${rel(p)}: JSON-LD description reads ${d.match(entity)[0]}`);
      }
    }
    if (bad.length) fail("an HTML entity reached the reader as text", bad.slice(0, 5).join("\n"));
    if (!curly) fail("no excerpt carries a curly quote, so nothing was tested");
    if (!described) fail("no JSON-LD description was rendered");
    ok("list excerpts and JSON-LD descriptions carry characters, not entities");
  },

  // A summary opening on numbered code starts with the code, not "1 2 3".
  linenos(want) {
    const bad = [];
    let excerpts = 0, descriptions = 0;
    const check = (p, what, s) => {
      if (!s.includes(want)) return 0;
      if (!s.startsWith(want)) bad.push(`${rel(p)}: ${what} reads ${s.slice(0, 40)}`);
      return 1;
    };
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      for (const m of html.matchAll(/<span\b[^>]*>/gi)) {
        if (hasClass(m[0], "post-excerpt")) excerpts += check(p, "excerpt", text(element(html, m.index + m[0].length, "span")));
      }
      for (const m of html.matchAll(tagRe("meta"))) {
        const name = attr(m[0], "name") ?? attr(m[0], "property") ?? "";
        if (name.endsWith("description")) descriptions += check(p, name, attr(m[0], "content") ?? "");
      }
    }
    let results = 0;
    for (const p of walk(dir, ".json")) {
      if (!p.endsWith("index.json")) continue;
      for (const e of JSON.parse(readFileSync(p, "utf8"))) {
        results += check(p, "search summary", e.summary);
        check(p, "search content", e.content);
      }
    }
    if (bad.length) fail("a summary starts with code line numbers", bad.slice(0, 5).join("\n"));
    if (!excerpts || !descriptions || !results) fail(`no excerpt, description and search result show ${want}, so nothing was tested`);
    ok(`${excerpts} excerpts, ${descriptions} descriptions and ${results} search results start with the code, not its line numbers`);
  },
  // A tag in a title is text, and the title's Markdown still renders.
  "title-html"(page, want) {
    const html = read(page);
    const h1 = [...html.matchAll(/<h1\b[^>]*>/gi)].find((m) => hasClass(m[0], "post-title"));
    if (!h1) fail(`${page} has no post title`);
    const inner = element(html, h1.index + h1[0].length, "h1");
    const shown = text(inner).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    if (!shown.includes(want)) fail(`the title does not show ${want}`, inner);
    if (!/<em>/.test(inner)) fail("the title's Markdown was not rendered", inner);
    const og = [...html.matchAll(tagRe("meta"))].find((m) => attr(m[0], "property") === "og:title");
    if (!(attr(og?.[0] ?? "", "content") ?? "").includes(want)) fail(`og:title does not show ${want}`, og?.[0] ?? "(none)");
    const lds = [...html.matchAll(/<script type="?application\/ld\+json"?>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    if (!lds.some((d) => (d.headline ?? "").includes(want))) fail(`the JSON-LD headline does not show ${want}`);
    const omitted = pages(dir).filter((p) => readFileSync(p, "utf8").includes("raw HTML omitted"));
    if (omitted.length) fail("raw HTML was dropped from a page", omitted.slice(0, 3).map(rel).join("\n"));
    ok("a tag in a title reaches the reader as text");
  },
  // A code span in a title shows its text as written, and a tag outside it stays
  // text, in the page and its Markdown copy.
  "title-code"(page, code, tag) {
    const html = read(page);
    const h1 = [...html.matchAll(/<h1\b[^>]*>/gi)].find((m) => hasClass(m[0], "post-title"));
    if (!h1) fail(`${page} has no post title`);
    const inner = element(html, h1.index + h1[0].length, "h1");
    const spans = [...inner.matchAll(/<code>([\s\S]*?)<\/code>/g)].map((m) => m[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
    if (!spans.includes(code)) fail(`the title's code span does not show ${code}`, inner);
    const shown = text(inner).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    if (!shown.includes(tag)) fail(`the title does not show ${tag}`, inner);
    const md = read(page.replace(/index\.html$/, "index.md")).split("\n")[0];
    if (!md.includes("`" + code + "`")) fail(`the Markdown copy's heading does not show \`${code}\``, md);
    if (!md.includes("\\" + tag)) fail(`the Markdown copy's heading does not escape ${tag}`, md);
    ok("a code span in a title shows its text as written");
  },
  // Outside its own h1 a title is plain text, and the h1 renders inline Markdown only.
  "title-plain"(page, want) {
    const html = read(page);
    const quotes = { ldquo: "\u201c", rdquo: "\u201d", lsquo: "\u2018", rsquo: "\u2019" };
    const decode = (s) => s.replace(/&(ldquo|rdquo|lsquo|rsquo);/g, (_, q) => quotes[q])
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#34;|&quot;/g, '"').replace(/&amp;/g, "&");
    const h1 = [...html.matchAll(/<h1\b[^>]*>/gi)].find((m) => hasClass(m[0], "post-title"));
    if (!h1) fail(`${page} has no post title`);
    const inner = element(html, h1.index + h1[0].length, "h1");
    if (/<(ol|ul|li|blockquote|h[1-6]|p)\b/i.test(inner)) fail("the h1 holds block markup", inner);
    // The h1 still reads the whole title: an escaped "1." is kept, not dropped.
    if (decode(text(inner)) !== want) fail(`the h1 does not read ${want}`, inner);
    const metas = [...html.matchAll(tagRe("meta"))];
    const site = decode(attr(metas.find((m) => attr(m[0], "property") === "og:site_name")?.[0] ?? "", "content") ?? "");
    const named = {
      title: decode((html.match(/<title>([\s\S]*?)<\/title>/) ?? ["", ""])[1]),
      "og:title": attr(metas.find((m) => attr(m[0], "property") === "og:title")?.[0] ?? "", "content") ?? "",
      "twitter:title": attr(metas.find((m) => attr(m[0], "name") === "twitter:title")?.[0] ?? "", "content") ?? "",
      headline: [...html.matchAll(/<script type="?application\/ld\+json"?>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]).headline).find(Boolean) ?? "",
    };
    // Each field exactly: the fixtures are single pages, so no pager suffix.
    const expected = {
      title: `${want} :: ${site}`,
      "og:title": want,
      "twitter:title": want,
      headline: Array.from(want).slice(0, 110).join(""),
    };
    for (const [where, v] of Object.entries(named)) {
      if (decode(v) !== expected[where]) fail(`${where} is not ${expected[where]}`, v);
    }
    const cardAlt = attr(metas.find((m) => attr(m[0], "property") === "og:image:alt")?.[0] ?? "", "content");
    if (cardAlt && decode(cardAlt) !== want) fail(`og:image:alt is not ${want}`, cardAlt);
    const figure = [...html.matchAll(/<figure\b[^>]*>/gi)].find((m) => hasClass(m[0], "post-cover"));
    const coverImg = figure && [...html.slice(figure.index).matchAll(tagRe("img"))][0];
    const coverAlt = coverImg && attr(coverImg[0], "alt");
    if (coverAlt && decode(coverAlt) !== want) fail(`the cover's alt is not ${want}`, coverAlt);
    // Every list entry and previous/next button that names the page names it plainly.
    const head = want.slice(0, 12);
    for (const p of pages(dir)) {
      for (const m of readFileSync(p, "utf8").matchAll(/<span class="?(?:post-title|button__text)"?>([\s\S]*?)<\/span>/g)) {
        const shown = decode(m[1]).trim();
        if (shown.startsWith(head) && shown !== want) fail(`${rel(p)} names the page ${shown}`);
      }
    }
    ok("a title is plain text outside its own h1");
  },

  // The card and the player name the same file, subpath kept.
  media(page, want) {
    const html = read(page);
    for (const prop of ["og:audio", "og:video"]) {
      const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].filter((m) => attr(m[0], "property") === prop);
      if (!metas.some((m) => attr(m[0], "content") === want))
        fail(`${prop} is not ${want}`, metas.map((m) => m[0]).join("\n") || `(no ${prop})`);
    }
    const sources = [...html.matchAll(/<source\b[^>]*>/gi)];
    if (!sources.some((m) => attr(m[0], "src") === want))
      fail(`the player source is not ${want}`, sources.map((m) => m[0]).join("\n") || "(no <source>)");
    ok("a bare string and a list of one name the same file");
  },

  // Served at `root`, each search page's index and results stay under it.
  "search-urls"(root) {
    const file = (u) => join(dir, decodeURIComponent(u.pathname.slice(new URL(root).pathname.length)), u.pathname.endsWith("/") ? "index.html" : "");
    const under = (u, what) => {
      if (!u.href.startsWith(root) || !existsSync(file(u))) fail(`${what} ${u.href} is not a file under ${root}`);
    };
    let seen = 0;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      const link = [...html.matchAll(tagRe("link"))].find((m) => attr(m[0], "data-search-index") !== null);
      if (!link) {
        if ([...html.matchAll(tagRe("form"))].some((m) => attr(m[0], "data-search") !== null)) fail(`${rel(p)}: a search form with no index link`);
        continue;
      }
      seen++;
      const index = new URL(attr(link[0], "href"), new URL(rel(p).replace(/index\.html$/, ""), root));
      under(index, `${rel(p)}: the index`);
      for (const e of JSON.parse(readFileSync(file(index), "utf8"))) under(new URL(e.url, index), `${rel(p)}: the result`);
    }
    if (!seen) fail("no page links a search index");
    ok(`${seen} search pages find their index and every result under ${root}`);
  },

  // A link per favicon file the site ships, with its attributes.
  favicons() {
    const page = read("index.html");
    const start = page.search(/<head\b/i);
    if (start === -1) fail("index.html has no <head>");
    const html = element(page, start, "head");
    const links = [...html.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
    const want = [
      ["apple-touch-icon", "apple-touch-icon.png", { sizes: "180x180" }],
      ["icon", "favicon-32x32.png", { type: "image/png", sizes: "32x32" }],
      ["icon", "favicon-16x16.png", { type: "image/png", sizes: "16x16" }],
      ["manifest", "site.webmanifest", {}],
      ["mask-icon", "safari-pinned-tab.svg", { color: "#1b1c1d" }],
      ["shortcut icon", "favicon.ico", {}],
    ];
    for (const [rel, file, attrs] of want) {
      const hit = links.find((l) => attr(l, "rel") === rel && (attr(l, "href") ?? "").endsWith("/" + file));
      if (!hit) fail(`no <link rel="${rel}"> for ${file} in <head>`, links.join("\n"));
      if (!existsSync(join(dir, file))) fail(`${file} is linked but was not published`);
      for (const [k, v] of Object.entries(attrs))
        if (attr(hit, k) !== v) fail(`${file}: ${k} is not ${v}`, hit);
    }
    const empty = links.find((l) => attr(l, "href") === "data:,");
    if (empty) fail("the empty icon is linked although the site ships favicons", empty);
    const metas = [...html.matchAll(/<meta\b[^>]*>/gi)].map((m) => m[0]);
    const tile = metas.find((m) => attr(m, "name") === "msapplication-TileColor");
    if (attr(tile ?? "", "content") !== "#1b1c1d") fail("msapplication-TileColor is not #1b1c1d", tile ?? "(none)");
    ok("every favicon the site ships is linked, with its attributes");
  },

  // A site with no favicon links the empty one.
  "favicon-none"() {
    const page = read("index.html");
    const head = element(page, page.search(/<head\b/i), "head");
    const icons = [...head.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]).filter((l) => /\bicon\b/.test(attr(l, "rel") ?? ""));
    if (icons.length !== 1 || attr(icons[0], "href") !== "data:,") fail("index.html does not link exactly the empty icon", icons.join("\n"));
    ok("the home page links the empty icon");
  },

  // params.social as a table: the build survives and the handle is read.
  "social-map"(handle) {
    const metas = [...read("index.html").matchAll(/<meta\b[^>]*>/gi)].filter((m) => attr(m[0], "name") === "twitter:site");
    if (metas.length !== 1 || attr(metas[0][0], "content") !== "@" + handle)
      fail(`want one twitter:site, @${handle}`, metas.map((m) => m[0]).join("\n") || "(no twitter:site)");
    ok("a table-shaped params.social still names the site's account");
  },

  // A site's own tags.html and _variables.scss win over the theme's.
  "site-overrides"(colour) {
    let used = false;
    const theme = [];
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      if (html.includes("site-tags-override")) used = true;
      if (/feather-tag\b/.test(html)) theme.push(rel(p));
    }
    if (!used) fail("the site's tags.html was not used");
    if (theme.length) fail("the theme's tags.html still rendered", theme.slice(0, 3).join("\n"));
    // Every feed, the front page's and the taxonomies' too, from the site's rss.xml.
    const feeds = [...walk(dir, ".xml")].filter((f) => f.endsWith("index.xml"));
    const themeFeeds = feeds.filter((f) => !readFileSync(f, "utf8").includes("site-rss-override"));
    if (!feeds.length || themeFeeds.length)
      fail("the site's _default/rss.xml was not used for every feed", themeFeeds.slice(0, 3).map(rel).join("\n"));
    if (!css().replace(/\s+/g, "").includes(`--background:${colour}`))
      fail(`the site's _variables.scss did not reach --background (${colour})`);
    ok("a site's tags.html, rss.xml and _variables.scss win over the theme's");
  },

  // Newest first across every pager, and each article's arrows on its neighbours:
  // Hugo's default order puts weight before date.
  "date-order"(section = "posts", base = "/") {
    const pagers = [];
    for (let n = 1; ; n++) {
      const p = n === 1 ? `${section}/index.html` : `${section}/page/${n}/index.html`;
      if (!existsSync(join(dir, p))) break;
      pagers.push(read(p));
    }
    if (pagers.length < 2) fail(`${section}/ has ${pagers.length} pager(s), so no order spans two`);
    const posts = [];
    for (const html of pagers) {
      for (const m of html.matchAll(/<a\b[^>]*>/g)) {
        if (!hasClass(m[0], "post-item-inner")) continue;
        // This link only: past it, the next post's date would stand in.
        const date = (element(html, m.index, "a").match(/datetime\s*=\s*["']?([0-9-]+)/) || [])[1];
        if (!date) fail(`${section}/ lists ${attr(m[0], "href")} with no date, so its order cannot be read`);
        posts.push({ href: attr(m[0], "href"), date });
      }
    }
    // Else the order and arrow checks pass over nothing.
    if (!posts.length) fail(`${section}/ has ${pagers.length} pagers and no post in them`);
    for (let i = 1; i < posts.length; i++) {
      if (posts[i].date > posts[i - 1].date)
        fail(`${section}/ lists ${posts[i].date} after ${posts[i - 1].date}`, `  ${posts[i - 1].href}\n  ${posts[i].href}`);
    }
    const file = (href) => {
      let path = new URL(href, "https://example.invalid/").pathname;
      if (path.startsWith(base)) path = path.slice(base.length);
      return join(path, "index.html");
    };
    const arrow = (html, side) => {
      const m = html.match(new RegExp(`class\\s*=\\s*["']?button ${side}["']?\\s*>\\s*(<a\\b[^>]*>)`));
      return m ? attr(m[1], "href") : undefined;
    };
    posts.forEach((post, i) => {
      const html = read(file(post.href));
      const want = { previous: posts[i - 1]?.href, next: posts[i + 1]?.href };
      for (const side of ["previous", "next"]) {
        if (arrow(html, side) !== want[side])
          fail(`${file(post.href)}: the ${side} arrow points at ${arrow(html, side) ?? "nothing"}`, `  wanted ${want[side] ?? "nothing"}`);
      }
    });
    ok(`${posts.length} posts newest first across ${pagers.length} pagers, each arrow on its neighbour`);
  },

  // Hugo's abbreviated month is empty in some languages, which left a bare day.
  "list-month"(page) {
    const html = read(page);
    const days = [...html.matchAll(/<time\b[^>]*>/g)].filter((m) => hasClass(m[0], "post-day"))
      .map((m) => text(element(html, m.index, "time")));
    if (!days.length) fail(`${page}: no list date`);
    const bare = days.find((d) => !/[^\d\s]/.test(d));
    if (bare !== undefined) fail(`${page}: a list date reads "${bare}", with no month`);
    ok(`${page}: ${days.length} list dates name their month, e.g. "${days[0]}"`);
  },

  // A taxonomy lists terms by name: its pagers are pages, not newer or older posts.
  "taxonomy-pager"(page, previous, next) {
    const html = read(page);
    // Each label on its own control: swapped, both would still be on the pager.
    // The first and last pagers have one control, so the one there is read.
    let found = 0;
    for (const [side, label] of [["previous", previous], ["next", next]]) {
      const button = html.match(new RegExp(`class\\s*=\\s*["']?button ${side}["']?[^>]*>([\\s\\S]*?)</span>\\s*</a>`))?.[1];
      if (button === undefined) continue;
      found++;
      const shown = text(button).replace(/\s+/g, " ");
      if (!shown.includes(label)) fail(`${page}: the ${side} pager reads "${shown || "nothing"}", not "${label}"`);
    }
    if (!found) fail(`${page}: no pager control`);
    ok(`${page}: the taxonomy pager reads "${previous}" and "${next}"`);
  },

  // The language label clears the copy button by its measured width. Nothing here
  // renders CSS, so the rule and the script setting it are asserted.
  "copy-label"() {
    const sel = 'pre>code[data-lang]:not([data-lang=""])::before';
    const bodies = rules(css(), sel);
    if (!bodies.some((b) => /inset-inline-end:\s*calc\(\s*var\(\s*--copy-code-width\b/.test(b)))
      fail("the language label is not placed by --copy-code-width", bodies.map((b) => `${sel}{${b}}`).join("\n") || `(no ${sel} rule)`);
    const js = [...walk(dir, ".js")].map((f) => readFileSync(f, "utf8")).join("\n");
    if (!/\.style\.setProperty\(\s*["']--copy-code-width["']\s*,[^)]*\.offsetWidth\b/.test(js))
      fail("no script sets --copy-code-width from the button's measured width");
    ok("the language label is placed by the copy button's measured width");
  },

  // The youtube shortcode loads nothing from YouTube until it is played: its
  // thumbnail is the site's own, and the player is a click away.
  youtube() {
    const remote = /^(?:https?:)?\/\/(?:[\w-]+\.)*(?:youtube(?:-nocookie)?\.com|ytimg\.com|youtu\.be)\//i;
    let links = 0;
    for (const p of pages(dir)) {
      const html = readFileSync(p, "utf8");
      for (const m of html.matchAll(/<(?:iframe|img|script|link|source|video|embed|object)\b[^>]*>/gi)) {
        const url = attr(m[0], "src") ?? attr(m[0], "href") ?? attr(m[0], "data") ?? "";
        if (remote.test(url)) fail(`${rel(p)}: the page loads ${url} before anything is played`, m[0]);
      }
      for (const m of html.matchAll(tagRe("a"))) {
        if (!hasClass(m[0], "youtube__link")) continue;
        links++;
        if (!/^https:\/\/www\.youtube\.com\/watch\?v=/.test(attr(m[0], "href") ?? "")) fail(`${rel(p)}: a video link does not open the video on YouTube`, m[0]);
        if (!/^https:\/\/www\.youtube-nocookie\.com\/embed\//.test(attr(m[0], "data-embed") ?? "")) fail(`${rel(p)}: a video's player is not from youtube-nocookie.com`, m[0]);
        const img = element(html, m.index, "a").match(tagRe("img"))?.[0];
        if (!img || remote.test(attr(img, "src") ?? "")) fail(`${rel(p)}: a video has no thumbnail served by the site`, m[0]);
      }
    }
    if (!links) fail("no youtube video was rendered anywhere");
    ok(`${links} youtube videos load nothing from YouTube until played, each with a thumbnail served by the site`);
  },

  // An indented block's pre takes focus from copy-code.js, clipboard or not.
  "code-focus"() {
    const js = [...walk(dir, ".js")].map((f) => readFileSync(f, "utf8")).find((s) => s.includes("copy-code--done")) ?? "";
    const focus = js.search(/\.tabIndex\s*=\s*0\b/);
    const bail = js.search(/!navigator\.clipboard\)\s*return\b/);
    if (focus < 0 || (bail >= 0 && bail < focus)) fail("an indented code block takes no keyboard focus, at least without a clipboard");
    ok("an indented code block takes keyboard focus, clipboard or not");
  },

  // A linenos=table table sits outside the pre, so pre's ltr does not reach it.
  "code-ltr"() {
    if (!rules(css(), ".highlight").some((b) => declares(b, "direction", "ltr")))
      fail("no .highlight rule keeps a linenos=table gutter left of the code on an RTL page");
    ok("a linenos=table gutter stays left of the code on an RTL page");
  },

  // KaTeX sets no direction and no overflow: the theme has to.
  math() {
    const all = css();
    if (!rules(all, ".katex").some((b) => declares(b, "direction", "ltr") && declares(b, "unicode-bidi", "isolate")))
      fail("no .katex rule keeps a formula left to right, isolated, on an RTL page");
    if (!rules(all, "html .katex-display").some((b) => declares(b, "overflow-x", "auto") && declares(b, "direction", "ltr") && b.includes("padding-block")))
      fail("no html .katex-display rule scrolls a wide formula in its own LTR box, with room for its limits");
    const js = [...walk(dir, ".js")].map((f) => readFileSync(f, "utf8")).find((s) => s.includes("katex-display")) ?? "";
    if (!/\.tabIndex\s*=\s*0\b/.test(js) || js.includes("scrollWidth"))
      fail("not every display formula is a tab stop, so a keyboard cannot scroll one that overflows after a resize");
    ok("a formula reads left to right on an RTL page, and a wide one scrolls in its own box, from its start, by keyboard too");
  },

  // Colours a static scan never sees in use (focus ring, script-written status and
  // dates), read from each scheme's compiled tokens so a site's own are checked too.
  contrast() {
    const sheet = css();
    const lum = (hex) => {
      const h = hex.replace("#", "");
      const full = h.length === 3 ? [...h].map((c) => c + c).join("") : h;
      return [0, 2, 4]
        .map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
    };
    const ratio = (a, b) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    // [token, ground, minimum]: 3 for a non-text indicator, 4.5 for small text.
    const pairs = [
      ["focus-ring", "background", 3],
      ["focus-ring", "background-header", 3],
      ["focus-ring", "background-secondary", 3],
      ["copy-done", "background-header", 4.5],
      ["copy-failed", "background-header", 4.5],
      ["color-secondary", "background", 4.5],
      ["color", "background-secondary", 4.5],
      ["field-border-color", "background", 3],
      ["field-border-color", "background-secondary", 3],
      ["placeholder-color", "background-secondary", 4.5],
      ["color-strong", "background-secondary", 4.5],
      ...["note", "tip", "important", "warning", "caution"].map((t) => [`alert-${t}`, "background", 4.5]),
    ];
    const bad = [];
    for (const scheme of ["light", "dark"]) {
      const body = rules(sheet, `:root:where([data-theme=${scheme}])`).join(";");
      // Three or six digits, or white and black: lum() reads no other form.
      const token = (name) => {
        const v = body.match(new RegExp(`--${name}:\\s*(#(?:[0-9a-fA-F]{3}){1,2}|white|black)\\b`))?.[1];
        return { white: "#fff", black: "#000" }[v] ?? v;
      };
      for (const [fg, bg, min] of pairs) {
        if (!token(fg) || !token(bg)) { bad.push(`${scheme}: --${fg} or --${bg} is not a hex colour`); continue; }
        const r = ratio(token(fg), token(bg));
        if (r < min) bad.push(`${scheme}: --${fg} ${token(fg)} on --${bg} ${token(bg)} is ${r.toFixed(2)}:1, under ${min}`);
      }
      const field = token("background-secondary");
      if (field && token("color-strong") && token("placeholder-color")
        && ratio(token("color-strong"), field) <= ratio(token("placeholder-color"), field))
        bad.push(`${scheme}: a search field's placeholder is brighter than the text typed into it`);
    }
    // The tokens prove nothing if a rule paints a literal outline. normalize.css's
    // Firefox ring is in ButtonText, a system colour, so it is left to the browser.
    for (const m of sheet.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      for (const [, value] of m[2].matchAll(/(?:^|;)\s*outline(?:-color)?:([^;]*)/g)) {
        const v = value.trim();
        if (!/^(?:none|0|1px dotted ButtonText)$/.test(v) && !v.includes("var(--focus-ring)"))
          bad.push(`${m[1].trim()}: an outline in ${v}, not var(--focus-ring)`);
      }
      if (m[1].split(",").map((x) => x.trim()).includes(".search-results time") && /(?:^|;)\s*opacity:/.test(m[2]))
        bad.push(".search-results time: dimmed by opacity");
    }
    if (!rules(sheet.replaceAll('"', ""), ".search-form input[type=search]::placeholder")
      .some((b) => declares(b, "color", "var(--placeholder-color)") && declares(b, "opacity", "1")))
      bad.push(".search-form input::placeholder: not var(--placeholder-color) at full opacity");
    if (!rules(sheet.replaceAll('"', ""), ".search-form input[type=search]").some((b) => declares(b, "color", "var(--color-strong)")))
      bad.push(".search-form input: its text is not var(--color-strong)");
    for (const t of ["done", "failed"])
      if (!rules(sheet, `.copy-code.copy-code--${t}`).some((b) => declares(b, "color", `var(--copy-${t})`)))
        bad.push(`.copy-code.copy-code--${t}: no rule in var(--copy-${t}), so the dark theme's button reset wins`);
    if (bad.length) fail("a colour under its contrast minimum", bad.join("\n"));
    ok(`${pairs.length * 2} colour pairs meet their contrast minimum in both schemes`);
  },
};

const run = checks[check];
if (!run) fail(`unknown check ${check}`, `known: ${Object.keys(checks).join(", ")}`);
run(...args);
