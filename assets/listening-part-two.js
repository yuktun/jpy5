// The first four lessons use flat question IDs. Later lessons already render
// separate groups and keep distinct keys for prompt and expression notes.
window.JPY5ListeningPartTwo = (() => {
  function questions(items, card) {
    return [false, true].map(expression => {
      const cards = items.filter(q => q.id.startsWith("tb-e") === expression).map(card);
      return `<section class="textbook-listen-section"><div class="textbook-answer-grid">${cards.join("")}</div></section>`;
    }).join("");
  }

  function make(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function prepare(stage, initialPart, furigana) {
    const readings = { 聞: "き", 内容: "ないよう", 表現: "ひょうげん", 取: "と", 言: "い" };
    const instruction = text => furigana ? text.replace(/聞|内容|表現|取|言/g,
      word => "<ruby>" + word + "<rt>" + readings[word] + "</rt></ruby>") : text;
    const list = stage.querySelector(".textbook-activity-list");
    const sections = [...stage.querySelectorAll(".textbook-listen-section")];
    const second = make("section", "textbook-activity-card listening-questions");
    second.innerHTML = '<header class="listening-part-two-heading"><h2 lang="ja">' + instruction("2. 聞いてみよう") + '</h2></header>';
    const labels = ["內容理解", "表現理解"];
    sections.forEach((group, i) => {
      group.id = `listening-part-${i + 1}`;
      group.setAttribute("aria-labelledby", group.id + "-title");
      const heading = make("h3", "listening-group-title", `${i + 1}）${labels[i]}`);
      heading.id = group.id + "-title";
      const prompt = make("p", "listening-instruction");
      prompt.innerHTML = instruction(i ? "表現を聞き取りましょう。どう言いましたか。" : "内容を聞き取りましょう。");
      prompt.lang = "ja";
      group.prepend(heading, prompt);
      second.append(group);
    });
    list.firstElementChild.after(second);
    stage.querySelector(":scope > .stage-heading")?.remove();
    const body = make("div", "listening-activity-body");
    body.append(...stage.childNodes);
    body.append(make("p", "listening-activity-note", "自由作答，不自動評分。筆記會自動儲存，查看參考答案不會覆寫你的答案。"));

    const nav = make("nav", "listening-index");
    nav.setAttribute("aria-label", "課本活動目錄");
    nav.append(make("h2", "", "課本活動目錄"));
    const trigger = make("button", "listening-index-trigger", "目錄");
    trigger.type = "button";
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-expanded", "false");
    const sheet = make("dialog", "listening-index-sheet");
    sheet.setAttribute("aria-label", "課本活動目錄");
    const close = make("button", "listening-index-close", "關閉");
    close.type = "button";
    sheet.append(close);
    stage.append(nav, body, trigger, sheet);

    const entries = [];
    function jump(heading) {
      if (sheet.open) sheet.close();
      heading.focus({preventScroll: true});
      const align = () => {
        heading.scrollIntoView({behavior: "instant", block: "start"});
        update();
      };
      align();
      // Closing a sheet may change the viewport width and reflow the cards.
      requestAnimationFrame(() => {
        if (heading.isConnected && document.activeElement === heading) align();
      });
    }
    function add(heading, label, count) {
      const link = make("a", count ? "listening-index-part" : "", label);
      heading.tabIndex = -1;
      link.href = "?mode=activities#" + heading.id;
      if (count) link.append(make("span", "", count + " 題"));
      else link.lang = "ja";
      link.addEventListener("click", event => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        jump(heading);
      });
      entries.push({heading, link});
      nav.append(link);
    }
    for (const activity of list.querySelectorAll(":scope > .textbook-activity-card")) {
      const heading = activity.querySelector("header h2");
      const title = heading.cloneNode(true);
      title.querySelectorAll("rt, rp").forEach(node => node.remove());
      const label = title.textContent.trim();
      heading.id = "listening-activity-" + label.split(".")[0];
      add(heading, label);
      if (activity === second) sections.forEach((group, i) =>
        add(group.querySelector("h3"), labels[i], group.querySelectorAll(".textbook-answer-card").length));
    }

    const mobile = matchMedia("(max-width: 680px)");
    let current, frame;
    function update() {
      let active = entries[0];
      for (const entry of entries) {
        if (entry.heading.getBoundingClientRect().top <= 48) active = entry;
      }
      if (current === active) return;
      current?.link.removeAttribute("aria-current");
      current = active;
      current.link.setAttribute("aria-current", "location");
      if (!mobile.matches) {
        const box = nav.getBoundingClientRect(), item = current.link.getBoundingClientRect();
        if (item.top < box.top || item.bottom > box.bottom) nav.scrollTop += item.top - box.top - box.height / 3;
      }
    }
    function queue() {
      if (!frame) frame = requestAnimationFrame(() => { frame = null; update(); });
    }
    function layout() {
      if (sheet.open) sheet.close();
      if (mobile.matches) sheet.prepend(nav);
      else stage.prepend(nav);
      current?.link.removeAttribute("aria-current");
      current = null;
      queue();
    }
    trigger.onclick = () => {
      sheet.showModal();
      trigger.setAttribute("aria-expanded", "true");
      (current || entries[0]).link.focus();
    };
    close.onclick = () => sheet.close();
    sheet.onclose = () => trigger.setAttribute("aria-expanded", "false");
    sheet.onclick = event => {
      const box = sheet.getBoundingClientRect();
      if (event.target === sheet && (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom)) sheet.close();
    };
    const controller = new AbortController();
    const {signal} = controller;
    mobile.addEventListener("change", layout, {signal});
    window.addEventListener("scroll", queue, {passive: true, signal});
    window.addEventListener("resize", queue, {signal});
    const resize = new ResizeObserver(queue);
    resize.observe(body);
    layout();
    const target = initialPart ? sections[initialPart - 1].querySelector("h3")
      : entries.find(entry => "#" + entry.heading.id === location.hash)?.heading;
    if (target) requestAnimationFrame(() => {
      if (body.isConnected) jump(target);
    });
    return () => {
      controller.abort();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }
  return {prepare, questions};
})();
