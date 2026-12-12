export async function chooseListeningMode(page, mode) {
  const button = page.locator(`.listening-modes [data-mode="${mode}"]`);
  const group = await button.evaluate(node => node.closest("[data-listening-group]").dataset.listeningGroup);
  const workspace = page.locator(`[data-listening-group-switch="${group}"]`);
  if (await workspace.isVisible() && await workspace.getAttribute("aria-pressed") !== "true") {
    await workspace.click();
  }
  if (!await button.isVisible()) await page.locator(".listening-more > summary").click();
  await button.click();
}
