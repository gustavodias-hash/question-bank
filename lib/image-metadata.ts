// Reads the size of a PNG, JPEG or WebP from its headers and rewrites the file
// without metadata (EXIF, GPS, XMP, comments, thumbnails). Works on the container
// only: pixels are never decoded, so a "decompression bomb" costs nothing here.
// No imports: runs in the API Worker, in the browser demo and in node:test.

export type ImageMime = "image/png" | "image/jpeg" | "image/webp";
export type CleanImage = { bytes: Uint8Array; width: number; height: number };

const ascii = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...bytes.subarray(at, at + length));
const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const text = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

// -------------------------------------------------------------- orientation
// A phone photo is stored sideways plus an EXIF orientation. Dropping it would show
// the picture rotated, so that single tag is written back in an EXIF block of its own.

/** Orientation (2–8) from a TIFF block, or null when it is absent, normal or unreadable. */
function readOrientation(tiff: Uint8Array): number | null {
  if (tiff.length < 14) return null;
  const order = ascii(tiff, 0, 2);
  if (order !== "II" && order !== "MM") return null;
  const little = order === "II", view = viewOf(tiff);
  const ifd = view.getUint32(4, little);
  if (ifd + 2 > tiff.length) return null;
  const count = view.getUint16(ifd, little);
  for (let i = 0; i < count; i++) {
    const entry = ifd + 2 + i * 12;
    if (entry + 12 > tiff.length) return null;
    if (view.getUint16(entry, little) !== 0x0112) continue;
    const value = view.getUint16(entry + 8, little);
    return value >= 2 && value <= 8 ? value : null;
  }
  return null;
}

/** TIFF block whose only entry is the orientation. */
const orientationTiff = (value: number) => Uint8Array.from([0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, value, 0, 0, 0, 0, 0, 0]);

// ---------------------------------------------------------------------- PNG

/** Chunks that change how the picture looks; every other one (tEXt, eXIf, tIME…) is dropped. */
const PNG_KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "iCCP", "cICP", "sBIT", "bKGD", "pHYs", "acTL", "fcTL", "fdAT"]);

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const body = concat([text(type), data]);
  const out = new Uint8Array(body.length + 8), view = viewOf(out);
  view.setUint32(0, data.length);
  out.set(body, 4);
  view.setUint32(body.length + 4, crc32(body));
  return out;
}

function cleanPng(bytes: Uint8Array): CleanImage | null {
  const view = viewOf(bytes);
  const parts = [bytes.subarray(0, 8)];
  let width = 0, height = 0, hasData = false;
  for (let at = 8; at + 12 <= bytes.length;) {
    const length = view.getUint32(at), type = ascii(bytes, at + 4, 4), end = at + 12 + length;
    if (end > bytes.length) return null;
    if (at === 8) {
      if (type !== "IHDR" || length !== 13) return null;
      width = view.getUint32(at + 8); height = view.getUint32(at + 12);
    }
    if (PNG_KEEP.has(type)) parts.push(bytes.subarray(at, end));
    else if (type === "eXIf" && !hasData) {
      const orientation = readOrientation(bytes.subarray(at + 8, end - 4));
      if (orientation) parts.push(pngChunk("eXIf", orientationTiff(orientation)));
    }
    if (type === "IDAT") hasData = true;
    if (type === "IEND") return hasData ? { bytes: concat(parts), width, height } : null;
    at = end;
  }
  return null;
}

// --------------------------------------------------------------------- JPEG

const isFrameHeader = (marker: number) => marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

/** Application segments that change how the picture looks: JFIF, the ICC profile and Adobe's colour transform. */
function keepsLook(marker: number, data: Uint8Array): boolean {
  return (marker === 0xe0 && ascii(data, 0, 5) === "JFIF\0")
    || (marker === 0xe2 && ascii(data, 0, 12) === "ICC_PROFILE\0")
    || (marker === 0xee && ascii(data, 0, 5) === "Adobe");
}

