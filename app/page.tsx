"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

const CONFIG_PASSWORD = "4rb0sg";

const SECTION_IDS = ["misas", "retiros", "ces", "crt", "cumples", "recursos", "iniciativas"] as const;
type SectionId = (typeof SECTION_IDS)[number];
const SECTION_LABELS: Record<SectionId, string> = {
  misas: "Misas en el campus",
  retiros: "Retiros mensuales",
  ces: "Círculos de estudio y confesiones",
  crt: "Actividades del año",
  cumples: "Cumpleaños",
  recursos: "Recursos",
  iniciativas: "Iniciativas",
};

function isSectionId(s: string): s is SectionId {
  return (SECTION_IDS as readonly string[]).includes(s);
}

const DEFAULT_VISIBILITY: Record<SectionId, boolean> = {
  misas: true,
  retiros: true,
  ces: true,
  crt: true,
  cumples: true,
  recursos: true,
  iniciativas: true,
};

function normalizeSectionOrder(raw: unknown): SectionId[] {
  const seen = new Set<string>();
  const ordered: SectionId[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && isSectionId(item) && !seen.has(item)) {
        ordered.push(item);
        seen.add(item);
      }
    }
  }
  for (const id of SECTION_IDS) {
    if (!seen.has(id)) ordered.push(id);
  }
  return ordered;
}

function normalizeSectionVisibility(raw: unknown): Record<SectionId, boolean> {
  const next = { ...DEFAULT_VISIBILITY };
  if (!raw || typeof raw !== "object") return next;
  const obj = raw as Partial<Record<SectionId, boolean>>;
  for (const id of SECTION_IDS) {
    if (typeof obj[id] === "boolean") next[id] = obj[id] as boolean;
  }
  return next;
}

type MisasPorDia = {
  fecha: string;
  diaLabel?: string;
  misas: { lugar: string; horarios: string[] }[];
};

type IniciativaItem = {
  titulo: string;
  frecuencia: string;
  lugar: string;
  fechaYHora: string;
  responsable: string;
  contactoHref: string;
};

type SheetData = {
  retirosProximos: { fecha: string; lugar: string }[];
  mesRetirosLabel: string | null;
  ces: Record<string, string>[];
  crtCv: Record<string, string>[];
  cumpleanosProximos: { nombre: string; fecha: string }[];
  visitCount?: number;
  otrasFechasLink?: string;
  misasCampus?: MisasPorDia[];
  recursos?: Record<string, string>[];
  iniciativas?: IniciativaItem[];
  sectionOrder?: SectionId[];
  sectionVisibility?: Record<SectionId, boolean>;
};

/** Fecha de hoy en GMT-3 (Argentina) para que "hoy" no cambie a las 21h por UTC. */
function getTodayGMT3(): string {
  return new Date().toLocaleDateString("sv-SE", { timeZone: "America/Argentina/Buenos_Aires" });
}

/** Centenario: 2 de octubre de 2028, medianoche en Argentina (GMT-3). */
const CENTENARIO_TARGET = new Date("2028-10-02T00:00:00-03:00");

