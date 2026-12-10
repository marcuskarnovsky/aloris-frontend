import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

// Verschlüsselt Gesprächsinhalte (AES-256-GCM) bevor sie in die Datenbank kommen.
// Der Schlüssel steht NUR in Vercel (Umgebungsvariable GESPRAECH_SCHLUESSEL, 64 Hex-Zeichen),
// nie in der Datenbank. Wer nur die Datenbank sieht, sieht nur unlesbaren Text.
const PRAEFIX = "enc:v1:";

function schluessel(): Buffer | null {
  const hex = process.env.GESPRAECH_SCHLUESSEL;
  if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) return null;
  return Buffer.from(hex, "hex");
}

export function verschluesselungAktiv(): boolean {
  return schluessel() !== null;
}

export function verschluessle(klartext: string): string {
  const key = schluessel();
  if (!key) return klartext;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const daten = Buffer.concat([c.update(klartext, "utf8"), c.final()]);
  const tag = c.getAuthTag();
  return PRAEFIX + Buffer.concat([iv, tag, daten]).toString("base64");
}

// Alte, unverschlüsselte Einträge werden unverändert zurückgegeben.
export function entschluessle(text: string): string {
  if (typeof text !== "string" || !text.startsWith(PRAEFIX)) return text;
  const key = schluessel();
  if (!key) throw new Error("GESPRAECH_SCHLUESSEL fehlt, Gespräch kann nicht entschlüsselt werden.");
  const roh = Buffer.from(text.slice(PRAEFIX.length), "base64");
  const d = createDecipheriv("aes-256-gcm", key, roh.subarray(0, 12));
  d.setAuthTag(roh.subarray(12, 28));
  return Buffer.concat([d.update(roh.subarray(28)), d.final()]).toString("utf8");
}
