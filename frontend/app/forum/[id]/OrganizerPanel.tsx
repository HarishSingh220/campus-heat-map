"use client";

import { useState, type FormEvent } from "react";

import { DeleteControl } from "@/components/DeleteControl";
import { InlineAlert } from "@/components/Feedback";
import { LocationPicker } from "@/components/LocationPicker";
import { Stamp } from "@/components/Stamp";
import { VenueClashNotice } from "@/components/VenueClashNotice";
import { useVenueClashes } from "@/hooks/useVenueClashes";
import {
  deleteTopic,
  toApiError,
  updateTopic,
  type ApiError,
} from "@/lib/api";
import { LIMITS } from "@/lib/constants";
import {
  isoToLocalDateTimeInput,
  isValidTimeZone,
  localDateTimeToIso,
} from "@/lib/format";
import {
  buttonClass,
  FIELD_ERROR,
  FIELD_HINT,
  FIELD_INPUT,
  FIELD_LABEL,
  FIELD_TEXTAREA,
} from "@/lib/styles";
import type { Location, Topic, UpdateTopicInput } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/use-unsaved-warning";

import { CheckinCodePanel } from "./CheckinCodePanel";
import { CoHostManager } from "./CoHostManager";
import { FeedbackList } from "./FeedbackList";
import { MediaManager } from "./MediaManager";

interface OrganizerPanelProps {
  topic: Topic;
  onTopicChange: (topic: Topic) => void;
  onDeleted: () => void;
  onUnauthorized: () => void;
}

function dateOnly(value: string): string {
  return value.length >= 10 ? value.slice(0, 10) : value;
}

function errorMessage(caught: unknown): ApiError {
  return toApiError(caught);
}

/* --------------------------------------------------------------------------
   Edit form
   -------------------------------------------------------------------------- */

interface EditFormProps {
  topic: Topic;
  onSaved: (topic: Topic, message: string) => void;
  onClose: () => void;
  onUnauthorized: () => void;
}

