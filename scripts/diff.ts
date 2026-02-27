/**
 * scripts/diff.ts
 *
 * Compares two PNG images pixel-by-pixel and reports the diff ratio.
 * Saves a highlighted diff image (red = differing pixels).
 *
 * Usage:
 *   npm run diff -- <imageA> <imageB>
 *   npm run diff -- e2e/figma-designs/home-full.png e2e/snapshots/visual/visual/home.visual.spec.ts/home-full.png
 *
 * Options:
 *   --out          Output path for the diff PNG (default: test-results/visual-diffs/<name>-diff.png)
 *   --threshold    Per-pixel color tolerance 0–1 (default: 0.1)
 *   --no-open      Do not auto-open the diff image after saving
 */

import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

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

// Positional args are anything not starting with '--'
const positional = process.argv.slice(2).filter((a) => !a.startsWith('--') && a !== '--')

const imgAPath = positional[0]
const imgBPath = positional[1]
const threshold = parseFloat(arg('threshold') ?? '0.1')
const noOpen = hasFlag('no-open')

if (!imgAPath || !imgBPath) {
  console.error('❌  Two image paths are required.')
  console.error(
    '    Example: npm run diff -- e2e/figma-designs/home.png e2e/snapshots/.../home.png',
  )
  process.exit(1)
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function main() {
  const absA = path.resolve(process.cwd(), imgAPath)
  const absB = path.resolve(process.cwd(), imgBPath)

  for (const [label, p] of [
    ['Image A', absA],
    ['Image B', absB],
  ] as const) {
    if (!fs.existsSync(p)) {
      console.error(`❌  ${label} not found: ${p}`)
      process.exit(1)
    }
  }

  const imgA = PNG.sync.read(fs.readFileSync(absA))
  const imgB = PNG.sync.read(fs.readFileSync(absB))

  const width = imgA.width
  const height = imgA.height

  // Pad B to match A's canvas if sizes differ
  let dataB: Buffer
  if (imgB.width === width && imgB.height === height) {
    dataB = imgB.data
  } else {
    console.warn(
      `⚠  Size mismatch: A=${width}×${height}, B=${imgB.width}×${imgB.height} — B will be padded with white`,
    )
    const padded = new PNG({ width, height })
    padded.data.fill(255)
    imgB.bitblt(padded, 0, 0, Math.min(imgB.width, width), Math.min(imgB.height, height), 0, 0)
    dataB = padded.data
  }

  const diffPng = new PNG({ width, height })
  const diffPixels = pixelmatch(imgA.data, dataB, diffPng.data, width, height, {
    threshold,
    includeAA: false,
    diffColor: [255, 0, 0],
  })

  const totalPixels = width * height
  const diffRatio = diffPixels / totalPixels
  const similarity = 1 - diffRatio

  // ── Determine output path ─────────────────────────────────────────────────

  let outPath: string
  if (arg('out')) {
    outPath = path.resolve(process.cwd(), arg('out')!)
  } else {
    const baseName = path.basename(absA, '.png')
    outPath = path.resolve(process.cwd(), `test-results/visual-diffs/${baseName}-diff.png`)
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true })
  fs.writeFileSync(outPath, PNG.sync.write(diffPng))

  // ── Report ────────────────────────────────────────────────────────────────

  const diffPct = (diffRatio * 100).toFixed(3)
  const simPct = (similarity * 100).toFixed(3)
  const statusIcon = diffRatio <= 0.05 ? '✅' : diffRatio <= 0.15 ? '⚠️ ' : '❌'

  console.log(`
${statusIcon} Diff result
─────────────────────────────────────────────
  Image A     : ${absA}
  Image B     : ${absB}
  Canvas      : ${width} × ${height}
─────────────────────────────────────────────
  Diff pixels : ${diffPixels.toLocaleString()} / ${totalPixels.toLocaleString()}
  Diff ratio  : ${diffPct}%
  Similarity  : ${simPct}%
─────────────────────────────────────────────
  Diff image  : ${outPath}
`)

  // ── Auto-open diff image ──────────────────────────────────────────────────

  if (!noOpen) {
    try {
      const cmd =
        process.platform === 'win32'
          ? `start "" "${outPath}"`
          : process.platform === 'darwin'
            ? `open "${outPath}"`
            : `xdg-open "${outPath}"`
      execSync(cmd)
    } catch {
      /* ignore */
    }
  }
}

main()
