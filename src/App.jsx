import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "react-oidc-context";
import LoginScreen from "./LoginScreen.jsx";

const API_URL = import.meta.env.VITE_API_URL || "";
const COGNITO_AUTH_DOMAIN = import.meta.env.VITE_COGNITO_AUTH_DOMAIN || "";
const CLIENT_ID = import.meta.env.VITE_COGNITO_CLIENT_ID || "";
const LOGOUT_URI = import.meta.env.VITE_COGNITO_LOGOUT_URI || "";


function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function renderAnswerHTML(answer) {
  if (!answer || typeof answer !== "string") return "";
  const cites = [];
  let work = answer.replace(/\[(.+?)\]/g, (_m, g1) => {
    const idx =
      cites.push(
        `<sup class="px-1 text-xs bg-gray-100 rounded">${escapeHtml(g1)}</sup>`
      ) - 1;
    return `__CITE_${idx}__`;
  });

  const imgPlaceholders = [];
  work = work.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_m, alt, url) => {
    try {
      const u = new URL(url.trim());
      if (u.protocol !== "https:") return "";
      const safeAlt = escapeHtml(alt || "Imagen");
      const html = `<img src="${u.toString()}" alt="${safeAlt}" loading="lazy" decoding="async" referrerpolicy="no-referrer" crossorigin="anonymous" class="my-2 rounded-xl max-w-full h-auto border" />`;
      const idx = imgPlaceholders.push(html) - 1;
      return `__IMG_${idx}__`;
    } catch {
      return "";
    }
  });

  const linkPlaceholders = [];
  work = work.replace(
    /https:\/\/[^\s<>"'()]+[^\s<>"'().,;!?]/g,
    (m) => {
      try {
        const u = new URL(m);
        if (u.protocol !== "https:") return m;
        const html = `<a href="${u.toString()}" target="_blank" rel="noopener noreferrer nofollow" class="text-metro-red hover:underline">link</a>`;
        const idx = linkPlaceholders.push(html) - 1;
        return `__LINK_${idx}__`;
      } catch {
        return m;
      }
    }
  );

  const safe = escapeHtml(work);

  let hardened = safe
    .replace(/__CITE_(\d+)__/g, (_m, i) => cites[Number(i)])
    .replace(/__IMG_(\d+)__/g, (_m, i) => imgPlaceholders[Number(i)])
    .replace(/__LINK_(\d+)__/g, (_m, i) => linkPlaceholders[Number(i)]);

  hardened = hardened.replace(/(\son\w+\s*=)/gi, " ");

  const lines = hardened.split(/\r?\n/);
  const out = [];
  let list = null;
  const flushList = () => {
    if (list && list.length)
      out.push(`<ul class="list-disc pl-6 my-2">${list.join("")}</ul>`);
    list = null;
  };

  for (let raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushList();
      continue;
    }
    if (/^[-•]\s+/.test(line)) {
      if (!list) list = [];
      const item = line.replace(/^[-•]\s+/, "");
      list.push(`<li>${item}</li>`);
    } else {
      flushList();
      out.push(`<p class="my-2">${line}</p>`);
    }
  }
  flushList();

  return out.join("");
}


function Metric({ label, value }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="text-[11px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className="text-sm font-medium">{value ?? "–"}</div>
    </div>
  );
}

function parseGatewayResponse(obj) {
  if (obj && (obj.answer || obj.citations || obj.sources)) return obj;
  if (obj && typeof obj.body === "string") {
    try {
      return JSON.parse(obj.body);
    } catch {
      return { error: "Malformed body from gateway", raw: obj.body };
    }
  }
  return obj;
}

