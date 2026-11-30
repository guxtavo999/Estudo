// Gera os ícones PNG do app (fundo noite com carta papel e acento âmbar): node tools/make-icons.mjs
// Cores vindas dos tokens de public/css/base.css. Sem dependências: PNG escrito com zlib.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const NOITE = [0x15, 0x17, 0x3a];
const MESA = [0x1d, 0x20, 0x52];
const PAPEL = [0xf3, 0xf1, 0xff];
const PROSP = [0xf5, 0xa5, 0x24];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

// Carta: retângulo arredondado centrado (coordenadas 0..1). Fica dentro de 80% central (ícone maskable).
const CARTA = { x0: 0.24, y0: 0.22, x1: 0.76, y1: 0.78, r: 0.07 };
const BARRA = { y0: 0.22, y1: 0.31 }; // faixa âmbar no topo da carta

function naCarta(x, y) {
  const { x0, y0, x1, y1, r } = CARTA;
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function cor(x, y) {
  // Fundo: gradiente vertical de mesa (topo) para noite (base).
  const t = y;
  const fundo = MESA.map((c, i) => c * (1 - t) + NOITE[i] * t);
  if (!naCarta(x, y)) return { rgb: fundo, a: 0 };
  const faixa = x >= CARTA.x0 + 0.06 && x <= CARTA.x1 - 0.06 && y >= BARRA.y0 && y <= BARRA.y1;
  return { rgb: faixa ? PROSP : PAPEL, a: 1 };
}

function png(size) {
  const linha = size * 4 + 1;
  const raw = Buffer.alloc(size * linha);
  const S = 3; // supersampling para borda suave
  for (let py = 0; py < size; py++) {
    raw[py * linha] = 0;
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const x = (px + (sx + 0.5) / S) / size;
          const y = (py + (sy + 0.5) / S) / size;
          const c = cor(x, y);
          r += c.rgb[0] * c.a + (1 - c.a) * c.rgb[0];
          g += c.rgb[1] * c.a + (1 - c.a) * c.rgb[1];
          b += c.rgb[2] * c.a + (1 - c.a) * c.rgb[2];
        }
      }
      const n = S * S;
      const o = py * linha + 1 + px * 4;
      raw[o] = Math.round(r / n);
      raw[o + 1] = Math.round(g / n);
      raw[o + 2] = Math.round(b / n);
      raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 8 bits por canal
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'public', 'icons');
mkdirSync(dir, { recursive: true });
for (const s of [180, 192, 512]) writeFileSync(join(dir, `icon-${s}.png`), png(s));
console.log('ícones gerados em', dir);
