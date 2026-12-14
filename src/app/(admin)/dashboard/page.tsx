"use client";

import Link from "next/link";
import { AlertTriangle, CheckCircle2, Circle, Gift, MonitorPlay, Trophy, UserCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { LoadingBlock, NoSessionState, PageHeader } from "@/components/admin/page-header";
import { SessionControls } from "@/components/admin/session-controls";
import { SessionStatusBadge } from "@/components/admin/session-status-badge";
import { useCurrentDrawState } from "@/hooks/use-app-data";
import { formatDateTime, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function DashboardPage() {
  const state = useCurrentDrawState();
  if (!state) return <LoadingBlock />;
  const { session, settings } = state;

  if (!session)
    return (
      <>
        <PageHeader title="Dashboard" description="Welcome! Let's set up your lucky draw." />
        <NoSessionState />
      </>
    );

  const progress = state.totalEmployees ? Math.round((state.winnersCount / Math.min(state.totalEmployees, state.giftUnitsTotal || 1)) * 100) : 0;
  const checklist = [
    { done: true, label: "Draw session created", href: "/sessions" },
    { done: state.totalEmployees > 0, label: `Employees added (${state.totalEmployees})`, href: "/employees" },
    { done: state.gifts.length > 0, label: `Gifts and quantities configured (${state.giftUnitsTotal} units)`, href: "/gifts" },
    { done: settings.eventName.trim().length > 0, label: "Event branding reviewed", href: "/settings" },
    { done: session.status !== "draft", label: "Draw started", href: "#controls" },
  ];
  const ready = checklist.slice(0, 3).every((c) => c.done);
  const shortage = state.giftUnitsTotal > 0 && state.giftUnitsTotal < state.totalEmployees;

  const stats = [
    { label: "Total employees", value: state.totalEmployees, icon: Users, tone: "text-violet-600 bg-violet-100" },
    { label: "Employees remaining", value: state.remainingEmployees, icon: UserCheck, tone: "text-sky-600 bg-sky-100" },
    { label: "Winners", value: state.winnersCount, icon: Trophy, tone: "text-amber-600 bg-amber-100" },
    { label: "Gifts remaining", value: state.giftUnitsRemaining, icon: Gift, tone: "text-emerald-600 bg-emerald-100", sub: `of ${state.giftUnitsTotal}` },
  ];

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`${settings.eventName} · ${settings.companyName}`}
        actions={
          <Button render={<Link href="/event" />} className="bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white">
            <MonitorPlay /> Launch Event Mode
          </Button>
        }
      />

      <Card className="mb-6 overflow-hidden border-0 bg-gradient-to-br from-[#140a2e] via-[#2a1060] to-[#0c1a4a] text-white shadow-xl">
        <CardContent className="flex flex-col gap-6 p-6 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h2 className="truncate text-xl font-semibold">{session.name}</h2>
              <SessionStatusBadge status={session.status} />
            </div>
            <p className="mt-1 text-sm text-white/70">
              {session.description || "Current draw session"} · created {formatDateTime(session.createdAt)}
            </p>
            <div className="mt-4 max-w-md">
              <div className="mb-1 flex justify-between text-xs text-white/70">
                <span>Draw progress</span>
                <span>{Math.min(100, progress)}%</span>
              </div>
              <Progress value={Math.min(100, progress)} className="[&_[data-slot=progress-indicator]]:bg-amber-400 [&_[data-slot=progress-track]]:bg-white/15" />
            </div>
          </div>
          <div id="controls" className="[&_button]:border-white/20 [&_button]:bg-white/10 [&_button]:text-white [&_button:hover]:bg-white/20">
            <SessionControls session={session} size="default" />
          </div>
        </CardContent>
      </Card>

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardContent className="flex items-center gap-4 p-5">
              <div className={cn("flex size-11 items-center justify-center rounded-xl", s.tone)}>
                <s.icon className="size-5" />
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums">
                  {s.value.toLocaleString()} {s.sub && <span className="text-sm font-normal text-muted-foreground">{s.sub}</span>}
                </p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Event readiness</CardTitle>
            <CardDescription>Review the setup before activating Event Mode.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {checklist.map((c) => (
              <Link key={c.label} href={c.href} className="flex items-center gap-3 rounded-lg px-2 py-2 text-sm hover:bg-muted">
                {c.done ? <CheckCircle2 className="size-5 text-emerald-600" /> : <Circle className="size-5 text-muted-foreground" />}
                <span className={cn(!c.done && "text-muted-foreground")}>{c.label}</span>
              </Link>
            ))}
            {shortage && (
              <div className="mt-3 flex gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                There are {state.giftUnitsTotal} gift units for {state.totalEmployees} employees. The draw will end when gifts run out.
              </div>
            )}
            {!ready && (
              <p className="mt-3 rounded-lg bg-muted p-3 text-sm text-muted-foreground">
                Add at least one employee and one gift to run the draw.
              </p>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-3">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent winners</CardTitle>
              <CardDescription>Updates live as the draw happens.</CardDescription>
            </div>
            <Button variant="outline" size="sm" render={<Link href="/winners" />}>
              View all
            </Button>
          </CardHeader>
          <CardContent>
            {state.winners.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">No winners yet. Start the draw and spin the wheel in Event Mode.</p>
            ) : (
              <ul className="divide-y">
                {state.winners
                  .slice(-6)
                  .reverse()
                  .map((w) => (
                    <li key={w.id} className="flex items-center gap-3 py-2.5">
                      <span className="flex size-8 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-700">#{w.drawNumber}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{w.employeeName}</p>
                        <p className="truncate text-xs text-muted-foreground">{w.department ?? "—"}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-medium">{w.giftName}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatTime(w.wonAt)} {!w.acknowledgedAt && "· presenting"}
                        </p>
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
