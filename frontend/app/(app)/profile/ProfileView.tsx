"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from "react";

import { Avatar } from "@/components/Avatar";
import { useAuth } from "@/components/AuthProvider";
import {
  EmptyPanel,
  ErrorPanel,
  InlineAlert,
  LoadingPanel,
  SignInNotice,
  SkeletonLines,
  StaleNotice,
} from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { VerifiedSeal } from "@/components/VerifiedSeal";
import {
  getMe,
  getLocationStatus,
  getMyReactions,
  isAbortError,
  toApiError,
  updateLocationPreferences,
  updateMe,
  type ApiError,
} from "@/lib/api";
import { LIMITS, PAGE_SIZE } from "@/lib/constants";
import {
  formatClock,
  formatDate,
  formatDateTime,
  pluralize,
  signInPath,
} from "@/lib/format";
import {
  buttonClass,
  FACT_LABEL,
  FIELD_ERROR,
  FIELD_HINT,
  FIELD_INPUT,
  FIELD_LABEL,
  FIELD_TEXTAREA,
  LINK_UNDERLINE,
  PAGE_PAD,
  REACTION_EMOJI,
} from "@/lib/styles";
import { supabase } from "@/lib/supabase";
import type { ReactedTopic, User } from "@/lib/types";
import { useUnsavedChangesWarning } from "@/lib/use-unsaved-warning";

interface ProfileState {
  status: "loading" | "ready" | "error";
  profile: User | null;
  error: ApiError | null;
  loadedAt: number | null;
  staleError: ApiError | null;
  refreshing: boolean;
}

const INITIAL_PROFILE_STATE: ProfileState = {
  status: "loading",
  profile: null,
  error: null,
  loadedAt: null,
  staleError: null,
  refreshing: false,
};

interface ReactionsState {
  status: "loading" | "ready" | "error";
  items: ReactedTopic[];
  total: number;
  error: ApiError | null;
  loadedAt: number | null;
  staleError: ApiError | null;
  refreshing: boolean;
  loadingMore: boolean;
  loadMoreError: ApiError | null;
}

const INITIAL_REACTIONS_STATE: ReactionsState = {
  status: "loading",
  items: [],
  total: 0,
  error: null,
  loadedAt: null,
  staleError: null,
  refreshing: false,
  loadingMore: false,
  loadMoreError: null,
};

type ProfileField = "displayName" | "avatarUrl" | "bio";
type ProfileFieldErrors = Partial<Record<ProfileField, string>>;

const PROFILE_FIELD_IDS: Record<ProfileField, string> = {
  displayName: "profile-display-name",
  avatarUrl: "profile-avatar-url",
  bio: "profile-bio",
};

/**
 * Mirrors the API rule: a full https URL with a host and no whitespace.
 * (http links are rejected by backend/app/schemas.py.)
 */
