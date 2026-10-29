/**
 * BATS Tarot — PRO — lectura por voz en Android (H-05)
 *
 * DEFECTO QUE CUBRE
 * -----------------
 * `vozLeer()` exigía que `speechSynthesis.getVoices()` contuviera una voz
 * española antes de hablar. En Android (Chrome y WebView) esa lista puede
 * devolver [] hasta que el motor TTS sintetiza la primera frase desde un gesto
 * del usuario. El resultado era un bloqueo mutuo: nunca se hablaba, nunca se
 * poblaban las voces, y la app mostraba el falso aviso
 * "No hay voz en español instalada en este dispositivo".
 *
 * Estos tests ejecutan el módulo REAL `js/tts.js` en un sandbox con un motor
 * TTS simulado y comprueban COMPORTAMIENTO (síntesis, idioma, timers) y no
 * texto fuente.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, resolve } from "path";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = readFileSync(resolve(RAIZ, "js", "tts.js"), "utf8");

/* ── Motor TTS simulado ─────────────────────────────────────────── */

function crearUtterance(texto) {
  return {
    text: texto,
    texto,
    lang: "",
    rate: 1,
    pitch: 1,
    voice: null,
    onstart: null,
    onend: null,
    onerror: null
  };
}

function crearSynth(opciones = {}) {
  const voices = opciones.voices || [];
  const autoStart = opciones.autoStart !== false;
  const synth = {
    _voices: voices,
    _spoken: [],
    speaking: false,
    pending: false,
    getVoices() { return synth._voices; },
    speak(u) {
      synth._spoken.push(u);
      if (autoStart) {
        synth.speaking = true;
        if (u.onstart) u.onstart();
      }
    },
    cancel() { synth.speaking = false; },
    pause() {},
    resume() {},
    addEventListener() {},
    onvoiceschanged: null
  };
  return synth;
}

/* ── DOM mínimo: solo la barra de voz ───────────────────────────── */

function crearElemento() {
  return {
    style: {},
    children: [],
    textContent: "",
    value: "",
    disabled: false,
    selectedIndex: 0,
    appendChild(n) { this.children.push(n); return n; }
  };
}

function crearBarra(dest) {
  const barra = {
    id: "voz-" + dest,
    attrs: { "data-dest": dest },
    getAttribute(n) { return this.attrs[n] || null; },
    querySelector(sel) {
      if (sel === ".voz-play") return barra.play;
      if (sel === ".voz-pause") return barra.pause;
      if (sel === ".voz-stop") return barra.stop;
      if (sel === ".voz-notice") return barra.notice;
      return null;
    }
  };
  barra.play = crearElemento();
  barra.pause = crearElemento();
  barra.stop = crearElemento();
  barra.notice = crearElemento();
  return barra;
}

let ventana;
let tts;
let synth;
let toasts;
let barras;
let almacen;

