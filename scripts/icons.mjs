import { deflateSync } from 'node:zlib';
// Original geometric cart mark rendered to PNG without external assets.
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type),
    length = Buffer.alloc(4),
    crc = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}
export function icon(size) {
  const pixels = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const offset = y * (size * 4 + 1);
    for (let x = 0; x < size; x++) {
      const a = (x / size) * 64,
        b = (y / size) * 64;
      const cornerX = Math.max(12 - a, 0, a - 52),
        cornerY = Math.max(12 - b, 0, b - 52);
      const inside = cornerX * cornerX + cornerY * cornerY <= 144;
      const cart =
        (a >= 23 && a <= 51 && b >= 25 && b <= 42 && (b < 29 || b > 38 || a < 27 || a > 47)) ||
        (a >= 15 && a < 25 && b >= 17 && b <= 21) ||
        (a >= 21 && a <= 25 && b >= 19 && b <= 29) ||
        (a - 29) ** 2 + (b - 49) ** 2 < 9 ||
        (a - 45) ** 2 + (b - 49) ** 2 < 9;
      pixels.set(
        inside ? (cart ? [255, 255, 255, 255] : [8, 120, 92, 255]) : [0, 0, 0, 0],
        offset + 1 + x * 4,
      );
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
