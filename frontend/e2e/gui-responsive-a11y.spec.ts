import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import path from 'node:path';
import { loginAs, mockApi } from './helpers';

// Playwright runs from the Frontend folder, so ../docs is the repo-level docs folder
const OUT_DIR = path.resolve('..', 'docs', 'testing-reports', 'e2e');
const A11Y_DIR = path.join(OUT_DIR, 'accessibility');
fs.mkdirSync(A11Y_DIR, { recursive: true });

const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 375, height: 812 },
  { name: 'small-mobile', width: 320, height: 568 },
  { name: 'landscape', width: 667, height: 375 },
];

const PAGES = [
  { name: 'home', path: '/', auth: false },
  { name: 'login', path: '/login', auth: false },
  { name: 'signup', path: '/signup', auth: false },
  { name: 'dashboard', path: '/dashboard', auth: true },
  { name: 'report', path: '/review/42', auth: true },
  { name: 'chat', path: '/dashboard?tab=chat&review_id=42', auth: true },
];

for (const pg of PAGES) {
  for (const vp of VIEWPORTS) {
    test(`${pg.name} @ ${vp.name} (${vp.width}x${vp.height}): screenshot + axe`, async ({ page }) => {
      await mockApi(page);
      if (pg.auth) await loginAs(page);

      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(pg.path);
      await page.waitForLoadState('domcontentloaded');
      await page.locator('h1, h2, main > *').first().waitFor({ state: 'visible', timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(800); // let framer-motion animations settle

      // Responsive layout assertions:
      // 1. No horizontal overflow
      const layoutMetrics = await page.evaluate(() => {
        const vw = window.innerWidth;
        const scrollWidth = document.documentElement.scrollWidth;

        const overflowingElements: Array<{ tag: string; text: string; left: number; right: number }> = [];
        const candidates = document.querySelectorAll('header, nav, main, h1, h2, button, a, input, textarea');
        for (const el of candidates) {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') continue;
          if (el.closest('[class*="overflow-x-auto"], [class*="overflow-x-scroll"]')) continue;
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          if (rect.right > vw + 2 || rect.left < -2) {
            overflowingElements.push({
              tag: el.tagName.toLowerCase(),
              text: (el.textContent || '').trim().slice(0, 40),
              left: Math.round(rect.left),
              right: Math.round(rect.right),
            });
          }
        }

        const primaryHeading = document.querySelector('h1, h2');
        const headingRect = primaryHeading ? primaryHeading.getBoundingClientRect() : null;
        const mainEl = document.querySelector('main');
        const mainRect = mainEl ? mainEl.getBoundingClientRect() : null;

        const navEl = document.querySelector('header, nav');
        const navRect = navEl ? navEl.getBoundingClientRect() : null;
        const navInteractiveCount = navEl
          ? Array.from(navEl.querySelectorAll('a, button')).filter((el) => {
              const r = el.getBoundingClientRect();
              const s = window.getComputedStyle(el);
              return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0;
            }).length
          : 0;

        return {
          vw,
          scrollWidth,
          overflowingElements: overflowingElements.slice(0, 10),
          hasVisibleHeading: headingRect ? headingRect.width > 0 && headingRect.height > 0 : false,
          hasVisibleMain: mainRect ? mainRect.width > 0 && mainRect.height > 0 : true,
          hasNav: Boolean(navEl),
          navUsable: !navEl || (navRect !== null && navRect.height > 0 && navInteractiveCount > 0),
        };
      });

      expect(
        layoutMetrics.scrollWidth,
        `${pg.name} @ ${vp.name}: horizontal overflow (${layoutMetrics.scrollWidth}px > ${layoutMetrics.vw}px)`,
      ).toBeLessThanOrEqual(layoutMetrics.vw + 1);
      expect(
        layoutMetrics.overflowingElements,
        `${pg.name} @ ${vp.name}: elements extend beyond viewport`,
      ).toEqual([]);
      expect(
        layoutMetrics.hasVisibleMain,
        `${pg.name} @ ${vp.name}: main content area has zero dimensions`,
      ).toBe(true);
      if (layoutMetrics.hasNav) {
        expect(
          layoutMetrics.navUsable,
          `${pg.name} @ ${vp.name}: navigation is broken or has no visible controls`,
        ).toBe(true);
      }

      if (['desktop', 'tablet', 'mobile'].includes(vp.name)) {
        await page.screenshot({
          path: path.join(OUT_DIR, `${pg.name}-${vp.name}.png`),
          fullPage: true,
        });
      }

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();

      const formattedViolations = results.violations.map((v) => ({
        page: pg.name,
        path: pg.path,
        viewport: vp.name,
        id: v.id,
        impact: v.impact,
        help: v.help,
        description: v.description,
        helpUrl: v.helpUrl,
        nodes: v.nodes.length,
        elements: v.nodes.map((n) => ({
          target: n.target,
          failureSummary: n.failureSummary,
        })),
      }));

      // Save every violation (all severities) with affected elements as evidence for the report
      fs.writeFileSync(
        path.join(A11Y_DIR, `${pg.name}-${vp.name}.json`),
        JSON.stringify(formattedViolations, null, 2),
      );

      const moderateOrMinor = formattedViolations.filter(
        (v) => v.impact === 'moderate' || v.impact === 'minor',
      );
      if (moderateOrMinor.length > 0) {
        test.info().annotations.push({
          type: 'a11y-review',
          description: `${pg.name} @ ${vp.name}: ${moderateOrMinor.length} moderate/minor rule(s): ${moderateOrMinor.map((v) => `${v.id}(${v.impact})`).join(', ')}`,
        });
      }

      // Fail on critical and serious accessibility violations
      const blocking = formattedViolations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(
        blocking,
        `${pg.name} @ ${vp.name} blocking a11y violations: ${JSON.stringify(
          blocking.map((v) => ({
            id: v.id,
            impact: v.impact,
            targets: v.elements.map((e) => e.target),
          })),
        )}`,
      ).toEqual([]);
    });
  }
}
