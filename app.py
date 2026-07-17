import io
import os
import threading
import time
import uuid
from pathlib import Path

import cv2  # noqa: F401 - reserved for future OpenCV-based image features
from flask import Flask, render_template, request, jsonify, send_file, url_for
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
from werkzeug.utils import secure_filename

BASE_DIR = Path(__file__).resolve().parent
UPLOAD_DIR = BASE_DIR / "uploads"
OPTIMIZED_DIR = BASE_DIR / "optimized"
UPLOAD_DIR.mkdir(exist_ok=True)
OPTIMIZED_DIR.mkdir(exist_ok=True)

ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
MAX_CONTENT_LENGTH = 25 * 1024 * 1024  # 25 MB
CLEANUP_INTERVAL_SECONDS = 5 * 60  # sweep every 5 minutes
FILE_TTL_SECONDS = 15 * 60  # delete temp files older than 15 minutes

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = MAX_CONTENT_LENGTH

limiter = Limiter(
    get_remote_address,
    app=app,
    default_limits=[],
    storage_uri="memory://",
)


def cleanup_temp_files():
    now = time.time()
    for directory in (UPLOAD_DIR, OPTIMIZED_DIR):
        for path in directory.glob("*"):
            if path.name == ".gitkeep" or not path.is_file():
                continue
            try:
                if now - path.stat().st_mtime > FILE_TTL_SECONDS:
                    path.unlink()
            except OSError:
                pass


def cleanup_loop():
    while True:
        time.sleep(CLEANUP_INTERVAL_SECONDS)
        cleanup_temp_files()


def start_cleanup_thread():
    thread = threading.Thread(target=cleanup_loop, daemon=True)
    thread.start()


if not app.debug or os.environ.get("WERKZEUG_RUN_MAIN") == "true":
    cleanup_temp_files()
    start_cleanup_thread()


def allowed_file(filename: str) -> bool:
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def parse_float(value, default, min_value, max_value):
    try:
        return max(min_value, min(max_value, float(value)))
    except (TypeError, ValueError):
        return default


