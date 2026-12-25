/**
 * The First Drawing as the attic hangs it (all four pieces, taped, the green YES), as a picture for the bake.
 *   npx vite-node scripts/lounge/attic/drawing.mts <out.png>
 */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";
import { Drawing } from "../../../src/mystery/Drawing";

const out = process.argv[process.argv.length - 1];
const svg = renderToStaticMarkup(createElement(Drawing, { have: ["tl", "tr", "bl", "br"], approved: true, style: { width: "1024px", height: "768px", display: "block" } }));
const html = `<html><body style="margin:0;background:#efe6d2">${svg}</body></html>`;
const b = await chromium.launch({ executablePath: process.env.CHROME || "/opt/pw-browsers/chromium" });
const p = await b.newPage({ viewport: { width: 1024, height: 768 } });
await p.setContent(html); await p.waitForTimeout(300);
writeFileSync(out, await p.screenshot({ type: "png" })); await b.close(); console.log("wrote", out);