function getCountdownToCentenario(now = new Date()): { days: number; hours: number; minutes: number } | null {
  const diff = CENTENARIO_TARGET.getTime() - now.getTime();
  if (diff <= 0) return null;
  const totalMinutes = Math.floor(diff / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;
  return { days, hours, minutes };
}

function formatDate(s: string): string {
  if (!s) return "";
  const d = new Date(s + "T12:00:00");
  if (isNaN(d.getTime())) return s;
  return d.toLocaleDateString("es-AR", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function getVal(obj: Record<string, string>, ...keys: string[]): string {
  const norm = (k: string) => k?.toLowerCase().replace(/\s+/g, "_").replace(/ó/g, "o") ?? "";
  for (const k of keys) {
    const v = obj[norm(k)] ?? obj[k ?? ""];
    if (v) return v;
  }
  return "";
}

/** Convierte enlace de Google Drive (file/d/ID/view) a URL de miniatura para usar en <img>. */
function imageUrlForRecurso(url: string): string {
  if (!url?.trim()) return "";
  const m = url.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (m) return `https://drive.google.com/thumbnail?id=${m[1]}`;
  return url;
}

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

function parseDateStr(s: string): { day: number; month: number; monthName: string } | null {
  if (!s?.trim()) return null;
  const str = String(s).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-").map(Number);
    return { day: d, month: m - 1, monthName: MESES[m - 1] ?? "" };
  }
  const num = Number(str);
  if (!isNaN(num) && num > 0 && num < 100000) {
    const d = new Date((num - 25569) * 86400 * 1000);
    if (isNaN(d.getTime())) return null;
    return { day: d.getDate(), month: d.getMonth(), monthName: MESES[d.getMonth()] ?? "" };
  }
  const parts = str.split(/[\/\-\.]/).map((p) => parseInt(p.trim(), 10));
  if (parts.length >= 2) {
    let d: number, m: number;
    if (parts[0] > 31) {
      m = parts[1] - 1;
      d = parts[2] ?? 1;
    } else {
      d = parts[0];
      m = (parts[1] ?? 1) - 1;
    }
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31)
      return { day: d, month: m, monthName: MESES[m] ?? "" };
  }
  return null;
}

function formatDateRange(empieza: string, termina: string): string {
  const ini = parseDateStr(empieza);
  const fin = parseDateStr(termina);
  if (!ini) return termina ? `Fechas: ${termina}` : "—";
  if (!fin) return `Fechas: ${ini.day} de ${ini.monthName}`;
  if (ini.month === fin.month)
    return `Fechas: ${ini.day} al ${fin.day} de ${ini.monthName}`;
  return `Fechas: ${ini.day} de ${ini.monthName} al ${fin.day} de ${fin.monthName}`;
}

/** Una línea: título en negrita, luego frecuencia · lugar · fecha/hora; el responsable enlaza al WhatsApp del campo Contacto. */
function IniciativaLine({ item }: { item: IniciativaItem }) {
  const { titulo, frecuencia, lugar, fechaYHora, responsable, contactoHref } = item;
  const middle = [frecuencia, lugar, fechaYHora].filter(Boolean);
  const hasHead = Boolean(titulo || middle.length > 0);
  return (
    <p className="text-base leading-relaxed text-slate-200">
      {titulo ? <strong className="font-bold text-white">{titulo}</strong> : null}
      {middle.length > 0 ? (
        <>
          {titulo ? " - " : ""}
          {middle.join(" - ")}
        </>
      ) : null}
      {responsable ? (
        <>
          {hasHead ? ". " : ""}
          {contactoHref ? (
            <a
              href={contactoHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-green-300 underline decoration-green-500/40 underline-offset-2 hover:text-green-200"
            >
              {responsable}
            </a>
          ) : (
            <span className="text-white">{responsable}</span>
          )}
        </>
      ) : null}
    </p>
  );
}

function loadData(): Promise<SheetData> {
  return fetch("/api/sheets", { cache: "no-store" })
    .then((r) => {
      if (!r.ok) throw new Error("Error al cargar datos");
      return r.json();
    });
}

export default function Home() {
  const [data, setData] = useState<SheetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [configOpen, setConfigOpen] = useState(false);
  const [configUnlocked, setConfigUnlocked] = useState(false);
  const [configPassword, setConfigPassword] = useState("");
  const [configError, setConfigError] = useState("");
  const [openSections, setOpenSections] = useState({
    misas: false,
    retiros: false,
    ces: false,
    crt: false,
    cumples: false,
    recursos: false,
    iniciativas: false,
  });
  const [sectionVisibility, setSectionVisibility] = useState<Record<SectionId, boolean>>({
    misas: true,
    retiros: true,
    ces: true,
    crt: true,
    cumples: true,
    recursos: true,
    iniciativas: true,
  });
  const [sectionOrder, setSectionOrder] = useState<SectionId[]>(() => [...SECTION_IDS]);
  const [draggingSectionId, setDraggingSectionId] = useState<SectionId | null>(null);
  const [centenario, setCentenario] = useState<{ days: number; hours: number; minutes: number } | null>(null);
  const [adminPassword, setAdminPassword] = useState("");
  const [configSaveStatus, setConfigSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");

  useEffect(() => {
    const tick = () => setCentenario(getCountdownToCentenario());
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);

  const applySheetConfig = (sheet: SheetData) => {
    setSectionOrder(normalizeSectionOrder(sheet.sectionOrder));
    setSectionVisibility(normalizeSectionVisibility(sheet.sectionVisibility));
  };

  const saveGlobalConfig = async (order: SectionId[], visibility: Record<SectionId, boolean>) => {
    if (!adminPassword) return;
    setConfigSaveStatus("saving");
    try {
      const res = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          password: adminPassword,
          sectionOrder: order,
          sectionVisibility: visibility,
        }),
      });
      if (!res.ok) throw new Error("No se pudo guardar");
      const saved = (await res.json()) as {
        sectionOrder?: SectionId[];
        sectionVisibility?: Record<SectionId, boolean>;
      };
      setSectionOrder(normalizeSectionOrder(saved.sectionOrder ?? order));
      setSectionVisibility(normalizeSectionVisibility(saved.sectionVisibility ?? visibility));
      setConfigSaveStatus("saved");
    } catch {
      setConfigSaveStatus("error");
    }
  };

  const persistSectionOrder = (next: SectionId[]) => {
    setSectionOrder(next);
    void saveGlobalConfig(next, sectionVisibility);
  };

  const setSectionVisible = (id: SectionId, visible: boolean) => {
    const next = { ...sectionVisibility, [id]: visible };
    setSectionVisibility(next);
    void saveGlobalConfig(sectionOrder, next);
  };

  const refresh = () => {
    setLoading(true);
    setError(null);
    loadData()
      .then((sheet) => {
        setData(sheet);
        applySheetConfig(sheet);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    refresh();
  }, []);

  const toggleSection = (id: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleConfigSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError("");
    if (configPassword.trim() === CONFIG_PASSWORD) {
      setAdminPassword(configPassword.trim());
      setConfigUnlocked(true);
      setConfigPassword("");
      setConfigSaveStatus("idle");
    } else {
      setConfigError("Clave incorrecta");
    }
  };

  return (
    <main className="relative min-h-screen">
      {/* Botón Configuración */}
      <button
        type="button"
        onClick={() => {
          setConfigOpen(true);
          setConfigUnlocked(false);
          setConfigError("");
          setConfigPassword("");
          setAdminPassword("");
          setConfigSaveStatus("idle");
        }}
        className="fixed right-4 top-4 z-20 rounded-full bg-white/10 p-2.5 text-slate-300 transition hover:bg-white/20 hover:text-white"
        title="Configuración"
        aria-label="Configuración"
      >
        <svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      </button>

      {/* Modal Configuración */}
      {configOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/60 p-4" onClick={() => setConfigOpen(false)}>
          <div className="card-glass w-full max-w-md rounded-xl p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Configuración</h3>
              <button type="button" onClick={() => setConfigOpen(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            {!configUnlocked ? (
              <form onSubmit={handleConfigSubmit}>
                <label className="block text-sm text-slate-400">Clave de acceso</label>
                <input
                  type="password"
                  value={configPassword}
                  onChange={(e) => setConfigPassword(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-white/20 bg-white/10 px-3 py-2 text-white placeholder-slate-500 focus:border-green-500 focus:outline-none"
                  placeholder="Introduce la clave"
                  autoFocus
                />
                {configError && <p className="mt-2 text-sm text-red-400">{configError}</p>}
                <button type="submit" className="mt-4 w-full rounded-lg bg-green-600 py-2 font-medium text-white hover:bg-green-500">
                  Entrar
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <p className="text-slate-300">
                  <span className="text-slate-400">Ingresos a la página:</span>{" "}
                  <span className="text-xl font-semibold text-white">{data?.visitCount ?? 0}</span>
                </p>
                <div>
                  <p className="mb-2 text-sm text-slate-400">Orden y visibilidad</p>
                  <p className="mb-3 text-xs text-slate-500">
                    Arrastra el ícono ⋮⋮ para cambiar el orden en la página. El orden y la visibilidad se aplican para todos.
                  </p>
                  <ul className="space-y-2">
                    {sectionOrder.map((id) => (
                      <li
                        key={id}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const fromId = e.dataTransfer.getData("text/plain");
                          if (!fromId || !isSectionId(fromId) || fromId === id) return;
                          const fromIndex = sectionOrder.indexOf(fromId);
                          const toIndex = sectionOrder.indexOf(id);
                          if (fromIndex === -1 || toIndex === -1) return;
                          const next = [...sectionOrder];
                          next.splice(fromIndex, 1);
                          next.splice(toIndex, 0, fromId);
                          persistSectionOrder(next);
                        }}
                        className={`flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2 py-2 transition-opacity ${
                          draggingSectionId === id ? "opacity-50" : ""
                        }`}
                      >
                        <button
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData("text/plain", id);
                            e.dataTransfer.effectAllowed = "move";
                            setDraggingSectionId(id);
                          }}
                          onDragEnd={() => setDraggingSectionId(null)}
                          className="cursor-grab touch-none rounded p-1.5 text-slate-400 hover:bg-white/10 active:cursor-grabbing"
                          aria-label={`Arrastrar para reordenar: ${SECTION_LABELS[id]}`}
                          title="Arrastrar para ordenar"
                        >
                          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                            <circle cx="9" cy="6" r="1.5" />
                            <circle cx="15" cy="6" r="1.5" />
                            <circle cx="9" cy="12" r="1.5" />
                            <circle cx="15" cy="12" r="1.5" />
                            <circle cx="9" cy="18" r="1.5" />
                            <circle cx="15" cy="18" r="1.5" />
                          </svg>
                        </button>
                        <label className="min-w-0 flex-1 cursor-pointer text-sm text-white">
                          {SECTION_LABELS[id]}
                        </label>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={sectionVisibility[id]}
                          onClick={() => setSectionVisible(id, !sectionVisibility[id])}
                          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors ${
                            sectionVisibility[id] ? "bg-green-600" : "bg-slate-600"
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                              sectionVisibility[id] ? "translate-x-5" : "translate-x-0.5"
                            }`}
                          />
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    refresh();
                    setConfigOpen(false);
                  }}
                  className="w-full rounded-lg bg-green-600 py-2 font-medium text-white hover:bg-green-500"
                >
                  Actualizar datos (refresh)
                </button>
                {configSaveStatus === "saving" && (
                  <p className="text-xs text-slate-400">Guardando configuración para todos…</p>
                )}
                {configSaveStatus === "saved" && (
                  <p className="text-xs text-green-400">Configuración guardada para todos.</p>
                )}
                {configSaveStatus === "error" && (
                  <p className="text-xs text-red-400">
                    No se pudo guardar. Revisa que la cuenta de servicio tenga permiso de Editor.
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  Los datos se recargan desde la planilla cada vez que entras o usas este botón.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fondo con imagen (coloca arboleda.png en /public) */}
      <div className="fixed inset-0 -z-10">
        <div className="absolute inset-0 bg-slate-900" />
        <Image
          src="/arboleda.png"
          alt=""
          fill
          className="object-cover opacity-40"
          priority
          sizes="100vw"
          unoptimized
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = "none";
          }}
        />
        <div className="absolute inset-0 hero-backdrop" />
      </div>

      <div className="relative mx-auto max-w-4xl px-4 py-8 sm:py-12">
        <header className="mb-6 text-center">
          <h1 className="text-4xl font-bold tracking-tight text-white drop-shadow-lg sm:text-5xl">
            Arboleda
          </h1>
          {centenario && (
            <div className="mt-4 flex flex-col items-center">
              <p className="text-center text-sm font-semibold tracking-wide text-green-300">
                Camino al Centenario
              </p>
              <div className="mt-2 flex items-start justify-center gap-4 tabular-nums sm:gap-6">
                <div className="flex min-w-[2.75rem] flex-col items-center">
                  <span className="text-xl font-semibold leading-none text-white sm:text-2xl">
                    {centenario.days}
                  </span>
                  <span className="mt-1.5 text-xs tracking-wide text-slate-400">días</span>
                </div>
                <div className="flex min-w-[2.5rem] flex-col items-center">
                  <span className="text-xl font-semibold leading-none text-white sm:text-2xl">
                    {String(centenario.hours).padStart(2, "0")}
                  </span>
                  <span className="mt-1.5 text-xs tracking-wide text-slate-400">horas</span>
                </div>
                <div className="flex min-w-[2.5rem] flex-col items-center">
                  <span className="text-xl font-semibold leading-none text-white sm:text-2xl">
                    {String(centenario.minutes).padStart(2, "0")}
                  </span>
                  <span className="mt-1.5 text-xs tracking-wide text-slate-400">min</span>
                </div>
              </div>
            </div>
          )}
          <p className="mt-4 text-lg text-slate-300">Actividades y retiros</p>
        </header>

        {loading && (
          <div className="flex justify-center py-16">
            <div className="h-10 w-10 animate-spin rounded-full border-2 border-green-500 border-t-transparent" />
          </div>
        )}

        {error && (
          <div className="card-glass mb-6 rounded-xl p-6 text-center text-red-300">
            <p>{error}</p>
            <p className="mt-2 text-sm text-slate-400">
              Revisa GOOGLE_SERVICE_ACCOUNT_JSON y que la planilla esté compartida con el email de la cuenta de servicio.
            </p>
          </div>
        )}

        {!loading && data && (
          <div className="space-y-8">
            {sectionOrder.map((id) => {
              if (!sectionVisibility[id]) return null;
              switch (id) {
                case "misas":
                  return (
              <section
                key={id}
                className={`card-glass transition-all duration-200 ${
                  !openSections.misas ? "py-2 sm:py-2 px-6 sm:px-8" : "p-6 sm:p-8 sm:py-4"
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleSection("misas")}
                  className="mb-2 flex w-full items-center justify-between text-left"
                >
                  <h2 className="text-xl font-semibold text-green-400">
                    Misas en el campus
                  </h2>
                  <span
                    className={`transform text-slate-300 transition-transform ${
                      openSections.misas ? "rotate-180" : ""
                    }`}
                  >
                    ▼
                  </span>
                </button>
                {openSections.misas && (
                  <>
                    {(data.misasCampus ?? []).length > 0 ? (
                      <ul className="space-y-5">
                        {(data.misasCampus ?? []).map((dia, i) => (
                          <li key={i} className="border-b border-white/10 pb-4 last:border-0 last:pb-0">
                            <p className="mb-2 font-medium text-green-300/90">
                              {dia.fecha}
                            </p>
                            <ul className="space-y-2">
                              {dia.misas.map((m, j) => (
                                <li key={j} className="text-white">
                                  {m.lugar && <span className="font-medium text-white">{m.lugar}</span>}
                                  {m.horarios.length > 0 && (
                                    <span className="text-slate-300">
                                      {m.lugar ? " — " : ""}
                                      {m.horarios.join(", ")}
                                    </span>
                                  )}
                                </li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-slate-400">No se pudieron cargar las misas.</p>
                    )}
                    <p className="mt-4">
                      <a
                        href="https://www.austral.edu.ar/capellania/"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-green-300 hover:text-green-200"
                      >
                        Ir a la web de Capellanía ↗
                      </a>
                    </p>
                  </>
                )}
              </section>
                  );
                case "retiros":
                  return (
            <section
              key={id}
              className={`card-glass transition-all duration-200 ${
                !openSections.retiros ? "py-2 sm:py-2 px-6 sm:px-8" : "p-6 sm:p-8"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSection("retiros")}
                className="mb-2 flex w-full items-center justify-between text-left"
              >
                <h2 className="text-xl font-semibold text-green-400">
                  Retiros mensuales
                </h2>
                <span
                  className={`transform text-slate-300 transition-transform ${
                    openSections.retiros ? "rotate-180" : ""
                  }`}
                >
                  ▼
                </span>
              </button>
              {openSections.retiros &&
                (data.retirosProximos.length > 0 ? (
                  <>
                    {data.mesRetirosLabel && (
                      <p className="mb-3 text-slate-400">{data.mesRetirosLabel}</p>
                    )}
                    <ul className="space-y-2">
                      {data.retirosProximos.map((item, i) => (
                        <li key={`${item.fecha}-${i}`} className="text-lg text-white">
                          {item.lugar ? (
                            <>
                              <span className="text-slate-300">{item.lugar}</span>
                              {" · "}
                            </>
                          ) : null}
                          {formatDate(item.fecha)}
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="text-slate-400">No hay fechas cargadas para los próximos retiros.</p>
                ))}
            </section>
                  );
                case "ces":
                  return (
            <section
              key={id}
              className={`card-glass transition-all duration-200 ${
                !openSections.ces ? "py-2 sm:py-2 px-6 sm:px-8" : "p-6 sm:p-8"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSection("ces")}
                className="mb-2 flex w-full items-center justify-between text-left"
              >
                <h2 className="text-xl font-semibold text-green-400">
                  Círculos de estudio y confesiones
                </h2>
                <span
                  className={`transform text-slate-300 transition-transform ${
                    openSections.ces ? "rotate-180" : ""
                  }`}
                >
                  ▼
                </span>
              </button>
              {openSections.ces &&
                (data.ces.length === 0 ? (
                  <p className="text-slate-400">No hay círculos cargados.</p>
                ) : (
                  <ul className="space-y-4">
                    {data.ces.map((row, i) => {
                      const lugar = getVal(row, "lugar", "Lugar") || "—";
                      const dia = getVal(row, "día", "dia", "Día") || "—";
                      const hora = getVal(row, "hora", "Hora") || "—";
                      const encargado = getVal(row, "encargado", "Encargado") || "—";
                      const confesiones = getVal(row, "confesiones", "Confesiones");
                      return (
                      <li
                        key={i}
                        className="border-b border-white/10 pb-3 last:border-0 last:pb-0"
                      >
                        <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
                          <span className="w-full font-medium text-white sm:w-auto sm:min-w-[6rem]">
                            {lugar}
                          </span>
                          <div className="min-w-[4.5rem]">
                            <span className="block text-slate-300">{dia}</span>
                            {confesiones ? (
                              <span className="mt-1 block text-sm text-slate-400">Confesiones</span>
                            ) : null}
                          </div>
                          <div className="min-w-[4.5rem]">
                            <span className="block text-slate-300">{hora}</span>
                            {confesiones ? (
                              <span className="mt-1 block text-sm text-slate-300">{confesiones}</span>
                            ) : null}
                          </div>
                          <span className="text-slate-400">
                            Encargado: {encargado}
                          </span>
                        </div>
                      </li>
                      );
                    })}
                  </ul>
                ))}
            </section>
                  );
                case "crt":
                  return (
            <section
              key={id}
              className={`card-glass transition-all duration-200 ${
                !openSections.crt ? "py-2 sm:py-2 px-6 sm:px-8" : "p-6 sm:p-8"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSection("crt")}
                className="mb-2 flex w-full items-center justify-between text-left"
              >
                <h2 className="text-xl font-semibold text-green-400">
                  Actividades del año
                </h2>
                <span
                  className={`transform text-slate-300 transition-transform ${
                    openSections.crt ? "rotate-180" : ""
                  }`}
                >
                  ▼
                </span>
              </button>
              {openSections.crt &&
                (data.crtCv.length === 0 ? (
                  <p className="text-slate-400">No hay actividades cargadas.</p>
                ) : (
                  <ul className="space-y-5">
                    {data.crtCv.map((row, i) => {
                      const empieza = getVal(row, "empieza", "fecha_de_inicio", "fecha_inicio");
                      const termina = getVal(row, "termina", "fecha_de_fin", "fecha_fin");
                      const linkInscripcion = getVal(row, "inscripción", "inscripcion", "link_inscripcion", "link");
                      return (
                        <li
                          key={i}
                          className="rounded-lg border border-white/10 bg-white/5 p-5"
                        >
                          <p className="text-lg font-medium text-white">
                            {getVal(row, "actividad", "tipo_de_actividad", "tipo", "Tipo de actividad") || "Actividad"}
                          </p>
                          <p className="mt-1 text-slate-300">
                            <span className="text-slate-400">Lugar:</span> {getVal(row, "lugar", "Lugar") || "—"}
                          </p>
                          <p className="mt-1 text-slate-300">
                            {formatDateRange(empieza, termina)}
                          </p>
                          <p className="mt-1 text-slate-300">
                            <span className="text-slate-400">Sacerdote:</span> {getVal(row, "sacerdote", "predicador", "Predicador") || "—"}
                          </p>
                          <p className="mt-1 text-slate-300">
                            <span className="text-slate-400">Director:</span> {getVal(row, "director", "Director") || "—"}
                          </p>
                          {linkInscripcion ? (
                            <a
                              href={linkInscripcion.startsWith("http") ? linkInscripcion : `https://${linkInscripcion}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="link-inscripcion mt-4 inline-flex"
                            >
                              Inscripción
                            </a>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ))}
              {openSections.crt && data.otrasFechasLink ? (
                <a
                  href={data.otrasFechasLink.startsWith("http") ? data.otrasFechasLink : `https://${data.otrasFechasLink}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link-inscripcion mt-6 inline-flex"
                >
                  Otras fechas
                </a>
              ) : null}
            </section>
                  );
                case "cumples":
                  return (
            <section
              key={id}
              className={`card-glass transition-all duration-200 ${
                !openSections.cumples ? "py-2 sm:py-2 px-6 sm:px-8" : "p-6 sm:p-8"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSection("cumples")}
                className="mb-2 flex w-full items-center justify-between text-left"
              >
                <h2 className="text-xl font-semibold text-green-400">
                  Cumpleaños (30 días)
                </h2>
                <span
                  className={`transform text-slate-300 transition-transform ${
                    openSections.cumples ? "rotate-180" : ""
                  }`}
                >
                  ▼
                </span>
              </button>
              {/* Siempre mostrar los cumpleaños de hoy, incluso con la sección cerrada */}
              {data.cumpleanosProximos.length > 0 && (
                <ul className="mb-2 space-y-2">
                  {data.cumpleanosProximos.map((item, i) => {
                    const today = getTodayGMT3();
                    if (item.fecha !== today) return null;
                    return (
                      <li
                        key={`hoy-${i}`}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-green-900/40 px-3 py-2 ring-1 ring-green-500/50"
                      >
                        <span className="font-semibold text-white">
                          {item.nombre}
                          <span className="ml-2 rounded bg-green-600 px-2 py-0.5 text-xs font-medium text-white">
                            Hoy
                          </span>
                        </span>
                        <span className="text-slate-400">{formatDate(item.fecha)}</span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {openSections.cumples &&
                (data.cumpleanosProximos.length === 0 ? (
                  <p className="text-slate-400">No hay cumpleaños en los próximos 30 días.</p>
                ) : (
                  <ul className="space-y-3">
                    {data.cumpleanosProximos.map((item, i) => {
                      const today = getTodayGMT3();
                      const esHoy = item.fecha === today;
                      if (esHoy) return null; // ya se muestra arriba como "Hoy"
                      return (
                        <li
                          key={i}
                          className={`flex flex-wrap items-center justify-between gap-3 rounded-lg px-3 py-2 ${esHoy ? "bg-green-900/20 ring-1 ring-green-500/30" : ""}`}
                        >
                          <span className={esHoy ? "font-semibold text-white" : "text-white"}>
                            {item.nombre}
                            {esHoy && (
                              <span className="ml-2 rounded bg-green-600 px-2 py-0.5 text-xs font-medium text-white">
                                Hoy
                              </span>
                            )}
                          </span>
                          <span className="text-slate-400">{formatDate(item.fecha)}</span>
                        </li>
                      );
                    })}
                  </ul>
                ))}
            </section>
                  );
                case "recursos":
                  return (
            <section
              key={id}
              className={`card-glass transition-all duration-200 ${
                !openSections.recursos ? "py-2 sm:py-2 px-6 sm:px-8" : "p-6 sm:p-8"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSection("recursos")}
                className="mb-2 flex w-full items-center justify-between text-left"
              >
                <h2 className="text-xl font-semibold text-green-400">
                  Recursos
                </h2>
                <span
                  className={`transform text-slate-300 transition-transform ${
                    openSections.recursos ? "rotate-180" : ""
                  }`}
                >
                  ▼
                </span>
              </button>
              {openSections.recursos &&
                (data.recursos && data.recursos.length > 0 ? (
                  <ul className="space-y-4">
                    {data.recursos.map((row, i) => {
                      const titulo = getVal(row, "Título");
                      const link = getVal(row, "Link");
                      const imagen = getVal(row, "Imagen");
                      if (!titulo) return null;
                      const href = link ? (link.startsWith("http") ? link : `https://${link}`) : null;
                      return (
                        <li key={i} className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 p-3">
                          {imagen && (
                            <img
                              src={imageUrlForRecurso(imagen)}
                              alt=""
                              className="h-12 w-12 shrink-0 rounded object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = "none";
                              }}
                            />
                          )}
                          {href ? (
                            <a
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-green-300 hover:text-green-200"
                            >
                              {titulo}
                            </a>
                          ) : (
                            <span className="text-white">{titulo}</span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-slate-400">No hay recursos cargados.</p>
                ))}
            </section>
                  );
                case "iniciativas":
                  return (
            <section
              key={id}
              className={`card-glass transition-all duration-200 ${
                !openSections.iniciativas ? "py-2 sm:py-2 px-6 sm:px-8" : "p-6 sm:p-8"
              }`}
            >
              <button
                type="button"
                onClick={() => toggleSection("iniciativas")}
                className="mb-2 flex w-full items-center justify-between text-left"
              >
                <h2 className="text-xl font-semibold text-green-400">Iniciativas apostólicas</h2>
                <span
                  className={`transform text-slate-300 transition-transform ${
                    openSections.iniciativas ? "rotate-180" : ""
                  }`}
                >
                  ▼
                </span>
              </button>
              {openSections.iniciativas &&
                ((data.iniciativas?.length ?? 0) > 0 ? (
                  <ul className="space-y-4">
                    {(data.iniciativas ?? []).map((item, i) => (
                      <li key={i} className="border-b border-white/10 pb-4 last:border-0 last:pb-0">
                        <IniciativaLine item={item} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-slate-400">No hay iniciativas cargadas.</p>
                ))}
            </section>
                  );
                default:
                  return null;
              }
            })}
          </div>
        )}

        <footer className="mt-12 text-center text-sm text-slate-500">
          Datos desde Google Sheets · Arboleda
        </footer>
      </div>
    </main>
  );
}
 