import { AnthropicBedrock } from "@anthropic-ai/bedrock-sdk";

// Gemeinsamer Bedrock-Client für alle drei Claude-Modelle.
// Nutzt automatisch die AWS-Zugangsdaten aus den Umgebungsvariablen
// (AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY), die in Vercel als
// Environment Variables hinterlegt werden (folgt im nächsten Schritt,
// nach der IAM-Einrichtung).
export const bedrock = new AnthropicBedrock({
  awsRegion: process.env.AWS_REGION || "eu-central-1",
});

// EU-Cross-Region-Inferenzprofile (nicht die "Global"-Varianten!).
// Diese IDs entsprechen dem, was in der Bedrock-Konsole unter
// "3. Inferenz" als "EU Anthropic Claude ..." ausgewählt wurde -
// garantieren, dass Anfragen ausschließlich innerhalb der EU
// verarbeitet werden.
export const CLAUDE_MODELLE = {
  haiku: "eu.anthropic.claude-haiku-4-5-20251001-v1:0",
  sonnet: "eu.anthropic.claude-sonnet-5",
  opus: "eu.anthropic.claude-opus-4-8",
} as const;
