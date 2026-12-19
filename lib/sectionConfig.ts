import { google } from "googleapis";

export const SECTION_IDS = ["misas", "retiros", "ces", "crt", "cumples", "recursos", "iniciativas"] as const;
export type SectionId = (typeof SECTION_IDS)[number];

export const DEFAULT_VISIBILITY: Record<SectionId, boolean> = {
  misas: true,
  retiros: true,
  ces: true,
  crt: true,
  cumples: true,
  recursos: true,
  iniciativas: true,
};

export type SectionConfig = {
  sectionOrder: SectionId[];
  sectionVisibility: Record<SectionId, boolean>;
};

const SPREADSHEET_ID = process.env.SHEET_ID || "1KD20URgHePrH-4Hb6Z_eSxMhqF6xpMlX4uS8oWEvofc";
const CONFIG_SHEET = "config";

export function isSectionId(s: string): s is SectionId {
  return (SECTION_IDS as readonly string[]).includes(s);
}

export function normalizeSectionOrder(raw: unknown): SectionId[] {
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

export function normalizeSectionVisibility(raw: unknown): Record<SectionId, boolean> {
  const next = { ...DEFAULT_VISIBILITY };
  if (!raw || typeof raw !== "object") return next;
  const obj = raw as Record<string, unknown>;
  for (const id of SECTION_IDS) {
    if (typeof obj[id] === "boolean") next[id] = obj[id];
  }
  return next;
}

function parseVisible(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (!v) return true;
  return !["no", "false", "0", "oculto", "hidden"].includes(v);
}

function getAuth(readOnly: boolean) {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error("Falta GOOGLE_SERVICE_ACCOUNT_JSON");
  const credentials = JSON.parse(raw) as object;
  return new google.auth.GoogleAuth({
    credentials,
    scopes: [
      readOnly
        ? "https://www.googleapis.com/auth/spreadsheets.readonly"
        : "https://www.googleapis.com/auth/spreadsheets",
    ],
  });
}

export function getConfigPassword(): string {
  return (process.env.CONFIG_PASSWORD || "4rb0sg").trim();
}

export async function getSectionConfig(): Promise<SectionConfig> {
  try {
    const auth = getAuth(true);
    const sheets = google.sheets({ version: "v4", auth });
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${CONFIG_SHEET}!A:B`,
    });
    const rows = (res.data.values ?? []) as unknown[][];
    const order: string[] = [];
    const visibility: Record<string, boolean> = {};
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] ?? [];
      const id = String(row[0] ?? "").trim().toLowerCase();
      if (!id || id === "seccion" || id === "sección") continue;
      if (!isSectionId(id)) continue;
      order.push(id);
      visibility[id] = parseVisible(String(row[1] ?? ""));
    }
    return {
      sectionOrder: normalizeSectionOrder(order),
      sectionVisibility: normalizeSectionVisibility({ ...DEFAULT_VISIBILITY, ...visibility }),
    };
  } catch {
    return {
      sectionOrder: [...SECTION_IDS],
      sectionVisibility: { ...DEFAULT_VISIBILITY },
    };
  }
}

async function ensureConfigSheet(): Promise<void> {
  const auth = getAuth(false);
  const sheets = google.sheets({ version: "v4", auth });
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ID,
    fields: "sheets.properties.title",
  });
  const exists = (meta.data.sheets ?? []).some((s) => s.properties?.title === CONFIG_SHEET);
  if (exists) return;
  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      requests: [{ addSheet: { properties: { title: CONFIG_SHEET } } }],
    },
  });
}

export async function saveSectionConfig(config: {
  sectionOrder: unknown;
  sectionVisibility: unknown;
}): Promise<SectionConfig> {
  const sectionOrder = normalizeSectionOrder(config.sectionOrder);
  const sectionVisibility = normalizeSectionVisibility(config.sectionVisibility);
  await ensureConfigSheet();
  const auth = getAuth(false);
  const sheets = google.sheets({ version: "v4", auth });
  const values = [
    ["seccion", "visible"],
    ...sectionOrder.map((id) => [id, sectionVisibility[id] ? "si" : "no"]),
  ];
  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: `${CONFIG_SHEET}!A1:B${values.length}`,
    valueInputOption: "USER_ENTERED",
    requestBody: { values },
  });
  return { sectionOrder, sectionVisibility };
}
