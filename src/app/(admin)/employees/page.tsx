"use client";

import { useMemo, useRef, useState } from "react";
import { FileUp, Pencil, Plus, Search, Trash2, Trophy, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState, LoadingBlock, NoSessionState, PageHeader } from "@/components/admin/page-header";
import { useCurrentDrawState } from "@/hooks/use-app-data";
import { downloadFile } from "@/lib/backup";
import { parseEmployees } from "@/lib/csv";
import { addEmployee, bulkAddEmployees, deleteEmployees, normalizeName, updateEmployee, type EmployeeInput } from "@/lib/data";
import { errorMessage } from "@/lib/format";
import type { Employee } from "@/lib/types";

type Filter = "all" | "eligible" | "won";
const PAGE = 200;

export default function EmployeesPage() {
  const state = useCurrentDrawState();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<Employee | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Employee[] | null>(null);

  const winByEmployee = useMemo(() => new Map(state?.winners.map((w) => [w.employeeId, w]) ?? []), [state?.winners]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (state?.employees ?? []).filter((e) => {
      const won = winByEmployee.has(e.id);
      if (filter === "eligible" && won) return false;
      if (filter === "won" && !won) return false;
      return !q || [e.name, e.department, e.employeeCode, e.email].some((v) => v?.toLowerCase().includes(q));
    });
  }, [state?.employees, query, filter, winByEmployee]);

  if (!state) return <LoadingBlock />;
  if (!state.session) return <NoSessionState />;
  const eligibleList = state.employees.filter((e) => !winByEmployee.has(e.id));

  return (
    <>
      <PageHeader
        title="Employees"
        description={`${state.totalEmployees} employees in “${state.session.name}” · ${state.remainingEmployees} still eligible`}
        actions={
          <>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <Upload /> Import CSV / bulk
            </Button>
            <Button onClick={() => setEditing("new")}>
              <Plus /> Add employee
            </Button>
          </>
        }
      />

      {state.employees.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No employees yet"
          description="Add employees one by one, paste a list of names, or import a CSV exported from HR."
          action={
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload /> Import
              </Button>
              <Button onClick={() => setEditing("new")}>
                <Plus /> Add employee
              </Button>
            </div>
          }
        />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, department, code…" className="pl-8" />
            </div>
            <div className="flex gap-1 rounded-lg bg-muted p-1">
              {(["all", "eligible", "won"] as Filter[]).map((f) => (
                <Button key={f} size="sm" variant={filter === f ? "default" : "ghost"} onClick={() => setFilter(f)} className="capitalize">
                  {f}
                </Button>
              ))}
            </div>
            {eligibleList.length > 0 && (
              <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setDeleting(eligibleList)}>
                <Trash2 /> Remove all eligible
              </Button>
            )}
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Name</TableHead>
                <TableHead>Department</TableHead>
                <TableHead className="hidden md:table-cell">Code</TableHead>
                <TableHead className="hidden lg:table-cell">Email</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-24 pr-4 text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.slice(0, limit).map((e) => {
                const win = winByEmployee.get(e.id);
                return (
                  <TableRow key={e.id}>
                    <TableCell className="pl-4 font-medium">{e.name}</TableCell>
                    <TableCell>{e.department ?? <span className="text-muted-foreground">—</span>}</TableCell>
                    <TableCell className="hidden md:table-cell">{e.employeeCode ?? "—"}</TableCell>
                    <TableCell className="hidden lg:table-cell">{e.email ?? "—"}</TableCell>
                    <TableCell>
                      {win ? (
                        <Badge className="gap-1 bg-amber-100 text-amber-800 hover:bg-amber-100">
                          <Trophy className="size-3" /> {win.giftName}
                        </Badge>
                      ) : (
                        <Badge variant="outline">Eligible</Badge>
                      )}
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      <Button variant="ghost" size="icon-sm" onClick={() => setEditing(e)} aria-label={`Edit ${e.name}`}>
                        <Pencil />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={!!win}
                        title={win ? "Winners cannot be removed" : undefined}
                        onClick={() => setDeleting([e])}
                        aria-label={`Delete ${e.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
              {filtered.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                    No employees match your search.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {filtered.length > limit && (
            <div className="border-t p-3 text-center">
              <Button variant="ghost" size="sm" onClick={() => setLimit((l) => l + PAGE)}>
                Show more ({filtered.length - limit} remaining)
              </Button>
            </div>
          )}
        </Card>
      )}

      <EmployeeDialog sessionId={state.session.id} employee={editing} onClose={() => setEditing(null)} />
      <ImportDialog sessionId={state.session.id} existing={state.employees} open={importing} onClose={() => setImporting(false)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={deleting?.length === 1 ? `Remove ${deleting[0].name}?` : `Remove ${deleting?.length} eligible employees?`}
        description="They will no longer appear on the wheel. Employees who already won are always kept."
        confirmLabel="Remove"
        destructive
        onConfirm={async () => {
          const r = await deleteEmployees(deleting!.map((e) => e.id));
          toast.success(`Removed ${r.deleted} employee(s).${r.blocked ? ` ${r.blocked} winner(s) kept.` : ""}`);
        }}
      />
    </>
  );
}

function EmployeeDialog({ sessionId, employee, onClose }: { sessionId: string; employee: Employee | "new" | null; onClose: () => void }) {
  const isNew = employee === "new";
  const [form, setForm] = useState<EmployeeInput>({ name: "" });
  // Reset the form whenever a different employee (or "new") is opened.
  const [key, setKey] = useState<unknown>(null);
  if (key !== employee) {
    setKey(employee);
    setForm(employee && employee !== "new" ? { ...employee } : { name: "", department: "", employeeCode: "", email: "" });
  }
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent, addAnother = false) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (isNew) {
        await addEmployee(sessionId, form);
        toast.success(`${form.name.trim()} added.`);
        if (addAnother) {
          setForm((f) => ({ name: "", department: f.department, employeeCode: "", email: "" }));
          return;
        }
      } else if (employee) {
        await updateEmployee(employee.id, form);
        toast.success("Employee updated.");
      }
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const field = (k: keyof EmployeeInput, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="space-y-1.5">
      <Label htmlFor={`emp-${k}`}>{label}</Label>
      <Input id={`emp-${k}`} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} />
    </div>
  );

  return (
    <Dialog open={!!employee} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{isNew ? "Add employee" : "Edit employee"}</DialogTitle>
            <DialogDescription>Only the name is required. Department is shown on the winners board.</DialogDescription>
          </DialogHeader>
          {field("name", "Full name", { required: true, autoFocus: true, placeholder: "John Mensah" })}
          <div className="grid grid-cols-2 gap-3">
            {field("department", "Department", { placeholder: "Finance" })}
            {field("employeeCode", "Employee ID", { placeholder: "EMP-001" })}
          </div>
          {field("email", "Email", { type: "email" })}
          <DialogFooter>
            {isNew && (
              <Button type="button" variant="outline" disabled={busy || !form.name.trim()} onClick={(e) => submit(e, true)}>
                Save & add another
              </Button>
            )}
            <Button type="submit" disabled={busy || !form.name.trim()}>
              {isNew ? "Add employee" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({ sessionId, existing, open, onClose }: { sessionId: string; existing: Employee[]; open: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseEmployees(text).filter((r) => r.name?.trim()), [text]);
  const preview = useMemo(() => {
    const keys = new Set(existing.map((e) => (e.employeeCode ? `c:${e.employeeCode.toLowerCase()}` : `n:${normalizeName(e.name)}`)));
    let dupes = 0;
    for (const r of parsed) {
      const k = r.employeeCode?.trim() ? `c:${r.employeeCode.trim().toLowerCase()}` : `n:${normalizeName(r.name)}`;
      if (keys.has(k)) dupes++;
      else keys.add(k);
    }
    return { total: parsed.length, dupes };
  }, [parsed, existing]);

  const close = () => {
    setText("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import employees</DialogTitle>
          <DialogDescription>
            Paste one name per line (optionally <code>Name, Department</code>), or upload a CSV with a header row such as{" "}
            <code>Name, Department, Employee ID, Email</code>.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setText(await f.text());
              e.target.value = "";
            }}
          />
          <Button variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <FileUp /> Choose CSV file
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              downloadFile("employees-template.csv", "Name,Department,Employee ID,Email\nJohn Mensah,Finance,EMP-001,john@example.com\n", "text/csv")
            }
          >
            Download template
          </Button>
        </div>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          placeholder={"John Mensah, Finance\nAma Owusu, Operations\nKwame Boateng"}
          className="max-h-[40dvh] min-h-40 overflow-y-auto font-mono text-sm"
          aria-label="Employees to import"
        />
        {preview.total > 0 && (
          <div className="rounded-lg border bg-muted/50 p-3 text-sm">
            <p>
              <strong>{preview.total - preview.dupes}</strong> new employee(s) will be added.
              {preview.dupes > 0 && <span className="text-amber-700"> {preview.dupes} duplicate(s) will be skipped.</span>}
            </p>
            <p className="mt-1 truncate text-muted-foreground">
              Preview: {parsed.slice(0, 5).map((r) => r.name + (r.department ? ` (${r.department})` : "")).join(" · ")}
              {parsed.length > 5 && " …"}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={busy || preview.total - preview.dupes <= 0}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await bulkAddEmployees(sessionId, parsed);
                toast.success(`Imported ${r.added.length} employee(s).${r.skipped.length ? ` Skipped ${r.skipped.length} duplicate(s).` : ""}`);
                close();
              } catch (e) {
                toast.error(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Import {preview.total - preview.dupes > 0 ? preview.total - preview.dupes : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
