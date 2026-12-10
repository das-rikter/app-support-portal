"use client";

// Root-cause category select for the incident form, with an "+ Add category…"
// option that opens a small inline form (plan section 9.4). Categories come
// from the database. Inactive ones are hidden, except the incident's own
// current value, so an old incident still shows (and keeps) its category.
// Renaming, reordering and deactivating are done in Drizzle Studio for now.

import { Plus } from "lucide-react";
import { useState } from "react";
import { useCreateRootCauseCategory, useRootCauseCategories } from "@/hooks/useRootCauseCategories";

const ADD = "__add__"; // the select option that opens the add form

interface Styles {
  input: string;
  label: string;
  field: string;
  button: string;
}

export function RootCauseCategoryField({ value, onChange, styles }: {
  value: string;
  onChange: (value: string) => void;
  styles: Styles;
}) {
  const { data: categories = [], isLoading } = useRootCauseCategories();
  const create = useCreateRootCauseCategory();
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);

  const current = categories.find((c) => c.value === value);
  const options = categories.filter((c) => c.active || c.value === value);

  function closeAdd() {
    setAdding(false);
    setLabel("");
    setDescription("");
    setError(null);
  }

  async function add() {
    if (!label.trim()) return;
    setError(null);
    try {
      const created = await create.mutateAsync({ label: label.trim(), description: description.trim() });
      onChange(created.value);
      closeAdd();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the category");
    }
  }

  // This sits inside the incident <form>: Enter must add the category, not save the incident.
  function onEnter(e: React.KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      void add();
    }
  }

  return (
    <div className={styles.field}>
      <label className={styles.label}>Root Cause Category</label>
      <select
        className={styles.input}
        value={value}
        disabled={isLoading}
        onChange={(e) => (e.target.value === ADD ? setAdding(true) : onChange(e.target.value))}
      >
        {/* Until the list loads (or if the value is unknown), still show the current value */}
        {!current && <option value={value}>{isLoading ? "Loading…" : value}</option>}
        {options.map((c) => (
          <option key={c.value} value={c.value} title={c.description}>
            {c.label}{c.active ? "" : " (inactive)"}
          </option>
        ))}
        <option value={ADD}>+ Add category…</option>
      </select>
      <span className="text-[11px] text-muted-foreground">{current?.description}</span>

      {adding && (
        <div className="mt-1 flex flex-col gap-2 rounded-lg border border-border bg-secondary/40 p-3">
          <input
            className={styles.input}
            placeholder="Name, e.g. Network"
            aria-label="New category name"
            maxLength={60}
            autoFocus
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={onEnter}
          />
          <input
            className={styles.input}
            placeholder="What it covers (optional)"
            aria-label="New category description"
            maxLength={300}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onKeyDown={onEnter}
          />
          {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
          <div className="flex gap-2">
            <button type="button" className={styles.button} onClick={add} disabled={!label.trim() || create.isPending}>
              <Plus size={12} />
              {create.isPending ? "Adding…" : "Add category"}
            </button>
            <button type="button" className={styles.button} onClick={closeAdd} disabled={create.isPending}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
