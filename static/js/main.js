const dropzone = document.getElementById("dropzone");
const fileInput = document.getElementById("file-input");
const optimizeBtn = document.getElementById("optimize-btn");
const qualityInput = document.getElementById("quality");
const qualityValue = document.getElementById("quality-value");
const formatSelect = document.getElementById("format");
const maxWidthInput = document.getElementById("max-width");
const stripMetadataInput = document.getElementById("strip-metadata");
const autoOrientInput = document.getElementById("auto-orient");
const presetButtons = document.querySelectorAll(".preset-btn");
const settingsSummary = document.getElementById("settings-summary");

const brightnessInput = document.getElementById("brightness");
const brightnessValue = document.getElementById("brightness-value");
const contrastInput = document.getElementById("contrast");
const contrastValue = document.getElementById("contrast-value");
const sharpenInput = document.getElementById("sharpen");
const sharpenValue = document.getElementById("sharpen-value");
const blurInput = document.getElementById("blur");
const blurValue = document.getElementById("blur-value");
const resetAdjustmentsBtn = document.getElementById("reset-adjustments");

const statusPanel = document.getElementById("status-panel");
const errorBanner = document.getElementById("error-banner");
const replaceHint = document.getElementById("dropzone-replace-hint");

const previewOriginal = document.getElementById("preview-original");
const originalPlaceholder = document.getElementById("original-placeholder");
const previewOptimized = document.getElementById("preview-optimized");
const optimizedPlaceholder = document.getElementById("optimized-placeholder");
const originalSizeEl = document.getElementById("original-size");
const optimizedSizeEl = document.getElementById("optimized-size");
const savingsBanner = document.getElementById("savings-banner");
const downloadLink = document.getElementById("download-link");

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const PRESETS = {
  speed: { quality: 50, label: "Speed", blurb: "prioritizes small size and fast processing over fine detail" },
  balanced: { quality: 80, label: "Balanced", blurb: "a solid trade-off between size and visual quality" },
  "max-quality": { quality: 95, label: "Max Quality", blurb: "keeps the most visual detail, expect a larger file" },
};

let selectedFile = null;
let activePreset = "balanced";

function applyPreset(name) {
  activePreset = name;
  qualityInput.value = PRESETS[name].quality;
  qualityValue.textContent = qualityInput.value;
  presetButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.preset === name));
  updateSummary();
}

presetButtons.forEach((btn) => {
  btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
});

qualityInput.addEventListener("input", () => {
  qualityValue.textContent = qualityInput.value;
  const matchesPreset = Object.entries(PRESETS).find(
    ([, p]) => String(p.quality) === qualityInput.value
  );
  activePreset = matchesPreset ? matchesPreset[0] : null;
  presetButtons.forEach((btn) => btn.classList.toggle("active", btn.dataset.preset === activePreset));
  updateSummary();
});

[formatSelect, maxWidthInput, stripMetadataInput, autoOrientInput].forEach((el) => {
  el.addEventListener("input", updateSummary);
  el.addEventListener("change", updateSummary);
});

brightnessInput.addEventListener("input", () => {
  brightnessValue.textContent = `${brightnessInput.value}%`;
  updateSummary();
});

contrastInput.addEventListener("input", () => {
  contrastValue.textContent = `${contrastInput.value}%`;
  updateSummary();
});

sharpenInput.addEventListener("input", () => {
  sharpenValue.textContent = sharpenInput.value;
  updateSummary();
});

blurInput.addEventListener("input", () => {
  blurValue.textContent = blurInput.value;
  updateSummary();
});

resetAdjustmentsBtn.addEventListener("click", () => {
  brightnessInput.value = 100;
  contrastInput.value = 100;
  sharpenInput.value = 0;
  blurInput.value = 0;
  brightnessValue.textContent = "100%";
  contrastValue.textContent = "100%";
  sharpenValue.textContent = "0";
  blurValue.textContent = "0";
  updateSummary();
});

dropzone.addEventListener("click", () => fileInput.click());

dropzone.addEventListener("dragover", (e) => {
  e.preventDefault();
  dropzone.classList.add("dragover");
});

dropzone.addEventListener("dragleave", () => {
  dropzone.classList.remove("dragover");
});

dropzone.addEventListener("drop", (e) => {
  e.preventDefault();
  dropzone.classList.remove("dragover");
  const files = e.dataTransfer.files;
  if (files.length) handleFile(files[0]);
});

fileInput.addEventListener("change", () => {
  if (fileInput.files.length) handleFile(fileInput.files[0]);
});