function isValidHttpsUrl(raw: string): boolean {
  if (/\s/.test(raw)) return false;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function ProfileForm({
  profile,
  onSaved,
}: {
  profile: User;
  onSaved: (user: User) => void;
}) {
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [errors, setErrors] = useState<ProfileFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [baseline, setBaseline] = useState({
    displayName: profile.display_name,
    avatarUrl: profile.avatar_url ?? "",
    bio: profile.bio ?? "",
  });

  const dirty =
    displayName !== baseline.displayName ||
    avatarUrl !== baseline.avatarUrl ||
    bio !== baseline.bio;
  useUnsavedChangesWarning(dirty);

  const clearFieldError = (field: ProfileField) => {
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
    if (formError) setFormError(null);
    if (savedAt !== null) setSavedAt(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    setSessionExpired(false);
    setSavedAt(null);

    const found: ProfileFieldErrors = {};
    const nextName = displayName.trim();
    const nextAvatar = avatarUrl.trim();
    const nextBio = bio.trim();

    if (nextName.length === 0) {
      found.displayName = "Add the byline you want readers to see.";
    } else if (nextName.length > LIMITS.displayName) {
      found.displayName = `Display names can be up to ${LIMITS.displayName} characters long.`;
    }

    if (nextAvatar.length > LIMITS.avatarUrl) {
      found.avatarUrl = `Avatar links can be up to ${LIMITS.avatarUrl} characters long.`;
    } else if (nextAvatar.length > 0 && !isValidHttpsUrl(nextAvatar)) {
      found.avatarUrl =
        "Use a full https:// link to an image, or leave this blank.";
    }

    if (nextBio.length > LIMITS.bio) {
      found.bio = `Bios can be up to ${LIMITS.bio} characters long.`;
    }

    setErrors(found);
    const order: ProfileField[] = ["displayName", "avatarUrl", "bio"];
    const firstInvalid = order.find((field) => found[field]);
    if (firstInvalid) {
      const element = document.getElementById(PROFILE_FIELD_IDS[firstInvalid]);
      if (element instanceof HTMLElement) element.focus();
      return;
    }

    setSaving(true);
    try {
      const updated = await updateMe({
        display_name: nextName,
        avatar_url: nextAvatar.length > 0 ? nextAvatar : null,
        bio: nextBio.length > 0 ? nextBio : null,
      });
      onSaved(updated);
      // Keep the auth metadata (shown in the masthead) in step with the
      // profile name. The profile PATCH has already succeeded, so a failure
      // here is not worth interrupting the reader over.
      try {
        await supabase.auth.updateUser({
          data: { display_name: updated.display_name },
        });
      } catch {
        /* The profile itself is saved; the masthead name catches up next time. */
      }
      setDisplayName(updated.display_name);
      setAvatarUrl(updated.avatar_url ?? "");
      setBio(updated.bio ?? "");
      setBaseline({
        displayName: updated.display_name,
        avatarUrl: updated.avatar_url ?? "",
        bio: updated.bio ?? "",
      });
      setErrors({});
      setSavedAt(Date.now());
      setSaving(false);
    } catch (caught) {
      const apiError = toApiError(caught);
      setSessionExpired(apiError.status === 401);
      setFormError(
        apiError.status === 401
          ? "Your session has expired. Sign in again to save your changes — your edits are still here."
          : apiError.message,
      );
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="edit-profile-heading"
      className="border-2 border-ink p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-ink/40 pb-4">
        <div className="min-w-0">
          <h2
            id="edit-profile-heading"
            className="font-headline text-2xl font-extrabold leading-tight"
          >
            Edit your byline
          </h2>
          <p className="mt-1 max-w-[48ch] text-sm leading-relaxed text-faded">
            These details appear beside your comments and any notices you post.
          </p>
        </div>
        {savedAt !== null ? (
          <div role="status" className="flex items-center gap-2">
            <Stamp tone="red" tilt="right" size="sm">
              Saved
            </Stamp>
            <span className="text-sm text-faded">
              at {formatClock(savedAt)}
            </span>
          </div>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} noValidate className="mt-5 space-y-5">
        {formError ? (
          <div className="space-y-2">
            <InlineAlert>{formError}</InlineAlert>
            {sessionExpired ? (
              <Link
                href={signInPath("/profile")}
                className={buttonClass("primary", { size: "sm" })}
              >
                Sign in again
              </Link>
            ) : null}
          </div>
        ) : null}

        <fieldset disabled={saving} className="min-w-0 space-y-5 border-0 p-0">
          <legend className="sr-only">Profile details</legend>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label
                htmlFor={PROFILE_FIELD_IDS.displayName}
                className={FIELD_LABEL}
              >
                Display name <span className="font-normal text-faded">(required)</span>
              </label>
              <span className="text-xs tabular-nums text-faded">
                {displayName.length} / {LIMITS.displayName}
              </span>
            </div>
            <input
              id={PROFILE_FIELD_IDS.displayName}
              name="display_name"
              type="text"
              value={displayName}
              onChange={(event) => {
                setDisplayName(event.target.value);
                clearFieldError("displayName");
              }}
              maxLength={LIMITS.displayName}
              autoComplete="nickname"
              spellCheck={false}
              required
              aria-invalid={errors.displayName ? true : undefined}
              aria-describedby={
                errors.displayName
                  ? "profile-display-name-error"
                  : "profile-display-name-hint"
              }
              className={FIELD_INPUT}
            />
            <p id="profile-display-name-hint" className={FIELD_HINT}>
              Your byline on the forum. Up to {LIMITS.displayName} characters.
            </p>
            {errors.displayName ? (
              <p
                id="profile-display-name-error"
                className={FIELD_ERROR}
                role="alert"
              >
                {errors.displayName}
              </p>
            ) : null}
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label
                htmlFor={PROFILE_FIELD_IDS.avatarUrl}
                className={FIELD_LABEL}
              >
                Avatar URL <span className="font-normal text-faded">(optional)</span>
              </label>
              <span className="text-xs tabular-nums text-faded">
                {avatarUrl.length} / {LIMITS.avatarUrl}
              </span>
            </div>
            <input
              id={PROFILE_FIELD_IDS.avatarUrl}
              name="avatar_url"
              type="url"
              inputMode="url"
              value={avatarUrl}
              onChange={(event) => {
                setAvatarUrl(event.target.value);
                clearFieldError("avatarUrl");
              }}
              maxLength={LIMITS.avatarUrl}
              autoComplete="url"
              spellCheck={false}
              placeholder="https://example.com/me.jpg"
              aria-invalid={errors.avatarUrl ? true : undefined}
              aria-describedby={
                errors.avatarUrl
                  ? "profile-avatar-url-error"
                  : "profile-avatar-url-hint"
              }
              className={FIELD_INPUT}
            />
            <p id="profile-avatar-url-hint" className={FIELD_HINT}>
              A public https link to a square image. Leave blank to use your
              initials, and clear it to remove your current picture.
            </p>
            {errors.avatarUrl ? (
              <p
                id="profile-avatar-url-error"
                className={FIELD_ERROR}
                role="alert"
              >
                {errors.avatarUrl}
              </p>
            ) : null}
          </div>

          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor={PROFILE_FIELD_IDS.bio} className={FIELD_LABEL}>
                Bio <span className="font-normal text-faded">(optional)</span>
              </label>
              <span className="text-xs tabular-nums text-faded">
                {bio.length} / {LIMITS.bio}
              </span>
            </div>
            <textarea
              id={PROFILE_FIELD_IDS.bio}
              name="bio"
              rows={4}
              value={bio}
              onChange={(event) => {
                setBio(event.target.value);
                clearFieldError("bio");
              }}
              maxLength={LIMITS.bio}
              autoComplete="off"
              placeholder="e.g. Second-year history student, runs the film society and reviews every campus café…"
              aria-invalid={errors.bio ? true : undefined}
              aria-describedby={
                errors.bio ? "profile-bio-error" : "profile-bio-hint"
              }
              className={FIELD_TEXTAREA}
            />
            <p id="profile-bio-hint" className={FIELD_HINT}>
              A line or two about you, up to {LIMITS.bio} characters. Line
              breaks are kept.
            </p>
            {errors.bio ? (
              <p id="profile-bio-error" className={FIELD_ERROR} role="alert">
                {errors.bio}
              </p>
            ) : null}
          </div>
        </fieldset>

        <div className="flex flex-col gap-3 border-t border-ink/40 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-faded">
            Changes go live on the forum as soon as you save.
          </p>
          <button
            type="submit"
            disabled={saving}
            className={`${buttonClass("primary")} w-full sm:w-auto`}
          >
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </section>
  );
}

function GlobalMapSharingPreference() {
  const [optedIn, setOptedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    void getLocationStatus()
      .then((status) => {
        if (!active) return;
        setOptedIn(status.preferences?.global_map_opt_in ?? false);
        setLoaded(true);
        setError(null);
      })
      .catch((requestError: unknown) => {
        if (active) setError(toApiError(requestError).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadAttempt]);

  const savePreference = async (enabled: boolean) => {
    if (saving || loading) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await updateLocationPreferences({
        global_map_opt_in: enabled,
      });
      setOptedIn(updated.global_map_opt_in);
    } catch (requestError) {
      setError(toApiError(requestError).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-labelledby="global-map-sharing-heading"
      className="border-2 border-ink p-4 sm:p-5"
    >
      <h2
        id="global-map-sharing-heading"
        className="font-headline text-xl font-extrabold leading-tight"
      >
        Campus map visibility
      </h2>
      <p
        id="global-map-sharing-details"
        className="mt-2 text-sm leading-relaxed text-faded"
      >
        While your temporary location session is active, other signed-in users
        can see a count in an approximate 36 m grid block. This includes a
        count of one. Your name and precise coordinates are not shown; fresh
        positions expire after 90 seconds.
      </p>
      {error ? (
        <InlineAlert className="mt-3">
          {error}
        </InlineAlert>
      ) : null}
      {error ? (
        <button
          type="button"
          className="mt-3 min-h-11 text-sm font-bold underline"
          onClick={() => {
            setLoading(true);
            setLoaded(false);
            setLoadAttempt((attempt) => attempt + 1);
          }}
        >
          Retry loading this setting
        </button>
      ) : null}
      <label className="mt-4 flex min-h-11 items-center gap-3 text-sm font-bold text-ink">
        <input
          type="checkbox"
          className="size-5 accent-stamp"
          checked={optedIn}
          disabled={loading || saving || !loaded}
          aria-describedby="global-map-sharing-details"
          onChange={(event) => void savePreference(event.currentTarget.checked)}
        />
        <span>
          {loading
            ? "Loading your preference…"
            : saving
              ? "Saving…"
              : "Show my approximate count on the campus map"}
        </span>
      </label>
    </section>
  );
}

function ProfileDesk({ userId }: { userId: string }) {
  const router = useRouter();
  const { signOut } = useAuth();

  const [profileState, setProfileState] = useState<ProfileState>(
    INITIAL_PROFILE_STATE,
  );
  const [profileVersion, setProfileVersion] = useState(0);

  const [reactionsState, setReactionsState] = useState<ReactionsState>(
    INITIAL_REACTIONS_STATE,
  );
  const [reactionsVersion, setReactionsVersion] = useState(0);

  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getMe(controller.signal).then(
      (loaded) => {
        if (!active) return;
        setProfileState({
          status: "ready",
          profile: loaded,
          error: null,
          loadedAt: Date.now(),
          staleError: null,
          refreshing: false,
        });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        setProfileState((previous) =>
          previous.status === "ready" && previous.profile
            ? { ...previous, refreshing: false, staleError: apiError }
            : {
                ...previous,
                status: "error",
                error: apiError,
                refreshing: false,
              },
        );
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, profileVersion]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    getMyReactions({ limit: PAGE_SIZE, offset: 0 }, controller.signal).then(
      (response) => {
        if (!active) return;
        setReactionsState({
          status: "ready",
          items: response.items,
          total: response.total,
          error: null,
          loadedAt: Date.now(),
          staleError: null,
          refreshing: false,
          loadingMore: false,
          loadMoreError: null,
        });
      },
      (caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        setReactionsState((previous) =>
          previous.status === "ready"
            ? { ...previous, refreshing: false, staleError: apiError }
            : {
                ...previous,
                status: "error",
                error: apiError,
                refreshing: false,
              },
        );
      },
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, reactionsVersion]);

  const retryProfile = () => {
    setProfileState({ ...INITIAL_PROFILE_STATE, status: "loading" });
    setProfileVersion((value) => value + 1);
  };

  const refreshProfile = () => {
    setProfileState((previous) => ({
      ...previous,
      refreshing: previous.status === "ready",
      staleError: null,
    }));
    setProfileVersion((value) => value + 1);
  };

  const retryReactions = () => {
    setReactionsState({ ...INITIAL_REACTIONS_STATE, status: "loading" });
    setReactionsVersion((value) => value + 1);
  };

  const refreshReactions = () => {
    setReactionsState((previous) => ({
      ...previous,
      refreshing: previous.status === "ready" ? true : previous.refreshing,
      staleError: null,
      loadMoreError: null,
    }));
    setReactionsVersion((value) => value + 1);
  };

  const refreshingAny =
    profileState.refreshing || reactionsState.refreshing;

  const refreshAll = () => {
    refreshProfile();
    refreshReactions();
  };

  const handleLoadMoreReactions = async () => {
    if (reactionsState.loadingMore || reactionsState.status !== "ready") return;
    const offset = reactionsState.items.length;
    setReactionsState((previous) => ({
      ...previous,
      loadingMore: true,
      loadMoreError: null,
    }));
    try {
      const response = await getMyReactions({ limit: PAGE_SIZE, offset });
      setReactionsState((previous) => {
        const existing = new Set(previous.items.map((item) => item.id));
        const fresh = response.items.filter((item) => !existing.has(item.id));
        return {
          ...previous,
          items: [...previous.items, ...fresh],
          total: response.total,
          loadingMore: false,
          loadMoreError: null,
          loadedAt: Date.now(),
        };
      });
    } catch (caught) {
      if (isAbortError(caught)) {
        setReactionsState((previous) => ({ ...previous, loadingMore: false }));
        return;
      }
      setReactionsState((previous) => ({
        ...previous,
        loadingMore: false,
        loadMoreError: toApiError(caught),
      }));
    }
  };

  const handleProfileSaved = useCallback((updated: User) => {
    setProfileState((previous) =>
      previous.profile
        ? {
            ...previous,
            profile: updated,
            loadedAt: Date.now(),
            staleError: null,
          }
        : previous,
    );
  }, []);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOut();
      router.replace("/");
    } catch {
      setSignOutError("We couldn’t sign you out. Check your connection and try again.");
      setSigningOut(false);
    }
  };

  const profile = profileState.profile;
  const reactionsRemaining = Math.max(
    0,
    reactionsState.total - reactionsState.items.length,
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:gap-10">
      <div className="min-w-0 space-y-6">
        {profileState.status === "loading" ? (
          <LoadingPanel label="Fetching your press record…" lines={5} />
        ) : null}

        {profileState.status === "error" ? (
          <div className="space-y-3">
            <ErrorPanel
              title={
                profileState.error?.status === 404
                  ? "We couldn’t find your contributor record."
                  : "We couldn’t load your profile."
              }
              message={
                profileState.error?.status === 404
                  ? "Your sign-in worked, but there’s no profile on file for this account yet. Try again in a moment; if it still isn’t there, the account may need to be recreated."
                  : profileState.error?.status === 401
                    ? "Your session has expired. Sign in again to open your desk."
                    : (profileState.error?.message ??
                      "Something went wrong while loading your profile.")
              }
              code={profileState.error?.code}
              onRetry={retryProfile}
            />
            {profileState.error?.status === 401 ? (
              <Link href={signInPath("/profile")} className={buttonClass("primary")}>
                Sign in again
              </Link>
            ) : null}
          </div>
        ) : null}

        {profile ? (
          <>
            {profileState.staleError ? (
              <StaleNotice
                loadedAt={profileState.loadedAt}
                onRetry={refreshProfile}
                refreshing={profileState.refreshing}
                message="Couldn’t refresh your profile."
              />
            ) : null}

            <section
              aria-labelledby="profile-card-heading"
              className="border-2 border-ink"
            >
              <div className="flex flex-col gap-4 border-b-2 border-ink p-4 sm:flex-row sm:items-start sm:p-5">
                <Avatar
                  src={profile.avatar_url}
                  name={profile.display_name}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <h2
                      id="profile-card-heading"
                      className="min-w-0 break-words font-headline text-[1.9rem] font-black leading-[1.05]"
                    >
                      {profile.display_name}
                    </h2>
                    {profile.is_verified ? (
                      <VerifiedSeal />
                    ) : (
                      <Stamp tone="faded" size="sm">
                        Verification pending
                      </Stamp>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                    <p className="break-all text-sm text-faded">
                      {profile.email ?? "No email on file"}
                    </p>
                    <p
                      className="inline-flex items-center gap-2 border-2 border-ink px-2.5 py-1"
                      aria-label={`Reputation: ${profile.reputation ?? 0}`}
                    >
                      <span className={FACT_LABEL}>Reputation</span>
                      <span className="font-headline text-lg font-black leading-none tabular-nums">
                        {profile.reputation ?? 0}
                      </span>
                    </p>
                  </div>
                  <p className="mt-3 max-w-[60ch] whitespace-pre-line break-words leading-relaxed text-ink/90">
                    {profile.bio?.trim()
                      ? profile.bio
                      : "No bio yet — add a line about yourself below."}
                  </p>
                </div>
              </div>

              <dl className="grid grid-cols-1 divide-y divide-ink/30 text-sm sm:grid-cols-3 sm:divide-x sm:divide-y-0">
                <div className="px-4 py-3 sm:px-5">
                  <dt className={FACT_LABEL}>Member since</dt>
                  <dd className="mt-0.5 font-bold">
                    {formatDate(profile.created_at)}
                  </dd>
                </div>
                <div className="px-4 py-3 sm:px-5">
                  <dt className={FACT_LABEL}>Posting</dt>
                  <dd className="mt-0.5 font-bold leading-snug">
                    {profile.is_verified
                      ? "Verified — can file events"
                      : "Pending verification"}
                  </dd>
                </div>
                <div className="px-4 py-3 sm:px-5">
                  <dt className={FACT_LABEL}>Reacted to</dt>
                  <dd className="mt-0.5 font-bold leading-snug">
                    {reactionsState.status === "ready"
                      ? pluralize(reactionsState.total, "notice")
                      : reactionsState.status === "loading"
                        ? "Loading…"
                        : "Unavailable"}
                  </dd>
                </div>
              </dl>
            </section>
          </>
        ) : null}

        {profile && profileState.status === "ready" ? (
          <ProfileForm
            key={profile.id}
            profile={profile}
            onSaved={handleProfileSaved}
          />
        ) : null}
      </div>

      <aside className="min-w-0 space-y-6">
        <section
          aria-labelledby="account-heading"
          className="border-2 border-ink p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="account-heading"
              className="font-headline text-xl font-extrabold leading-tight"
            >
              Your account
            </h2>
            <Stamp tone="ink" size="sm">
              Signed in
            </Stamp>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-faded">
            Refreshing reloads your profile and your reacted notices from the
            server.
          </p>
          {signOutError ? (
            <InlineAlert className="mt-3">{signOutError}</InlineAlert>
          ) : null}
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={refreshAll}
              disabled={refreshingAny}
              className={`${buttonClass("outline", { size: "sm" })} flex-1`}
            >
              {refreshingAny ? "Refreshing…" : "Refresh your desk"}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              disabled={signingOut}
              className={`${buttonClass("danger", { size: "sm" })} flex-1`}
            >
              {signingOut ? "Signing out…" : "Sign out"}
            </button>
          </div>
        </section>

        <GlobalMapSharingPreference />

        <section aria-labelledby="reacted-heading" className="min-w-0">
          <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink pb-3">
            <div className="min-w-0">
              <h2
                id="reacted-heading"
                className="font-headline text-2xl font-extrabold leading-tight"
              >
                Reacted notices
              </h2>
              <p className="mt-1 text-sm text-faded">
                {reactionsState.status === "ready"
                  ? `${pluralize(reactionsState.total, "notice")}${
                      reactionsState.loadedAt !== null
                        ? `, updated ${formatClock(reactionsState.loadedAt)}`
                        : ""
                    }.`
                  : "Notices you’ve stamped a reaction on."}
              </p>
            </div>
            {reactionsState.status === "ready" ? (
              <button
                type="button"
                onClick={refreshReactions}
                disabled={reactionsState.refreshing}
                className={buttonClass("outline", { size: "sm" })}
              >
                {reactionsState.refreshing ? "Refreshing…" : "Refresh"}
              </button>
            ) : null}
          </div>

          {reactionsState.status === "ready" && reactionsState.staleError ? (
            <div className="mt-4">
              <StaleNotice
                loadedAt={reactionsState.loadedAt}
                onRetry={refreshReactions}
                refreshing={reactionsState.refreshing}
                message="Couldn’t refresh your reacted notices."
              />
            </div>
          ) : null}

          {reactionsState.status === "loading" ? (
            <div
              role="status"
              aria-live="polite"
              className="mt-4 border-2 border-ink p-4"
            >
              <Stamp tone="ink" size="sm">
                Loading
              </Stamp>
              <SkeletonLines count={4} className="mt-3" />
              <span className="sr-only">Loading your reacted notices…</span>
            </div>
          ) : null}

          {reactionsState.status === "error" ? (
            <div className="mt-4 space-y-3">
              <ErrorPanel
                title="We couldn’t load your reactions."
                message={
                  reactionsState.error?.status === 401
                    ? "Your session has expired. Sign in again to see the notices you’ve reacted to."
                    : (reactionsState.error?.message ??
                      "Something went wrong while fetching your reacted notices.")
                }
                code={reactionsState.error?.code}
                onRetry={retryReactions}
              />
              {reactionsState.error?.status === 401 ? (
                <Link
                  href={signInPath("/profile")}
                  className={buttonClass("primary", { size: "sm" })}
                >
                  Sign in again
                </Link>
              ) : null}
            </div>
          ) : null}

          {reactionsState.status === "ready" &&
          reactionsState.items.length === 0 ? (
            <EmptyPanel
              className="mt-4"
              stamp="No stamps yet"
              title="You haven’t reacted to any notices yet."
            >
              <p>
                When something on the forum catches your eye, stamp a reaction
                on it and it will be filed here for easy reference.
              </p>
              <Link
                href="/forum"
                className={`${buttonClass("primary")} mt-2 inline-flex`}
              >
                Browse the forum
              </Link>
            </EmptyPanel>
          ) : null}

          {reactionsState.status === "ready" &&
          reactionsState.items.length > 0 ? (
            <>
              <ul className="mt-4 divide-y divide-ink/30 border-t-2 border-ink">
                {reactionsState.items.map((item) => (
                  <li key={item.id} className="py-4">
                    <p className="font-body text-[0.68rem] font-bold uppercase tracking-[0.16em] text-stamp">
                      {item.society}
                    </p>
                    <h3 className="mt-1 break-words font-headline text-lg font-bold leading-snug">
                      <Link
                        href={`/forum/${item.id}`}
                        className={LINK_UNDERLINE}
                      >
                        {item.event_name}
                      </Link>
                    </h3>
                    <p className="mt-1 line-clamp-2 break-words text-sm leading-relaxed text-ink/85">
                      {item.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-faded">
                      {item.my_reactions.length > 0 ? (
                        <span
                          className="inline-flex items-center gap-1"
                          aria-label={`You reacted with ${item.my_reactions.join(", ")}`}
                        >
                          {item.my_reactions.map((emoji) => (
                            <span
                              key={emoji}
                              aria-hidden="true"
                              className={REACTION_EMOJI}
                            >
                              {emoji}
                            </span>
                          ))}
                        </span>
                      ) : null}
                      <span>Reacted {formatDateTime(item.reacted_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{pluralize(item.reaction_count, "reaction")}</span>
                      <span aria-hidden="true">·</span>
                      <span>{pluralize(item.comment_count, "comment")}</span>
                    </div>
                  </li>
                ))}
              </ul>

              {reactionsRemaining > 0 ? (
                <div className="mt-2 flex flex-col items-stretch gap-2 pt-3">
                  {reactionsState.loadMoreError ? (
                    <p role="alert" className="text-sm font-bold text-stamp">
                      {reactionsState.loadMoreError.message}
                    </p>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleLoadMoreReactions}
                    disabled={reactionsState.loadingMore}
                    className={buttonClass("outline", { size: "sm" })}
                  >
                    {reactionsState.loadingMore
                      ? "Loading more…"
                      : `Load more (${reactionsRemaining} left)`}
                  </button>
                </div>
              ) : (
                <p className="mt-2 border-t border-ink/40 pt-3 text-sm italic text-faded">
                  That’s every notice you’ve reacted to.
                </p>
              )}
            </>
          ) : null}
        </section>
      </aside>
    </div>
  );
}

/** The user’s profile, settings and reacted notices. */
export function ProfileView() {
  const { user, loading } = useAuth();

  return (
    <div className={PAGE_PAD}>
      <header className="border-b-2 border-ink pb-6">
        <p className="font-body text-xs font-bold uppercase tracking-[0.2em] text-stamp">
          Profile
        </p>
        <h1 className="mt-2 max-w-[20ch] font-headline text-4xl font-black leading-[0.95] tracking-[-0.015em] text-balance sm:text-5xl">
          Your profile and settings.
        </h1>
        <p className="mt-4 max-w-[62ch] text-[1.05rem] leading-relaxed text-ink/90">
          Update how you appear on the forum, check your verification status
          and find the notices you’ve stamped a reaction on.
        </p>
      </header>

      <div className="mt-7">
        {loading ? (
          <LoadingPanel label="Checking your press pass…" lines={5} />
        ) : !user ? (
          <SignInNotice
            next="/profile"
            stamp="Press pass required"
            title="Sign in to view your profile"
            message="Your byline, verification status and reacted notices live behind your account. Sign in, or create an account if you’re new to the Chronicle."
          />
        ) : (
          <ProfileDesk key={user.id} userId={user.id} />
        )}
      </div>
    </div>
  );
}
