"use client";

import type { ReactNode } from "react";
import { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, X } from "lucide-react";
import styles from "./PaperHeader.module.css";

interface PaperHeaderShellProps {
  title: string;
  shared: boolean;
  children: ReactNode;
}

/**
 * Wraps PaperHeader so desktop and tablet (> 640px) render the full editorial
 * header unchanged, while phone viewports (<= 640px) get a single compact bar
 * whose title/button toggles the full details and actions panel on demand.
 */
export function PaperHeaderShell({
  title,
  shared,
  children,
}: PaperHeaderShellProps) {
  const [open, setOpen] = useState(false);
  const bodyId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  return (
    <header
      className={styles.header}
      data-phone-open={open ? "true" : undefined}
    >
      <div className={styles.phoneBar}>
        {shared ? (
          <span className={styles.phoneBrand}>papernook</span>
        ) : (
          <Link
            href="/"
            className={styles.phoneBack}
            aria-label="Back to library"
          >
            <ArrowLeft size={19} aria-hidden="true" />
          </Link>
        )}
        <button
          type="button"
          className={styles.phoneTitleBtn}
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls={bodyId}
        >
          <span>{title}</span>
        </button>
        <button
          ref={toggleRef}
          type="button"
          className={styles.phoneDetailsBtn}
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          aria-controls={bodyId}
          aria-label={open ? "Hide paper details" : "Show paper details"}
        >
          {open ? (
            <X size={18} aria-hidden="true" />
          ) : (
            <ChevronDown size={18} aria-hidden="true" />
          )}
        </button>
      </div>
      <div id={bodyId} className={styles.headerBody}>
        {children}
      </div>
    </header>
  );
}
