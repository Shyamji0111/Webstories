/**
 * Serves optimized WebP images stored as BLOBs in the existing D1 images table.
 */
export async function onRequestGet({ params, env }) {
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || !env || !env.DB) {
    return new Response("Image not found", { status: 404 });
  }
  const row = await env.DB.prepare(
    "SELECT image_data, mime_type FROM images WHERE id = ? LIMIT 1"
  ).bind(id).first();
  if (!row || !row.image_data) {
    return new Response("Image not found", { status: 404 });
  }
  const bytes = row.image_data instanceof ArrayBuffer
    ? row.image_data
    : row.image_data.buffer.slice(
        row.image_data.byteOffset,
        row.image_data.byteOffset + row.image_data.byteLength
      );
  return new Response(bytes, {
    headers: {
      "Content-Type": row.mime_type || "image/webp",
      "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      "X-Content-Type-Options": "nosniff"
    }
  });
}
