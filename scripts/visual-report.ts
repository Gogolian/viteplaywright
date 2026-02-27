/**
 * scripts/visual-report.ts
 *
 * Generates a self-contained HTML visual comparison report.
 * Pairs every PNG in e2e/figma-designs/ with its matching snapshot
 * in e2e/snapshots/ (matched by filename), runs a pixel diff on each
 * pair, and writes test-results/visual-report.html.
 *
 * Usage:  npm run visual-report
 */

import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

// ─── Paths ────────────────────────────────────────────────────────────────────

const ROOT = process.cwd()
const FIGMA_DIR = path.join(ROOT, 'e2e/figma-designs')
const SNAPSHOTS_DIR = path.join(ROOT, 'e2e/snapshots')
const OUTPUT_PATH = path.join(ROOT, 'test-results/visual-report.html')

// ─── Types ────────────────────────────────────────────────────────────────────

interface PairResult {
  name: string
  figmaPath: string | null
  snapshotPath: string | null
  diffRatio: number | null
  diffPixels: number | null
  totalPixels: number | null
  figmaBase64: string | null
  snapshotBase64: string | null
  diffBase64: string | null
  figmaWidth: number
  figmaHeight: number
  snapshotWidth: number
  snapshotHeight: number
}

// ─── File helpers ─────────────────────────────────────────────────────────────

function collectPngs(dir: string): Map<string, string> {
  const map = new Map<string, string>()
  if (!fs.existsSync(dir)) return map

  function walk(current: string) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) {
        walk(full)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.png')) {
        const key = entry.name.replace(/\.png$/i, '').toLowerCase()
        // First match wins (shallowest path)
        if (!map.has(key)) map.set(key, full)
      }
    }
  }

  walk(dir)
  return map
}

function toBase64(filePath: string): string {
  return `data:image/png;base64,${fs.readFileSync(filePath).toString('base64')}`
}

function bufferToBase64(buf: Buffer): string {
  return `data:image/png;base64,${buf.toString('base64')}`
}

// ─── Pixel diff ───────────────────────────────────────────────────────────────

function runDiff(figmaPath: string, snapshotPath: string) {
  const figma = PNG.sync.read(fs.readFileSync(figmaPath))
  const shot = PNG.sync.read(fs.readFileSync(snapshotPath))
  const { width, height } = figma

  let imgB: Buffer
  if (shot.width === width && shot.height === height) {
    imgB = shot.data
  } else {
    const padded = new PNG({ width, height })
    padded.data.fill(255)
    shot.bitblt(padded, 0, 0, Math.min(shot.width, width), Math.min(shot.height, height), 0, 0)
    imgB = padded.data
  }

  const diffPng = new PNG({ width, height })
  const diffPixels = pixelmatch(figma.data, imgB, diffPng.data, width, height, {
    threshold: 0.1,
    includeAA: false,
    diffColor: [255, 0, 0],
  })

  return {
    diffRatio: diffPixels / (width * height),
    diffPixels,
    totalPixels: width * height,
    diffBase64: bufferToBase64(PNG.sync.write(diffPng)),
    figmaWidth: figma.width,
    figmaHeight: figma.height,
    snapshotWidth: shot.width,
    snapshotHeight: shot.height,
  }
}

// ─── Badge helper (server-side, for sidebar) ──────────────────────────────────

function badge(diffRatio: number | null): string {
  if (diffRatio === null) return '<span class="badge badge-missing">N/A</span>'
  const pct = diffRatio * 100
  const cls = pct <= 5 ? 'badge-pass' : pct <= 15 ? 'badge-warn' : 'badge-fail'
  return `<span class="badge ${cls}">${pct.toFixed(2)}%</span>`
}

// ─── HTML builder ─────────────────────────────────────────────────────────────

