"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, DatabaseBackup, Download, FileUp, RotateCcw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { LoadingBlock, PageHeader } from "@/components/admin/page-header";
import { useCurrentSession, useSessions } from "@/hooks/use-app-data";
import {
  downloadFile,
  exportAll,
  exportSession,
  planMerge,
  restoreBackup,
  slugify,
  stamp,
  validateBackup,
  type RestorePlan,
  type ValidationResult,
} from "@/lib/backup";
import { clearAllData } from "@/lib/data";
import { errorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

export default function BackupPage() {
  const sessions = useSessions();
  const current = useCurrentSession();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<ValidationResult | null>(null);
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [conflicts, setConflicts] = useState<"skip" | "copy">("skip");
  const [confirm, setConfirm] = useState(false);
  const [reset, setReset] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  if (!sessions || !current) return <LoadingBlock />;
  const selected = sessionId ?? current.session?.id ?? null;

  const onFile = async (file: File) => {
    setFileName(file.name);
    setPlan(null);
    try {
      const v = validateBackup(JSON.parse(await file.text()));
      setResult(v);
      if (v.backup) {
        setPlan(await planMerge(v.backup));
        setMode(v.backup.scope === "full" && sessions.length === 0 ? "replace" : "merge");
      }
    } catch {
      setResult({ ok: false, errors: ["The file is not valid JSON."], warnings: [] });
    }
  };

  const clearImport = () => {
    setResult(null);
    setPlan(null);
    setFileName("");
  };

  return (
    <>
      <PageHeader title="Backup & Restore" description="Keep your event safe. Backups include sessions, employees, gifts (with images), winners and settings." />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Download className="size-5 text-primary" /> Export
            </CardTitle>
            <CardDescription>Download a JSON backup you can restore later or on another computer.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="rounded-xl border p-4">
              <p className="font-medium">Everything</p>
              <p className="mb-3 text-sm text-muted-foreground">All sessions, employees, gifts, winners and event settings.</p>
              <Button
                onClick={async () => {
                  const data = await exportAll();
                  downloadFile(`spin-wheel-backup-${stamp()}.json`, JSON.stringify(data, null, 2));
                  toast.success("Full backup downloaded.");
                }}
              >
                <DatabaseBackup /> Export all data
              </Button>
            </div>
            <div className="rounded-xl border p-4">
              <p className="font-medium">A single draw session</p>
              <p className="mb-3 text-sm text-muted-foreground">One session with its employees, gifts and winners.</p>
              <div className="flex flex-wrap gap-2">
                <Select items={Object.fromEntries(sessions.map((s) => [s.id, s.name]))} value={selected} onValueChange={(v) => setSessionId(v as string)}>
                  <SelectTrigger className="w-60" aria-label="Session to export">
                    <SelectValue placeholder="Choose a session" />
                  </SelectTrigger>
                  <SelectContent>
                    {sessions.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  variant="outline"
                  disabled={!selected}
                  onClick={async () => {
                    const data = await exportSession(selected!);
                    downloadFile(`session-${slugify(data.sessions[0].name)}-${stamp()}.json`, JSON.stringify(data, null, 2));
                    toast.success("Session backup downloaded.");
                  }}
                >
                  <Download /> Export session
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileUp className="size-5 text-primary" /> Restore
            </CardTitle>
            <CardDescription>The file is checked fully before anything is changed. A restore runs in one transaction: it completes fully or not at all.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void onFile(f);
              }}
            />
            <Button variant="outline" onClick={() => fileRef.current?.click()}>
              <FileUp /> Choose backup file
            </Button>

            {result && (
              <div className={cn("space-y-3 rounded-xl border p-4 text-sm", result.ok ? "border-emerald-200 bg-emerald-50/60" : "border-red-200 bg-red-50/60")}>
                <p className="flex items-center gap-2 font-medium">
                  {result.ok ? <CheckCircle2 className="size-4 text-emerald-600" /> : <XCircle className="size-4 text-red-600" />}
                  {fileName}: {result.ok ? "valid backup" : "cannot be restored"}
                </p>
                {result.summary && (
                  <p className="text-muted-foreground">
                    {result.summary.sessions} session(s) · {result.summary.employees} employees · {result.summary.gifts} gifts · {result.summary.winners} winners
                    {result.summary.hasSettings && " · event settings"}
                  </p>
                )}
                {result.errors.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-5 text-red-700">
                    {result.errors.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                )}
                {result.warnings.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-5 text-amber-700">
                    {result.warnings.map((e, i) => (
                      <li key={i}>{e}</li>
                    ))}
                  </ul>
                )}

                {result.ok && plan && (
                  <div className="space-y-3 border-t pt-3">
                    <p className="font-medium">How should it be restored?</p>
                    <ModeOption
                      active={mode === "merge"}
                      onClick={() => setMode("merge")}
                      title="Add to existing data (safe)"
                      description={`${plan.newSessions.length} new session(s) will be added. Existing records are never overwritten.`}
                    />
                    {mode === "merge" && plan.conflicting.length > 0 && (
                      <div className="ml-4 space-y-2 rounded-lg bg-background p-3">
                        <p className="flex items-center gap-1.5 text-amber-700">
                          <AlertTriangle className="size-4" /> {plan.conflicting.length} session(s) already exist: {plan.conflicting.map((s) => `“${s.name}”`).join(", ")}
                        </p>
                        <ModeOption active={conflicts === "skip"} onClick={() => setConflicts("skip")} title="Skip them" description="Avoids duplicate records." small />
                        <ModeOption
                          active={conflicts === "copy"}
                          onClick={() => setConflicts("copy")}
                          title="Import as separate copies"
                          description="Creates independent “(restored)” sessions with new ids."
                          small
                        />
                      </div>
                    )}
                    <ModeOption
                      active={mode === "replace"}
                      onClick={() => setMode("replace")}
                      title="Replace all existing data"
                      description="Deletes every current session, employee, gift and winner, then restores this backup exactly."
                      danger
                    />
                    <div className="flex gap-2">
                      <Button onClick={() => setConfirm(true)} variant={mode === "replace" ? "destructive" : "default"}>
                        <RotateCcw /> Restore backup
                      </Button>
                      <Button variant="ghost" onClick={clearImport}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-6 border-red-200">
        <CardHeader>
          <CardTitle className="text-red-700">Danger zone</CardTitle>
          <CardDescription>Permanently erase all data on this device. Export a backup first.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={() => setReset(true)}>
            Erase all data
          </Button>
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={mode === "replace" ? "Replace ALL existing data?" : "Restore this backup?"}
        description={
          mode === "replace"
            ? "Every current session, employee, gift and winner will be deleted and replaced by the backup. This cannot be undone."
            : conflicts === "copy"
              ? "New sessions will be added and existing ones imported as separate copies."
              : "New sessions will be added. Sessions that already exist will be skipped."
        }
        destructive={mode === "replace"}
        requireText={mode === "replace" ? "REPLACE" : undefined}
        confirmLabel="Restore"
        onConfirm={async () => {
          try {
            const r = await restoreBackup(result!.backup!, mode, conflicts);
            toast.success(
              mode === "replace"
                ? `Restored ${r.sessions} session(s).`
                : `Added ${r.sessions} session(s)${r.copied ? `, ${r.copied} copied` : ""}${r.skipped ? `, ${r.skipped} skipped` : ""}.`,
            );
            clearImport();
          } catch (e) {
            toast.error(`Restore failed, nothing was changed. ${errorMessage(e)}`);
          }
        }}
      />
      <ConfirmDialog
        open={reset}
        onOpenChange={setReset}
        title="Erase all data?"
        description="All sessions, employees, gifts, winners and settings will be permanently deleted."
        destructive
        requireText="ERASE"
        confirmLabel="Erase everything"
        onConfirm={async () => {
          await clearAllData();
          toast.success("All data erased.");
        }}
      />
    </>
  );
}

function ModeOption({
  active,
  onClick,
  title,
  description,
  danger,
  small,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  description: string;
  danger?: boolean;
  small?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-start gap-3 rounded-lg border bg-background text-left transition-colors",
        small ? "p-2" : "p-3",
        active ? (danger ? "border-red-400 ring-1 ring-red-400" : "border-primary ring-1 ring-primary") : "hover:border-foreground/30",
      )}
    >
      <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border", active && (danger ? "border-red-500" : "border-primary"))}>
        {active && <span className={cn("size-2 rounded-full", danger ? "bg-red-500" : "bg-primary")} />}
      </span>
      <span>
        <span className={cn("block font-medium", danger && "text-red-700")}>{title}</span>
        <span className="block text-xs text-muted-foreground">{description}</span>
      </span>
    </button>
  );
}
