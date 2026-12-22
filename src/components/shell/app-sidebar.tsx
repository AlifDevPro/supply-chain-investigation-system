"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { LogoMark } from "./logo";
import { NAV_GROUPS, isActivePath, type NavItem } from "./nav-config";
import type { ShellIdentity } from "./app-shell";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0]}${parts[parts.length - 1]![0]}` : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

/** Collapses to the icon rail between 1024px and 1279px, once, on load. The user can re-expand. */
function AutoCollapseOnMidWidth() {
  const { setOpen, isMobile } = useSidebar();
  useEffect(() => {
    if (isMobile) return;
    const w = window.innerWidth;
    if (w >= 768 && w < 1280) setOpen(false);
  }, [isMobile, setOpen]);
  return null;
}

function NavRow({ item, pathname }: { item: NavItem; pathname: string }) {
  const { Icon } = item;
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
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={item.label}
        className="h-9 rounded-xl text-sidebar-foreground/80 hover:bg-card/60 data-[active=true]:bg-card data-[active=true]:font-semibold data-[active=true]:text-foreground data-[active=true]:shadow-float data-[active=true]:[&>svg]:text-primary"
      >
        <Link href={item.href} aria-current={active ? "page" : undefined}>
          <Icon aria-hidden="true" />
          <span>{item.label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ identity }: { identity: ShellIdentity }) {
  const pathname = usePathname();
  return (
    <Sidebar collapsible="icon" aria-label="Primary">
      <AutoCollapseOnMidWidth />
      <SidebarHeader className="gap-3 p-3">
        <Link
          href="/overview"
          className="flex items-center gap-2.5 rounded-md outline-offset-2 group-data-[collapsible=icon]:justify-center"
          aria-label="Supply Chain Investigation, Overview"
        >
          <LogoMark />
          <span className="text-sm leading-tight font-semibold text-sidebar-foreground group-data-[collapsible=icon]:hidden">
            Supply Chain
            <br />
            Investigation
          </span>
        </Link>
        <div className="flex items-center gap-2.5 rounded-xl border bg-card px-2.5 py-2 text-xs group-data-[collapsible=icon]:hidden">
          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary text-[0.6875rem] font-semibold text-primary-foreground"
          >
            {initials(identity.organizationName)}
          </span>
          <div className="min-w-0">
            <div className="truncate font-medium text-foreground" title={identity.organizationName}>
              {identity.organizationName}
            </div>
            <div className="truncate text-muted-foreground">Organization workspace</div>
          </div>
        </div>
      </SidebarHeader>

      <SidebarContent className="py-2">
        {NAV_GROUPS.map((group) => (
          <SidebarGroup key={group.label} className="px-2 py-1">
            <SidebarGroupLabel className="h-6 text-xs font-medium tracking-wide text-text-tertiary uppercase">
              {group.label}
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <NavRow key={item.label} item={item} pathname={pathname} />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="p-3">
        <div className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
          <span
            aria-hidden="true"
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground"
          >
            {initials(identity.displayName)}
          </span>
          <div className="min-w-0 text-xs group-data-[collapsible=icon]:hidden">
            <div className="truncate font-medium text-foreground">{identity.displayName}</div>
            <div className="truncate text-muted-foreground">
              {identity.roleLabel} · {identity.email}
            </div>
          </div>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
