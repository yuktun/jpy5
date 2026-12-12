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

  function decorateDialogue(stage, translations) {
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
        panel.hidden = true;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "listening-line-control listening-line-reveal";
        button.textContent = text;
        button.title = name;
        button.setAttribute("aria-label", name);
        button.setAttribute("aria-controls", panel.id);
        button.setAttribute("aria-expanded", "false");
        button.addEventListener("click", () => {
          panel.hidden = !panel.hidden;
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
      const notes = row.querySelectorAll(":scope > .teacher-addition");
      if (notes.length) {
        const panel = document.createElement("div");
        panel.append(...notes);
        inlineControl("筆", "顯示老師筆記", panel);
      }
      row.append(tools, panels);
    });
  }

  window.JPY5ListeningStudy = {
    attach(audio, stage) {
      const modes = document.querySelector(".listening-modes");
      const buttons = [...modes.querySelectorAll("[data-mode]")];
      const more = modes.querySelector(".listening-more");
      const summary = more.querySelector("summary");
      const switches = [...modes.querySelectorAll("[data-listening-group-switch]")];
      const groups = [...modes.querySelectorAll("[data-listening-group]")];
      const settings = document.querySelector(".listening-settings");
      const recentModes = new Map();
      const knownModes = new Set(buttons.map(button => button.dataset.mode));
      const aliases = new Map([["prompts", "comprehension"], ["expressions", "comprehension"]]);
      const normalize = mode => aliases.get(mode) || mode;

      more.addEventListener("click", event => {
        if (!more.open || !event.target.closest("[data-mode]")) return;
        more.open = false;
        summary.focus({preventScroll: true});
      });
      document.addEventListener("pointerdown", event => {
        if (!more.contains(event.target)) more.open = false;
        if (!settings.contains(event.target)) settings.open = false;
      });
      more.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        more.open = false;
        summary.focus();
      });
      settings.addEventListener("keydown", event => {
        if (event.key !== "Escape") return;
        settings.open = false;
        settings.querySelector("summary").focus();
      });
      settings.querySelector("button").addEventListener("click", () => {
        settings.open = false;
        settings.querySelector("summary").focus({preventScroll: true});
      });
      for (const toggle of switches) {
        toggle.addEventListener("click", () => {
          const key = toggle.dataset.listeningGroupSwitch;
          const group = groups.find(group => group.dataset.listeningGroup === key);
          if (!group.classList.contains("active")) {
            const previous = recentModes.get(key);
            const target = buttons.find(button => button.dataset.mode === previous) || group.querySelector("[data-mode]");
            target.click();
          }
        });
      }

      return {
        player: prepareDock(audio),
        initialMode(saved) {
          const requested = normalize(new URLSearchParams(location.search).get("mode"));
          const previous = normalize(saved);
          return knownModes.has(requested) ? requested : knownModes.has(previous) ? previous : "dialogue";
        },
        rendered(mode, translations) {
          stage.dataset.listeningMode = mode;
          const activeButton = buttons.find(button => button.dataset.mode === mode);
          const activeGroup = activeButton.closest("[data-listening-group]");
          const key = activeGroup.dataset.listeningGroup;
          recentModes.set(key, mode);
          for (const group of groups) group.classList.toggle("active", group === activeGroup);
          for (const toggle of switches) toggle.setAttribute("aria-pressed", String(toggle.dataset.listeningGroupSwitch === key));
          for (const button of buttons) {
            const active = button.dataset.mode === mode;
            button.classList.toggle("active", active);
            button.setAttribute("aria-pressed", String(active));
          }
          const extra = more.querySelector(".active");
          summary.classList.toggle("active", Boolean(extra));
          summary.setAttribute("aria-label", extra ? `更多練習，目前為${extra.textContent}` : "更多練習");
          if (mode === "dialogue") decorateDialogue(stage, translations);
        },
      };
    },
  };
})();
