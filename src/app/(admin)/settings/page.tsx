"use client";

import { useEffect, useRef, useState } from "react";
import { useMotionValue } from "framer-motion";
import { ImagePlus, KeyRound, Palette, Plus, RotateCcw, Save, Sparkles, Trash2, Type, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoadingBlock, PageHeader } from "@/components/admin/page-header";
import { Wheel } from "@/components/wheel/wheel";
import { EventBackground } from "@/components/event/event-background";
import { useSettings } from "@/hooks/use-app-data";
import { errorMessage } from "@/lib/format";
import { fileToResizedDataUrl } from "@/lib/image";
import { DEFAULT_SETTINGS, WHEEL_PALETTES, hashPin, updateSettings } from "@/lib/settings";
import { playFanfare, playReveal, setSoundEnabled } from "@/lib/sound";
import type { AppSettings, BackgroundStyle } from "@/lib/types";
import { cn } from "@/lib/utils";

const BACKGROUNDS: { value: BackgroundStyle; label: string; description: string }[] = [
  { value: "aurora", label: "Aurora", description: "Flowing coloured light" },
  { value: "starfield", label: "Starfield", description: "Twinkling stars" },
  { value: "spotlight", label: "Spotlights", description: "Sweeping stage beams" },
  { value: "solid", label: "Minimal", description: "Calm dark gradient" },
];

type Draft = Omit<AppSettings, "key" | "adminPinHash" | "activeSessionId">;

