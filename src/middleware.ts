import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

const supabaseUrl = "https://lrgoqzwhbmgyiouhbzem.supabase.co";
const supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxyZ29xendoYm1neWlvdWhiemVtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk3Nzg1NTMsImV4cCI6MjA5NTM1NDU1M30.w4Ihoa_sCV53jFcG5zOZi_-hzlB-G8EwuTRAE3s9H7k";

const PUBLIC_PATHS = ["/login", "/start", "/set-password", "/activate", "/api/checkout", "/api/activate", "/api/webhooks/stripe", "/api/keepalive", "/api/health"];

function createSupabaseForMiddleware(request: NextRequest) {
  let response = NextResponse.next({ request: { headers: request.headers } });
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request: { headers: request.headers } });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
        // Verhindert, dass ein Zwischenspeicher (CDN) die Anmeldung eines Nutzers an andere ausliefert
        Object.entries(headers ?? {}).forEach(([key, value]) => {
          response.headers.set(key, value);
        });
      },
    },
  });
  return { supabase, getResponse: () => response };
}


// WICHTIG: Wenn Supabase beim Prüfen die Anmeldung erneuert, steht das neue Token
// in den Cookies der "normalen" Antwort. Bei einer Weiterleitung gingen diese
// Cookies bisher verloren - das alte Token war dann verbraucht und der Nutzer
// wurde beim nächsten Aufruf abgemeldet. Darum werden sie hier mitgegeben.
function leiteWeiter(url: URL, getResponse: () => NextResponse) {
  const redirect = NextResponse.redirect(url);
  const quelle = getResponse();
  quelle.cookies.getAll().forEach((cookie) => {
    redirect.cookies.set(cookie);
  });
  ["cache-control", "expires", "pragma"].forEach((name) => {
    const wert = quelle.headers.get(name);
    if (wert) redirect.headers.set(name, wert);
  });
  return redirect;
}

export async function middleware(request: NextRequest) {
  // Sonderfall Root-Pfad: eingeloggte aktive Nutzer -> Dashboard,
  // alle anderen (neue Besucher, nicht aktivierte Accounts) -> /start
  if (request.nextUrl.pathname === "/") {
    const { supabase, getResponse } = createSupabaseForMiddleware(request);
    const { data: { user } } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("is_active")
        .eq("id", user.id)
        .single();

      if (profile?.is_active) {
        return leiteWeiter(new URL("/dashboard", request.url), getResponse);
      }
    }

    return leiteWeiter(new URL("/start", request.url), getResponse);
  }

  const isPublicPath = PUBLIC_PATHS.some((path) =>
    request.nextUrl.pathname.startsWith(path)
  );

  if (isPublicPath) {
    if (request.nextUrl.pathname.startsWith("/login")) {
      const { supabase, getResponse } = createSupabaseForMiddleware(request);
      const { data: { user } } = await supabase.auth.getUser();

      if (user) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("is_active")
          .eq("id", user.id)
          .single();

        if (profile?.is_active) {
          return leiteWeiter(new URL("/dashboard", request.url), getResponse);
        }
      }
      return getResponse();
    }

    return NextResponse.next();
  }

  const { supabase, getResponse } = createSupabaseForMiddleware(request);
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Nicht angemeldet." }, { status: 401 });
    }
    return leiteWeiter(new URL("/login", request.url), getResponse);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("is_active")
    .eq("id", user.id)
    .single();

  if (!profile?.is_active) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Konto nicht aktiv." }, { status: 403 });
    }
    return leiteWeiter(new URL("/login?status=inactive", request.url), getResponse);
  }

  return getResponse();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};