function buildHtml(pairs: PairResult[]): string {
  const sidebarItems = pairs
    .map(
      (p, i) => `
      <li class="pair-item${i === 0 ? ' active' : ''}" data-index="${i}" onclick="selectPair(${i})">
        <span class="pair-name">${p.name}</span>
        ${badge(p.diffRatio)}
      </li>`,
    )
    .join('\n')

  const pairData = JSON.stringify(
    pairs.map((p) => ({
      name: p.name,
      diffRatio: p.diffRatio,
      diffPixels: p.diffPixels,
      totalPixels: p.totalPixels,
      figmaBase64: p.figmaBase64,
      snapshotBase64: p.snapshotBase64,
      diffBase64: p.diffBase64,
      figmaWidth: p.figmaWidth,
      figmaHeight: p.figmaHeight,
      snapshotWidth: p.snapshotWidth,
      snapshotHeight: p.snapshotHeight,
    })),
  )

  return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Visual Comparison Report</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    :root {
      --bg: #0f1117; --surface: #1a1d27; --border: #2a2d3a;
      --text: #e2e8f0; --muted: #64748b;
      --pass: #22c55e; --warn: #f59e0b; --fail: #ef4444; --accent: #6366f1;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      background: var(--bg); color: var(--text);
      height: 100vh; display: flex; flex-direction: column; overflow: hidden;
    }

    /* ── Header ─────────────────────────────────────────── */
    header {
      background: var(--surface); border-bottom: 1px solid var(--border);
      padding: 12px 20px; display: flex; align-items: center; gap: 12px; flex-shrink: 0;
    }
    header h1 { font-size: 16px; font-weight: 600; letter-spacing: -.02em; }
    header p  { font-size: 12px; color: var(--muted); }

    /* ── Layout ─────────────────────────────────────────── */
    .layout { display: flex; flex: 1; min-height: 0; }

    /* ── Sidebar ─────────────────────────────────────────── */
    aside {
      width: 260px; border-right: 1px solid var(--border);
      overflow-y: auto; flex-shrink: 0;
    }
    aside h2 {
      font-size: 11px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase;
      color: var(--muted); padding: 14px 16px 8px;
    }
    .pair-item {
      list-style: none; display: flex; align-items: center;
      justify-content: space-between; padding: 10px 16px;
      cursor: pointer; border-left: 3px solid transparent;
      transition: background .1s; gap: 8px;
    }
    .pair-item:hover { background: rgba(255,255,255,.04); }
    .pair-item.active { background: rgba(99,102,241,.12); border-left-color: var(--accent); }
    .pair-name { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; }

    /* ── Badges ─────────────────────────────────────────── */
    .badge {
      font-size: 11px; font-weight: 700; padding: 2px 7px;
      border-radius: 99px; white-space: nowrap; flex-shrink: 0;
    }
    .badge-pass    { background: rgba(34,197,94,.15);  color: var(--pass); }
    .badge-warn    { background: rgba(245,158,11,.15); color: var(--warn); }
    .badge-fail    { background: rgba(239,68,68,.15);  color: var(--fail); }
    .badge-missing { background: rgba(100,116,139,.2); color: var(--muted); }

    /* ── Main panel ─────────────────────────────────────── */
    main {
      flex: 1; overflow: auto; padding: 24px;
      display: flex; flex-direction: column; gap: 20px;
    }
    .detail-header { display: flex; align-items: baseline; gap: 12px; flex-wrap: wrap; }
    .detail-header h2 { font-size: 18px; font-weight: 600; }

    /* ── Stats bar ──────────────────────────────────────── */
    .stats { display: flex; gap: 12px; flex-wrap: wrap; }
    .stat {
      background: var(--surface); border: 1px solid var(--border); border-radius: 8px;
      padding: 8px 14px; font-size: 12px; color: var(--muted);
    }
    .stat strong { color: var(--text); font-size: 15px; font-weight: 700; display: block; }

    /* ── Tabs ───────────────────────────────────────────── */
    .tabs { display: flex; gap: 6px; }
    .tab-btn {
      background: var(--surface); border: 1px solid var(--border); color: var(--muted);
      font-size: 12px; font-weight: 500; padding: 6px 14px; border-radius: 6px; cursor: pointer;
      transition: all .1s;
    }
    .tab-btn:hover { border-color: var(--accent); color: var(--text); }
    .tab-btn.active { background: rgba(99,102,241,.15); border-color: var(--accent); color: var(--text); }

    /* ── Image panels ───────────────────────────────────── */
    .panels { display: flex; gap: 16px; flex-wrap: wrap; }
    .panel {
      background: var(--surface); border: 1px solid var(--border); border-radius: 10px;
      overflow: hidden; flex: 1; min-width: 260px; display: flex; flex-direction: column;
    }
    .panel-title {
      font-size: 11px; font-weight: 600; letter-spacing: .06em; text-transform: uppercase;
      color: var(--muted); padding: 10px 14px; border-bottom: 1px solid var(--border); flex-shrink: 0;
    }
    .panel-body {
      padding: 12px; overflow: auto;
      display: flex; align-items: flex-start; justify-content: center; flex: 1;
    }
    .panel-body img { max-width: 100%; height: auto; display: block; border-radius: 4px; }
    .panel-legend {
      font-size: 11px; color: var(--muted); padding: 0 14px 10px; flex-shrink: 0;
      display: flex; align-items: center; gap: 5px;
    }
    .panel-legend i {
      display: inline-block; width: 10px; height: 10px;
      background: #ff2222; border-radius: 2px;
    }
    .missing {
      display: flex; align-items: center; justify-content: center;
      height: 120px; color: var(--muted); font-size: 13px;
    }
    .hidden { display: none !important; }

    /* ── Lightbox ───────────────────────────────────────── */
    .panel-body img { cursor: zoom-in; }
    #lightbox {
      position: fixed; inset: 0; z-index: 1000;
      background: rgba(0,0,0,.92);
      display: flex; align-items: center; justify-content: center;
    }
    #lightbox.hidden { display: none !important; }
    #lightbox-img {
      max-width: 95vw; max-height: 95vh; border-radius: 6px;
      box-shadow: 0 0 80px rgba(0,0,0,.9); cursor: zoom-out;
      object-fit: contain;
    }
    #lightbox-close {
      position: absolute; top: 16px; right: 20px;
      background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.15);
      color: #fff; font-size: 22px; line-height: 1; width: 36px; height: 36px;
      border-radius: 8px; cursor: pointer; display: flex; align-items: center; justify-content: center;
    }
    #lightbox-close:hover { background: rgba(255,255,255,.18); }
    #lightbox-label {
      position: absolute; bottom: 20px; left: 50%; transform: translateX(-50%);
      font-size: 11px; color: rgba(255,255,255,.45); letter-spacing: .08em;
      text-transform: uppercase; pointer-events: none; white-space: nowrap;
    }

    ::-webkit-scrollbar { width: 6px; height: 6px; }
    ::-webkit-scrollbar-track { background: transparent; }
    ::-webkit-scrollbar-thumb { background: var(--border); border-radius: 3px; }
  </style>
