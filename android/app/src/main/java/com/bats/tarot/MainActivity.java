package com.bats.tarot;

import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;
import java.util.UUID;

/**
 * BATS Tarot — puente de voz nativo.
 *
 * MOTIVO
 * ------
 * El WebView de Android no implementa la Web Speech API: `speechSynthesis` y
 * `SpeechSynthesisUtterance` no existen, así que la lectura en voz alta del
 * APK nunca pudo funcionar. Aquí se expone `BATSNativeTTS` sobre
 * android.speech.tts.TextToSpeech, que usa las MISMAS voces del sistema que
 * el resto de aplicaciones del móvil.
 *
 * `js/tts.js` instala un adaptador con la forma de la Web Speech API cuando
 * detecta este puente, de modo que el resto de la lógica (troceado,
 * velocidad, pausa, vigilante de arranque) no cambia.
 *
 * CONTRATO (lo consume js/tts.js)
 * ------------------------------
 *   disponible()            -> boolean
 *   voces()                 -> JSON [{"name","lang","voiceURI"}] de voces es-*
 *   usarVoz(nombre)         -> selecciona una voz de esa lista
 *   hablar(texto, lang, rate)
 *   parar()
 *   y los eventos window.BATS_TTS_NATIVO_EVENTO('end' | 'error')
 */
public class MainActivity extends BridgeActivity {

    private TextToSpeech tts;
    private volatile boolean listo = false;
    private String pendienteTexto = null;
    private String pendienteLang = "es-ES";
    private float pendienteRate = 1f;
    private float tasa = 1f;
    private String vozNombre = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        tts = new TextToSpeech(getApplicationContext(), new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(int status) {
                listo = (status == TextToSpeech.SUCCESS);
                if (!listo) return;
                try {
                    tts.setLanguage(Locale.forLanguageTag(pendienteLang));
                    tts.setSpeechRate(tasa);
                    if (vozNombre != null) aplicarVoz(vozNombre);
                    tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                            // El arranque lo confirma js/tts.js al invocar hablar().
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            emitir("end");
                        }

                        @Override
                        public void onError(String utteranceId) {
                            emitir("error");
                        }

                        @Override
                        public void onError(String utteranceId, int errorCode) {
                            emitir("error");
                        }

                        @Override
                        public void onStop(String utteranceId, boolean interrupted) {
                            // Una parada deliberada no debe avanzar la lectura.
                        }
                    });
                } catch (Exception e) {
                    listo = false;
                    return;
                }
                if (pendienteTexto != null) {
                    String texto = pendienteTexto;
                    String lang = pendienteLang;
                    float rate = pendienteRate;
                    pendienteTexto = null;
                    hablarAhora(texto, lang, rate);
                }
            }
        });

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new Puente(), "BATSNativeTTS");
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        // Refuerzo: si el WebView se recreó, el objeto vuelve a inyectarse.
        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            webView.addJavascriptInterface(new Puente(), "BATSNativeTTS");
        }
    }

    private void aplicarVoz(String nombre) {
        if (tts == null || nombre == null) return;
        try {
            for (Voice v : tts.getVoices()) {
                if (nombre.equals(v.getName())) {
                    tts.setVoice(v);
                    return;
                }
            }
        } catch (Exception ignored) {
            // El motor puede no exponer la lista: se queda la voz por idioma.
        }
    }

    private float normalizarTasa(float rate) {
        if (Float.isNaN(rate) || rate <= 0f) return 1f;
        return Math.max(0.5f, Math.min(2f, rate));
    }

    private void hablarAhora(String texto, String lang, float rate) {
        tasa = rate;
        if (!listo || tts == null) {
            pendienteTexto = texto;
            pendienteLang = lang;
            pendienteRate = rate;
            return;
        }
        try {
            tts.setSpeechRate(rate);
            tts.setLanguage(Locale.forLanguageTag(lang));
            tts.speak(texto, TextToSpeech.QUEUE_FLUSH, null, UUID.randomUUID().toString());
        } catch (Exception e) {
            emitir("error");
        }
    }

    private void emitir(final String tipo) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                WebView webView = getBridge() != null ? getBridge().getWebView() : null;
                if (webView == null) return;
                webView.evaluateJavascript(
                    "window.BATS_TTS_NATIVO_EVENTO && window.BATS_TTS_NATIVO_EVENTO('" + tipo + "')",
                    null
                );
            }
        });
    }

    /** Lo que ve js/tts.js como `window.BATSNativeTTS`. */
    public class Puente {

        @JavascriptInterface
        public boolean disponible() {
            return listo;
        }

        @JavascriptInterface
        public String voces() {
            JSONArray arr = new JSONArray();
            if (tts == null) return arr.toString();
            try {
                for (Voice v : tts.getVoices()) {
                    Locale l = v.getLocale();
                    if (l == null) continue;
                    if (!"es".equals(l.getLanguage())) continue;
                    JSONObject o = new JSONObject();
                    o.put("name", v.getName());
                    o.put("lang", l.toLanguageTag());
                    o.put("voiceURI", v.getName());
                    arr.put(o);
                }
            } catch (Exception ignored) {
                // Sin lista: js/tts.js seguirá pidiendo la síntesis con lang.
            }
            return arr.toString();
        }

        @JavascriptInterface
        public void usarVoz(final String nombre) {
            vozNombre = nombre;
            runOnUiThread(new Runnable() {
                @Override
                public void run() { aplicarVoz(nombre); }
            });
        }

        @JavascriptInterface
        public void hablar(String texto, String lang, float rate) {
            final String t = texto == null ? "" : texto;
            final String l = (lang == null || lang.isEmpty()) ? "es-ES" : lang;
            final float r = normalizarTasa(rate);
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    hablarAhora(t, l, r);
                }
            });
        }

        @JavascriptInterface
        public void parar() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (tts != null) {
                        try { tts.stop(); } catch (Exception ignored) {}
                    }
                }
            });
        }
    }

    @Override
    public void onDestroy() {
        if (tts != null) {
            try {
                tts.stop();
                tts.shutdown();
            } catch (Exception ignored) {}
            tts = null;
        }
        super.onDestroy();
    }
}
