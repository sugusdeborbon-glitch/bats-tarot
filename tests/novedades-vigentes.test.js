/**
 * BATS Tarot — avisos de "Novedades"
 *
 * DEFECTO QUE CUBRE
 * -----------------
 * `novedades.json` acumulaba el historial completo (1.8.0, 1.9.0, 1.10.0…) y
 * `checkNovedades()` mostraba hasta dos versiones nuevas respecto a la última
 * vista. Con el historial sin podar, la web seguía anunciando novedades de
 * 1.9 y 1.10 mucho después de quedar obsoletas.
 *
 * Además el aviso se pintaba con `innerHTML` sobre texto ya escapado, así que
 * las etiquetas (<p>, <strong>) aparecían en crudo en la pantalla.
 *
 * Estos tests fijan el contrato del dato: solo la versión actual, HTML acotado
 * a las etiquetas que el render acepta, y sin restos de versiones antiguas.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const novedades = JSON.parse(readFileSync(resolve(RAIZ, "novedades.json"), "utf8"));
const { version } = JSON.parse(readFileSync(resolve(RAIZ, "version.json"), "utf8"));

/* Espejo de NOV_ETIQUETAS en app.js: lo que el render convierte en DOM. */
const ETIQUETAS = ["p", "strong", "b", "em", "i", "ul", "ol", "li", "br", "div"];

function compararVersiones(a, b) {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

function etiquetasDe(html) {
  return [...String(html).matchAll(/<\s*\/?\s*([a-zA-Z0-9]+)/g)].map((m) => m[1].toLowerCase());
}

describe("novedades.json", () => {
  it("anuncia la versión en curso, no una anterior", () => {
    expect(novedades.ultima).toBe(version);
    expect(novedades.titulo).toContain(version);
  });

  it("no conserva avisos obsoletos de 1.8, 1.9 ni 1.10", () => {
    const claves = Object.keys(novedades.historial || {});
    expect(claves.length).toBeGreaterThan(0);
    for (const v of claves) {
      expect(compararVersiones(v, "1.11.0")).toBe(1);
      expect(v).not.toMatch(/^1\.(8|9|10)\./);
    }
  });

  it("el historial no repite la misma versión varias veces", () => {
    const claves = Object.keys(novedades.historial || {});
    expect(new Set(claves).size).toBe(claves.length);
  });

  it("solo usa las etiquetas que el render convierte en DOM", () => {
    const textos = [novedades.texto, novedades.historial[novedades.ultima]?.texto];
    for (const t of textos) {
      expect(typeof t).toBe("string");
      for (const tag of etiquetasDe(t)) expect(ETIQUETAS).toContain(tag);
    }
  });

  it("no lleva atributos ni contenido ejecutable", () => {
    const textos = [novedades.texto, novedades.historial[novedades.ultima]?.texto];
    for (const t of textos) {
      expect(t).not.toMatch(/<\s*[a-zA-Z]+\s+[^>]*=/);
      expect(t.toLowerCase()).not.toMatch(/<script|javascript:|on\w+\s*=/);
    }
  });
});
