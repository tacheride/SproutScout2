import sharp from 'sharp';

export async function resizePhoto(input: Buffer, edge: 2048 | 400) {
  if (!input.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return null;
  try {
    // Bound decoded dimensions independently of the compressed upload size.
    // Apply camera orientation before discarding EXIF, including GPS coordinates.
    return await sharp(input, { limitInputPixels: 50_000_000, failOn: 'warning' })
      .autoOrient()
      .resize(edge, edge, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: edge === 400 ? 82 : 90 })
      .toBuffer();
  } catch {
    return null;
  }
}
