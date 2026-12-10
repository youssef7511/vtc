"use client";

import { ArrowUpRight } from "lucide-react";
import { useState } from "react";

export function ContactForm() {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  return <form className="landing-form" onSubmit={async (event) => {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    setBusy(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/contact", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Le message n’a pas pu être envoyé.");
      form.reset();
      setFeedback({ text: "Message reçu. L’équipe Kours vous répondra par e-mail." });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Le message n’a pas pu être envoyé.", error: true });
    } finally { setBusy(false); }
  }}>
    <div className="landing-form-grid">
      <label>Nom<input name="name" required minLength={2} maxLength={80} autoComplete="name" /></label>
      <label>Adresse e-mail<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
    </div>
    <label>Sujet<select name="subject">
      <option>Utiliser Kours</option><option>Devenir chauffeur</option><option>Autre question</option>
    </select></label>
    <label>Message<textarea name="message" required minLength={10} maxLength={1500} rows={4} /></label>
    <div className="landing-honey" aria-hidden="true"><label>Site web<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
    {feedback && <p className={feedback.error ? "error-banner" : "landing-success"} role={feedback.error ? "alert" : "status"}>{feedback.text}</p>}
    <button type="submit" className="button primary" disabled={busy}>{busy ? "Envoi en cours…" : "Envoyer le message"}<ArrowUpRight size={17} /></button>
  </form>;
}
