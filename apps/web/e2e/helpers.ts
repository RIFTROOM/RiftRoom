import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Page } from '@playwright/test';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

export const stage = (page: Page) => page.getByRole('main', { name: 'Головна область' });
export const dock = (page: Page) => page.getByRole('complementary', { name: 'Віджети' });
export const announcer = (page: Page) => page.getByTestId('workspace-announcer');

type Module = 'Чат' | 'Музика';

/** What the Stage shows for a Workspace path (the URL is the source of truth). */
function stageModuleFor(path: string): Module | null {
  if (/^\/chat(\/|$)/.test(path)) return 'Чат';
  if (/^\/music(\/|$)/.test(path)) return 'Музика';
  return null;
}

/**
 * Opens a Workspace URL and waits until the Workspace is READY — not merely rendered: every module
 * surface is lazy (its own chunk), so we wait for each expected heading in its region. On a narrow
 * (mobile) frame the Dock is not shown; there the mini player stands in for Music outside the Stage.
 */
export async function openWorkspace(page: Page, path = '/') {
  await page.goto(path);
  await waitForWorkspace(page, path);
}

export async function waitForWorkspace(page: Page, path: string) {
  await expect(page.getByRole('navigation', { name: 'Основна навігація' })).toBeVisible();
  const inStage = stageModuleFor(path);
  const mobile = (page.viewportSize()?.width ?? 1440) < 768;
  if (inStage) await expect(stage(page).getByRole('heading', { name: inStage, exact: true })).toBeVisible();
  else await expect(stage(page)).toHaveAttribute('data-mode', 'empty');
  if (mobile) {
    if (inStage !== 'Музика') await expect(page.getByRole('region', { name: 'Міні-плеєр' })).toBeVisible();
    return;
  }
  for (const name of ['Чат', 'Музика'] as const) {
    if (name !== inStage) await expect(dock(page).getByRole('heading', { name, exact: true })).toBeVisible();
  }
}

/** Each module is shown exactly once on screen (WS-6) — counted among visible headings. */
export async function expectEachModuleOnce(page: Page) {
  for (const name of ['Чат', 'Музика']) {
    await expect(page.getByRole('heading', { name, exact: true }).filter({ visible: true })).toHaveCount(1);
  }
}

/** axe-core (WCAG 2.x A / AA) on the current page; returns the violations. */
export async function axeViolations(page: Page) {
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: unknown[] }[] }> } }).axe;
    const result = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
    return result.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.length }));
  });
}

/** Focusable elements that are not rendered (would receive focus while invisible). */
export async function hiddenFocusables(page: Page) {
  return page.evaluate(() => {
    const selector = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select, [tabindex]:not([tabindex="-1"])';
    return [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((element) => element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden')
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width === 0 && rect.height === 0;
      })
      .map((element) => element.outerHTML.slice(0, 80));
  });
}
