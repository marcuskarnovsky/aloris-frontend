"use client";
import { useState, KeyboardEvent, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { t, getStoredLang, isRtl, type UiLang } from "@/lib/i18n";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
"use client";
import { useState, KeyboardEvent, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { t, getStoredLang, isRtl, type UiLang } from "@/lib/i18n";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lang, setLang] = useState<UiLang>("en");

  useEffect(() => {
    setLang(getStoredLang());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const hash = window.location.hash;
    if (!hash.includes("access_token")) return;

    const params = new URLSearchParams(hash.substring(1));
    const access_token = params.get("access_token");
    const refresh_token = params.get("refresh_token");

    if (access_token && refresh_token) {
      supabase.auth
        .setSession({ access_token, refresh_token })
        .then(({ error }) => {
          if (!error) {
            window.location.href = "/set-password";
          } else {
            console.error("Sitzung konnte nicht gesetzt werden:", error.message);
          }
        });
    }
  }, []);

  async function handleLogin() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      window.location.replace("/dashboard");
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") handleLogin();
  };

  return (
    <div dir={isRtl(lang) ? "rtl" : "ltr"} style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh", background: "#16302b" }}>
      <style>{`
        input.aloris-input:-webkit-autofill,
        input.aloris-input:-webkit-autofill:hover,
        input.aloris-input:-webkit-autofill:focus {
          -webkit-text-fill-color: #1a1a1a !important;
          -webkit-box-shadow: 0 0 0px 1000px #ffffff inset !important;
          box-shadow: 0 0 0px 1000px #ffffff inset !important;
          caret-color: #1a1a1a !important;
        }
      `}</style>
      <div style={{ background: "#f2f1ec", padding: "40px", borderRadius: "12px", width: "100%", maxWidth: "400px", boxShadow: "0 4px 20px rgba(0,0,0,0.3)", position: "relative" }}>

        <h1 style={{ color: "#16302b", textAlign: "center", marginBottom: "2px" }}>{t(lang, "appName")}</h1>
        <p style={{ textAlign: "center", color: "#b8860b", fontSize: "12px", fontWeight: 700, letterSpacing: "2px", marginTop: 0, marginBottom: "28px", textTransform: "uppercase" }}>
          AI Coach
        </p>
        <input
          type="email"
          className="aloris-input"
          placeholder={t(lang, "login_email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={handleKeyDown}
          style={{ width: "100%", padding: "12px", marginBottom: "15px", borderRadius: "8px", border: "1px solid #ccc", background: "#ffffff", color: "#1a1a1a", WebkitTextFillColor: "#1a1a1a", colorScheme: "light" }}
        />
        <input
          type="password"
          className="aloris-input"
          placeholder={t(lang, "login_password")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={handleKeyDown}
          style={{ width: "100%", padding: "12px", marginBottom: "25px", borderRadius: "8px", border: "1px solid #ccc", background: "#ffffff", color: "#1a1a1a", WebkitTextFillColor: "#1a1a1a", colorScheme: "light" }}
        />
        <button
          type="button"
          onClick={handleLogin}
          disabled={loading}
          style={{ width: "100%", padding: "12px", background: "#16302b", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer" }}
        >
          {loading ? t(lang, "login_loading") : t(lang, "login_signIn")}
        </button>
        {error && <p style={{ color: "#d9534f", marginTop: "15px", textAlign: "center" }}>{error}</p>}
      </div>
    </div>
  );
}

  useEffect(() => {
    setLang(getStoredLang());
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const hash = window.location.hash;
    if (!hash.includes("access_token")) return;

    const params = new URLSearchParams(hash.substring(1));
    const access_token = params.get("access_token");
    const refresh_token = params.get("refresh_token");

    if (access_token && refresh_token) {
      supabase.auth
        .setSession({ access_token, refresh_token })
        .then(({ error }) => {
          if (!error) {
            window.location.href = "/set-password";
          } else {
            console.error("Sitzung konnte nicht gesetzt werden:", error.message);
          }
        });
    }
  }, []);

  async function handleLogin() {
    setLoading(true);
    setError("");

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      window.location.replace("/dashboard");
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") handleLogin();
  };

  return (
    <div dir={isRtl(lang) ? "rtl" : "ltr"} style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh", background: "#16302b" }}>
      <div style={{ background: "#f2f1ec", padding: "40px", borderRadius: "12px", width: "100%", maxWidth: "400px", boxShadow: "0 4px 20px rgba(0,0,0,0.3)", position: "relative" }}>

        <h1 style={{ color: "#16302b", textAlign: "center", marginBottom: "30px" }}>{t(lang, "appName")}</h1>
        <input
          type="email"
          placeholder={t(lang, "login_email")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={handleKeyDown}
          style={{ width: "100%", padding: "12px", marginBottom: "15px", borderRadius: "8px", border: "1px solid #ccc", background: "#ffffff", color: "#1a1a1a", WebkitTextFillColor: "#1a1a1a", colorScheme: "light" }}
        />
        <input
          type="password"
          placeholder={t(lang, "login_password")}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={handleKeyDown}
          style={{ width: "100%", padding: "12px", marginBottom: "25px", borderRadius: "8px", border: "1px solid #ccc", background: "#ffffff", color: "#1a1a1a", WebkitTextFillColor: "#1a1a1a", colorScheme: "light" }}
        />
        <button
          type="button"
          onClick={handleLogin}
          disabled={loading}
          style={{ width: "100%", padding: "12px", background: "#16302b", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer" }}
        >
          {loading ? t(lang, "login_loading") : t(lang, "login_signIn")}
        </button>
        {error && <p style={{ color: "#d9534f", marginTop: "15px", textAlign: "center" }}>{error}</p>}
      </div>
    </div>
  );
}