(() => {
  function prepareDock(audio) {
    const workspace = audio.closest(".audio-workspace");
    const dock = document.createElement("div");
    dock.className = "reading-audio-dock listening-audio-dock";
    dock.setAttribute("role", "group");
    dock.setAttribute("aria-label", "課文音訊");
    dock.innerHTML = `
      <button type="button" class="reading-audio-dock-play" data-dock-play aria-label="播放課文音訊">▶</button>
      <div class="reading-audio-dock-main">
        <div class="reading-audio-dock-meta">
          <span data-dock-label>課本原聲</span>
          <span data-dock-time aria-hidden="true">0:00 / 0:00</span>
        </div>
        <input type="range" data-dock-progress aria-label="播放進度" min="0" max="1" step="any" value="0" disabled>
      </div>
      <div class="reading-audio-dock-speed"></div>
      <button type="button" data-dock-full aria-label="從頭播放完整課文音訊" hidden>全文</button>`;

    const play = dock.querySelector("[data-dock-play]");
    const progress = dock.querySelector("[data-dock-progress]");
    const label = dock.querySelector("[data-dock-label]");
    const time = dock.querySelector("[data-dock-time]");
    const speed = dock.querySelector(".reading-audio-dock-speed");
    const full = dock.querySelector("[data-dock-full]");
    const fallback = workspace.querySelector(".listening-audio-fallback");
    const select = JPY5PlaybackSpeed.attach([audio], speed);
    const player = JPY5SegmentPlayer.attach(audio);

    const formatTime = seconds => {
      const whole = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
      return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
    };

    const update = () => {
      const duration = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
      const playing = !audio.paused && !audio.ended;
      const current = formatTime(audio.currentTime);
      const total = formatTime(duration);
      play.textContent = playing ? "❚❚" : "▶";
      play.setAttribute("aria-label", playing ? "暫停課文音訊" : "播放課文音訊");
      label.textContent = player.playingSegment ? "單句重播" : "課本原聲";
      if (!player.playingSegment && document.activeElement === full) play.focus({preventScroll: true});
      full.hidden = !player.playingSegment;
      time.textContent = `${current} / ${total}`;
      progress.disabled = !duration;
      progress.max = duration || 1;
      progress.value = duration ? audio.currentTime : 0;
      progress.setAttribute("aria-valuetext", `${current} / ${total}`);
      progress.style.setProperty("--dock-progress", duration ? `${100 * audio.currentTime / duration}%` : "0%");
    };

    const showNative = () => {
      const hadFocus = dock.contains(document.activeElement);
      dock.hidden = true;
      document.documentElement.classList.remove("listening-dock-ready");
      workspace.append(select.closest("label"));
      fallback.hidden = !audio.error;
      if (hadFocus) audio.focus();
    };
    const restoreDock = () => {
      if (!dock.hidden || audio.error) return;
      const hadFocus = workspace.contains(document.activeElement);
      dock.hidden = false;
      fallback.hidden = true;
      speed.append(select.closest("label"));
      document.documentElement.classList.add("listening-dock-ready");
      if (hadFocus) play.focus();
    };

    play.addEventListener("click", () => {
      player.cancel();
      if (audio.paused || audio.ended) audio.play().catch(showNative);
      else audio.pause();
      update();
    });
    progress.addEventListener("input", () => {
      player.cancel();
      audio.currentTime = progress.valueAsNumber;
      update();
    });
    full.addEventListener("click", () => {
      player.full();
      update();
    });
    for (const event of ["loadedmetadata", "durationchange", "timeupdate", "play", "pause", "ended", "seeking", "seeked"]) {
      audio.addEventListener(event, update);
    }
    audio.addEventListener("error", showNative);
    audio.addEventListener("loadedmetadata", restoreDock);
    document.body.append(dock);
    document.documentElement.classList.add("listening-dock-ready");
    if (audio.error) showNative();
    update();
    return player;
  }

  function decorateDialogue(stage, translations, translated, expanded) {
    const speakers = new Map();
    const dialogue = stage.querySelector(".dialogue-list");
    dialogue?.querySelectorAll(":scope > .dialogue-row").forEach((row, index) => {
      const speaker = row.querySelector(":scope > b");
      const line = row.querySelector(":scope > p");
      if (!speaker || !line) return;
      const key = speaker.textContent.trim();
      if (!speakers.has(key)) speakers.set(key, speakers.size % 4);
      row.dataset.speakerTone = speakers.get(key);
      speaker.lang = line.lang = "ja";

      const tools = document.createElement("div");
      tools.className = "listening-line-tools";
      const replay = row.querySelectorAll(":scope > [data-listen], :scope > [data-listen-target], .dialogue-row-actions [data-listen-target]");
      for (const button of replay) {
        button.classList.add("listening-line-control");
        button.type = "button";
        button.title = button.textContent.replace("▶", "").trim();
        button.setAttribute("aria-label", button.title);
        const number = replay.length > 1 ? button.dataset.listenTarget : "";
        button.textContent = number ? `▶ ${number}` : "▶";
        if (!button.closest(".dialogue-row-actions")) tools.append(button);
      }
      const replayGroup = row.querySelector(":scope > .dialogue-row-actions");
      if (replayGroup) tools.append(replayGroup);

      const panels = document.createElement("div");
      panels.className = "listening-line-panels";
      function inlineControl(text, name, panel) {
        panel.id = `listening-line-${index + 1}-${text === "譯" ? "translation" : "notes"}`;
        panel.hidden = !(expanded.get(panel.id) ?? (text === "譯" && translated));
        if (!panel.hidden) panel.querySelectorAll(".teacher-addition").forEach(note => { note.open = true; });
        const button = document.createElement("button");
        button.type = "button";
        button.className = "listening-line-control listening-line-reveal";
        button.textContent = text;
        button.title = name;
        button.setAttribute("aria-label", name);
        button.setAttribute("aria-controls", panel.id);
        if (text === "譯") button.dataset.lineTranslation = "";
        button.setAttribute("aria-expanded", String(!panel.hidden));
        button.addEventListener("click", () => {
          panel.hidden = !panel.hidden;
          expanded.set(panel.id, !panel.hidden);
          if (!panel.hidden) panel.querySelectorAll(".teacher-addition").forEach(note => { note.open = true; });
          button.setAttribute("aria-expanded", String(!panel.hidden));
        });
        tools.append(button);
        panels.append(panel);
      }

      const translation = translations?.[index]?.[1];
      if (translation) {
        const paragraph = document.createElement("p");
        paragraph.lang = "zh-Hant";
        paragraph.className = "listening-line-translation";
        paragraph.textContent = translation;
        inlineControl("譯", "顯示中文翻譯", paragraph);
      }
      const notes = [...row.querySelectorAll(":scope > .teacher-addition")];
      const overview = index === 0 && stage.querySelector("[data-dialogue-overview]");
      if (notes.length || overview) {
        const panel = document.createElement("div");
        function label(text) {
          const title = document.createElement("h3");
          title.className = "listening-note-label";
          title.textContent = text;
          panel.append(title);
        }
        if (overview) {
          label("會話總覽");
          panel.append(overview);
          if (notes.length) label("本句筆記");
        }
        panel.append(...notes);
        inlineControl("筆", "顯示老師筆記", panel);
      }
      row.append(tools, panels);
    });
  }

  window.JPY5ListeningStudy = {
    attach(audio, stage, showFocusDetail) {
      const modes = document.querySelector(".listening-modes");
      const buttons = [...modes.querySelectorAll("[data-mode]")];
      const more = modes.querySelector(".listening-more");
      const summary = more.querySelector("summary");
      const tools = document.querySelector(".site-utilities");
      const progress = document.querySelector(".listening-progress");
      tools.querySelector(".site-utility-panel").append(progress);
      progress.hidden = false;
      const aids = document.querySelector(".listening-aids");
      const kana = aids.querySelector("#furigana-toggle");
      const full = aids.querySelector("[data-listening-translation]");
      const grammar = window.JPY5ListeningGrammar?.(stage, showFocusDetail);
      let translated = false;
      let hideFocus = false;
      const expanded = new Map();

      function showTranslation(button, visible) {
        button.setAttribute("aria-expanded", String(visible));
        document.getElementById(button.getAttribute("aria-controls")).hidden = !visible;
      }
      full.onclick = () => {
        translated = !translated;
        full.setAttribute("aria-pressed", String(translated));
        stage.querySelectorAll("[data-line-translation]").forEach(button => {
          expanded.delete(button.getAttribute("aria-controls"));
          showTranslation(button, translated);
        });
      };

      function revealNote() {
        const target = document.getElementById(location.hash.slice(1));
        const panel = target?.closest(".listening-line-panels > div");
        if (!panel || !stage.contains(panel)) return;
        if (hideFocus) stage.querySelector("#toggle-focus")?.click();
        if (panel.hidden) stage.querySelector('[aria-controls="' + panel.id + '"]').click();
        target.querySelectorAll(".teacher-addition").forEach(note => { note.open = true; });
        target.scrollIntoView({ block: "start", behavior: "instant" });
      }
      window.addEventListener("hashchange", revealNote);

      function updateAids(mode, furigana) {
        const heading = stage.querySelector(".stage-heading");
        const dialogue = mode === "dialogue";
        kana.setAttribute("aria-pressed", String(furigana));
        full.hidden = !dialogue;
        full.setAttribute("aria-pressed", String(translated));
        aids.replaceChildren(kana, full);
        if (dialogue) {
          const focus = heading.querySelector("#toggle-focus");
          if (focus) {
            aids.append(focus);
            const answers = [...stage.querySelectorAll("[data-focus-line]")].map(button => {
              button.onclick = () => showFocusDetail(button.dataset.focusLine);
              return { button, words: [...button.childNodes] };
            });
            focus.addEventListener("click", () => {
              grammar?.restore();
              hideFocus = focus.getAttribute("aria-pressed") === "true";
              focus.setAttribute("aria-pressed", String(!hideFocus));
              focus.classList.toggle("active", hideFocus);
              for (const { button, words } of answers) {
                button.disabled = hideFocus;
                button.setAttribute("aria-label", hideFocus ? "底線句已隱藏" : "查看底線句解釋");
                if (hideFocus) button.textContent = "＿＿＿＿＿＿＿＿";
                else button.replaceChildren(...words);
              }
              full.disabled = hideFocus;
              grammar?.paint();
            });
          }
          if (grammar) aids.append(grammar.toggle);
          const shadow = heading.querySelector("[data-shadow-start]");
          if (shadow) {
            aids.append(shadow);
            heading.querySelector(".heading-actions")?.remove();
          }
          heading.append(aids);
          if (hideFocus && focus) focus.click();
          else grammar?.paint();
        } else if (mode === "activities") {
          stage.querySelector(".listening-activity-body").prepend(aids);
        } else if (heading) {
          heading.after(aids);
        } else {
          stage.prepend(aids);
        }
      }

      const knownModes = new Set(buttons.map(button => button.dataset.mode));
      const oldSections = new Map([["prompts", 1], ["comprehension", 1], ["expressions", 2]]);
      let section;
      let disposeContents;

      more.addEventListener("click", event => {
        if (!more.open || !event.target.closest("[data-mode]")) return;
        more.open = false;
        summary.focus({preventScroll: true});
      });
      document.addEventListener("pointerdown", event => {
        if (!more.contains(event.target)) more.open = false;
      });
      more.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        more.open = false;
        summary.focus();
      });
      return {
        player: prepareDock(audio),
        initialMode(saved) {
          const requested = new URLSearchParams(location.search).get("mode");
          const mode = knownModes.has(requested) || oldSections.has(requested) || requested === "translation" ? requested : saved;
          translated = mode === "translation";
          if (location.hash === "#teacher-dec05-overview") return "dialogue";
          section = location.hash.match(/^#listening-part-([12])(?:-title)?$/)?.[1] || oldSections.get(mode);
          if (section) return "activities";
          return knownModes.has(mode) ? mode : "dialogue";
        },
        rendered(mode, translations, furigana) {
          if (mode === "dialogue") grammar?.restore();
          else grammar?.reset();
          const previous = stage.dataset.listeningMode;
          if (previous && previous !== mode) {
            expanded.clear();
            hideFocus = false;
            full.disabled = false;
            translated = false;
          }
          disposeContents?.();
          disposeContents = null;
          if (mode === "activities") {
            disposeContents = JPY5ListeningPartTwo.prepare(stage, section, furigana);
            section = null;
          }
          updateAids(mode, furigana);
          stage.dataset.listeningMode = mode;
          for (const button of buttons) {
            const active = button.dataset.mode === mode;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
          }
          const extra = more.querySelector("[data-mode].active");
          summary.classList.toggle("active", Boolean(extra));
          summary.setAttribute("aria-label", extra ? `更多練習，目前為${extra.textContent}` : "更多練習");
          if (mode === "dialogue") {
            decorateDialogue(stage, translations, translated, expanded);
            if (!previous && location.hash) requestAnimationFrame(revealNote);
          }
        },
      };
    },
  };
})();
