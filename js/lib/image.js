const LIMIT = 900_000; // characters of data URL; Firestore allows ~1 MB per document

/** Shrink a picture to at most maxW pixels wide and return it as a JPEG data URL. */
export async function shrinkImage(file, maxW = 600, quality = 0.82) {
  if (!file || !/^image\//.test(file.type)) throw new Error("That file isn't a picture.");
  let bmp;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    throw new Error("Couldn't read that picture. Try a JPG or PNG.");
  }
  const scale = Math.min(1, maxW / bmp.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  let url = canvas.toDataURL("image/jpeg", quality);
  if (url.length > LIMIT) url = canvas.toDataURL("image/jpeg", 0.6);
  if (url.length > LIMIT) throw new Error("That picture is too big, even after shrinking it.");
  return url;
}
