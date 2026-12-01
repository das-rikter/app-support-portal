"use client";

import { format, isValid, parse } from "date-fns";
import { BellRing, CalendarIcon, ClockIcon, TriangleAlert } from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "@/lib/utils";

import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useAcknowledgeIncident, useCreateIncident, useUpdateIncident } from "@/hooks/useIncidents";
import { incidentToFormValues } from "@/lib/incidentDb";
import {
  formatDurationMs,
  getIncidentDurations,
  getTimestampOrderWarnings,
  type IncidentTimestamps,
} from "@/lib/incidentMetrics";
import { ROOT_CAUSE_CATEGORIES } from "@/lib/rootCauseCategories";
import { IncidentFormSchema, type IncidentForm } from "@/schemas";
import { TIMESTAMP_SOURCES, type Incident, type TimestampSource } from "@/types/incident";

const inputCls =
  "w-full border border-border rounded-lg px-3 py-1.5 text-sm bg-background text-foreground focus:outline-none focus:border-[#d66a06]" as const;
const inputErrCls =
  "w-full border border-destructive rounded-lg px-3 py-1.5 text-sm bg-background text-foreground focus:outline-none focus:border-destructive" as const;
const labelCls = "text-xs font-semibold text-muted-foreground uppercase tracking-wide" as const;
const fieldCls = "flex flex-col gap-1" as const;
const errMsgCls = "text-xs text-destructive" as const;

const emptyForm = (): IncidentForm => ({
  product: "",
  function: "",
  owner: "",
  lead: "",
  severity: "P3",
  title: "",
  // Timestamps are kept in the `parts` state while editing (local date + time
  // pickers) and converted to ISO on submit, so these are placeholders.
  impactStart: "",
  detectedAt: null,
  acknowledgedAt: null,
  mitigatedAt: null,
  resolvedAt: null,
  impactStartSource: "manual",
  detectedSource: "manual",
  acknowledgedSource: "manual",
  mitigatedSource: "manual",
  resolvedSource: "manual",
  alerted: false,
  alertSrc: "",
  cause: "",
  dasCaused: false,
  rootCauseCategory: "",
  deployTriggered: null,
  postmortemUrl: "",
});

// The five lifecycle timestamps, in the order they appear in the form.
// `key` is the ISO field, `sourceKey` is its source select.
const TIMESTAMP_FIELDS = [
  { key: "impactStart", sourceKey: "impactStartSource", label: "Impact Start", required: true },
  { key: "detectedAt", sourceKey: "detectedSource", label: "Detected", required: false },
  { key: "acknowledgedAt", sourceKey: "acknowledgedSource", label: "Acknowledged", required: false },
  { key: "mitigatedAt", sourceKey: "mitigatedSource", label: "Mitigated", required: false },
  { key: "resolvedAt", sourceKey: "resolvedSource", label: "Resolved", required: false },
] as const;

type TimestampKey = (typeof TIMESTAMP_FIELDS)[number]["key"];

// Local date + time as the pickers use them: "yyyy-MM-dd" and "h:mm AM/PM".
// Both empty means the timestamp is not set.
interface Parts { date: string; time: string }
type AllParts = Record<TimestampKey, Parts>;

const emptyParts = (): AllParts => ({
  impactStart: { date: "", time: "" },
  detectedAt: { date: "", time: "" },
  acknowledgedAt: { date: "", time: "" },
  mitigatedAt: { date: "", time: "" },
  resolvedAt: { date: "", time: "" },
});

// ISO (UTC) -> local date + time for the pickers. Uses the browser's time zone.
function isoToParts(iso: string | null): Parts {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  if (isNaN(d.getTime())) return { date: "", time: "" };
  const h24 = d.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    date: format(d, "yyyy-MM-dd"),
    time: `${h12}:${String(d.getMinutes()).padStart(2, "0")} ${h24 >= 12 ? "PM" : "AM"}`,
  };
}

// Local date + time from the pickers -> ISO (UTC). `new Date(y, m, d, h, min)`
// reads its arguments as LOCAL time, and toISOString() gives UTC. null if
// either half is missing.
function partsToIso(p: Parts): string | null {
  if (!p.date || !p.time) return null;
  const date = parse(p.date, "yyyy-MM-dd", new Date());
  const t = parseTimeValue(p.time);
  if (!isValid(date) || !t) return null;
  const h24 = (t.h % 12) + (t.ampm === "PM" ? 12 : 0);
  const local = new Date(date.getFullYear(), date.getMonth(), date.getDate(), h24, t.m);
  return isNaN(local.getTime()) ? null : local.toISOString();
}

