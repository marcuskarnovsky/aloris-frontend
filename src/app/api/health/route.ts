import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { verschluesselungAktiv } from "@/lib/verschluesselung";

// Systemcheck: wird täglich vom Weckruf aufgerufen und kann von außen überwacht werden.
// Meldet nur "ok/fehler", nie Inhalte oder Schlüssel.
export async function GET(req: Request) {
  const geheimnis = process.env.CRON_SECRET;
  if (geheimnis && req.headers.get("authorization") !== `Bearer ${geheimnis}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const pruefungen: Record<string, boolean> = {};
  const { error: dbFehler } = await supabaseAdmin.from("profiles").select("id", { head: true, count: "exact" });
  pruefungen.datenbank = !dbFehler;
  const { error: stFehler } = await supabaseAdmin.from("gespraech_staende").select("user_id", { head: true, count: "exact" });
  pruefungen.gespraechsspeicher = !stFehler;
  pruefungen.stripe_schluessel = !!process.env.STRIPE_SECRET_KEY;
  pruefungen.ki_schluessel = !!process.env.AZURE_OPENAI_API_KEY;
  pruefungen.verschluesselung = verschluesselungAktiv();
  const ok = Object.values(pruefungen).every(Boolean);
  if (!ok) console.error("ALORIS-Systemcheck fehlgeschlagen:", pruefungen);
  return NextResponse.json({ ok, pruefungen }, { status: ok ? 200 : 503 });
}
