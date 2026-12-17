"use client";

import type { ReactNode } from "react";
import { useId, useState } from "react";
import Link from "next/link";
import { SlidersHorizontal, X } from "lucide-react";
import styles from "./LibraryFiltersMobile.module.css";

interface LibraryFiltersMobileProps {
  topics: string[];
  tags: string[];
  activeTopic: string | null;
  activeTag: string | null;
  inboxCount: number;
  exportSlot?: ReactNode;
}

/**
 * Compact phone-only (<= 640px) topic strip and collapsible filter panel so
 * papers appear above the fold without pushing the sidebar onto two screens.
 */
export function LibraryFiltersMobile({
  topics,
  tags,
  activeTopic,
  activeTag,
  inboxCount,
  exportSlot,
}: LibraryFiltersMobileProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const hasSecondary = tags.length > 0 || Boolean(exportSlot);
  const activeCount = activeTag ? 1 : 0;

  return (
    <div className={styles.root}>
      <div className={styles.bar}>
        <nav className={styles.topicStrip} aria-label="Topics">
          <Link
            href="/"
            className={
              activeTopic === null && activeTag === null
                ? styles.chipActive
                : styles.chip
            }
            aria-current={activeTopic === null ? "page" : undefined}
          >
            All papers
          </Link>
          {inboxCount > 0 && (
            <Link
              href="/?topic=_inbox"
              className={
                activeTopic === "_inbox"
                  ? styles.inboxChipActive
                  : styles.inboxChip
              }
              aria-current={activeTopic === "_inbox" ? "page" : undefined}
            >
              Inbox · {inboxCount}
            </Link>
          )}
          {topics.map((topic, index) => {
            const encodedTopic = encodeURIComponent(topic);
            return (
              <Link
                key={`topic-${index}`}
                href={`/?topic=${encodedTopic}`}
                className={
                  activeTopic === topic ? styles.chipActive : styles.chip
                }
                aria-current={activeTopic === topic ? "page" : undefined}
              >
                {topic}
              </Link>
            );
          })}
        </nav>

        {hasSecondary && (
          <button
            type="button"
            className={
              open || activeCount > 0
                ? styles.filterBtnActive
                : styles.filterBtn
            }
            onClick={() => setOpen((current) => !current)}
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={open ? "Hide filters" : "Show filters"}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>Filters</span>
            {activeCount > 0 && (
              <span
                className={styles.badge}
                aria-label={`${activeCount} active`}
              >
                {activeCount}
              </span>
            )}
          </button>
        )}
      </div>

      {activeTag && (
        <div className={styles.activeRow}>
          <Link href="/" className={styles.clearChip}>
            <span>Tag: {activeTag}</span>
            <X size={14} aria-hidden="true" />
          </Link>
        </div>
      )}

      {open && hasSecondary && (
        <div
          id={panelId}
          className={styles.panel}
          role="region"
          aria-label="Library filters"
        >
          {tags.length > 0 && (
            <nav className={styles.section} aria-label="Tags">
              <div className={styles.sectionHeader}>
                <h2 className={styles.sectionTitle}>Tags</h2>
                {activeTag && (
                  <Link
                    href="/"
                    className={styles.resetLink}
                    onClick={() => setOpen(false)}
                  >
                    Clear
                  </Link>
                )}
              </div>
              <div className={styles.tagCloud}>
                {tags.map((tag, index) => {
                  const encodedTag = encodeURIComponent(tag);
                  return (
                    <Link
                      key={`tag-${index}`}
                      href={`/?tag=${encodedTag}`}
                      className={
                        activeTag === tag ? styles.tagActive : styles.tag
                      }
                      onClick={() => setOpen(false)}
                    >
                      {tag}
                    </Link>
                  );
                })}
              </div>
            </nav>
          )}
          {exportSlot && (
            <div className={styles.exportSection}>{exportSlot}</div>
          )}
        </div>
      )}
    </div>
  );
}
