"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { breadcrumbsFor } from "./nav-config";
import { NotificationsBell } from "./notifications";

export function AppHeader() {
  const pathname = usePathname();
  const crumbs = breadcrumbsFor(pathname);
  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 bg-background/95 px-3 backdrop-blur-sm sm:px-6">
      <SidebarTrigger className="-ml-1 size-8 md:hidden" aria-label="Open navigation" />
      <Separator orientation="vertical" className="mx-1 h-5 md:hidden" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap text-dense">
          {crumbs.map((c, i) => {
            const last = i === crumbs.length - 1;
            return (
              <Fragment key={`${c.label}-${i}`}>
                <BreadcrumbItem className={last ? "min-w-0" : "hidden min-w-0 sm:inline-flex"}>
                  {last || !c.href ? (
                    <BreadcrumbPage className="truncate font-mono text-dense font-medium sm:font-sans sm:text-sm">
                      {c.label}
                    </BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild>
                      <Link href={c.href}>{c.label}</Link>
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
                {last ? null : <BreadcrumbSeparator className="hidden sm:block" />}
              </Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>

      <NotificationsBell />
      <ThemeToggle />
    </header>
  );
}