export default function App() {
  const auth = useAuth();

  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [resp, setResp] = useState(null);
  const [showRaw, setShowRaw] = useState(false);
  const qRef = useRef(null);

  useEffect(() => {
    try {
      if (!API_URL) throw new Error("Falta VITE_API_URL en el .env");
      const u = new URL(API_URL);
      if (u.protocol !== "https:") throw new Error("VITE_API_URL debe ser HTTPS");
    } catch (e) {
      setError(e.message || "VITE_API_URL inválida");
    }
  }, []);

  const signOutRedirect = () => {
    if (!COGNITO_AUTH_DOMAIN || !CLIENT_ID || !LOGOUT_URI) {
      return auth.removeUser();
    }
    try {
      const d = new URL(COGNITO_AUTH_DOMAIN);
      if (d.protocol !== "https:") throw new Error("Dominio logout no https");
      const r = new URL(LOGOUT_URI);
      if (r.origin !== window.location.origin) {
        throw new Error("logout_uri no coincide con el origen de la app");
      }
    } catch (e) {
      console.error(e);
      return auth.removeUser();
    }
    const url = `${COGNITO_AUTH_DOMAIN}/logout?client_id=${encodeURIComponent(
      CLIENT_ID
    )}&logout_uri=${encodeURIComponent(LOGOUT_URI)}`;
    auth.removeUser().finally(() => {
      window.location.href = url;
    });
  };

  async function ask() {
    setError(null);
    setResp(null);

    const q = question.trim();
    if (!q) {
      setError("Escribe una pregunta.");
      qRef.current?.focus();
      return;
    }
    if (!API_URL) {
      setError("Falta VITE_API_URL en el .env");
      return;
    }
    try {
      const u = new URL(API_URL);
      if (u.protocol !== "https:") throw new Error("VITE_API_URL debe ser HTTPS");
    } catch (e) {
      setError(e.message || "VITE_API_URL inválida");
      return;
    }

    setLoading(true);
    try {
      const bearer = auth.user?.access_token;
      if (!bearer) throw new Error("No hay token de usuario. Inicia sesión nuevamente.");

      const res = await fetch(API_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${bearer}` },
        body: JSON.stringify({ question: q }),
      });

      const data = await res.json().catch(async () => {
        const t = await res.text();
        try {
          return JSON.parse(t);
        } catch {
          return { raw: t };
        }
      });

      if (!res.ok) {
        setError(data?.error || `Error ${res.status}`);
      }

      const parsed = parseGatewayResponse(data);
      if (parsed?.error) setError(parsed.error);
      setResp(parsed);
    } catch (e) {
      const msg = e?.message?.includes("Failed to fetch")
        ? "No se pudo contactar el API"
        : e?.message || "Error de red";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  function prettyScore(s) {
    return s === undefined || s === null ? "–" : Number(s).toFixed(3);
  }

  const htmlAnswer = useMemo(() => renderAnswerHTML(resp?.answer), [resp]);

  const exampleQs = [
    "Permiso por cambio de domicilio",
    "¿Cómo agrego una carga familiar?",
    "¿Cómo reservar recintos deportivos?",
  ];

  if (auth.isLoading) {
    return <div className="p-6">Cargando sesión…</div>;
  }
  if (auth.error) {
    return <div className="p-6 text-red-700">Error de autenticación: {auth.error.message}</div>;
  }
  if (!auth.isAuthenticated) {
    return <LoginScreen />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white text-slate-900">
      <header className="sticky top-0 z-10 border-b bg-white/80 backdrop-blur">
        <div className="mx-auto max-w-7xl px-6 py-3 flex items-center gap-3">
          <div className="h-9 w-9 rounded-2xl overflow-hidden">
            <img src="/bot.png" alt="Robot face" className="h-full w-full object-contain" />
          </div>
          <div className="font-semibold">BeneficIA</div>
          <div className="ml-auto flex items-center gap-3">
            <span className="text-sm text-slate-600">
              {auth.user?.profile?.email || "Usuario"}
            </span>
            <button
              onClick={signOutRedirect}
              className="rounded-full bg-metro-red text-white px-3 py-1.5 shadow hover:bg-red-800"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-6 grid gap-6">
        <section className="rounded-2xl border bg-white shadow-sm p-4 md:p-6">
          <h2 className="text-lg font-semibold mb-3">Haz una pregunta</h2>

          <div className="grid gap-3">
            <textarea
              ref={qRef}
              className="min-h[120px] w-full rounded-xl border px-3 py-2 bg-white text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-metro-red"
              placeholder="Escribe tu pregunta para el área de Beneficios…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === "Enter") ask();
              }}
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={ask}
                disabled={loading}
                className="rounded-xl bg-metro-red text-white px-4 py-2 font-medium shadow hover:bg-red-800 disabled:opacity-60"
              >
                {loading ? "Consultando…" : "Preguntar"}
              </button>
              <div className="text-xs text-slate-500">Ctrl/⌘ + Enter para enviar</div>
            </div>

            <div className="flex flex-wrap gap-2 text-sm">
              {exampleQs.map((q) => (
                <button
                  key={q}
                  onClick={() => setQuestion(q)}
                  className="rounded-full border border-metro-red px-3 py-1 bg-white text-metro-red hover:bg-metro-red hover:text-white transition"
                >
                  {q}
                </button>
              ))}
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 text-red-700 px-3 py-2 text-sm">
                {error}
              </div>
            )}
          </div>
        </section>

        {resp && (
          <section className="rounded-2xl border bg-white shadow-sm p-4 md:p-6 grid gap-6">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-semibold">Respuesta</h2>
              {resp.cached && (
                <span className="rounded-full bg-emerald-100 text-emerald-700 text-xs px-2 py-1">
                  desde caché
                </span>
              )}
              {resp.meta?.weak_context && (
                <span className="rounded-full bg-amber-100 text-amber-800 text-xs px-2 py-1">
                  evidencia débil
                </span>
              )}
              {typeof resp.meta?.top_score === "number" && (
                <span className="ml-auto text-xs text-slate-500">
                  score↑ {prettyScore(resp.meta.top_score)}
                </span>
              )}
            </div>

            <article
              className="prose prose-sm max-w-none"
              dangerouslySetInnerHTML={{ __html: htmlAnswer }}
            />

            <div className="grid md:grid-cols-2 gap-4">
              <div className="rounded-xl border p-4">
                <div className="font-medium mb-2">Fuentes</div>
                {(!resp.sources || resp.sources.length === 0) && (
                  <div className="text-sm text-slate-500">Sin fuentes adjuntas.</div>
                )}
                <ul className="space-y-2">
                  {resp.sources?.map((s) => (
                    <li key={s.id} className="text-sm">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-xs font-mono">
                          {s.id}
                        </span>
                        <span className="text-slate-700">{s.title}</span>
                        {s.page ? (
                          <span className="text-xs text-slate-500">pág. {s.page}</span>
                        ) : null}
                        <span className="ml-auto text-[11px] text-slate-500">
                          score {prettyScore(s.score)}
                        </span>
                      </div>

                      {(() => {
                        if (!s?.uri) return null;
                        try {
                          const u = new URL(s.uri);
                          if (u.protocol !== "https:") return null;
                          return (
                            <div>
                              <a
                                href={u.toString()}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                title={u.toString()}
                                className="text-metro-red hover:underline"
                              >
                                link
                              </a>
                            </div>
                          );
                        } catch {
                          return null;
                        }
                      })()}


                      {s.section && (
                        <div className="text-[12px] text-slate-600">{s.section}</div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-xl border p-4 grid gap-2">
                <div className="font-medium mb-2">Métricas</div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <Metric label="Tokens input" value={resp.tokens?.input} />
                  <Metric label="Tokens output" value={resp.tokens?.output} />
                  <Metric label="Tokens totales" value={resp.tokens?.total} />
                  <Metric
                    label="Tokens embed (pregunta)"
                    value={resp.tokens?.embed_input ?? "–"}
                  />
                </div>
              </div>
            </div>

            <div>
              <button
                className="text-xs text-slate-600 hover:text-slate-900 underline"
                onClick={() => setShowRaw((v) => !v)}
              >
                {showRaw ? "Ocultar JSON" : "Ver JSON bruto"}
              </button>
              {showRaw && (
                <pre className="mt-2 max-h-80 overflow-auto rounded-xl bg-slate-900 text-slate-100 p-3 text-xs">
                  {JSON.stringify(resp, null, 2)}
                </pre>
              )}
            </div>
          </section>
        )}

        <footer className="py-8 text-center text-xs text-slate-500">
          Chatbot Piloto · Metro de Santiago · Beneficios · {new Date().getFullYear()}
        </footer>
      </main>
    </div>
  );
}