function montar(opciones = {}) {
  toasts = [];
  barras = [];
  almacen = new Map();
  synth = crearSynth(opciones);
  const documento = {
    querySelectorAll(sel) { return sel === ".voz-bar" ? barras : []; },
    querySelector() { return null; },
    createElement() { return crearElemento(); },
    createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
    body: { appendChild() {}, removeChild() {} }
  };

  ventana = { BATS: {}, _ult: null };
  if (opciones.sinSoporte) {
    delete ventana.speechSynthesis;
  } else if (opciones.sinSpeech) {
    /* WebView de Android: no hay Web Speech API. El puente nativo puede
     * existir o no; Capacitor indica que estamos dentro del APK. */
    if (opciones.capacitor) ventana.Capacitor = { getPlatform: () => "android" };
    if (opciones.puente) ventana.BATSNativeTTS = opciones.puente;
  } else {
    ventana.speechSynthesis = synth;
    /* `vozSoporte()` comprueba la existencia de ambos en `window`. */
    ventana.SpeechSynthesisUtterance = crearUtterance;
  }

  const sandbox = {
    document: documento,
    SpeechSynthesisUtterance: opciones.sinSoporte ? undefined : crearUtterance,
    lsGet: (k) => (almacen.has(k) ? almacen.get(k) : null),
    lsSet: (k, v) => almacen.set(k, String(v)),
    toast: (msg, err) => toasts.push({ msg, err: !!err }),
    _clear: (n) => { if (n) n.children = []; },
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    extensionVoz: () => "",
    calcQuinta: () => null,
    textoQuinta: () => "",
    parsearQuinta: () => ({}),
    txt: () => ""
  };

  new Function(
    "window", "document", "SpeechSynthesisUtterance",
    "lsGet", "lsSet", "toast", "_clear",
    "setTimeout", "clearTimeout", "setInterval", "clearInterval",
    "extensionVoz", "calcQuinta", "textoQuinta", "parsearQuinta", "txt",
    SRC
  ).call(
    ventana, ventana, sandbox.document, sandbox.SpeechSynthesisUtterance,
    sandbox.lsGet, sandbox.lsSet, sandbox.toast, sandbox._clear,
    sandbox.setTimeout, sandbox.clearTimeout, sandbox.setInterval, sandbox.clearInterval,
    sandbox.extensionVoz, sandbox.calcQuinta, sandbox.textoQuinta, sandbox.parsearQuinta, sandbox.txt
  );

  tts = ventana.BATS.tts;
  return tts;
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/* ══════════ El defecto: lista de voces vacía en Android ══════════ */

describe("Lista de voces vacía (Android) — la lectura debe intentarse igual", () => {
  it("vozLeer sintetiza aunque getVoices() devuelva []", () => {
    montar({ voices: [] });
    tts.VOZ.textos["r-diaria"] = "El Loco abre el camino.";

    tts.vozLeer("r-diaria");
    vi.advanceTimersByTime(100);

    expect(synth._spoken).toHaveLength(1);
    expect(synth._spoken[0].texto).toBe("El Loco abre el camino.");
  });

  it("pide la síntesis con idioma español cuando no hay voz listada", () => {
    montar({ voices: [] });
    tts.VOZ.textos["d"] = "Texto de prueba.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);

    expect(synth._spoken[0].lang).toBe("es-ES");
    expect(synth._spoken[0].voice).toBe(null);
  });

  it("no muestra el falso aviso de que no hay voz en español", () => {
    montar({ voices: [] });
    tts.VOZ.textos["d"] = "Texto de prueba.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);

    const falso = toasts.filter((t) => /no hay voz en español/i.test(t.msg));
    expect(falso).toHaveLength(0);
  });

  it("la barra de lectura queda habilitada sin voces listadas", () => {
    montar({ voices: [] });
    const barra = crearBarra("d");
    barras.push(barra);
    tts.VOZ.cargado = true;

    tts.vozActualizarBarras();

    expect(barra.play.disabled).toBe(false);
    expect(barra.play.textContent).toBe("▶ Escuchar");
    expect(barra.notice.style.display).toBe("none");
  });

  it("el selector sin voces informa 'Voz del sistema' en lugar de bloquear", () => {
    montar({ voices: [] });
    const select = crearElemento();

    tts.vozPoblarSelect(select);

    expect(select.disabled).toBe(true);
    expect(select.children[0].textContent).toBe("Voz del sistema");
    expect(select.children[0].value).toBe("");
  });

  it("no sintetiza si no hay texto que leer", () => {
    montar({ voices: [] });

    tts.vozLeer("destino-sin-texto");
    vi.advanceTimersByTime(100);

    expect(synth._spoken).toHaveLength(0);
    expect(toasts.some((t) => /no hay texto/i.test(t.msg))).toBe(true);
  });
});

/* ══════════ Camino normal: sí hay voz española ══════════ */

describe("Con voz española disponible", () => {
  it("usa la voz del dispositivo y su idioma", () => {
    const voz = { name: "Google español", lang: "es-ES", voiceURI: "es-es-x" };
    montar({ voices: [voz] });
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);

    expect(synth._spoken[0].voice).toBe(voz);
    expect(synth._spoken[0].lang).toBe("es-ES");
  });

  it("respeta la velocidad guardada", () => {
    montar({ voices: [] });
    almacen.set("bats-voz-tasa", "1.25");
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);

    expect(synth._spoken[0].rate).toBe(1.25);
  });
});

/* ══════════ Arranque seguro: ni barra mintiendo ni speak huérfano ══════════ */

describe("Arranque de la síntesis", () => {
  it("dos clics rápidos no duplican la síntesis", () => {
    montar({ voices: [] });
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    tts.vozLeer("d");
    vi.advanceTimersByTime(100);

    expect(synth._spoken).toHaveLength(1);
  });

  it("si el motor nunca arranca, la barra deja de decir 'Leyendo…' y avisa", () => {
    montar({ voices: [], autoStart: false });
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);
    expect(tts.VOZ.estado).toBe("hablando");

    vi.advanceTimersByTime(6000);

    expect(tts.VOZ.estado).toBe("idle");
    expect(toasts.some((t) => /no respondió/i.test(t.msg))).toBe(true);
  });

  it("no corta la lectura si el motor se declara sonando sin emitir 'start'", () => {
    montar({ voices: [], autoStart: false });
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);
    /* El motor simulado no emite "start" pero se declara sonando. */
    synth.speaking = true;

    vi.advanceTimersByTime(6000);

    expect(toasts.some((t) => /no respondió/i.test(t.msg))).toBe(false);
  });

  it("parar invalida un arranque pendiente", () => {
    montar({ voices: [] });
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    tts.vozParar();
    vi.advanceTimersByTime(100);

    expect(synth._spoken).toHaveLength(0);
    expect(tts.VOZ.estado).toBe("idle");
  });
});

/* ══════════ WebView de Android: puente nativo (TextToSpeech) ══════════ */

