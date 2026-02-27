# Claude Instructions for this Repository

This is a **Vue 3 + Vite + Playwright** project with a full visual comparison
pipeline for diffing rendered components against Figma design exports.

---

## Visual comparison tools

You have four npm scripts to work with visually. **Use them proactively**
whenever the user mentions comparing a component, checking a design, or
"does this look like the Figma mock".

### 1. `npm run screenshot` — capture a live page to PNG

```bash
# Full page at default viewport (1280×720)
npm run screenshot -- --url http://localhost:5173 --out e2e/figma-designs/home-full.png

# Single element by CSS selector
npm run screenshot -- --url http://localhost:5173 --selector header --out e2e/figma-designs/home-header.png

# Custom viewport + extra settle delay
npm run screenshot -- --url http://localhost:5173/about --width 1440 --height 900 --delay 300 --out e2e/figma-designs/about-full.png

# Full scrollable page
npm run screenshot -- --url http://localhost:5173 --full-page --out e2e/figma-designs/home-full-page.png
```

Key options: `--url` (required), `--out`, `--selector`, `--full-page`,
`--width`, `--height`, `--wait` (networkidle|load|domcontentloaded), `--delay`.

### 2. `npm run diff` — pixel-diff two PNGs

```bash
npm run diff -- <pathA> <pathB>

# Example: compare Figma export vs. current snapshot
npm run diff -- e2e/figma-designs/home-full.png "e2e/snapshots/visual/visual/home.visual.spec.ts/home-full.png"

# Custom output, no auto-open, stricter tolerance
npm run diff -- a.png b.png --out test-results/my-diff.png --threshold 0.05 --no-open
```

Output: prints diff%, similarity%, total pixels, and **saves a red-highlighted
diff PNG** to `test-results/visual-diffs/`. Auto-opens it in the default viewer
unless `--no-open` is passed.

Key options: `--out`, `--threshold` (0–1, default 0.1), `--no-open`.

### 3. `npm run visual-report` — full HTML comparison report

Scans all pairs in `e2e/figma-designs/` + `e2e/snapshots/`, runs diffs, writes
`test-results/visual-report.html` and opens it in the browser. Supports:

- Sidebar list of all pairs with % badges (green ≤5%, yellow ≤15%, red >15%)
- Side-by-side (Figma | Screenshot | Diff) and Diff-only tabs
- Click any image to open fullscreen lightbox (Esc to close)

### 4. `npm run test:visual` — Playwright visual tests

```bash
npm run test:visual               # run all visual tests
npm run test:visual:update        # regenerate golden baselines
```

---

## File layout

```
e2e/
  figma-designs/          ← drop Figma PNG exports here (1× scale)
  snapshots/
    visual/               ← golden baselines committed to git
      visual/home.visual.spec.ts/
        home-full.png
        home-header.png
  helpers/
    figma-compare.ts      ← expectMatchesFigma() helper used in tests
  visual/
    home.visual.spec.ts   ← visual test specs (one file per route/component)
scripts/
  screenshot.ts           ← npm run screenshot
  diff.ts                 ← npm run diff
  visual-report.ts        ← npm run visual-report
test-results/
  visual-diffs/           ← diff PNGs output by `npm run diff` (gitignored)
  visual-report.html      ← generated report (gitignored)
```

---

## How to compare a component to a Figma image

When a user asks something like _"compare the header to the Figma mock"_ or
_"how similar is this component to the design?"_, follow these steps:

**If the dev server is already running (`npm run dev`):**

```bash
# 1. Take a screenshot of the component
npm run screenshot -- --url http://localhost:5173 --selector header --out /tmp/header-shot.png

# 2. Diff it against the Figma design
npm run diff -- e2e/figma-designs/home-header.png /tmp/header-shot.png
```

**If no server is running**, start it first:

```bash
npm run dev &   # or advise the user to run it
```

**If the Figma PNG does not exist yet**, tell the user:

> Export the frame from Figma as PNG at 1× scale  
> (Select frame → Right panel → Export → PNG 1× → Export)  
> and save it to `e2e/figma-designs/<name>.png`

**Pairing convention** — filenames must match:

| Figma export                        | Snapshot or screenshot to diff against                          |
| ----------------------------------- | --------------------------------------------------------------- |
| `e2e/figma-designs/home-full.png`   | `e2e/snapshots/visual/visual/home.visual.spec.ts/home-full.png` |
| `e2e/figma-designs/home-header.png` | captured with `npm run screenshot -- --selector header`         |

---

## Adding a new visual test (for a new component or route)

1. Drop the Figma PNG into `e2e/figma-designs/<name>.png`
2. Add a spec block in `e2e/visual/home.visual.spec.ts` (or a new file):

```typescript
import { test } from '@playwright/test'
import { expectMatchesFigma } from '../helpers/figma-compare'

test('MyComponent matches figma', async ({ page }) => {
  await page.goto('/my-route')
  await page.waitForLoadState('networkidle')
  await expectMatchesFigma(page, 'e2e/figma-designs/<name>.png', '<Test Name>', {
    selector: '.my-component', // omit for full page
    threshold: 0.15, // start relaxed, tighten later
  })
})
```

3. Run `npm run test:visual:update` to generate the golden baseline.

---

## Threshold guide

| `threshold` | meaning                                                    |
| ----------- | ---------------------------------------------------------- |
| `0.05`      | strict — only 5% of pixels may differ                      |
| `0.10`      | default                                                    |
| `0.15`      | relaxed — good starting point when fonts differ from Figma |
| `0.20`      | very relaxed — for complex illustrations                   |
