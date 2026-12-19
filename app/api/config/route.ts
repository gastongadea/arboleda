import { NextResponse } from "next/server";
import {
  getConfigPassword,
  getSectionConfig,
  saveSectionConfig,
} from "@/lib/sectionConfig";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return NextResponse.json(
      { error: "Configura GOOGLE_SERVICE_ACCOUNT_JSON (cuenta de servicio de Google)." },
      { status: 503 }
    );
  }
  const config = await getSectionConfig();
  return NextResponse.json(config);
}

export async function POST(req: Request) {
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_JSON) {
    return NextResponse.json(
      { error: "Configura GOOGLE_SERVICE_ACCOUNT_JSON (cuenta de servicio de Google)." },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const payload = body as {
    password?: unknown;
    sectionOrder?: unknown;
    sectionVisibility?: unknown;
  };
  const password = typeof payload.password === "string" ? payload.password.trim() : "";
  if (password !== getConfigPassword()) {
    return NextResponse.json({ error: "Clave incorrecta" }, { status: 401 });
  }

  try {
    const saved = await saveSectionConfig({
      sectionOrder: payload.sectionOrder,
      sectionVisibility: payload.sectionVisibility,
    });
    return NextResponse.json(saved);
  } catch (e) {
    console.error(e);
    return NextResponse.json(
      {
        error:
          "No se pudo guardar la configuración. La cuenta de servicio necesita permiso de Editor en la planilla.",
      },
      { status: 502 }
    );
  }
}
