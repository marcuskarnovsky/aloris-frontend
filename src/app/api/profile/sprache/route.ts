import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { holeAngemeldetenNutzer } from "@/lib/supabaseServer";

export async function POST(req: Request) {
  try {
    const { lang } = await req.json();
    const userId = await holeAngemeldetenNutzer();
    if (!userId) {
      return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
    }

    if (!lang || typeof lang !== "string" || lang.trim() === "") {
      return NextResponse.json({ error: "lang ist erforderlich." }, { status: 400 });
    }

    const { error } = await supabaseAdmin
      .from("profiles")
      .update({ preferred_lang: lang.trim() })
      .eq("id", userId);

    if (error) throw error;

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Sprache-Speichern-Fehler:", error);
    return NextResponse.json({ error: "Fehler beim Speichern der Sprache." }, { status: 500 });
  }
}