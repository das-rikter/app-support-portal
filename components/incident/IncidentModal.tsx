"use client";

import { format, isValid, parse } from "date-fns";
import { BellRing, CalendarIcon, ClockIcon, Play, TriangleAlert } from "lucide-react";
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
import {
  useAcknowledgeIncident,
  useCreateIncident,
  useEngageIncident,
  useIncidentCauses,
  useIncidents,
  useUpdateIncident,
} from "@/hooks/useIncidents";
import { AUDIENCES, DETECTION_METHODS, IMPACT_LEVELS } from "@/lib/incidentClassification";
import { incidentToFormValues } from "@/lib/incidentDb";
import {
  formatDurationMs,
  getIncidentDurations,
  getTimestampOrderWarnings,
  type IncidentTimestamps,
} from "@/lib/incidentMetrics";
import { incidentDateLabel, incidentTime } from "@/lib/incidentUtils";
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

// Form state is IncidentForm, except the three classification selects may be
// "" (nothing picked yet). They start empty so the user makes a real choice;
// Zod rejects "" on submit with "Pick a ...".
type FormState = Omit<IncidentForm, "audience" | "impactLevel" | "detectionMethod"> & {
  audience: IncidentForm["audience"] | "";
  impactLevel: IncidentForm["impactLevel"] | "";
  detectionMethod: IncidentForm["detectionMethod"] | "";
};

const emptyForm = (): FormState => ({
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
  engagedAt: null,
  mitigatedAt: null,
  resolvedAt: null,
  impactStartSource: "manual",
  detectedSource: "manual",
  acknowledgedSource: "manual",
  engagedSource: "manual",
  mitigatedSource: "manual",
  resolvedSource: "manual",
  audience: "",
  impactLevel: "",
  detectionMethod: "",
  detectionDetail: "",
  cause: "",
  rootCauseCategory: "unknown",
  vendor: "",
  dasCaused: false,
  deployTriggered: null,
  recurring: false,
  relatedIncidentId: null,
  postmortemUrl: "",
});

