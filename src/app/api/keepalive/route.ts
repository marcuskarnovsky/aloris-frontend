import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Wird täglich automatisch aufgerufen (siehe vercel.json), damit das
// Supabase-Projekt bei wenig Betrieb nicht wieder pausiert wird.
// Liefert keine Daten zurück, nur ok oder Fehler.
export async function GET(req: Request) {
  // Wenn in Vercel ein CRON_SECRET gesetzt ist, verlangt Vercel es automatisch beim Cron-Aufruf.
  const geheimnis = process.env.CRON_SECRET;
  if (geheimnis && req.headers.get("authorization") !== `Bearer ${geheimnis}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const { error } = await supabaseAdmin
    .from("profiles")
    .select("id", { count: "exact", head: true });

  if (error) {
    console.error("Keepalive-Fehler:", error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
