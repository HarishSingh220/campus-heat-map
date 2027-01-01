"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { InlineAlert, EmptyPanel, ErrorPanel, LoadingPanel } from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { TopicStatusStamp } from "@/components/TopicStatusStamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import {
  createAdminSociety,
  decideAdminSocietyClaim,
  isAbortError,
  listAdminEvents,
  listAdminSocietyClaims,
  listAdminSocieties,
  toApiError,
  updateAdminEvent,
  updateAdminSociety,
  type ApiError,
} from "@/lib/api";
import {
  formatDate,
  formatDateTime,
  getEventTiming,
  isoToLocalDateTimeInput,
  isValidTimeZone,
  localDateTimeToIso,
  pluralize,
  timeZoneLabel,
} from "@/lib/format";
import {
  buttonClass,
  FACT_LABEL,
  FIELD_ERROR,
  FIELD_HINT,
  FIELD_INPUT,
  FIELD_LABEL,
  FIELD_SELECT,
  FIELD_TEXTAREA,
  LINK_UNDERLINE,
} from "@/lib/styles";
import type {
  AdminEvent,
  AdminSocietyClaim,
  AdminSocietyClaimDecisionInput,
  AdminSocietyInput,
  Society,
  SocietyClaimStatus,
  SocietyMembershipRole,
  TopicStatus,
  TopicView,
  UpdateAdminEventInput,
} from "@/lib/types";

const ADMIN_PAGE_LIMIT = 20;

interface ManagerProps {
  adminToken: string;
  onAuthLost: (error: ApiError) => void;
}

function handleManagerError(
  caught: unknown,
  onAuthLost: (error: ApiError) => void,
): string {
  const apiError = toApiError(caught);
  if (apiError.status === 401 || apiError.status === 403) {
    onAuthLost(apiError);
    return "";
  }
  return apiError.message || "Something went wrong. Try again.";
}

function trimOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function AdminPager({
  offset,
  total,
  loading,
  label,
  onOffsetChange,
}: {
  offset: number;
  total: number;
  loading: boolean;
  label: string;
  onOffsetChange: (next: number) => void;
}) {
  if (total <= ADMIN_PAGE_LIMIT) return null;
  const page = Math.floor(offset / ADMIN_PAGE_LIMIT) + 1;
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE_LIMIT));
  return (
    <nav
      aria-label={label}
      className="flex flex-wrap items-center justify-between gap-3"
    >
      <button
        type="button"
        onClick={() => onOffsetChange(Math.max(0, offset - ADMIN_PAGE_LIMIT))}
        disabled={offset <= 0 || loading}
        className={buttonClass("outline", { size: "sm" })}
      >
        Previous
      </button>
      <p className="text-sm text-faded" aria-live="polite">
        Page {page} of {pages}
      </p>
      <button
        type="button"
        onClick={() => onOffsetChange(offset + ADMIN_PAGE_LIMIT)}
        disabled={offset + ADMIN_PAGE_LIMIT >= total || loading}
        className={buttonClass("outline", { size: "sm" })}
      >
        Next
      </button>
    </nav>
  );
}

/* ==========================================================================
   Societies
   ========================================================================== */

interface SocietyFormState {
  name: string;
  slug: string;
  description: string;
  logoUrl: string;
  contactEmail: string;
  websiteUrl: string;
  instagramUrl: string;
  linkedinUrl: string;
  verified: boolean;
}

type SocietyFieldKey =
  | "name"
  | "slug"
  | "logoUrl"
  | "contactEmail"
  | "websiteUrl"
  | "instagramUrl"
  | "linkedinUrl";

function societyToForm(society: Society | null): SocietyFormState {
  return {
    name: society?.name ?? "",
    slug: society?.slug ?? "",
    description: society?.description ?? "",
    logoUrl: society?.logo_url ?? "",
    contactEmail: society?.contact_email ?? "",
    websiteUrl: society?.website_url ?? "",
    instagramUrl: society?.instagram_url ?? "",
    linkedinUrl: society?.linkedin_url ?? "",
    verified: society?.verified ?? false,
  };
}

function validateSocietyForm(
  form: SocietyFormState,
  mode: "create" | "edit",
): { errors: Partial<Record<SocietyFieldKey, string>>; patch: AdminSocietyInput | null } {
  const errors: Partial<Record<SocietyFieldKey, string>> = {};
  const name = form.name.trim();
  const slug = form.slug.trim();
  const email = form.contactEmail.trim();

  if (name.length === 0) errors.name = "Name the society.";
  else if (name.length > 160) errors.name = "Keep the name under 160 characters.";
  if (slug.length > 0 && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    errors.slug = "Use lowercase letters, numbers and single hyphens.";
  }
  if (email.length > 0 && !isEmail(email)) {
    errors.contactEmail = "Enter a valid email address.";
  }
  const urlFields: [SocietyFieldKey, string][] = [
    ["logoUrl", form.logoUrl],
    ["websiteUrl", form.websiteUrl],
    ["instagramUrl", form.instagramUrl],
    ["linkedinUrl", form.linkedinUrl],
  ];
  for (const [key, raw] of urlFields) {
    const value = raw.trim();
    if (value.length > 0 && !isHttpUrl(value)) {
      errors[key] = "Use a full http(s):// URL, or leave blank.";
    }
  }

  if (Object.keys(errors).length > 0) return { errors, patch: null };

  const patch: AdminSocietyInput = {
    name,
    slug: slug.length > 0 ? slug : undefined,
    description: trimOrNull(form.description),
    logo_url: trimOrNull(form.logoUrl),
    contact_email: trimOrNull(form.contactEmail),
    website_url: trimOrNull(form.websiteUrl),
    instagram_url: trimOrNull(form.instagramUrl),
    linkedin_url: trimOrNull(form.linkedinUrl),
    verified: form.verified,
  };
  if (mode === "create" && slug.length === 0) delete patch.slug;
  return { errors: {}, patch };
}

