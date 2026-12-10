import { NextResponse } from "next/server";
import { OpenAI } from "openai";
import { buildSystemPrompt } from "@/lib/prompts";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { refineWithClaude } from "@/lib/llm/claudeRefiner";
import * as Sentry from "@sentry/nextjs";
import { holeAngemeldetenNutzer } from "@/lib/supabaseServer";
import { bereinigeNachrichten, speichereGespraech } from "@/lib/gespraechSpeicher";

const client = new OpenAI({
  apiKey: process.env.AZURE_OPENAI_API_KEY!,
  baseURL: "https://aloris-projekt-resource.services.ai.azure.com/openai/v1/",
});

// Unsichtbare Marker (Zero-Width-Zeichen), um in der bereits gespeicherten
// Nachrichten-Historie zu erkennen, wie oft und ob mit Buchungslink der
// 1:1-Hinweis in DIESER Sitzung schon vorkam - ganz ohne eigene Datenbank-Spalte.
const MARKER_OHNE_LINK = "\u200B";
const MARKER_MIT_LINK = "\u200C";

const BUCHUNGSLINK = "https://zeeg.me/marcuskarnovsky/20min";

// Kurze, unterschiedliche Formulierungen OHNE Buchungslink
const HINWEISE_OHNE_LINK = [
  "\n\nManchmal hilft ein direktes Gespräch mehr als Worte im Chat – falls du magst, biete ich als Coach auch persönliche 1:1-Sessions an.",
  "\n\nWenn du das Gefühl hast, hier tiefer gehen zu wollen: Ich begleite dich, Marcus, auch gerne in einem persönlichen Gespräch.",
  "\n\nManche Themen entfalten sich am besten im direkten Austausch. Ich biete dafür auch persönliche Coaching-Sessions an.",
  "\n\nFalls dich das Thema noch länger beschäftigt: Ein Gespräch mit mir persönlich kann manchmal schneller Klarheit bringen.",
];

// Kurze Formulierungen MIT Buchungslink
const HINWEISE_MIT_LINK = [
  `\n\nManchmal hilft ein direktes Gespräch mehr als Worte im Chat. Wenn du magst, kannst du hier ein kurzes, unverbindliches Kennenlerngespräch mit mir (Marcus) buchen: ${BUCHUNGSLINK}`,
  `\n\nWenn du tiefer gehen möchtest: Ich biete auch persönliche 1:1-Sessions an. Hier kannst du ein kurzes Infogespräch buchen: ${BUCHUNGSLINK}`,
];

function waehleZufaellig(liste: string[]): string {
  return liste[Math.floor(Math.random() * liste.length)];
}

// Findet die letzte Nachricht des Coachees (role: "user") im Verlauf
function getLastUserMessage(messages: any[]): string {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") {
      return messages[i].content || "";
    }
  }
  return "";
}

// Zählt, wie viele 1:1-Hinweise in dieser Sitzung bereits vorkamen, ob der erste
// davon einen Buchungslink enthielt, und wie viele Nachrichten seit dem letzten
// Hinweis vergangen sind (für den Mindestabstand).
function analysiereBisherigeHinweise(messages: any[]): {
  anzahl: number;
  ersterMitLink: boolean;
  nachrichtenSeitLetztem: number;
} {
  let anzahl = 0;
  let ersterMitLink = false;
  let letzterIndex = -1;

  messages.forEach((m: any, i: number) => {
    if (m.role !== "assistant" || typeof m.content !== "string") return;
    const hatOhne = m.content.includes(MARKER_OHNE_LINK);
    const hatMit = m.content.includes(MARKER_MIT_LINK);
    if (hatOhne || hatMit) {
      if (anzahl === 0) ersterMitLink = hatMit;
      anzahl++;
      letzterIndex = i;
    }
  });

  const nachrichtenSeitLetztem = letzterIndex === -1 ? Infinity : messages.length - 1 - letzterIndex;
  return { anzahl, ersterMitLink, nachrichtenSeitLetztem };
}