function incidentToParts(inc: Incident | null | undefined): AllParts {
  if (!inc) return emptyParts();
  return {
    impactStart: isoToParts(inc.impactStart),
    detectedAt: isoToParts(inc.detectedAt),
    acknowledgedAt: isoToParts(inc.acknowledgedAt),
    mitigatedAt: isoToParts(inc.mitigatedAt),
    resolvedAt: isoToParts(inc.resolvedAt),
  };
}

const dateToCalendar = (val: string): Date | undefined => {
  if (!val) return undefined;
  const d = parse(val, "yyyy-MM-dd", new Date());
  return isValid(d) ? d : undefined;
}

const calendarToDate = (d: Date): string => format(d, "yyyy-MM-dd");

interface DatePickerProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hasError?: boolean;
}

const DatePickerField = ({ value, onChange, placeholder = "Pick a date", hasError }: DatePickerProps) => {
  const [open, setOpen] = useState(false);
  const selected = dateToCalendar(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={`${hasError ? inputErrCls : inputCls} flex items-center justify-between cursor-pointer`}
        >
          <span className={selected ? "text-foreground" : "text-muted-foreground"}>
            {selected ? format(selected, "MMM d, yyyy") : placeholder}
          </span>
          <CalendarIcon className="h-4 w-4 text-muted-foreground shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          onSelect={(d) => {
            onChange(d ? calendarToDate(d) : "");
            setOpen(false);
          }}
        />
        {value && (
          <div className="border-t px-3 py-2">
            <button
              type="button"
              className="text-xs text-muted-foreground hover:text-foreground"
              onClick={() => { onChange(""); setOpen(false); }}
            >
              Clear date
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function parseTimeValue(val: string): { h: number; m: number; ampm: "AM" | "PM" } | null {
  if (!val) return null;
  const match = val.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return null;
  let h = parseInt(match[1]);
  const m = parseInt(match[2]);
  const period = match[3]?.toUpperCase() as "AM" | "PM" | undefined;
  if (period) return { h: h === 0 ? 12 : h, m, ampm: period };
  const ampm = h >= 12 ? "PM" : "AM";
  if (h === 0) h = 12;
  else if (h > 12) h -= 12;
  return { h, m, ampm };
}

// Turns what the user typed into "h:mm AM/PM", or null if it cannot be read.
// Accepts "2:15 pm", "2:15pm", "215p", "2pm", "14:15". With no am/pm:
//   13-23 -> 24-hour clock (PM), 0 -> 12 AM, 12 -> 12 PM (noon),
//   1-11  -> keeps `fallbackPeriod` (the period already in the field), else AM.
// The result is shown back in the field so the user can see how it was read.
function normalizeTypedTime(input: string, fallbackPeriod: "AM" | "PM" | null): string | null {
  const m = input.trim().toLowerCase().match(/^(\d{1,2}):?(\d{2})?\s*(a|p|am|pm)?$/);
  if (!m) return null;
  let h = parseInt(m[1], 10);
  const min = m[2] ? parseInt(m[2], 10) : 0;
  if (min > 59) return null;
  let period: "AM" | "PM" | null = m[3] ? (m[3].startsWith("p") ? "PM" : "AM") : null;
  if (period) {
    if (h < 1 || h > 12) return null;
  } else if (h === 0) {
    h = 12; period = "AM";
  } else if (h > 23) {
    return null;
  } else if (h > 12) {
    h -= 12; period = "PM";
  } else if (h === 12) {
    period = "PM";
  } else {
    period = fallbackPeriod ?? "AM";
  }
  return `${h}:${String(min).padStart(2, "0")} ${period}`;
}

interface TimePickerProps {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hasError?: boolean;
}

// Typed time input, one-minute precision. `value` is the committed "h:mm AM/PM"
// string (or ""). While the user types, the raw text lives in `draft` and is only
// turned into a value on blur or Enter. Invalid text clears the value so a stale
// time can never be saved by accident.
function TimePickerField({ value, onChange, placeholder = "e.g. 2:15 PM", hasError }: TimePickerProps) {
  const [draft, setDraft] = useState<string | null>(null); // null = not typing, show `value`
  const [badText, setBadText] = useState<string | null>(null);

  const commit = () => {
    if (draft === null) return;
    const text = draft.trim();
    setDraft(null);
    if (text === "") {
      setBadText(null);
      onChange("");
      return;
    }
    const normalized = normalizeTypedTime(text, parseTimeValue(value)?.ampm ?? null);
    if (normalized) {
      setBadText(null);
      onChange(normalized);
    } else {
      setBadText(text);
      onChange("");
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="relative">
        <input
          type="text"
          className={cn(hasError || badText ? inputErrCls : inputCls, "pr-9")}
          placeholder={placeholder}
          value={draft ?? value}
          onChange={(e) => { setDraft(e.target.value); setBadText(null); }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit(); }
          }}
        />
        <ClockIcon className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      </div>
      {badText && <span className={errMsgCls}>Couldn&apos;t read &quot;{badText}&quot;. Try 2:15 PM or 14:15.</span>}
    </div>
  );
}

interface Props {
  open: boolean;
  onClose: () => void;
  editing?: Incident | null;
}

type FieldErrors = Partial<Record<keyof IncidentForm, string>>;

export const IncidentModal = ({ open, onClose, editing }: Props) => {
  const isEdit = !!editing;
  const [prevEditing, setPrevEditing] = useState(editing);
  const [form, setForm] = useState<IncidentForm>(() =>
    editing ? incidentToFormValues(editing) : emptyForm()
  );
  // Local date + time for each of the five timestamps (see TIMESTAMP_FIELDS).
  const [parts, setParts] = useState<AllParts>(() => incidentToParts(editing));
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const resetForm = () => {
    setForm(editing ? incidentToFormValues(editing) : emptyForm());
    setParts(incidentToParts(editing));
    setError(null);
    setFieldErrors({});
  };

  if (prevEditing !== editing) {
    setPrevEditing(editing);
    resetForm();
  }

  const create = useCreateIncident();
  const update = useUpdateIncident();
  const acknowledge = useAcknowledgeIncident();
  const isPending = create.isPending || update.isPending;

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      resetForm();
      onClose();
    }
  };

  // Local pickers -> ISO strings. A timestamp is "set" only when BOTH its date
  // and time are picked; a half-filled pair counts as not set here (the submit
  // handler reports half-filled pairs as an error).
  const isoValues = useMemo<IncidentTimestamps>(
    () => ({
      impactStart: partsToIso(parts.impactStart),
      detectedAt: partsToIso(parts.detectedAt),
      acknowledgedAt: partsToIso(parts.acknowledgedAt),
      mitigatedAt: partsToIso(parts.mitigatedAt),
      resolvedAt: partsToIso(parts.resolvedAt),
    }),
    [parts]
  );
  const durations = getIncidentDurations(isoValues);
  const orderWarnings = getTimestampOrderWarnings(isoValues);

  const setPart = (key: TimestampKey, field: keyof Parts, value: string) => {
    setParts((p) => ({ ...p, [key]: { ...p[key], [field]: value } }));
    if (fieldErrors[key]) {
      setFieldErrors((fe) => { const next = { ...fe }; delete next[key]; return next; });
    }
  };

  // Acknowledge button: the server stamps the time once (it never overwrites an
  // existing value). We copy the stored value back into the form so a later Save
  // does not blank it out.
  const handleAcknowledge = async () => {
    if (editing?.id == null) return;
    setError(null);
    try {
      const updated = await acknowledge.mutateAsync(editing.id);
      setParts((p) => ({ ...p, acknowledgedAt: isoToParts(updated.acknowledgedAt) }));
      setForm((f) => ({ ...f, acknowledgedSource: updated.acknowledgedSource }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not acknowledge incident");
    }
  };

  const showAcknowledgeButton = isEdit && !editing?.acknowledgedAt && !parts.acknowledgedAt.date;

  const set = <K extends keyof IncidentForm>(key: K, value: IncidentForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((fe) => { const next = { ...fe }; delete next[key]; return next; });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    // Blocking checks on the pickers themselves (incomplete input, not order):
    // a timestamp needs both a date and a time, and Impact Start is required.
    const errs: FieldErrors = {};
    for (const f of TIMESTAMP_FIELDS) {
      const { date, time } = parts[f.key];
      if (f.required && !date && !time) errs[f.key] = `${f.label} date and time are required`;
      else if (!date !== !time) errs[f.key] = `Pick both a date and a time for ${f.label}`;
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    // Order problems (e.g. resolved before mitigated) are warnings only and
    // never stop the save, so they are not checked here.
    const candidate: IncidentForm = {
      ...form,
      impactStart: isoValues.impactStart ?? "",
      detectedAt: isoValues.detectedAt ?? null,
      acknowledgedAt: isoValues.acknowledgedAt ?? null,
      mitigatedAt: isoValues.mitigatedAt ?? null,
      resolvedAt: isoValues.resolvedAt ?? null,
    };

    const result = IncidentFormSchema.safeParse(candidate);
    if (!result.success) {
      const zodErrs: FieldErrors = {};
      for (const issue of result.error.issues) {
        const key = issue.path[0] as keyof IncidentForm;
        if (key && !zodErrs[key]) zodErrs[key] = issue.message;
      }
      setFieldErrors(zodErrs);
      return;
    }

    const data = result.data;

    try {
      if (isEdit && editing?.id != null) {
        await update.mutateAsync({ id: editing.id, ...data });
      } else {
        await create.mutateAsync(data);
      }
      onClose();
      setForm(emptyForm());
      setParts(emptyParts());
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    }
  };

  const fe = fieldErrors;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Incident" : "Add Incident"}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4 mt-2">
          {/* Product + Function */}
          <div className={fieldCls}>
            <label className={labelCls}>Product *</label>
            <input className={fe.product ? inputErrCls : inputCls} value={form.product} onChange={(e) => set("product", e.target.value)} />
            {fe.product && <span className={errMsgCls}>{fe.product}</span>}
          </div>
          <div className={fieldCls}>
            <label className={labelCls}>Function / Area</label>
            <input className={inputCls} value={form.function} onChange={(e) => set("function", e.target.value)} />
          </div>

          {/* Owner + Lead */}
          <div className={fieldCls}>
            <label className={labelCls}>Owner</label>
            <input className={inputCls} value={form.owner} onChange={(e) => set("owner", e.target.value)} />
          </div>
          <div className={fieldCls}>
            <label className={labelCls}>Lead</label>
            <input className={inputCls} value={form.lead} onChange={(e) => set("lead", e.target.value)} />
          </div>

          {/* Severity */}
          <div className={fieldCls}>
            <label className={labelCls}>Severity *</label>
            <select className={inputCls} value={form.severity} onChange={(e) => set("severity", e.target.value as IncidentForm["severity"])}>
              <option value="P1">P1 - Critical</option>
              <option value="P2">P2 - High</option>
              <option value="P3">P3 - Medium</option>
              <option value="P4">P4 - Low</option>
            </select>
          </div>

          {/* Title (full width) */}
          <div className={`${fieldCls} col-span-2`}>
            <label className={labelCls}>Title *</label>
            <input className={fe.title ? inputErrCls : inputCls} value={form.title} onChange={(e) => set("title", e.target.value)} />
            {fe.title && <span className={errMsgCls}>{fe.title}</span>}
          </div>

          {/* Lifecycle timestamps: local date + time + source, one row each */}
          <div className="col-span-2 flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">
              Times are entered in your local time zone and stored as UTC.
            </p>
            {TIMESTAMP_FIELDS.map((f) => (
              <div key={f.key} className={fieldCls}>
                <div className="flex items-center justify-between">
                  <label className={labelCls}>{f.label}{f.required ? " *" : ""}</label>
                  {f.key === "acknowledgedAt" && showAcknowledgeButton && (
                    <button
                      type="button"
                      onClick={handleAcknowledge}
                      disabled={acknowledge.isPending}
                      className="flex items-center gap-1 px-2 py-0.5 rounded-md border border-border text-xs font-semibold text-foreground hover:border-[#d66a06] hover:text-[#d66a06] transition-colors disabled:opacity-50"
                    >
                      <BellRing size={12} />
                      {acknowledge.isPending ? "Acknowledging…" : "Acknowledge now"}
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-[1fr_1fr_7.5rem] gap-3">
                  <DatePickerField
                    value={parts[f.key].date}
                    onChange={(v) => setPart(f.key, "date", v)}
                    placeholder="Pick a date"
                    hasError={!!fe[f.key]}
                  />
                  <TimePickerField
                    value={parts[f.key].time}
                    onChange={(v) => setPart(f.key, "time", v)}
                    placeholder="Pick a time"
                    hasError={!!fe[f.key]}
                  />
                  <select
                    className={inputCls}
                    aria-label={`${f.label} source`}
                    value={form[f.sourceKey]}
                    onChange={(e) => set(f.sourceKey, e.target.value as TimestampSource)}
                  >
                    {TIMESTAMP_SOURCES.map((src) => (
                      <option key={src} value={src}>{src}</option>
                    ))}
                  </select>
                </div>
                {fe[f.key] && <span className={errMsgCls}>{fe[f.key]}</span>}
              </div>
            ))}
          </div>

          {/* Live durations (read-only, computed from the timestamps above) */}
          <div className="col-span-2 grid grid-cols-4 gap-3 rounded-lg border border-border bg-muted px-3 py-2">
            {[
              { label: "MTTD", value: durations.mttd },
              { label: "MTTA", value: durations.mtta },
              { label: "Time to mitigate", value: durations.timeToMitigate },
              { label: "Time to resolve", value: durations.timeToResolve },
            ].map((d) => (
              <div key={d.label} className="flex flex-col">
                <span className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">{d.label}</span>
                <span className="text-sm font-semibold tabular-nums text-foreground">{formatDurationMs(d.value)}</span>
              </div>
            ))}
          </div>

          {/* Timestamp order warnings. Never disable Save. */}
          {orderWarnings.length > 0 && (
            <div
              role="status"
              className="col-span-2 flex gap-2 rounded-lg border border-bdr-alert-warning bg-status-warning-bg px-3 py-2 text-sm text-foreground"
            >
              <TriangleAlert size={16} className="text-status-warning shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Check your timestamps (you can still save)</p>
                <ul className="list-disc pl-4">
                  {orderWarnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              </div>
            </div>
          )}

          {/* Cause (full width) */}
          <div className={`${fieldCls} col-span-2`}>
            <label className={labelCls}>Cause</label>
            <input className={inputCls} value={form.cause} onChange={(e) => set("cause", e.target.value)} />
          </div>

          {/* Alert Source */}
          <div className={`${fieldCls} col-span-2`}>
            <label className={labelCls}>Alert Source</label>
            <input className={inputCls} value={form.alertSrc} onChange={(e) => set("alertSrc", e.target.value)} />
          </div>

          {/* Root cause: free text with suggestions (list is pending, see lib/rootCauseCategories.ts) */}
          <div className={fieldCls}>
            <label className={labelCls}>Root Cause Category</label>
            <input
              className={inputCls}
              list="root-cause-categories"
              value={form.rootCauseCategory}
              onChange={(e) => set("rootCauseCategory", e.target.value)}
            />
            <datalist id="root-cause-categories">
              {ROOT_CAUSE_CATEGORIES.map((c) => <option key={c} value={c} />)}
            </datalist>
          </div>

          {/* Deploy triggered: tri-state (null = unknown) */}
          <div className={fieldCls}>
            <label className={labelCls}>Deploy Triggered</label>
            <select
              className={inputCls}
              value={form.deployTriggered === null ? "unknown" : form.deployTriggered ? "yes" : "no"}
              onChange={(e) =>
                set("deployTriggered", e.target.value === "unknown" ? null : e.target.value === "yes")
              }
            >
              <option value="unknown">Unknown</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>

          {/* Postmortem link */}
          <div className={`${fieldCls} col-span-2`}>
            <label className={labelCls}>Postmortem Link</label>
            <input
              className={fe.postmortemUrl ? inputErrCls : inputCls}
              placeholder="https://…"
              value={form.postmortemUrl}
              onChange={(e) => set("postmortemUrl", e.target.value)}
            />
            {fe.postmortemUrl && <span className={errMsgCls}>{fe.postmortemUrl}</span>}
          </div>

          {/* Checkboxes */}
          <div className="col-span-2 flex flex-wrap gap-6 pt-1">
            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium select-none">
              <input type="checkbox" checked={form.alerted} onChange={(e) => set("alerted", e.target.checked)} className="h-4 w-4 rounded accent-[#d66a06]" />
              Alerted
            </label>
            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium select-none">
              <input type="checkbox" checked={form.dasCaused} onChange={(e) => set("dasCaused", e.target.checked)} className="h-4 w-4 rounded accent-[#d66a06]" />
              DAS Caused (Internal)
            </label>
          </div>

          {error && (
            <div className="col-span-2 text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">
              {error}
            </div>
          )}

          <div className="col-span-2 flex gap-3 justify-end pt-2">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="px-4 py-2 rounded-lg border border-border text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 rounded-lg bg-[#d66a06] text-white text-sm font-semibold hover:bg-[#b85505] transition-colors disabled:opacity-50"
            >
              {isPending ? (isEdit ? "Saving…" : "Adding…") : isEdit ? "Save Changes" : "Add Incident"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
