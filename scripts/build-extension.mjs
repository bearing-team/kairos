// 크롬 확장 빌드: extension/src → extension/dist (압축 풀린 확장으로 바로 불러올 수 있음)
// --zip 이면 public/downloads/kairos-extension.zip 도 만든다 (회사 프로필 → 확장 프로그램 탭에서 받음)
import { build } from "esbuild";
import { zipSync } from "fflate";
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { deflateSync } from "node:zlib";

const root = new URL("..", import.meta.url).pathname;
const src = join(root, "extension");
const dist = join(src, "dist");
const manifest = JSON.parse(readFileSync(join(src, "manifest.json"), "utf8"));

// 연결할 수 있는 Kairos 주소 = host_permissions (첫 번째가 기본)
const bases = manifest.host_permissions.map((p) => p.replace(/\/\*$/, ""));

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "icons"), { recursive: true });

await build({
  entryPoints: { content: join(src, "src/content.ts"), background: join(src, "src/background.ts") },
  outdir: dist,
  bundle: true,
  format: "iife",
  target: "chrome116",
  tsconfig: join(src, "tsconfig.json"),
  define: { __KAIROS_BASES__: JSON.stringify(bases) },
  legalComments: "none",
  logLevel: "warning",
});

writeFileSync(join(dist, "manifest.json"), JSON.stringify(manifest, null, 2));
for (const size of [16, 32, 48, 128]) writeFileSync(join(dist, "icons", `${size}.png`), markPng(size));

if (process.argv.includes("--zip")) {
  const files = {};
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else files[relative(dist, p)] = readFileSync(p);
    }
  };
  walk(dist);
  const out = join(root, "public/downloads");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "kairos-extension.zip"), zipSync(files, { level: 9 }));
  console.log(`확장 zip: public/downloads/kairos-extension.zip (v${manifest.version}, 파일 ${Object.keys(files).length}개)`);
} else {
  console.log(`확장 빌드: extension/dist (v${manifest.version})`);
}

// ── Kairos 마크(열린 고리 + 점) PNG. KairosMark.tsx와 같은 모양, 보라 #6B45F0 ──
function markPng(size) {
  const S = 4; // 슈퍼샘플링
  const scale = 1.5;
  const px = Buffer.alloc(size * size * 4);
  const gap = [-93.1, 3.1]; // 고리가 끊긴 각도 구간 (오른쪽 위, 점 자리)
  const ends = [
    [34.98, 24.58],
    [23.42, 13.02],
  ];
  const inside = (x, y) => {
    const dot = Math.hypot(x - 31.78, y - 16.22) <= 3.2;
    if (dot) return true;
    const d = Math.hypot(x - 24, y - 24);
    if (Math.abs(d - 11) <= 2.5) {
      const a = (Math.atan2(y - 24, x - 24) * 180) / Math.PI;
      if (!(a > gap[0] && a < gap[1])) return true;
    }
    return ends.some(([ex, ey]) => Math.hypot(x - ex, y - ey) <= 2.5);
  };
  for (let py = 0; py < size; py++) {
    for (let pxi = 0; pxi < size; pxi++) {
      let hit = 0;
      for (let sy = 0; sy < S; sy++)
        for (let sx = 0; sx < S; sx++) {
          const u = ((pxi + (sx + 0.5) / S) / size) * 48;
          const v = ((py + (sy + 0.5) / S) / size) * 48;
          if (inside(24 + (u - 24) / scale, 24 + (v - 24) / scale)) hit++;
        }
      const i = (py * size + pxi) * 4;
      px[i] = 0x6b;
      px[i + 1] = 0x45;
      px[i + 2] = 0xf0;
      px[i + 3] = Math.round((hit / (S * S)) * 255);
    }
  }
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // 비트 깊이
  ihdr[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function crc32(buf) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}