function SocietyEditorForm({
  mode,
  society,
  adminToken,
  onSaved,
  onCancel,
  onAuthLost,
}: {
  mode: "create" | "edit";
  society: Society | null;
  adminToken: string;
  onSaved: (society: Society, message: string) => void;
  onCancel: () => void;
  onAuthLost: (error: ApiError) => void;
}) {
  const [form, setForm] = useState<SocietyFormState>(() => societyToForm(society));
  const [errors, setErrors] = useState<Partial<Record<SocietyFieldKey, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const prefix = mode === "create" ? "admin-society-new" : `admin-society-${society?.id ?? "x"}`;

  const update = <K extends keyof SocietyFormState>(
    key: K,
    value: SocietyFormState[K],
  ) => {
    setForm((previous) => ({ ...previous, [key]: value }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const { errors: found, patch } = validateSocietyForm(form, mode);
    if (!patch) {
      setErrors(found);
      const firstKey = Object.keys(found)[0];
      if (firstKey) document.getElementById(`${prefix}-${firstKey}`)?.focus();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (mode === "create") {
        const created = await createAdminSociety(adminToken, {
          ...patch,
          name: patch.name ?? form.name.trim(),
        });
        onSaved(created, `Created ${created.name}.`);
      } else if (society) {
        const updated = await updateAdminSociety(adminToken, society.id, patch);
        onSaved(updated, `Saved ${updated.name}.`);
      }
    } catch (caught) {
      const message = handleManagerError(caught, onAuthLost);
      if (message) setFormError(message);
    } finally {
      setSaving(false);
    }
  };

  const fieldError = (key: SocietyFieldKey, id: string) =>
    errors[key] ? (
      <p id={`${id}-error`} className={FIELD_ERROR} role="alert">
        {errors[key]}
      </p>
    ) : null;

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label={mode === "create" ? "New society" : `Edit ${society?.name ?? "society"}`}
      className="space-y-4"
    >
      {formError ? <InlineAlert>{formError}</InlineAlert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={`${prefix}-name`} className={FIELD_LABEL}>
            Name
          </label>
          <input
            id={`${prefix}-name`}
            name="name"
            type="text"
            autoComplete="off"
            value={form.name}
            onChange={(event) => update("name", event.target.value)}
            maxLength={160}
            disabled={saving}
            required
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? `${prefix}-name-error` : undefined}
            className={FIELD_INPUT}
          />
          {fieldError("name", `${prefix}-name`)}
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-slug`} className={FIELD_LABEL}>
            Slug
          </label>
          <input
            id={`${prefix}-slug`}
            name="slug"
            type="text"
            value={form.slug}
            onChange={(event) => update("slug", event.target.value)}
            maxLength={80}
            disabled={saving}
            placeholder="e.g. debating-society"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={errors.slug ? true : undefined}
            aria-describedby={
              errors.slug ? `${prefix}-slug-error` : `${prefix}-slug-hint`
            }
            className={FIELD_INPUT}
          />
          {errors.slug ? (
            fieldError("slug", `${prefix}-slug`)
          ) : (
            <p id={`${prefix}-slug-hint`} className={FIELD_HINT}>
              {mode === "create"
                ? "Optional — leave blank to derive it from the name."
                : "Changing this changes the society page URL."}
            </p>
          )}
        </div>
        <div className="min-w-0 sm:col-span-2">
          <label htmlFor={`${prefix}-description`} className={FIELD_LABEL}>
            Description
          </label>
          <textarea
            id={`${prefix}-description`}
            name="description"
            value={form.description}
            onChange={(event) => update("description", event.target.value)}
            rows={3}
            maxLength={2000}
            disabled={saving}
            className={FIELD_TEXTAREA}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-contactEmail`} className={FIELD_LABEL}>
            Contact email
          </label>
          <input
            id={`${prefix}-contactEmail`}
            name="contact_email"
            type="email"
            autoComplete="off"
            value={form.contactEmail}
            onChange={(event) => update("contactEmail", event.target.value)}
            maxLength={254}
            disabled={saving}
            aria-invalid={errors.contactEmail ? true : undefined}
            aria-describedby={
              errors.contactEmail ? `${prefix}-contactEmail-error` : undefined
            }
            className={FIELD_INPUT}
          />
          {fieldError("contactEmail", `${prefix}-contactEmail`)}
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-logoUrl`} className={FIELD_LABEL}>
            Logo URL
          </label>
          <input
            id={`${prefix}-logoUrl`}
            name="logo_url"
            type="url"
            inputMode="url"
            value={form.logoUrl}
            onChange={(event) => update("logoUrl", event.target.value)}
            maxLength={500}
            placeholder="https://…"
            disabled={saving}
            aria-invalid={errors.logoUrl ? true : undefined}
            aria-describedby={errors.logoUrl ? `${prefix}-logoUrl-error` : undefined}
            className={FIELD_INPUT}
          />
          {fieldError("logoUrl", `${prefix}-logoUrl`)}
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-websiteUrl`} className={FIELD_LABEL}>
            Website URL
          </label>
          <input
            id={`${prefix}-websiteUrl`}
            name="website_url"
            type="url"
            inputMode="url"
            value={form.websiteUrl}
            onChange={(event) => update("websiteUrl", event.target.value)}
            maxLength={500}
            placeholder="https://…"
            disabled={saving}
            aria-invalid={errors.websiteUrl ? true : undefined}
            aria-describedby={
              errors.websiteUrl ? `${prefix}-websiteUrl-error` : undefined
            }
            className={FIELD_INPUT}
          />
          {fieldError("websiteUrl", `${prefix}-websiteUrl`)}
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-instagramUrl`} className={FIELD_LABEL}>
            Instagram URL
          </label>
          <input
            id={`${prefix}-instagramUrl`}
            name="instagram_url"
            type="url"
            inputMode="url"
            value={form.instagramUrl}
            onChange={(event) => update("instagramUrl", event.target.value)}
            maxLength={500}
            placeholder="https://instagram.com/…"
            disabled={saving}
            aria-invalid={errors.instagramUrl ? true : undefined}
            aria-describedby={
              errors.instagramUrl ? `${prefix}-instagramUrl-error` : undefined
            }
            className={FIELD_INPUT}
          />
          {fieldError("instagramUrl", `${prefix}-instagramUrl`)}
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-linkedinUrl`} className={FIELD_LABEL}>
            LinkedIn URL
          </label>
          <input
            id={`${prefix}-linkedinUrl`}
            name="linkedin_url"
            type="url"
            inputMode="url"
            value={form.linkedinUrl}
            onChange={(event) => update("linkedinUrl", event.target.value)}
            maxLength={500}
            placeholder="https://linkedin.com/…"
            disabled={saving}
            aria-invalid={errors.linkedinUrl ? true : undefined}
            aria-describedby={
              errors.linkedinUrl ? `${prefix}-linkedinUrl-error` : undefined
            }
            className={FIELD_INPUT}
          />
          {fieldError("linkedinUrl", `${prefix}-linkedinUrl`)}
        </div>
        <div className="flex items-end">
          <label
            htmlFor={`${prefix}-verified`}
            className="inline-flex min-h-11 cursor-pointer items-center gap-3 font-body font-bold text-ink"
          >
            <input
              id={`${prefix}-verified`}
              name="verified"
              type="checkbox"
              checked={form.verified}
              onChange={(event) => update("verified", event.target.checked)}
              disabled={saving}
              className="h-5 w-5 accent-stamp"
            />
            <span>Verified society</span>
          </label>
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className={buttonClass("primary")}>
          {saving
            ? "Saving…"
            : mode === "create"
              ? "Create society"
              : "Save changes"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className={buttonClass("outline")}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function AdminSocietiesManager({ adminToken, onAuthLost }: ManagerProps) {
  const [items, setItems] = useState<Society[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const seq = ++seqRef.current;
      setStatus("loading");
      setError(null);
      listAdminSocieties(
        adminToken,
        {
          limit: ADMIN_PAGE_LIMIT,
          offset,
          q: appliedQuery || undefined,
        },
        controller.signal,
      ).then(
        (response) => {
          if (!active || seq !== seqRef.current) return;
          setItems(response.items);
          setTotal(response.total);
          setStatus("ready");
        },
        (caught: unknown) => {
          if (!active || seq !== seqRef.current || isAbortError(caught)) return;
          const message = handleManagerError(caught, onAuthLost);
          if (!message) return;
          setError(message);
          setStatus("error");
        },
      );
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [adminToken, offset, appliedQuery, reloadNonce, onAuthLost]);

  const reload = () => setReloadNonce((value) => value + 1);

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreating(false);
    setEditingId(null);
    const nextQuery = queryInput.trim();
    if (nextQuery === appliedQuery && offset === 0) {
      reload();
      return;
    }
    setOffset(0);
    setAppliedQuery(nextQuery);
  };

  const handleSaved = (updated: Society, message: string) => {
    setNotice(message);
    setCreating(false);
    setEditingId(null);
    if (status === "ready" && items.some((item) => item.id === updated.id)) {
      setItems((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );
    } else {
      reload();
    }
  };

  const handleCreated = (created: Society, message: string) => {
    setNotice(message);
    setCreating(false);
    setQueryInput("");
    setAppliedQuery("");
    if (offset === 0) {
      setItems((previous) => [
        created,
        ...previous.filter((item) => item.id !== created.id),
      ]);
      setTotal((previous) => previous + 1);
    } else {
      setOffset(0);
    }
    reload();
  };

  return (
    <section aria-labelledby="desk-societies-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="desk-societies-heading"
            className="font-headline text-2xl font-extrabold leading-tight"
          >
            Societies
          </h2>
          <p className="mt-1 text-sm text-faded" aria-live="polite">
            {status === "ready"
              ? `${pluralize(total, "society", "societies")} in the directory.`
              : status === "error"
                ? "The society ledger didn’t load."
                : "Loading societies…"}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <form
            onSubmit={handleSearch}
            role="search"
            className="flex flex-wrap items-end gap-2"
          >
            <div className="min-w-0">
              <label htmlFor="desk-society-search" className={FIELD_LABEL}>
                Search societies
              </label>
              <input
                id="desk-society-search"
                name="q"
                type="search"
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                maxLength={100}
                placeholder="Name or slug"
                className={FIELD_INPUT}
              />
            </div>
            <button type="submit" className={buttonClass("outline")}>
              Search
            </button>
            {queryInput || appliedQuery ? (
              <button
                type="button"
                onClick={() => {
                  setQueryInput("");
                  setOffset(0);
                  setAppliedQuery("");
                }}
                className={buttonClass("outline")}
              >
                Clear
              </button>
            ) : null}
          </form>
          <button
            type="button"
            onClick={() => {
              setCreating((value) => !value);
              setEditingId(null);
            }}
            aria-expanded={creating}
            aria-controls="desk-society-create"
            className={buttonClass(creating ? "outline" : "primary")}
          >
            {creating ? "Close form" : "New society"}
          </button>
        </div>
      </div>

      {notice ? (
        <p
          role="status"
          aria-live="polite"
          className="border-l-4 border-ink bg-newsprint-dim px-3 py-2 text-sm font-bold"
        >
          {notice}
        </p>
      ) : null}

      {creating ? (
        <div id="desk-society-create" className="border-2 border-ink p-4 sm:p-5">
          <h3 className="mb-3 font-headline text-xl font-extrabold">
            Add a society to the directory
          </h3>
          <SocietyEditorForm
            mode="create"
            society={null}
            adminToken={adminToken}
            onSaved={handleCreated}
            onCancel={() => setCreating(false)}
            onAuthLost={onAuthLost}
          />
        </div>
      ) : null}

      {status === "loading" && items.length === 0 ? (
        <LoadingPanel label="Pulling the society ledger…" lines={4} />
      ) : null}

      {status === "error" && items.length === 0 ? (
        <ErrorPanel
          title="The society ledger didn’t load"
          message={error ?? "Could not load societies. Try again."}
          onRetry={reload}
        />
      ) : null}

      {status === "ready" && items.length === 0 ? (
        <EmptyPanel
          stamp={appliedQuery ? "No match" : "No societies"}
          title={
            appliedQuery
              ? "No societies match that search"
              : "No societies in the directory yet"
          }
        >
          <p className="mt-2 text-sm leading-relaxed text-faded">
            {appliedQuery
              ? `Nothing matches “${appliedQuery}”. Try a different name or slug.`
              : "Use “New society” above to add the first one."}
          </p>
        </EmptyPanel>
      ) : null}

      {error && items.length > 0 ? (
        <InlineAlert>
          {error}{" "}
          <button
            type="button"
            onClick={reload}
            className={`${LINK_UNDERLINE} font-bold`}
          >
            Try again
          </button>
        </InlineAlert>
      ) : null}

      {status === "loading" && items.length > 0 ? (
        <p role="status" aria-live="polite" className="text-sm text-faded">
          Updating the society ledger…
        </p>
      ) : null}

      {items.length > 0 ? (
        <ul className="divide-y-2 divide-ink border-2 border-ink">
          {items.map((society) => {
            const editing = editingId === society.id;
            const followerCount = society.follower_count ?? 0;
            return (
              <li key={society.id} className="p-4 sm:p-5">
                <div className="grid gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] md:items-center md:gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words font-headline text-lg font-bold leading-tight">
                        {society.name}
                      </p>
                      {society.verified ? (
                        <VerifiedSeal />
                      ) : (
                        <Stamp tone="faded" size="sm">
                          Unverified
                        </Stamp>
                      )}
                    </div>
                    <p className="break-all text-sm text-faded">
                      /societies/{society.slug}
                      {society.contact_email ? ` · ${society.contact_email}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                    <span>
                      <span className={FACT_LABEL}>Followers</span>{" "}
                      <span className="font-bold tabular-nums">{followerCount}</span>
                    </span>
                    <span className="text-faded">
                      Created {formatDate(society.created_at)}
                    </span>
                    <Link
                      href={`/societies/${encodeURIComponent(society.slug)}`}
                      className={`${LINK_UNDERLINE} font-bold`}
                    >
                      View page
                    </Link>
                  </div>
                  <div className="md:justify-self-end">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(editing ? null : society.id);
                        setCreating(false);
                        setNotice(null);
                      }}
                      aria-expanded={editing}
                      aria-controls={`admin-society-editor-${society.id}`}
                      className={buttonClass("outline", { size: "sm" })}
                    >
                      {editing ? "Close" : "Edit"}
                    </button>
                  </div>
                </div>
                {editing ? (
                  <div
                    id={`admin-society-editor-${society.id}`}
                    className="mt-4 border-t-2 border-ink pt-4"
                  >
                    <SocietyEditorForm
                      key={society.id}
                      mode="edit"
                      society={society}
                      adminToken={adminToken}
                      onSaved={handleSaved}
                      onCancel={() => setEditingId(null)}
                      onAuthLost={onAuthLost}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <AdminPager
        offset={offset}
        total={total}
        loading={status === "loading"}
        label="Society pages"
        onOffsetChange={(next) => {
          setEditingId(null);
          setOffset(next);
        }}
      />
    </section>
  );
}

/* ==========================================================================
   Society claims
   ========================================================================== */

const CLAIM_ROLES: SocietyMembershipRole[] = ["owner", "editor", "viewer"];

function claimStatusTone(status: SocietyClaimStatus): "red" | "ink" | "faded" {
  if (status === "approved") return "ink";
  if (status === "rejected") return "faded";
  return "red";
}

export function AdminClaimsManager({ adminToken, onAuthLost }: ManagerProps) {
  const [statusFilter, setStatusFilter] = useState<"all" | SocietyClaimStatus>(
    "pending",
  );
  const [items, setItems] = useState<AdminSocietyClaim[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const [roleDraft, setRoleDraft] = useState<Record<string, SocietyMembershipRole>>({});
  const seqRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const seq = ++seqRef.current;
      setStatus("loading");
      setError(null);
      listAdminSocietyClaims(
        adminToken,
        {
          limit: ADMIN_PAGE_LIMIT,
          offset,
          status: statusFilter === "all" ? undefined : statusFilter,
        },
        controller.signal,
      ).then(
        (response) => {
          if (!active || seq !== seqRef.current) return;
          setItems(response.items);
          setTotal(response.total);
          setStatus("ready");
        },
        (caught: unknown) => {
          if (!active || seq !== seqRef.current || isAbortError(caught)) return;
          const message = handleManagerError(caught, onAuthLost);
          if (!message) return;
          setError(message);
          setStatus("error");
        },
      );
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [adminToken, offset, statusFilter, reloadNonce, onAuthLost]);

  const reload = () => setReloadNonce((value) => value + 1);

  const decide = async (
    claim: AdminSocietyClaim,
    decision: "approved" | "rejected",
  ) => {
    if (busyId) return;
    setBusyId(claim.id);
    setConfirmRejectId(null);
    setRowError(null);
    setNotice(null);
    const payload: AdminSocietyClaimDecisionInput =
      decision === "approved"
        ? {
            decision,
            role:
              roleDraft[claim.id] ??
              (claim.role && CLAIM_ROLES.includes(claim.role)
                ? claim.role
                : "editor"),
          }
        : { decision };
    try {
      const updated = await decideAdminSocietyClaim(adminToken, claim.id, payload);
      const nextStatus = updated?.status ?? decision;
      setNotice(
        decision === "approved"
          ? `Approved ${claimLabel(claim)}${payload.role ? ` as ${payload.role}` : ""}.`
          : `Rejected ${claimLabel(claim)}.`,
      );
      if (statusFilter === "pending") {
        setItems((previous) => previous.filter((item) => item.id !== claim.id));
        setTotal((previous) => Math.max(0, previous - 1));
      } else {
        setItems((previous) =>
          previous.map((item) =>
            item.id === claim.id
              ? {
                  ...item,
                  ...(updated ?? {}),
                  status: nextStatus,
                  decided_at: updated?.decided_at ?? new Date().toISOString(),
                }
              : item,
          ),
        );
      }
    } catch (caught) {
      const message = handleManagerError(caught, onAuthLost);
      if (message) setRowError({ id: claim.id, message });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section aria-labelledby="desk-claims-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="desk-claims-heading"
            className="font-headline text-2xl font-extrabold leading-tight"
          >
            Society claims
          </h2>
          <p className="mt-1 text-sm text-faded" aria-live="polite">
            {status === "ready"
              ? `${pluralize(total, "claim")} ${
                  statusFilter === "all" ? "on file" : `marked ${statusFilter}`
                }.`
              : status === "error"
                ? "The claims ledger didn’t load."
                : "Loading claims…"}
          </p>
        </div>
        <div className="min-w-0">
          <label htmlFor="desk-claims-filter" className={FIELD_LABEL}>
            Show
          </label>
          <select
            id="desk-claims-filter"
            name="claim_status"
            value={statusFilter}
            onChange={(event) => {
              setStatusFilter(event.target.value as "all" | SocietyClaimStatus);
              setOffset(0);
              setNotice(null);
              setConfirmRejectId(null);
            }}
            className={FIELD_SELECT}
          >
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="all">All claims</option>
          </select>
        </div>
      </div>

      {notice ? (
        <p
          role="status"
          aria-live="polite"
          className="border-l-4 border-ink bg-newsprint-dim px-3 py-2 text-sm font-bold"
        >
          {notice}
        </p>
      ) : null}

      {status === "loading" && items.length === 0 ? (
        <LoadingPanel label="Pulling the claims ledger…" lines={4} />
      ) : null}

      {status === "error" && items.length === 0 ? (
        <ErrorPanel
          title="The claims ledger didn’t load"
          message={error ?? "Could not load claims. Try again."}
          onRetry={reload}
        />
      ) : null}

      {status === "ready" && items.length === 0 ? (
        <EmptyPanel
          stamp={statusFilter === "pending" ? "All clear" : "No claims"}
          title={
            statusFilter === "pending"
              ? "No claims waiting for a decision"
              : statusFilter === "all"
                ? "No society claims on file"
                : `No ${statusFilter} claims`
          }
        >
          <p className="mt-2 text-sm leading-relaxed text-faded">
            {statusFilter === "pending"
              ? "When a reader asks to help run a society, the claim lands here for review."
              : "Try another filter to see other claims."}
          </p>
        </EmptyPanel>
      ) : null}

      {error && items.length > 0 ? (
        <InlineAlert>
          {error}{" "}
          <button
            type="button"
            onClick={reload}
            className={`${LINK_UNDERLINE} font-bold`}
          >
            Try again
          </button>
        </InlineAlert>
      ) : null}

      {status === "loading" && items.length > 0 ? (
        <p role="status" aria-live="polite" className="text-sm text-faded">
          Updating the claims ledger…
        </p>
      ) : null}

      {items.length > 0 ? (
        <ul className="divide-y-2 divide-ink border-2 border-ink">
          {items.map((claim) => {
            const busy = busyId === claim.id;
            const pending = claim.status === "pending";
            const role =
              roleDraft[claim.id] ??
              (claim.role && CLAIM_ROLES.includes(claim.role)
                ? claim.role
                : "editor");
            const societyName = claim.society_name ?? "Unknown society";
            const readerName = claim.user_display_name ?? "Unknown reader";
            return (
              <li key={claim.id} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Stamp tone={claimStatusTone(claim.status)} size="sm">
                        {claim.status}
                      </Stamp>
                      {claim.role ? (
                        <Stamp tone="ink" size="sm">
                          {claim.role}
                        </Stamp>
                      ) : null}
                    </div>
                    <p className="mt-2 break-words font-headline text-lg font-bold leading-tight">
                      {claim.society_slug ? (
                        <Link
                          href={`/societies/${encodeURIComponent(claim.society_slug)}`}
                          className={LINK_UNDERLINE}
                        >
                          {societyName}
                        </Link>
                      ) : (
                        societyName
                      )}
                    </p>
                    <p className="mt-0.5 break-words text-sm">
                      <span className="font-bold">{readerName}</span>
                    </p>
                  </div>
                  <p className="text-sm text-faded">
                    Requested {formatDateTime(claim.created_at)}
                  </p>
                </div>

                <p className="mt-3 whitespace-pre-line break-words border-l-4 border-ink/40 pl-3 text-sm leading-relaxed">
                  {claim.message}
                </p>

                {claim.decided_at ? (
                  <p className="mt-2 text-sm text-faded">
                    Decided {formatDateTime(claim.decided_at)}
                    {claim.decided_by ? ` by ${claim.decided_by}` : ""}.
                  </p>
                ) : null}

                {rowError?.id === claim.id ? (
                  <p
                    role="alert"
                    className="mt-2 border-l-4 border-stamp pl-3 text-sm font-bold text-stamp"
                  >
                    {rowError.message}
                  </p>
                ) : null}

                {pending ? (
                  <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-ink/30 pt-3">
                    <div className="min-w-0">
                      <label
                        htmlFor={`claim-role-${claim.id}`}
                        className={FIELD_LABEL}
                      >
                        Approve as
                      </label>
                      <select
                        id={`claim-role-${claim.id}`}
                        name="role"
                        value={role}
                        disabled={busy}
                        onChange={(event) =>
                          setRoleDraft((previous) => ({
                            ...previous,
                            [claim.id]: event.target.value as SocietyMembershipRole,
                          }))
                        }
                        className={FIELD_SELECT}
                      >
                        {CLAIM_ROLES.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => decide(claim, "approved")}
                      disabled={busy}
                      className={buttonClass("primary", { size: "sm" })}
                    >
                      {busy ? "Working…" : "Approve"}
                    </button>
                    {confirmRejectId === claim.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => decide(claim, "rejected")}
                          disabled={busy}
                          className={buttonClass("danger", { size: "sm" })}
                        >
                          {busy ? "Working…" : "Confirm reject"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRejectId(null)}
                          disabled={busy}
                          className={buttonClass("outline", { size: "sm" })}
                        >
                          Keep pending
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRejectId(claim.id)}
                        disabled={busy}
                        className={buttonClass("outline", { size: "sm" })}
                      >
                        Reject
                      </button>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <AdminPager
        offset={offset}
        total={total}
        loading={status === "loading"}
        label="Claim pages"
        onOffsetChange={(next) => {
          setOffset(next);
          setRowError(null);
          setConfirmRejectId(null);
        }}
      />
    </section>
  );
}

function claimLabel(claim: AdminSocietyClaim): string {
  return `${claim.user_display_name ?? "reader"}’s claim for ${claim.society_name ?? "society"}`;
}

/* ==========================================================================
   Events
   ========================================================================== */

const EVENT_STATUSES: TopicStatus[] = [
  "draft",
  "published",
  "rescheduled",
  "cancelled",
  "completed",
];

function dateOnly(value: string): string {
  return value.length >= 10 ? value.slice(0, 10) : value;
}

interface EventEditorState {
  status: TopicStatus;
  startsAt: string;
  endsAt: string;
  allDay: boolean;
  timezone: string;
  cancelledReason: string;
  pinnedUpdate: string;
  capacity: string;
  waitlistEnabled: boolean;
}

function eventToEditorState(topic: AdminEvent): EventEditorState {
  const zone = topic.timezone || "Asia/Kolkata";
  return {
    status: topic.status ?? "published",
    startsAt: isoToLocalDateTimeInput(topic.starts_at, zone),
    endsAt: isoToLocalDateTimeInput(topic.ends_at, zone),
    allDay: topic.all_day ?? false,
    timezone: zone,
    cancelledReason: topic.cancelled_reason ?? "",
    pinnedUpdate: topic.pinned_update ?? "",
    capacity:
      topic.capacity !== null && topic.capacity !== undefined
        ? String(topic.capacity)
        : "",
    waitlistEnabled: topic.waitlist_enabled ?? false,
  };
}

function AdminEventEditor({
  topic,
  adminToken,
  onSaved,
  onCancel,
  onAuthLost,
}: {
  topic: AdminEvent;
  adminToken: string;
  onSaved: (topic: AdminEvent, message: string) => void;
  onCancel: () => void;
  onAuthLost: (error: ApiError) => void;
}) {
  const initial = eventToEditorState(topic);
  const [form, setForm] = useState<EventEditorState>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const update = <K extends keyof EventEditorState>(
    key: K,
    value: EventEditorState[K],
  ) => setForm((previous) => ({ ...previous, [key]: value }));

  const prefix = `admin-event-${topic.id}`;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setError(null);

    if (
      form.status === "cancelled" &&
      form.cancelledReason.trim().length === 0 &&
      (topic.cancelled_reason ?? "").trim().length === 0
    ) {
      setError(
        "Add a short reason for the cancellation so readers know why.",
      );
      document.getElementById(`${prefix}-reason`)?.focus();
      return;
    }

    const zone = form.timezone.trim();
    if (!zone || !isValidTimeZone(zone)) {
      setError("Use an IANA timezone such as Asia/Kolkata.");
      return;
    }

    const startIso = localDateTimeToIso(
      form.allDay ? `${dateOnly(form.startsAt)}T00:00` : form.startsAt,
      zone,
    );
    const endIso = localDateTimeToIso(
      form.allDay ? `${dateOnly(form.endsAt)}T23:59` : form.endsAt,
      zone,
    );
    if (!startIso || !endIso) {
      setError("Enter valid start and end dates.");
      return;
    }
    if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
      setError("The end must come after the start.");
      return;
    }

    let capacity: number | null = null;
    const capacityTrimmed = form.capacity.trim();
    if (capacityTrimmed.length > 0) {
      if (!/^\d+$/.test(capacityTrimmed) || Number(capacityTrimmed) < 1) {
        setError("Capacity must be a whole number of 1 or more, or blank.");
        return;
      }
      capacity = Number(capacityTrimmed);
    }

    const patch: UpdateAdminEventInput = {};
    if (form.status !== (topic.status ?? "published")) patch.status = form.status;
    if (form.startsAt !== initial.startsAt) patch.starts_at = startIso;
    if (form.endsAt !== initial.endsAt) patch.ends_at = endIso;
    if (form.allDay !== initial.allDay) patch.all_day = form.allDay;
    if (zone !== initial.timezone) patch.timezone = zone;
    if (capacity !== (topic.capacity ?? null)) patch.capacity = capacity;
    if (form.waitlistEnabled !== initial.waitlistEnabled) {
      patch.waitlist_enabled = form.waitlistEnabled;
    }
    if (form.pinnedUpdate.trim() !== initial.pinnedUpdate.trim()) {
      patch.pinned_update = trimOrNull(form.pinnedUpdate);
    }
    if (form.cancelledReason.trim() !== initial.cancelledReason.trim()) {
      patch.cancelled_reason = trimOrNull(form.cancelledReason);
    }

    if (Object.keys(patch).length === 0) {
      setError("No changes to save yet.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateAdminEvent(adminToken, topic.id, patch);
      onSaved(updated, `Updated ${updated.event_name}.`);
    } catch (caught) {
      const message = handleManagerError(caught, onAuthLost);
      if (message) setError(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label={`Edit ${topic.event_name}`}
      className="mt-4 space-y-4 border-t-2 border-ink pt-4"
    >
      {error ? <InlineAlert>{error}</InlineAlert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor={`${prefix}-status`} className={FIELD_LABEL}>
            Status
          </label>
          <select
            id={`${prefix}-status`}
            name="status"
            value={form.status}
            disabled={saving}
            onChange={(event) =>
              update("status", event.target.value as TopicStatus)
            }
            className={FIELD_SELECT}
          >
            {EVENT_STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-timezone`} className={FIELD_LABEL}>
            Timezone
          </label>
          <input
            id={`${prefix}-timezone`}
            name="timezone"
            type="text"
            value={form.timezone}
            disabled={saving}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => update("timezone", event.target.value)}
            className={FIELD_INPUT}
          />
        </div>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-bold sm:col-span-2">
          <input
            type="checkbox"
            checked={form.allDay}
            disabled={saving}
            onChange={(event) => {
              const checked = event.target.checked;
              setForm((previous) => ({
                ...previous,
                allDay: checked,
                startsAt: checked
                  ? previous.startsAt.length >= 10
                    ? `${dateOnly(previous.startsAt)}T00:00`
                    : previous.startsAt
                  : previous.startsAt.length === 10
                    ? `${previous.startsAt}T00:00`
                    : previous.startsAt,
                endsAt: checked
                  ? previous.endsAt.length >= 10
                    ? `${dateOnly(previous.endsAt)}T23:59`
                    : previous.endsAt
                  : previous.endsAt.length === 10
                    ? `${previous.endsAt}T23:59`
                    : previous.endsAt,
              }));
            }}
            className="h-4 w-4 accent-stamp"
          />
          All-day event
        </label>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-starts`} className={FIELD_LABEL}>
            Starts
          </label>
          <input
            id={`${prefix}-starts`}
            name="starts_at"
            type={form.allDay ? "date" : "datetime-local"}
            value={form.allDay ? dateOnly(form.startsAt) : form.startsAt}
            disabled={saving}
            onChange={(event) => update("startsAt", event.target.value)}
            className={FIELD_INPUT}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-ends`} className={FIELD_LABEL}>
            Ends
          </label>
          <input
            id={`${prefix}-ends`}
            name="ends_at"
            type={form.allDay ? "date" : "datetime-local"}
            value={form.allDay ? dateOnly(form.endsAt) : form.endsAt}
            disabled={saving}
            onChange={(event) => update("endsAt", event.target.value)}
            className={FIELD_INPUT}
          />
        </div>
        <div className="min-w-0">
          <label htmlFor={`${prefix}-capacity`} className={FIELD_LABEL}>
            Capacity
          </label>
          <input
            id={`${prefix}-capacity`}
            name="capacity"
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={form.capacity}
            disabled={saving}
            placeholder="No cap"
            onChange={(event) => update("capacity", event.target.value)}
            className={FIELD_INPUT}
          />
        </div>
        <div className="flex items-end">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-bold">
            <input
              type="checkbox"
              checked={form.waitlistEnabled}
              disabled={saving}
              onChange={(event) =>
                update("waitlistEnabled", event.target.checked)
              }
              className="h-4 w-4 accent-stamp"
            />
            Waitlist when full
          </label>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <label htmlFor={`${prefix}-pinned`} className={FIELD_LABEL}>
            Pinned update
          </label>
          <textarea
            id={`${prefix}-pinned`}
            name="pinned_update"
            value={form.pinnedUpdate}
            rows={2}
            disabled={saving}
            onChange={(event) => update("pinnedUpdate", event.target.value)}
            className={FIELD_TEXTAREA}
          />
          <p className={FIELD_HINT}>Leave blank to clear the pinned update.</p>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <label htmlFor={`${prefix}-reason`} className={FIELD_LABEL}>
            Cancelled reason
          </label>
          <textarea
            id={`${prefix}-reason`}
            name="cancelled_reason"
            value={form.cancelledReason}
            rows={2}
            disabled={saving}
            onChange={(event) => update("cancelledReason", event.target.value)}
            className={FIELD_TEXTAREA}
          />
          <p className={FIELD_HINT}>
            Shown with the cancelled stamp. Required when cancelling as a
            courtesy to readers.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="submit" disabled={saving} className={buttonClass("primary")}>
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className={buttonClass("outline")}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export function AdminEventsManager({ adminToken, onAuthLost }: ManagerProps) {
  const [view, setView] = useState<TopicView>("all");
  const [items, setItems] = useState<AdminEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const seq = ++seqRef.current;
      setStatus("loading");
      setError(null);
      listAdminEvents(
        adminToken,
        { view, limit: ADMIN_PAGE_LIMIT, offset },
        controller.signal,
      ).then(
        (response) => {
          if (!active || seq !== seqRef.current) return;
          setItems(response.items);
          setTotal(response.total);
          setStatus("ready");
        },
        (caught: unknown) => {
          if (!active || seq !== seqRef.current || isAbortError(caught)) return;
          const message = handleManagerError(caught, onAuthLost);
          if (!message) return;
          setError(message);
          setStatus("error");
        },
      );
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [adminToken, view, offset, reloadNonce, onAuthLost]);

  const reload = () => setReloadNonce((value) => value + 1);

  const handleSaved = (updated: AdminEvent, message: string) => {
    setNotice(message);
    setEditingId(null);
    setItems((previous) =>
      previous.map((item) => (item.id === updated.id ? updated : item)),
    );
  };

  return (
    <section aria-labelledby="desk-events-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2
            id="desk-events-heading"
            className="font-headline text-2xl font-extrabold leading-tight"
          >
            Events
          </h2>
          <p className="mt-1 text-sm text-faded" aria-live="polite">
            {status === "ready"
              ? `${pluralize(total, "event")} ${
                  view === "all" ? "on file" : `in ${view}`
                }.`
              : status === "error"
                ? "The events ledger didn’t load."
                : "Loading events…"}
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0">
            <label htmlFor="desk-events-view" className={FIELD_LABEL}>
              View
            </label>
            <select
              id="desk-events-view"
              name="event_view"
              value={view}
              onChange={(event) => {
                setView(event.target.value as TopicView);
                setOffset(0);
                setEditingId(null);
                setNotice(null);
              }}
              className={FIELD_SELECT}
            >
              <option value="all">All events</option>
              <option value="upcoming">Upcoming</option>
              <option value="past">Past</option>
            </select>
          </div>
          <button
            type="button"
            onClick={reload}
            disabled={status === "loading"}
            className={buttonClass("outline")}
          >
            {status === "loading" ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </div>

      {notice ? (
        <p
          role="status"
          aria-live="polite"
          className="border-l-4 border-ink bg-newsprint-dim px-3 py-2 text-sm font-bold"
        >
          {notice}
        </p>
      ) : null}

      {status === "loading" && items.length === 0 ? (
        <LoadingPanel label="Pulling the events ledger…" lines={4} />
      ) : null}

      {status === "error" && items.length === 0 ? (
        <ErrorPanel
          title="The events ledger didn’t load"
          message={error ?? "Could not load events. Try again."}
          onRetry={reload}
        />
      ) : null}

      {status === "ready" && items.length === 0 ? (
        <EmptyPanel
          stamp="No events"
          title={
            view === "all"
              ? "No events on file"
              : view === "upcoming"
                ? "No upcoming events"
                : "No past events"
          }
        >
          <p className="mt-2 text-sm leading-relaxed text-faded">
            Events filed on the forum appear here for the copy desk to manage.
          </p>
        </EmptyPanel>
      ) : null}

      {error && items.length > 0 ? (
        <InlineAlert>
          {error}{" "}
          <button
            type="button"
            onClick={reload}
            className={`${LINK_UNDERLINE} font-bold`}
          >
            Try again
          </button>
        </InlineAlert>
      ) : null}

      {status === "loading" && items.length > 0 ? (
        <p role="status" aria-live="polite" className="text-sm text-faded">
          Updating the events ledger…
        </p>
      ) : null}

      {items.length > 0 ? (
        <ul className="divide-y-2 divide-ink border-2 border-ink">
          {items.map((topic) => {
            const editing = editingId === topic.id;
            const timing = getEventTiming(
              topic.starts_at,
              topic.ends_at,
              topic.all_day,
              topic.timezone,
            );
            const topicStatus = topic.status ?? "published";
            return (
              <li key={topic.id} className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {topicStatus === "published" ? (
                        <Stamp tone="ink" size="sm">
                          Published
                        </Stamp>
                      ) : (
                        <TopicStatusStamp status={topicStatus} size="sm" />
                      )}
                      {topic.society_ref ? (
                        <Link
                          href={`/societies/${encodeURIComponent(topic.society_ref.slug)}`}
                          className={`text-xs font-bold uppercase tracking-[0.12em] text-stamp ${LINK_UNDERLINE}`}
                        >
                          {topic.society_ref.name}
                        </Link>
                      ) : (
                        <span className="text-xs font-bold uppercase tracking-[0.12em] text-stamp">
                          {topic.society}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 break-words font-headline text-lg font-bold leading-tight">
                      <Link
                        href={`/forum/${encodeURIComponent(topic.id)}`}
                        className={LINK_UNDERLINE}
                      >
                        {topic.event_name}
                      </Link>
                    </p>
                    <p className="mt-1 text-sm text-faded">
                      {timing.valid
                        ? `${timing.rangeLabel} · ${timeZoneLabel(topic.timezone)}`
                        : "Date to be confirmed"}
                      {topic.capacity !== null && topic.capacity !== undefined
                        ? ` · cap ${topic.capacity}${topic.waitlist_enabled ? " (waitlist)" : ""}`
                        : topic.waitlist_enabled
                          ? " · waitlist on"
                          : ""}
                    </p>
                    <p className="mt-0.5 break-words text-sm text-faded">
                      By {topic.author?.display_name ?? "Unknown author"}
                    </p>
                    {topic.pinned_update ? (
                      <p className="mt-1 line-clamp-2 text-sm">
                        <span className={FACT_LABEL}>Pinned:</span>{" "}
                        {topic.pinned_update}
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(editing ? null : topic.id);
                      setNotice(null);
                    }}
                    aria-expanded={editing}
                    aria-controls={`admin-event-editor-${topic.id}`}
                    className={buttonClass("outline", { size: "sm" })}
                  >
                    {editing ? "Close" : "Manage"}
                  </button>
                </div>
                {editing ? (
                  <div id={`admin-event-editor-${topic.id}`}>
                    <AdminEventEditor
                      key={topic.id}
                      topic={topic}
                      adminToken={adminToken}
                      onSaved={handleSaved}
                      onCancel={() => setEditingId(null)}
                      onAuthLost={onAuthLost}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <AdminPager
        offset={offset}
        total={total}
        loading={status === "loading"}
        label="Event pages"
        onOffsetChange={(next) => {
          setEditingId(null);
          setOffset(next);
        }}
      />
    </section>
  );
}

