"use client";

import { IncidentModal } from "@/components/incident/IncidentModal";
import { useAcknowledgeIncident, useDeleteIncident, useEngageIncident, useIncidents, useStatusReportSync } from "@/hooks/useIncidents";
import { affectsProduct, getProducts, getYears, incidentTime, incidentYear } from "@/lib/incidentUtils";
import { getOutOfOrderFields, getTimestampOrderWarnings, type IncidentTimestamps } from "@/lib/incidentMetrics";
import type { Incident, TimestampSource } from "@/types/incident";
import {
  BellRing,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  FileText,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Repeat2,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";

const TH = "px-3 py-2.5 text-[11px] uppercase tracking-[0.08em] text-muted-foreground font-bold text-left border-b border-border whitespace-nowrap select-none bg-secondary" as const;
const TD = "px-3 py-2.5 border-b border-border text-[13px] align-middle" as const;

const SEV_CLASS: Record<string, string> = {
  P1: "inline-flex px-2 py-0.5 rounded-full text-[11px] font-extrabold tracking-[0.04em] bg-[rgba(220,38,38,0.12)] text-[#dc2626]",
  P2: "inline-flex px-2 py-0.5 rounded-full text-[11px] font-extrabold tracking-[0.04em] bg-[rgba(217,119,6,0.12)] text-[#d97706]",
  P3: "inline-flex px-2 py-0.5 rounded-full text-[11px] font-extrabold tracking-[0.04em] bg-[rgba(59,130,246,0.12)] text-[#3b82f6]",
  P4: "inline-flex px-2 py-0.5 rounded-full text-[11px] font-extrabold tracking-[0.04em] bg-[rgba(22,163,74,0.12)] text-[#16a34a]",
} as const;


const selectCls = "border border-border rounded-lg px-2.5 py-1.5 text-xs cursor-pointer focus:outline-none bg-background text-foreground focus:border-[#d66a06]" as const;

type SortCol = "date" | "product" | "severity" | "title";

// The six lifecycle timestamps as entered, so Admins can check data entry at a glance.
const TIME_COLUMNS: {
  field: keyof IncidentTimestamps;
  source: "impactStartSource" | "detectedSource" | "acknowledgedSource" | "engagedSource" | "mitigatedSource" | "resolvedSource";
  label: string;
}[] = [
  { field: "impactStart", source: "impactStartSource", label: "Impact Start" },
  { field: "detectedAt", source: "detectedSource", label: "Detected" },
  { field: "acknowledgedAt", source: "acknowledgedSource", label: "Acknowledged" },
  { field: "engagedAt", source: "engagedSource", label: "Engaged" },
  { field: "mitigatedAt", source: "mitigatedSource", label: "Mitigated" },
  { field: "resolvedAt", source: "resolvedSource", label: "Resolved" },
];

// Only non-manual sources get a tag; manual is the normal case.
const SOURCE_TAG: Partial<Record<TimestampSource, string>> = {
  estimated: "Estimated",
  betterstack: "Better Stack",
  datadog: "Datadog",
};

// Browser local time, like the edit form, e.g. "12/10/26, 2:05 PM".
const formatTimestamp = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { month: "numeric", day: "numeric", year: "2-digit", hour: "numeric", minute: "2-digit" });

const PAGE_SIZES = [10, 20, 50, 100] as const;

const SortIcon = ({ active, dir }: { active: boolean; dir: "asc" | "desc" }) => {
  if (!active) return <ChevronsUpDown size={11} className="text-muted-foreground/50 inline ml-0.5" />;
  return dir === "asc"
    ? <ChevronUp size={11} className="text-[#d66a06] inline ml-0.5" />
    : <ChevronDown size={11} className="text-[#d66a06] inline ml-0.5" />;
}

interface SortTHProps {
  col: SortCol;
  children: React.ReactNode;
  activeCol: SortCol;
  dir: "asc" | "desc";
  onSort: (col: SortCol) => void;
}

