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
      await page.waitForTimeout(800); // let framer-motion animations settle

      await page.screenshot({
        path: path.join(OUT_DIR, `${pg.name}-${vp.name}.png`),
        fullPage: true,
      });

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();

      // Save every violation (all severities) as evidence for the report
      fs.writeFileSync(
        path.join(A11Y_DIR, `${pg.name}-${vp.name}.json`),
        JSON.stringify(
          results.violations.map((v) => ({
            id: v.id,
            impact: v.impact,
            help: v.help,
            nodes: v.nodes.length,
          })),
          null,
          2,
        ),
      );

      // Pass criteria from the issue: zero CRITICAL violations
      const critical = results.violations.filter((v) => v.impact === 'critical');
      expect(critical, JSON.stringify(critical.map((v) => v.id))).toEqual([]);
    });
  }
}