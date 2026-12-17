"use client";

import { useState, useSyncExternalStore } from "react";
import styles from "./AddPaperBox.module.css";
import { submitCapture } from "@/lib/capture/browser/submit";

/**
 * Zero-setup capture: paste any paper URL and go. Navigates to the same
 * /add pipeline the Shortcut and bookmarklet use, so the confirmation page
 * (topic proposal, tags, accept) is identical everywhere.
 */

interface AddPaperBoxProps {
  captureToken: string;
}

function subscribePhone(onChange: () => void): () => void {
  const query = window.matchMedia("(max-width: 640px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function isPhoneViewport(): boolean {
  return window.matchMedia("(max-width: 640px)").matches;
}

export function AddPaperBox({ captureToken }: AddPaperBoxProps) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const compact = useSyncExternalStore(
    subscribePhone,
    isPhoneViewport,
    () => false,
  );

  function submit(): void {
    const trimmed = url.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    submitCapture("/add", captureToken, trimmed);
  }

  return (
    <div className={styles.root}>
      <input
        className={styles.input}
        type="url"
        inputMode="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder={
          compact
            ? "Paste paper URL (arXiv, PDF)…"
            : "Paste a paper link (arxiv, PDF, publisher page)…"
        }
        aria-label="Paper URL to add"
        disabled={busy}
        onKeyDown={(e) => {
          if (e.key === "Enter") submit();
        }}
      />
      <button
        type="button"
        className={styles.button}
        onClick={submit}
        disabled={busy || url.trim().length === 0}
      >
        {busy ? "Fetching & analyzing…" : "Add paper"}
      </button>
    </div>
  );
}
