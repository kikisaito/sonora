// Convierte cada bloque ```mermaid de la guía en un PDF vectorial (diagramas/dNN.pdf).
// Uso (ver LEEME.md): node mm2pdf.mjs ../GUIA_COMPLETA.md diagramas
// Necesita playwright-core y mermaid instalados en la carpeta desde la que se ejecuta,
// y un Chrome o Edge instalado (variable CHROME para cambiar la ruta).
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(`${process.cwd()}/`);
const { chromium } = require("playwright-core");
const mermaidJs = readFileSync(require.resolve("mermaid/dist/mermaid.min.js"), "utf8");

const [mdPath, outDir] = process.argv.slice(2);
if (!mdPath || !outDir) {
  console.error("Uso: node mm2pdf.mjs <guia.md> <carpeta de salida>");
  process.exit(1);
}
const md = readFileSync(mdPath, "utf8").replace(/\r\n/g, "\n");
const blocks = [...md.matchAll(/```mermaid\n([\s\S]*?)```/g)].map((m) => m[1]);

const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
await page.setContent(`<html><body style="margin:0;font-family:'Segoe UI',Arial"></body></html>`);
await page.addScriptTag({ content: mermaidJs });
await page.evaluate(() =>
  window.mermaid.initialize({
    startOnLoad: false,
    theme: "neutral",
    fontFamily: "Segoe UI, Arial",
    flowchart: { htmlLabels: true, useMaxWidth: false },
    sequence: { useMaxWidth: false },
    er: { useMaxWidth: false },
  }),
);

for (let i = 0; i < blocks.length; i++) {
  const size = await page.evaluate(
    async ([text, n]) => {
      const { svg } = await window.mermaid.render(`d${n}`, text);
      document.body.innerHTML = `<div id="w" style="display:inline-block;padding:6px">${svg}</div>`;
      const r = document.getElementById("w").getBoundingClientRect();
      return { w: Math.ceil(r.width), h: Math.ceil(r.height) };
    },
    [blocks[i], i],
  );
  const name = `d${String(i + 1).padStart(2, "0")}.pdf`;
  await page.pdf({
    path: `${outDir}/${name}`,
    width: `${size.w}px`,
    height: `${size.h + 2}px`,
    printBackground: true,
    pageRanges: "1",
  });
  console.log(name, `${size.w}x${size.h}`);
}
await browser.close();
