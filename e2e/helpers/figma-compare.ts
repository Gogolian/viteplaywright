/**
 * figma-compare.ts
 *
 * Helper for comparing a live Playwright screenshot against a Figma design PNG.
 *
 * Workflow:
 *   1. Export a frame from Figma as PNG (File → Export, select "PNG", 1x scale)
 *   2. Drop the PNG into  e2e/figma-designs/<name>.png
 *   3. Call `expectMatchesFigma(page, 'e2e/figma-designs/<name>.png', 'My Test', options)`
 *
 * The helper will:
 *   - Optionally resize the Playwright viewport to the Figma canvas size
 *   - Take a screenshot of the full page, a clipped region, or a single CSS selector
 *   - Run a pixel-level diff (pixelmatch, same engine Playwright uses internally)
 *   - Save a highlighted diff PNG to  test-results/visual-diffs/
 *   - Assert that the diff ratio is within the allowed threshold
 */

import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

// ─── Types ───────────────────────────────────────────────────────────────────

export interface FigmaCompareOptions {
  /**
   * Maximum allowed fraction of pixels that may differ (0–1).
   * 0.05 = strict, 0.10 = default, 0.20 = relaxed.
   */
  threshold?: number

  /**
   * Per-pixel color tolerance passed to pixelmatch (0–1).
   * Lower is stricter. Default: 0.1
   */
  colorThreshold?: number

  /**
   * When true (default), the viewport is resized to exactly match the
   * Figma canvas dimensions before the screenshot is taken.
   */
  matchFigmaSize?: boolean

  /**
   * Capture a specific CSS selector instead of the whole page.
   * When set, `matchFigmaSize` is ignored.
   */
  selector?: string

  /**
   * Clip coordinates for the screenshot (pixels, relative to the viewport).
   * When set, `matchFigmaSize` is ignored.
   */
  clip?: { x: number; y: number; width: number; height: number }

  /** Take a full-page screenshot (scrolls the entire document). Default: false */
  fullPage?: boolean

  /**
   * Write a diff PNG to test-results/visual-diffs/.
   * Default: true
   */
  saveDiff?: boolean
}

export interface FigmaCompareResult {
  /** Fraction of pixels that differ, 0–1 */
  diffRatio: number
  diffPixels: number
  totalPixels: number
  /** Whether the diff is within the allowed threshold */
  pass: boolean
  figmaWidth: number
  figmaHeight: number
  screenshotWidth: number
  screenshotHeight: number
  /** Absolute path to the saved diff PNG, if saveDiff is enabled */
  diffImagePath?: string
}

// ─── Core comparison function ─────────────────────────────────────────────────

/**
 * Compares the current page (or element) against a Figma design PNG and
 * returns a detailed result object.
 *
 * Does NOT assert – use `expectMatchesFigma` for the asserting version.
 */