export default function SettingsPage() {
  const settings = useSettings();
  const [edits, setEdits] = useState<Draft | null>(null);
  const [pin, setPin] = useState("");
  const [saving, setSaving] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  const rotation = useMotionValue(0);

  useEffect(() => {
    let raf = 0;
    const loop = () => {
      rotation.set(rotation.get() + 0.15);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [rotation]);

  if (!settings) return <LoadingBlock />;
  // `edits` is null until the user changes something; until then the form mirrors the saved settings.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { key, adminPinHash, activeSessionId, ...saved } = settings;
  const draft: Draft = edits ?? saved;
  const setDraft = setEdits;
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setEdits({ ...draft, [k]: v });
  const dirty = (Object.keys(draft) as (keyof Draft)[]).some((k) => JSON.stringify(draft[k]) !== JSON.stringify(settings[k]));

  const save = async () => {
    setSaving(true);
    try {
      if (!draft.eventName.trim()) throw new Error("Event name is required.");
      await updateSettings({ ...draft, eventName: draft.eventName.trim(), companyName: draft.companyName.trim() });
      setEdits(null);
      toast.success("Event settings saved.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const previewEntries = (draft.wheelMode === "gifts" ? ["Smartphone", "Smart TV", "Laptop", "Air Fryer", "Gift Voucher", "Hamper"] : ["Ama Owusu", "John Mensah", "Kwame Boateng", "Efua Asante", "Kofi Adjei", "Abena Darko", "Yaw Ofori", "Akosua Nyarko"]).map((n) => ({ id: n, label: n }));

  return (
    <>
      <PageHeader
        title="Event Settings"
        description="Customise how the event looks and behaves on the big screen."
        actions={
          <>
            <Button variant="outline" disabled={!dirty} onClick={() => setDraft(null)}>
              Discard
            </Button>
            <Button onClick={save} disabled={!dirty || saving}>
              <Save /> {saving ? "Saving…" : "Save changes"}
            </Button>
          </>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <Tabs defaultValue="branding">
          <TabsList className="mb-4">
            <TabsTrigger value="branding">
              <Type /> Branding
            </TabsTrigger>
            <TabsTrigger value="appearance">
              <Palette /> Appearance
            </TabsTrigger>
            <TabsTrigger value="experience">
              <Sparkles /> Experience
            </TabsTrigger>
            <TabsTrigger value="security">
              <KeyRound /> Security
            </TabsTrigger>
          </TabsList>

          <TabsContent value="branding">
            <Card>
              <CardHeader>
                <CardTitle>Branding</CardTitle>
                <CardDescription>Shown at the top of the event screen and the winners board.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Event name" id="eventName">
                    <Input id="eventName" value={draft.eventName} onChange={(e) => set("eventName", e.target.value)} />
                  </Field>
                  <Field label="Company name" id="companyName">
                    <Input id="companyName" value={draft.companyName} onChange={(e) => set("companyName", e.target.value)} />
                  </Field>
                </div>
                <Field label="Event subtitle" id="subtitle">
                  <Input id="subtitle" value={draft.subtitle} onChange={(e) => set("subtitle", e.target.value)} />
                </Field>
                <div className="space-y-1.5">
                  <Label>Company logo</Label>
                  <div className="flex items-center gap-4">
                    <div className="flex size-20 items-center justify-center overflow-hidden rounded-xl border bg-[repeating-conic-gradient(#f1f1f1_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
                      {draft.logo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={draft.logo} alt="Logo preview" className="size-full object-contain p-1" />
                      ) : (
                        <ImagePlus className="size-6 text-muted-foreground" />
                      )}
                    </div>
                    <input
                      ref={logoRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (!f) return;
                        try {
                          set("logo", await fileToResizedDataUrl(f, 480, "image/png"));
                        } catch (err) {
                          toast.error(errorMessage(err));
                        }
                      }}
                    />
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={() => logoRef.current?.click()}>
                        Upload logo
                      </Button>
                      {draft.logo && (
                        <Button variant="ghost" size="sm" onClick={() => set("logo", undefined)}>
                          <Trash2 /> Remove
                        </Button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">A transparent PNG looks best on the dark event background.</p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="appearance">
            <Card>
              <CardHeader>
                <CardTitle>Colours & wheel</CardTitle>
                <CardDescription>Event Mode uses a dark premium theme with your accent colours.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid gap-4 sm:grid-cols-3">
                  <ColorField label="Primary (gold)" value={draft.primaryColor} onChange={(v) => set("primaryColor", v)} />
                  <ColorField label="Secondary (purple)" value={draft.secondaryColor} onChange={(v) => set("secondaryColor", v)} />
                  <ColorField label="Accent (electric blue)" value={draft.accentColor} onChange={(v) => set("accentColor", v)} />
                </div>

                <div className="space-y-2">
                  <Label>Wheel colour palette</Label>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {Object.entries(WHEEL_PALETTES).map(([key, p]) => {
                      const active = JSON.stringify(p.colors) === JSON.stringify(draft.wheelPalette);
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => set("wheelPalette", p.colors)}
                          className={cn("rounded-lg border p-2 text-left text-sm transition", active ? "border-primary ring-1 ring-primary" : "hover:border-foreground/30")}
                        >
                          <div className="mb-1.5 flex h-5 overflow-hidden rounded">
                            {p.colors.map((c, i) => (
                              <span key={i} className="flex-1" style={{ background: c }} />
                            ))}
                          </div>
                          {p.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <span className="text-xs text-muted-foreground">Custom:</span>
                    {draft.wheelPalette.map((c, i) => (
                      <div key={i} className="group relative">
                        <input
                          type="color"
                          value={c}
                          aria-label={`Wheel colour ${i + 1}`}
                          onChange={(e) => set("wheelPalette", draft.wheelPalette.map((x, j) => (j === i ? e.target.value : x)))}
                          className="size-8 cursor-pointer rounded border bg-transparent p-0.5"
                        />
                        {draft.wheelPalette.length > 2 && (
                          <button
                            type="button"
                            onClick={() => set("wheelPalette", draft.wheelPalette.filter((_, j) => j !== i))}
                            className="absolute -top-1.5 -right-1.5 hidden size-4 items-center justify-center rounded-full bg-foreground text-[10px] text-background group-hover:flex"
                            aria-label="Remove colour"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                    {draft.wheelPalette.length < 12 && (
                      <Button variant="outline" size="icon-sm" onClick={() => set("wheelPalette", [...draft.wheelPalette, draft.primaryColor])} aria-label="Add colour">
                        <Plus />
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Background style</Label>
                  <div className="grid gap-2 sm:grid-cols-4">
                    {BACKGROUNDS.map((b) => (
                      <button
                        key={b.value}
                        type="button"
                        onClick={() => set("backgroundStyle", b.value)}
                        className={cn(
                          "overflow-hidden rounded-lg border text-left text-sm transition",
                          draft.backgroundStyle === b.value ? "border-primary ring-1 ring-primary" : "hover:border-foreground/30",
                        )}
                      >
                        <div
                          className="event-root relative h-16 overflow-hidden"
                          style={{ "--ev-primary": draft.primaryColor, "--ev-secondary": draft.secondaryColor, "--ev-accent": draft.accentColor } as React.CSSProperties}
                        >
                          <EventBackground style={b.value} compact />
                        </div>
                        <div className="p-2">
                          <p className="font-medium">{b.label}</p>
                          <p className="text-xs text-muted-foreground">{b.description}</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="spin-dur">Spin duration: {draft.spinDurationSeconds}s</Label>
                  <input
                    id="spin-dur"
                    type="range"
                    min={4}
                    max={15}
                    step={1}
                    value={draft.spinDurationSeconds}
                    onChange={(e) => set("spinDurationSeconds", Number(e.target.value))}
                    className="w-full max-w-sm accent-[var(--primary)]"
                  />
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      primaryColor: DEFAULT_SETTINGS.primaryColor,
                      secondaryColor: DEFAULT_SETTINGS.secondaryColor,
                      accentColor: DEFAULT_SETTINGS.accentColor,
                      wheelPalette: DEFAULT_SETTINGS.wheelPalette,
                      backgroundStyle: DEFAULT_SETTINGS.backgroundStyle,
                    })
                  }
                >
                  <RotateCcw /> Reset appearance
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="experience">
            <Card>
              <CardHeader>
                <CardTitle>Show experience</CardTitle>
                <CardDescription>Celebration effects during the live draw.</CardDescription>
              </CardHeader>
              <CardContent className="divide-y">
                <div className="space-y-2 pb-4">
                  <p className="font-medium">The wheel shows</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {(
                      [
                        { value: "gifts", title: "Gifts", text: "The wheel lands on a gift, then a random eligible employee is matched to it and revealed." },
                        { value: "employees", title: "Employees", text: "The wheel lands on an employee, then their randomly assigned gift is revealed." },
                      ] as const
                    ).map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        onClick={() => set("wheelMode", o.value)}
                        aria-pressed={draft.wheelMode === o.value}
                        className={cn("rounded-lg border p-3 text-left text-sm transition", draft.wheelMode === o.value ? "border-primary ring-1 ring-primary" : "hover:border-foreground/30")}
                      >
                        <span className="block font-medium">{o.title}</span>
                        <span className="block text-xs text-muted-foreground">{o.text}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <Toggle
                  label="Sound effects"
                  description="Wheel ticks, fanfare and gift reveal chimes."
                  checked={draft.soundEnabled}
                  onChange={(v) => set("soundEnabled", v)}
                  extra={
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setSoundEnabled(true);
                        playFanfare();
                        setTimeout(playReveal, 1500);
                      }}
                    >
                      <Volume2 /> Test
                    </Button>
                  }
                />
                <Toggle label="Confetti" description="Confetti bursts for winners and the final celebration." checked={draft.confettiEnabled} onChange={(v) => set("confettiEnabled", v)} />
                <Toggle
                  label={draft.wheelMode === "gifts" ? "Suspense name reveal" : "Mystery gift reveal"}
                  description={
                    draft.wheelMode === "gifts"
                      ? "After the prize is shown, names shuffle on screen (AND THE WINNER IS…) before landing on the winner. When off, the winner is shown straight away."
                      : "Show a closed golden gift box and an OPEN YOUR GIFT button before revealing the prize. When off, the prize is shown right after the announcement."
                  }
                  checked={draft.mysteryRevealEnabled}
                  onChange={(v) => set("mysteryRevealEnabled", v)}
                />
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="security">
            <Card>
              <CardHeader>
                <CardTitle>Admin PIN</CardTitle>
                <CardDescription>
                  Require a PIN to leave Event Mode and return to Admin Mode, so guests can’t open the admin screens during the event.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm">
                  Status:{" "}
                  {settings.adminPinHash ? <span className="font-medium text-emerald-700">PIN enabled</span> : <span className="text-muted-foreground">No PIN set</span>}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Input
                    type="password"
                    inputMode="numeric"
                    placeholder="New PIN (4–12 digits)"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 12))}
                    className="w-56"
                    aria-label="New admin PIN"
                  />
                  <Button
                    disabled={pin.length < 4}
                    onClick={async () => {
                      await updateSettings({ adminPinHash: await hashPin(pin) });
                      setPin("");
                      toast.success("Admin PIN saved.");
                    }}
                  >
                    Set PIN
                  </Button>
                  {settings.adminPinHash && (
                    <Button
                      variant="outline"
                      onClick={async () => {
                        await updateSettings({ adminPinHash: undefined });
                        toast.success("Admin PIN removed.");
                      }}
                    >
                      Remove PIN
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <Card className="h-fit gap-0 overflow-hidden py-0 xl:sticky xl:top-20">
          <div
            className="event-root relative overflow-hidden p-6"
            style={{ "--ev-primary": draft.primaryColor, "--ev-secondary": draft.secondaryColor, "--ev-accent": draft.accentColor } as React.CSSProperties}
          >
            <EventBackground style={draft.backgroundStyle} compact />
            <div className="relative text-center">
              {draft.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={draft.logo} alt="" className="mx-auto mb-2 h-10 object-contain" />
              )}
              <p className="text-[10px] tracking-[0.3em] text-white/60 uppercase">{draft.companyName}</p>
              <p className="font-display text-gold text-xl font-bold">{draft.eventName || "Event name"}</p>
              <p className="text-xs text-white/70">{draft.subtitle}</p>
            </div>
            <Wheel
              entries={previewEntries}
              palette={draft.wheelPalette}
              rotation={rotation}
              className="relative mx-auto mt-6 w-full max-w-[300px]"
              hub={<span className="font-display text-gold text-sm font-black">SPIN</span>}
            />
          </div>
          <p className="border-t p-3 text-center text-xs text-muted-foreground">Live preview{dirty && " · unsaved changes"}</p>
        </Card>
      </div>
    </>
  );
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <div className="flex items-center gap-2">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="size-9 cursor-pointer rounded border p-0.5" aria-label={label} />
        <Input value={value} onChange={(e) => /^#[0-9a-fA-F]{0,6}$/.test(e.target.value) && onChange(e.target.value)} className="font-mono" />
      </div>
    </div>
  );
}

function Toggle({
  label,
  description,
  checked,
  onChange,
  extra,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 py-4">
      <div className="flex-1">
        <p className="font-medium">{label}</p>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {extra}
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}
