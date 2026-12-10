import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type GespraechsNachricht = { role: "user" | "assistant"; content: string };

const MAX_NACHRICHTEN = 300;
const MAX_ZEICHEN_PRO_NACHRICHT = 8000;

// Prüft, was vom Browser kommt, und lässt nur saubere Nachrichten durch.
export function bereinigeNachrichten(roh: unknown): GespraechsNachricht[] | null {
  if (!Array.isArray(roh)) return null;
  const sauber: GespraechsNachricht[] = [];
  for (const m of roh.slice(-MAX_NACHRICHTEN)) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") {
      return null;
    }
    sauber.push({ role: m.role, content: m.content.slice(0, MAX_ZEICHEN_PRO_NACHRICHT) });
  }
  return sauber;
}

// Speichert den aktuellen Gesprächsstand EINES Nutzers (ein Stand pro Nutzer,
// wird bei jeder Nachricht überschrieben). Gibt den Zeitpunkt zurück oder null bei Fehler.
export async function speichereGespraech(
  userId: string,
  sessionId: string,
  sprache: string,
  messages: GespraechsNachricht[]
): Promise<string | null> {
  const jetzt = new Date().toISOString();
  const { error } = await supabaseAdmin.from("gespraech_staende").upsert(
    {
      user_id: userId,
      session_id: sessionId,
      sprache,
      messages,
      gespeichert_am: jetzt,
    },
    { onConflict: "user_id" }
  );
  if (error) {
    console.error("Gespräch konnte nicht gespeichert werden:", error);
    return null;
  }
  return jetzt;
}
