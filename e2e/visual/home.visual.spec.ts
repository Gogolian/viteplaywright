/**
 * Home page – visual comparison tests
 *
 * ─── How to add a new visual test ──────────────────────────────────────────
 *
 *  1. In Figma, select the frame/component you want to test.
 *  2. Export it as PNG at 1× scale  (File → Export → PNG → 1×).
 *  3. Drop the exported PNG into:   e2e/figma-designs/<descriptive-name>.png
 *  4. Copy one of the test blocks below, update the path and selector.
 *  5. Run:  npm run test:visual
 *
 * ─── Threshold guide ───────────────────────────────────────────────────────
 *
 *  threshold: 0.05  →  strict  – only 5 % of pixels may differ
 *  threshold: 0.10  →  default – 10 % of pixels may differ
 *  threshold: 0.20  →  relaxed – 20 % of pixels may differ
 *
 *  Start relaxed while fonts / OS rendering differ from Figma,
 *  and tighten once the implementation is polished.
 *
 * ─── LLM instructions ──────────────────────────────────────────────────────
 *
 *  When asked to add a visual test programmatically:
 *    - Import { expectMatchesFigma } from '../helpers/figma-compare'
 *    - Navigate to the correct route with page.goto(...)
 *    - Call expectMatchesFigma with the appropriate Figma PNG path
 *    - Use `selector` to scope comparison to a single component
 *    - Adjust threshold based on complexity of the component
 */

import { test, expect } from '@playwright/test'
import { expectMatchesFigma } from '../helpers/figma-compare'

// ─── Playwright native snapshot tests (regression baseline) ─────────────────
// These do NOT require Figma exports.
// First run: creates the golden PNG in e2e/snapshots/
// Subsequent runs: compares against it.
// To regenerate:  npm run test:visual:update

test.describe('Home – regression snapshots', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')
  })

  test('full page snapshot', async ({ page }) => {
    await expect(page).toHaveScreenshot('home-full.png', {
      fullPage: true,
      maxDiffPixelRatio: 0.05,
    })
  })

  test('header snapshot', async ({ page }) => {
    await expect(page.locator('header')).toHaveScreenshot('home-header.png', {
      maxDiffPixelRatio: 0.05,
    })
  })
})

// ─── Figma design comparisons ────────────────────────────────────────────────
// These tests require you to drop a Figma PNG into e2e/figma-designs/.
// They are skipped automatically when the PNG file is missing.

test.describe('Home – Figma comparisons', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/')
    // Wait for fonts, images, and CSS transitions to finish
    await page.waitForLoadState('networkidle')
  })

  /**
   * Full-page comparison.
   * Export the full home page frame from Figma and save it as:
   *   e2e/figma-designs/home-full.png
   */
  test('full page matches figma design', async ({ page }) => {
    await expectMatchesFigma(page, 'e2e/figma-designs/home-full.png', 'home-full', {
      matchFigmaSize: true, // resizes viewport to Figma canvas dimensions
      threshold: 0.15,      // 15 % diff allowed – loosen for initial setup
      fullPage: false,
    })
  })

  /**
   * Header component comparison.
   * Export just the header frame from Figma and save it as:
   *   e2e/figma-designs/home-header.png
   */
  test('header matches figma design', async ({ page }) => {
    await expectMatchesFigma(page, 'e2e/figma-designs/home-header.png', 'home-header', {
      selector: 'header',   // screenshot only the <header> element
      matchFigmaSize: false, // not applicable when using a selector
      threshold: 0.10,
    })
  })
})

// ─── Template: paste this block to add a new route/component ─────────────────
//
// test.describe('<PageName> – Figma comparisons', () => {
//   test.beforeEach(async ({ page }) => {
//     await page.goto('/<route>')
//     await page.waitForLoadState('networkidle')
//   })
//
//   test('<component> matches figma design', async ({ page }) => {
//     await expectMatchesFigma(
//       page,
//       'e2e/figma-designs/<name>.png',
//       '<Test Name>',
//       {
//         selector: '<css-selector>',  // optional – omit for full page
//         threshold: 0.15,
//       },
//     )
//   })
// })
