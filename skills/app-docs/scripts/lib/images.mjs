// 이미지 크기 읽기(PNG · WebP · JPEG · SVG) · data URI 변환 — 외부 도구 없이 헤더만 읽음.
import fs from "node:fs";
import path from "node:path";

export const MIME = { ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".gif": "image/gif" };

export function imageSize(buf, ext) {
  ext = ext.toLowerCase();
  if (ext === ".png") {
    if (buf.readUInt32BE(0) !== 0x89504e47) return null;
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (ext === ".gif") return { w: buf.readUInt16LE(6), h: buf.readUInt16LE(8) };
  if (ext === ".webp") {
    if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") return null;
    const chunk = buf.toString("ascii", 12, 16);
    if (chunk === "VP8X") return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (chunk === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (chunk === "VP8L") {
      const b = buf.readUInt32LE(21);
      return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) };
    }
    return null;
  }
  if (ext === ".jpg" || ext === ".jpeg") {
    let i = 2;
    while (i < buf.length) {
      if (buf[i] !== 0xff) return null;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + len;
    }
    return null;
  }
  if (ext === ".svg") {
    const s = buf.toString("utf8", 0, Math.min(buf.length, 4000));
    const vb = s.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/);
    if (vb) return { w: +vb[1], h: +vb[2] };
    const w = s.match(/\swidth\s*=\s*["']([\d.]+)/), h = s.match(/\sheight\s*=\s*["']([\d.]+)/);
    return w && h ? { w: +w[1], h: +h[1] } : null;
  }
  return null;
}

export function readImage(file) {
  const ext = path.extname(file).toLowerCase();
  if (!MIME[ext]) throw new Error(`지원하지 않는 이미지 형식: ${file}`);
  const buf = fs.readFileSync(file);
  const size = imageSize(buf, ext);
  return { file, ext, mime: MIME[ext], buf, size, bytes: buf.length };
}

export function dataUri(img) {
  return `data:${img.mime};base64,${img.buf.toString("base64")}`;
}
