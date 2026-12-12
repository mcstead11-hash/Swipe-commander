/** Center-crop a picked photo to a small square, so it stays tiny in storage and sync. */
export const AVATAR_PX = 256;

/** Crop box (source pixels) for a centered square. Pure, for tests. */
export function squareCrop(w: number, h: number) {
  const side = Math.min(w, h);
  return { sx: Math.round((w - side) / 2), sy: Math.round((h - side) / 2), side };
}

export async function toAvatar(file: File): Promise<{ dataUrl: string; blob: Blob }> {
  const bmp = await createImageBitmap(file).catch(() => { throw new Error('That file isn’t a picture we can read.'); });
  const { sx, sy, side } = squareCrop(bmp.width, bmp.height);
  const px = Math.min(AVATAR_PX, side);
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx, sy, side, side, 0, 0, px, px);
  bmp.close?.();
  // WebP where supported (Safari falls back to JPEG automatically via toBlob's type check).
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Couldn’t read that picture.'))), 'image/webp', 0.85));
  const type = blob.type || 'image/jpeg';
  const dataUrl = c.toDataURL(type, 0.85);
  return { dataUrl, blob };
}