// The six lifecycle timestamps, in form order. `key` is the ISO field,
// `sourceKey` its source select, `quick` = shown in quick start mode.
const TIMESTAMP_FIELDS = [
  { key: "impactStart", sourceKey: "impactStartSource", label: "Impact Start", required: true, quick: true },
  { key: "detectedAt", sourceKey: "detectedSource", label: "Detected", required: false, quick: true },
  { key: "acknowledgedAt", sourceKey: "acknowledgedSource", label: "Acknowledged", required: false, quick: false },
  { key: "engagedAt", sourceKey: "engagedSource", label: "Engaged (response started)", required: false, quick: false },
  { key: "mitigatedAt", sourceKey: "mitigatedSource", label: "Mitigated", required: false, quick: false },
  { key: "resolvedAt", sourceKey: "resolvedSource", label: "Resolved", required: false, quick: false },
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
  engagedAt: { date: "", time: "" },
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

// A new incident starts with Impact Start and Detected set to "now".
function newIncidentParts(): AllParts {
  const now = isoToParts(new Date().toISOString());
  return { ...emptyParts(), impactStart: now, detectedAt: now };
}

function incidentToParts(inc: Incident | null | undefined): AllParts {
  if (!inc) return newIncidentParts();
  return {
    impactStart: isoToParts(inc.impactStart),
    detectedAt: isoToParts(inc.detectedAt),
    acknowledgedAt: isoToParts(inc.acknowledgedAt),
    engagedAt: isoToParts(inc.engagedAt),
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

// How an incident appears in the related-incident picker: "#12 · 2026-03-10 · Title".
// The leading "#id" is what gets parsed back out.
function relatedLabel(inc: Incident): string {
  return `#${inc.id} · ${incidentDateLabel(inc)} · ${inc.title}`;
}
function parseRelatedId(text: string): number | null {
  const m = text.trim().match(/^#(\d+)\b/);
  return m ? Number(m[1]) : null;
}

const sectionCls = "col-span-2 text-xs font-bold uppercase tracking-wide text-foreground border-b border-border pb-1 mt-2" as const;
const stampBtnCls =
  "flex items-center gap-1 px-2 py-0.5 rounded-md border border-border text-xs font-semibold text-foreground hover:border-[#d66a06] hover:text-[#d66a06] transition-colors disabled:opacity-50" as const;
const checkboxLabelCls = "flex items-center gap-2 cursor-pointer text-sm font-medium select-none" as const;
const checkboxCls = "h-4 w-4 rounded accent-[#d66a06]" as const;

export const IncidentModal = ({ open, onClose, editing }: Props) => {
  const isEdit = !!editing;
  const [prevEditing, setPrevEditing] = useState(editing);
  const [prevOpen, setPrevOpen] = useState(open);
  const [form, setForm] = useState<FormState>(() =>
    editing ? incidentToFormValues(editing) : emptyForm()
  );
  // Local date + time for each of the six timestamps (see TIMESTAMP_FIELDS).
  const [parts, setParts] = useState<AllParts>(() => incidentToParts(editing));
  // Quick start: a new incident shows only what is needed right now; the rest
  // is filled in later with Edit. Editing always shows the full form.
  const [quick, setQuick] = useState(!editing);
  // Raw text typed in the related-incident picker (null = show the saved link).
  const [relatedDraft, setRelatedDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const resetForm = () => {
    setForm(editing ? incidentToFormValues(editing) : emptyForm());
    setParts(incidentToParts(editing));
    setQuick(!editing);
    setRelatedDraft(null);
    setError(null);
    setFieldErrors({});
  };

  // Reset when a different incident is passed in, and every time the modal
  // opens, so a new incident's "now" defaults are current.
  if (prevEditing !== editing) {
    setPrevEditing(editing);
    resetForm();
  }
  if (prevOpen !== open) {
    setPrevOpen(open);
    if (open) resetForm();
  }

  const create = useCreateIncident();
  const update = useUpdateIncident();
  const acknowledge = useAcknowledgeIncident();
  const engage = useEngageIncident();
  const { data: allIncidents = [] } = useIncidents();
  const { data: causes = [] } = useIncidentCauses();
  const isPending = create.isPending || update.isPending;

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) onClose();
  };

  // Local pickers -> ISO strings. A timestamp is "set" only when BOTH its date
  // and time are picked; a half-filled pair counts as not set here (the submit
  // handler reports half-filled pairs as an error).
  const isoValues = useMemo<IncidentTimestamps>(
    () => ({
      impactStart: partsToIso(parts.impactStart),
      detectedAt: partsToIso(parts.detectedAt),
      acknowledgedAt: partsToIso(parts.acknowledgedAt),
      engagedAt: partsToIso(parts.engagedAt),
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

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((fe) => { const next = { ...fe }; delete next[key]; return next; });
    }
  };

  // "Acknowledge now" / "Start response": the server stamps the time once and
  // never overwrites it. We copy the stored value back into the form so a later
  // Save does not blank it out.
  const stamp = async (field: "acknowledgedAt" | "engagedAt") => {
    if (editing?.id == null) return;
    setError(null);
    const isAck = field === "acknowledgedAt";
    try {
      const updated = await (isAck ? acknowledge : engage).mutateAsync(editing.id);
      setParts((p) => ({ ...p, [field]: isoToParts(updated[field]) }));
      setForm((f) =>
        isAck
          ? { ...f, acknowledgedSource: updated.acknowledgedSource }
          : { ...f, engagedSource: updated.engagedSource }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update incident");
    }
  };
  const showStampButton = (field: "acknowledgedAt" | "engagedAt") =>
    isEdit && !editing?.[field] && !parts[field].date;

  // Incidents the related picker offers: never this one, only ones that started
  // earlier (when this incident's impact start is known), newest first.
  const relatedOptions = useMemo(() => {
    const start = isoValues.impactStart ? new Date(isoValues.impactStart).getTime() : null;
    return allIncidents
      .filter((i) => i.id != null && i.id !== editing?.id && (start === null || incidentTime(i) < start))
      .sort((a, b) => incidentTime(b) - incidentTime(a));
  }, [allIncidents, editing?.id, isoValues.impactStart]);
  const savedRelated = allIncidents.find((i) => i.id === form.relatedIncidentId);
  const relatedText =
    relatedDraft ?? (savedRelated ? relatedLabel(savedRelated) : form.relatedIncidentId ? `#${form.relatedIncidentId}` : "");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    // Blocking checks on incomplete input (not order): a timestamp needs both a
    // date and a time, Impact Start is required, and a typed related incident
    // must match one from the list.
    const errs: FieldErrors = {};
    for (const f of TIMESTAMP_FIELDS) {
      const { date, time } = parts[f.key];
      if (f.required && !date && !time) errs[f.key] = `${f.label} date and time are required`;
      else if (!date !== !time) errs[f.key] = `Pick both a date and a time for ${f.label}`;
    }
    if (form.recurring && relatedDraft && relatedDraft.trim() !== "" && parseRelatedId(relatedDraft) === null) {
      errs.relatedIncidentId = "Pick an incident from the list, or clear the field";
    }
    if (Object.keys(errs).length > 0) {
      setFieldErrors(errs);
      return;
    }

    // Order problems (e.g. resolved before mitigated) are warnings only and
    // never stop the save, so they are not checked here.
    const candidate = {
      ...form,
      impactStart: isoValues.impactStart ?? "",
      detectedAt: isoValues.detectedAt ?? null,
      acknowledgedAt: isoValues.acknowledgedAt ?? null,
      engagedAt: isoValues.engagedAt ?? null,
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
      // A hidden field failing in quick start would be invisible, so show the full form.
      if (quick && Object.keys(zodErrs).some((k) => !QUICK_FIELDS.has(k))) setQuick(false);
      return;
    }

    try {
      if (isEdit && editing?.id != null) {
        await update.mutateAsync({ id: editing.id, ...result.data });
      } else {
        await create.mutateAsync(result.data);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred");
    }
  };

  const fe = fieldErrors;
  const full = !quick;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Incident" : "Add Incident"}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="grid grid-cols-2 gap-4 mt-2">
          {/* Quick start toggle (new incidents only) */}
          {!isEdit && (
            <div className="col-span-2 flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-xs">
              <span className="text-muted-foreground">
                {quick ? "Quick start: just what you know now. Fill in the rest later with Edit." : "Showing the full form."}
              </span>
              <button type="button" onClick={() => setQuick((q) => !q)} className="font-semibold text-[#d66a06] hover:underline whitespace-nowrap">
                {quick ? "Show full form" : "Back to quick start"}
              </button>
            </div>
          )}

          {/* ── Basics ── */}
          <div className={`${fieldCls} col-span-2`}>
            <label className={labelCls}>Title *</label>
            <input className={fe.title ? inputErrCls : inputCls} value={form.title} onChange={(e) => set("title", e.target.value)} />
            {fe.title && <span className={errMsgCls}>{fe.title}</span>}
          </div>
          <div className={fieldCls}>
            <label className={labelCls}>Product *</label>
            <input className={fe.product ? inputErrCls : inputCls} value={form.product} onChange={(e) => set("product", e.target.value)} />
            {fe.product && <span className={errMsgCls}>{fe.product}</span>}
          </div>
          <div className={fieldCls}>
            <label className={labelCls}>Severity *</label>
            <select className={inputCls} value={form.severity} onChange={(e) => set("severity", e.target.value as IncidentForm["severity"])}>
              <option value="P1">P1 - Critical</option>
              <option value="P2">P2 - High</option>
              <option value="P3">P3 - Medium</option>
              <option value="P4">P4 - Low</option>
            </select>
          </div>
          {full && (
            <>
              <div className={fieldCls}>
                <label className={labelCls}>Function / Area</label>
                <input className={inputCls} value={form.function} onChange={(e) => set("function", e.target.value)} />
              </div>
              <div className={fieldCls}>
                <label className={labelCls}>Owner</label>
                <input className={inputCls} value={form.owner} onChange={(e) => set("owner", e.target.value)} />
              </div>
              <div className={fieldCls}>
                <label className={labelCls}>Lead</label>
                <input className={inputCls} value={form.lead} onChange={(e) => set("lead", e.target.value)} />
              </div>
            </>
          )}

          {/* ── Classification ── */}
          <div className={sectionCls}>Classification</div>
          <div className={fieldCls}>
            <label className={labelCls}>Detection Method *</label>
            <select
              className={fe.detectionMethod ? inputErrCls : inputCls}
              value={form.detectionMethod}
              onChange={(e) => set("detectionMethod", e.target.value as FormState["detectionMethod"])}
            >
              <option value="">Select…</option>
              {DETECTION_METHODS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
            </select>
            {fe.detectionMethod && <span className={errMsgCls}>{fe.detectionMethod}</span>}
          </div>
          <div className={fieldCls}>
            <label className={labelCls}>Audience *</label>
            <select
              className={fe.audience ? inputErrCls : inputCls}
              value={form.audience}
              onChange={(e) => set("audience", e.target.value as FormState["audience"])}
            >
              <option value="">Select…</option>
              {AUDIENCES.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
            {fe.audience && <span className={errMsgCls}>{fe.audience}</span>}
          </div>
          <div className={fieldCls}>
            <label className={labelCls}>Impact Level *</label>
            <select
              className={fe.impactLevel ? inputErrCls : inputCls}
              value={form.impactLevel}
              onChange={(e) => set("impactLevel", e.target.value as FormState["impactLevel"])}
            >
              <option value="">Select…</option>
              {IMPACT_LEVELS.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
            </select>
            {fe.impactLevel && <span className={errMsgCls}>{fe.impactLevel}</span>}
          </div>
          {full && (
            <div className={fieldCls}>
              <label className={labelCls}>Detection Detail</label>
              <input
                className={inputCls}
                placeholder="e.g. which tool or client"
                value={form.detectionDetail}
                onChange={(e) => set("detectionDetail", e.target.value)}
              />
            </div>
          )}

          {/* ── Timeline: local date + time + source, one row each ── */}
          <div className={sectionCls}>Timeline</div>
          <div className="col-span-2 flex flex-col gap-3">
            <p className="text-xs text-muted-foreground">
              Times are entered in your local time zone and stored as UTC.
            </p>
            {TIMESTAMP_FIELDS.filter((f) => full || f.quick).map((f) => (
              <div key={f.key} className={fieldCls}>
                <div className="flex items-center justify-between">
                  <label className={labelCls}>{f.label}{f.required ? " *" : ""}</label>
                  {f.key === "acknowledgedAt" && showStampButton("acknowledgedAt") && (
                    <button type="button" onClick={() => stamp("acknowledgedAt")} disabled={acknowledge.isPending} className={stampBtnCls}>
                      <BellRing size={12} />
                      {acknowledge.isPending ? "Acknowledging…" : "Acknowledge now"}
                    </button>
                  )}
                  {f.key === "engagedAt" && showStampButton("engagedAt") && (
                    <button type="button" onClick={() => stamp("engagedAt")} disabled={engage.isPending} className={stampBtnCls}>
                      <Play size={12} />
                      {engage.isPending ? "Starting…" : "Start response"}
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
          {full && (
            <div className="col-span-2 grid grid-cols-5 gap-3 rounded-lg border border-border bg-muted px-3 py-2">
              {[
                { label: "MTTD", value: durations.mttd },
                { label: "MTTA", value: durations.mtta },
                { label: "Time to engage", value: durations.timeToEngage },
                { label: "Time to mitigate", value: durations.timeToMitigate },
                { label: "Time to resolve", value: durations.timeToResolve },
              ].map((d) => (
                <div key={d.label} className="flex flex-col">
                  <span className="text-[11px] uppercase tracking-wide text-muted-foreground font-semibold">{d.label}</span>
                  <span className="text-sm font-semibold tabular-nums text-foreground">{formatDurationMs(d.value)}</span>
                </div>
              ))}
            </div>
          )}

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

          {full && (
            <>
              {/* ── Root cause ── */}
              <div className={sectionCls}>Root Cause</div>
              <div className={fieldCls}>
                <label className={labelCls}>Cause</label>
                {/* Free text, but suggests causes already in use so labels don't drift */}
                <input
                  className={inputCls}
                  list="incident-causes"
                  placeholder="e.g. Disk space, DNS, Secret Key"
                  value={form.cause}
                  onChange={(e) => set("cause", e.target.value)}
                />
                <datalist id="incident-causes">
                  {causes.map((c) => <option key={c.cause} value={c.cause} />)}
                </datalist>
              </div>
              <div className={fieldCls}>
                <label className={labelCls}>Root Cause Category</label>
                <select
                  className={inputCls}
                  value={form.rootCauseCategory}
                  onChange={(e) => set("rootCauseCategory", e.target.value as IncidentForm["rootCauseCategory"])}
                >
                  {ROOT_CAUSE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value} title={c.description}>{c.label}</option>
                  ))}
                </select>
                <span className="text-[11px] text-muted-foreground">
                  {ROOT_CAUSE_CATEGORIES.find((c) => c.value === form.rootCauseCategory)?.description}
                </span>
              </div>
              <div className={fieldCls}>
                <label className={labelCls}>Vendor</label>
                <input
                  className={inputCls}
                  placeholder="Third party involved, if any"
                  value={form.vendor}
                  onChange={(e) => set("vendor", e.target.value)}
                />
              </div>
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
              <div className="col-span-2 flex flex-wrap gap-6 pt-1">
                <label className={checkboxLabelCls}>
                  <input type="checkbox" checked={form.dasCaused} onChange={(e) => set("dasCaused", e.target.checked)} className={checkboxCls} />
                  Internally caused (DAS)
                </label>
                <label className={checkboxLabelCls}>
                  <input
                    type="checkbox"
                    checked={form.recurring}
                    onChange={(e) => {
                      set("recurring", e.target.checked);
                      // A related incident only makes sense for a recurring one.
                      if (!e.target.checked) {
                        set("relatedIncidentId", null);
                        setRelatedDraft(null);
                      }
                    }}
                    className={checkboxCls}
                  />
                  Recurring (same root cause as an earlier incident)
                </label>
              </div>

              {/* Related incident: searchable by "#id · date · title", enabled only when recurring */}
              <div className={`${fieldCls} col-span-2`}>
                <label className={labelCls}>Related Earlier Incident</label>
                <input
                  className={fe.relatedIncidentId ? inputErrCls : inputCls}
                  list="related-incidents"
                  disabled={!form.recurring}
                  placeholder={form.recurring ? "Type to search by title or date (optional)" : "Check Recurring to link an earlier incident"}
                  value={relatedText}
                  onChange={(e) => {
                    setRelatedDraft(e.target.value);
                    set("relatedIncidentId", parseRelatedId(e.target.value));
                  }}
                  onBlur={() => {
                    // Once the text is a valid pick (or empty), show the canonical label.
                    if (relatedDraft !== null && (relatedDraft.trim() === "" || parseRelatedId(relatedDraft) !== null)) {
                      setRelatedDraft(null);
                    }
                  }}
                />
                <datalist id="related-incidents">
                  {relatedOptions.map((i) => <option key={i.id} value={relatedLabel(i)} />)}
                </datalist>
                {fe.relatedIncidentId && <span className={errMsgCls}>{fe.relatedIncidentId}</span>}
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
            </>
          )}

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

// Fields visible in quick start mode (used to switch to the full form when a
// hidden field fails validation).
const QUICK_FIELDS = new Set<string>([
  "title", "product", "severity", "impactStart", "detectedAt", "detectionMethod", "audience", "impactLevel",
]);
