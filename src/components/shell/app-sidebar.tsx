"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { LogoMark } from "./logo";
import { NAV_GROUPS, isActivePath, type NavGroup, type NavItem } from "./nav-config";
import type { ShellIdentity } from "./app-shell";
import { useNotifications } from "./notifications";
import { AccountMenu } from "./account-menu";

/** Collapses to the icon rail between 1024px and 1279px, once, on load. The user can re-expand. */
function AutoCollapseOnMidWidth() {
  const { setOpen, isMobile } = useSidebar();
  const done = useRef(false);
  useEffect(() => {
    if (isMobile || done.current) return;
    done.current = true;
    const w = window.innerWidth;
    if (w >= 768 && w < 1280) setOpen(false);
  }, [isMobile, setOpen]);
  return null;
}

function NavRow({ item, pathname }: { item: NavItem; pathname: string }) {
  const { Icon } = item;
  const notifications = useNotifications();
  if (!item.href) {
    // Planned route: focusable, announced as disabled, no navigation.
    return (
      <SidebarMenuItem>
        <SidebarMenuButton
          aria-disabled="true"
          tooltip={`${item.label} · ${item.planned}`}
          className="cursor-not-allowed text-text-tertiary hover:bg-transparent hover:text-text-tertiary aria-disabled:pointer-events-auto aria-disabled:opacity-100"
          onClick={(e) => e.preventDefault()}
        >
          <Icon aria-hidden="true" />
          <span>{item.label}</span>
          <span aria-hidden="true" className="ml-auto rounded-full bg-muted px-1.5 text-[0.6875rem] leading-4 font-medium whitespace-nowrap text-text-tertiary group-data-[collapsible=icon]:hidden">
            {item.planned}
          </span>
          <span className="sr-only">Planned, {item.planned}. Not available yet.</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    );
  }
  const active = isActivePath(pathname, item.href);
  const badge = item.href === "/review" ? (notifications?.openQuestions ?? 0) : 0;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={item.label}
        className="h-8 rounded-lg text-sidebar-foreground/85 hover:bg-sidebar-accent/70 data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-foreground [&>svg]:text-muted-foreground data-[active=true]:[&>svg]:text-foreground"
      >
        <Link href={item.href} aria-current={active ? "page" : undefined}>
          <Icon aria-hidden="true" />
          <span>{item.label}</span>
        </Link>
      </SidebarMenuButton>
      {badge > 0 ? (
        <SidebarMenuBadge className="rounded-full bg-primary px-1.5 text-primary-foreground peer-hover/menu-button:text-primary-foreground peer-data-[active=true]/menu-button:text-primary-foreground">
          <span className="num">{badge > 99 ? "99+" : badge}</span>
          <span className="sr-only"> questions waiting</span>
        </SidebarMenuBadge>
      ) : null}
    </SidebarMenuItem>
  );
}

/** A titled nav section that folds like the OpenAI platform sidebar. Always open in the icon rail. */
function NavSection({ group, pathname }: { group: NavGroup; pathname: string }) {
  const [open, setOpen] = useState(true);
  const { state, isMobile } = useSidebar();
  const showItems = open || (state === "collapsed" && !isMobile);
  const listId = `nav-${group.label.toLowerCase()}`;
  return (
    <SidebarGroup className="px-2 py-1">
      <SidebarGroupLabel asChild className="h-7 text-dense font-medium text-text-tertiary">
        <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)} className="w-full gap-1 hover:text-foreground">
          {group.label}
          <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform ${open ? "" : "-rotate-90"}`} />
        </button>
      </SidebarGroupLabel>
      {showItems ? (
        <SidebarGroupContent id={listId}>
          <SidebarMenu className="gap-0.5">
            {group.items.map((item) => (
              <NavRow key={item.label} item={item} pathname={pathname} />
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      ) : null}
    </SidebarGroup>
  );
}

export function AppSidebar({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname();
  return (
    <Sidebar collapsible="icon" aria-label="Primary">
      <AutoCollapseOnMidWidth />
      <SidebarHeader className="px-3 pt-3 pb-1">
        <div className="flex items-center gap-1 group-data-[collapsible=icon]:flex-col">
          <Link
            href="/overview"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-1.5 py-1.5 outline-offset-2 hover:bg-sidebar-accent/70 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
            aria-label={`${identity.organizationName}, Overview`}
          >
            <LogoMark className="size-5" />
            <span className="truncate text-sm font-semibold text-sidebar-foreground group-data-[collapsible=icon]:hidden" title={identity.organizationName}>
              {identity.organizationName}
            </span>
          </Link>
          <SidebarTrigger className="size-8 text-muted-foreground hover:text-foreground" aria-label="Toggle navigation" />
        </div>
      </SidebarHeader>

      <SidebarContent className="py-1">
        {NAV_GROUPS.map((group) => (
          <NavSection key={group.label} group={group} pathname={pathname} />
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        <AccountMenu identity={identity} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
