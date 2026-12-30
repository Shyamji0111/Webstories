/**
 * Serves optimized WebP images stored as BLOBs in the existing D1 images table.
 * Handles the ArrayBuffer and typed-array representations returned by D1.
 */
export async function onRequestGet({ params, env }) {
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || !env || !env.DB) {
    return new Response("Image not found", { status: 404 });
  }

  try {
    const row = await env.DB.prepare(
      "SELECT image_data, mime_type, image_size FROM images WHERE id = ? LIMIT 1"
    ).bind(id).first();

    if (!row || row.image_data == null) {
      return new Response("Image not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" }
      });
    }

    let bytes;
    if (row.image_data instanceof ArrayBuffer) {
      bytes = new Uint8Array(row.image_data);
    } else if (ArrayBuffer.isView(row.image_data)) {
      bytes = new Uint8Array(
        row.image_data.buffer,
        row.image_data.byteOffset,
        row.image_data.byteLength
      );
    } else if (typeof row.image_data === "string") {
      // Defensive compatibility if the stored BLOB is surfaced as base64 text.
      const binary = atob(row.image_data);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    } else {
      return new Response("Invalid image data", {
        status: 500,
        headers: { "Cache-Control": "no-store" }
      });
    }

    if (!bytes.byteLength) {
      return new Response("Empty image data", {
        status: 404,
        headers: { "Cache-Control": "no-store" }
      });
    }

    return new Response(bytes, {
      status: 200,
      headers: {
        "Content-Type": row.mime_type || "image/webp",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (error) {
    console.error("D1 image fetch failed:", error);
    return new Response("Image service temporarily unavailable", {
      status: 500,
      headers: { "Cache-Control": "no-store" }
    });
  }
}
