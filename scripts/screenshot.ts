/**
 * scripts/screenshot.ts
 *
 * Takes a screenshot of a rendered page and saves it as PNG.
 * Starts its own headless Chromium instance — no test runner needed.
 *
 * Usage:
 *   npm run screenshot -- --url http://localhost:5173 --out e2e/figma-designs/home-full.png
 *   npm run screenshot -- --url http://localhost:5173/about --selector header --out e2e/figma-designs/about-header.png
 *   npm run screenshot -- --url http://localhost:5173 --full-page --out e2e/figma-designs/home-full.png
 *   npm run screenshot -- --url http://localhost:5173 --width 1440 --height 900 --out out.png
 *
 * Options:
 *   --url        Page URL to navigate to (required)
 *   --out        Output PNG path (default: screenshots/<timestamp>.png)
 *   --selector   CSS selector — screenshot just that element
 *   --full-page  Capture full scrollable page (ignored when --selector is set)
 *   --width      Viewport width  (default: 1280)
 *   --height     Viewport height (default: 720)
 *   --wait       Wait condition before screenshotting: networkidle | load | domcontentloaded (default: networkidle)
 *   --delay      Extra ms to wait after --wait condition (default: 0)
 */

import fs from 'node:fs'
import path from 'node:path'
import { chromium } from '@playwright/test'

// ─── Arg parsing ─────────────────────────────────────────────────────────────

function arg(name: string): string | undefined {
  const flag = `--${name}`
  const idx = process.argv.indexOf(flag)
  if (idx !== -1 && process.argv[idx + 1] !== undefined) return process.argv[idx + 1]
  const prefix = `--${name}=`
  const found = process.argv.find((a) => a.startsWith(prefix))
  return found ? found.slice(prefix.length) : undefined
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`)
}

const url = arg('url')!
const selector = arg('selector')
const width = parseInt(arg('width') ?? '1280', 10)
const height = parseInt(arg('height') ?? '720', 10)
const wait = (arg('wait') ?? 'networkidle') as 'networkidle' | 'load' | 'domcontentloaded'
const delay = parseInt(arg('delay') ?? '0', 10)
const fullPage = hasFlag('full-page')

const defaultOut = path.join('screenshots', `screenshot-${Date.now()}.png`)
const outPath = path.resolve(process.cwd(), arg('out') ?? defaultOut)

if (!url) {
  console.error('❌  --url is required.')
  console.error(
    '    Example: npm run screenshot -- --url http://localhost:5173 --out e2e/figma-designs/home.png',
  )
  process.exit(1)
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`📸  Screenshotting: ${url}`)
  if (selector) console.log(`    selector  : ${selector}`)
  if (fullPage && !selector) console.log(`    full-page : yes`)
  console.log(`    viewport  : ${width} × ${height}`)
  console.log(`    wait      : ${wait}${delay ? ` + ${delay}ms` : ''}`)
  console.log(`    output    : ${outPath}`)

  const browser = await chromium.launch({ headless: true })
  const page = await browser.newPage()

  await page.setViewportSize({ width, height })
  await page.goto(url, { waitUntil: wait })

  if (delay > 0) await page.waitForTimeout(delay)

  fs.mkdirSync(path.dirname(outPath), { recursive: true })

  if (selector) {
    const locator = page.locator(selector)
    await locator.waitFor({ state: 'visible' })
    await locator.screenshot({ path: outPath })
  } else {
    await page.screenshot({ path: outPath, fullPage })
  }

  await browser.close()

  const size = fs.statSync(outPath).size
  console.log(`\n✅  Saved: ${outPath}  (${(size / 1024).toFixed(1)} KB)`)
}

main().catch((err) => {
  console.error('❌ ', err.message)
  process.exit(1)
})
