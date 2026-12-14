"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  CalendarRange,
  DatabaseBackup,
  Gift,
  LayoutDashboard,
  Menu,
  MonitorPlay,
  Settings,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSettings } from "@/hooks/use-app-data";
import { cn } from "@/lib/utils";
import { SessionSwitcher } from "./session-switcher";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/sessions", label: "Draw Sessions", icon: CalendarRange },
  { href: "/employees", label: "Employees", icon: Users },
  { href: "/gifts", label: "Gifts", icon: Gift },
  { href: "/winners", label: "Winners", icon: Trophy },
  { href: "/backup", label: "Backup & Restore", icon: DatabaseBackup },
  { href: "/settings", label: "Event Settings", icon: Settings },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const settings = useSettings();
  const [open, setOpen] = useState(false);

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-violet-600 via-fuchsia-600 to-amber-500 text-white shadow-md">
          {settings?.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={settings.logo} alt="" className="size-full bg-white object-contain p-1" />
          ) : (
            <Trophy className="size-5" />
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{settings?.companyName ?? "Lucky Draw"}</p>
          <p className="truncate text-xs text-muted-foreground">Admin Mode</p>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`);
          return (
            <Link
              key={href}
              href={href}
              onClick={() => setOpen(false)}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <Icon className="size-4" />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="space-y-2 p-4">
        <div className="rounded-xl bg-gradient-to-br from-[#140a2e] via-[#2a1060] to-[#0c1a4a] p-4 text-white shadow-lg">
          <p className="text-sm font-semibold">Event Mode</p>
          <p className="mt-1 text-xs text-white/70">Big-screen presentation for the live draw.</p>
          <Button
            className="mt-3 w-full bg-gradient-to-b from-amber-200 via-amber-400 to-amber-600 font-semibold text-amber-950 hover:opacity-90"
            render={<Link href="/event" />}
          >
            <MonitorPlay className="size-4" /> Launch Event Mode
          </Button>
          <Link href="/event/winners" target="_blank" className="mt-2 block text-center text-xs text-white/70 underline-offset-2 hover:text-white hover:underline">
            Open winners board in new window
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-muted/40">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r bg-background lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-background shadow-xl">
            <Button variant="ghost" size="icon" className="absolute top-4 right-3" onClick={() => setOpen(false)} aria-label="Close menu">
              <X />
            </Button>
            {sidebar}
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/90 px-4 backdrop-blur lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu">
            <Menu />
          </Button>
          <SessionSwitcher />
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" render={<Link href="/event/winners" target="_blank" />}>
              <Trophy className="size-3.5" /> <span className="hidden sm:inline">Winners board</span>
            </Button>
            <Button size="sm" render={<Link href="/event" />}>
              <MonitorPlay className="size-3.5" /> <span className="hidden sm:inline">Event Mode</span>
            </Button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
