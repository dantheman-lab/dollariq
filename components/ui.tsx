"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { IconAlert, IconBan, IconCheck, IconInfo, IconX } from "./Icons";

// ---------- Toasts ----------
type Toast = { id: number; text: string; kind: "ok" | "error" };
const ToastCtx = createContext<(text: string, kind?: "ok" | "error") => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: "ok" | "error" = "ok") => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === "error" ? 6000 : 2800);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind === "error" ? "error" : ""}`}>{t.text}</div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------- Modal ----------
export function Modal({ title, onClose, children, footer, wide }: {
  title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={wide ? { maxWidth: 680 } : undefined}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><IconX /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

/** Small confirm dialog for deletes. */
export function ConfirmDelete({ what, onCancel, onConfirm, detail }: {
  what: string; detail?: string; onCancel: () => void; onConfirm: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      title={`Delete ${what}?`}
      onClose={onCancel}
      footer={
        <>
          <button onClick={onCancel}>Cancel</button>
          <button className="danger-solid" disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); } }}>
            {busy ? "Deleting…" : "Delete"}
          </button>
        </>
      }
    >
      <p className="muted">{detail ?? "This can't be undone."}</p>
    </Modal>
  );
}

// ---------- Progress ----------
export function Progress({ value, status, thick, marker }: {
  value: number; status?: "ok" | "warning" | "over"; thick?: boolean; marker?: number;
}) {
  const w = Math.max(0, Math.min(1, value)) * 100;
  const cls = status === "over" ? "over" : status === "warning" ? "warn" : "";
  return (
    <div className={`bar ${cls} ${thick ? "thick" : ""}`} role="progressbar" aria-valuenow={Math.round(w)} aria-valuemin={0} aria-valuemax={100}>
      <div style={{ width: `${w}%` }} />
      {marker !== undefined && marker > 0 && marker < 1 && <span className="marker" style={{ left: `${marker * 100}%` }} />}
    </div>
  );
}

// ---------- Callout ----------
export function Callout({ kind, title, children }: { kind: "good" | "caution" | "bad" | "info"; title?: string; children?: ReactNode }) {
  const Icon = kind === "good" ? IconCheck : kind === "bad" ? IconBan : kind === "caution" ? IconAlert : IconInfo;
  return (
    <div className={`callout ${kind}`}>
      <Icon />
      <div>
        {title && <strong>{title}</strong>}
        {children}
      </div>
    </div>
  );
}

export function MoneyInput({ value, onChange, id, placeholder, autoFocus, required }: {
  value: string; onChange: (v: string) => void; id?: string; placeholder?: string; autoFocus?: boolean; required?: boolean;
}) {
  return (
    <div className="money-input">
      <span>$</span>
      <input id={id} inputMode="decimal" value={value} placeholder={placeholder ?? "0.00"} autoFocus={autoFocus} required={required}
        onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

export function Spinner() {
  return <div className="loading-screen"><div className="spinner" aria-label="Loading" /></div>;
}

// ---------- Category colors ----------
const PALETTE = ["#0f8a6c", "#2e5ea8", "#d38a2e", "#c2412d", "#7c5cc4", "#1f9bb4", "#b2487a", "#5f7d2b", "#8a6a4f", "#4b5d7a", "#e07a5f", "#3d9970", "#6c757d", "#a05195"];
const FIXED: Record<string, string> = {
  Housing: "#2e5ea8", Groceries: "#0f8a6c", Dining: "#d38a2e", Transportation: "#1f9bb4", Utilities: "#7c5cc4",
  Entertainment: "#b2487a", Shopping: "#c2412d", Health: "#3d9970", Education: "#4b5d7a", Subscriptions: "#a05195",
  "Personal care": "#e07a5f", Travel: "#5f7d2b", Gifts: "#8a6a4f", Other: "#6c757d",
};
export function catColor(category: string): string {
  if (FIXED[category]) return FIXED[category];
  let h = 0;
  for (const ch of category) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
export function CatDot({ category, size = 36 }: { category: string; size?: number }) {
  const c = catColor(category);
  return (
    <span className="cat-dot" style={{ background: `${c}1a`, color: c, width: size, height: size }} aria-hidden>
      {category.slice(0, 2).toUpperCase()}
    </span>
  );
}
