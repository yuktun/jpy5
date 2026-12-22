import assert from "node:assert/strict";
import {spawn} from "node:child_process";
import {once} from "node:events";
import {createHash} from "node:crypto";
import {chromium} from "playwright";

const server = spawn(process.execPath, ["scripts/serve-public.mjs"], {stdio:["ignore","pipe","inherit"]});
const base = "http://127.0.0.1:8000/";
let browser;
try {
  await Promise.race([once(server.stdout,"data"),once(server,"exit").then(() => {throw Error("Preview failed");})]);
  browser = await chromium.launch({channel:process.env.JPY5_BROWSER_CHANNEL || "msedge"});
  for (const width of [320, 1440]) {
    const context = await browser.newContext({viewport:{width,height:840}, colorScheme:width===320 ? "dark" : "light"});
    await context.route("https://**/*", route => route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const fits = async () => assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
    await page.goto(base+"chapter-15.html");
    const links = page.locator("#teacher-december a[download]");
    assert.equal(await links.count(),3);
    const expected = ["a069ee30c15e663597febead0e87555390f8ff548295cdd5be4442ee75afbb3f",
      "5f12974d354e94f6111ff33a295ca8e0043daf86ec3437ba264e5cf2dd337685",
      "8f8890051457f541625db7c4addadb571a162555edae082cf8435890e4e1367f"];
    for (const [i,link] of (await links.all()).entries()) {
      const response = await fetch(base+await link.getAttribute("href"));
      assert.equal(response.status,200);
      assert.equal(createHash("sha256").update(Buffer.from(await response.arrayBuffer())).digest("hex"),expected[i]);
    }
    await page.locator('#teacher-december [href$="-wakedehanai"]').click();
    await page.locator("#teacher-december-wakedehanai[open]").waitFor();
    assert.equal(await page.locator(".note-card .l15-december-note").count(),8);
    assert.equal(await page.locator("[data-classroom-examples]").count(),6);
    assert.equal(await page.locator("[data-classroom-examples] li").count(),28);
    assert.equal(await page.locator("[data-classroom-examples]:visible").count(),0);
    const answers = page.locator(".l15-class-practice .l15-class-answer");
    assert.equal(await answers.count(),9);
    assert.equal(await answers.locator(".teacher-addition-body:visible").count(),0);
    await page.locator(".l15-class-practice input").first().check();
    await answers.first().locator("summary").click();
    assert.match(await answers.first().innerText(),/必ずしも ／ 幸せな/);
    await page.evaluate(() => document.querySelectorAll("details.l15-december-note,details.textbook-practice,details.textbook-answer,details.l15-class-answer").forEach(el => el.open=true));
    assert.equal(await page.locator("[data-classroom-examples] li:visible").count(),28);
    await fits();
    const pages = await page.locator(".l15-december-note a").evaluateAll(links => links.map(a=>[a.pathname.split("-").at(-1),a.hash,a.textContent]));
    for(const [file,first,last] of [["20261212.pdf",2,21],["20261219.pdf",1,36]]) {
      const covered = new Set();
      for(const [,hash,label] of pages.filter(([path])=>path===file)){
        const [,start,end] = label.match(/第 (\d+)(?:–(\d+))? 頁/);
        assert.equal(hash,"#page="+start);
        for(let p=Number(start);p<=Number(end || start);p++)covered.add(p);
      }
      for(let p=first;p<=last;p++)assert(covered.has(p),file+" page "+p);
    }
    await page.goto(base+"chapter-15-vocabulary.html#vocab-list");
    assert.equal(await page.locator(".vocab-row").count(),146);
    assert.equal(await page.locator(".vocab-row .l15-december-note").count(),44);
    await page.locator("#vocab-search").fill("出馬");
    await page.locator("#vocab-18 .l15-december-note summary").click();
    await fits();
    await page.goto(base+"chapter-15-textbook.html?mode=activities#listening-part-1");
    assert.equal(await page.locator("[data-reference] .l15-december-note").count(),8);
    assert.equal(await page.locator(".textbook-task-card .l15-december-note").count(),4);
    assert.equal(await page.locator("[data-reference]:visible").count(),0);
    await page.locator('[data-draft="tb-e2"]').fill("営業マン");
    await page.locator('[data-reference-toggle="tb-e2"]').click();
    await page.locator('[data-reference="tb-e2"] .l15-december-note summary').click();
    await fits();
    await page.goto(base+"chapter-15-textbook.html?mode=dialogue#teacher-dec12-farewell");
    await page.locator("#teacher-dec12-farewell[open] .teacher-example").first().waitFor();
    assert.equal(await page.locator(".dialogue-row:has([data-focus-line='8']) #teacher-dec12-farewell").count(),1);
    await fits();
    await page.goto(base+"chapter-15-textbook.html?mode=activities");
    assert.equal(await page.locator('[data-draft="tb-e2"]').inputValue(),"営業マン");
    assert.deepEqual(errors,[]);
    console.log("Lesson 15 December classroom materials and drafts passed at "+width+"px.");
    await context.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