function EditEventForm({
  topic,
  onSaved,
  onClose,
  onUnauthorized,
}: EditFormProps) {
  const zone = topic.timezone || "Asia/Kolkata";
  const [eventName, setEventName] = useState(topic.event_name);
  const [description, setDescription] = useState(topic.description);
  const [host, setHost] = useState(topic.host);
  const [society, setSociety] = useState(topic.society);
  const [location, setLocation] = useState<Location>(topic.location);
  const [allDay, setAllDay] = useState(topic.all_day);
  const [startsAt, setStartsAt] = useState(
    isoToLocalDateTimeInput(topic.starts_at, zone),
  );
  const [endsAt, setEndsAt] = useState(
    isoToLocalDateTimeInput(topic.ends_at, zone),
  );
  const [timezone, setTimezone] = useState(zone);
  const [capacityInput, setCapacityInput] = useState(
    topic.capacity !== null && topic.capacity !== undefined
      ? String(topic.capacity)
      : "",
  );
  const [waitlistEnabled, setWaitlistEnabled] = useState(topic.waitlist_enabled);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const zoneTrimmed = timezone.trim();
  const zoneValid = zoneTrimmed.length > 0 && isValidTimeZone(zoneTrimmed);
  const previewStart =
    zoneValid && startsAt.length > 0
      ? localDateTimeToIso(
          allDay
            ? startsAt.length >= 10
              ? `${dateOnly(startsAt)}T00:00`
              : startsAt
            : startsAt,
          zoneTrimmed,
        )
      : null;
  const previewEnd =
    zoneValid && endsAt.length > 0
      ? localDateTimeToIso(
          allDay
            ? endsAt.length >= 10
              ? `${dateOnly(endsAt)}T23:59`
              : endsAt
            : endsAt,
          zoneTrimmed,
        )
      : null;
  const venueClashes = useVenueClashes({
    startsAt: previewStart,
    endsAt: previewEnd,
    lat: location.lat,
    lng: location.lng,
    locationName: location.name,
    excludeId: topic.id,
    enabled: zoneValid,
  });

  const dirty =
    eventName !== topic.event_name ||
    description !== topic.description ||
    host !== topic.host ||
    society !== topic.society ||
    location.name !== topic.location.name ||
    location.lat !== topic.location.lat ||
    location.lng !== topic.location.lng ||
    allDay !== topic.all_day ||
    startsAt !== isoToLocalDateTimeInput(topic.starts_at, zone) ||
    endsAt !== isoToLocalDateTimeInput(topic.ends_at, zone) ||
    timezone !== zone ||
    capacityInput !==
      (topic.capacity !== null && topic.capacity !== undefined
        ? String(topic.capacity)
        : "") ||
    waitlistEnabled !== topic.waitlist_enabled;
  useUnsavedChangesWarning(dirty && !saving);

  const clearFieldError = (key: string) => {
    setFieldErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const handleAllDayToggle = (checked: boolean) => {
    setAllDay(checked);
    if (checked) {
      setStartsAt((previous) =>
        previous.length >= 10 ? `${dateOnly(previous)}T00:00` : previous,
      );
      setEndsAt((previous) =>
        previous.length >= 10 ? `${dateOnly(previous)}T23:59` : previous,
      );
    } else {
      setStartsAt((previous) =>
        previous.length === 10 ? `${previous}T00:00` : previous,
      );
      setEndsAt((previous) =>
        previous.length === 10 ? `${previous}T23:59` : previous,
      );
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    const errors: Record<string, string> = {};
    const trimmedName = eventName.trim();
    const trimmedDescription = description.trim();
    const trimmedHost = host.trim();
    const trimmedSociety = society.trim();
    const trimmedVenue = location.name.trim();
    const trimmedZone = timezone.trim();

    if (trimmedName.length === 0) errors.eventName = "Give the event a name.";
    else if (trimmedName.length > LIMITS.eventName)
      errors.eventName = `Use at most ${LIMITS.eventName} characters.`;
    if (trimmedDescription.length === 0)
      errors.description = "Add a description for readers.";
    else if (trimmedDescription.length > LIMITS.description)
      errors.description = `Use at most ${LIMITS.description.toLocaleString("en-GB")} characters.`;
    if (trimmedHost.length === 0) errors.host = "Name the host.";
    else if (trimmedHost.length > LIMITS.host)
      errors.host = `Use at most ${LIMITS.host} characters.`;
    if (trimmedSociety.length === 0) errors.society = "Name the society.";
    else if (trimmedSociety.length > LIMITS.society)
      errors.society = `Use at most ${LIMITS.society} characters.`;
    if (trimmedVenue.length === 0) errors.location = "Name the venue.";
    else if (trimmedVenue.length > LIMITS.locationName)
      errors.location = `Use at most ${LIMITS.locationName} characters.`;
    else if (
      !Number.isFinite(location.lat) ||
      !Number.isFinite(location.lng) ||
      Math.abs(location.lat) > 90 ||
      Math.abs(location.lng) > 180
    ) {
      errors.location = "The pin isn’t in a valid spot. Move it and try again.";
    }

    const zoneValid = trimmedZone.length > 0 && isValidTimeZone(trimmedZone);
    if (!zoneValid) {
      errors.timezone = "Use an IANA timezone such as Asia/Kolkata.";
    }

    let startIso: string | null = null;
    let endIso: string | null = null;
    if (zoneValid) {
      startIso = localDateTimeToIso(
        allDay ? `${dateOnly(startsAt)}T00:00` : startsAt,
        trimmedZone,
      );
      endIso = localDateTimeToIso(
        allDay ? `${dateOnly(endsAt)}T23:59` : endsAt,
        trimmedZone,
      );
      if (!startIso) errors.startsAt = "Enter a valid start date and time.";
      if (!endIso) errors.endsAt = "Enter a valid end date and time.";
      if (startIso && endIso) {
        if (new Date(endIso).getTime() <= new Date(startIso).getTime()) {
          errors.endsAt = "The end must come after the start.";
        }
      }
    }

    let capacity: number | null = null;
    const capacityTrimmed = capacityInput.trim();
    if (capacityTrimmed.length > 0) {
      if (!/^\d+$/.test(capacityTrimmed)) {
        errors.capacity = "Use a whole number, or leave it blank.";
      } else {
        const parsed = Number(capacityTrimmed);
        if (parsed < 1) errors.capacity = "Capacity must be at least 1.";
        else if (parsed > 100000) errors.capacity = "Capacity is too large.";
        else capacity = parsed;
      }
    }

    setFieldErrors(errors);
    if (Object.keys(errors).length > 0 || !startIso || !endIso) {
      const firstKey = Object.keys(errors)[0];
      if (firstKey) {
        document.getElementById(`edit-${firstKey}`)?.focus();
      }
      return;
    }

    const patch: UpdateTopicInput = {
      event_name: trimmedName,
      description: trimmedDescription,
      host: trimmedHost,
      society: trimmedSociety,
      all_day: allDay,
      timezone: trimmedZone,
      capacity,
      waitlist_enabled: waitlistEnabled,
    };

    // Only send the venue when it actually moved: older API builds reject
    // unknown PATCH fields, so unchanged edits shouldn't carry it.
    const venueChanged =
      trimmedVenue !== topic.location.name ||
      location.lat !== topic.location.lat ||
      location.lng !== topic.location.lng;
    if (venueChanged) {
      patch.location = {
        name: trimmedVenue,
        lat: location.lat,
        lng: location.lng,
        place_id: location.place_id ?? null,
      };
    }

    const startChanged =
      new Date(startIso).getTime() !== new Date(topic.starts_at).getTime();
    const endChanged =
      new Date(endIso).getTime() !== new Date(topic.ends_at).getTime();
    if (startChanged || endChanged) {
      if (startChanged) patch.starts_at = startIso;
      if (endChanged) patch.ends_at = endIso;
      if (new Date(endIso).getTime() <= Date.now()) {
        setFieldErrors({
          endsAt:
            "The new end time has already passed. Choose a future date and time.",
        });
        document.getElementById("edit-endsAt")?.focus();
        return;
      }
    }

    setSaving(true);
    try {
      const updated = await updateTopic(topic.id, patch);
      const rescheduled =
        updated.rescheduled_from !== null &&
        updated.rescheduled_from !== topic.rescheduled_from;
      const datesMoved = updated.starts_at !== topic.starts_at || startChanged || endChanged;
      onSaved(
        updated,
        rescheduled || datesMoved
          ? "Notice updated and flagged as rescheduled. Readers will see the original date."
          : "Notice updated.",
      );
    } catch (caught) {
      const apiError = errorMessage(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        return;
      }
      if (apiError.status === 409 && apiError.code === "event_ended") {
        setFieldErrors((previous) => ({
          ...previous,
          endsAt:
            "That end time has already passed. Choose a future date and time.",
        }));
        setFormError("This event has already ended. Check the dates and try again.");
        document.getElementById("edit-endsAt")?.focus();
      } else {
        setFormError(apiError.message);
      }
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label="Edit notice"
      className="mt-5 space-y-5 border-t border-ink/40 pt-5"
    >
      <p className="text-sm leading-snug text-faded">
        Changes are published as soon as you save. Moving the dates flags the
        notice as rescheduled and keeps the original date for readers.
      </p>

      {formError ? <InlineAlert>{formError}</InlineAlert> : null}

      <div>
        <label htmlFor="edit-eventName" className={FIELD_LABEL}>
          Event name
        </label>
        <input
          id="edit-eventName"
          name="event_name"
          type="text"
          autoComplete="off"
          value={eventName}
          onChange={(event) => setEventName(event.target.value)}
          maxLength={LIMITS.eventName}
          disabled={saving}
          aria-invalid={fieldErrors.eventName ? true : undefined}
          className={FIELD_INPUT}
        />
        {fieldErrors.eventName ? (
          <p className={FIELD_ERROR} role="alert">
            {fieldErrors.eventName}
          </p>
        ) : null}
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <label htmlFor="edit-description" className={FIELD_LABEL}>
            Description
          </label>
          <span className="text-xs tabular-nums text-faded">
            {description.length} / {LIMITS.description}
          </span>
        </div>
        <textarea
          id="edit-description"
          name="description"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={LIMITS.description}
          disabled={saving}
          rows={6}
          aria-invalid={fieldErrors.description ? true : undefined}
          className={FIELD_TEXTAREA}
        />
        {fieldErrors.description ? (
          <p className={FIELD_ERROR} role="alert">
            {fieldErrors.description}
          </p>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="min-w-0">
          <label htmlFor="edit-host" className={FIELD_LABEL}>
            Host
          </label>
          <input
            id="edit-host"
            name="host"
            type="text"
            autoComplete="off"
            value={host}
            onChange={(event) => setHost(event.target.value)}
            maxLength={LIMITS.host}
            disabled={saving}
            aria-invalid={fieldErrors.host ? true : undefined}
            className={FIELD_INPUT}
          />
          {fieldErrors.host ? (
            <p className={FIELD_ERROR} role="alert">
              {fieldErrors.host}
            </p>
          ) : null}
        </div>
        <div className="min-w-0">
          <label htmlFor="edit-society" className={FIELD_LABEL}>
            Society
          </label>
          <input
            id="edit-society"
            name="society"
            type="text"
            autoComplete="off"
            value={society}
            onChange={(event) => setSociety(event.target.value)}
            maxLength={LIMITS.society}
            disabled={saving}
            aria-invalid={fieldErrors.society ? true : undefined}
            className={FIELD_INPUT}
          />
          {fieldErrors.society ? (
            <p className={FIELD_ERROR} role="alert">
              {fieldErrors.society}
            </p>
          ) : null}
        </div>
      </div>

      <fieldset className="min-w-0 space-y-4 border-0 p-0" disabled={saving}>
        <legend className="font-headline text-lg font-extrabold">
          Date and time
        </legend>
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-bold">
          <input
            type="checkbox"
            checked={allDay}
            onChange={(event) => handleAllDayToggle(event.target.checked)}
            className="h-4 w-4 accent-stamp"
          />
          All-day event
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="edit-startsAt" className={FIELD_LABEL}>
              Starts
            </label>
            <input
              id="edit-startsAt"
              name="starts_at"
              type={allDay ? "date" : "datetime-local"}
              value={allDay ? dateOnly(startsAt) : startsAt}
              onChange={(event) => {
                setStartsAt(event.target.value);
                clearFieldError("startsAt");
              }}
              disabled={saving}
              aria-invalid={fieldErrors.startsAt ? true : undefined}
              className={FIELD_INPUT}
            />
            {fieldErrors.startsAt ? (
              <p className={FIELD_ERROR} role="alert">
                {fieldErrors.startsAt}
              </p>
            ) : null}
          </div>
          <div className="min-w-0">
            <label htmlFor="edit-endsAt" className={FIELD_LABEL}>
              Ends
            </label>
            <input
              id="edit-endsAt"
              name="ends_at"
              type={allDay ? "date" : "datetime-local"}
              value={allDay ? dateOnly(endsAt) : endsAt}
              onChange={(event) => {
                setEndsAt(event.target.value);
                clearFieldError("endsAt");
              }}
              disabled={saving}
              aria-invalid={fieldErrors.endsAt ? true : undefined}
              className={FIELD_INPUT}
            />
            {fieldErrors.endsAt ? (
              <p className={FIELD_ERROR} role="alert">
                {fieldErrors.endsAt}
              </p>
            ) : null}
          </div>
        </div>
        <div>
          <label htmlFor="edit-timezone" className={FIELD_LABEL}>
            Timezone
          </label>
          <input
            id="edit-timezone"
            name="timezone"
            type="text"
            value={timezone}
            onChange={(event) => {
              setTimezone(event.target.value);
              clearFieldError("timezone");
            }}
            disabled={saving}
            aria-invalid={fieldErrors.timezone ? true : undefined}
            autoComplete="off"
            spellCheck={false}
            className={FIELD_INPUT}
          />
          {fieldErrors.timezone ? (
            <p className={FIELD_ERROR} role="alert">
              {fieldErrors.timezone}
            </p>
          ) : (
            <p className={FIELD_HINT}>
              IANA name such as Asia/Kolkata. The times above are wall-clock in
              this zone.
            </p>
          )}
        </div>
      </fieldset>

      <fieldset className="min-w-0 space-y-3 border-t border-ink/30 pt-4" disabled={saving}>
        <legend className="px-1 font-headline text-lg font-extrabold">
          Capacity and waitlist
        </legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="edit-capacity" className={FIELD_LABEL}>
              Capacity
            </label>
            <input
              id="edit-capacity"
              name="capacity"
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              step={1}
              value={capacityInput}
              onChange={(event) => {
                setCapacityInput(event.target.value);
                clearFieldError("capacity");
              }}
              disabled={saving}
              placeholder="No cap"
              aria-invalid={fieldErrors.capacity ? true : undefined}
              className={FIELD_INPUT}
            />
            {fieldErrors.capacity ? (
              <p className={FIELD_ERROR} role="alert">
                {fieldErrors.capacity}
              </p>
            ) : (
              <p className={FIELD_HINT}>Leave blank for no cap.</p>
            )}
          </div>
          <div className="min-w-0">
            <p className={FIELD_LABEL}>Waitlist</p>
            <label className="mt-1 inline-flex min-h-11 cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={waitlistEnabled}
                onChange={(event) => setWaitlistEnabled(event.target.checked)}
                className="h-4 w-4 accent-stamp"
              />
              <span>Allow a waitlist when full</span>
            </label>
            <p className={FIELD_HINT}>
              Applies to new RSVPs once capacity is reached.
            </p>
          </div>
        </div>
      </fieldset>

      <div>
        <LocationPicker
          id="edit-location"
          value={location}
          onChange={(next) => setLocation(next)}
          error={fieldErrors.location ?? null}
        />
      </div>

      <VenueClashNotice
        clashes={venueClashes.clashes}
        loading={venueClashes.loading}
      />

      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="submit"
          disabled={saving}
          className={`${buttonClass("primary")} w-full sm:w-auto`}
        >
          {saving ? "Saving…" : "Save changes"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className={`${buttonClass("outline")} w-full sm:w-auto`}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

/* --------------------------------------------------------------------------
   Pinned update
   -------------------------------------------------------------------------- */

function PinnedUpdateForm({
  topic,
  onSaved,
  onUnauthorized,
}: {
  topic: Topic;
  onSaved: (topic: Topic, message: string) => void;
  onUnauthorized: () => void;
}) {
  const [draft, setDraft] = useState(topic.pinned_update ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const trimmed = draft.trim();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setError(null);
    if (trimmed.length === 0 && !topic.pinned_update) {
      setError("Write an update first, or leave it empty if there’s nothing pinned.");
      return;
    }
    setSaving(true);
    try {
      const updated = await updateTopic(topic.id, {
        pinned_update: trimmed.length > 0 ? trimmed : null,
      });
      onSaved(
        updated,
        trimmed.length > 0
          ? "Pinned update saved. It now shows at the top of the notice."
          : "Pinned update cleared.",
      );
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        return;
      }
      setError(apiError.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="mt-5 border-t border-ink/40 pt-4">
      <label htmlFor="organizer-pinned-update" className={FIELD_LABEL}>
        Pinned update
      </label>
      <textarea
        id="organizer-pinned-update"
        name="pinned_update"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        rows={3}
        disabled={saving}
        placeholder="e.g. Room changed to G12. Doors open 15 minutes early."
        className={FIELD_TEXTAREA}
      />
      <p className={FIELD_HINT}>
        Pinned to the top of the notice for every reader — use it for room
        changes, sold-out notices or day-of instructions.
      </p>
      {error ? (
        <p role="alert" className="mt-2 text-sm font-bold text-stamp">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={saving}
        className={`${buttonClass("outline", { size: "sm" })} mt-2`}
      >
        {saving
          ? "Saving…"
          : trimmed.length > 0
            ? "Save pinned update"
            : "Clear pinned update"}
      </button>
    </form>
  );
}

/* --------------------------------------------------------------------------
   Organizer panel
   -------------------------------------------------------------------------- */

export function OrganizerPanel({
  topic,
  onTopicChange,
  onDeleted,
  onUnauthorized,
}: OrganizerPanelProps) {
  const canEdit = topic.permissions?.can_edit ?? false;
  const canDelete = topic.permissions?.can_delete ?? false;
  const [panel, setPanel] = useState<"none" | "edit" | "cancel">("none");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState<string | null>(null);

  if (!canEdit && !canDelete) return null;

  const status = topic.status ?? "published";

  const applyUpdated = (updated: Topic, message: string) => {
    onTopicChange(updated);
    setNotice(message);
    setError(null);
    setPanel("none");
  };

  const runLifecycle = async (
    actionKey: string,
    patch: UpdateTopicInput,
    successMessage: string,
  ): Promise<boolean> => {
    if (busy) return false;
    setBusy(actionKey);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateTopic(topic.id, patch);
      applyUpdated(updated, successMessage);
      return true;
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401) {
        onUnauthorized();
        return false;
      }
      if (apiError.status === 409 && apiError.code === "event_ended") {
        setError("That change isn’t allowed once the event has ended.");
      } else {
        setError(apiError.message);
      }
      return false;
    } finally {
      setBusy(null);
    }
  };

  const handleCancelSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    const reason = cancelReason.trim();
    if (reason.length === 0) {
      setCancelError("Tell readers why the event is cancelled.");
      return;
    }
    if (reason.length > 500) {
      setCancelError("Keep the reason under 500 characters.");
      return;
    }
    setCancelError(null);
    const ok = await runLifecycle(
      "cancel",
      { status: "cancelled", cancelled_reason: reason },
      "Event cancelled. The reason is now shown on the notice.",
    );
    if (ok) {
      setCancelReason("");
      setPanel("none");
    }
  };

  return (
    <section
      id="organizer"
      aria-labelledby="organizer-heading"
      className="mt-8 scroll-mt-6 border-2 border-ink p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2
          id="organizer-heading"
          className="font-headline text-2xl font-extrabold leading-tight"
        >
          Organizer desk
        </h2>
        <Stamp tone="ink" size="sm">
          {canEdit ? "You can edit this notice" : "You can remove this notice"}
        </Stamp>
      </div>

      {notice ? (
        <p role="status" aria-live="polite" className="mt-3 border-l-4 border-ink bg-newsprint-dim px-3 py-2 text-sm font-bold leading-snug">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="mt-3 border-l-4 border-stamp pl-3 text-sm font-bold leading-snug text-stamp">
          {error}
        </p>
      ) : null}

      {canEdit ? (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              aria-expanded={panel === "edit"}
              aria-controls="organizer-edit-panel"
              onClick={() => {
                setPanel(panel === "edit" ? "none" : "edit");
                setError(null);
                setNotice(null);
              }}
              disabled={busy !== null}
              className={buttonClass(panel === "edit" ? "primary" : "outline", {
                size: "sm",
              })}
            >
              {panel === "edit" ? "Close editor" : "Edit notice"}
            </button>
            {status === "draft" ? (
              <button
                type="button"
                onClick={() =>
                  runLifecycle(
                    "publish",
                    { status: "published" },
                    "Notice published. It’s now on the board.",
                  )
                }
                disabled={busy !== null}
                className={buttonClass("primary", { size: "sm" })}
              >
                {busy === "publish" ? "Publishing…" : "Publish notice"}
              </button>
            ) : null}
            {status === "cancelled" || status === "completed" ? (
              <button
                type="button"
                onClick={() =>
                  runLifecycle(
                    "republish",
                    { status: "published", cancelled_reason: null },
                    "Notice republished. It’s back on the board.",
                  )
                }
                disabled={busy !== null}
                className={buttonClass("primary", { size: "sm" })}
              >
                {busy === "republish" ? "Republishing…" : "Republish notice"}
              </button>
            ) : null}
            {status === "published" || status === "rescheduled" ? (
              <>
                <button
                  type="button"
                  aria-expanded={panel === "cancel"}
                  aria-controls="organizer-cancel-panel"
                  onClick={() => {
                    setPanel(panel === "cancel" ? "none" : "cancel");
                    setError(null);
                    setNotice(null);
                    setCancelError(null);
                  }}
                  disabled={busy !== null}
                  className={buttonClass(panel === "cancel" ? "danger" : "outline", {
                    size: "sm",
                  })}
                >
                  Cancel event
                </button>
                <button
                  type="button"
                  onClick={() =>
                    runLifecycle(
                      "complete",
                      { status: "completed" },
                      "Marked as completed. It’s now in the archive.",
                    )
                  }
                  disabled={busy !== null}
                  className={buttonClass("outline", { size: "sm" })}
                >
                  {busy === "complete" ? "Marking…" : "Mark completed"}
                </button>
              </>
            ) : null}
          </div>

          {panel === "edit" ? (
            <div id="organizer-edit-panel">
              <EditEventForm
                topic={topic}
                onSaved={applyUpdated}
                onClose={() => setPanel("none")}
                onUnauthorized={onUnauthorized}
              />
            </div>
          ) : null}

          {panel === "cancel" ? (
            <form
              id="organizer-cancel-panel"
              onSubmit={handleCancelSubmit}
              noValidate
              className="mt-5 border-t border-ink/40 pt-4"
            >
              <label htmlFor="organizer-cancel-reason" className={FIELD_LABEL}>
                Why is it cancelled?
              </label>
              <textarea
                id="organizer-cancel-reason"
                name="cancelled_reason"
                value={cancelReason}
                onChange={(event) => {
                  setCancelReason(event.target.value);
                  if (cancelError) setCancelError(null);
                }}
                rows={3}
                maxLength={500}
                disabled={busy !== null}
                placeholder="e.g. Speaker unwell — we’re looking for a new date."
                aria-invalid={cancelError ? true : undefined}
                className={FIELD_TEXTAREA}
              />
              <div className="mt-1 flex items-center justify-between gap-3">
                <p className={FIELD_HINT}>
                  Shown to readers with the cancelled stamp. They’ll still find
                  the notice in the archive.
                </p>
                <span className="text-xs tabular-nums text-faded">
                  {cancelReason.length} / 500
                </span>
              </div>
              {cancelError ? (
                <p className={FIELD_ERROR} role="alert">
                  {cancelError}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy !== null}
                  className={buttonClass("danger", { size: "sm" })}
                >
                  {busy === "cancel" ? "Cancelling…" : "Confirm cancellation"}
                </button>
                <button
                  type="button"
                  onClick={() => setPanel("none")}
                  disabled={busy !== null}
                  className={buttonClass("outline", { size: "sm" })}
                >
                  Keep event
                </button>
              </div>
            </form>
          ) : null}

          <PinnedUpdateForm
            topic={topic}
            onSaved={applyUpdated}
            onUnauthorized={onUnauthorized}
          />

          <MediaManager
            topic={topic}
            onTopicChange={onTopicChange}
            onUnauthorized={onUnauthorized}
          />

          <CheckinCodePanel
            topicId={topic.id}
            onUnauthorized={onUnauthorized}
          />

          <CoHostManager
            topic={topic}
            onTopicChange={onTopicChange}
            onUnauthorized={onUnauthorized}
          />

          <FeedbackList
            topicId={topic.id}
            onUnauthorized={onUnauthorized}
          />
        </>
      ) : null}

      {canDelete ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-ink/40 pt-4">
          <p className="text-sm text-faded">
            Removing deletes the notice and its comments for everyone.
          </p>
          <DeleteControl
            label="Delete this notice"
            confirmLabel="Confirm delete"
            cancelLabel="Keep notice"
            question="Remove this notice for everyone?"
            busyLabel="Deleting…"
            onDelete={async () => {
              await deleteTopic(topic.id);
              onDeleted();
            }}
          />
        </div>
      ) : null}
    </section>
  );
}
