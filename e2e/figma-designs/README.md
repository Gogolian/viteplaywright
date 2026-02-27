# Figma Design Exports

Drop Figma PNG exports here.  The visual comparison tests in `e2e/visual/`
will load these files and compare them against live Playwright screenshots.

## How to export from Figma

1. Select the frame or component you want to test.
2. In the right-hand panel, scroll to **Export**.
3. Choose **PNG** and set scale to **1×**.
4. Click **Export** and save the file here using a descriptive name, e.g.
   - `home-full.png`
   - `home-header.png`
   - `about-full.png`
   - `button-primary.png`

## Naming convention

```
<route>-<section>.png
```

| File                    | Matches test in                        |
| ----------------------- | -------------------------------------- |
| `home-full.png`         | `e2e/visual/home.visual.spec.ts`       |
| `home-header.png`       | `e2e/visual/home.visual.spec.ts`       |
| `about-full.png`        | `e2e/visual/about.visual.spec.ts`      |

## Tips

- Export at **1× scale** so pixels match the viewport pixel ratio.
- Set the Figma canvas size to match the test viewport (`1280 × 720` by default,
  or let `matchFigmaSize: true` resize the viewport to your canvas size automatically).
- Use `threshold: 0.15` to start; tighten once the implementation matches the design.
- Commit the PNG files so the CI can reproduce the comparison without Figma access.

## What happens when a test runs

```
Figma PNG  ──┐
              ├─→ pixelmatch ──→ diff ratio ──→ assert ≤ threshold
Screenshot ──┘                        └──→ test-results/visual-diffs/<name>-diff.png
```

Diff images are written to `test-results/visual-diffs/` and are NOT committed
(they are in `.gitignore`).
