#!/usr/bin/env node
// Renders Atlas Home Screen app icons (1024x1024 RGB PNG, no alpha) and WidgetKit marks
// (512x512 RGB PNG, no alpha) directly from ATLAS_ICON_SPECS and renderAtlasIconSVG, which live
// in app.js since the 1.15.10 shell split (they were inline in index.html before it).

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");
// The specs live in app.js now; index.html keeps them only on a pre-split tree. Read whichever
// file actually carries them, and fail the same way if neither does.
const markerRegex = /\/\* ATLAS-ICON-SPEC:START \*\/([\s\S]*?)\/\* ATLAS-ICON-SPEC:END \*\//g;
const sources = [
  path.join(repoRoot, "app.js"),
  path.join(repoRoot, "index.html"),
  path.resolve(process.cwd(), "repo/app.js"),
  path.resolve(process.cwd(), "repo/index.html")
].filter((f) => fs.existsSync(f));

if (!sources.length) {
  throw new Error(`Cannot locate app.js or index.html under ${repoRoot}`);
}

let blocks = [];
let sourcePath = "";
for (const file of sources) {
  const text = fs.readFileSync(file, "utf8");
  const found = [];
  let match;
  markerRegex.lastIndex = 0;
  while ((match = markerRegex.exec(text)) !== null) {
    const snippet = match[1].trim();
    if (snippet) found.push(snippet);
  }
  if (found.length >= 2) { blocks = found; sourcePath = file; break; }
  if (!blocks.length) { blocks = found; sourcePath = file; }
}

if (blocks.length < 2) {
  throw new Error(
    `Expected 2 ATLAS-ICON-SPEC marker blocks in app.js or index.html (ATLAS_ICON_SPECS and renderAtlasIconSVG), found ${blocks.length} in ${sourcePath}.`
  );
}

const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(
  `${blocks[0]}\n` +
    `function getIconSpec(iconId) {\n` +
    `  for (var i = 0; i < ATLAS_ICON_SPECS.length; i++) {\n` +
    `    if (ATLAS_ICON_SPECS[i].id === iconId) return ATLAS_ICON_SPECS[i];\n` +
    `  }\n` +
    `  return ATLAS_ICON_SPECS[0];\n` +
    `}\n` +
    `${blocks[1]}\n`,
  sandbox
);

const specs = sandbox.ATLAS_ICON_SPECS;
const renderFn = sandbox.renderAtlasIconSVG;

if (!Array.isArray(specs) || specs.length !== 7 || typeof renderFn !== "function") {
  throw new Error("Failed to evaluate ATLAS_ICON_SPECS (expected 7 entries) and renderAtlasIconSVG.");
}

function parseHexRgb(hex) {
  const clean = String(hex || "#000000").trim().replace(/^#/, "");
  if (clean.length !== 6) return { r: 0, g: 0, b: 0 };
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0
  };
}

let sharpMod = null;
try {
  const imported = await import("sharp");
  sharpMod = imported.default || imported;
} catch {
  sharpMod = null;
}

