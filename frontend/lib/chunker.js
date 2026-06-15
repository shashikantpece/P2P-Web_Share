// lib/chunker.js
// Splits a File into fixed-size chunks, hashes each one, and produces a magnet object.

export const CHUNK_SIZE = 16 * 1024; // 16 KB per chunk

/**
 * Hash a single ArrayBuffer chunk with SHA-256.
 * Returns a hex string.
 */
async function hashChunk(buffer) {
  const hashBuffer = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Read a slice of a File as an ArrayBuffer.
 */
function readSlice(file, start, end) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file.slice(start, end));
  });
}

/**
 * Split a File into chunks and compute per-chunk SHA-256 hashes.
 * Returns { chunks: ArrayBuffer[], hashes: string[] }
 */
export async function chunkFile(file, onProgress) {
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
  const chunks = [];
  const hashes = [];

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE;
    const end = Math.min(start + CHUNK_SIZE, file.size);
    const buffer = await readSlice(file, start, end);
    const hash = await hashChunk(buffer);
    chunks.push(buffer);
    hashes.push(hash);
    onProgress?.(((i + 1) / totalChunks) * 100);
  }

  return { chunks, hashes };
}

/**
 * Build a magnet object from file + hashes.
 * Returns a Base64URL-encoded magnet string.
 */
export function buildMagnet(file, hashes) {
  const meta = {
    name: file.name,
    size: file.size,
    type: file.type || "application/octet-stream",
    chunkSize: CHUNK_SIZE,
    chunkCount: hashes.length,
    hashes,
    createdAt: Date.now(),
  };

  const json = JSON.stringify(meta);
  const b64 = btoa(unescape(encodeURIComponent(json)));
  // Use first 12 chars of the first hash as a short swarm ID
  const infoHash = hashes[0].slice(0, 12);
  return `magnet:${infoHash}:${b64}`;
}

/**
 * Parse a magnet string back into metadata.
 */
export function parseMagnet(magnetStr) {
  const parts = magnetStr.split(":");
  if (parts.length < 3 || parts[0] !== "magnet") {
    throw new Error("Invalid magnet link");
  }
  const infoHash = parts[1];
  const b64 = parts.slice(2).join(":");
  const json = decodeURIComponent(escape(atob(b64)));
  return { infoHash, ...JSON.parse(json) };
}

/**
 * Get the swarm ID from a magnet string (used as Socket.io room name).
 */
export function getMagnetId(magnetStr) {
  const parts = magnetStr.split(":");
  if (parts.length < 2) throw new Error("Invalid magnet link");
  return parts[1];
}

/**
 * Verify a received chunk against its expected hash.
 */
export async function verifyChunk(buffer, expectedHash) {
  const actual = await hashChunk(buffer);
  return actual === expectedHash;
}

/**
 * Reassemble sorted chunks into a Blob and trigger browser download.
 */
export function assembleAndDownload(chunks, meta) {
  const blob = new Blob(chunks, { type: meta.type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = meta.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