function crearPuente(opciones = {}) {
  const p = {
    dichos: [],
    paradas: 0,
    voz: null,
    _voces: opciones.voces || [],
    voces() { return JSON.stringify(p._voces); },
    disponible() { return true; },
    usarVoz(n) { p.voz = n; },
    hablar(t, lang, rate) {
      p.dichos.push({ texto: t, lang, rate });
    },
    parar() { p.paradas++; },
    terminar() { if (ventana.BATS_TTS_NATIVO_EVENTO) ventana.BATS_TTS_NATIVO_EVENTO("end"); },
    fallar() { if (ventana.BATS_TTS_NATIVO_EVENTO) ventana.BATS_TTS_NATIVO_EVENTO("error"); }
  };
  return p;
}

describe("WebView de Android con puente nativo", () => {
  it("se declara soporte aunque no exista la Web Speech API", () => {
    montar({ sinSpeech: true, capacitor: true, puente: crearPuente() });

    expect("speechSynthesis" in ventana).toBe(true);
    expect(tts.vozSoporte()).toBe(true);
  });

  it("vozLeer habla por el motor nativo con idioma español", () => {
    const puente = crearPuente();
    montar({ sinSpeech: true, capacitor: true, puente });
    tts.VOZ.textos["d"] = "El Loco abre el camino.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);

    expect(puente.dichos).toHaveLength(1);
    expect(puente.dichos[0].texto).toBe("El Loco abre el camino.");
    expect(puente.dichos[0].lang).toBe("es-ES");
    expect(puente.dichos[0].rate).toBe(1);
  });

  it("respeta la velocidad guardada en el motor nativo", () => {
    const puente = crearPuente();
    montar({ sinSpeech: true, capacitor: true, puente });
    almacen.set("bats-voz-tasa", "1.25");
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);

    expect(puente.dichos[0].rate).toBe(1.25);
  });

  it("el fin de cada fragmento encadena el siguiente y cierra la lectura", () => {
    const puente = crearPuente();
    montar({ sinSpeech: true, capacitor: true, puente });
    tts.VOZ.textos["d"] = "Uno. Dos.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);
    const fragmentos = puente.dichos.length;
    expect(fragmentos).toBeGreaterThan(0);

    // El motor nativo termina cada fragmento por evento.
    for (let i = 0; i < fragmentos + 1; i++) puente.terminar();
    vi.advanceTimersByTime(200);

    expect(tts.VOZ.estado).toBe("idle");
  });

  it("un error del motor nativo cierra la lectura sin dejarla colgada", () => {
    const puente = crearPuente();
    montar({ sinSpeech: true, capacitor: true, puente });
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);
    puente.fallar();
    vi.advanceTimersByTime(50);

    expect(tts.VOZ.estado).toBe("idle");
  });

  it("parar detiene también el motor nativo", () => {
    const puente = crearPuente();
    montar({ sinSpeech: true, capacitor: true, puente });
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);
    tts.vozParar();

    expect(puente.paradas).toBeGreaterThan(0);
    expect(tts.VOZ.estado).toBe("idle");
  });

  it("las voces del sistema alimentan el selector y se aplican al motor", () => {
    const puente = crearPuente({
      voces: [
        { name: "es-ES-language", lang: "es-ES", voiceURI: "es-ES-language" },
        { name: "es-MX-language", lang: "es-MX", voiceURI: "es-MX-language" }
      ]
    });
    montar({ sinSpeech: true, capacitor: true, puente });
    const select = crearElemento();

    tts.vozPoblarSelect(select);

    expect(select.disabled).toBe(false);
    expect(select.children.map((c) => c.textContent).join(" ")).toContain("es-ES-language");
    expect(select.children.map((c) => c.value)).toContain("es-ES-language");
  });

  it("el calentamiento del motor no manda texto al puente", () => {
    const puente = crearPuente();
    montar({ sinSpeech: true, capacitor: true, puente });

    tts.vozCargar();
    vi.advanceTimersByTime(200);

    expect(puente.dichos).toHaveLength(0);
  });

  it("sin Capacitor ni puente no se inventa soporte", () => {
    montar({ sinSpeech: true });

    expect(tts.vozSoporte()).toBe(false);
  });

  it("si el puente aparece después, la lectura pendiente arranca sola", () => {
    montar({ sinSpeech: true, capacitor: true });
    tts.VOZ.textos["d"] = "Texto.";

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);
    expect(tts.VOZ.estado).toBe("hablando");

    const puente = crearPuente();
    ventana.BATSNativeTTS = puente;
    vi.advanceTimersByTime(300);

    expect(puente.dichos).toHaveLength(1);
    expect(puente.dichos[0].texto).toBe("Texto.");
  });
});

/* ══════════ Sin Web Speech API ══════════ */


describe("Dispositivo sin Web Speech API", () => {
  it("vozLeer avisa y no intenta sintetizar", () => {
    montar({ sinSoporte: true });

    tts.vozLeer("d");
    vi.advanceTimersByTime(100);

    expect(toasts.some((t) => /no soporta lectura por voz/i.test(t.msg))).toBe(true);
  });

  it("la barra se deshabilita con el motivo correcto", () => {
    montar({ sinSoporte: true });
    const barra = crearBarra("d");
    barras.push(barra);

    tts.vozActualizarBarras();

    expect(barra.play.disabled).toBe(true);
    expect(barra.notice.textContent).toMatch(/no soporta lectura por voz/i);
  });
});
