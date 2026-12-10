import { NextResponse } from "next/server";
import { stripe } from "@/lib/stripe";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { holeAngemeldetenNutzer } from "@/lib/supabaseServer";
import * as Sentry from "@sentry/nextjs";

// Ermittelt das Ende des bezahlten Zeitraums (neue Stripe-Versionen führen es je Position).
function endeDesZeitraums(sub: any): string | null {
  // Früheste Periodenende über alle Positionen des Abos
  const enden: number[] = (sub?.items?.data || [])
    .map((i: any) => i?.current_period_end)
    .filter((n: any) => typeof n === "number");
  const fruehestes = enden.length ? Math.min(...enden) : undefined;
  const sekunden: number | undefined = sub?.cancel_at ?? sub?.ended_at ?? fruehestes ?? sub?.current_period_end;
  return sekunden ? new Date(sekunden * 1000).toISOString() : null;
}

function istGekuendigt(sub: any): boolean {
  return sub?.status === "canceled" || !!sub?.cancel_at_period_end || !!sub?.cancel_at;
}

async function holeAboId(userId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from("profiles")
    .select("stripe_subscription_id")
    .eq("id", userId)
    .maybeSingle();
  if (error) {
    console.error("Abo-ID konnte nicht gelesen werden:", error);
    return null;
  }
  return data?.stripe_subscription_id || null;
}

// Status: ist das Abo schon gekündigt, und bis wann läuft es?
export async function GET() {
  const userId = await holeAngemeldetenNutzer();
  if (!userId) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });

  const aboId = await holeAboId(userId);
  if (!aboId) return NextResponse.json({ abo: false });

  try {
    const sub: any = await stripe.subscriptions.retrieve(aboId);
    return NextResponse.json({
      abo: true,
      gekuendigt: istGekuendigt(sub),
      endetAm: endeDesZeitraums(sub),
    });
  } catch (e) {
    console.error("Abo-Status-Fehler:", e);
    return NextResponse.json({ error: "Status nicht abrufbar." }, { status: 500 });
  }
}

// Kündigung zum Ende des bezahlten Zeitraums. Der Zugang bleibt bis dahin bestehen;
// danach setzt der Stripe-Webhook das Konto automatisch auf inaktiv.
export async function POST() {
  const userId = await holeAngemeldetenNutzer();
  if (!userId) return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });

  const aboId = await holeAboId(userId);
  if (!aboId) {
    return NextResponse.json({ error: "Es wurde kein Abonnement gefunden." }, { status: 404 });
  }

  try {
    const aktuell: any = await stripe.subscriptions.retrieve(aboId);
    if (istGekuendigt(aktuell)) {
      return NextResponse.json({ gekuendigt: true, endetAm: endeDesZeitraums(aktuell), bereitsGekuendigt: true });
    }

    // Zuerst den Eingang der Kündigung festhalten (Nachweis mit Datum und Uhrzeit),
    // dann erst Stripe aufrufen - so geht keine Erklärung verloren, auch wenn Stripe einen Fehler meldet.
    const { data: eintrag } = await supabaseAdmin
      .from("kuendigungen")
      .insert({ user_id: userId, abo_id: aboId, ergebnis: "eingegangen" })
      .select("id, eingegangen_am")
      .single();

    let sub: any;
    try {
      sub = await stripe.subscriptions.update(aboId, { cancel_at_period_end: true });
    } catch (stripeFehler: any) {
      if (eintrag?.id) {
        await supabaseAdmin
          .from("kuendigungen")
          .update({ ergebnis: "fehler", fehler: String(stripeFehler?.message || stripeFehler).slice(0, 500) })
          .eq("id", eintrag.id);
      }
      throw stripeFehler;
    }
    if (eintrag?.id) {
      await supabaseAdmin
        .from("kuendigungen")
        .update({ ergebnis: "vorgemerkt", endet_am: endeDesZeitraums(sub) })
        .eq("id", eintrag.id);
    }
    console.log(`Kündigung vorgemerkt: Nutzer ${userId}, Abo ${aboId}`);

    return NextResponse.json({
      gekuendigt: true,
      endetAm: endeDesZeitraums(sub),
      bestaetigtAm: eintrag?.eingegangen_am || new Date().toISOString(),
    });
  } catch (e) {
    console.error("Kündigungs-Fehler:", e);
    Sentry.captureException(e);
    return NextResponse.json({ error: "Kündigung konnte nicht ausgeführt werden." }, { status: 500 });
  }
}
