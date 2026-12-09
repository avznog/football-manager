import type { ReactNode } from "react";

export type NavItem = {
  /** French label shown in the tab bar and the sidebar. */
  label: string;
  href: string;
  icon: ReactNode;
};

const iconProps = {
  "aria-hidden": true as const,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  className: "size-6 shrink-0",
};

/**
 * The four destinations of the app. Order is the tab order, left to right on
 * mobile and top to bottom on desktop.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    label: "Calendrier",
    href: "/calendrier",
    icon: (
      <svg {...iconProps}>
        <rect x="3" y="5" width="18" height="16" rx="2.5" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </svg>
    ),
  },
  {
    label: "Équipe",
    href: "/equipe",
    icon: (
      <svg {...iconProps}>
        <circle cx="9" cy="8" r="3.25" />
        <path d="M3.5 19.5a5.5 5.5 0 0 1 11 0M16.5 5.2a3.25 3.25 0 0 1 0 5.6M18 14.4a5.5 5.5 0 0 1 2.5 4.6" />
      </svg>
    ),
  },
  {
    label: "Stats",
    href: "/stats",
    icon: (
      <svg {...iconProps}>
        <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
      </svg>
    ),
  },
  {
    label: "Moi",
    href: "/moi",
    icon: (
      <svg {...iconProps}>
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5.5 20a6.5 6.5 0 0 1 13 0" />
      </svg>
    ),
  },
];

/**
 * « FSGT » (backlog 7, decision 246): the league, the cups and the other teams, as the FSGT
 * Île-de-France publishes them. A fifth tab, before « Moi », for a team linked to the FSGT only — a
 * team that is not has no such page, and a tab to an empty state would be a tab nobody needs.
 */
export const FSGT_ITEM: NavItem = {
  label: "FSGT",
  href: "/championnat",
  icon: (
    <svg {...iconProps}>
      <path d="M8 4h8v5a4 4 0 0 1-8 0V4ZM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7M10 17h4" />
    </svg>
  ),
};

/** The tabs for this team: the four, plus « FSGT » before « Moi » when the team is linked. */
export function navItemsFor(hasFsgt: boolean): readonly NavItem[] {
  if (!hasFsgt) return NAV_ITEMS;
  return [...NAV_ITEMS.slice(0, 3), FSGT_ITEM, ...NAV_ITEMS.slice(3)];
}

/** A tab is active on its own route and on anything nested under it. */
export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * The desktop sidebar's own rule: the tab rule, plus **a match belongs to the calendar**.
 *
 * `/match/*` is reached from the calendar and is nobody's tab, so the sidebar highlighted nothing on
 * the screens a coach spends most time on with a mouse (decision 227). The bottom tab bar keeps
 * `isActivePath` as it is: phones are out of scope for the desktop work.
 */
export function isSidebarActivePath(pathname: string, href: string): boolean {
  if (href === "/calendrier" && (pathname === "/match" || pathname.startsWith("/match/"))) {
    return true;
  }
  return isActivePath(pathname, href);
}
