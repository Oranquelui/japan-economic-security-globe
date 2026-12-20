// Run with node scripts/build-globe-relief.mjs <tile-cache>. Build-time only.
// Mapzen Terrarium XYZ, https://registry.opendata.aws/terrain-tiles/
// SRTM and GMTED2010 courtesy of USGS, ETOPO1 courtesy of NOAA.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import sharp from "sharp";

const cache = process.argv[2] ?? "test-results/globe/tiles";
await mkdir(cache, { recursive: true });
await mkdir("public/globe", { recursive: true });

async function tile(z, x, y) {
  const path = `${cache}/${z}-${x}-${y}.png`;
  const png = await readFile(path).catch(async error => {
    if (error.code !== "ENOENT") throw error;
    const url = `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
    const result = await fetch(url);
    if (!result.ok) throw new Error(`${result.status} fetching ${url}`);
    const bytes = Buffer.from(await result.arrayBuffer());
    await writeFile(path, bytes);
    return bytes;
  });
  return sharp(png).removeAlpha().raw().toBuffer();
}

const clamp = n => Math.max(0, Math.min(1, n));
async function build(name, z, west, north, columns, rows) {
  const width = columns * 256, height = rows * 256;
  const dem = new Float32Array(width * height);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const bytes = await tile(z, west + x, north + y);
      for (let i = 0; i < 65536; i++) {
        dem[(y * 256 + (i >> 8)) * width + x * 256 + (i % 256)] =
          bytes[i * 3] * 256 + bytes[i * 3 + 1] + bytes[i * 3 + 2] / 256 - 32768;
      }
    }
  }

  // Combine local slopes and larger ridges under oblique light from the northwest.
  const rgb = new Uint8ClampedArray(dem.length * 3);
  let seed = 331;
  for (let i = 0; i < dem.length; i++) {
    const h = dem[i], land = h > 0;
    const noise = ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296 - .5);
    let light = 0;
    for (const step of [1, 3, 8]) {
      const dx = (dem[i + step] ?? h) - (dem[i - step] ?? h);
      const dy = (dem[i + step * width] ?? h) - (dem[i - step * width] ?? h);
      const slope = (dx * .78 + dy * .62) / (step * (land ? 240 : 340));
      light += Math.tanh(slope) * (step === 1 ? .58 : step === 3 ? .28 : .14);
    }
    if (land) {
      const snow = clamp((h - 1050) / 1000 + noise * .22);
      const plains = Math.exp(-h / 160);
      const l = light * 95 + noise * 27;
      rgb[3*i]   = 34 + plains * 68 + snow * 120 + l;
      rgb[3*i+1] = 76 + plains * 42 + snow * 90 + l;
      rgb[3*i+2] = 55 + plains * 15 + snow * 140 + l * .92;
    } else {
      const shelf = Math.exp(h / 440);
      const l = light * 43 + noise * 6;
      rgb[3*i]   = 8 + shelf * 5 + l * .65;
      rgb[3*i+1] = 33 + shelf * 19 + l;
      rgb[3*i+2] = 64 + shelf * 18 + l * 1.3;
    }
  }
  await sharp(Buffer.from(rgb.buffer), {raw:{width, height, channels:3}})
    .webp({quality: name === "japan" ? 88 : 72}).toFile(`public/globe/${name}.webp`);
}

await build("japan", 7, 107, 43, 11, 13);
await build("asia", 5, 23, 7, 9, 9);
