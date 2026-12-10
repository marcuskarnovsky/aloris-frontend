import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { holeAngemeldetenNutzer } from "@/lib/supabaseServer";
import { bereinigeNachrichten, speichereGespraech, entschluesseleNachrichten } from "@/lib/gespraechSpeicher";

// Lädt den zuletzt gespeicherten Gesprächsstand des angemeldeten Nutzers.
export async function GET() {
  const userId = await holeAngemeldetenNutzer();
  if (!userId) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin
    .from("gespraech_staende")
    .select("session_id, sprache, messages, gespeichert_am")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("Gespräch konnte nicht geladen werden:", error);
    return NextResponse.json({ error: "Laden nicht möglich." }, { status: 500 });
  }

  if (!data) return NextResponse.json({ stand: null });
  try {
    return NextResponse.json({ stand: { ...data, messages: entschluesseleNachrichten(data.messages) } });
  } catch (e) {
    console.error("Gespräch konnte nicht entschlüsselt werden:", e);
    return NextResponse.json({ error: "Laden nicht möglich." }, { status: 500 });
  }
}

// "Jetzt speichern": speichert den Stand, den der Browser gerade anzeigt.
export async function POST(req: Request) {
  const userId = await holeAngemeldetenNutzer();
  if (!userId) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Ungültige Anfrage." }, { status: 400 });
  }

  const messages = bereinigeNachrichten(body?.messages);
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId : "";
  const sprache = typeof body?.sprache === "string" ? body.sprache : "";

  if (!messages || messages.length === 0 || !sessionId) {
    return NextResponse.json({ error: "Nichts zu speichern." }, { status: 400 });
  }

  const zeitpunkt = await speichereGespraech(userId, sessionId, sprache, messages);
  if (!zeitpunkt) {
    return NextResponse.json({ error: "Speichern nicht möglich." }, { status: 500 });
  }

  return NextResponse.json({ gespeichertAm: zeitpunkt });
}

// Löscht den gespeicherten Stand des angemeldeten Nutzers (z. B. bei "Gespräch neu starten").
export async function DELETE() {
  const userId = await holeAngemeldetenNutzer();
  if (!userId) {
    return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
  }
  const { error } = await supabaseAdmin.from("gespraech_staende").delete().eq("user_id", userId);
  if (error) {
    console.error("Gesprächsstand konnte nicht gelöscht werden:", error);
    return NextResponse.json({ error: "Löschen nicht möglich." }, { status: 500 });
  }
  return NextResponse.json({ geloescht: true });
}
