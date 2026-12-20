export const MAX_PAYLOAD_BYTES = Math.floor(1.5 * 1024 * 1024);
export const MAX_SOURCE_FILE_BYTES = 12 * 1024 * 1024;
export const MAX_SOURCE_FILES = 8;

const START_MAX_EDGE = 1600;
const MIN_MAX_EDGE = 640;
const START_QUALITY = 0.82;
const MIN_QUALITY = 0.42;
const QUALITY_STEP = 0.08;
const SCALE_STEP = 0.85;

function canvasToWebpBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== "function") {
      reject(new Error("Este navegador no puede comprimir fotos."));
      return;
    }
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("No se pudo generar la foto .webp."));
          return;
        }
        resolve(blob);
      },
      "image/webp",
      quality,
    );
  });
}

async function loadBitmap(file) {
  if (typeof createImageBitmap === "function") {
    return createImageBitmap(file);
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("No se pudo leer una de las fotos."));
      img.src = url;
    });
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawScaled(source, maxEdge) {
  const width = source.width || source.naturalWidth;
  const height = source.height || source.naturalHeight;
  const longest = Math.max(width, height) || 1;
  const scale = longest > maxEdge ? maxEdge / longest : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d", { alpha: false });
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function compressOne(file, maxEdge, quality) {
  const bitmap = await loadBitmap(file);
  try {
    const canvas = drawScaled(bitmap, maxEdge);
    const blob = await canvasToWebpBlob(canvas, quality);
    if (blob.type && blob.type !== "image/webp") {
      throw new Error("La compresión no devolvió un archivo .webp.");
    }
    return {
      name: String(file.name || "foto").replace(/\.[^.]+$/, "") + ".webp",
      blob,
      bytes: blob.size,
      width: canvas.width,
      height: canvas.height,
      type: "image/webp",
    };
  } finally {
    if (typeof bitmap.close === "function") bitmap.close();
  }
}

function totalBytes(photos) {
  return photos.reduce((sum, photo) => sum + photo.bytes, 0);
}

export async function compressPhotosToWebp(fileList, options = {}) {
  const maxTotalBytes = options.maxTotalBytes || MAX_PAYLOAD_BYTES;
  const maxSourceFileBytes = options.maxSourceFileBytes || MAX_SOURCE_FILE_BYTES;
  const maxSourceFiles = options.maxSourceFiles || MAX_SOURCE_FILES;
  const files = Array.from(fileList || []).filter((file) => file && String(file.type || "").startsWith("image/"));

  if (files.length === 0) {
    return { ok: true, photos: [], totalBytes: 0, maxTotalBytes };
  }

  if (files.length > maxSourceFiles) {
    return {
      ok: false,
      photos: [],
      totalBytes: 0,
      maxTotalBytes,
      error: `Puedes adjuntar como máximo ${maxSourceFiles} fotos.`,
    };
  }

  const oversized = files.find((file) => Number(file.size) > maxSourceFileBytes);
  if (oversized) {
    return {
      ok: false,
      photos: [],
      totalBytes: 0,
      maxTotalBytes,
      error: "Una de las fotos supera 12 MB. Elige una imagen más ligera e inténtalo de nuevo.",
    };
  }

  let maxEdge = START_MAX_EDGE;
  let quality = START_QUALITY;
  let photos = [];

  while (maxEdge + 0.1 >= MIN_MAX_EDGE) {
    photos = [];
    for (const file of files) {
      photos.push(await compressOne(file, maxEdge, quality));
    }

    if (totalBytes(photos) < maxTotalBytes) {
      return {
        ok: true,
        photos,
        totalBytes: totalBytes(photos),
        maxTotalBytes,
        quality,
        maxEdge,
      };
    }

    if (quality - QUALITY_STEP >= MIN_QUALITY) {
      quality = Math.round((quality - QUALITY_STEP) * 100) / 100;
    } else {
      quality = START_QUALITY;
      maxEdge = Math.round(maxEdge * SCALE_STEP);
    }
  }

  return {
    ok: false,
    photos,
    totalBytes: totalBytes(photos),
    maxTotalBytes,
    error: "Las fotos superan 1,5 MB incluso después de comprimirlas. Quita alguna imagen e inténtalo de nuevo.",
  };
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