function cleanJpeg(bytes: Uint8Array): CleanImage | null {
  const view = viewOf(bytes);
  const parts = [bytes.subarray(0, 2)];
  let width = 0, height = 0, hasScan = false, oriented = false;
  for (let at = 2; at + 2 <= bytes.length;) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) { at++; continue; } // fill byte
    if (marker === 0xd9) break; // end of image: anything after it is not the picture
    if (at + 4 > bytes.length) return null;
    const length = view.getUint16(at + 2), end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    const segment = bytes.subarray(at, end), data = bytes.subarray(at + 4, end);
    if (marker >= 0xe0 && marker <= 0xef) {
      if (keepsLook(marker, data)) parts.push(segment);
      else if (marker === 0xe1 && !oriented && ascii(data, 0, 6) === "Exif\0\0") {
        const orientation = readOrientation(data.subarray(6));
        if (orientation) {
          const payload = concat([text("Exif\0\0"), orientationTiff(orientation)]);
          parts.push(Uint8Array.from([0xff, 0xe1, 0, payload.length + 2]), payload);
          oriented = true;
        }
      }
    } else if (marker !== 0xfe) {
      if (isFrameHeader(marker)) {
        if (length < 8) return null;
        height = Math.max(height, view.getUint16(at + 5)); width = Math.max(width, view.getUint16(at + 7));
      }
      parts.push(segment);
    }
    at = end;
    if (marker !== 0xda) continue;
    // Compressed data runs until a marker that is neither a stuffed 0xFF00 nor a restart.
    hasScan = true;
    // indexOf is native: an 8 MB photo must fit in the Free plan's CPU time.
    for (;;) {
      at = bytes.indexOf(0xff, at);
      if (at < 0 || at + 1 >= bytes.length) { at = bytes.length; break; }
      const next = bytes[at + 1];
      if (next !== 0 && next !== 0xff && !(next >= 0xd0 && next <= 0xd7)) break;
      at += next === 0xff ? 1 : 2;
    }
    parts.push(bytes.subarray(end, at));
  }
  if (!hasScan) return null;
  parts.push(Uint8Array.from([0xff, 0xd9]));
  return { bytes: concat(parts), width, height };
}

// --------------------------------------------------------------------- WebP

const WEBP_KEEP = new Set(["VP8X", "VP8 ", "VP8L", "ALPH", "ANIM", "ANMF", "ICCP"]);
const uint24 = (bytes: Uint8Array, at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);

function webpChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(8 + data.length + (data.length & 1));
  out.set(text(type)); viewOf(out).setUint32(4, data.length, true); out.set(data, 8);
  return out;
}

function cleanWebp(bytes: Uint8Array): CleanImage | null {
  const view = viewOf(bytes);
  const limit = Math.min(bytes.length, 8 + view.getUint32(4, true));
  const parts: Uint8Array[] = [];
  let width = 0, height = 0, hasImage = false, orientation: number | null = null, header: Uint8Array | null = null;
  const size = (w: number, h: number) => { width = Math.max(width, w); height = Math.max(height, h); };
  for (let at = 12; at + 8 <= limit;) {
    const type = ascii(bytes, at, 4), length = view.getUint32(at + 4, true), start = at + 8;
    if (start + length > bytes.length) return null;
    const data = bytes.subarray(start, start + length);
    if (type === "VP8X") {
      if (length < 10) return null;
      size(uint24(data, 4) + 1, uint24(data, 7) + 1);
    } else if (type === "VP8 ") {
      if (length < 10 || data[3] !== 0x9d || data[4] !== 0x01 || data[5] !== 0x2a) return null;
      size((data[6] | (data[7] << 8)) & 0x3fff, (data[8] | (data[9] << 8)) & 0x3fff);
      hasImage = true;
    } else if (type === "VP8L") {
      if (length < 5 || data[0] !== 0x2f) return null;
      const packed = viewOf(data).getUint32(1, true);
      size((packed & 0x3fff) + 1, ((packed >>> 14) & 0x3fff) + 1);
      hasImage = true;
    } else if (type === "ANMF") hasImage = true;
    else if (type === "EXIF") orientation ??= readOrientation(ascii(data, 0, 6) === "Exif\0\0" ? data.subarray(6) : data);
    if (WEBP_KEEP.has(type)) {
      const chunk = webpChunk(type, data);
      if (type === "VP8X") header = chunk;
      parts.push(chunk);
    }
    at = start + length + (length & 1);
  }
  if (!hasImage) return null;
  if (header) {
    header[8] &= ~0x0c; // EXIF and XMP flags
    if (orientation) { header[8] |= 0x08; parts.push(webpChunk("EXIF", orientationTiff(orientation))); }
  }
  const body = concat([text("WEBP"), ...parts]);
  const riff = new Uint8Array(8);
  riff.set(text("RIFF")); viewOf(riff).setUint32(4, body.length, true);
  return { bytes: concat([riff, body]), width, height };
}

/** The same picture without metadata, plus its size; null when the file is truncated or malformed. */
export function cleanImage(mimeType: ImageMime, bytes: Uint8Array): CleanImage | null {
  const clean = mimeType === "image/png" ? cleanPng(bytes) : mimeType === "image/jpeg" ? cleanJpeg(bytes) : cleanWebp(bytes);
  return clean && clean.width > 0 && clean.height > 0 ? clean : null;
}
