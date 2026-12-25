"use client";

import Link from "next/link";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import {
  Building2,
  Check,
  ChevronsUpDown,
  KeyRound,
  LogOut,
  Monitor,
  Moon,
  Plug,
  ScrollText,
  Settings,
  Sun,
  Users,
} from "lucide-react";
import { logout } from "@/app/login/actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@/components/ui/sidebar";
import type { ShellIdentity } from "./app-shell";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? `${parts[0]![0]}${parts[parts.length - 1]![0]}` : (parts[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

const THEMES = [
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
] as const;

const subscribe = () => () => {};

function Avatar({ name, className = "size-7" }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-primary text-[0.6875rem] font-semibold text-primary-foreground ${className}`}
    >
      {initials(name)}
    </span>
  );
}

/**
 * The sidebar footer card. Opens the account menu: who is signed in, the organization, its settings pages, theme
 * and sign out. An account belongs to one organization, so the organization section lists only that one.
 */
export function AccountMenu({ identity }: { identity: ShellIdentity }) {
  const { isMobile, state } = useSidebar();
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const activeTheme = mounted ? (theme ?? "system") : "system";

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              aria-label="Account menu"
              tooltip={identity.displayName}
              className="rounded-lg hover:bg-sidebar-accent/70 data-[state=open]:bg-sidebar-accent"
            >
              <Avatar name={identity.displayName} />
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate text-dense font-medium text-foreground">{identity.displayName}</span>
                <span className="truncate text-xs text-muted-foreground">{identity.organizationName}</span>
              </span>
              <ChevronsUpDown aria-hidden="true" className="ml-auto size-4 text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side={isMobile ? "top" : state === "collapsed" ? "right" : "top"}
            align={isMobile || state !== "collapsed" ? "start" : "end"}
            sideOffset={6}
            className="w-64 rounded-xl"
          >
            <DropdownMenuLabel className="flex items-center gap-2.5 py-2 font-normal">
              <Avatar name={identity.displayName} className="size-8" />
              <span className="grid min-w-0 leading-tight">
                <span className="truncate text-sm font-medium text-foreground">{identity.displayName}</span>
                <span className="truncate text-xs text-muted-foreground">{identity.email}</span>
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />

            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Organization</DropdownMenuLabel>
            <DropdownMenuItem asChild>
              <Link href="/settings" aria-current="true">
                <Building2 aria-hidden="true" />
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="truncate">{identity.organizationName}</span>
                  <span className="truncate text-xs text-muted-foreground">{identity.roleLabel}</span>
                </span>
                <Check aria-hidden="true" className="text-foreground" />
                <span className="sr-only">(current organization)</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />

            <DropdownMenuGroup>
              <DropdownMenuItem asChild>
                <Link href="/settings">
                  <Settings aria-hidden="true" />
                  Organization settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/settings#team">
                  <Users aria-hidden="true" />
                  Team members
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/settings#api-keys">
                  <KeyRound aria-hidden="true" />
                  API keys
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/integrations">
                  <Plug aria-hidden="true" />
                  Integrations
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/audit">
                  <ScrollText aria-hidden="true" />
                  Audit & Security
                </Link>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />

            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                {activeTheme === "dark" ? <Moon aria-hidden="true" /> : activeTheme === "light" ? <Sun aria-hidden="true" /> : <Monitor aria-hidden="true" />}
                Theme
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="min-w-36">
                <DropdownMenuRadioGroup value={activeTheme} onValueChange={setTheme}>
                  {THEMES.map(({ value, label, Icon }) => (
                    <DropdownMenuRadioItem key={value} value={value}>
                      <Icon aria-hidden="true" />
                      {label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />

            <DropdownMenuItem asChild>
              <form action={logout}>
                <button type="submit" className="flex w-full items-center gap-2 text-left">
                  <LogOut aria-hidden="true" />
                  Sign out
                </button>
              </form>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