</head>
<body>

<header>
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6366f1"
       stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <rect x="3"  y="3"  width="7" height="7"/>
    <rect x="14" y="3"  width="7" height="7"/>
    <rect x="14" y="14" width="7" height="7"/>
    <rect x="3"  y="14" width="7" height="7"/>
  </svg>
  <div>
    <h1>Visual Comparison Report</h1>
    <p>Figma design vs. Playwright screenshot &mdash; ${new Date().toLocaleString()}</p>
  </div>
</header>

<div class="layout">
  <aside>
    <h2>Pairs (${pairs.length})</h2>
    <ul id="pair-list">
      ${sidebarItems}
    </ul>
  </aside>
  <main id="main-panel"></main>
</div>

<!-- Lightbox overlay -->
<div id="lightbox" class="hidden">
  <button id="lightbox-close" data-close-lightbox title="Close (Esc)">&#x2715;</button>
  <img id="lightbox-img" src="" alt="" />
  <span id="lightbox-label"></span>
</div>

<!-- Image data is stored here to avoid any JS/HTML parser conflicts -->
<script id="pairs-data" type="application/json">
${pairData}
</script>

<script>
const PAIRS = JSON.parse(document.getElementById('pairs-data').textContent);
let currentView = 'sbs';

function badge(r) {
  if (r === null) return '<span class="badge badge-missing">N/A</span>';
  const p = r * 100, cls = p <= 5 ? 'badge-pass' : p <= 15 ? 'badge-warn' : 'badge-fail';
  return '<span class="badge ' + cls + '">' + p.toFixed(2) + '%</span>';
}

function imgPanel(title, src, showLegend) {
  const body = src
    ? '<div class="panel-body"><img src="' + src + '" loading="lazy" data-lightbox data-lightbox-label="' + title + '"/></div>'
      + (showLegend ? '<div class="panel-legend"><i></i>Red pixels differ from Figma design</div>' : '')
    : '<div class="missing">⚠ No image</div>';
  return '<div class="panel"><div class="panel-title">' + title + '</div>' + body + '</div>';
}

function render(idx) {
  const p = PAIRS[idx];
  const dp   = p.diffRatio !== null ? (p.diffRatio * 100).toFixed(2) : null;
  const sim  = dp !== null ? (100 - parseFloat(dp)).toFixed(2) : null;

  let stats = '';
  if (dp   !== null) stats += '<div class="stat"><strong>' + dp  + '%</strong>pixels diff</div>';
  if (sim  !== null) stats += '<div class="stat"><strong>' + sim + '%</strong>similarity</div>';
  if (p.diffPixels !== null)
    stats += '<div class="stat"><strong>'
           + p.diffPixels.toLocaleString() + ' / ' + p.totalPixels.toLocaleString()
           + '</strong>diff / total px</div>';
  if (p.figmaWidth)
    stats += '<div class="stat"><strong>' + p.figmaWidth + ' \u00D7 ' + p.figmaHeight + '</strong>Figma canvas</div>';
  if (p.snapshotWidth)
    stats += '<div class="stat"><strong>' + p.snapshotWidth + ' \u00D7 ' + p.snapshotHeight + '</strong>Screenshot</div>';

  const sbsClass  = currentView === 'sbs'  ? '' : ' hidden';
  const diffClass = currentView === 'diff' ? '' : ' hidden';

  const sbsHtml = '<div class="panels' + sbsClass + '" id="view-sbs">'
    + imgPanel('Figma design', p.figmaBase64, false)
    + imgPanel('Screenshot',   p.snapshotBase64, false)
    + imgPanel('Diff',         p.diffBase64, true)
    + '</div>';

  const diffOnlyHtml = '<div id="view-diff" class="' + (currentView === 'diff' ? '' : 'hidden') + '">'
    + (p.diffBase64
        ? '<div class="panel" style="max-width:700px">'
            + '<div class="panel-title">Diff only</div>'
            + '<div class="panel-body"><img src="' + p.diffBase64 + '"/></div>'
            + '<div class="panel-legend"><i></i>Red pixels differ from Figma design</div>'
            + '</div>'
        : '<div class="missing">No diff available</div>')
    + '</div>';

  document.getElementById('main-panel').innerHTML =
    '<div class="detail-header"><h2>' + p.name + '</h2>' + badge(p.diffRatio) + '</div>'
    + '<div class="stats">' + stats + '</div>'
    + '<div class="tabs">'
    +   '<button class="tab-btn' + (currentView === 'sbs'  ? ' active' : '') + '" data-view="sbs">Side by side</button>'
    +   '<button class="tab-btn' + (currentView === 'diff' ? ' active' : '') + '" data-view="diff">Diff only</button>'
    + '</div>'
    + sbsHtml
    + diffOnlyHtml;
}

