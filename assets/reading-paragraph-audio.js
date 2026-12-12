document.addEventListener("DOMContentLoaded", () => {
  const stage = document.querySelector("#reading-stage");
  const workspace = document.querySelector(".reading-audio-workspace");
  const fullAudio = workspace?.querySelector("audio");
  const timing = Object.values(window.JPY5_READING_PARAGRAPH_AUDIO || {})
    .find(item => new URL(item.src, document.baseURI).href === fullAudio?.src);
  if (!stage || !fullAudio || !timing || !window.JPY5PlaybackSpeed) return;

  const audio = document.createElement("audio");
  audio.src = timing.src;
  audio.preload = "metadata";
  audio.hidden = true;
  audio.dataset.readingParagraphAudio = "";
  fullAudio.after(audio);

  const dock = document.createElement("div");
  dock.className = "reading-audio-dock";
  dock.dataset.readingDock = "";
  dock.setAttribute("role", "group");
  dock.setAttribute("aria-label", "課文原聲播放器");
  dock.innerHTML = `
    <button type="button" class="reading-audio-dock-play" data-dock-play aria-label="播放全文">▶</button>
    <div class="reading-audio-dock-main">
      <div class="reading-audio-dock-meta">
        <span data-dock-label role="status">課本原聲 · 全文</span>
        <span data-dock-time aria-hidden="true">0:00 / 0:00</span>
      </div>
      <input type="range" data-dock-progress aria-label="朗讀進度" min="0" max="1" step="any" value="0">
    </div>
    <div class="reading-audio-dock-speed"></div>
    <button type="button" class="reading-audio-dock-loop" data-dock-loop aria-label="單句重播" aria-pressed="false" title="單句重播">🔁 句</button>
    <button type="button" class="reading-audio-dock-full" data-dock-full aria-label="返回全文播放" title="返回全文播放" hidden>全文</button>`;
  workspace.append(dock);
  window.JPY5PlaybackSpeed.attach([fullAudio, audio], dock.querySelector(".reading-audio-dock-speed"));

  const play = dock.querySelector("[data-dock-play]");
  const label = dock.querySelector("[data-dock-label]");
  const time = dock.querySelector("[data-dock-time]");
  const progress = dock.querySelector("[data-dock-progress]");
  const loop = dock.querySelector("[data-dock-loop]");
  const full = dock.querySelector("[data-dock-full]");
  const sentenceTiming = window.JPY5_READING_SENTENCE_AUDIO;
  const sentences = sentenceTiming?.src === timing.src ? sentenceTiming.sentences : [];
  const sentenceById = new Map(sentences.map(clip => [clip.id, clip]));
  const paragraphById = new Map(timing.paragraphs.map(clip => [String(clip.id), clip]));
  let sentencesEnabled = true;
  let loopSentence = false;
  let selected = null;
  let clipPlaying = false;
  let pendingSeek = null;
  let serial = 0;
  let timer = null;
  let preview = null;
  let fullRequest = 0;
  let fullAttempted = false;
  let fullError = false;

  function formatTime(seconds) {
    const value = Math.max(0, Math.floor(seconds));
    return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
  }

  function dockTrack() {
    if (selected) {
      const { clip } = selected;
      return { start: clip.start, duration: clip.end - clip.start, position: pendingSeek ?? audio.currentTime };
    }
    const duration = Number.isFinite(fullAudio.duration) ? fullAudio.duration : timing.duration;
    return { start: 0, duration, position: fullAudio.currentTime };
  }

  function updateProgress() {
    const { start, duration, position } = dockTrack();
    const elapsed = Math.min(duration, Math.max(0, preview ?? position - start));
    progress.max = duration;
    if (preview === null) progress.value = elapsed;
    progress.style.setProperty("--dock-progress", `${100 * elapsed / duration}%`);
    const displayedTime = `${formatTime(elapsed)} / ${formatTime(duration)}`;
    time.textContent = displayedTime;
    progress.setAttribute("aria-valuetext", displayedTime);
  }

  function syncDock() {
    const playing = selected ? clipPlaying : !fullAudio.paused;
    play.textContent = playing ? "⏸" : "▶";
    const scope = selected ? (selected.sentence ? "本句" : "本段") : "全文";
    play.setAttribute("aria-label", `${playing ? "暫停" : "播放"}${scope}`);
    let title = "課本原聲 · 全文";
    if (selected?.sentence) {
      const [paragraph, sentence] = selected.clip.id.split("-");
      title = `第 ${paragraph} 段第 ${sentence} 句`;
    } else if (selected) {
      title = `第 ${selected.clip.id} 段`;
    }
    if (selected ? selected.error : fullError) title += " · 請重試";
    if (label.textContent !== title) label.textContent = title;
    if (!selected && document.activeElement === full) play.focus({ preventScroll: true });
    full.hidden = !selected;
    loop.disabled = !sentencesEnabled || !sentences.length;
    loop.setAttribute("aria-pressed", String(loopSentence));
    updateProgress();
  }

  function highlight(selection, playing) {
    const { button, clip, sentence } = selection;
    button.setAttribute("aria-pressed", String(playing));
    if (!sentence) {
      button.textContent = playing ? "⏸ 朗讀中" : "▶ 朗讀";
      button.setAttribute("aria-label", `${playing ? "暫停" : "朗讀"}第 ${clip.id} 段`);
    }
  }

  function stopClip(retain = false, position) {
    if (!selected) return;
    serial++;
    clipPlaying = false;
    pendingSeek = null;
    preview = null;
    clearTimeout(timer);
    highlight(selected, false);
    if (!retain) selected = null;
    if (!audio.paused) audio.pause();
    if (position !== undefined) audio.currentTime = position;
    syncDock();
  }

  function showClipError() {
    if (!selected || !clipPlaying) return;
    selected.error = true;
    stopClip(true);
    const { button, sentence } = selected;
    button.title = "原聲音訊暫未能載入，請再按一次重試（需要網絡）";
    if (!sentence) button.textContent = "↻ 重試播放";
  }

  function playClip() {
    const request = serial;
    audio.play().catch(() => { if (request === serial) showClipError(); });
  }

  function applySeek() {
    if (!selected || pendingSeek === null || audio.seeking) return;
    if (audio.readyState >= 1) {
      // Keep just the newest target while the browser completes a native seek.
      if (Math.abs(audio.currentTime - pendingSeek) > 0.005) audio.currentTime = pendingSeek;
      if (!audio.seeking) pendingSeek = null;
    }
    if (clipPlaying && audio.paused) playClip();
    updateProgress();
  }

  function checkEnd() {
    clearTimeout(timer);
    if (!selected || !clipPlaying || audio.paused) return;
    const { clip, sentence } = selected;
    if (pendingSeek === null && !audio.seeking && audio.currentTime >= clip.end) {
      if (!sentence || !loopSentence) {
        stopClip(true, clip.end);
        return;
      }
      pendingSeek = clip.start;
      applySeek();
    }
    // Calculate the deadline from media time, including after speed changes.
    const rate = audio.playbackRate || 1;
    const remaining = pendingSeek !== null || audio.seeking ? Infinity : (clip.end - audio.currentTime) * 1000 / rate;
    timer = setTimeout(checkEnd, Math.max(4, Math.min(20 / rate, remaining)));
  }

  function pauseFull() {
    fullRequest++;
    if (!fullAudio.paused) fullAudio.pause();
  }

  function pauseOtherMedia() {
    document.querySelectorAll("audio").forEach(other => {
      if (other !== audio && other !== fullAudio && !other.paused) other.pause();
    });
  }

  function startClip(position) {
    pauseFull();
    pauseOtherMedia();
    preview = null;
    serial++;
    clipPlaying = true;
    selected.error = false;
    selected.button.title = selected.sentence ? "播放這一句（再按可重播）" : "課本原聲音軌 · 朗讀本段";
    highlight(selected, true);
    if (audio.error) audio.load();
    pendingSeek = position;
    applySeek();
    checkEnd();
    syncDock();
  }

  function playFull() {
    stopClip();
    pauseOtherMedia();
    preview = null;
    fullAttempted = true;
    fullError = false;
    const request = ++fullRequest;
    if (fullAudio.error) fullAudio.load();
    fullAudio.play().catch(() => {
      if (request !== fullRequest) return;
      fullError = true;
      syncDock();
    });
    syncDock();
  }

  play.addEventListener("click", () => {
    if (selected) {
      if (clipPlaying) stopClip(true);
      else {
        const { clip, error } = selected;
        const position = pendingSeek ?? audio.currentTime;
        startClip(error || position < clip.start || position >= clip.end - 0.01 ? clip.start : position);
      }
    } else if (fullAudio.paused) playFull();
    else {
      pauseFull();
      syncDock();
    }
  });
  full.addEventListener("click", playFull);
  loop.addEventListener("click", () => {
    loopSentence = !loopSentence;
    syncDock();
  });

  progress.addEventListener("input", () => {
    preview = progress.valueAsNumber;
    updateProgress();
  });
  progress.addEventListener("change", () => {
    const position = dockTrack().start + progress.valueAsNumber;
    preview = null;
    if (selected) {
      pendingSeek = position;
      applySeek();
      checkEnd();
    } else fullAudio.currentTime = position;
    updateProgress();
  });
  progress.addEventListener("pointercancel", () => {
    preview = null;
    updateProgress();
  });

  function syncSentence(button) {
    const clip = sentenceById.get(button.dataset.readingSentence);
    if (!sentencesEnabled || !Number.isFinite(clip?.start) || !Number.isFinite(clip?.end)) {
      for (const attribute of ["role", "tabindex", "title", "aria-pressed"]) button.removeAttribute(attribute);
      return;
    }
    if (button.hasAttribute("role")) return;
    button.setAttribute("role", "button");
    button.tabIndex = 0;
    button.title = "播放這一句（再按可重播）";
    button.setAttribute("aria-pressed", "false");
  }

  // Keep the original ruby nodes and their occurrence-based readings intact.
  function baseText(node) {
    const clone = node.cloneNode(true);
    clone.querySelectorAll?.("rt,rp").forEach(rt => rt.remove());
    return clone.textContent;
  }

  function decorateSentences(container, id) {
    const original = container.querySelector(".translation-original");
    if (!original || original.querySelector("[data-reading-sentence]")) return;
    const clips = sentences.filter(item => String(item.paragraph) === id);
    if (!clips.length || baseText(original) !== clips.map(item => item.text).join("")) return;
    const fragment = document.createDocumentFragment();
    for (const clip of clips) {
      // Spans with an interactive role can flow across lines beside ruby.
      const button = document.createElement("span");
      button.className = "reading-sentence-play";
      button.dataset.readingSentence = clip.id;
      syncSentence(button);
      let remaining = clip.text.length;
      while (remaining > 0 && original.firstChild) {
        const node = original.firstChild;
        const length = baseText(node).length;
        if (length > remaining) node.splitText(remaining);
        button.append(node);
        remaining -= Math.min(length, remaining);
      }
      fragment.append(button);
    }
    original.append(fragment);
  }

  function decorate() {
    if (selected && !stage.contains(selected.button)) stopClip();
    stage.querySelector("[data-reader-sentences]")?.setAttribute("aria-pressed", String(sentencesEnabled));
    stage.querySelectorAll(".unified-reading-paragraph[data-reading-paragraph]").forEach(container => {
      const id = container.dataset.readingParagraph;
      decorateSentences(container, id);
      const slot = container.querySelector("[data-reader-audio-slot]");
      const clip = paragraphById.get(id);
      if (!slot || !clip || slot.querySelector("[data-reading-play]")) return;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "reading-paragraph-play";
      button.dataset.readingPlay = id;
      button.title = "課本原聲音軌 · 朗讀本段";
      highlight({ button, clip }, false);
      slot.append(button);
    });
  }

  stage.addEventListener("click", event => {
    const toggle = event.target.closest("[data-reader-sentences]");
    if (toggle) {
      sentencesEnabled = !sentencesEnabled;
      toggle.setAttribute("aria-pressed", String(sentencesEnabled));
      if (!sentencesEnabled) {
        loopSentence = false;
        if (selected?.sentence) stopClip();
      }
      stage.querySelectorAll("[data-reading-sentence]").forEach(syncSentence);
      syncDock();
      return;
    }
    const button = event.target.closest("[data-reading-play], [data-reading-sentence][role='button']");
    if (!button) return;
    const sentence = button.hasAttribute("data-reading-sentence");
    const clip = sentence ? sentenceById.get(button.dataset.readingSentence) : paragraphById.get(button.dataset.readingPlay);
    if (!clip || (sentence && !sentencesEnabled)) return;
    if (selected?.button === button && clipPlaying && !sentence) {
      stopClip(true);
      return;
    }
    stopClip();
    selected = { button, clip, sentence, error: false };
    startClip(clip.start);
  });
  stage.addEventListener("keydown", event => {
    const button = event.target.closest("[data-reading-sentence][role='button']");
    if (sentencesEnabled && button && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      button.click();
    }
  });

  audio.addEventListener("loadedmetadata", applySeek);
  audio.addEventListener("seeked", () => { applySeek(); checkEnd(); updateProgress(); });
  audio.addEventListener("timeupdate", () => { checkEnd(); updateProgress(); });
  audio.addEventListener("ratechange", checkEnd);
  audio.addEventListener("ended", () => {
    if (selected && clipPlaying) stopClip(true, selected.clip.end);
  });
  audio.addEventListener("pause", () => {
    if (clipPlaying && audio.paused && pendingSeek === null) stopClip(true);
  });
  audio.addEventListener("error", showClipError);
  for (const event of ["loadedmetadata", "timeupdate", "seeked"]) fullAudio.addEventListener(event, updateProgress);
  fullAudio.addEventListener("pause", syncDock);
  fullAudio.addEventListener("ended", syncDock);
  fullAudio.addEventListener("error", () => {
    if (!fullAttempted || selected) return;
    fullError = true;
    syncDock();
  });
  document.addEventListener("play", event => {
    if (!event.target.matches("audio") || event.target.paused) return;
    if (event.target === audio) {
      if (!selected || !clipPlaying) audio.pause();
      else {
        pauseFull();
        checkEnd();
      }
    } else {
      stopClip();
      if (event.target === fullAudio) {
        fullAttempted = true;
        fullError = false;
      } else pauseFull();
    }
    syncDock();
  }, true);
  window.addEventListener("pagehide", () => stopClip());
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopClip(); });
  new MutationObserver(decorate).observe(stage, { childList: true, subtree: true });
  decorate();
  syncDock();
  document.documentElement.classList.add("reading-audio-dock-ready");
});
