"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Footer from "@/components/Footer";
import { LogoMark } from "@/components/Logo";
import { IconCheck } from "@/components/Icons";
import { getSupabase, supabaseConfigured } from "@/lib/supabase";
import { useSession } from "@/lib/useSession";

export default function LoginPage() {
  const router = useRouter();
  const { session } = useSession();
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (session) router.replace("/dashboard");
  }, [session, router]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (mode === "signup" && password.length < 8) return setError("Use at least 8 characters for your password.");
    setBusy(true);
    const sb = getSupabase();
    try {
      if (mode === "forgot") {
        // Supabase emails a one-time link that signs the user in on /reset-password to choose a new password.
        const { error: err } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/reset-password` });
        if (err) throw err;
        // Same message whether or not the email has an account, so the form can't be used to check who's signed up.
        setNotice("If an account uses that email, a reset link is on its way. Check your inbox (and spam).");
        return;
      }
      if (mode === "signin") {
        const { error: err } = await sb.auth.signInWithPassword({ email: email.trim(), password });
        if (err) throw err;
        router.replace("/dashboard");
      } else {
        const { data, error: err } = await sb.auth.signUp({
          email: email.trim(),
          password,
          options: { data: { display_name: name.trim() || null } },
        });
        if (err) throw err;
        if (data.session) {
          await sb.from("profiles").upsert({ id: data.session.user.id, display_name: name.trim() || null });
          router.replace("/dashboard");
        } else {
          setNotice("Account created. Check your email to confirm it, then sign in.");
          setMode("signin");
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg === "Invalid login credentials" ? "That email and password don't match an account." : msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <div className="auth" style={{ flex: 1, minHeight: 0 }}>
        <section className="auth-art">
          <div className="brand" style={{ padding: 0 }}>
            <LogoMark size={38} onDark />
            <span>Dollar<span className="iq">IQ</span></span>
          </div>
          <div>
            <h1>Know what a purchase really costs you — before you make it.</h1>
            <p>DollarIQ connects your spending, budgets and goals so every decision comes with the full picture.</p>
            <div className="auth-points">
              <div><IconCheck /><span><b>Can I Buy This?</b> See how a purchase hits your budget, balances, emergency cushion and goals.</span></div>
              <div><IconCheck /><span><b>Budgets & goals</b> that update the moment you log a transaction.</span></div>
              <div><IconCheck /><span><b>Smart Shopping</b> to compare prices and keep groceries on budget.</span></div>
            </div>
          </div>
          <p className="tiny" style={{ color: "#7fa3b5" }}>Your data is private to your account.</p>
        </section>

        <section className="auth-form">
          <div className="card">
            <h2 style={{ fontSize: 24 }}>{mode === "signin" ? "Welcome back" : mode === "forgot" ? "Reset your password" : "Create your account"}</h2>
            <p className="muted mt-8">{mode === "signin" ? "Sign in to pick up where you left off." : mode === "forgot" ? "Enter your email and we'll send you a link to choose a new password." : "It takes less than a minute."}</p>

            {!supabaseConfigured ? (
              <div className="callout caution mt-16">
                <div>
                  <strong>Supabase isn&apos;t connected yet</strong>
                  Copy <code>.env.example</code> to <code>.env.local</code>, add your Supabase URL and anon key, then restart the dev server.
                </div>
              </div>
            ) : (
              <form onSubmit={submit} className="stack mt-16" style={{ gap: 14 }}>
                {mode === "signup" && (
                  <label className="field">First name
                    <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Alex" autoComplete="given-name" />
                  </label>
                )}
                <label className="field">Email
                  <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
                </label>
                {mode !== "forgot" && (
                  <label className="field">
                    <span className="row between">Password
                      {mode === "signin" && <a href="#" className="small" style={{ fontWeight: 500 }} onClick={(e) => { e.preventDefault(); setMode("forgot"); setError(null); setNotice(null); }}>Forgot password?</a>}
                    </span>
                    <input type="password" required value={password} onChange={(e) => setPassword(e.target.value)}
                      autoComplete={mode === "signin" ? "current-password" : "new-password"} />
                    {mode === "signup" && <span className="hint">At least 8 characters.</span>}
                  </label>
                )}
                {error && <div className="form-error">{error}</div>}
                {notice && <div className="callout good"><div>{notice}</div></div>}
                <button className="primary" disabled={busy} type="submit" style={{ padding: "11px 16px" }}>
                  {busy ? "Please wait…" : mode === "signin" ? "Sign in" : mode === "forgot" ? "Send reset link" : "Create account"}
                </button>
              </form>
            )}

            <p className="small muted mt-16" style={{ textAlign: "center" }}>
              {mode === "signin" ? "New to DollarIQ? " : mode === "forgot" ? "Remembered it? " : "Already have an account? "}
              <a href="#" onClick={(e) => { e.preventDefault(); setMode(mode === "signin" ? "signup" : "signin"); setError(null); setNotice(null); }}>
                {mode === "signin" ? "Create an account" : "Back to sign in"}
              </a>
            </p>
          </div>
        </section>
      </div>
      <Footer />
    </div>
  );
}