// Ruhige Ausweich-Antworten, falls Azure die Anfrage aus Sicherheitsgründen blockiert
// (z. B. starke Wortwahl in Kombination mit einem emotional aufgeladenen Thema).
// Damit der Coachee NIE eine technische Fehlermeldung sieht.
function getAusweichantwort(): string {
  const antworten = [
    "Ich bin gerade kurz hängen geblieben. Magst du das, was du gesagt hast, nochmal in anderen Worten beschreiben?",
    "Lass uns das nochmal von vorne aufgreifen - was genau passiert in diesem Moment, den du gerade beschrieben hast?",
    "Ich möchte ganz bei dir bleiben - sag mir nochmal in deinen eigenen Worten, was du gerade am meisten spürst.",
  ];
  return antworten[Math.floor(Math.random() * antworten.length)];
}

export async function POST(req: Request) {
  try {
    const { messages, language, sessionId, lebensradEreignis, lebensradAnlass, lebensradErinnerungFaellig } = await req.json();

    // System-Prompt basierend auf der gewählten Sprache
    let systemPrompt = buildSystemPrompt(language);

    // Sonderfall: eine fällige Lebensrad-Erinnerung soll einfühlsam eingewoben werden
    if (lebensradErinnerungFaellig) {
      systemPrompt += `\n\n## AKTUELLER MOMENT\nSeit dem letzten Lebensrad ist eine Weile vergangen. Wenn es organisch in dieses Gespräch passt, lade den Coachee einfühlsam dazu ein, gemeinsam nochmal auf sein Lebensrad zu schauen, um zu sehen, wie sich die Dinge seitdem entwickelt haben. Kein Druck, keine Pflicht - eine warme, kurze Einladung. Direkt im Anschluss an deine Antwort erscheint das Lebensrad automatisch für ihn, du musst es nicht selbst technisch ankündigen.`;
    }

    // Sonderfall: Lebensrad wurde gerade eingereicht oder übersprungen
    if (lebensradEreignis === "eingereicht" || lebensradEreignis === "uebersprungen") {
      const istOnboarding = !lebensradAnlass || lebensradAnlass === "onboarding";
      if (istOnboarding) {
        systemPrompt += `\n\n## AKTUELLER MOMENT\nDas Lebensrad wurde soeben ${lebensradEreignis === "eingereicht" ? "eingereicht" : "übersprungen"}. Gehe kurz und wertfrei darauf ein (siehe ONBOARDING Punkt 4) und frage danach: "Mit welchem Thema möchtest du heute konkret starten?"`;
      } else {
        systemPrompt += `\n\n## AKTUELLER MOMENT\nDas Lebensrad wurde soeben ${lebensradEreignis === "eingereicht" ? "erneut ausgefüllt" : "für jetzt übersprungen"}. Gehe kurz und wertschätzend darauf ein. Frage NICHT erneut nach dem Thema der Sitzung, als wäre es ein Erstgespräch - knüpfe stattdessen organisch an das bisherige Gespräch an, oder frage offen, womit du heute helfen kannst.`;
      }
    }

    let rawReply: string;
    let vomFilterBlockiert = false;

    try {
      // API-Aufruf an Azure OpenAI
      const completion = await client.chat.completions.create({
        model: "gpt-4o-2",
        messages: [
          { role: "system", content: systemPrompt },
          ...messages
        ],
      });
      rawReply = completion.choices[0].message.content || "Keine Antwort.";
    } catch (azureFehler: any) {
      const istContentFilter =
        azureFehler?.code === "content_filter" || azureFehler?.error?.code === "content_filter";

      if (istContentFilter) {
        console.error(
          "Azure Content-Filter ausgelöst:",
          JSON.stringify(azureFehler?.error?.innererror?.content_filter_result || azureFehler)
        );
        rawReply = getAusweichantwort();
        vomFilterBlockiert = true;
      } else {
        throw azureFehler;
      }
    }

    // 1. Claude-Supervision: Systemische Qualität prüfen (überspringen bei Ausweich-Antwort,
    // da diese bereits feststeht und nicht weiter geprüft werden muss)
    let finalReply = rawReply;
    if (!vomFilterBlockiert) {
      const lastUserMessage = getLastUserMessage(messages);
      finalReply = await refineWithClaude(rawReply, lastUserMessage);
    }

    // 2. Subtile 1:1-Hinweis-Logik:
    // - Nur bei deutschsprachigen Coachees
    // - Nur innerhalb der aktuellen Sitzung (zählt bei "Gespräch neu starten" wieder bei 0)
    // - Erst ab Nachricht 40, spätestens erzwungen bei Nachricht 60 (unregelmäßiger Zeitpunkt dazwischen)
    // - Maximal 3 Hinweise pro Sitzung, mit Mindestabstand von 15 Nachrichten zwischen zwei Hinweisen
    // - Buchungslink: immer beim allerersten Hinweis der Sitzung, danach nur noch selten (unregelmäßig)
    const spracheText = (language || "").toString().toLowerCase();
    const istDeutsch = spracheText.includes("deutsch") || spracheText.includes("german");

    if (istDeutsch) {
      const { anzahl, ersterMitLink, nachrichtenSeitLetztem } = analysiereBisherigeHinweise(messages);
      const genugAbstand = nachrichtenSeitLetztem >= 15;
      const nochNichtZuViele = anzahl < 3;
      const imFenster = messages.length >= 40;
      const zwangAbSechzig = messages.length >= 60 && anzahl === 0;

      if (imFenster && nochNichtZuViele && genugAbstand) {
        const zufallstreffer = Math.random() < 0.12;
        if (zufallstreffer || zwangAbSechzig) {
          const mitLink = anzahl === 0 ? true : Math.random() < 0.3;
          const marker = mitLink ? MARKER_MIT_LINK : MARKER_OHNE_LINK;
          const text = mitLink ? waehleZufaellig(HINWEISE_MIT_LINK) : waehleZufaellig(HINWEISE_OHNE_LINK);
          finalReply += text + marker;
        }
      }
    }

    // Log in Supabase (Admin-Client, da diese serverseitige Speicherung
    // keinen Nutzer-Sitzungskontext hat und RLS sonst den Insert stillschweigend
    // verwerfen würde)
    const { error: logError } = await supabaseAdmin.from("chat_logs").insert({
      session_id: sessionId,
      messages: [...messages, { role: "assistant", content: finalReply }]
    });

    if (logError) {
      console.error("Chat-Log konnte nicht gespeichert werden:", logError);
      Sentry.captureException(new Error(`Chat-Log Speicherfehler: ${logError.message}`));
    }

    // Gesprächsstand des angemeldeten Nutzers speichern, damit er nach Abmeldung,
    // Gerätewechsel oder Ablauf der Sitzung im alten Gespräch weitermachen kann.
    // Die unsichtbare Start-Nachricht "Hallo" wird dabei nicht mitgespeichert,
    // weil der Coachee sie auch im Chat nie sieht.
    let gespeichertAm: string | null = null;
    try {
      const userId = await holeAngemeldetenNutzer();
      if (userId && sessionId) {
        const sichtbar = [...messages, { role: "assistant", content: finalReply }];
        const ohneStart =
          sichtbar.length === 2 && sichtbar[0].role === "user" && sichtbar[0].content === "Hallo"
            ? sichtbar.slice(1)
            : sichtbar;
        const sauber = bereinigeNachrichten(ohneStart);
        if (sauber) {
          gespeichertAm = await speichereGespraech(userId, String(sessionId), String(language || ""), sauber);
        }
      }
    } catch (speicherFehler) {
      console.error("Gesprächsstand-Speicherfehler:", speicherFehler);
      Sentry.captureException(speicherFehler);
    }

    return NextResponse.json({ reply: finalReply, gespeichertAm });

  } catch (error) {
    console.error("API Fehler:", error);
    return NextResponse.json({ error: "Fehler bei der Verarbeitung" }, { status: 500 });
  }
}