async function rasterizeSvgToOpaqueRgbPng(svgString, size, bgHex) {
  if (sharpMod) {
    return await sharpMod(Buffer.from(svgString, "utf8"))
      .resize(size, size)
      .flatten({ background: bgHex || "#000000" })
      .removeAlpha()
      .png({ compressionLevel: 9 })
      .toBuffer();
  }

  // Fallback for offline Linux environments where prebuilt sharp-libvips C library is installed without Node N-API addon
  const vipsCandidate = "/opt/spark/lib/node_modules/sharp/node_modules/@img/sharp-libvips-linux-x64/lib/libvips-cpp.so.8.18.3";
  if (!fs.existsSync(vipsCandidate)) {
    throw new Error("sharp module is not installed. Run `npm install --no-audit --no-fund sharp` before running render-icons.mjs.");
  }
  const rgb = parseHexRgb(bgHex);
  const pyScript = [
    "import ctypes, io, sys",
    "from PIL import Image",
    `lib = ctypes.CDLL(${JSON.stringify(vipsCandidate)})`,
    "lib.vips_init.argtypes = [ctypes.c_char_p]",
    "lib.vips_init.restype = ctypes.c_int",
    "assert lib.vips_init(b'render-icons') == 0",
    "lib.vips_svgload_buffer.restype = ctypes.c_int",
    "lib.vips_pngsave_buffer.restype = ctypes.c_int",
    "lib.g_object_unref.argtypes = [ctypes.c_void_p]",
    "lib.g_free.argtypes = [ctypes.c_void_p]",
    "svg = sys.stdin.buffer.read()",
    "out_img = ctypes.c_void_p()",
    "assert lib.vips_svgload_buffer(ctypes.c_char_p(svg), ctypes.c_size_t(len(svg)), ctypes.byref(out_img), None) == 0",
    "png_ptr = ctypes.c_void_p()",
    "png_len = ctypes.c_size_t()",
    "assert lib.vips_pngsave_buffer(out_img, ctypes.byref(png_ptr), ctypes.byref(png_len), None) == 0",
    "png_raw = ctypes.string_at(png_ptr.value, png_len.value)",
    "lib.g_free(png_ptr)",
    "lib.g_object_unref(out_img)",
    "im = Image.open(io.BytesIO(png_raw)).convert('RGBA')",
    `if im.size != (${size}, ${size}): im = im.resize((${size}, ${size}), Image.Resampling.LANCZOS)`,
    `bg = Image.new('RGB', (${size}, ${size}), (${rgb.r}, ${rgb.g}, ${rgb.b}))`,
    "bg.paste(im, mask=im.split()[3])",
    "buf = io.BytesIO()",
    "bg.save(buf, format='PNG', compress_level=9)",
    "sys.stdout.buffer.write(buf.getvalue())"
  ].join("\n");

  const proc = spawnSync("python3", ["-c", pyScript], {
    input: Buffer.from(svgString, "utf8"),
    maxBuffer: 32 * 1024 * 1024
  });
  if (proc.status !== 0 || !proc.stdout || proc.stdout.length === 0) {
    throw new Error(`libvips SVG rasterization failed: ${(proc.stderr || "").toString("utf8")}`);
  }
  return proc.stdout;
}

const iconsDir = path.join(repoRoot, "icons");
const widgetResDir = path.join(repoRoot, "widget", "Resources");
fs.mkdirSync(iconsDir, { recursive: true });
fs.mkdirSync(widgetResDir, { recursive: true });

for (const spec of specs) {
  if (!spec || !spec.id) {
    throw new Error("Invalid icon spec entry.");
  }
  const svg1024 = renderFn(spec.id, 1024, false, true);
  if (!svg1024 || !svg1024.startsWith("<svg") || !svg1024.includes('rx="0"')) {
    throw new Error(`Invalid bundle SVG generated for ${spec.id}`);
  }
  const svgOutPath = path.join(iconsDir, `${spec.id}.svg`);
  const png1024Path = path.join(iconsDir, `${spec.id}.png`);
  fs.writeFileSync(svgOutPath, svg1024 + "\n", "utf8");

  const png1024 = await rasterizeSvgToOpaqueRgbPng(svg1024, 1024, spec.bg2 || "#000000");
  fs.writeFileSync(png1024Path, png1024);

  if (spec.id === "default") {
    fs.writeFileSync(path.join(repoRoot, "icon.png"), png1024);
  }

  const svg512 = renderFn(spec.id, 512, false, true);
  const png512 = await rasterizeSvgToOpaqueRgbPng(svg512, 512, spec.bg2 || "#000000");
  const widgetPngName = spec.id === "default" ? "atlas-icon.png" : `${spec.id}.png`;
  fs.writeFileSync(path.join(widgetResDir, widgetPngName), png512);
}

console.log(`Rendered ${specs.length} bundle icon sets (1024x1024 icons + 512x512 widget marks).`);
