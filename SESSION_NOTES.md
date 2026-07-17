# Session Notes — Image Optimizer

## SESSION 1 Completed:  

Flask web app for optimizing JPEG/PNG/WebP images: drag-and-drop upload,
before/after preview, quality presets, and one-click download.

## Repo

https://github.com/anils87/imagetools (branch: `main`)

## Stack

- Flask (backend + templating)
- Pillow (image processing)
- Flask-Limiter (rate limiting, in-memory store)
- opencv-python-headless (installed, imported, not yet used — reserved for a future feature)
- Vanilla HTML/CSS/JS frontend (no build step, no framework)

## Run it

```
cd /Users/anilyadav/Documents/LocalFiles/IMAGETOOLS
./venv/bin/python app.py
```

Serves at http://127.0.0.1:5050. Dev server (`debug=True`), not for production use.

## Features implemented

- **Upload**: drag-and-drop or click-to-browse, restricted to JPEG/PNG/WebP client- and server-side.
- **Before/After preview**: lives inside the dropzone itself. "Before" pane doubles as
  the drop target and shows a placeholder until a file is chosen; "After" pane shows a
  placeholder until optimization completes, then swaps in the result.
- **Presets**: Speed (quality 50), Balanced (quality 80, default), Max Quality (quality 95).
  Buttons set the quality slider; manually dragging the slider deselects the preset
  and the summary shows "Custom".
- **Manual controls**: output format (auto/JPEG/PNG/WebP), quality slider, max width
  (downscale only, preserves aspect ratio), strip metadata (EXIF), auto-orient
  (applies `PIL.ImageOps.exif_transpose` so rotated phone photos come out upright).
- **Adjustments** (Session 2): Brightness, Contrast (0-200%, default 100%), Sharpen
  (0-100), Blur (0-10) sliders with a one-click Reset. Applied server-side via
  `PIL.ImageEnhance` / `PIL.ImageFilter` after resize, before format conversion.
- **Settings summary**: live text block that states in plain language what will happen
  before you click Optimize (format, quality, resize behavior, metadata, orientation).
- **Result**: shows optimized size, dimensions, format, and % saved vs. original;
  Optimize and Download buttons sit side by side below the settings summary.
- **Rate limiting**: 30 requests/min per IP on `/api/optimize` (429 on excess).
- **Max upload size**: 25 MB (Flask `MAX_CONTENT_LENGTH`, 413 on excess).
- **Auto cleanup**: background daemon thread sweeps `uploads/` and `optimized/` every
  5 minutes, deleting files older than 15 minutes. Also runs once at startup.

## Key files

| File | Purpose |
|---|---|
| `app.py` | Flask routes: `/`, `/api/optimize` (POST), `/download/<filename>`. Image processing (resize, format conversion, quality, EXIF strip/orient), rate limiting, cleanup thread. |
| `templates/index.html` | Single-page UI. |
| `static/css/style.css` | All styling, light theme, responsive down to ~560px. |
| `static/js/main.js` | Drag-and-drop wiring, preset logic, live settings summary, fetch call to `/api/optimize`, result rendering. |
| `requirements.txt` | Flask, Pillow, Flask-Limiter, opencv-python-headless. |

## Notable implementation details / gotchas

- **`[hidden]` CSS specificity trap**: any class rule that sets `display` (e.g.
  `.preview-placeholder { display: flex }`, `.btn-primary { display: block }`) will
  beat the `hidden` attribute if it appears later in the stylesheet, because both have
  equal specificity and author rules always win over the UA default. Fixed by adding
  explicit `.foo[hidden] { display: none }` rules ahead of the `display`-setting rule.
  **If you add a new toggle-visibility element with its own `display` value, apply the
  same pattern or it silently won't hide.**
- Uploaded bytes are read directly into memory (`file.read()` → `Image.open(BytesIO(...))`);
  nothing is written to `uploads/` currently. Only `optimized/` actually accumulates
  files (cleaned up by the background sweep). The `uploads/` dir + upload cleanup path
  exist for when/if raw uploads get persisted.
- Format allowlist is enforced twice: file extension check (`allowed_file`) before
  reading, and `Image.format` check after decoding — prevents spoofed extensions.
- Auto-orient runs before resizing so the max-width logic operates on the corrected
  orientation.

## SESSION 2 Completed:

Advanced adjustment controls.

- **Sharpen controls**: new sliders for Brightness (0-200%, default 100%), Contrast
  (0-200%, default 100%), Sharpen (0-100, `PIL.ImageFilter.UnsharpMask`), and Blur
  (0-10, `PIL.ImageFilter.GaussianBlur`). Applied server-side after resize, before
  format conversion/save. A "Reset" link snaps all four back to defaults. Settings
  summary reports active adjustments in plain language.
- **Format Conversion**: already implemented in Session 1 (auto/JPEG/PNG/WebP dropdown)
  — verified still working, no changes needed.
- **Bug fix**: palette-mode (`P`) images now convert to RGBA/RGB right after
  auto-orient, before enhancement/resize — `ImageEnhance` doesn't operate reliably on
  indexed color, and `P` mode also degrades `LANCZOS` resize quality.

### New form fields on `/api/optimize`

`brightness` (0-200, default 100), `contrast` (0-200, default 100), `sharpen` (0-100,
default 0), `blur` (0-10, default 0) — all optional, parsed/clamped by `parse_float()`
in `app.py`. Values of 100 (brightness/contrast) or 0 (sharpen/blur) are no-ops and
skipped entirely to avoid needless recompression.

## Not yet done / possible next steps

- OpenCV is still installed and imported but unused — no CV-based feature built yet.
- No tests.
- No production WSGI server config (gunicorn/etc.) — currently Flask dev server only.
- No persistent storage / accounts — everything is anonymous, single-file, ephemeral.
- Git author identity on the initial commit was auto-detected
  (`Anil Yadav <anilyadav@Anils-MacBook-Air.local>`) — set `user.name`/`user.email`
  explicitly if that's not desired for future commits.
