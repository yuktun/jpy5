export async function chooseListeningMode(page, mode) {
  const button = page.locator(`.listening-modes [data-mode="${mode}"]`);
  if (!await button.isVisible()) await page.locator(".listening-more > summary").click();
  await button.click();
}
