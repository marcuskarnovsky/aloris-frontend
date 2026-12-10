import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

const supabaseUrl = "https://lrgoqzwhbmgyiouhbzem.supabase.co";
const supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxyZ29xendoYm1neWlvdWhiemVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk3Nzg1NTMsImV4cCI6MjA5NTM1NDU1M30.w4Ihoa_sCV53jFcG5zOZi_-hzlB-G8EwuTRAE3s9H7k";

// Server-Client mit der Anmeldung des Nutzers (aus den Cookies).
// Dient NUR dazu, serverseitig sicher festzustellen, WER angemeldet ist.
// Gespeichert wird danach über den Admin-Client mit der hier geprüften Nutzer-ID.
export async function holeAngemeldetenNutzer(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        // In Route-Handlern nichts zurückschreiben: die Middleware erneuert die Anmeldung.
        setAll() {},
      },
    });
    const { data } = await supabase.auth.getUser();
    return data?.user?.id ?? null;
  } catch (e) {
    console.error("Nutzer konnte nicht ermittelt werden:", e);
    return null;
  }
}
