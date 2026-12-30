/**
 * Serves WebP image BLOBs from the existing D1 images table.
 * Supports D1 Uint8Array/ArrayBuffer and serialized byte-array forms.
 */
export async function onRequestGet({ params, env }) {
  const id = Number(params.id);
  if (!Number.isSafeInteger(id) || id <= 0 || !env?.DB) {
    return new Response("Image not found", { status: 404 });
  }

  try {
    const row = await env.DB.prepare(
      "SELECT image_data, mime_type FROM images WHERE id = ? LIMIT 1"
    ).bind(id).first();

    if (!row || row.image_data == null) {
      return new Response("Image not found", {
        status: 404,
        headers: { "Cache-Control": "no-store" }
      });
    }

    const raw = row.image_data;
    let bytes;

    if (raw instanceof ArrayBuffer) {
      bytes = new Uint8Array(raw);
    } else if (ArrayBuffer.isView(raw)) {
      bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    } else if (Array.isArray(raw)) {
      bytes = Uint8Array.from(raw);
    } else if (typeof raw === "string") {
      // D1/API adapters may expose a BLOB as base64 text.
      const binary = atob(raw);
      bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    } else if (typeof raw === "object" && Array.isArray(raw.data)) {
      // Compatibility with serialized Buffer objects: { type: "Buffer", data: [...] }.
      bytes = Uint8Array.from(raw.data);
    } else {
      console.error("Unsupported D1 image_data type:", typeof raw, Object.keys(raw || {}));
      return new Response("Unsupported image data format", {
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
