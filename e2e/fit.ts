import type { Page } from '@playwright/test';
import { expect } from './fixtures';

// Rotated phones lose height to the browser bars.
export const ROTATED = [[844, 330], [667, 310], [568, 250]];
// The smaller of two near-identical sizes is the stricter one, so 1366x650 and 375x560 are left out.
export const DESKTOP = [[1024, 700], [1280, 600], [1920, 1080]];
export const HOST_SIZES = [...ROTATED, ...DESKTOP];
export const PORTRAIT = [[320, 460], [360, 560], [390, 720]];

const findProblems = (page: Page) =>
  page.evaluate(() => {
    const { scrollWidth, scrollHeight } = document.documentElement;
    const problems: string[] = [];
    if (scrollWidth > innerWidth) problems.push(`scrolls sideways by ${scrollWidth - innerWidth}px`);
    if (innerWidth > innerHeight && scrollHeight > innerHeight) problems.push(`scrolls by ${scrollHeight - innerHeight}px`);
    for (const el of document.querySelectorAll('button, header, h1, ol, input, [data-word], [role=img], [role=timer]')) {
      const { left, right, top, bottom, width } = el.getBoundingClientRect();
      const name = `${el.tagName} "${(el.getAttribute('aria-label') ?? el.textContent)!.slice(0, 30)}"`;
      if (width === 0) continue;
      if (left < -1 || right > innerWidth + 1) problems.push(`${name} is cut off sideways`);
      if (innerWidth > innerHeight && (top < -1 || bottom > innerHeight + 1)) problems.push(`${name} is cut off`);
    }
    for (const el of document.querySelectorAll('button')) {
      const { width, height } = el.getBoundingClientRect();
      const name = `button "${el.textContent!.slice(0, 30)}"`;
      // Not on this screen.
      if (width === 0) continue;
      if (Math.round(width) < 48 || Math.round(height) < 48) problems.push(`${name} is only ${width}x${height}`);
    }
    for (const el of document.querySelectorAll('button, li > div')) {
      const overflows = el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1;
      if (overflows) problems.push(`"${el.textContent!.slice(0, 30)}" does not fit in its box`);
    }
    for (const el of document.querySelectorAll('p')) {
      const isHidden = el.clientWidth <= 1;
      if (!isHidden && el.scrollWidth > el.clientWidth + 1) problems.push(`text "${el.textContent!.slice(0, 30)}" is wider than its box`);
    }
    for (const tile of document.querySelectorAll('p[role=img] > span, [data-tile]')) {
      if (tile.scrollWidth > tile.clientWidth + 1) problems.push(`letter "${tile.textContent}" spills out of its tile`);
    }
    const clues = [...document.querySelectorAll('[data-clue]')];
    clues.forEach((el, i) => {
      const name = `clue "${el.textContent}"`;
      if (el.scrollWidth > el.clientWidth + 1) problems.push(`${name} is wider than its row`);
      const [box, before] = [el.getBoundingClientRect(), clues[i - 1]?.getBoundingClientRect()];
      if (before && (box.top < before.bottom - 1 || Math.abs(box.left - before.left) > 1)) problems.push(`${name} is not in a row of its own`);
    });
    const status = [...document.querySelectorAll('header [role=timer], header [data-team]')];
    for (const el of status) {
      const a = el.getBoundingClientRect();
      for (const button of document.querySelectorAll('header button')) {
        const b = button.getBoundingClientRect();
        const isCovered = a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        if (isCovered) problems.push(`"${el.textContent}" is under "${button.getAttribute('aria-label') ?? button.textContent}"`);
      }
    }
    const row = [...document.querySelectorAll('[data-word], p[role=img]')].filter((el) => el.getClientRects().length > 0);
    row.slice(1).forEach((el, i) => {
      const [a, b] = [row[i].getBoundingClientRect(), el.getBoundingClientRect()];
      if (a.bottom > b.top + 1 && a.right > b.left + 1) problems.push(`"${row[i].textContent}" overlaps "${el.textContent}"`);
    });
    return problems;
  });

export async function expectFits(page: Page, step: string, sizes: number[][]) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => findProblems(page), { message: `${step} at ${width}x${height}` }).toEqual([]);
  }
}
