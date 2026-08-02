import { bedrock, CLAUDE_MODELLE } from "./bedrockClient";
import { TECHNIKEN_AUDITOR_PROMPT } from "@/lib/prompts/techniken";

// ---------------------------------------------------------------------------
// 1. KLASSIFIZIERUNG (Haiku 4.5)
// Entscheidet pro eingehender Nachricht, ob "normal" (-> Sonnet 5) oder
// "vertieft/kritisch" (-> Opus 4.8) zuständig ist.
// ---------------------------------------------------------------------------

function formatiereVerlaufFuerKlassifikation(messages: any[], anzahl = 10): string {
  const letzte = messages.slice(-anzahl);
  return letzte
    .map((m: any) => `${m.role === "user" ? "Coachee" : "Coach"}: ${typeof m.content === "string" ? m.content : ""}`)
    .join("\n");
}

export async function klassifiziereNachricht(messages: any[]): Promise<"normal" | "vertieft"> {
  try {
    const response = await bedrock.messages.create({
      model: CLAUDE_MODELLE.haiku,
      max_tokens: 10,
      system: `Du klassifizierst eingehende Coaching-Nachrichten für ein KI-Coaching-System. Antworte AUSSCHLIESSLICH mit einem einzigen Wort: "normal" oder "vertieft".

Wähle "vertieft" bei:
- Krisen-Hinweisen (Suizidgedanken, akute Verzweiflung, Selbstverletzung, existenzielle Notlage)
- erkennbar wiederholter Stagnation über mehrere Nachrichten hinweg
- deutlich erhöhter emotionaler Intensität

Sonst immer "normal". Antworte NUR mit dem einen Wort, ohne Satzzeichen, ohne Erklärung.`,
      messages: [
        {
          role: "user",
          content: `Gesprächsausschnitt (letzte Nachricht ist die aktuelle):\n\n${formatiereVerlaufFuerKlassifikation(messages)}`,
        },
      ],
    });

    const text = response.content
      .filter((c: any) => c.type === "text")
      .map((c: any) => c.text)
      .join("")
      .trim()
      .toLowerCase();

    if (text.includes("vertieft")) return "vertieft";
    if (text.includes("normal")) return "normal";

    // Unklare Antwort: sicherheitshalber "vertieft", damit das sorgfältigere
    // Modell (Opus) übernimmt statt eines Fehlklassifizierungsrisikos nach unten.
    console.error("Klassifikation unklar, Fallback auf 'vertieft':", text);
    return "vertieft";
  } catch (e) {
    console.error("Klassifikations-Fehler, Fallback auf 'vertieft':", e);
    return "vertieft";
  }
}

// ---------------------------------------------------------------------------
// 2. ANTWORT-GENERIERUNG
// ---------------------------------------------------------------------------

async function ruftClaudeAuf(
  model: string,
  systemPrompt: string,
  messages: any[],
  maxTokens = 2048
): Promise<string> {
  const response = await bedrock.messages.create({
    model,
    max_tokens: maxTokens,
    system: systemPrompt,
    messages,
  });

  return (
    response.content
      .filter((c: any) => c.type === "text")
      .map((c: any) => c.text)
      .join("") || "Keine Antwort."
  );
}

export async function antworteMitSonnet(systemPrompt: string, messages: any[]): Promise<string> {
  return ruftClaudeAuf(CLAUDE_MODELLE.sonnet, systemPrompt, messages);
}

export async function antworteMitOpus(systemPrompt: string, messages: any[]): Promise<string> {
  return ruftClaudeAuf(CLAUDE_MODELLE.opus, systemPrompt, messages);
}

// ---------------------------------------------------------------------------
// 3. QUALITÄTSPRÜFUNG (Audit)
// Gleiche Extraktionslogik wie im bisherigen claudeRefiner.ts (Azure-Pfad),
// hier bewusst eigenständig gehalten, um den bestehenden Azure-Pfad nicht
// anzufassen.
// ---------------------------------------------------------------------------

function wirktWieAnalyse(text: string): boolean {
  const verdachtsMuster = [
    /korrigierte antwort/i,
    /ich sehe hier/i,
    /diskrepanz/i,
    /kontraintuitiv/i,
    /das ist (ein|eine) \*\*/i,
    /worum es geht/i,
  ];
  if (verdachtsMuster.some((muster) => muster.test(text))) return true;

  // Mehr als zwei fett markierte Stellen deuten auf eine strukturierte
  // Analyse hin, nicht auf eine natürliche Coach-Antwort.
  const fettStellen = (text.match(/\*\*/g) || []).length;
  if (fettStellen > 4) return true;

  return false;
}

