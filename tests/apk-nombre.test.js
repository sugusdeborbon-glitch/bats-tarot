/**
 * BATS Tarot — nombre del APK entregable.
 *
 * DEFECTO QUE CUBRE
 * -----------------
 * El APK se llamaba siempre `bats-tarot.apk`: dos builds de versiones distintas
 * compartían nombre, así que no se sabía cuál era el último ni a qué versión
 * correspondía un fichero descargado.
 *
 * Contrato: `BATS_v<versión>_<DDMMAA>.apk`, con versión y fecha tomadas de
 * `version.json` (la misma fuente que pinta la PWA y que `versionCode`).
 */
import { describe, it, expect } from "vitest";
import { createRequire } from "module";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const require = createRequire(import.meta.url);
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const { fechaDDMMAA, nombreApk, leerVersion } = require(resolve(RAIZ, "tools", "apk.js"));

describe("nombre del APK", () => {
  it("lleva la versión completa y la fecha DDMMAA", () => {
    expect(nombreApk("1.11.5", "2026-10-29")).toBe("BATS_v1.11.5_291026.apk");
    expect(nombreApk("2.0.0", "2027-01-05")).toBe("BATS_v2.0.0_050127.apk");
  });

  it("convierte la fecha de version.json al formato DDMMAA", () => {
    expect(fechaDDMMAA("2026-10-29")).toBe("291026");
    expect(fechaDDMMAA("2026-01-01")).toBe("010126");
    expect(fechaDDMMAA("2026-12-31")).toBe("311226");
  });

  it("dos versiones distintas nunca comparten nombre", () => {
    expect(nombreApk("1.11.5", "2026-10-29")).not.toBe(nombreApk("1.11.4", "2026-10-29"));
  });

  it("rechaza versiones mal formadas en lugar de generar un nombre ambiguo", () => {
    expect(() => nombreApk("1.11", "2026-10-29")).toThrow();
    expect(() => nombreApk("", "2026-10-29")).toThrow();
    expect(() => nombreApk("v1.11.5", "2026-10-29")).toThrow();
  });

  it("usa la versión y la fecha reales de version.json", () => {
    const { version, fecha } = leerVersion();
    const json = JSON.parse(readFileSync(resolve(RAIZ, "version.json"), "utf8"));
    expect(version).toBe(json.version);
    expect(nombreApk(version, fecha)).toBe(`BATS_v${json.version}_${fechaDDMMAA(json.date)}.apk`);
  });
});
