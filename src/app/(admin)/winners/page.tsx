"use client";

import { useMemo, useState } from "react";
import { CheckCheck, Download, FileJson, Search, Trophy } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState, LoadingBlock, NoSessionState, PageHeader } from "@/components/admin/page-header";
import { useCurrentDrawState } from "@/hooks/use-app-data";
import { downloadFile, exportSession, slugify, stamp, winnersToCsv } from "@/lib/backup";
import { acknowledgeWinner } from "@/lib/draw";
import { formatDateTime } from "@/lib/format";
import type { Winner } from "@/lib/types";

export default function WinnersPage() {
  const state = useCurrentDrawState();
  const [query, setQuery] = useState("");
  const [acking, setAcking] = useState<Winner | null>(null);

  const giftById = useMemo(() => new Map(state?.gifts.map((g) => [g.id, g]) ?? []), [state?.gifts]);
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (state?.winners ?? [])
      .slice()
      .reverse()
      .filter((w) => !q || [w.employeeName, w.department, w.giftName, w.employeeCode].some((v) => v?.toLowerCase().includes(q)));
  }, [state?.winners, query]);

  if (!state) return <LoadingBlock />;
  if (!state.session) return <NoSessionState />;
  const session = state.session;
  const base = `winners-${slugify(session.name)}-${stamp()}`;

  return (
    <>
      <PageHeader
        title="Winners"
        description={`${state.winnersCount} winner(s) in “${session.name}”. Records are permanent and cannot be reassigned.`}
        actions={
          <>
            <Button variant="outline" disabled={!state.winnersCount} onClick={() => downloadFile(`${base}.csv`, winnersToCsv(state.winners), "text/csv")}>
              <Download /> Export CSV
            </Button>
            <Button
              variant="outline"
              disabled={!state.winnersCount}
              onClick={async () => downloadFile(`${base}.json`, JSON.stringify(await exportSession(session.id), null, 2))}
            >
              <FileJson /> Export JSON
            </Button>
          </>
        }
      />

      {state.pendingWinner && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-900 sm:flex-row sm:items-center">
          <p className="flex-1">
            <strong>{state.pendingWinner.employeeName}</strong> is being presented in Event Mode. The next spin unlocks when the organizer presses CONTINUE.
          </p>
          <Button size="sm" variant="outline" onClick={() => setAcking(state.pendingWinner!)}>
            <CheckCheck /> Mark as presented
          </Button>
        </div>
      )}

      {state.winnersCount === 0 ? (
        <EmptyState icon={Trophy} title="No winners yet" description="Winners appear here instantly when the wheel selects them in Event Mode." />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <div className="border-b p-4">
            <div className="relative max-w-md">
              <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search winners or gifts…" className="pl-8" />
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16 pl-4">#</TableHead>
                <TableHead>Winner</TableHead>
                <TableHead>Gift</TableHead>
                <TableHead className="hidden md:table-cell">Won at</TableHead>
                <TableHead className="pr-4">Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((w) => {
                const g = giftById.get(w.giftId);
                return (
                  <TableRow key={w.id}>
                    <TableCell className="pl-4 font-mono text-muted-foreground">{w.drawNumber}</TableCell>
                    <TableCell>
                      <p className="font-medium">{w.employeeName}</p>
                      <p className="text-xs text-muted-foreground">{[w.department, w.employeeCode].filter(Boolean).join(" · ") || "—"}</p>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                          {g?.image ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={g.image} alt="" className="size-full object-contain" />
                          ) : (
                            <Trophy className="size-4 text-muted-foreground" />
                          )}
                        </div>
                        <span>{w.giftName}</span>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{formatDateTime(w.wonAt)}</TableCell>
                    <TableCell className="pr-4">
                      {w.acknowledgedAt ? (
                        <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
                          Presented
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700">
                          Presenting…
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}

      <ConfirmDialog
        open={!!acking}
        onOpenChange={(v) => !v && setAcking(null)}
        title="Mark this winner as presented?"
        description="Use this if the event screen was closed during the reveal. The winner and gift stay exactly as recorded; the next spin is unlocked."
        confirmLabel="Mark as presented"
        onConfirm={async () => {
          await acknowledgeWinner(acking!.id);
          toast.success("Next spin unlocked.");
        }}
      />
    </>
  );
}
