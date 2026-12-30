// Genera todos los tamaños del ícono a partir de los dos SVG de esta carpeta.
// Uso, desde frontend/: node iconos/generar.mjs   (sharp ya viene con Next)
import { readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const normal = await readFile("iconos/icono.svg", "utf8");
const small = await readFile("iconos/icono-chico.svg", "utf8");

/** `visible`: qué parte del dibujo se ve, de 0 a 1. `rounded`: esquinas redondeadas y transparentes. */
async function png(svg, size, { visible = 1, rounded = false } = {}) {
  const side = 512 * visible;
  const offset = (512 - side) / 2;
  const framed = svg.replace('viewBox="0 0 512 512"', `viewBox="${offset} ${offset} ${side} ${side}"`);
  let image = sharp(Buffer.from(framed), { density: 72 * Math.max(1, (size * 2) / 512) }).resize(size, size);
  if (!rounded) return image.removeAlpha().png().toBuffer();
  const mask = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.22}"/></svg>`;
  image = image.ensureAlpha().composite([{ input: Buffer.from(mask), blend: "dest-in" }]);
  return image.png().toBuffer();
}

/** Un .ico es una cabecera, una entrada de 16 bytes por imagen y los PNG a continuación. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let position = header.length;
  images.forEach(({ size, data }, i) => {
    const entry = 6 + 16 * i;
    header.writeUInt8(size, entry);
    header.writeUInt8(size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(data.length, entry + 8);
    header.writeUInt32LE(position, entry + 12);
    position += data.length;
  });
  return Buffer.concat([header, ...images.map((image) => image.data)]);
}

const favicon = [16, 32, 48].map(async (size) => ({ size, data: await png(small, size, { rounded: true }) }));

await writeFile("public/icons/icon-192.png", await png(normal, 192, { visible: 0.86, rounded: true }));
await writeFile("public/icons/icon-512.png", await png(normal, 512, { visible: 0.86, rounded: true }));
// Android y iPhone recortan estos dos con su propia forma: van sin esquinas redondeadas
await writeFile("public/icons/icon-maskable-512.png", await png(normal, 512));
await writeFile("app/apple-icon.png", await png(normal, 180, { visible: 0.92 }));
await writeFile("app/favicon.ico", ico(await Promise.all(favicon)));
