import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, type Page } from '@playwright/test';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

export const stage = (page: Page) => page.getByRole('main', { name: 'Головна область' });
export const dock = (page: Page) => page.getByRole('complementary', { name: 'Віджети' });
/** The floating player, the same on every page: outside the main area, like the rest of the frame. */
export const player = (page: Page) => page.getByRole('region', { name: 'Плеєр', exact: true });
export const announcer = (page: Page) => page.getByTestId('workspace-announcer');

/** What was coming in has come in (DESIGN D-19): boxes, colours and contrast are those of the page at rest. */
export async function settled(page: Page) {
  await page.waitForFunction(() => document.getAnimations().every(({ playState, effect }) => playState !== 'running' || effect?.getTiming().iterations === Infinity));
}

/** How long the longest motion on the page takes, ms: with reduced motion everything is over in a hundredth. */
export const longestMotion = (page: Page) => page.evaluate(() => Math.max(0, ...document.getAnimations().map(({ effect }) => Number(effect?.getComputedTiming().endTime ?? 0))));

type Module = 'Чат' | 'Музика';

/** What the Stage shows for a Workspace path (the URL is the source of truth). */
function stageModuleFor(path: string): Module | null {
  if (/^\/chat(\/|$)/.test(path)) return 'Чат';
  if (/^\/music(\/|$)/.test(path)) return 'Музика';
  return null;
}

/**
 * Opens a Workspace URL and waits until the app shell (D-18) is READY — not merely rendered: every surface is lazy (its
 * own chunk), so we wait for what the layout must show: the module page or Home (the Feed) in the main area, the player,
 * and Friends Activity in the context panel (≥ 70rem). The Music page has a frame of its own (D-17): no context panel.
 */
export async function openWorkspace(page: Page, path = '/') {
  await page.goto(path);
  await waitForWorkspace(page, path);
}

export async function waitForWorkspace(page: Page, path: string) {
  await shows(page, path);
  await settled(page);
}

async function shows(page: Page, path: string) {
  // The current track and its text take the whole Music page; Escape or the player leads out of them.
  if (!/^\/music\/(now|lyrics)$/.test(path)) await expect(page.getByRole('navigation', { name: 'Основна навігація' })).toBeVisible();
  const inStage = stageModuleFor(path);
  const width = page.viewportSize()?.width ?? 1440;
  if (inStage) await expect(stage(page).getByRole('heading', { name: inStage, exact: true })).toBeVisible();
  else {
    await expect(stage(page)).toHaveAttribute('data-mode', 'home');
    await expect(stage(page).getByRole('heading', { level: 2, name: 'Головна', exact: true })).toBeVisible();
  }
  await expect(player(page)).toBeVisible();
  if (inStage === 'Музика') return;
  // Below 70rem Friends Activity is a strip on Home.
  if (width >= 1120) await expect(dock(page).getByRole('heading', { level: 2, name: 'Друзі зараз' })).toBeVisible();
}

/** Another page of the app without a reload, as a link does it: what plays goes on. */
export async function moveTo(page: Page, path: string) {
  await page.evaluate((to) => {
    history.pushState({}, '', to);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
  await waitForWorkspace(page, path);
}

/** Nothing plays until the listener chooses: starts a track in the library, then goes to where the test begins. */
export async function startMusic(page: Page, path: string, title = 'Midnight Echo') {
  await openWorkspace(page, '/music/library');
  await stage(page).getByRole('button', { name: new RegExp(`^Відтворити:\\s+${title}`) }).click();
  await expect(player(page).getByRole('button', { name: 'Пауза' })).toBeVisible();
  await moveTo(page, path);
}

/** No module is shown twice (WS-6); the Chat appears only as the open page (D-15). */
export async function expectEachModuleOnce(page: Page) {
  await expect(player(page)).toHaveCount(1);
  for (const name of ['Чат', 'Музика']) {
    expect(await page.getByRole('heading', { name, exact: true }).filter({ visible: true }).count()).toBeLessThanOrEqual(1);
  }
  const chatHeadings = page.getByRole('heading', { name: 'Чат', exact: true }).filter({ visible: true });
  if ((await chatHeadings.count()) > 0) await expect(stage(page).getByRole('heading', { name: 'Чат', exact: true })).toBeVisible();
}

/** axe-core (WCAG 2.x A / AA) on the current page; returns the violations. */
export async function axeViolations(page: Page) {
  await settled(page);
  await page.addScriptTag({ content: axeSource });
  return page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (context: Document, options: object) => Promise<{ violations: { id: string; nodes: { html: string }[] }[] }> } }).axe;
    const result = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } });
    return result.violations.map((violation) => ({ id: violation.id, nodes: violation.nodes.map(({ html }) => html.slice(0, 300)) }));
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

/** Visible play / pause controls of the one playback session: never more than one on screen. */
export async function visiblePlaybackControls(page: Page) {
  return page.getByRole('button', { name: /^(Відтворити|Пауза)$/ }).filter({ visible: true }).count();
}
