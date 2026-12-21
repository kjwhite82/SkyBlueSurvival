// Build the static site into the repo root layout GitHub Pages serves:
//   index.html          (written by hand, references ./assets/*)
//   assets/app.js       (React bundle, minified)
//   assets/app.css      (Tailwind, compiled from src/theme.css)
//   assets/badge.png    (copied from src/assets)
//   data.json           (refreshed separately, every 6 hours)
// Run: bun install && bun run build
import tailwind from "bun-plugin-tailwind";
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("./assets", { recursive: true });

const result = await Bun.build({
  entrypoints: ["./src/main.tsx"],
  outdir: "./assets",
  naming: { entry: "app.[ext]", asset: "[name].[ext]" },
  minify: true,
  target: "browser",
  define: { "process.env.NODE_ENV": '"production"' },
  plugins: [tailwind],
});

if (!result.success) {
  for (const log of result.logs) console.error(log);
  process.exit(1);
}

copyFileSync("./src/assets/badge.png", "./assets/badge.png");
console.log("Built:", result.outputs.map((o) => o.path).join(", "), "+ assets/badge.png");
