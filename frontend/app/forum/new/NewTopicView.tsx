"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { useAuth } from "@/components/AuthProvider";
import {
  ErrorPanel,
  InlineAlert,
  LoadingPanel,
  PermissionPanel,
  SignInNotice,
} from "@/components/Feedback";
import { LocationPicker } from "@/components/LocationPicker";
import { Stamp } from "@/components/Stamp";
import { VenueClashNotice } from "@/components/VenueClashNotice";
import { useVenueClashes } from "@/hooks/useVenueClashes";
import {
  createTopic,
  getMe,
  getSocieties,
  isAbortError,
  toApiError,
  type ApiError,
} from "@/lib/api";
import {
  DEFAULT_CAMPUS,
  DEFAULT_EVENT_TIMEZONE,
  LIMITS,
  TIMEZONE_SUGGESTIONS,
} from "@/lib/constants";
import {
  getEventTiming,
  isValidTimeZone,
  localDateTimeToIso,
  signInPath,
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
  FORM_LEGEND,
  FORM_SECTION,
  PAGE_PAD,
} from "@/lib/styles";
import type { CreateTopicInput, Location, Society, User } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/use-unsaved-warning";

type FieldKey =
  | "eventName"
  | "description"
  | "host"
  | "society"
  | "startsAt"
  | "endsAt"
  | "timezone"
  | "capacity"
  | "locationName"
  | "recurrence";

type FieldErrors = Partial<Record<FieldKey, string>>;

const FIELD_IDS: Record<FieldKey, string> = {
  eventName: "topic-event-name",
  description: "topic-description",
  host: "topic-host",
  society: "topic-society",
  startsAt: "topic-starts-at",
  endsAt: "topic-ends-at",
  timezone: "topic-timezone",
  capacity: "topic-capacity",
  locationName: "topic-location-venue",
  recurrence: "topic-recurrence-count",
};

const SOCIETY_SELECT_ID = "topic-society-id";
const DATALIST_ID = "topic-timezone-options";

function dateOnly(value: string): string {
  return value.length >= 10 ? value.slice(0, 10) : value;
}

function allDayStartLocal(value: string): string {
  return value ? `${dateOnly(value)}T00:00` : "";
}

function allDayEndLocal(value: string): string {
  return value ? `${dateOnly(value)}T23:59` : "";
}

const EMPTY_ERRORS: FieldErrors = {};

function CharCount({
  value,
  max,
  id,
}: {
  value: number;
  max: number;
  id?: string;
}) {
  return (
    <span id={id} className="tabular-nums text-faded">
      {value} / {max}
    </span>
  );
}

interface TopicFormProps {
  profile: User;
  officerSocieties: Society[];
  canPostPersonal: boolean;
  onPermissionLost: () => void;
}