const SortTH = ({ col, children, activeCol, dir, onSort }: SortTHProps) => (
  <th
    className={TH + " cursor-pointer hover:text-foreground transition-colors"}
    onClick={() => onSort(col)}
  >
    {children}
    <SortIcon active={activeCol === col} dir={dir} />
  </th>
);

export const IncidentManagementTable = () => {
  const { data: incidents = [], isLoading, error } = useIncidents();
  const deleteIncident = useDeleteIncident();
  const acknowledge = useAcknowledgeIncident();
  const engage = useEngageIncident();
  // Better Stack status reports -> incidents: runs on page open, every 5 minutes, and from the button.
  const sync = useStatusReportSync();

  const [search, setSearch] = useState("");
  const [filterYear, setFilterYear] = useState("");
  const [filterProduct, setFilterProduct] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("");
  const [filterOwnership, setFilterOwnership] = useState("");
  const [sortCol, setSortCol] = useState<SortCol>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingIncident, setEditingIncident] = useState<Incident | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Incident | null>(null);

  // "?edit=<id>" in the URL opens that incident's edit modal once the list has
  // loaded. The "Fix" links on the Process & Reliability tab use this.
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pendingEditId, setPendingEditId] = useState<number | null>(() => {
    const raw = Number(searchParams.get("edit"));
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  });
  if (pendingEditId !== null && incidents.length > 0) {
    // Setting state during render (instead of in an effect) is React's
    // recommended way to react to data arriving; it runs once because we
    // clear pendingEditId straight away.
    setPendingEditId(null);
    const target = incidents.find((inc) => inc.id === pendingEditId);
    if (target) {
      setEditingIncident(target);
      setModalOpen(true);
    }
  }

  const allYears = useMemo(() => getYears(incidents), [incidents]);
  const allProducts = useMemo(() => getProducts(incidents), [incidents]);

  const handleSort = (col: SortCol) => {
    if (sortCol === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("desc");
    }
    setPage(1);
  };

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return incidents.filter((d) => {
      if (filterYear && incidentYear(d) !== filterYear) return false;
      if (filterProduct && !affectsProduct(d, filterProduct)) return false;
      if (filterSeverity && d.severity !== filterSeverity) return false;
      if (filterOwnership === "Internal" && !d.dasCaused) return false;
      if (filterOwnership === "External" && d.dasCaused) return false;
      if (q && !(
        d.title.toLowerCase().includes(q) ||
        d.product.toLowerCase().includes(q) ||
        d.function.toLowerCase().includes(q) ||
        (d.cause || "").toLowerCase().includes(q) ||
        (d.owner || "").toLowerCase().includes(q) ||
        (d.lead || "").toLowerCase().includes(q)
      )) return false;
      return true;
    });
  }, [incidents, search, filterYear, filterProduct, filterSeverity, filterOwnership]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      let va: number | string | Date, vb: number | string | Date;
      if (sortCol === "date") { va = incidentTime(a); vb = incidentTime(b); }
      else if (sortCol === "product") { va = a.product; vb = b.product; }
      else if (sortCol === "title") { va = a.title; vb = b.title; }
      else {
        va = ["P1", "P2", "P3", "P4"].indexOf(a.severity);
        vb = ["P1", "P2", "P3", "P4"].indexOf(b.severity);
      }
      if (va < vb) return sortDir === "asc" ? -1 : 1;
      if (va > vb) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [filtered, sortCol, sortDir]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = sorted.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleDelete = async (incident: Incident) => {
    if (incident.id == null) return;
    await deleteIncident.mutateAsync(incident.id);
    setConfirmDelete(null);
  };

  const openAdd = () => { setEditingIncident(null); setModalOpen(true); };
  const openEdit = (inc: Incident) => { setEditingIncident(inc); setModalOpen(true); };
  const closeModal = () => {
    setModalOpen(false);
    setEditingIncident(null);
    // Drop "?edit=" so a page refresh does not reopen the modal.
    if (searchParams.get("edit")) router.replace("/admin/incident-management");
  };

  const resetFilters = () => {
    setSearch("");
    setFilterYear("");
    setFilterProduct("");
    setFilterSeverity("");
    setFilterOwnership("");
    setPage(1);
  };

  const hasActiveFilters = search || filterYear || filterProduct || filterSeverity || filterOwnership;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground text-sm">
        Loading incidents…
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-destructive/30 bg-destructive/10 rounded-2xl p-8 text-center">
        <p className="text-sm text-destructive font-medium">
          {error instanceof Error ? error.message : "Failed to load incidents"}
        </p>
      </div>
    );
  }

  return (
    <>
      {/* Toolbar */}
      <div className="flex flex-wrap gap-3 items-center mb-4 mt-4">
        <input
          type="text"
          placeholder="Search by title, product, function, cause…"
          value={search}
          onChange={(e) => { setSearch(e.target.value); setPage(1); }}
          className="border border-border rounded-lg px-3 py-1.5 text-sm w-72 focus:outline-none focus:border-[#d66a06] bg-background text-foreground"
        />

        <select value={filterYear} onChange={(e) => { setFilterYear(e.target.value); setPage(1); }} className={selectCls}>
          <option value="">All years</option>
          {allYears.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>

        <select value={filterProduct} onChange={(e) => { setFilterProduct(e.target.value); setPage(1); }} className={selectCls}>
          <option value="">All products</option>
          {allProducts.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>

        <select value={filterSeverity} onChange={(e) => { setFilterSeverity(e.target.value); setPage(1); }} className={selectCls}>
          <option value="">All severity</option>
          <option value="P1">P1 – Critical</option>
          <option value="P2">P2 – High</option>
          <option value="P3">P3 – Medium</option>
          <option value="P4">P4 – Low</option>
        </select>

        <select value={filterOwnership} onChange={(e) => { setFilterOwnership(e.target.value); setPage(1); }} className={selectCls}>
          <option value="">All DAS caused</option>
          <option value="Internal">Yes</option>
          <option value="External">No</option>
        </select>

        {hasActiveFilters && (
          <button
            onClick={resetFilters}
            className="px-3 py-1.5 rounded-lg border border-border bg-background text-xs font-semibold text-foreground hover:border-[#d66a06] hover:text-[#d66a06] transition-colors"
          >
            Reset
          </button>
        )}

        <div className="ml-auto flex items-center gap-2">
          {hasActiveFilters && (
            <span className="text-xs text-muted-foreground font-medium">
              {filtered.length} of {incidents.length} incidents
            </span>
          )}
          <span className={"text-xs font-medium " + (sync.error ? "text-destructive" : "text-muted-foreground")}>
            {sync.error
              ? `Better Stack sync failed: ${sync.error.message}`
              : sync.data
                ? `Synced ${new Date(sync.data.syncedAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })} · ` +
                  (sync.data.created || sync.data.resolved
                    ? [sync.data.created && `${sync.data.created} new`, sync.data.resolved && `${sync.data.resolved} resolved`].filter(Boolean).join(", ")
                    : "nothing new")
                : null}
          </span>
          <button
            onClick={() => sync.refetch()}
            disabled={sync.isFetching}
            title="Create incidents from new Better Stack status reports and fill Resolved on closed ones"
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border bg-background text-sm font-semibold text-foreground hover:border-[#d66a06] hover:text-[#d66a06] transition-colors disabled:opacity-60"
          >
            <RefreshCw size={14} className={sync.isFetching ? "animate-spin" : ""} />
            {sync.isFetching ? "Syncing…" : "Sync from Better Stack"}
          </button>
          <button
            onClick={openAdd}
            className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#d66a06] text-white text-sm font-semibold hover:bg-[#b85505] transition-colors"
          >
            <Plus size={15} />
            Add Incident
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="border border-border rounded-md overflow-hidden bg-card shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse min-w-225">
            <thead>
              <tr>
                <SortTH col="date" activeCol={sortCol} dir={sortDir} onSort={handleSort}>Date</SortTH>
                <SortTH col="product" activeCol={sortCol} dir={sortDir} onSort={handleSort}>Product</SortTH>
                <th className={TH}>Function</th>
                <SortTH col="severity" activeCol={sortCol} dir={sortDir} onSort={handleSort}>Severity</SortTH>
                <SortTH col="title" activeCol={sortCol} dir={sortDir} onSort={handleSort}>Incident</SortTH>
                {TIME_COLUMNS.map((c) => <th key={c.field} className={TH}>{c.label}</th>)}
                <th className={TH}>Cause</th>
                <th className={TH}>DAS Caused</th>
                <th className={TH}>Alert</th>
                <th className={TH}>PM</th>
                <th className={TH}></th>
              </tr>
            </thead>
            <tbody>
              {pageRows.length === 0 ? (
                <tr>
                  <td colSpan={10 + TIME_COLUMNS.length}className="px-5 py-12 text-center text-sm text-muted-foreground">
                    No incidents match your filters.
                  </td>
                </tr>
              ) : (
                pageRows.map((d, i) => (
                  <tr key={d.id ?? i} className="hover:bg-secondary/40 transition-colors">
                    <td className={TD + " tabular-nums text-xs font-medium text-muted-foreground whitespace-nowrap"}>{new Date(d.impactStart).toLocaleDateString()}</td>
                    <td className={TD + " font-semibold max-w-40"}>{d.product}</td>
                    <td className={TD + " text-muted-foreground text-xs max-w-28"}>{d.function || "-"}</td>
                    <td className={TD}><span className={SEV_CLASS[d.severity]}>{d.severity}</span></td>
                    <td className={TD + " max-w-64 text-sm"}>
                      {(() => {
                        const warnings = getTimestampOrderWarnings(d);
                        return warnings.length > 0 ? (
                          <span title={`Out-of-order timestamps: ${warnings.join(" ")} Click Edit to fix.`}>
                            <TriangleAlert size={14} className="inline mr-1 -mt-0.5 text-status-warning" aria-label="Out-of-order timestamps" />
                          </span>
                        ) : null;
                      })()}
                      {d.recurring && (() => {
                        // Recurring: same root cause as an earlier incident. When the
                        // earlier one is linked, the icon opens it.
                        const related = incidents.find((x) => x.id === d.relatedIncidentId);
                        return related ? (
                          <button
                            type="button"
                            onClick={() => openEdit(related)}
                            title={`Recurring. Related to #${related.id}: ${related.title}`}
                            className="inline-flex mr-1 -mt-0.5 align-middle text-[#d66a06] hover:opacity-70"
                          >
                            <Repeat2 size={14} aria-label="Recurring, open related incident" />
                          </button>
                        ) : (
                          <span title="Recurring (no earlier incident linked)" className="inline-flex mr-1 -mt-0.5 align-middle text-muted-foreground">
                            <Repeat2 size={14} aria-label="Recurring" />
                          </span>
                        );
                      })()}
                      {d.title}
                      {d.needsTriage && (
                        <span
                          title="Created from a Better Stack status report. Fill in detection method, cause and root-cause category (and check severity, product and impact start), then save to clear this."
                          className="ml-1.5 inline-flex px-[7px] py-[2px] rounded-full text-[10px] font-bold uppercase tracking-wide align-middle whitespace-nowrap bg-[rgba(217,119,6,0.12)] text-[#d97706]"
                        >
                          Needs triage
                        </span>
                      )}
                    </td>
                    {(() => {
                      const outOfOrder = getOutOfOrderFields(d);
                      return TIME_COLUMNS.map((c) => {
                        const iso = d[c.field];
                        const tag = SOURCE_TAG[d[c.source]];
                        // Amber = this time is before the step it should follow.
                        const bad = outOfOrder.has(c.field);
                        return (
                          <td key={c.field}
                            className={TD + " tabular-nums text-xs whitespace-nowrap" +
                              (bad ? " text-[#d97706] font-semibold" : iso ? " font-medium" : " text-muted-foreground")}
                            title={bad ? "Out of order: earlier than the step it should follow. Click Edit to fix." : undefined}>
                            {iso ? formatTimestamp(iso) : "—"}
                            {iso && tag && (
                              <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{tag}</div>
                            )}
                          </td>
                        );
                      });
                    })()}
                    <td className={TD + " text-muted-foreground text-xs max-w-36"}>{d.cause || "-"}</td>
                    <td className={TD}>{d.dasCaused && <Check size={24} className="text-primary-clementine-900 mx-auto" />}</td>
                    <td className={TD}>{d.alerted && <Check size={24} className="text-primary-clementine-900 mx-auto" />}</td>
                    <td className={TD}>
                      {d.postmortemUrl && (
                        <a
                          href={d.postmortemUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open postmortem"
                          className="inline-flex p-1.5 rounded-md hover:bg-secondary text-primary-clementine-900 transition-colors"
                        >
                          <FileText size={16} />
                        </a>
                      )}
                    </td>
                    <td className={TD}>
                      <div className="flex gap-1">
                        {!d.acknowledgedAt && d.id != null && (
                          <button
                            onClick={() => acknowledge.mutate(d.id!)}
                            disabled={acknowledge.isPending && acknowledge.variables === d.id}
                            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-[#d66a06] transition-colors disabled:opacity-50"
                            title="Acknowledge (stamps the time now)"
                          >
                            <BellRing size={13} />
                          </button>
                        )}
                        {!d.engagedAt && d.id != null && (
                          <button
                            onClick={() => engage.mutate(d.id!)}
                            disabled={engage.isPending && engage.variables === d.id}
                            className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-[#d66a06] transition-colors disabled:opacity-50"
                            title="Start response (stamps the engaged time now)"
                          >
                            <Play size={13} />
                          </button>
                        )}
                        <button
                          onClick={() => openEdit(d)}
                          className="p-1.5 rounded-md hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors"
                          title="Edit"
                        >
                          <Pencil size={13} />
                        </button>
                        <button
                          onClick={() => setConfirmDelete(d)}
                          className="p-1.5 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                          title="Delete"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer */}
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-border text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
              className="border border-border rounded px-1.5 py-1 text-xs bg-background text-foreground focus:outline-none"
            >
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-3">
            <span>
              {sorted.length === 0 ? "0" : `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, sorted.length)}`} of {sorted.length}
            </span>
            <div className="flex gap-1">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                className="p-1 rounded hover:bg-secondary disabled:opacity-40 transition-colors"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                className="p-1 rounded hover:bg-secondary disabled:opacity-40 transition-colors"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Edit/Add modal */}
      <IncidentModal open={modalOpen} onClose={closeModal} editing={editingIncident} />

      {/* Delete confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="bg-card border border-border rounded-2xl p-6 max-w-sm w-full shadow-xl">
            <h3 className="text-base font-bold text-foreground mb-2">Delete Incident?</h3>
            <p className="text-sm text-muted-foreground mb-5">
              <span className="font-semibold text-foreground">{confirmDelete.title}</span> will be permanently deleted.
            </p>
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-lg border border-border text-sm font-semibold text-foreground hover:bg-secondary transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDelete(confirmDelete)}
                disabled={deleteIncident.isPending}
                className="px-4 py-2 rounded-lg bg-destructive text-white text-sm font-semibold hover:bg-destructive/90 transition-colors disabled:opacity-50"
              >
                {deleteIncident.isPending ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
