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
import {
  createTopic,
  getMe,
  isAbortError,
  toApiError,
  type ApiError,
} from "@/lib/api";
import { DEFAULT_CAMPUS, LIMITS } from "@/lib/constants";
import { signInPath } from "@/lib/format";
import {
  buttonClass,
  FACT_LABEL,
  FIELD_ERROR,
  FIELD_HINT,
  FIELD_INPUT,
  FIELD_LABEL,
  FIELD_TEXTAREA,
  FORM_LEGEND,
  FORM_SECTION,
  PAGE_PAD,
} from "@/lib/styles";
import type { CreateTopicInput, Location, User } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/use-unsaved-warning";

type FieldKey =
  | "eventName"
  | "description"
  | "host"
  | "society"
  | "locationName";

type FieldErrors = Partial<Record<FieldKey, string>>;

const FIELD_IDS: Record<FieldKey, string> = {
  eventName: "topic-event-name",
  description: "topic-description",
  host: "topic-host",
  society: "topic-society",
  locationName: "topic-location-venue",
};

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
  onPermissionLost: () => void;
}

function TopicForm({ profile, onPermissionLost }: TopicFormProps) {
  const router = useRouter();

  const [eventName, setEventName] = useState("");
  const [description, setDescription] = useState("");
  const [host, setHost] = useState("");
  const [society, setSociety] = useState("");
  const [location, setLocation] = useState<Location>({
    name: "",
    lat: DEFAULT_CAMPUS.lat,
    lng: DEFAULT_CAMPUS.lng,
    place_id: null,
  });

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
    Math.abs(location.lng - DEFAULT_CAMPUS.lng) > 1e-7;
  useUnsavedChangesWarning(dirty);

  const focusFirstInvalid = (found: FieldErrors) => {
    const order: FieldKey[] = [
      "eventName",
      "description",
      "host",
      "society",
      "locationName",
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

    setErrors(found);
    if (Object.keys(found).length > 0) {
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
      const topic = await createTopic(payload);
      router.push(`/forum/${topic.id}`);
    } catch (caught) {
      const apiError: ApiError = toApiError(caught);
      if (apiError.status === 401) {
        setSessionExpired(true);
        setFormError(
          "Your session has expired. Sign in again to file this notice — your draft is still here.",
        );
      } else if (apiError.status === 403 && apiError.code === "not_verified") {
        onPermissionLost();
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
        <p className="text-sm text-faded">
          Verified contributor
        </p>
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

function NewTopicBody({ userId }: { userId: string }) {
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [profile, setProfile] = useState<User | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [permissionLost, setPermissionLost] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getMe(controller.signal).then(
      (loaded) => {
        if (!active) return;
        setProfile(loaded);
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

  if (!profile || permissionLost || !profile.is_verified) {
    return (
      <PermissionPanel
        stamp="Not yet verified"
        title="Posting events is reserved for verified contributors."
      >
        <p>
          {profile ? (
            <>
              You’re signed in as{" "}
              <strong className="font-bold">{profile.display_name}</strong>, but
              your account hasn’t been verified yet.
            </>
          ) : (
            "Your account hasn’t been verified yet."
          )}{" "}
          Verification keeps the noticeboard trustworthy: a society officer or
          the union desk checks that contributors are who they say they are.
        </p>
        <p>
          In the meantime you can read every notice, react to events and join
          the comments. Once you’re verified, the filing form opens here
          automatically.
        </p>
        <div className="flex flex-wrap gap-3 pt-1">
          <Link href="/profile" className={buttonClass("primary")}>
            View your account status
          </Link>
          <Link href="/forum" className={buttonClass("outline")}>
            Back to the forum
          </Link>
        </div>
      </PermissionPanel>
    );
  }

  return <TopicForm profile={profile} onPermissionLost={() => setPermissionLost(true)} />;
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
              notice per event, and check the date and venue twice.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
