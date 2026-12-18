# BATS Tarot — Contexto del proyecto

## Descripción
Business Ashram Tarot System - App de tarot PWA + Android APK.
Tiradas: Cruz Diaria, Relación, BATS Laboral, Personalizada, El Aprendizaje,
La Oportunidad, El Arcano Visitante, Asesor de Tirada.
78 cartas con significados BATS en español + sistema de Comodín con extensión.

## Stack
- HTML5 + CSS3 + JS vanilla (sin frameworks)
- PWA: manifest.json + service-worker.js
- Android: Capacitor 8.x (proyecto en android/)
- Hosting: GitHub Pages

## Versión actual
- **v1.15.0** (2026-12-18)
- APK: `BATS_v1.14.0_161226.apk` (~13,5 MB debug). El nombre lleva SIEMPRE
  versión y fecha (`BATS_v<versión>_<DDMMAA>.apk`); se genera con `npm run apk`.
  El APK no se versiona en git.

## Estructura
- `index.html` — entrada principal (HTML semántico)
- `style.css` — estilos con animaciones
- `app.js` — lógica de la app (renderizado DOM, seguridad XSS blindada,
  eventos por delegación sin manejadores en línea)
- `js/` — módulos de apoyo (state, deck, numerology, tts, admin, export-share, render-cards, ai-pipeline, clienteHttp, diagnosticoRed, crypto-util, deck-utils)
- `ai.js` — integración con proveedores IA (OpenAI, Groq, NVIDIA, etc.)
- `worker/` — Cloudflare Worker (proxy IA/TTS, panel admin, KV CONFIG)
- `tools/` — scripts de versión (`version.js`), paridad (`sync-assets.js`) y APK (`apk.js`)
- `tests/` — suite vitest (21 ficheros)
- `docs/CLAVES_IA_Y_TTS.md` — flujo de claves IA por Worker y TTS de Google
- `datos_bats.js` — significados de las 78 cartas
- `quintaesencia_bats.js` — textos de quintaesencia
- `manifest.json` — config PWA
- `service-worker.js` — caché stale-while-revalidate
- `offline.html` — fallback sin conexión
- `version.json` — versión y fecha actual
- `android/` — proyecto Android nativo (Capacitor)
- `www/` — assets sincronizados para el APK
- `cartas/` — 78 imágenes JPG de cartas

## Datos del usuario (solo navegador)
- `bats-hist` — lecturas guardadas (máximo 100). Cada lectura nueva lleva un
  `id` (`h-...`); las antiguas sin `id` se identifican por huella para no
  duplicarse al importar.
- `bats-tiradas-personalizadas` — tiradas personalizadas guardadas (máximo
  100, normalizadas al leer/guardar/importar).
- Paquete JSON (Exportar/Importar en Historial):
  `{format:"bats-paquete", version:2, fecha, historial:[], tiradasPersonalizadas:[]}`.
  La importación acepta también el formato antiguo (array de lecturas),
  omite lecturas repetidas y actualiza tiradas guardadas por `id`.
- `bats-ultima-export` — fecha ISO de la última exportación. El Historial
  avisa si nunca se exportó o si pasaron 30 días.
- El Historial muestra un resumen de práctica: lecturas totales, últimas 30
  días, tiradas más frecuentes y cartas más repetidas.

## Seguridad (Hito 1 completado + CSP)
- `innerHTML` eliminado de 21 funciones → DOM API (`createElement`/`textContent`/`appendChild`)
- `escHTML()` aplicado en todas las rutas de datos de usuario (descargas, historial, búsquedas)
- `insertAdjacentHTML`: eliminado completamente
- Botones: sin `onclick` ni otros manejadores en línea en `index.html`.
  `app.js` usa delegación (`data-ir`, `data-accion`, `data-cambio`, `data-input`).
- `innerHTML` restante (4 usos): todos seguros (interpParaHTML con escHTML, helper _htmlToDom, novedades remoto)
- **CSP**: meta `Content-Security-Policy` en `index.html`:
  `script-src 'self'`, `style-src 'self' 'unsafe-inline'` (los estilos en
  línea se usan en toda la UI), `connect-src 'self' https: http://localhost:*
  http://127.0.0.1:*` (Worker y modo «Mi IA»), `object-src 'none'`,
  `base-uri 'self'`, `frame-src 'none'`. No añadir scripts en línea ni
  atributos `on*` en el HTML.

## Repositorio
- GitHub: sugusdeborbon-glitch/bats-tarot
- URL: https://sugusdeborbon-glitch.github.io/bats-tarot/
- Rama principal: master
- **CRÍTICO: GitHub Pages deploya desde la rama `dev`, NO `master`**
  - Siempre hacer `git checkout dev; git merge master --no-edit; git push origin dev` después de push a master
- Último tag: v1.14.0

## Comandos útiles
```bash
# Generar APK (sincroniza assets + compila + copia con nombre versionado)
npm run apk
#   → BATS_v<versión>_<DDMMAA>.apk  (p. ej. BATS_v1.14.0_161226.apk)
#   Verifica dentro del ZIP que assets/public/version.json coincide.
npm run apk -- --sin-build   # reutiliza el último app-debug.apk
npm run apk -- --limpiar     # borra los BATS_v*.apk anteriores
# El nombre NO es fijo a propósito: así dos builds nunca se confunden.
# NO volver a copiar el APK a mano como bats-tarot.apk.

# Sincronizar web → Android
npx cap sync

# Desplegar Worker PRO (SOLO desde este repositorio PRO)
cd worker && npx wrangler deploy

# Desplegar frontend (DEBE sincronizar dev para GitHub Pages)
# NUNCA `git add -A`: mete _backups/ (274 MB), ficheros personales y
# artefactos locales en el historial, y de ahi no se quitan.
# Añadir SIEMPRE fichero por fichero, revisando `git status` antes.
npm run verify                    # version:check + parity:check + vitest
git add <fichero1> <fichero2>     # explicitos, nunca -A
git commit -m "mensaje" && git push origin master
git checkout dev && git merge master --no-edit && git push origin dev
git checkout master

# Versionar
git tag -a v1.x.x -m "mensaje" && git push origin v1.x.x
```

## SEGURIDAD — DEPLOY
- **NUNCA ejecutar `wrangler deploy` desde el repositorio DEV (`bats-tarot-dev`)**
- Este repositorio despliega SOLO a `bats-tarot-ai` (Worker PRO)
- El repositorio DEV despliega SOLO a `bats-tarot-ai-dev` (Worker DEV)
- Si hay dudas, preguntar a Gus antes de deployar

## Próximas mejoras pendientes
- [x] Implementar Content Security Policy (CSP) en index.html
- [x] Rate-limit global/persistente para llamadas IA (en KV, por IP)
- [x] Documentar flujo de clave IA por worker y TTS por Google (`docs/CLAVES_IA_Y_TTS.md`)
- [x] Unificar documentación de prompts (solo existe `PROMPTS.md`; `PROMPTS_v1.1.md` ya no está)
