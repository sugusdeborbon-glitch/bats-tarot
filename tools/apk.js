/**
 * BATS Tarot — empaquetado del APK con nombre versionado.
 *
 * PROBLEMA QUE RESUELVE
 * ---------------------
 * El entregable se llamaba siempre `bats-tarot.apk`. Al no cambiar nunca el
 * nombre, dos builds de versiones distintas eran indistinguibles: no se sabía
 * de un vistazo cuál era el último ni a qué versión correspondía un archivo
 * descargado.
 *
 * DECISIÓN
 * --------
 * El nombre lleva SIEMPRE la versión y la fecha de la release:
 *
 *     BATS_v1.11.5_291026.apk      (versión 1.11.5, 29/10/26)
 *
 * La versión y la fecha salen de `version.json`, la misma fuente que usan la
 * PWA, el Service Worker y `versionCode` de Gradle. Así el fichero que se
 * distribuye no puede desalinearse del código.
 *
 * USO
 *   npm run apk                 # sincroniza assets, compila y copia el APK
 *   npm run apk -- --sin-build  # reutiliza el último app-debug.apk compilado
 *   npm run apk -- --limpiar    # borra los BATS_v*.apk anteriores a este
 *
 * El APK resultante se verifica antes de darlo por bueno: se abre el ZIP y se
 * comprueba que `assets/public/version.json` declara exactamente la versión del
 * nombre. Si no coincide, el script falla.
 */

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const ROOT = path.resolve(__dirname, "..");
const VERSION_JSON = path.join(ROOT, "version.json");
const DEBUG_APK = path.join(ROOT, "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk");

/** Convierte `2026-10-29` en `291026`. Sin fecha válida, usa la de hoy. */
function fechaDDMMAA(fecha) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha || "").trim());
  if (m) {
    const [, anio, mes, dia] = m;
    return dia + mes + anio.slice(2);
  }
  const hoy = new Date();
  const dd = String(hoy.getDate()).padStart(2, "0");
  const mm = String(hoy.getMonth() + 1).padStart(2, "0");
  const aa = String(hoy.getFullYear()).slice(2);
  return dd + mm + aa;
}

/** `BATS_v1.11.5_291026.apk` */
function nombreApk(version, fecha) {
  const v = String(version || "").trim();
  if (!/^\d+\.\d+\.\d+$/.test(v)) throw new Error(`versión inválida: ${JSON.stringify(version)}`);
  return `BATS_v${v}_${fechaDDMMAA(fecha)}.apk`;
}

function leerVersion() {
  const d = JSON.parse(fs.readFileSync(VERSION_JSON, "utf8"));
  if (!d.version) throw new Error("version.json no declara versión");
  return { version: d.version, fecha: d.date };
}

/* ── Lectura mínima de ZIP (sin dependencias) ───────────────────────────── */

function entradasZip(buffer) {
  // Localizar el End Of Central Directory: firma 0x06054b50.
  let eocd = -1;
  const desde = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= desde; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("no es un ZIP válido (sin EOCD)");

  const total = buffer.readUInt16LE(eocd + 10);
  let off = buffer.readUInt32LE(eocd + 16);
  const salida = new Map();

  for (let n = 0; n < total; n++) {
    if (buffer.readUInt32LE(off) !== 0x02014b50) throw new Error("directorio central corrupto");
    const metodo = buffer.readUInt16LE(off + 10);
    const comprimido = buffer.readUInt32LE(off + 20);
    const largoNombre = buffer.readUInt16LE(off + 28);
    const largoExtra = buffer.readUInt16LE(off + 30);
    const largoComentario = buffer.readUInt16LE(off + 32);
    const offsetLocal = buffer.readUInt32LE(off + 42);
    const nombre = buffer.toString("utf8", off + 46, off + 46 + largoNombre);

    salida.set(nombre, () => {
      const nLocal = buffer.readUInt16LE(offsetLocal + 26);
      const eLocal = buffer.readUInt16LE(offsetLocal + 28);
      const inicio = offsetLocal + 30 + nLocal + eLocal;
      const datos = buffer.subarray(inicio, inicio + comprimido);
      if (metodo === 0) return datos;
      if (metodo === 8) return zlib.inflateRawSync(datos);
      throw new Error(`compresión ZIP no soportada (${metodo}) en ${nombre}`);
    });

    off += 46 + largoNombre + largoExtra + largoComentario;
  }
  return salida;
}