function TopicForm({
  profile,
  officerSocieties,
  canPostPersonal,
  onPermissionLost,
}: TopicFormProps) {
  const router = useRouter();

  const [eventName, setEventName] = useState("");
  const [description, setDescription] = useState("");
  const [host, setHost] = useState("");
  const [society, setSociety] = useState(
    canPostPersonal ? "" : (officerSocieties[0]?.name ?? ""),
  );
  const [location, setLocation] = useState<Location>({
    name: "",
    lat: DEFAULT_CAMPUS.lat,
    lng: DEFAULT_CAMPUS.lng,
    place_id: null,
  });
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [allDay, setAllDay] = useState(false);
  const [timezone, setTimezone] = useState<string>(DEFAULT_EVENT_TIMEZONE);
  const [status, setStatus] = useState<"published" | "draft">("published");
  const [societyId, setSocietyId] = useState(
    canPostPersonal ? "" : (officerSocieties[0]?.id ?? ""),
  );
  const [capacityInput, setCapacityInput] = useState("");
  const [waitlistEnabled, setWaitlistEnabled] = useState(false);
  const [recurrenceEnabled, setRecurrenceEnabled] = useState(false);
  const [recurrenceCount, setRecurrenceCount] = useState("4");

  const [errors, setErrors] = useState<FieldErrors>(EMPTY_ERRORS);
  const [formError, setFormError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement | null>(null);

  const dirty =
    eventName.trim().length > 0 ||
    description.trim().length > 0 ||
    host.trim().length > 0 ||
    society.trim().length > 0 ||
    location.name.trim().length > 0 ||
    Math.abs(location.lat - DEFAULT_CAMPUS.lat) > 1e-7 ||
    Math.abs(location.lng - DEFAULT_CAMPUS.lng) > 1e-7 ||
    startsAt.length > 0 ||
    endsAt.length > 0 ||
    allDay ||
    timezone.trim() !== DEFAULT_EVENT_TIMEZONE ||
    status !== "published" ||
    societyId !== (canPostPersonal ? "" : (officerSocieties[0]?.id ?? "")) ||
    capacityInput.trim().length > 0 ||
    recurrenceEnabled ||
    waitlistEnabled;
  useUnsavedChangesWarning(dirty);

  const focusFirstInvalid = (found: FieldErrors) => {
    const order: FieldKey[] = [
      "eventName",
      "description",
      "host",
      "society",
      "startsAt",
      "endsAt",
      "timezone",
      "capacity",
      "locationName",
      "recurrence",
    ];
    const first = order.find((key) => found[key]);
    if (!first) return;
    const element = document.getElementById(FIELD_IDS[first]);
    if (element instanceof HTMLElement) element.focus();
  };

  const validate = (): { errors: FieldErrors; payload: CreateTopicInput | null } => {
    const found: FieldErrors = {};
    const nextEventName = eventName.trim();
    const nextDescription = description.trim();
    const nextHost = host.trim();
    const nextSociety = society.trim();
    const nextLocationName = location.name.trim();

    if (nextEventName.length === 0) {
      found.eventName = "Give the event a name so readers know what’s on.";
    } else if (nextEventName.length > LIMITS.eventName) {
      found.eventName = `Event names can be up to ${LIMITS.eventName} characters long.`;
    }

    if (nextDescription.length === 0) {
      found.description =
        "Add a few lines about what’s happening, when to arrive and who it’s for.";
    } else if (nextDescription.length > LIMITS.description) {
      found.description = `Descriptions can be up to ${LIMITS.description} characters long.`;
    }

    if (nextHost.length === 0) {
      found.host = "Say who is hosting — a person, a department or a society.";
    } else if (nextHost.length > LIMITS.host) {
      found.host = `Hosts can be up to ${LIMITS.host} characters long.`;
    }

    if (nextSociety.length === 0) {
      found.society = "Add the society or group this notice belongs to.";
    } else if (nextSociety.length > LIMITS.society) {
      found.society = `Societies can be up to ${LIMITS.society} characters long.`;
    }

    if (nextLocationName.length === 0) {
      found.locationName =
        "Name the venue, or search for it and pick a result to fill this in.";
    } else if (nextLocationName.length > LIMITS.locationName) {
      found.locationName = `Venue names can be up to ${LIMITS.locationName} characters long.`;
    } else if (
      !Number.isFinite(location.lat) ||
      !Number.isFinite(location.lng) ||
      Math.abs(location.lat) > 90 ||
      Math.abs(location.lng) > 180
    ) {
      found.locationName = "The pin on the map isn’t in a valid spot. Move it and try again.";
    }

    const zone = timezone.trim();
    const zoneValid = zone.length > 0 && isValidTimeZone(zone);
    if (!zoneValid) {
      found.timezone =
        "Use an IANA timezone name such as Asia/Kolkata or Europe/London.";
    }

    let startIso: string | null = null;
    let endIso: string | null = null;
    if (startsAt.trim().length === 0) {
      found.startsAt = "Pick the date and time the event starts.";
    } else if (zoneValid) {
      const rawStart = allDay ? allDayStartLocal(startsAt) : startsAt;
      startIso = localDateTimeToIso(rawStart, zone);
      if (!startIso) {
        found.startsAt = "Enter a valid start date and time.";
      }
    }
    if (endsAt.trim().length === 0) {
      found.endsAt = "Pick the date and time the event ends.";
    } else if (zoneValid) {
      const rawEnd = allDay ? allDayEndLocal(endsAt) : endsAt;
      endIso = localDateTimeToIso(rawEnd, zone);
      if (!endIso) {
        found.endsAt = "Enter a valid end date and time.";
      }
    }
    if (startIso && endIso) {
      const startMs = new Date(startIso).getTime();
      const endMs = new Date(endIso).getTime();
      if (endMs <= startMs) {
        found.endsAt = "The end must come after the start.";
      } else if (endMs <= Date.now()) {
        found.endsAt =
          "That end time has already passed. Choose a future date and time.";
      }
    }

    let capacity: number | null = null;
    const capacityTrimmed = capacityInput.trim();
    if (capacityTrimmed.length > 0) {
      if (!/^\d+$/.test(capacityTrimmed)) {
        found.capacity = "Use a whole number for the capacity, or leave it blank.";
      } else {
        const parsed = Number(capacityTrimmed);
        if (parsed < 1) {
          found.capacity = "Capacity must be at least 1, or leave it blank.";
        } else if (parsed > 100000) {
          found.capacity = "That capacity is too large — use a number under 100,000.";
        } else {
          capacity = parsed;
        }
      }
    }

    const resolvedSocietyId = societyId || null;
    if (resolvedSocietyId) {
      const allowed = officerSocieties.some(
        (entry) => entry.id === resolvedSocietyId,
      );
      if (!allowed) {
        found.society = "Pick a society you can file for, or file a personal notice.";
      }
    } else if (!canPostPersonal) {
      found.society = "Choose a society you help run to file this notice.";
    }

    let recurrence: CreateTopicInput["recurrence"] = null;
    if (recurrenceEnabled) {
      const parsedCount = Number(recurrenceCount);
      if (!resolvedSocietyId) {
        found.recurrence =
          "Weekly repeats are only available for society notices. Pick a society first.";
      } else if (
        !/^\d+$/.test(recurrenceCount.trim()) ||
        !Number.isInteger(parsedCount) ||
        parsedCount < 2 ||
        parsedCount > 12
      ) {
        found.recurrence = "Pick between 2 and 12 weekly occurrences.";
      } else {
        recurrence = { frequency: "weekly", count: parsedCount };
      }
    }

    setErrors(found);
    if (Object.keys(found).length > 0 || !startIso || !endIso) {
      focusFirstInvalid(found);
      return { errors: found, payload: null };
    }

    const placeId =
      typeof location.place_id === "string" &&
      location.place_id.trim().length > 0 &&
      location.place_id.trim().length <= LIMITS.placeId
        ? location.place_id.trim()
        : null;

    return {
      errors: found,
      payload: {
        event_name: nextEventName,
        description: nextDescription,
        host: nextHost,
        society: nextSociety,
        location: {
          name: nextLocationName,
          lat: location.lat,
          lng: location.lng,
          ...(placeId ? { place_id: placeId } : {}),
        },
        starts_at: startIso,
        ends_at: endIso,
        all_day: allDay,
        timezone: zone,
        status,
        waitlist_enabled: waitlistEnabled,
        ...(resolvedSocietyId ? { society_id: resolvedSocietyId } : {}),
        ...(capacity !== null ? { capacity } : {}),
        ...(recurrence ? { recurrence } : {}),
      },
    };
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setFormError(null);
    setSessionExpired(false);

    const { payload } = validate();
    if (!payload) return;

    setSubmitting(true);
    try {
      const created = await createTopic(payload);
      router.push(`/forum/${created.topic.id}`);
    } catch (caught) {
      const apiError: ApiError = toApiError(caught);
      if (apiError.status === 401) {
        setSessionExpired(true);
        setFormError(
          "Your session has expired. Sign in again to file this notice — your draft is still here.",
        );
      } else if (apiError.status === 403 && apiError.code === "not_verified") {
        onPermissionLost();
      } else if (apiError.status === 409 && apiError.code === "event_ended") {
        setErrors((previous) => ({
          ...previous,
          endsAt:
            "This event has already ended. Move the end date and time into the future.",
        }));
        setFormError(
          "This event has already ended, so it can’t be filed. Check the end date and time and try again.",
        );
        const endField = document.getElementById(FIELD_IDS.endsAt);
        if (endField instanceof HTMLElement) endField.focus();
      } else {
        setFormError(apiError.message);
      }
      setSubmitting(false);
    }
  };

  const clearError = (key: FieldKey) => {
    setErrors((previous) => {
      if (!previous[key]) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
    if (formError) setFormError(null);
  };

  const handleAllDayToggle = (checked: boolean) => {
    setAllDay(checked);
    if (checked) {
      setStartsAt((previous) =>
        previous.length >= 10
          ? `${dateOnly(previous)}T00:00`
          : previous,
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
    clearError("startsAt");
    clearError("endsAt");
  };

  const handleSocietySelect = (nextId: string) => {
    setSocietyId(nextId);
    const nextSociety = officerSocieties.find((entry) => entry.id === nextId);
    const previousSociety = officerSocieties.find(
      (entry) => entry.id === societyId,
    );
    if (
      nextSociety &&
      (society.trim().length === 0 || society === previousSociety?.name)
    ) {
      setSociety(nextSociety.name);
      clearError("society");
    } else if (
      nextId === "" &&
      previousSociety &&
      society === previousSociety.name
    ) {
      setSociety("");
    }
  };

  const zoneTrimmed = timezone.trim();
  const zoneValid = zoneTrimmed.length > 0 && isValidTimeZone(zoneTrimmed);
  const previewStart = zoneValid
    ? localDateTimeToIso(
        allDay ? allDayStartLocal(startsAt) : startsAt,
        zoneTrimmed,
      )
    : null;
  const previewEnd = zoneValid
    ? localDateTimeToIso(
        allDay ? allDayEndLocal(endsAt) : endsAt,
        zoneTrimmed,
      )
    : null;
  const previewTiming =
    previewStart && previewEnd
      ? getEventTiming(previewStart, previewEnd, allDay, zoneTrimmed)
      : null;
  const venueClashes = useVenueClashes({
    startsAt: previewStart,
    endsAt: previewEnd,
    lat: location.lat,
    lng: location.lng,
    locationName: location.name,
    enabled: zoneValid,
  });
  const timezoneHint = errors.timezone
    ? errors.timezone
    : zoneTrimmed.length === 0
      ? "Use an IANA timezone name such as Asia/Kolkata."
      : !zoneValid
        ? "That doesn’t look like an IANA timezone. Try Asia/Kolkata or Europe/London."
        : `Times above are wall-clock in ${timeZoneLabel(zoneTrimmed)}.`;
  const showSocietyChoice = officerSocieties.length > 0;

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={handleSubmit}
      aria-label="File an event notice"
      className="space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-ink pb-4">
        <div className="min-w-0">
          <p className={FACT_LABEL}>Filing as</p>
          <p className="mt-0.5 truncate font-headline text-xl font-extrabold leading-tight">
            {profile.display_name}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {profile.is_verified ? (
            <Stamp tone="red" size="sm">
              Verified contributor
            </Stamp>
          ) : null}
          {officerSocieties.length > 0 ? (
            <Stamp tone="ink" size="sm">
              Society officer
            </Stamp>
          ) : null}
        </div>
      </div>

      {formError ? (
        <div className="space-y-2">
          <InlineAlert>{formError}</InlineAlert>
          {sessionExpired ? (
            <Link
              href={signInPath("/forum/new")}
              className={buttonClass("primary", { size: "sm" })}
            >
              Sign in again
            </Link>
          ) : null}
        </div>
      ) : null}

      <fieldset
        disabled={submitting}
        className="m-0 min-w-0 space-y-5 border-0 p-0 sm:border-0"
      >
        <legend className="sr-only">Event details</legend>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={FIELD_IDS.eventName} className={FIELD_LABEL}>
              Event name <span className="font-normal text-faded">(required)</span>
            </label>
            <span className="text-xs">
              <CharCount
                value={eventName.length}
                max={LIMITS.eventName}
              />
            </span>
          </div>
          <input
            id={FIELD_IDS.eventName}
            name="event_name"
            type="text"
            value={eventName}
            onChange={(event) => {
              setEventName(event.target.value);
              clearError("eventName");
            }}
            maxLength={LIMITS.eventName}
            placeholder="e.g. Freshers’ Sustainability Market"
            autoComplete="off"
            required
            aria-invalid={errors.eventName ? true : undefined}
            aria-describedby={
              errors.eventName ? "topic-event-name-error" : undefined
            }
            className={FIELD_INPUT}
          />
          {errors.eventName ? (
            <p id="topic-event-name-error" className={FIELD_ERROR} role="alert">
              {errors.eventName}
            </p>
          ) : null}
        </div>

        <div>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={FIELD_IDS.description} className={FIELD_LABEL}>
              Description <span className="font-normal text-faded">(required)</span>
            </label>
            <span className="text-xs">
              <CharCount
                value={description.length}
                max={LIMITS.description}
              />
            </span>
          </div>
          <textarea
            id={FIELD_IDS.description}
            name="description"
            rows={8}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              clearError("description");
            }}
            maxLength={LIMITS.description}
            placeholder="What’s happening, when does it start, and what should people bring…"
            autoComplete="off"
            required
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={
              errors.description
                ? "topic-description-error"
                : "topic-description-hint"
            }
            className={FIELD_TEXTAREA}
          />
          <p id="topic-description-hint" className={FIELD_HINT}>
            Line breaks are kept as you write them.
          </p>
          {errors.description ? (
            <p id="topic-description-error" className={FIELD_ERROR} role="alert">
              {errors.description}
            </p>
          ) : null}
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor={FIELD_IDS.host} className={FIELD_LABEL}>
                Host <span className="font-normal text-faded">(required)</span>
              </label>
              <span className="text-xs">
                <CharCount value={host.length} max={LIMITS.host} />
              </span>
            </div>
            <input
              id={FIELD_IDS.host}
              name="host"
              type="text"
              value={host}
              onChange={(event) => {
                setHost(event.target.value);
                clearError("host");
              }}
              maxLength={LIMITS.host}
              placeholder="e.g. Dr Amara Okafor"
              autoComplete="off"
              required
              aria-invalid={errors.host ? true : undefined}
              aria-describedby={errors.host ? "topic-host-error" : undefined}
              className={FIELD_INPUT}
            />
            {errors.host ? (
              <p id="topic-host-error" className={FIELD_ERROR} role="alert">
                {errors.host}
              </p>
            ) : null}
          </div>

          <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor={FIELD_IDS.society} className={FIELD_LABEL}>
                Society <span className="font-normal text-faded">(required)</span>
              </label>
              <span className="text-xs">
                <CharCount value={society.length} max={LIMITS.society} />
              </span>
            </div>
            <input
              id={FIELD_IDS.society}
              name="society"
              type="text"
              value={society}
              onChange={(event) => {
                setSociety(event.target.value);
                clearError("society");
              }}
              maxLength={LIMITS.society}
              placeholder="e.g. Environmental Society"
              autoComplete="off"
              required
              aria-invalid={errors.society ? true : undefined}
              aria-describedby={
                errors.society ? "topic-society-error" : undefined
              }
              className={FIELD_INPUT}
            />
            {errors.society ? (
              <p id="topic-society-error" className={FIELD_ERROR} role="alert">
                {errors.society}
              </p>
            ) : null}
          </div>
        </div>
      </fieldset>

      <fieldset
        disabled={submitting}
        className={`${FORM_SECTION} space-y-4`}
      >
        <legend className={FORM_LEGEND}>When it’s happening</legend>

        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 font-bold">
          <input
            type="checkbox"
            name="all_day"
            checked={allDay}
            onChange={(event) => handleAllDayToggle(event.target.checked)}
            className="h-4 w-4 accent-stamp"
          />
          All-day event
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor={FIELD_IDS.startsAt} className={FIELD_LABEL}>
              Starts <span className="font-normal text-faded">(required)</span>
            </label>
            <input
              id={FIELD_IDS.startsAt}
              name="starts_at"
              type={allDay ? "date" : "datetime-local"}
              value={allDay ? dateOnly(startsAt) : startsAt}
              onChange={(event) => {
                setStartsAt(event.target.value);
                clearError("startsAt");
              }}
              required
              aria-invalid={errors.startsAt ? true : undefined}
              aria-describedby={
                errors.startsAt ? "topic-starts-at-error" : undefined
              }
              className={FIELD_INPUT}
            />
            {errors.startsAt ? (
              <p id="topic-starts-at-error" className={FIELD_ERROR} role="alert">
                {errors.startsAt}
              </p>
            ) : null}
          </div>

          <div className="min-w-0">
            <label htmlFor={FIELD_IDS.endsAt} className={FIELD_LABEL}>
              Ends <span className="font-normal text-faded">(required)</span>
            </label>
            <input
              id={FIELD_IDS.endsAt}
              name="ends_at"
              type={allDay ? "date" : "datetime-local"}
              value={allDay ? dateOnly(endsAt) : endsAt}
              onChange={(event) => {
                setEndsAt(event.target.value);
                clearError("endsAt");
              }}
              required
              aria-invalid={errors.endsAt ? true : undefined}
              aria-describedby={
                errors.endsAt ? "topic-ends-at-error" : undefined
              }
              className={FIELD_INPUT}
            />
            {errors.endsAt ? (
              <p id="topic-ends-at-error" className={FIELD_ERROR} role="alert">
                {errors.endsAt}
              </p>
            ) : null}
          </div>
        </div>

        <div>
          <label htmlFor={FIELD_IDS.timezone} className={FIELD_LABEL}>
            Timezone
          </label>
          <input
            id={FIELD_IDS.timezone}
            name="timezone"
            type="text"
            value={timezone}
            onChange={(event) => {
              setTimezone(event.target.value);
              clearError("timezone");
            }}
            list={DATALIST_ID}
            placeholder="Asia/Kolkata"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!zoneValid || errors.timezone ? true : undefined}
            aria-describedby="topic-timezone-hint"
            className={FIELD_INPUT}
          />
          <datalist id={DATALIST_ID}>
            {TIMEZONE_SUGGESTIONS.map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
          <p
            id="topic-timezone-hint"
            className={
              !zoneValid || errors.timezone ? FIELD_ERROR : FIELD_HINT
            }
          >
            {timezoneHint}
          </p>
        </div>

        {previewTiming?.valid ? (
          <p className="border-l-4 border-ink bg-newsprint-dim px-3 py-2 text-sm leading-snug">
            <span className="font-bold">Reads as:</span>{" "}
            {previewTiming.rangeLabel}
            {allDay ? " (times ignored for all-day events)" : ""}
          </p>
        ) : null}
      </fieldset>

      <fieldset
        disabled={submitting}
        className={`${FORM_SECTION} space-y-4`}
      >
        <legend className={FORM_LEGEND}>Where it’s happening</legend>
        <p className={`${FIELD_HINT} mt-0!`}>
          Drop the pin on the venue, not on yourself. The map never asks for
          your device location.
        </p>
        <LocationPicker
          id="topic-location"
          value={location}
          onChange={(next) => {
            setLocation(next);
            clearError("locationName");
            if (formError) setFormError(null);
          }}
          error={errors.locationName ?? null}
        />
        <VenueClashNotice
          clashes={venueClashes.clashes}
          loading={venueClashes.loading}
        />
      </fieldset>

      <fieldset
        disabled={submitting}
        className={`${FORM_SECTION} space-y-4`}
      >
        <legend className={FORM_LEGEND}>Filing and entry</legend>

        {showSocietyChoice ? (
          <div>
            <label htmlFor={SOCIETY_SELECT_ID} className={FIELD_LABEL}>
              Filing as
            </label>
            <select
              id={SOCIETY_SELECT_ID}
              name="society_id"
              value={societyId}
              onChange={(event) => handleSocietySelect(event.target.value)}
              aria-describedby="topic-society-id-hint"
              className={FIELD_SELECT}
            >
              {canPostPersonal ? (
                <option value="">Personal notice — no society</option>
              ) : null}
              {officerSocieties.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name} ({entry.membership_role})
                  {entry.verified ? " · verified" : ""}
                </option>
              ))}
            </select>
            <p id="topic-society-id-hint" className={FIELD_HINT}>
              {societyId
                ? "Filed on behalf of this society; it appears on the society page and its followers see it first."
                : "Filed under your own name. Personal notices need a verified contributor account."}
            </p>
          </div>
        ) : (
          <p className={FIELD_HINT}>
            Personal notice: filing as{" "}
            <strong className="font-bold">{profile.display_name}</strong>. To
            file for a society, ask its owner to add you as an editor from the
            society page.
          </p>
        )}

        {societyId ? (
          <div>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                name="recurrence_enabled"
                checked={recurrenceEnabled}
                onChange={(event) => {
                  setRecurrenceEnabled(event.target.checked);
                  clearError("recurrence");
                }}
                className="h-4 w-4 accent-stamp"
              />
              <span>Repeat weekly</span>
            </label>
            {recurrenceEnabled ? (
              <div className="mt-1 max-w-xs">
                <label htmlFor={FIELD_IDS.recurrence} className={FIELD_LABEL}>
                  Number of occurrences
                </label>
                <input
                  id={FIELD_IDS.recurrence}
                  name="recurrence_count"
                  type="number"
                  inputMode="numeric"
                  min={2}
                  max={12}
                  step={1}
                  value={recurrenceCount}
                  onChange={(event) => {
                    setRecurrenceCount(event.target.value);
                    clearError("recurrence");
                  }}
                  aria-invalid={errors.recurrence ? true : undefined}
                  aria-describedby={
                    errors.recurrence
                      ? "topic-recurrence-error"
                      : "topic-recurrence-hint"
                  }
                  className={FIELD_INPUT}
                />
                {errors.recurrence ? (
                  <p
                    id="topic-recurrence-error"
                    className={FIELD_ERROR}
                    role="alert"
                  >
                    {errors.recurrence}
                  </p>
                ) : (
                  <p id="topic-recurrence-hint" className={FIELD_HINT}>
                    Files one notice per week for{" "}
                    {recurrenceCount.trim() || "4"} weeks, starting from the
                    date above. Each occurrence is a separate notice in the
                    same series.
                  </p>
                )}
              </div>
            ) : (
              <p className={FIELD_HINT}>
                Files this event once. Turn on to file linked weekly
                occurrences for your society.
              </p>
            )}
          </div>
        ) : null}

        <fieldset className="min-w-0 border-0 p-0">
          <legend className={FIELD_LABEL}>Publishing</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(
              [
                {
                  value: "published",
                  title: "Publish now",
                  body: "Appears on the noticeboard and in Upcoming.",
                },
                {
                  value: "draft",
                  title: "Save as draft",
                  body: "Only you can see it until you publish.",
                },
              ] as const
            ).map((option) => {
              const active = status === option.value;
              return (
                <label
                  key={option.value}
                  className={`flex min-h-11 cursor-pointer items-start gap-2.5 border-2 px-3 py-2.5 ${
                    active
                      ? "border-ink bg-newsprint-dim"
                      : "border-ink/40 hover:border-ink/70"
                  }`}
                >
                  <input
                    type="radio"
                    name="status"
                    value={option.value}
                    checked={active}
                    onChange={() => setStatus(option.value)}
                    className="mt-1 h-4 w-4 shrink-0 accent-stamp"
                  />
                  <span className="min-w-0">
                    <span className="block font-bold leading-snug">
                      {option.title}
                    </span>
                    <span className="block text-sm leading-snug text-faded">
                      {option.body}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor={FIELD_IDS.capacity} className={FIELD_LABEL}>
              Capacity{" "}
              <span className="font-normal text-faded">(optional)</span>
            </label>
            <input
              id={FIELD_IDS.capacity}
              name="capacity"
              type="number"
              inputMode="numeric"
              min={1}
              max={100000}
              step={1}
              value={capacityInput}
              onChange={(event) => {
                setCapacityInput(event.target.value);
                clearError("capacity");
              }}
              placeholder="e.g. 120"
              aria-invalid={errors.capacity ? true : undefined}
              aria-describedby={
                errors.capacity
                  ? "topic-capacity-error"
                  : "topic-capacity-hint"
              }
              className={FIELD_INPUT}
            />
            {errors.capacity ? (
              <p id="topic-capacity-error" className={FIELD_ERROR} role="alert">
                {errors.capacity}
              </p>
            ) : (
              <p id="topic-capacity-hint" className={FIELD_HINT}>
                Leave blank for no cap.
              </p>
            )}
          </div>

          <div className="min-w-0">
            <p className={FIELD_LABEL}>Waitlist</p>
            <label className="mt-2 inline-flex min-h-11 cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                name="waitlist_enabled"
                checked={waitlistEnabled}
                onChange={(event) => setWaitlistEnabled(event.target.checked)}
                className="h-4 w-4 accent-stamp"
              />
              <span>Allow a waitlist when full</span>
            </label>
            <p className={FIELD_HINT}>
              {capacityInput.trim().length > 0
                ? "Once capacity is reached, new RSVPs join the waitlist."
                : "Set a capacity above to make a waitlist meaningful."}
            </p>
          </div>
        </div>

        {waitlistEnabled && capacityInput.trim().length === 0 ? (
          <p className="text-sm leading-snug text-faded">
            <Stamp tone="faded" size="sm">
              Note
            </Stamp>{" "}
            A waitlist only starts once a capacity is set. Add a capacity above.
          </p>
        ) : null}
      </fieldset>

      <div className="flex flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-between">
        <button
          type="submit"
          disabled={submitting}
          className={`${buttonClass("primary")} w-full sm:w-auto`}
        >
          {submitting ? "Filing the notice…" : "File the notice"}
        </button>
        <Link
          href="/forum"
          className={`${buttonClass("outline")} w-full sm:w-auto`}
          aria-disabled={submitting ? true : undefined}
          tabIndex={submitting ? -1 : undefined}
        >
          Cancel
        </Link>
        <p className="text-sm text-faded sm:order-first sm:max-w-[34ch]">
          By filing, you confirm this event is real and open to the campus.
        </p>
      </div>
    </form>
  );
}

const SOCIETY_CHOICE_LIMIT = 100;
// The API accepts at most 50 rows per page, so the picker walks up to two
// pages to fill the 100-society invite list.
const SOCIETY_PAGE_LIMIT = 50;

async function loadSocietyChoices(signal: AbortSignal): Promise<Society[]> {
  const first = await getSocieties(
    { limit: SOCIETY_PAGE_LIMIT, offset: 0 },
    signal,
  );
  const items = [...first.items];
  if (first.total > items.length && items.length < SOCIETY_CHOICE_LIMIT) {
    try {
      const second = await getSocieties(
        {
          limit: Math.min(SOCIETY_PAGE_LIMIT, SOCIETY_CHOICE_LIMIT - items.length),
          offset: items.length,
        },
        signal,
      );
      items.push(...second.items);
    } catch {
      // Keep the first page if the follow-up page hiccups.
    }
  }
  return items;
}

function NewTopicBody({ userId }: { userId: string }) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [profile, setProfile] = useState<User | null>(null);
  const [societies, setSocieties] = useState<Society[]>([]);
  const [error, setError] = useState<ApiError | null>(null);
  const [permissionLost, setPermissionLost] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    Promise.all([
      getMe(controller.signal),
      // A directory hiccup shouldn't block a personal notice; fall back to no
      // society choices and let the server adjudicate membership on submit.
      loadSocietyChoices(controller.signal).catch(() => [] as Society[]),
    ]).then(
      ([loaded, societyChoices]) => {
        if (!active) return;
        setProfile(loaded);
        setSocieties(societyChoices);
        setStatus("ready");
        setError(null);
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        setError(toApiError(caught));
        setStatus("error");
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, version]);

  const retry = () => {
    setStatus("loading");
    setError(null);
    setVersion((value) => value + 1);
  };

  if (status === "loading") {
    return <LoadingPanel label="Checking your contributor record…" lines={4} />;
  }

  if (status === "error") {
    const apiError = error;
    const isAuthProblem = apiError?.status === 401 || apiError?.status === 403;
    const isMissing = apiError?.status === 404;
    return (
      <div className="space-y-4">
        <ErrorPanel
          title={
            isMissing
              ? "We couldn’t find your contributor record."
              : "We couldn’t check your account."
          }
          message={
            isMissing
              ? "Your sign-in worked, but the profile record hasn’t been created yet. Try refreshing your desk, then come back to file the notice."
              : isAuthProblem
                ? "Your session may have expired. Sign in again, or retry the check."
                : (apiError?.message ??
                  "Something went wrong while checking your account.")
          }
          code={apiError?.code}
          onRetry={retry}
        />
        <div className="flex flex-wrap gap-3">
          {isAuthProblem ? (
            <Link
              href={signInPath("/forum/new")}
              className={buttonClass("primary")}
            >
              Sign in again
            </Link>
          ) : null}
          <Link href="/profile" className={buttonClass("outline")}>
            Open your desk
          </Link>
        </div>
      </div>
    );
  }

  const officerSocieties = societies.filter(
    (entry) =>
      entry.membership_role === "owner" || entry.membership_role === "editor",
  );
  const canPostPersonal = profile?.is_verified ?? false;
  const canPostSociety = officerSocieties.length > 0;

  if (!profile || permissionLost || (!canPostPersonal && !canPostSociety)) {
    return (
      <PermissionPanel
        stamp="Not yet verified"
        title="Posting events needs a verified account or a society desk."
      >
        <p>
          {profile ? (
            <>
              You’re signed in as{" "}
              <strong className="font-bold">{profile.display_name}</strong>, but
              your account hasn’t been verified yet
              {!canPostSociety
                ? ", and you aren’t listed as an owner or editor of a society"
                : ""}
              .
            </>
          ) : (
            "Your account hasn’t been verified yet."
          )}{" "}
          Verification keeps the noticeboard trustworthy: a society officer or
          the union desk checks that contributors are who they say they are.
        </p>
        <p>
          In the meantime you can read every notice, react to events, join the
          comments and follow societies. If you help run a society, claim its
          page from the societies directory to file events on its behalf.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href="/societies" className={buttonClass("primary")}>
            Browse societies
          </Link>
          <Link href="/profile" className={buttonClass("outline")}>
            View your account status
          </Link>
          <Link href="/forum" className={buttonClass("outline")}>
            Back to the forum
          </Link>
        </div>
      </PermissionPanel>
    );
  }

  return (
    <TopicForm
      profile={profile}
      officerSocieties={officerSocieties}
      canPostPersonal={canPostPersonal}
      onPermissionLost={() => setPermissionLost(true)}
    />
  );
}

/**
 * Posting gate: sign-in first, then a verified contributor record from
 * /api/me, then the filing form itself.
 */
export function NewTopicView() {
  const { user, loading } = useAuth();

  return (
    <div className={PAGE_PAD}>
      <header className="border-b-2 border-ink pb-6">
        <p className="font-body text-xs font-bold uppercase tracking-[0.2em] text-stamp">
          The noticeboard
        </p>
        <h1 className="mt-2 max-w-[18ch] font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] text-balance sm:text-5xl">
          File an event notice
        </h1>
        <p className="mt-4 max-w-[62ch] text-[1.05rem] leading-relaxed text-ink/90">
          Tell the campus what’s on, who it’s for and exactly where to turn up.
          A good notice reads like a newspaper brief: the essentials first, the
          details after, and a pin on the right door.
        </p>
      </header>

      <div className="mt-7 grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] lg:gap-10">
        <div className="min-w-0">
          {loading ? (
            <LoadingPanel label="Checking your press pass…" lines={4} />
          ) : !user ? (
            <SignInNotice
              next="/forum/new"
              title="Sign in to file a notice"
              message="Only signed-in, verified contributors can post events. Sign in with your campus account, or create one if you’re new."
              stamp="Press pass required"
            />
          ) : (
            <NewTopicBody key={user.id} userId={user.id} />
          )}
        </div>

        <aside className="min-w-0 space-y-5 lg:border-l lg:border-ink/30 lg:pl-7">
          <div>
            <Stamp tone="ink" size="sm">
              House style
            </Stamp>
            <h2 className="mt-3 font-headline text-xl font-extrabold leading-tight">
              What makes a good notice
            </h2>
            <ul className="mt-3 space-y-2.5 text-[0.96rem] leading-relaxed">
              <li>
                <strong className="font-bold">Lead with the event.</strong> Put
                the name and the date in the first line of the description.
              </li>
              <li>
                <strong className="font-bold">Be specific about the room.</strong>{" "}
                “Wilkins Building, South Wing, Room G12” beats “main quad”.
              </li>
              <li>
                <strong className="font-bold">Name the host and society.</strong>{" "}
                Readers want to know who is behind the event.
              </li>
              <li>
                <strong className="font-bold">Keep it factual.</strong> Up to{" "}
                {LIMITS.description.toLocaleString("en-GB")} characters for the
                description; shorter notices get read.
              </li>
            </ul>
          </div>
          <div className="border-t border-ink/40 pt-4">
            <p className={FACT_LABEL}>Before you file</p>
            <p className="mt-1 text-sm leading-relaxed text-faded">
              Notices can be taken down by their author at any time. File one
              notice per event, and check the date, timezone and venue twice.
              Not sure yet? Save the notice as a draft and publish it when the
              details are settled.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