function handleFile(file) {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    showError("Only JPEG, PNG, and WebP images are supported.");
    return;
  }
  selectedFile = file;
  hideError();
  dropzone.classList.add("has-file");
  optimizeBtn.disabled = false;
  replaceHint.hidden = false;

  originalPlaceholder.hidden = true;
  previewOriginal.src = URL.createObjectURL(file);
  previewOriginal.hidden = false;
  originalSizeEl.textContent = humanSize(file.size);

  previewOptimized.hidden = true;
  previewOptimized.removeAttribute("src");
  optimizedPlaceholder.hidden = false;
  optimizedSizeEl.textContent = "";
  savingsBanner.hidden = true;
  downloadLink.hidden = true;

  updateSummary();
}

optimizeBtn.addEventListener("click", async () => {
  if (!selectedFile) return;

  hideError();
  statusPanel.hidden = false;
  optimizeBtn.disabled = true;

  const formData = new FormData();
  formData.append("file", selectedFile);
  formData.append("format", formatSelect.value);
  formData.append("quality", qualityInput.value);
  formData.append("max_width", maxWidthInput.value);
  formData.append("strip_metadata", stripMetadataInput.checked);
  formData.append("auto_orient", autoOrientInput.checked);
  formData.append("brightness", brightnessInput.value);
  formData.append("contrast", contrastInput.value);
  formData.append("sharpen", sharpenInput.value);
  formData.append("blur", blurInput.value);

  try {
    const response = await fetch("/api/optimize", {
      method: "POST",
      body: formData,
    });
    const data = await response.json();

    if (!response.ok || data.error) {
      throw new Error(data.error || "Something went wrong.");
    }

    showResults(data);
  } catch (err) {
    showError(err.message);
  } finally {
    statusPanel.hidden = true;
    optimizeBtn.disabled = false;
  }
});

function showResults(data) {
  optimizedPlaceholder.hidden = true;
  previewOptimized.src = data.download_url;
  previewOptimized.hidden = false;
  optimizedSizeEl.textContent = `${data.optimized_size_human} (${data.width}×${data.height} ${data.format})`;

  if (data.savings_bytes > 0) {
    savingsBanner.textContent = `Saved ${humanSize(data.savings_bytes)} (${data.savings_pct}% smaller)`;
  } else {
    savingsBanner.textContent = "No size reduction achieved with these settings.";
  }
  savingsBanner.hidden = false;

  downloadLink.href = data.download_url;
  downloadLink.hidden = false;
}

function updateSummary() {
  const format = formatSelect.options[formatSelect.selectedIndex].text;
  const quality = qualityInput.value;
  const maxWidth = maxWidthInput.value.trim();
  const stripsMeta = stripMetadataInput.checked;
  const autoOrient = autoOrientInput.checked;

  const presetLabel = activePreset ? PRESETS[activePreset].label : "Custom";
  const presetBlurb = activePreset ? PRESETS[activePreset].blurb : "a manually tuned quality level";

  const parts = [];
  parts.push(`<strong>${presetLabel}</strong> preset &mdash; ${presetBlurb}.`);
  parts.push(`Output: <strong>${format}</strong> at <strong>quality ${quality}</strong>.`);
  parts.push(
    maxWidth
      ? `Images wider than <strong>${maxWidth}px</strong> will be downscaled.`
      : `Original dimensions are kept (no max width set).`
  );
  parts.push(stripsMeta ? "EXIF metadata will be stripped." : "EXIF metadata will be preserved.");
  parts.push(autoOrient ? "Rotation will be auto-corrected from EXIF." : "Rotation will not be auto-corrected.");

  const adjustments = [];
  if (brightnessInput.value !== "100") adjustments.push(`brightness ${brightnessInput.value}%`);
  if (contrastInput.value !== "100") adjustments.push(`contrast ${contrastInput.value}%`);
  if (sharpenInput.value !== "0") adjustments.push(`sharpen ${sharpenInput.value}`);
  if (blurInput.value !== "0") adjustments.push(`blur ${blurInput.value}`);
  parts.push(
    adjustments.length
      ? `Adjustments: <strong>${adjustments.join(", ")}</strong>.`
      : "No brightness/contrast/sharpen/blur adjustments applied."
  );

  settingsSummary.innerHTML = parts.join(" ");
}

function humanSize(bytes) {
  const units = ["B", "KB", "MB", "GB"];
  let size = bytes;
  let i = 0;
  while (size >= 1024 && i < units.length - 1) {
    size /= 1024;
    i++;
  }
  return `${size.toFixed(1)} ${units[i]}`;
}

function showError(message) {
  errorBanner.textContent = message;
  errorBanner.hidden = false;
}

function hideError() {
  errorBanner.hidden = true;
}

updateSummary();