def human_size(num_bytes: int) -> str:
    size = float(num_bytes)
    for unit in ("B", "KB", "MB", "GB"):
        if size < 1024:
            return f"{size:.1f} {unit}"
        size /= 1024
    return f"{size:.1f} TB"


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/optimize", methods=["POST"])
@limiter.limit("30 per minute")
def optimize():
    if "file" not in request.files:
        return jsonify({"error": "No file provided"}), 400

    file = request.files["file"]
    if file.filename == "":
        return jsonify({"error": "No file selected"}), 400

    if not allowed_file(file.filename):
        return jsonify({"error": "Unsupported file type"}), 400

    output_format = request.form.get("format", "auto").lower()
    quality = request.form.get("quality", "80")
    max_width = request.form.get("max_width", "").strip()
    strip_metadata = request.form.get("strip_metadata", "true") == "true"
    auto_orient = request.form.get("auto_orient", "true") == "true"

    brightness = parse_float(request.form.get("brightness"), 100, 0, 200)
    contrast = parse_float(request.form.get("contrast"), 100, 0, 200)
    sharpen = parse_float(request.form.get("sharpen"), 0, 0, 100)
    blur = parse_float(request.form.get("blur"), 0, 0, 10)

    try:
        quality = max(1, min(100, int(quality)))
    except ValueError:
        quality = 80

    original_bytes = file.read()
    original_size = len(original_bytes)

    try:
        img = Image.open(io.BytesIO(original_bytes))
        img.load()
    except Exception:
        return jsonify({"error": "Could not read image"}), 400

    original_format = (img.format or "").upper()
    if original_format not in ALLOWED_FORMATS:
        return jsonify({"error": "Only JPEG, PNG, and WebP images are supported"}), 400

    if auto_orient:
        img = ImageOps.exif_transpose(img)

    if img.mode == "P":
        img = img.convert("RGBA" if "transparency" in img.info else "RGB")

    # Resize if a max width was given and the image exceeds it
    if max_width:
        try:
            max_width_int = int(max_width)
            if max_width_int > 0 and img.width > max_width_int:
                ratio = max_width_int / float(img.width)
                new_height = int(img.height * ratio)
                img = img.resize((max_width_int, new_height), Image.LANCZOS)
        except ValueError:
            pass

    # Tonal / detail adjustments
    if brightness != 100:
        img = ImageEnhance.Brightness(img).enhance(brightness / 100)
    if contrast != 100:
        img = ImageEnhance.Contrast(img).enhance(contrast / 100)
    if blur > 0:
        img = img.filter(ImageFilter.GaussianBlur(radius=blur))
    if sharpen > 0:
        img = img.filter(ImageFilter.UnsharpMask(radius=2, percent=int(sharpen * 3), threshold=3))

    # Determine target format
    if output_format == "auto":
        target_format = original_format
    else:
        target_format = output_format.upper()
        if target_format == "JPG":
            target_format = "JPEG"
        if target_format not in ALLOWED_FORMATS:
            return jsonify({"error": "Only JPEG, PNG, and WebP output formats are supported"}), 400

    save_kwargs = {}

    if target_format == "JPEG":
        if img.mode in ("RGBA", "P", "LA"):
            background = Image.new("RGB", img.size, (255, 255, 255))
            if img.mode != "RGBA":
                img = img.convert("RGBA")
            background.paste(img, mask=img.split()[-1])
            img = background
        elif img.mode != "RGB":
            img = img.convert("RGB")
        save_kwargs = {"quality": quality, "optimize": True, "progressive": True}
    elif target_format == "PNG":
        save_kwargs = {"optimize": True}
    elif target_format == "WEBP":
        save_kwargs = {"quality": quality, "method": 6}
    else:
        save_kwargs = {}

    if strip_metadata and target_format in ("JPEG", "WEBP"):
        save_kwargs["exif"] = b""

    output_buffer = io.BytesIO()
    try:
        img.save(output_buffer, format=target_format, **save_kwargs)
    except Exception as exc:
        return jsonify({"error": f"Failed to save image: {exc}"}), 500

    optimized_bytes = output_buffer.getvalue()
    optimized_size = len(optimized_bytes)

    ext = target_format.lower() if target_format != "JPEG" else "jpg"
    original_name = secure_filename(file.filename) or "image"
    stem = Path(original_name).stem
    unique_name = f"{stem}-{uuid.uuid4().hex[:8]}.{ext}"
    output_path = OPTIMIZED_DIR / unique_name
    with open(output_path, "wb") as f:
        f.write(optimized_bytes)

    savings = original_size - optimized_size
    savings_pct = (savings / original_size * 100) if original_size else 0

    return jsonify({
        "success": True,
        "filename": unique_name,
        "download_url": url_for("download", filename=unique_name),
        "original_size": original_size,
        "optimized_size": optimized_size,
        "original_size_human": human_size(original_size),
        "optimized_size_human": human_size(optimized_size),
        "savings_bytes": savings,
        "savings_pct": round(savings_pct, 1),
        "width": img.width,
        "height": img.height,
        "format": target_format,
    })


@app.route("/download/<filename>")
def download(filename):
    safe_name = secure_filename(filename)
    path = OPTIMIZED_DIR / safe_name
    if not path.exists():
        return jsonify({"error": "File not found"}), 404
    return send_file(path, as_attachment=True, download_name=safe_name)


@app.errorhandler(413)
def too_large(_e):
    return jsonify({"error": "File is too large. Max size is 25 MB."}), 413


@app.errorhandler(429)
def rate_limited(_e):
    return jsonify({"error": "Too many requests. Please wait a moment and try again."}), 429


if __name__ == "__main__":
    app.run(debug=True, port=5050)