function extrahiereAntwort(rohtext: string, fallback: string, quelle: string): string {
  const treffer = rohtext.match(/<antwort>([\s\S]*?)<\/antwort>/i);
  const kandidat = treffer && treffer[1].trim() !== "" ? treffer[1].trim() : null;

  if (!kandidat) {
    console.error(`Claude Audit (${quelle}): <antwort>-Tag fehlte in der Ausgabe, Fallback genutzt.`);
    return fallback;
  }

  if (wirktWieAnalyse(kandidat)) {
    console.error(`Claude Audit (${quelle}): Analyse-Anzeichen im <antwort>-Block erkannt, Fallback genutzt.`);
    return fallback;
  }

  return kandidat;
}

function auditorSystemPrompt(): string {
  return `Du bist der stille Supervisor für den Coach Marcus Walter Karnovsky.
Überprüfe die folgende Coach-Antwort auf systemische Kongruenz.
Stil: Direkt, aktiv, systemisch, keine Opferhaltung, I-Perspektive.

${TECHNIKEN_AUDITOR_PROMPT}

## AUSGABEFORMAT (ZWINGEND, immer genau diese zwei Blöcke, nichts davor, nichts dahinter)

<analyse>
Hier darfst du frei prüfen und abwägen - Techniken referenzieren, Schwächen benennen, Trigger zuordnen. Dieser Block wird NIE angezeigt und NIE an den Klienten weitergegeben.
</analyse>
<antwort>
Hier steht AUSSCHLIESSLICH die finale Antwort, Wort für Wort so, wie sie dem Klienten im Chat angezeigt wird.

FALSCH wäre z.B.: "Ich sehe hier eine Diskrepanz... Korrigierte Antwort: Danke, dass du das sagst..." - das ist Analyse, die hier NICHTS verloren hat.
RICHTIG ist NUR der reine Antwort-Satz selbst, z.B.: "Danke, dass du das sagst. Was genau hält dich zurück?"

Keine Überschriften, keine Sternchen-Bewertungen, kein "Feedback:", kein "---", keine Erklärung deiner Änderung, kein "Korrigierte Antwort:". Wenn die Coach-Antwort schon gut war: gib sie hier unverändert wieder.
</antwort>

Alles außerhalb von <antwort>...</antwort> wird automatisch verworfen.`;
}

// Sonnet-Antworten: Haiku prüft, wie im Azure-Pfad, per 20%-Stichprobe.
export async function pruefeSonnetAntwort(originalAnswer: string, lastUserMessage: string): Promise<string> {
  if (Math.random() > 0.2) return originalAnswer;

  try {
    const rohtext = await ruftClaudeAuf(
      CLAUDE_MODELLE.haiku,
      auditorSystemPrompt(),
      [{ role: "user", content: `Letzte Nachricht des Coachees: ${lastUserMessage}\n\nCoach-Antwort: ${originalAnswer}` }],
      1024
    );
    return extrahiereAntwort(rohtext, originalAnswer, "Haiku→Sonnet");
  } catch (e) {
    console.error("Sonnet-Audit-Fehler:", e);
    return originalAnswer;
  }
}

// Opus-Antworten: Opus prüft sich selbst - und zwar IMMER, nicht nur per
// Stichprobe. Begründung: Diese Antworten wurden bereits als
// "vertieft/kritisch" eingestuft (Krisen-Hinweise, Stagnation, hohe
// emotionale Intensität) - hier ist die höchste Sorgfaltsstufe angemessen.
// Bewusst NICHT an Haiku zurückgegeben, das würde die höhere
// Qualitätsstufe unterlaufen.
export async function pruefeOpusAntwortSelbst(originalAnswer: string, lastUserMessage: string): Promise<string> {
  try {
    const rohtext = await ruftClaudeAuf(
      CLAUDE_MODELLE.opus,
      auditorSystemPrompt(),
      [{ role: "user", content: `Letzte Nachricht des Coachees: ${lastUserMessage}\n\nCoach-Antwort: ${originalAnswer}` }],
      1024
    );
    return extrahiereAntwort(rohtext, originalAnswer, "Opus-Selbstprüfung");
  } catch (e) {
    console.error("Opus-Selbstaudit-Fehler:", e);
    return originalAnswer;
  }
}

// ---------------------------------------------------------------------------
// 4. ORCHESTRIERUNG - vom route.ts mit einem einzigen Aufruf nutzbar
// ---------------------------------------------------------------------------

export async function holeClaudeAntwort(
  systemPrompt: string,
  messages: any[],
  lastUserMessage: string
): Promise<{ reply: string; stufe: "sonnet" | "opus" }> {
  const stufe = await klassifiziereNachricht(messages);

  if (stufe === "vertieft") {
    const rohantwort = await antworteMitOpus(systemPrompt, messages);
    const geprueft = await pruefeOpusAntwortSelbst(rohantwort, lastUserMessage);
    return { reply: geprueft, stufe: "opus" };
  }

  const rohantwort = await antworteMitSonnet(systemPrompt, messages);
  const geprueft = await pruefeSonnetAntwort(rohantwort, lastUserMessage);
  return { reply: geprueft, stufe: "sonnet" };
}