export async function compareWithFigma(
  page: Page,
  figmaDesignPath: string,
  testName: string,
  options: FigmaCompareOptions = {},
): Promise<FigmaCompareResult> {
  const {
    threshold = 0.1,
    colorThreshold = 0.1,
    matchFigmaSize = true,
    saveDiff = true,
    fullPage = false,
    selector,
    clip,
  } = options

  // ── 1. Load the Figma reference PNG ────────────────────────────────────────

  const resolvedFigmaPath = path.isAbsolute(figmaDesignPath)
    ? figmaDesignPath
    : path.resolve(process.cwd(), figmaDesignPath)

  if (!fs.existsSync(resolvedFigmaPath)) {
    throw new Error(
      `Figma design not found: ${resolvedFigmaPath}\n\n` +
        `  → Export a frame from Figma as PNG (1× scale) and place it at:\n` +
        `     e2e/figma-designs/${path.basename(figmaDesignPath)}\n`,
    )
  }

  const figmaPng = PNG.sync.read(fs.readFileSync(resolvedFigmaPath))

  // ── 2. Set viewport to match Figma canvas (optional) ───────────────────────

  const canResizeViewport = !selector && !clip
  if (matchFigmaSize && canResizeViewport) {
    await page.setViewportSize({ width: figmaPng.width, height: figmaPng.height })
    // Let layout re-paint after viewport change
    await page.waitForTimeout(150)
  }

  // ── 3. Take the screenshot ─────────────────────────────────────────────────

  let screenshotBuffer: Buffer
  if (selector) {
    screenshotBuffer = await page.locator(selector).screenshot()
  } else {
    screenshotBuffer = await page.screenshot({ fullPage, clip })
  }

  const screenshotPng = PNG.sync.read(screenshotBuffer)

  // ── 4. Align dimensions for pixelmatch ────────────────────────────────────
  //
  //  pixelmatch requires both images to be the same size.
  //  We use the Figma design as the "canonical" size and
  //  pad/crop the screenshot to match it.

  const width = figmaPng.width
  const height = figmaPng.height

  let imgA: Buffer = figmaPng.data
  let imgB: Buffer

  if (screenshotPng.width === width && screenshotPng.height === height) {
    imgB = screenshotPng.data
  } else {
    // Pad screenshot into a canvas the same size as the Figma design
    const padded = new PNG({ width, height })
    // Fill with white background so mismatches are visible
    padded.data.fill(255)
    figmaPng.bitblt(
      padded,
      0,
      0,
      Math.min(figmaPng.width, width),
      Math.min(figmaPng.height, height),
      0,
      0,
    )
    // Re-read just the figma data (we only padded for reference)
    imgA = figmaPng.data

    const paddedScreenshot = new PNG({ width, height })
    paddedScreenshot.data.fill(255)
    screenshotPng.bitblt(
      paddedScreenshot,
      0,
      0,
      Math.min(screenshotPng.width, width),
      Math.min(screenshotPng.height, height),
      0,
      0,
    )
    imgB = paddedScreenshot.data
  }

  // ── 5. Pixel diff ──────────────────────────────────────────────────────────

  const diffPng = new PNG({ width, height })
  const diffPixels = pixelmatch(imgA, imgB, diffPng.data, width, height, {
    threshold: colorThreshold,
    includeAA: false, // ignore anti-aliasing differences
  })

  const totalPixels = width * height
  const diffRatio = diffPixels / totalPixels
  const pass = diffRatio <= threshold

  // ── 6. Save diff image ────────────────────────────────────────────────────

  let diffImagePath: string | undefined
  if (saveDiff) {
    const diffDir = path.resolve(process.cwd(), 'test-results/visual-diffs')
    fs.mkdirSync(diffDir, { recursive: true })
    const safeName = testName.replace(/[^a-z0-9-_]/gi, '-').toLowerCase()
    diffImagePath = path.join(diffDir, `${safeName}-diff.png`)
    fs.writeFileSync(diffImagePath, PNG.sync.write(diffPng))
  }

  return {
    diffRatio,
    diffPixels,
    totalPixels,
    pass,
    figmaWidth: figmaPng.width,
    figmaHeight: figmaPng.height,
    screenshotWidth: screenshotPng.width,
    screenshotHeight: screenshotPng.height,
    diffImagePath,
  }
}

// ─── Asserting wrapper ────────────────────────────────────────────────────────

/**
 * Compares the current page against a Figma design and **asserts** the result.
 * Logs a human-readable similarity report to the console.
 *
 * @example
 * test('home page matches design', async ({ page }) => {
 *   await page.goto('/')
 *   await expectMatchesFigma(page, 'e2e/figma-designs/home.png', 'Home Page')
 * })
 */
export async function expectMatchesFigma(
  page: Page,
  figmaDesignPath: string,
  testName: string,
  options: FigmaCompareOptions = {},
): Promise<FigmaCompareResult> {
  const result = await compareWithFigma(page, figmaDesignPath, testName, options)

  const threshold = options.threshold ?? 0.1
  const diffPct = (result.diffRatio * 100).toFixed(2)
  const similarityPct = (100 - result.diffRatio * 100).toFixed(2)
  const allowedPct = (threshold * 100).toFixed(0)

  const sizeMismatch =
    result.figmaWidth !== result.screenshotWidth || result.figmaHeight !== result.screenshotHeight

  console.log(`
╔═══════════════════════════════════════════════════════╗
║  Visual Comparison: "${testName}"
╠═══════════════════════════════════════════════════════╣
║  Figma design  : ${result.figmaWidth} × ${result.figmaHeight} px
║  Screenshot    : ${result.screenshotWidth} × ${result.screenshotHeight} px${sizeMismatch ? '  ⚠ size mismatch' : ''}
║  Diff pixels   : ${result.diffPixels.toLocaleString()} / ${result.totalPixels.toLocaleString()}
║  Similarity    : ${similarityPct}%  (min required: ${100 - Number(allowedPct)}%)
║  Status        : ${result.pass ? '✅ PASS' : '❌ FAIL  (diff: ' + diffPct + '%, allowed: ' + allowedPct + '%)'}
${result.diffImagePath ? `║  Diff saved    : ${result.diffImagePath}\n` : ''}╚═══════════════════════════════════════════════════════╝
  `)

  expect(
    result.diffRatio,
    `"${testName}" differs from Figma design by ${diffPct}% (max allowed: ${allowedPct}%).\n` +
      (result.diffImagePath ? `Diff image: ${result.diffImagePath}\n` : '') +
      (sizeMismatch
        ? `Size mismatch: Figma=${result.figmaWidth}×${result.figmaHeight}, ` +
          `Screenshot=${result.screenshotWidth}×${result.screenshotHeight}. ` +
          `Set matchFigmaSize:true or export at the correct scale.\n`
        : ''),
  ).toBeLessThanOrEqual(threshold)

  return result
}
