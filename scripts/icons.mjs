import { readFileSync, writeFileSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";
const svg = readFileSync("public/icons/icon.svg", "utf8");
for (const [name, width] of [
  ["icon-512.png", 512],
  ["icon-192.png", 192],
  ["apple-touch-icon.png", 180],
]) {
  const renderer = new Resvg(svg, {
    fitTo: { mode: "width", value: width },
    background: "#070921",
  });
  writeFileSync(`public/icons/${name}`, renderer.render().asPng());
  console.log(`Wrote public/icons/${name}`);
}
