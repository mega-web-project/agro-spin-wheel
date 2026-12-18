"use client";

import { useMemo, useRef, useState } from "react";
import { AlertTriangle, FileUp, Gift as GiftIcon, ImagePlus, Minus, Pencil, Plus, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState, LoadingBlock, NoSessionState, PageHeader } from "@/components/admin/page-header";
import { useCurrentDrawState } from "@/hooks/use-app-data";
import { downloadFile } from "@/lib/backup";
import { parseGifts } from "@/lib/csv";
import { addGift, bulkAddGifts, deleteGift, normalizeName, updateGift, type GiftInput } from "@/lib/data";
import { errorMessage } from "@/lib/format";
import { fileToResizedDataUrl } from "@/lib/image";
import type { Gift } from "@/lib/types";

export default function GiftsPage() {
  const state = useCurrentDrawState();
  const [editing, setEditing] = useState<Gift | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Gift | null>(null);

  if (!state) return <LoadingBlock />;
  if (!state.session) return <NoSessionState />;
  const shortage = state.giftUnitsTotal < state.totalEmployees;

  return (
    <>
      <PageHeader
        title="Gifts"
        description={`${state.gifts.length} gift types · ${state.giftUnitsTotal} units total · ${state.giftUnitsRemaining} remaining`}
        actions={
          <>
            <Button variant="outline" onClick={() => setImporting(true)}>
              <Upload /> Import gifts
            </Button>
            <Button onClick={() => setEditing("new")}>
              <Plus /> Add gift
            </Button>
          </>
        }
      />

      {state.gifts.length > 0 && shortage && (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {state.giftUnitsTotal} gift units for {state.totalEmployees} employees: {state.totalEmployees - state.giftUnitsTotal} employee(s) will not win. The event
          will show “No more gifts available” when stock runs out.
        </div>
      )}

      {state.gifts.length === 0 ? (
        <EmptyState
          icon={GiftIcon}
          title="No gifts yet"
          description="Add the prizes for this draw with a photo and quantity. Each spin assigns exactly one gift unit at random, weighted by remaining stock."
          action={
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload /> Import gifts
              </Button>
              <Button onClick={() => setEditing("new")}>
                <Plus /> Add your first gift
              </Button>
            </div>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {state.gifts.map((g) => {
            const remaining = g.quantity - g.awarded;
            return (
              <Card key={g.id} className="gap-0 overflow-hidden py-0">
                <div className="relative aspect-[4/3] bg-gradient-to-br from-violet-50 to-amber-50">
                  {g.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={g.image} alt={g.name} className="size-full object-contain p-4" />
                  ) : (
                    <div className="flex size-full items-center justify-center text-violet-300">
                      <GiftIcon className="size-16" />
                    </div>
                  )}
                  <span
                    className={`absolute top-3 right-3 rounded-full px-2.5 py-1 text-xs font-semibold shadow ${remaining > 0 ? "bg-white text-emerald-700" : "bg-slate-800 text-white"}`}
                  >
                    {remaining > 0 ? `${remaining} left` : "All awarded"}
                  </span>
                </div>
                <CardContent className="space-y-3 p-4">
                  <div>
                    <h3 className="font-semibold">{g.name}</h3>
                    <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">{g.description || "No description"}</p>
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                      <span>
                        {g.awarded} of {g.quantity} awarded
                      </span>
                    </div>
                    <Progress value={g.quantity ? (g.awarded / g.quantity) * 100 : 0} />
                  </div>
                  <div className="flex justify-end gap-1">
                    <Button variant="outline" size="sm" onClick={() => setEditing(g)}>
                      <Pencil /> Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={g.awarded > 0}
                      title={g.awarded > 0 ? "Awarded gifts cannot be deleted" : undefined}
                      onClick={() => setDeleting(g)}
                    >
                      <Trash2 /> Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <GiftDialog sessionId={state.session.id} gift={editing} onClose={() => setEditing(null)} />
      <GiftImportDialog sessionId={state.session.id} existing={state.gifts} open={importing} onClose={() => setImporting(false)} />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={`Delete “${deleting?.name}”?`}
        description="The gift and its stock will be removed from this session."
        confirmLabel="Delete gift"
        destructive
        onConfirm={async () => {
          try {
            await deleteGift(deleting!.id);
            toast.success("Gift deleted.");
          } catch (e) {
            toast.error(errorMessage(e));
          }
        }}
      />
    </>
  );
}

function GiftImportDialog({ sessionId, existing, open, onClose }: { sessionId: string; existing: Gift[]; open: boolean; onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => parseGifts(text).filter((r) => r.name?.trim()), [text]);
  const preview = useMemo(() => {
    const keys = new Set(existing.map((g) => normalizeName(g.name)));
    let dupes = 0;
    let invalid = 0;
    for (const r of parsed) {
      if (!Number.isInteger(r.quantity) || r.quantity < 1 || r.quantity > 100000) {
        invalid++;
        continue;
      }
      const k = normalizeName(r.name);
      if (keys.has(k)) dupes++;
      else keys.add(k);
    }
    return { total: parsed.length, dupes, invalid, usable: parsed.length - dupes - invalid };
  }, [parsed, existing]);

  const close = () => {
    setText("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Import gifts</DialogTitle>
          <DialogDescription>
            Paste one gift per line (Name, Description, Quantity), or upload a CSV with a header row such as{" "}
            <code>Name,Description,Quantity</code>.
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
              downloadFile("gifts-template.csv", "Name,Description,Quantity\nSamsung Galaxy Phone,256 GB storage,2\nWireless Headphones,Noise cancelling,5\n", "text/csv")
            }
          >
            Download template
          </Button>
        </div>
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={10}
          placeholder={"Samsung Galaxy Phone, 256 GB storage, 2\nWireless Headphones, Noise cancelling, 5\nPower Bank"}
          className="max-h-[40dvh] min-h-40 overflow-y-auto font-mono text-sm"
          aria-label="Gifts to import"
        />
        {preview.total > 0 && (
          <div className="rounded-lg border bg-muted/50 p-3 text-sm">
            <p>
              <strong>{preview.usable}</strong> new gift(s) will be added.
              {preview.dupes > 0 && <span className="text-amber-700"> {preview.dupes} duplicate(s) will be skipped.</span>}
              {preview.invalid > 0 && <span className="text-destructive"> {preview.invalid} invalid quantity row(s) will be skipped.</span>}
            </p>
            <p className="mt-1 truncate text-muted-foreground">
              Preview: {parsed.slice(0, 5).map((r) => `${r.name} × ${r.quantity || "?"}`).join(" · ")}
              {parsed.length > 5 && " …"}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={close}>
            Cancel
          </Button>
          <Button
            disabled={busy || preview.usable <= 0}
            onClick={async () => {
              setBusy(true);
              try {
                const valid = parsed.filter(
                  (r) => Number.isInteger(r.quantity) && r.quantity >= 1 && r.quantity <= 100000,
                );
                const r = await bulkAddGifts(sessionId, valid);
                toast.success(`Imported ${r.added.length} gift(s).${r.skipped.length ? ` Skipped ${r.skipped.length} duplicate(s).` : ""}`);
                close();
              } catch (e) {
                toast.error(errorMessage(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            Import {preview.usable > 0 ? preview.usable : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GiftDialog({ sessionId, gift, onClose }: { sessionId: string; gift: Gift | "new" | null; onClose: () => void }) {
  const isNew = gift === "new";
  const [form, setForm] = useState<GiftInput>({ name: "", quantity: 1 });
  const [qtyText, setQtyText] = useState("1");
  const [key, setKey] = useState<unknown>(null);
  if (key !== gift) {
    setKey(gift);
    const next = gift && gift !== "new" ? { name: gift.name, description: gift.description, image: gift.image, quantity: gift.quantity } : { name: "", description: "", quantity: 1 };
    setForm(next);
    setQtyText(String(next.quantity));
  }
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const awarded = gift && gift !== "new" ? gift.awarded : 0;
  const qty = Number(qtyText);

  const setQty = (n: number) => setQtyText(String(Math.max(Math.max(1, awarded), n)));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const input = { ...form, quantity: qty };
      if (isNew) {
        await addGift(sessionId, input);
        toast.success(`${form.name.trim()} added.`);
      } else if (gift) {
        await updateGift(gift.id, input);
        toast.success("Gift updated.");
      }
      onClose();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!gift} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{isNew ? "Add gift" : "Edit gift"}</DialogTitle>
            <DialogDescription>The image, name and description are shown during the mystery gift reveal.</DialogDescription>
          </DialogHeader>

          <div className="flex gap-4">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="relative flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed bg-muted/50 text-muted-foreground hover:border-primary hover:text-primary"
              aria-label="Upload gift image"
            >
              {form.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={form.image} alt="" className="size-full object-contain p-1" />
              ) : (
                <span className="flex flex-col items-center gap-1 text-xs">
                  <ImagePlus className="size-6" /> Upload image
                </span>
              )}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  const image = await fileToResizedDataUrl(f);
                  setForm((prev) => ({ ...prev, image }));
                } catch (err) {
                  toast.error(errorMessage(err));
                }
              }}
            />
            <div className="flex-1 space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="gift-name">Gift name</Label>
                <Input id="gift-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Samsung Galaxy Phone" required autoFocus />
              </div>
              {form.image && (
                <Button type="button" variant="ghost" size="xs" onClick={() => setForm({ ...form, image: undefined })}>
                  <X /> Remove image
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gift-desc">Description</Label>
            <Textarea id="gift-desc" rows={3} value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Latest model with 256 GB storage" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="gift-qty">Quantity</Label>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="icon" onClick={() => setQty((qty || 1) - 1)} aria-label="Decrease quantity">
                <Minus />
              </Button>
              <Input
                id="gift-qty"
                inputMode="numeric"
                className="w-24 text-center"
                value={qtyText}
                onChange={(e) => setQtyText(e.target.value.replace(/[^0-9]/g, ""))}
              />
              <Button type="button" variant="outline" size="icon" onClick={() => setQty((qty || 0) + 1)} aria-label="Increase quantity">
                <Plus />
              </Button>
            </div>
            {awarded > 0 && <p className="text-xs text-muted-foreground">{awarded} already awarded: the quantity cannot go below this.</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !form.name.trim() || !Number.isInteger(qty) || qty < Math.max(1, awarded)}>
              {isNew ? "Add gift" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
