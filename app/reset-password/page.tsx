"use client";

/**
 * Landing page for the password-reset email. Supabase's link signs the user in with a one-time
 * recovery session (read from the URL by supabase-js); here they choose a new password.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import Footer from "@/components/Footer";
import { LogoMark } from "@/components/Logo";
import { getSupabase } from "@/lib/supabase";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [ready, setReady] = useState<"checking" | "yes" | "no">("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const sb = getSupabase();
    // The recovery session arrives a moment after load, as a PASSWORD_RECOVERY event.
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || (session && event === "SIGNED_IN")) setReady("yes");
    });
    sb.auth.getSession().then(({ data: d }) => { if (d.session) setReady("yes"); });
    const t = setTimeout(() => setReady((r) => (r === "checking" ? "no" : r)), 4000);
    return () => { data.subscription.unsubscribe(); clearTimeout(t); };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) return setError("Use at least 8 characters.");
    if (password !== confirm) return setError("The two passwords don't match.");
    setBusy(true); setError(null);
    const { error: err } = await getSupabase().auth.updateUser({ password });
    setBusy(false);
    if (err) return setError(err.message);
    router.replace("/dashboard");
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }}>
      <div style={{ flex: 1, display: "grid", placeItems: "center", padding: 24 }}>
        <div className="card" style={{ width: "100%", maxWidth: 420 }}>
          <div className="row" style={{ gap: 10, marginBottom: 14 }}><LogoMark size={34} /><strong style={{ fontSize: 18 }}>Dollar<span style={{ color: "var(--brand)" }}>IQ</span></strong></div>
          <h2 style={{ fontSize: 22 }}>Choose a new password</h2>
          {ready === "checking" && <p className="muted mt-8">Checking your reset link…</p>}
          {ready === "no" && (
            <div className="mt-12">
              <p className="muted">This reset link is invalid or has expired. Links work once and expire after an hour.</p>
              <Link className="btn primary mt-16" href="/login">Back to sign in</Link>
            </div>
          )}
          {ready === "yes" && (
            <form onSubmit={submit} className="stack mt-16" style={{ gap: 14 }}>
              <label className="field">New password
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus />
                <span className="hint">At least 8 characters.</span>
              </label>
              <label className="field">Confirm new password
                <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
              </label>
              {error && <div className="form-error">{error}</div>}
              <button className="primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save new password"}</button>
            </form>
          )}
        </div>
      </div>
      <Footer />
    </div>
  );
}