function selectPair(idx) {
  document.querySelectorAll('.pair-item').forEach((el, i) => el.classList.toggle('active', i === idx));
  render(idx);
}

function setView(v) {
  currentView = v;
  const active = document.querySelector('.pair-item.active');
  render(active ? parseInt(active.dataset.index, 10) : 0);
}

function openLightbox(src, label) {
  document.getElementById('lightbox-img').src = src;
  document.getElementById('lightbox-label').textContent = label;
  document.getElementById('lightbox').classList.remove('hidden');
}

function closeLightbox() {
  document.getElementById('lightbox').classList.add('hidden');
  document.getElementById('lightbox-img').src = '';
}

document.addEventListener('click', function(e) {
  const btn = e.target.closest('[data-view]');
  if (btn) { setView(btn.dataset.view); return; }

  const img = e.target.closest('[data-lightbox]');
  if (img) { openLightbox(img.src, img.dataset.lightboxLabel || ''); return; }

  if (e.target.closest('[data-close-lightbox]') || e.target.id === 'lightbox') {
    closeLightbox();
  }
});

document.addEventListener('keydown', function(e) {
  if (e.key === 'Escape') closeLightbox();
});

if (PAIRS.length) selectPair(0);
</script>
</body>
</html>`
}

// ─── Main ─────────────────────────────────────────────────────────────────────

function main() {
  console.log('🔍  Scanning for pairs…')

  const figmaFiles    = collectPngs(FIGMA_DIR)
  const snapshotFiles = collectPngs(SNAPSHOTS_DIR)
  const allKeys       = new Set([...figmaFiles.keys(), ...snapshotFiles.keys()])
  const pairs: PairResult[] = []

  for (const key of [...allKeys].sort()) {
    const figmaPath    = figmaFiles.get(key)    ?? null
    const snapshotPath = snapshotFiles.get(key) ?? null

    const pair: PairResult = {
      name: key,
      figmaPath,
      snapshotPath,
      diffRatio: null, diffPixels: null, totalPixels: null,
      figmaBase64:    figmaPath    ? toBase64(figmaPath)    : null,
      snapshotBase64: snapshotPath ? toBase64(snapshotPath) : null,
      diffBase64: null,
      figmaWidth: 0, figmaHeight: 0, snapshotWidth: 0, snapshotHeight: 0,
    }

    if (figmaPath && snapshotPath) {
      process.stdout.write(`  ↔  ${key} … `)
      const r = runDiff(figmaPath, snapshotPath)
      Object.assign(pair, r)
      console.log(`${(r.diffRatio * 100).toFixed(2)}% diff`)
    } else {
      console.log(`  ⚠  ${key} — ${figmaPath ? 'no snapshot' : 'no figma design'}`)
    }

    pairs.push(pair)
  }

  if (pairs.length === 0) {
    console.error(`\n❌  No pairs found.`)
    console.error(`    Figma designs : ${FIGMA_DIR}`)
    console.error(`    Snapshots     : ${SNAPSHOTS_DIR}`)
    process.exit(1)
  }

  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true })
  fs.writeFileSync(OUTPUT_PATH, buildHtml(pairs), 'utf8')
  console.log(`\n✅  Report written to: ${OUTPUT_PATH}`)

  try {
    const cmd =
      process.platform === 'win32'  ? `start "" "${OUTPUT_PATH}"` :
      process.platform === 'darwin' ? `open "${OUTPUT_PATH}"` :
                                      `xdg-open "${OUTPUT_PATH}"`
    execSync(cmd)
  } catch { /* ignore auto-open failure */ }
}

main()
