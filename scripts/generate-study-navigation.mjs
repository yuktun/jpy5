import { readFile, writeFile } from "node:fs/promises";
import { buildHomeLink, buildStudyHeader, lessons, readingNav } from "./study-navigation-template.mjs";

const check = process.argv.includes("--check");
const navigation = JSON.parse(await readFile("assets/lesson-navigation.json", "utf8"));
const paths = navigation.lessons.flatMap(lesson => [navigation.hubs[lesson], ...Object.values(navigation.routes[lesson])]);
const differences = [];

for (const path of paths) {
  const [, number, route] = path.match(/^chapter-(\d+)(?:-([a-z]+))?\.html$/);
  const lesson = Number(number);
  const reader = route === "reading";
  if (!lessons[lesson]) throw new Error(`Missing title for lesson ${lesson}`);
  const original = await readFile(path, "utf8");
  const newline = original.includes("\r\n") ? "\r\n" : "\n";
  // The reader owns its header and controls, sharing the home link and secondary navigation.
  const headerPattern = reader
    ? /<a class="reader-course-link"[^>]*>[\s\S]*?<\/a>/
    : /<header class="site-header book-study-header">[\s\S]*?<\/header>(?:\s*<nav class="book-secondary-nav[^"]*"[^>]*>[\s\S]*?<\/nav>)?/;
  if (!headerPattern.test(original)) throw new Error(`Missing shared study header in ${path}`);
  const header = reader ? buildHomeLink("reader") : buildStudyHeader(navigation, lesson, route).replaceAll("\n", newline);
  let updated = original.replace(headerPattern, header);
  if (reader) {
    const nav = /<nav class="book-secondary-nav reader-mobile-tabs"[\s\S]*?<\/nav>/;
    if (!nav.test(original)) throw new Error(`Missing reading navigation in ${path}`);
    updated = updated.replace(nav, readingNav(lesson).replaceAll("\n", newline));
  }
  if (updated === original) continue;
  differences.push(path);
  if (!check) await writeFile(path, updated);
}

if (check && differences.length) throw new Error(`Study header needs regeneration in ${differences.join(", ")}`);
console.log(check ? "Study headers match the template." : `Updated ${differences.length} study headers.`);
