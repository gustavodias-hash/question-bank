import { crc32, deflateSync } from "node:zlib";

// Small images built in the tests. PNGs are real; JPEG and WebP are valid
// containers whose compressed data is filler (nothing in the app decodes pixels).

export const ascii = (value: string) => Uint8Array.from(value, (char) => char.charCodeAt(0));
/** A File or Blob part cannot be backed by a SharedArrayBuffer, so the type says it is not. */
type Bytes = Uint8Array<ArrayBuffer>;
const join = (...parts: Uint8Array[]): Bytes => new Uint8Array(Buffer.concat(parts));
const u16 = (value: number) => [value >> 8, value & 255];
const u32 = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];
const le32 = (value: number) => u32(value).reverse();
const le24 = (value: number) => le32(value).slice(0, 3);

export function hasBytes(haystack: Uint8Array, needle: string | Uint8Array): boolean {
  return Buffer.from(haystack).includes(typeof needle === "string" ? needle : Buffer.from(needle));
}

/** TIFF block (as in EXIF) with an orientation, a camera model and a GPS position. */
export function gpsExif(orientation = 1): Uint8Array {
  const entry = (tag: number, type: number, count: number, value: number[]) => [...u16(tag), ...u16(type), ...u32(count), ...value];
  // IFD0 at 8 with 3 entries ends at 50; the model string is at 50 and the GPS IFD at 64.
  return Uint8Array.from([
    0x4d, 0x4d, 0, 42, ...u32(8), ...u16(3),
    ...entry(0x0110, 2, 14, u32(50)), ...entry(0x0112, 3, 1, [...u16(orientation), 0, 0]), ...entry(0x8825, 4, 1, u32(64)), ...u32(0),
    ...ascii("SecretPhone 9\0"),
    ...u16(2), ...entry(1, 2, 2, [...ascii("S\0"), 0, 0]), ...entry(2, 5, 3, u32(94)), ...u32(0),
    ...u32(23), ...u32(1), ...u32(33), ...u32(1), ...u32(1), ...u32(1),
  ]);
}

export function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const body = join(ascii(type), data);
  return join(Uint8Array.from(u32(data.length)), body, Uint8Array.from(u32(crc32(body))));
}

/** Greyscale PNG. `width`/`height` only go in the header, so a giant image stays tiny on disk. */
export function makePng({ width = 1, height = 1, extra = [], trailing = new Uint8Array() }: { width?: number; height?: number; extra?: Uint8Array[]; trailing?: Uint8Array } = {}): Bytes {
  const pixels = width * height > 1_000_000 ? new Uint8Array(1) : new Uint8Array((width + 1) * height);
  return join(
    Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", Uint8Array.from([...u32(width), ...u32(height), 8, 0, 0, 0, 0])),
    ...extra, pngChunk("IDAT", new Uint8Array(deflateSync(pixels))), pngChunk("IEND", new Uint8Array()), trailing,
  );
}

const segment = (marker: number, data: Uint8Array) => join(Uint8Array.from([0xff, marker, ...u16(data.length + 2)]), data);
export const JPEG_SCAN = Uint8Array.from([0x12, 0xff, 0x00, 0x34, 0xff, 0xd0, 0x56]);

export function makeJpeg({ width = 1, height = 1, extra = [], trailing = new Uint8Array() }: { width?: number; height?: number; extra?: Array<[number, Uint8Array]>; trailing?: Uint8Array } = {}): Bytes {
  return join(
    Uint8Array.from([0xff, 0xd8]), segment(0xe0, join(ascii("JFIF\0"), Uint8Array.from([1, 1, 0, 0, 1, 0, 1, 0, 0]))),
    ...extra.map(([marker, data]) => segment(marker, data)),
    segment(0xdb, new Uint8Array(65)), segment(0xc0, Uint8Array.from([8, ...u16(height), ...u16(width), 1, 1, 0x11, 0])),
    segment(0xda, Uint8Array.from([1, 1, 0, 0, 63, 0])), JPEG_SCAN, Uint8Array.from([0xff, 0xd9]), trailing,
  );
}

const webpChunk = (type: string, data: Uint8Array) => join(ascii(type), Uint8Array.from(le32(data.length)), data, new Uint8Array(data.length & 1));

/** `format`: a plain lossy or lossless file, or the extended container (VP8X) that can hold metadata. */
export function makeWebp({ width = 1, height = 1, format = "VP8 ", extra = [] }: { width?: number; height?: number; format?: "VP8 " | "VP8L" | "VP8X"; extra?: Array<[string, Uint8Array]> } = {}): Bytes {
  const lossy = webpChunk("VP8 ", Uint8Array.from([0x30, 1, 0, 0x9d, 0x01, 0x2a, width & 255, width >> 8, height & 255, height >> 8, 7]));
  const image = format === "VP8L" ? webpChunk("VP8L", Uint8Array.from([0x2f, ...le32(((width - 1) | ((height - 1) << 14)) >>> 0), 7])) : lossy;
  const header = format === "VP8X" ? [webpChunk("VP8X", Uint8Array.from([0x0c, 0, 0, 0, ...le24(width - 1), ...le24(height - 1)]))] : [];
  const body = join(ascii("WEBP"), ...header, image, ...extra.map(([type, data]) => webpChunk(type, data)));
  return join(ascii("RIFF"), Uint8Array.from(le32(body.length)), body);
}
