"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Compass,
  Download,
  MessagesSquare,
  Network,
} from "lucide-react";
import styles from "./PhoneBottomNav.module.css";

/**
 * Fixed bottom tab bar shown on phone viewports (<= 640px) across top-level
 * library pages. Mirrors LibraryNavigation + ViewToggle so primary destinations
 * stay within thumb reach without crowding the top of the screen.
 */
export function PhoneBottomNav() {
  const pathname = usePathname() ?? "";
  const isPapers = pathname === "/";
  const isGraph = pathname === "/graph";
  const isDiscover = pathname === "/discover";
  const isConversations =
    pathname === "/conversations" || pathname.startsWith("/conversations/");

  return (
    <nav className={styles.nav} aria-label="Libraries">
      <Link
        href="/"
        className={isPapers ? styles.active : styles.item}
        aria-current={isPapers ? "page" : undefined}
      >
        <BookOpen
          size={19}
          strokeWidth={isPapers ? 2.1 : 1.75}
          aria-hidden="true"
        />
        <span>Papers</span>
      </Link>
      <Link
        href="/graph"
        className={isGraph ? styles.active : styles.item}
        aria-current={isGraph ? "page" : undefined}
      >
        <Network
          size={19}
          strokeWidth={isGraph ? 2.1 : 1.75}
          aria-hidden="true"
        />
        <span>Graph</span>
      </Link>
      <Link
        href="/discover"
        className={isDiscover ? styles.active : styles.item}
        aria-current={isDiscover ? "page" : undefined}
      >
        <Compass
          size={19}
          strokeWidth={isDiscover ? 2.1 : 1.75}
          aria-hidden="true"
        />
        <span>Discover</span>
      </Link>
      <Link
        href="/conversations"
        className={isConversations ? styles.active : styles.item}
        aria-current={isConversations ? "page" : undefined}
      >
        <MessagesSquare
          size={19}
          strokeWidth={isConversations ? 2.1 : 1.75}
          aria-hidden="true"
        />
        <span>Conversations</span>
      </Link>
      <a href="/offline/index.html" className={styles.item}>
        <Download size={19} strokeWidth={1.75} aria-hidden="true" />
        <span>Downloads</span>
      </a>
    </nav>
  );
}
