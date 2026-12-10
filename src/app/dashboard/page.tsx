"use client";
import { useState, useEffect, useRef, createElement } from "react";
import { supabase } from "@/lib/supabase";
import LebensradKarte from "@/components/LebensradKarte";
import LebensradAnsicht from "@/components/LebensradAnsicht";
import { IMPRESSUM_DE, IMPRESSUM_EN, DATENSCHUTZ_DE, DATENSCHUTZ_EN } from "@/lib/rechtstexte";

type Msg = { role: "user" | "assistant"; content: string };
type LebensradAnlass = "onboarding" | "manuell" | "erinnerung";

// Erkennt http(s)-Links in einem Text und macht sie antippbar.
// Nutzt createElement statt JSX, damit das Link-Element beim
// Kopieren/Einfügen des Codes nicht versehentlich verloren geht.
function renderMitLinks(text: string, linkFarbe: string) {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const teile = text.split(urlRegex);
  return teile.map((teil, i) =>
    i % 2 === 1
      ? createElement(
          "a",
          {
            key: i,
            href: teil,
            target: "_blank",
            rel: "noopener noreferrer",
            style: { color: linkFarbe, textDecoration: "underline", wordBreak: "break-all" },
          },
          teil
        )
      : createElement("span", { key: i }, teil)
  );
}

