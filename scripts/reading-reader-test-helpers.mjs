// Open the combined passage and reveal its inline Chinese translations.
export async function showReadingTranslation(page) {
  await showReadingWorkspace(page, "original");
  const toggle = page.locator('[data-reader-translation]');
  if (await toggle.getAttribute('aria-pressed') !== 'true') await toggle.click();
}

// On phones the learner switches workspace first. On larger screens both panes stay present.
export async function showReadingWorkspace(page, view) {
  const mobileTab = page.locator(`[data-reader-view="${view}"]`);
  if (await mobileTab.isVisible()) {
    if (await mobileTab.getAttribute("aria-pressed") !== "true") await mobileTab.click();
  }
}

export async function chooseReadingActivity(page, mode) {
  if (mode === "original") return showReadingWorkspace(page, "original");
  const activity = page.locator(`.reader-mobile-tabs [data-reading-mode="${mode}"]`);
  if (!await activity.isVisible()) await page.locator("[data-reader-more]").click();
  await activity.click();
}

export async function openReadingTools(page) {
  const tools = page.locator(".reader-tools");
  if (await tools.getAttribute("open") === null) await tools.locator("[data-reader-tools]").click();
  return tools;
}

export async function openReadingDisplay(page) {
  const display = page.locator(".reader-display");
  if (await display.getAttribute("open") === null) await display.locator("[data-reader-display]").click();
  return display;
}

export async function toggleReadingFurigana(page) {
  const toggle = page.locator("#furigana-toggle");
  if (await toggle.isVisible()) return toggle.click();
  const selected = await page.locator('.reader-mobile-tabs [data-reading-mode][aria-pressed="true"]').getAttribute("data-reading-mode");
  await showReadingWorkspace(page, "original");
  await toggle.click();
  await chooseReadingActivity(page, selected);
}