/**
 * Comprueba que el APK es el de la versión esperada y que el payload web está
 * dentro. Sin esto, un copia-pega del build anterior pasaría inadvertido.
 */
function revisarApk(ruta, version) {
  const buffer = fs.readFileSync(ruta);
  const zip = entradasZip(buffer);
  const leer = (n) => (zip.has(n) ? zip.get(n)() : null);

  const versionDentro = leer("assets/public/version.json");
  if (!versionDentro) throw new Error("el APK no contiene assets/public/version.json");
  const declarada = JSON.parse(versionDentro.toString("utf8")).version;
  if (declarada !== version) {
    throw new Error(`el APK contiene la versión ${declarada}, se esperaba ${version}`);
  }

  const appjs = leer("assets/public/app.js");
  const tts = leer("assets/public/js/tts.js");
  if (!appjs || !tts) throw new Error("el APK no contiene el frontend completo");

  let ficherosWeb = 0;
  for (const nombre of zip.keys()) if (nombre.startsWith("assets/public/")) ficherosWeb++;

  return {
    bytes: buffer.length,
    sha256: crypto.createHash("sha256").update(buffer).digest("hex").toUpperCase(),
    versionDentro: declarada,
    ficherosWeb
  };
}

/* ── Build ──────────────────────────────────────────────────────────────── */

function correr(comando, args, cwd, opciones) {
  const o = opciones || {};
  const r = spawnSync(comando, args, { cwd, encoding: "utf8", shell: !!o.shell });
  const salida = `${r.stdout || ""}${r.stderr || ""}`;
  // Gradle devuelve 1 en PowerShell aunque imprima BUILD SUCCESSFUL: para él se
  // mira la salida real y no el código de salida.
  const ok = o.exito ? o.exito(salida, r.status) : r.status === 0;
  if (!ok) {
    const cola = salida.trim().split(/\r?\n/).filter(Boolean).slice(-12).join("\n");
    throw new Error(`falló ${comando} ${args.join(" ")}\n${cola}`);
  }
  return salida;
}

function limpiarAnteriores(destino, actual) {
  const previos = fs.readdirSync(destino).filter((f) => /^BATS_v\d+\.\d+\.\d+_\d{6}\.apk$/.test(f) && f !== actual);
  for (const f of previos) {
    fs.unlinkSync(path.join(destino, f));
    console.log(`  borrado anterior: ${f}`);
  }
  return previos.length;
}

function main(argv) {
  const sinBuild = argv.includes("--sin-build");
  const limpiar = argv.includes("--limpiar");
  const { version, fecha } = leerVersion();
  const nombre = nombreApk(version, fecha);
  const destino = path.join(ROOT, nombre);

  console.log(`BATS ${version} (${fecha || "sin fecha"}) → ${nombre}`);

  if (!sinBuild) {
    console.log("  · sincronizando assets (raíz → www/ y android/…)");
    correr(process.execPath, [path.join(ROOT, "tools", "sync-assets.js")], ROOT);
    console.log("  · compilando APK debug");
    // `cmd.exe` no busca en el directorio actual si el entorno define
    // NoDefaultCurrentDirectoryInExePath=1 (lo hace Git Bash): hay que nombrar
    // el lanzador con ruta relativa explícita o el build falla con
    // «gradlew.bat no se reconoce».
    const gradle = process.platform === "win32"
      ? ["cmd.exe", ["/d", "/s", "/c", ".\\gradlew.bat assembleDebug"]]
      : ["./gradlew", ["assembleDebug"]];
    correr(gradle[0], gradle[1], path.join(ROOT, "android"), {
      exito: (salida) => /BUILD SUCCESSFUL/.test(salida)
    });
  } else if (!fs.existsSync(DEBUG_APK)) {
    throw new Error("no hay app-debug.apk compilado: ejecuta sin --sin-build");
  }

  fs.copyFileSync(DEBUG_APK, destino);
  const info = revisarApk(destino, version);

  if (limpiar) limpiarAnteriores(ROOT, nombre);

  console.log("");
  console.log(`  archivo : ${nombre}`);
  console.log(`  versión : ${info.versionDentro}`);
  console.log(`  tamaño  : ${info.bytes.toLocaleString("es-ES")} bytes`);
  console.log(`  sha256  : ${info.sha256}`);
  console.log(`  web     : ${info.ficherosWeb} ficheros en assets/public/`);
  return destino;
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`\nERROR: ${e.message}`);
    process.exit(1);
  }
}

module.exports = { fechaDDMMAA, nombreApk, leerVersion, revisarApk, entradasZip };
