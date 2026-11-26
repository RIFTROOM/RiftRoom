import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Page } from '@playwright/test';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

export const stage = (page: Page) => page.getByRole('main', { name: 'Головна область' });
export const dock = (page: Page) => page.getByRole('complementary', { name: 'Віджети' });
export const announcer = (page: Page) => page.getByTestId('workspace-announcer');

/** Opens a Workspace URL and waits for the Workspace (lazy) to be on screen. */
export async function openWorkspace(page: Page, path = '/') {
  await page.goto(path);
  await expect(page.getByRole('navigation', { name: 'Основна навігація' })).toBeVisible();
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
