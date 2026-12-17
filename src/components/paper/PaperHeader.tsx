import Link from "next/link";
import { CitationActions } from "@/components/citations/CitationActions";
import { ShareButton } from "@/components/share/ShareButton";
import { ThemeToggle } from "@/components/profiles/ThemeToggle";
import { originalWebUrl } from "@/lib/pdf/reader/source-link";
import type { PaperMeta } from "@/lib/library/papers";
import { CopySourceLinkButton } from "./CopySourceLinkButton";
import { PaperHeaderShell } from "./PaperHeaderShell";
import styles from "./PaperHeader.module.css";

interface PaperHeaderProps {
  topic: string;
  slug: string;
  meta: PaperMeta;
  view: "reader" | "canvas";
  sharedHref?: string;
  sharedCanvas?: boolean;
}

export function PaperHeader({
  topic,
  slug,
  meta,
  view,
  sharedHref,
  sharedCanvas = false,
}: PaperHeaderProps) {
  const paperHref = `/paper/${topic}/${slug}`;
  const sourceHref = originalWebUrl(meta.sourceUrl);
  const shared = sharedHref !== undefined;
  return (
    <PaperHeaderShell title={meta.title} shared={shared}>
      <div className={styles.utilityRow}>
        {shared ? (
          <span className={styles.back}>papernook</span>
        ) : (
          <Link href="/" className={styles.back}>
            <span aria-hidden="true">←</span>
            Library
          </Link>
        )}
        <nav className={styles.viewToggle} aria-label="Paper view">
          {sharedHref ? (
            <Link
              href={sharedHref}
              aria-current={view === "reader" ? "page" : undefined}
            >
              Reader
            </Link>
          ) : (
            <Link
              href={paperHref}
              aria-current={view === "reader" ? "page" : undefined}
            >
              Reader
            </Link>
          )}
          {shared ? (
            sharedCanvas && sharedHref ? (
              <Link
                href={`${sharedHref}?view=canvas`}
                aria-current={view === "canvas" ? "page" : undefined}
              >
                Canvas
              </Link>
            ) : (
              <button type="button" disabled>
                Canvas
              </button>
            )
          ) : (
            <Link
              href={`${paperHref}/canvas`}
              aria-current={view === "canvas" ? "page" : undefined}
            >
              Canvas
            </Link>
          )}
          {sourceHref && <a href={sourceHref}>Original</a>}
        </nav>
        <nav className={styles.actions} aria-label="Paper actions">
          <CopySourceLinkButton sourceUrl={meta.sourceUrl} />
          <span className={styles.theme}>
            <ThemeToggle />
          </span>
          {!shared && view === "canvas" && (
            <ShareButton topic={topic} slug={slug} />
          )}
          {shared ? (
            <button
              type="button"
              disabled
              title="Unavailable in a shared reading"
            >
              Cite
            </button>
          ) : (
            <CitationActions topic={topic} slug={slug} />
          )}
        </nav>
      </div>
      <div className={styles.identity}>
        <p className={styles.eyebrow}>
          Paper <span aria-hidden="true">/</span> {topic.replaceAll("-", " ")}
        </p>
        <h1 className={styles.title}>{meta.title}</h1>
        <div className={styles.meta}>
          <p className={styles.authors}>{meta.authors.join(", ")}</p>
          {(meta.year || meta.venue) && (
            <p className={styles.publication}>
              {[meta.year, meta.venue].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
      </div>
    </PaperHeaderShell>
  );
}
