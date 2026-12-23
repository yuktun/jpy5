import { readdir, readFile, writeFile } from "node:fs/promises";
import { buildHomeLink, buildSiteNav, buildStudyHeader, lessons, readingNav } from "./study-navigation-template.mjs";

const check = process.argv.includes("--check");
const navigation = JSON.parse(await readFile("assets/lesson-navigation.json", "utf8"));
const studyPaths = new Set(navigation.lessons.flatMap(lesson => [navigation.hubs[lesson], ...Object.values(navigation.routes[lesson])]));
const paths = (await readdir(".")).filter(path => path.endsWith(".html")).sort();
for (const path of studyPaths) {
  if (!paths.includes(path)) throw new Error(`Missing study page ${path}`);
}
const siteNavPattern = /<nav class="site-nav" aria-label="網站導覽">[\s\S]*?<\/nav>/g;
const differences = [];

for (const path of paths) {
  const original = await readFile(path, "utf8");
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  if ([...original.matchAll(siteNavPattern)].length !== 1) throw new Error(`Expected one shared site navigation in ${path}`);
  let updated = original.replace(siteNavPattern, buildSiteNav(path, studyPaths.has(path) ? "" : "      ").replaceAll("\n", newline));
  if (studyPaths.has(path)) {
    const [, number, route] = path.match(/^chapter-(\d+)(?:-([a-z]+))?\.html$/);
    const lesson = Number(number);
    const reader = route === "reading";
    if (!lessons[lesson]) throw new Error(`Missing title for lesson ${lesson}`);
    // The reader owns its header and controls, sharing the home link and secondary navigation.
    const headerPattern = reader
      ? /<a class="reader-course-link"[^>]*>[\s\S]*?<\/a>/
      : /<header class="site-header book-study-header">[\s\S]*?<\/header>(?:\s*<nav class="book-secondary-nav[^"]*"[^>]*>[\s\S]*?<\/nav>)?/;
    if (!headerPattern.test(updated)) throw new Error(`Missing shared study header in ${path}`);
    const header = reader ? buildHomeLink("reader") : buildStudyHeader(navigation, lesson, route).replaceAll("\n", newline);
    updated = updated.replace(headerPattern, header);
    if (reader) {
      const nav = /<nav class="book-secondary-nav reader-mobile-tabs"[\s\S]*?<\/nav>/;
      if (!nav.test(updated)) throw new Error(`Missing reading navigation in ${path}`);
      updated = updated.replace(nav, readingNav(lesson).replaceAll("\n", newline));
    }
  }
  if (updated === original) continue;
  differences.push(path);
  if (!check) await writeFile(path, updated);
}

if (check && differences.length) throw new Error(`Study header needs regeneration in ${differences.join(", ")}`);
console.log(check ? "Study headers match the template." : `Updated ${differences.length} study headers.`);
