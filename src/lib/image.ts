/** Reads an image file and returns a downscaled data URL suitable for IndexedDB + JSON backups. */
export async function fileToResizedDataUrl(file: File, maxSize = 640, mime: "image/webp" | "image/png" = "image/webp"): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  if (file.size > 15 * 1024 * 1024) throw new Error("Image is too large (max 15 MB).");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Could not read that image."));
      i.src = url;
    });
    const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not available.");
    ctx.drawImage(img, 0, 0, w, h);
    const out = canvas.toDataURL(mime, 0.86);
    // Older browsers silently fall back to PNG; either way it's a valid image data URL.
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}