export default function Page() {
  const [sprache, setSprache] = useState("");
  const [spracheEingabe, setSpracheEingabe] = useState("");
  const [fontSize, setFontSize] = useState(16);
  const [helligkeit, setHelligkeit] = useState("#f2f1ec");
  const [settingsOffen, setSettingsOffen] = useState(false);
  const [zeige, setZeige] = useState("");
  const [rechtSprache, setRechtSprache] = useState<"de" | "en">("de");

  const [bereit, setBereit] = useState(false);
  const [spracheUnbekannt, setSpracheUnbekannt] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [laedt, setLaedt] = useState(false);
  const [sessionId, setSessionId] = useState("");

  const [userId, setUserId] = useState("");
  const [profilSprache, setProfilSprache] = useState("");
  const [lebensradStatus, setLebensradStatus] = useState<string | null>(null);
  const [lebensradNaechsteErinnerung, setLebensradNaechsteErinnerung] = useState<string | null>(null);
  const [zeigeLebensrad, setZeigeLebensrad] = useState(false);
  const [lebensradAnlass, setLebensradAnlass] = useState<LebensradAnlass>("onboarding");

  const [gespeichertAm, setGespeichertAm] = useState<string | null>(null);
  const [speichertGerade, setSpeichertGerade] = useState(false);
  const [speicherHinweis, setSpeicherHinweis] = useState("");

  const [kuendigungOffen, setKuendigungOffen] = useState(false);
  const [kuendigungLaeuft, setKuendigungLaeuft] = useState(false);
  const [kuendigungFehler, setKuendigungFehler] = useState("");
  const [kuendigung, setKuendigung] = useState<{ gekuendigt: boolean; endetAm: string | null; bestaetigtAm?: string } | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function ladeNutzer() {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData?.user?.id;
      if (!uid) return;
      setUserId(uid);

      const { data: profil } = await supabase
        .from("profiles")
        .select("lebensrad_status, preferred_lang, lebensrad_naechste_erinnerung")
        .eq("id", uid)
        .single();

      const status = profil?.lebensrad_status || "offen";
      setLebensradStatus(status);

      const gefundeneSprache = profil?.preferred_lang as string | undefined;
      if (gefundeneSprache) {
        setProfilSprache(gefundeneSprache);
      }

      const naechsteErinnerung = profil?.lebensrad_naechste_erinnerung as string | undefined;
      setLebensradNaechsteErinnerung(naechsteErinnerung || null);

      const erinnerungFaellig =
        status === "erledigt" &&
        !!naechsteErinnerung &&
        new Date(naechsteErinnerung) <= new Date();

      if (erinnerungFaellig) {
        localStorage.removeItem("aloris_chat");
        starteNeuesGespraech(gefundeneSprache || "en", true);
        return;
      }

      // 1. Gespeicherten Stand vom Server holen (gilt auf jedem Gerät)
      let serverStand: any = null;
      try {
        const res = await fetch("/api/gespraech");
        if (res.ok) {
          const d = await res.json();
          serverStand = d.stand;
        }
      } catch (e) {
        console.error("Gespeichertes Gespräch konnte nicht geladen werden:", e);
      }

      // 2. Stand aus diesem Browser nur nehmen, wenn er zu diesem Nutzer gehört
      let lokalerStand: any = null;
      try {
        const roh = localStorage.getItem("aloris_chat");
        if (roh) {
          const d = JSON.parse(roh);
          if (d.started && d.userId === uid) {
            lokalerStand = d;
          } else {
            localStorage.removeItem("aloris_chat");
          }
        }
      } catch (e) {
        console.error("Fehler beim Laden des Speichers:", e);
      }

      const serverNachrichten: Msg[] = Array.isArray(serverStand?.messages) ? serverStand.messages : [];
      const lokaleNachrichten: Msg[] = Array.isArray(lokalerStand?.messages) ? lokalerStand.messages : [];

      if (serverNachrichten.length > 0) {
        // Server hat den aktuellsten Stand -> dort weitermachen
        setSprache(serverStand.sprache || gefundeneSprache || "");
        setSessionId(serverStand.session_id || crypto.randomUUID());
        setMessages(serverNachrichten);
        setGespeichertAm(serverStand.gespeichert_am || null);
        setSpracheUnbekannt(false);
        setBereit(true);
      } else if (lokaleNachrichten.length > 0) {
        // Nur im Browser vorhanden (z. B. von vor dieser Umstellung) -> übernehmen
        const sid = lokalerStand.sessionId || crypto.randomUUID();
        setSprache(lokalerStand.sprache || gefundeneSprache || "");
        setSessionId(sid);
        setMessages(lokaleNachrichten);
        setSpracheUnbekannt(false);
        setBereit(true);
        try {
          const res = await fetch("/api/gespraech", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: lokaleNachrichten, sessionId: sid, sprache: lokalerStand.sprache || gefundeneSprache || "" }),
          });
          const d = await res.json();
          if (res.ok && d.gespeichertAm) setGespeichertAm(d.gespeichertAm);
        } catch (e) {
          console.error("Übernahme in den Server-Speicher fehlgeschlagen:", e);
        }
      } else if (gefundeneSprache) {
        starteNeuesGespraech(gefundeneSprache);
      } else {
        setSpracheUnbekannt(true);
      }
    }
    ladeNutzer();
  }, []);

  useEffect(() => {
    if (bereit) {
      localStorage.setItem(
        "aloris_chat",
        JSON.stringify({ started: true, sprache, messages, sessionId, userId: userId || undefined })
      );
    }
  }, [bereit, sprache, messages, sessionId, userId]);

  useEffect(() => {
    scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight);
  }, [messages, laedt]);

  useEffect(() => {
    if (!bereit || !userId || lebensradStatus === null || laedt) return;
    const userAntworten = messages.filter((m) => m.role === "user").length;
    if (userAntworten === 5 && lebensradStatus === "offen" && !zeigeLebensrad) {
      setLebensradAnlass("onboarding");
      setZeigeLebensrad(true);
    }
  }, [messages, bereit, userId, lebensradStatus, zeigeLebensrad, laedt]);

  async function starteNeuesGespraech(lang: string, erinnerungFaellig: boolean = false) {
    const neueSessionId = crypto.randomUUID();
    setSprache(lang);
    setSessionId(neueSessionId);
    setBereit(true);
    setSpracheUnbekannt(false);
    await starteBegruessung(neueSessionId, lang, erinnerungFaellig);
    if (erinnerungFaellig) {
      setLebensradAnlass("erinnerung");
      setZeigeLebensrad(true);
    } else {
      setLebensradAnlass("onboarding");
    }
  }

  async function spracheFestlegen() {
    const lang = spracheEingabe.trim();
    if (lang === "") return;

    setProfilSprache(lang);
    if (userId) {
      try {
        await fetch("/api/profile/sprache", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, lang }),
        });
      } catch (e) {
        console.error("Sprache (Profil) konnte nicht aktualisiert werden:", e);
      }
    }
    starteNeuesGespraech(lang);
  }

  async function starteBegruessung(sid: string, lang: string, erinnerungFaellig: boolean = false) {
    setLaedt(true);
    const startNachricht = { role: "user" as const, content: "Hallo" };
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [startNachricht],
          language: lang,
          sessionId: sid,
          lebensradErinnerungFaellig: erinnerungFaellig,
        }),
      });
      const data = await res.json();
      if (data.gespeichertAm) setGespeichertAm(data.gespeichertAm);
      setMessages([{ role: "assistant", content: data.reply || "Keine Antwort erhalten." }]);
    } catch (e) {
      console.error("Start-Fehler:", e);
      setMessages([{ role: "assistant", content: "Verbindungsfehler. Bitte erneut versuchen." }]);
    } finally {
      setLaedt(false);
    }
  }

  async function senden() {
    const text = input.trim();
    if (text === "" || laedt) return;

    const neueMessages: Msg[] = [...messages, { role: "user", content: text }];
    setMessages(neueMessages);
    setInput("");
    setLaedt(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: neueMessages,
          language: sprache,
          sessionId: sessionId
        }),
      });
      const data = await res.json();
      if (data.gespeichertAm) setGespeichertAm(data.gespeichertAm);
      setMessages([
        ...neueMessages,
        { role: "assistant", content: data.reply || data.error || "Keine Antwort erhalten." },
      ]);
    } catch (e) {
      console.error("Senden-Fehler:", e);
      setMessages([
        ...neueMessages,
        { role: "assistant", content: "Verbindungsfehler. Bitte erneut versuchen." },
      ]);
    } finally {
      setLaedt(false);
    }
  }

  async function weiterNachLebensrad(ereignis: "eingereicht" | "uebersprungen") {
    setZeigeLebensrad(false);
    const anlass = lebensradAnlass;

    if (ereignis === "uebersprungen" && userId) {
      try {
        await fetch("/api/lebensrad/skip", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId,
            modus: anlass === "onboarding" ? undefined : anlass,
          }),
        });
      } catch (e) {
        console.error("Lebensrad-Skip-Fehler:", e);
      }
    }

    if (ereignis === "eingereicht") {
      setLebensradStatus("erledigt");
    } else if (anlass === "onboarding") {
      setLebensradStatus("uebersprungen");
    }

    setLaedt(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages,
          language: sprache,
          sessionId,
          lebensradEreignis: ereignis,
          lebensradAnlass: anlass,
        }),
      });
      const data = await res.json();
      if (data.gespeichertAm) setGespeichertAm(data.gespeichertAm);
      setMessages([
        ...messages,
        { role: "assistant", content: data.reply || data.error || "Keine Antwort erhalten." },
      ]);
    } catch (e) {
      console.error("Lebensrad-Übergang-Fehler:", e);
      setMessages([
        ...messages,
        { role: "assistant", content: "Verbindungsfehler. Bitte erneut versuchen." },
      ]);
    } finally {
      setLaedt(false);
      setLebensradAnlass("onboarding");
    }
  }

  function lebensradManuellOeffnen() {
    setLebensradAnlass("manuell");
    setZeigeLebensrad(true);
    setSettingsOffen(false);
  }

  async function neuStarten() {
    localStorage.removeItem("aloris_chat");
    try {
      await fetch("/api/gespraech", { method: "DELETE" });
    } catch (e) {
      console.error("Alter Gesprächsstand konnte nicht gelöscht werden:", e);
    }
    setGespeichertAm(null);
    setMessages([]);
    setSessionId("");
    setSettingsOffen(false);
    setZeigeLebensrad(false);

    const erinnerungFaellig =
      lebensradStatus === "erledigt" &&
      !!lebensradNaechsteErinnerung &&
      new Date(lebensradNaechsteErinnerung) <= new Date();

    if (profilSprache) {
      starteNeuesGespraech(profilSprache, erinnerungFaellig);
    } else {
      setBereit(false);
      setSpracheUnbekannt(true);
    }
  }

  function formatSpeicherzeit(iso: string | null): string {
    if (!iso) return "";
    const d = new Date(iso);
    if (isNaN(d.getTime())) return "";
    const heute = new Date();
    const gleicherTag = d.toDateString() === heute.toDateString();
    return gleicherTag
      ? d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
      : d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  }

  async function speichernJetzt() {
    if (!bereit || messages.length === 0 || speichertGerade || laedt) return;
    setSpeichertGerade(true);
    setSpeicherHinweis("");
    try {
      const res = await fetch("/api/gespraech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages, sessionId, sprache }),
      });
      const d = await res.json();
      if (res.ok && d.gespeichertAm) {
        setGespeichertAm(d.gespeichertAm);
        setSpeicherHinweis("Gespeichert ✓");
      } else {
        setSpeicherHinweis("Nicht gespeichert");
      }
    } catch (e) {
      console.error("Speichern-Fehler:", e);
      setSpeicherHinweis("Nicht gespeichert");
    } finally {
      setSpeichertGerade(false);
      setTimeout(() => setSpeicherHinweis(""), 4000);
    }
  }

  async function kuendigungLaden() {
    try {
      const res = await fetch("/api/kuendigen");
      if (!res.ok) return;
      const d = await res.json();
      if (d.abo) setKuendigung({ gekuendigt: !!d.gekuendigt, endetAm: d.endetAm || null });
    } catch (e) {
      console.error("Kündigungs-Status nicht ladbar:", e);
    }
  }

  async function kuendigenBestaetigt() {
    setKuendigungLaeuft(true);
    setKuendigungFehler("");
    try {
      const res = await fetch("/api/kuendigen", { method: "POST" });
      const d = await res.json();
      if (res.ok && d.gekuendigt) {
        setKuendigung({ gekuendigt: true, endetAm: d.endetAm || null, bestaetigtAm: d.bestaetigtAm });
      } else {
        setKuendigungFehler(d.error || "Die Kündigung konnte nicht ausgeführt werden. Bitte versuche es später erneut.");
      }
    } catch (e) {
      console.error("Kündigungs-Fehler:", e);
      setKuendigungFehler("Verbindungsfehler. Bitte versuche es später erneut.");
    } finally {
      setKuendigungLaeuft(false);
    }
  }

  function formatDatum(iso: string | null | undefined): string {
    if (!iso) return "";
    const d = new Date(iso);
    return isNaN(d.getTime()) ? "" : d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  }

  async function abmelden() {
    await supabase.auth.signOut();
    localStorage.removeItem("aloris_chat");
    window.location.href = "/login";
  }

  const optionBtn = (aktiv: boolean) => ({
    flex: 1,
    padding: "8px",
    borderRadius: "8px",
    border: aktiv ? "2px solid #16302b" : "1px solid #ccc",
    background: aktiv ? "#16302b" : "#fff",
    color: aktiv ? "#fff" : "#333",
    cursor: "pointer",
    fontSize: "14px",
  });

  const zahnrad = (
    <button
      onClick={() => { setSettingsOffen(true); kuendigungLaden(); }}
      title="Einstellungen"
      style={{
        position: "absolute",
        top: "16px",
        right: "16px",
        background: "none",
        border: "none",
        fontSize: "22px",
        cursor: "pointer",
        color: "#16302b",
      }}
    >
      ⚙️
    </button>
  );

  const speicherKnopf = (
    <button
      onClick={speichernJetzt}
      disabled={speichertGerade || laedt}
      title={gespeichertAm ? `Zuletzt gespeichert: ${formatSpeicherzeit(gespeichertAm)} - antippen zum Speichern` : "Gespräch jetzt speichern"}
      style={{
        background: "none",
        border: "1px solid #b8860b",
        color: "#16302b",
        borderRadius: "14px",
        padding: "4px 10px",
        fontSize: "12px",
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {speichertGerade
        ? "Speichert…"
        : speicherHinweis
        ? speicherHinweis
        : gespeichertAm
        ? `💾 Gespeichert ${formatSpeicherzeit(gespeichertAm)}`
        : "💾 Gespräch speichern"}
    </button>
  );

  return (
    <div style={{ minHeight: "100vh", background: "#16302b", display: "flex", justifyContent: "center", alignItems: "center", fontFamily: "sans-serif", padding: "20px" }}>
      <style>{`
        @keyframes aloris-bounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
          40% { transform: translateY(-6px); opacity: 1; }
        }
        .aloris-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: #16302b;
          display: inline-block;
          animation: aloris-bounce 1.2s infinite ease-in-out;
        }
        input.aloris-input:-webkit-autofill,
        input.aloris-input:-webkit-autofill:hover,
        input.aloris-input:-webkit-autofill:focus {
          -webkit-text-fill-color: #1a1a1a !important;
          -webkit-box-shadow: 0 0 0px 1000px #ffffff inset !important;
          box-shadow: 0 0 0px 1000px #ffffff inset !important;
          caret-color: #1a1a1a !important;
        }
      `}</style>

      <div style={{ background: helligkeit, width: "100%", maxWidth: "800px", height: "85vh", borderRadius: "12px", boxShadow: "0 4px 20px rgba(0,0,0,0.3)", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" }}>

        <div style={{ padding: "20px", borderBottom: "1px solid #ddd", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: "8px" }}>
            <h1 style={{ margin: 0, fontSize: "20px", color: "#16302b", letterSpacing: "2px", fontWeight: "normal" }}>ALORIS</h1>
            <span style={{ fontSize: "10px", color: "#b8860b", fontWeight: 700, letterSpacing: "1px", textTransform: "uppercase" }}>AI Coach</span>
          </div>
          {bereit && (
            <>
              <div style={{ marginRight: "40px" }}>{speicherKnopf}</div>
              {zahnrad}
            </>
          )}
        </div>

        {spracheUnbekannt ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", padding: "40px", textAlign: "center" }}>
            <h1 style={{ color: "#16302b", marginBottom: "2px", fontSize: "28px", fontWeight: "300" }}>ALORIS</h1>
            <p style={{ textAlign: "center", color: "#b8860b", fontSize: "12px", fontWeight: 700, letterSpacing: "2px", marginTop: 0, marginBottom: "20px", textTransform: "uppercase" }}>
              AI Coach
            </p>
            <p style={{ marginBottom: "30px", color: "#666", fontSize: "16px" }}>Deutsch, English, Français, Español, العربية, ...</p>
            <input
              type="text"
              className="aloris-input"
              placeholder="..."
              value={spracheEingabe}
              onChange={(e) => setSpracheEingabe(e.target.value)}
              style={{ padding: "12px", width: "100%", maxWidth: "300px", borderRadius: "8px", border: "1px solid #ccc", marginBottom: "20px", fontSize: "16px", background: "#ffffff", color: "#1a1a1a", WebkitTextFillColor: "#1a1a1a", colorScheme: "light" }}
              onKeyDown={(e) => e.key === "Enter" && spracheFestlegen()}
            />
            <button
              onClick={spracheFestlegen}
              style={{ background: "#16302b", color: "#fff", padding: "12px 30px", border: "none", borderRadius: "8px", cursor: "pointer", fontSize: "16px" }}
            >
              Starten
            </button>
          </div>
        ) : !bereit ? (
          <div style={{ flex: 1, display: "flex", justifyContent: "center", alignItems: "center", color: "#16302b", fontSize: "14px" }}>
            ALORIS
          </div>
        ) : (
          <>
            <div style={{ flex: 1, overflowY: "auto", padding: "20px", fontSize: `${fontSize}px` }} ref={scrollRef}>
              {messages.map((m, i) => (
                <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", marginBottom: "20px" }}>
                  <div style={{
                    background: m.role === "user" ? "#16302b" : "#fff",
                    color: m.role === "user" ? "#fff" : "#333",
                    padding: "16px", borderRadius: "12px", maxWidth: "80%",
                    boxShadow: m.role === "assistant" ? "0 2px 10px rgba(0,0,0,0.05)" : "none",
                    lineHeight: "1.5"
                  }}>
                    {renderMitLinks(m.content, m.role === "user" ? "#cfe0da" : "#16302b")}
                  </div>
                </div>
              ))}

              {zeigeLebensrad && userId && (
                <LebensradKarte
                  userId={userId}
                  sprache={sprache}
                  onFertig={() => weiterNachLebensrad("eingereicht")}
                  onSpaeter={() => weiterNachLebensrad("uebersprungen")}
                />
              )}

              {laedt && (
                <div style={{ display: "flex", justifyContent: "flex-start" }}>
                  <div style={{ background: "#fff", padding: "16px", borderRadius: "12px", display: "flex", gap: "6px", alignItems: "center", boxShadow: "0 2px 10px rgba(0,0,0,0.05)" }}>
                    <span className="aloris-dot" style={{ animationDelay: "0s" }} />
                    <span className="aloris-dot" style={{ animationDelay: "0.2s" }} />
                    <span className="aloris-dot" style={{ animationDelay: "0.4s" }} />
                  </div>
                </div>
              )}
            </div>

            <div style={{ padding: "20px", borderTop: "1px solid #ddd", background: "rgba(255,255,255,0.5)" }}>
              <div style={{ display: "flex", gap: "10px" }}>
                <input
                  type="text"
                  className="aloris-input"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && senden()}
                  placeholder="Nachricht..."
                  style={{ flex: 1, padding: "15px", borderRadius: "8px", border: "1px solid #ccc", fontSize: "16px", background: "#ffffff", color: "#1a1a1a", WebkitTextFillColor: "#1a1a1a", colorScheme: "light" }}
                />
                <button
                  onClick={senden}
                  disabled={laedt || !input.trim()}
                  style={{ background: "#16302b", color: "#fff", border: "none", padding: "0 25px", borderRadius: "8px", cursor: "pointer" }}
                >
                  ➤
                </button>
              </div>
            </div>
          </>
        )}

        {settingsOffen && (
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.5)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 10 }}>
            <div style={{ background: "#fff", padding: "30px", borderRadius: "12px", width: "90%", maxWidth: "400px", maxHeight: "90%", overflowY: "auto" }}>
              <h3 style={{ marginTop: 0, color: "#16302b" }}>Einstellungen</h3>

              <p style={{ margin: "0 0 16px", fontSize: "13px", color: "#666" }}>
                {gespeichertAm ? `Gespräch zuletzt gespeichert: ${formatSpeicherzeit(gespeichertAm)}` : "Gespräch noch nicht gespeichert."}
              </p>

              <div style={{ marginBottom: "20px" }}>
                <label style={{ display: "block", marginBottom: "8px", fontWeight: "bold" }}>Schriftgröße</label>
                <input type="range" min="14" max="24" value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} style={{ width: "100%" }} />
              </div>

              <div style={{ marginBottom: "30px" }}>
                <label style={{ display: "block", marginBottom: "8px", fontWeight: "bold" }}>Hintergrund</label>
                <div style={{ display: "flex", gap: "10px" }}>
                  <button style={optionBtn(helligkeit === "#f2f1ec")} onClick={() => setHelligkeit("#f2f1ec")}>Hell</button>
                  <button style={optionBtn(helligkeit === "#e5e3d8")} onClick={() => setHelligkeit("#e5e3d8")}>Warm</button>
                </div>
              </div>

              <button onClick={speichernJetzt} disabled={speichertGerade || laedt} style={{ width: "100%", padding: "12px", background: "#16302b", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer", marginBottom: "10px" }}>{speichertGerade ? "Speichert…" : speicherHinweis || "Gespräch speichern"}</button>
              <button onClick={() => { setZeige("lebensrad"); setSettingsOffen(false); }} style={{ width: "100%", padding: "12px", background: "#eee", color: "#16302b", border: "1px solid #ccc", borderRadius: "8px", cursor: "pointer", marginBottom: "10px" }}>Mein Lebensrad</button>
              <button onClick={lebensradManuellOeffnen} style={{ width: "100%", padding: "12px", background: "#eee", color: "#16302b", border: "1px solid #ccc", borderRadius: "8px", cursor: "pointer", marginBottom: "10px" }}>Lebensrad neu ausfüllen</button>
              <button onClick={neuStarten} style={{ width: "100%", padding: "12px", background: "#d9534f", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer", marginBottom: "10px", fontWeight: "bold" }}>Gespräch neu starten</button>
              <button onClick={abmelden} style={{ width: "100%", padding: "12px", background: "#eee", color: "#16302b", border: "1px solid #ccc", borderRadius: "8px", cursor: "pointer", marginBottom: "10px" }}>Abmelden</button>
              {kuendigung?.gekuendigt ? (
                <p style={{ margin: "0 0 10px", fontSize: "13px", color: "#666", textAlign: "center" }}>
                  Dein Abo ist gekündigt{kuendigung.endetAm ? `. Du kannst ALORIS bis zum ${formatDatum(kuendigung.endetAm)} nutzen.` : "."}
                </p>
              ) : (
                <button onClick={() => { setKuendigungFehler(""); setKuendigungOffen(true); }} style={{ width: "100%", padding: "12px", background: "#fff", color: "#a33", border: "1px solid #d9534f", borderRadius: "8px", cursor: "pointer", marginBottom: "10px" }}>Abo kündigen</button>
              )}
              <button onClick={() => setSettingsOffen(false)} style={{ width: "100%", padding: "12px", background: "#eee", color: "#333", border: "none", borderRadius: "8px", cursor: "pointer" }}>Schließen</button>
            </div>
          </div>
        )}
      </div>

      <div style={{ position: "fixed", bottom: "10px", width: "100%", textAlign: "center", color: "rgba(255,255,255,0.5)", fontSize: "12px" }}>
        <span style={{ cursor: "pointer", margin: "0 10px" }} onClick={() => setZeige("impressum")}>Impressum</span> |
        <span style={{ cursor: "pointer", margin: "0 10px" }} onClick={() => setZeige("datenschutz")}>Datenschutz</span> |
        <span style={{ cursor: "pointer", margin: "0 10px" }} onClick={() => { setKuendigungFehler(""); setKuendigungOffen(true); kuendigungLaden(); }}>Kündigen</span> |
        <span style={{ cursor: "pointer", margin: "0 10px" }} onClick={abmelden}>Abmelden</span>
      </div>

      {kuendigungOffen && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.8)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 30, padding: "20px" }}>
          <div style={{ background: "#fff", padding: "30px", borderRadius: "12px", width: "100%", maxWidth: "420px", maxHeight: "90vh", overflowY: "auto" }}>
            {kuendigung?.gekuendigt ? (
              <>
                <h3 style={{ marginTop: 0, color: "#16302b" }}>Kündigung bestätigt</h3>
                <p style={{ color: "#333", lineHeight: 1.5 }}>
                  Deine Kündigung ist eingegangen{kuendigung.bestaetigtAm ? ` (${new Date(kuendigung.bestaetigtAm).toLocaleString("de-DE")})` : ""}.
                  {kuendigung.endetAm ? ` Du kannst ALORIS noch bis zum ${formatDatum(kuendigung.endetAm)} nutzen. Danach endet dein Zugang, und es wird nichts mehr abgebucht.` : " Dein Zugang endet zum Ende des bezahlten Zeitraums, danach wird nichts mehr abgebucht."}
                </p>
                <button onClick={() => setKuendigungOffen(false)} style={{ width: "100%", padding: "12px", background: "#16302b", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer" }}>Schließen</button>
              </>
            ) : (
              <>
                <h3 style={{ marginTop: 0, color: "#16302b" }}>Abo kündigen?</h3>
                <p style={{ color: "#333", lineHeight: 1.5 }}>
                  Wenn du jetzt kündigst, endet dein Abo zum Ende des bezahlten Zeitraums. Bis dahin kannst du ALORIS ganz normal weiter nutzen. Danach wird nichts mehr abgebucht.
                </p>
                {kuendigungFehler && <p style={{ color: "#a33", fontSize: "14px" }}>{kuendigungFehler}</p>}
                <button onClick={kuendigenBestaetigt} disabled={kuendigungLaeuft} style={{ width: "100%", padding: "12px", background: "#d9534f", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer", marginBottom: "10px", fontWeight: "bold" }}>
                  {kuendigungLaeuft ? "Einen Moment…" : "Jetzt kündigen"}
                </button>
                <button onClick={() => setKuendigungOffen(false)} disabled={kuendigungLaeuft} style={{ width: "100%", padding: "12px", background: "#eee", color: "#333", border: "none", borderRadius: "8px", cursor: "pointer" }}>Abbrechen</button>
              </>
            )}
          </div>
        </div>
      )}

      {zeige !== "" && (
         <div style={{ position: "fixed", top: 0, left: 0, right: 0, bottom: 0, background: "rgba(0,0,0,0.8)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 20 }}>
           <div style={{ background: "#fff", padding: "30px", borderRadius: "12px", width: "90%", maxWidth: "600px", maxHeight: "80vh", overflowY: "auto" }}>
             {zeige === "lebensrad" ? (
               <>
                 <h2 style={{ color: "#16302b" }}>Mein Lebensrad</h2>
                 <LebensradAnsicht userId={userId} sprache={sprache || profilSprache} />
               </>
             ) : (
               <>
                 <div style={{ display: "flex", gap: "10px", marginBottom: "20px" }}>
                   <button style={optionBtn(rechtSprache === "de")} onClick={() => setRechtSprache("de")}>Deutsch</button>
                   <button style={optionBtn(rechtSprache === "en")} onClick={() => setRechtSprache("en")}>English</button>
                 </div>
                 <h2 style={{ color: "#16302b" }}>
                   {zeige === "impressum"
                     ? (rechtSprache === "de" ? "Impressum" : "Legal Notice")
                     : (rechtSprache === "de" ? "Datenschutzerklärung" : "Privacy Policy")}
                 </h2>
                 <div style={{ color: "#333", whiteSpace: "pre-wrap", fontSize: "14px", lineHeight: "1.6" }}>
                   {zeige === "impressum"
                     ? (rechtSprache === "de" ? IMPRESSUM_DE : IMPRESSUM_EN)
                     : (rechtSprache === "de" ? DATENSCHUTZ_DE : DATENSCHUTZ_EN)}
                 </div>
               </>
             )}
             <button onClick={() => setZeige("")} style={{ marginTop: "20px", padding: "10px 20px", background: "#16302b", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer" }}>Schließen</button>
           </div>
         </div>
      )}
    </div>
  );
}
