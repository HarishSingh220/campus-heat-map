"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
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
} from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { authErrorMessage } from "@/lib/account";
import {
  createAdminSession,
  isAbortError,
  isApiError,
  listAdminUsers,
  toApiError,
  updateAdminUser,
  type ApiError,
} from "@/lib/api";
import { formatDate } from "@/lib/format";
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
  RULE_DOUBLE,
} from "@/lib/styles";
import type { AdminUser, UpdateAdminUserInput } from "@/lib/types";

import {
  AdminClaimsManager,
  AdminEventsManager,
  AdminSocietiesManager,
} from "./AdminDeskSections";

type DeskTab = "readers" | "societies" | "claims" | "events";

const DESK_TABS: { key: DeskTab; label: string }[] = [
  { key: "readers", label: "Readers" },
  { key: "societies", label: "Societies" },
  { key: "claims", label: "Claims" },
  { key: "events", label: "Events" },
];

const PAGE_LIMIT = 20;
const STORAGE_KEY = "cc.desk.session";
const MAX_DISPLAY_NAME = 80;
const MAX_AVATAR_URL = 500;
const MAX_BIO = 300;
const MAX_REPUTATION = 1_000_000;
const SESSION_EXPIRED_MESSAGE =
  "Your copy desk session expired. Enter the password again.";
const FORBIDDEN_MESSAGE = "This account doesn’t have copy desk access.";

const subscribeNoop = () => () => {};
const getHydratedSnapshot = () => true;
const getServerHydratedSnapshot = () => false;

interface StoredAdminSession {
  token: string;
  expiresAt: number;
}

function readStoredSession(): StoredAdminSession | null {
  try {
    if (typeof window === "undefined") return null;
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const record = parsed as Record<string, unknown>;
    if (typeof record.token !== "string" || record.token.length === 0) {
      return null;
    }
    if (
      typeof record.expiresAt !== "number" ||
      !Number.isFinite(record.expiresAt)
    ) {
      return null;
    }
    if (record.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return { token: record.token, expiresAt: record.expiresAt };
  } catch {
    return null;
  }
}

function writeStoredSession(session: StoredAdminSession): void {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage unavailable: the desk still works for this tab's lifetime.
  }
}

function clearStoredSession(): void {
  try {
    if (typeof window === "undefined") return;
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore blocked storage.
  }
}

function adminErrorMessage(error: ApiError): string {
  if (error.code === "invalid_admin_password") {
    return "That password doesn’t match. Try again.";
  }
  if (error.code === "admin_forbidden") {
    return FORBIDDEN_MESSAGE;
  }
  if (error.code === "admin_not_configured") {
    return "The copy desk isn’t configured on the server yet.";
  }
  if (
    error.code === "admin_session_expired" ||
    error.code === "admin_session_required"
  ) {
    return SESSION_EXPIRED_MESSAGE;
  }
  if (error.status === 429) {
    return "Too many attempts. Wait a minute and try again.";
  }
  return error.message || authErrorMessage(undefined);
}

function authLossMessage(error: ApiError): string {
  return error.code === "admin_forbidden"
    ? FORBIDDEN_MESSAGE
    : SESSION_EXPIRED_MESSAGE;
}

export function AdminPanelView() {
  const { user, loading } = useAuth();
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    getHydratedSnapshot,
    getServerHydratedSnapshot,
  );

  const [adminSession, setAdminSession] =
    useState<StoredAdminSession | null>(() => readStoredSession());

  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [listStatus, setListStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [listError, setListError] = useState<string | null>(null);
  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<DeskTab>("readers");

  const mountedRef = useRef(false);
  const requestSeq = useRef(0);

  // Clear the stored token when the desk really unmounts (not on React strict
  // mode's simulated remount).
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      window.setTimeout(() => {
        if (!mountedRef.current) clearStoredSession();
      }, 0);
    };
  }, []);

  const lock = useCallback((message: string | null = null) => {
    clearStoredSession();
    requestSeq.current += 1;
    setAdminSession(null);
    setUsers([]);
    setTotal(0);
    setListStatus("idle");
    setListError(null);
    setEditingId(null);
    setOffset(0);
    setQueryInput("");
    setAppliedQuery("");
    setNotice(null);
    setTab("readers");
    setUnlockError(message);
  }, []);

  // Signing out of the reader account locks the desk.
  useEffect(() => {
    if (loading || !hydrated || user || !adminSession) return;
    const timer = window.setTimeout(() => lock(null), 0);
    return () => window.clearTimeout(timer);
  }, [loading, hydrated, user, adminSession, lock]);

  // Auto-expire the desk session.
  useEffect(() => {
    if (!adminSession) return;
    const remaining = adminSession.expiresAt - Date.now();
    if (remaining <= 0) {
      const expiredTimer = window.setTimeout(
        () => lock(SESSION_EXPIRED_MESSAGE),
        0,
      );
      return () => window.clearTimeout(expiredTimer);
    }
    const timer = window.setTimeout(() => {
      lock(SESSION_EXPIRED_MESSAGE);
    }, remaining);
    return () => window.clearTimeout(timer);
  }, [adminSession, lock]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const loadUsers = useCallback(
    async (
      token: string,
      q: string,
      nextOffset: number,
      signal: AbortSignal,
    ) => {
      const seq = ++requestSeq.current;
      setListStatus("loading");
      setListError(null);
      try {
        const response = await listAdminUsers(
          token,
          { limit: PAGE_LIMIT, offset: nextOffset, q: q || undefined },
          signal,
        );
        if (seq !== requestSeq.current) return;
        setUsers(response.items);
        setTotal(response.total);
        setListStatus("ready");
      } catch (caught) {
        if (seq !== requestSeq.current || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401 || apiError.status === 403) {
          lock(authLossMessage(apiError));
          return;
        }
        setListError(apiError.message);
        setListStatus("error");
      }
    },
    [lock],
  );

  useEffect(() => {
    if (!adminSession || tab !== "readers") return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void loadUsers(
        adminSession.token,
        appliedQuery,
        offset,
        controller.signal,
      );
    }, 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [adminSession, tab, appliedQuery, offset, reloadNonce, loadUsers]);

  const handleUnlock = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (unlocking) return;
    if (!password) {
      setUnlockError("Enter the desk password.");
      return;
    }
    setUnlocking(true);
    setUnlockError(null);
    try {
      const session = await createAdminSession(password);
      const expiresAt = Date.parse(session.expires_at);
      if (
        !session.token ||
        Number.isNaN(expiresAt) ||
        expiresAt <= Date.now()
      ) {
        throw new Error("admin_session_invalid");
      }
      const stored: StoredAdminSession = { token: session.token, expiresAt };
      writeStoredSession(stored);
      setPassword("");
      setOffset(0);
      setQueryInput("");
      setAppliedQuery("");
      setNotice(null);
      setAdminSession(stored);
    } catch (caught) {
      if (isApiError(caught)) {
        setUnlockError(adminErrorMessage(caught));
      } else {
        setUnlockError("Could not open the copy desk. Try again.");
      }
    } finally {
      setUnlocking(false);
    }
  };

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextQuery = queryInput.trim();
    setEditingId(null);
    if (nextQuery === appliedQuery && offset === 0) {
      setReloadNonce((value) => value + 1);
      return;
    }
    setOffset(0);
    setAppliedQuery(nextQuery);
  };

  const handleClearSearch = () => {
    setQueryInput("");
    setEditingId(null);
    if (appliedQuery === "" && offset === 0) {
      setReloadNonce((value) => value + 1);
      return;
    }
    setOffset(0);
    setAppliedQuery("");
  };

  const handleSaved = (updated: AdminUser) => {
    setUsers((previous) =>
      previous.map((item) => (item.id === updated.id ? updated : item)),
    );
    setEditingId(null);
    setNotice(`Saved ${updated.display_name}.`);
  };

  const handleAuthLost = useCallback(
    (error: ApiError) => {
      lock(authLossMessage(error));
    },
    [lock],
  );

  const signedIn = !loading && user !== null;
  const deskOpen = signedIn && adminSession !== null;
  const pageStart = total === 0 ? 0 : offset + 1;
  const pageEnd = Math.min(offset + PAGE_LIMIT, total);
  const hasPrev = offset > 0;
  const hasNext = offset + PAGE_LIMIT < total;
  const firstLoad =
    (listStatus === "idle" || listStatus === "loading") && users.length === 0;
  const summaryText =
    total > 0 && users.length > 0
      ? `Showing ${pageStart}–${pageEnd} of ${total} ${
          total === 1 ? "reader" : "readers"
        }.`
      : listStatus === "error"
        ? "The ledger didn’t load."
        : listStatus === "ready"
          ? "No readers on file."
          : "Loading the ledger…";

  return (
    <div className={PAGE_PAD}>
      <div className="mx-auto max-w-6xl">
        <header className="max-w-3xl">
          <Stamp tone="ink" tilt="left">
            Internal desk
          </Stamp>
          <h1 className="mt-4 font-headline text-4xl font-black leading-[0.98] tracking-[-0.015em] text-balance sm:text-5xl">
            The copy desk
          </h1>
          <p className="mt-4 max-w-[52ch] font-headline text-xl italic leading-snug text-faded">
            Correct the record: readers, societies, claim decisions and the
            event ledger — all from one desk.
          </p>
          <div className={`${RULE_DOUBLE} my-6`} />
        </header>

        {loading || !hydrated ? (
          <LoadingPanel label="Checking the desk…" lines={3} />
        ) : !signedIn ? (
          <SignInNotice
            next="/"
            stamp="Staff only"
            title="Sign in to open the copy desk"
            message="This desk is limited to authorised editors. Sign in with Google or GitHub, then reopen this desk address and enter the password."
            showSignUp={false}
          />
        ) : !deskOpen ? (
          <section
            aria-labelledby="desk-unlock-heading"
            className="max-w-xl border-2 border-ink p-5 sm:p-6"
          >
            <h2
              id="desk-unlock-heading"
              className="font-headline text-2xl font-extrabold leading-tight"
            >
              Unlock the desk
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-faded">
              Signed in as{" "}
              <strong className="break-all font-bold text-ink">
                {user?.email ?? "your account"}
              </strong>
              . Enter the desk password to continue.
            </p>
            <form onSubmit={handleUnlock} className="mt-4 space-y-4" noValidate>
              {unlockError ? <InlineAlert>{unlockError}</InlineAlert> : null}
              <div>
                <label htmlFor="desk-password" className={FIELD_LABEL}>
                  Desk password
                </label>
                <input
                  id="desk-password"
                  name="desk-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={unlocking}
                  aria-invalid={unlockError ? true : undefined}
                  aria-describedby={
                    unlockError ? "desk-password-error" : undefined
                  }
                  className={FIELD_INPUT}
                  required
                />
                {unlockError ? (
                  <p id="desk-password-error" className={FIELD_ERROR}>
                    {unlockError}
                  </p>
                ) : null}
              </div>
              <button
                type="submit"
                disabled={unlocking}
                className={buttonClass("primary")}
              >
                {unlocking ? "Checking…" : "Unlock desk"}
              </button>
            </form>
          </section>
        ) : (
          <div className="space-y-6">
            <section
              aria-label="Desk session"
              className="flex flex-wrap items-center justify-between gap-3 border-2 border-ink p-4"
            >
              <div className="min-w-0">
                <p className={FACT_LABEL}>Signed in</p>
                <p className="break-all font-bold">
                  {user?.email ?? "Unknown account"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => lock(null)}
                className={buttonClass("outline", { size: "sm" })}
              >
                Lock desk
              </button>
            </section>

            {notice ? (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center gap-3 border-2 border-ink p-3"
              >
                <Stamp tone="red" size="sm" tilt="right">
                  Saved
                </Stamp>
                <p className="text-sm font-bold">{notice}</p>
              </div>
            ) : null}

            <nav
              aria-label="Copy desk sections"
              className="flex flex-wrap gap-2 border-b-2 border-ink"
            >
              {DESK_TABS.map((entry) => {
                const active = tab === entry.key;
                return (
                  <button
                    key={entry.key}
                    type="button"
                    onClick={() => {
                      setTab(entry.key);
                      setNotice(null);
                    }}
                    aria-current={active ? "page" : undefined}
                    className={`-mb-0.5 inline-flex min-h-11 items-center border-2 px-3 pb-2.5 pt-2 font-body text-sm font-bold transition-colors sm:px-4 sm:text-base ${
                      active
                        ? "border-ink border-b-newsprint bg-ink text-newsprint"
                        : "border-ink/40 border-b-transparent bg-transparent text-ink hover:border-ink hover:bg-newsprint-dim"
                    }`}
                  >
                    {entry.label}
                  </button>
                );
              })}
            </nav>

            {tab === "societies" && adminSession ? (
              <AdminSocietiesManager
                adminToken={adminSession.token}
                onAuthLost={handleAuthLost}
              />
            ) : null}

            {tab === "claims" && adminSession ? (
              <AdminClaimsManager
                adminToken={adminSession.token}
                onAuthLost={handleAuthLost}
              />
            ) : null}

            {tab === "events" && adminSession ? (
              <AdminEventsManager
                adminToken={adminSession.token}
                onAuthLost={handleAuthLost}
              />
            ) : null}

            {tab === "readers" ? (
            <section
              aria-labelledby="desk-readers-heading"
              className="space-y-4"
            >
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2
                    id="desk-readers-heading"
                    className="font-headline text-2xl font-extrabold leading-tight"
                  >
                    Readers
                  </h2>
                  <p className="mt-1 text-sm text-faded" aria-live="polite">
                    {summaryText}
                  </p>
                </div>
                <form
                  onSubmit={handleSearch}
                  role="search"
                  className="flex w-full max-w-xl flex-wrap items-end gap-2 sm:w-auto"
                >
                  <div className="min-w-0 flex-1 sm:w-64 sm:flex-none">
                    <label htmlFor="desk-search" className={FIELD_LABEL}>
                      Search readers
                    </label>
                    <input
                      id="desk-search"
                      type="search"
                      value={queryInput}
                      onChange={(event) => setQueryInput(event.target.value)}
                      maxLength={100}
                      placeholder="Name or email"
                      className={FIELD_INPUT}
                    />
                  </div>
                  <button type="submit" className={buttonClass("outline")}>
                    Search
                  </button>
                  {queryInput || appliedQuery ? (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className={buttonClass("outline")}
                    >
                      Clear
                    </button>
                  ) : null}
                </form>
              </div>

              {listError && users.length > 0 ? (
                <InlineAlert>
                  {listError}{" "}
                  <button
                    type="button"
                    onClick={() => setReloadNonce((value) => value + 1)}
                    className={`${LINK_UNDERLINE} font-bold`}
                  >
                    Try again
                  </button>
                </InlineAlert>
              ) : null}

              {firstLoad ? (
                <LoadingPanel label="Pulling the reader ledger…" lines={4} />
              ) : null}

              {listStatus === "error" && users.length === 0 ? (
                <ErrorPanel
                  title="The ledger didn’t load"
                  message={
                    listError ?? "Could not load readers. Try again."
                  }
                  onRetry={() => setReloadNonce((value) => value + 1)}
                />
              ) : null}

              {listStatus === "ready" && users.length === 0 ? (
                <EmptyPanel stamp="No match" title="No readers found">
                  <p className="mt-2 text-sm leading-relaxed text-faded">
                    {appliedQuery
                      ? `No one matches “${appliedQuery}”. Try a different name or email.`
                      : "There are no profiles to show yet."}
                  </p>
                </EmptyPanel>
              ) : null}

              {users.length > 0 ? (
                <>
                  {listStatus === "loading" ? (
                    <p
                      role="status"
                      aria-live="polite"
                      className="text-sm text-faded"
                    >
                      Updating the ledger…
                    </p>
                  ) : null}
                  <ul className="divide-y-2 divide-ink border-2 border-ink">
                    {users.map((item) => {
                      const editing = editingId === item.id;
                      return (
                        <li key={item.id} className="p-4 sm:p-5">
                          <div className="grid gap-3 md:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto] md:items-center md:gap-4">
                            <div className="flex min-w-0 items-center gap-3">
                              <Avatar
                                src={item.avatar_url}
                                name={item.display_name}
                                size="md"
                              />
                              <div className="min-w-0">
                                <p className="break-words font-headline text-lg font-bold leading-tight">
                                  {item.display_name}
                                </p>
                                <p className="break-all text-sm text-faded">
                                  {item.email ?? "No email on file"}
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                              <span className="inline-flex items-center gap-1.5">
                                <span className={FACT_LABEL}>Rep</span>
                                <span className="font-bold tabular-nums">
                                  {item.reputation ?? 0}
                                </span>
                              </span>
                              {item.is_verified ? (
                                <Stamp tone="red" size="sm">
                                  Verified
                                </Stamp>
                              ) : (
                                <Stamp tone="faded" size="sm">
                                  Unverified
                                </Stamp>
                              )}
                              <span className="text-faded">
                                Joined {formatDate(item.created_at)}
                              </span>
                            </div>
                            <div className="md:justify-self-end">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(editing ? null : item.id);
                                  setNotice(null);
                                }}
                                aria-expanded={editing}
                                aria-controls={`admin-editor-${item.id}`}
                                className={buttonClass("outline", {
                                  size: "sm",
                                })}
                              >
                                {editing ? "Close" : "Edit"}
                              </button>
                            </div>
                          </div>
                          {editing && adminSession ? (
                            <div
                              id={`admin-editor-${item.id}`}
                              className="mt-4 border-t-2 border-ink pt-4"
                            >
                              <AdminUserEditor
                                key={item.id}
                                user={item}
                                adminToken={adminSession.token}
                                onSaved={handleSaved}
                                onCancel={() => setEditingId(null)}
                                onAuthLost={handleAuthLost}
                              />
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : null}

              {total > PAGE_LIMIT ? (
                <nav
                  aria-label="Reader pages"
                  className="flex flex-wrap items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setOffset(Math.max(0, offset - PAGE_LIMIT));
                    }}
                    disabled={!hasPrev || listStatus === "loading"}
                    className={buttonClass("outline", { size: "sm" })}
                  >
                    Previous
                  </button>
                  <p className="text-sm text-faded" aria-live="polite">
                    Page {Math.floor(offset / PAGE_LIMIT) + 1} of{" "}
                    {Math.max(1, Math.ceil(total / PAGE_LIMIT))}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setOffset(offset + PAGE_LIMIT);
                    }}
                    disabled={!hasNext || listStatus === "loading"}
                    className={buttonClass("outline", { size: "sm" })}
                  >
                    Next
                  </button>
                </nav>
              ) : null}
            </section>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}

interface EditorFieldErrors {
  displayName?: string;
  avatarUrl?: string;
  bio?: string;
  reputation?: string;
}

interface AdminUserEditorProps {
  user: AdminUser;
  adminToken: string;
  onSaved: (user: AdminUser) => void;
  onCancel: () => void;
  onAuthLost: (error: ApiError) => void;
}

function AdminUserEditor({
  user,
  adminToken,
  onSaved,
  onCancel,
  onAuthLost,
}: AdminUserEditorProps) {
  const [displayName, setDisplayName] = useState(user.display_name);
  const [avatarUrl, setAvatarUrl] = useState(user.avatar_url ?? "");
  const [bio, setBio] = useState(user.bio ?? "");
  const [isVerified, setIsVerified] = useState(user.is_verified);
  const [reputation, setReputation] = useState(String(user.reputation ?? 0));
  const [errors, setErrors] = useState<EditorFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const fieldPrefix = `admin-user-${user.id}`;

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setFormError(null);

    const nextErrors: EditorFieldErrors = {};
    const nextName = displayName.trim();
    const nextAvatar = avatarUrl.trim();
    const nextBio = bio.trim();
    const nextReputation = reputation.trim();

    if (nextName.length < 1) {
      nextErrors.displayName = "Add a display name.";
    } else if (nextName.length > MAX_DISPLAY_NAME) {
      nextErrors.displayName =
        "Keep the display name to 80 characters or fewer.";
    }

    if (nextAvatar.length > 0) {
      if (nextAvatar.length > MAX_AVATAR_URL) {
        nextErrors.avatarUrl =
          "Keep the avatar URL to 500 characters or fewer.";
      } else if (/\s/.test(nextAvatar)) {
        nextErrors.avatarUrl = "Enter a URL without spaces.";
      } else {
        try {
          const parsed = new URL(nextAvatar);
          if (parsed.protocol !== "https:" || !parsed.hostname) {
            nextErrors.avatarUrl = "Use a full https:// image URL.";
          }
        } catch {
          nextErrors.avatarUrl = "Use a full https:// image URL.";
        }
      }
    }

    if (nextBio.length > MAX_BIO) {
      nextErrors.bio = "Keep the bio to 300 characters or fewer.";
    }

    if (!/^\d{1,7}$/.test(nextReputation)) {
      nextErrors.reputation = "Enter a whole number from 0 to 1,000,000.";
    } else if (Number(nextReputation) > MAX_REPUTATION) {
      nextErrors.reputation = "Enter a whole number from 0 to 1,000,000.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }
    setErrors({});

    const nextAvatarValue = nextAvatar.length > 0 ? nextAvatar : null;
    const nextBioValue = nextBio.length > 0 ? nextBio : null;
    const nextReputationValue = Number(nextReputation);

    const patch: UpdateAdminUserInput = {};
    if (nextName !== user.display_name) patch.display_name = nextName;
    if (nextAvatarValue !== (user.avatar_url ?? null)) {
      patch.avatar_url = nextAvatarValue;
    }
    if (nextBioValue !== (user.bio ?? null)) patch.bio = nextBioValue;
    if (isVerified !== user.is_verified) patch.is_verified = isVerified;
    if (nextReputationValue !== user.reputation) {
      patch.reputation = nextReputationValue;
    }

    if (Object.keys(patch).length === 0) {
      setFormError("No changes to save yet.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateAdminUser(adminToken, user.id, patch);
      onSaved(updated);
    } catch (caught) {
      const apiError = toApiError(caught);
      if (apiError.status === 401 || apiError.status === 403) {
        onAuthLost(apiError);
        return;
      }
      setFormError(
        apiError.message || "Could not save those changes. Try again.",
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-4"
      noValidate
      aria-label={`Edit ${user.display_name}`}
    >
      {formError ? <InlineAlert>{formError}</InlineAlert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`${fieldPrefix}-name`} className={FIELD_LABEL}>
            Display name
          </label>
          <input
            id={`${fieldPrefix}-name`}
            type="text"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={MAX_DISPLAY_NAME}
            disabled={saving}
            aria-invalid={errors.displayName ? true : undefined}
            aria-describedby={
              errors.displayName ? `${fieldPrefix}-name-error` : undefined
            }
            className={FIELD_INPUT}
            required
          />
          {errors.displayName ? (
            <p id={`${fieldPrefix}-name-error`} className={FIELD_ERROR}>
              {errors.displayName}
            </p>
          ) : null}
        </div>
        <div>
          <label htmlFor={`${fieldPrefix}-avatar`} className={FIELD_LABEL}>
            Avatar URL
          </label>
          <input
            id={`${fieldPrefix}-avatar`}
            type="url"
            inputMode="url"
            value={avatarUrl}
            onChange={(event) => setAvatarUrl(event.target.value)}
            maxLength={MAX_AVATAR_URL}
            placeholder="https://…"
            disabled={saving}
            aria-invalid={errors.avatarUrl ? true : undefined}
            aria-describedby={
              errors.avatarUrl
                ? `${fieldPrefix}-avatar-error`
                : `${fieldPrefix}-avatar-hint`
            }
            className={FIELD_INPUT}
          />
          {errors.avatarUrl ? (
            <p id={`${fieldPrefix}-avatar-error`} className={FIELD_ERROR}>
              {errors.avatarUrl}
            </p>
          ) : (
            <p id={`${fieldPrefix}-avatar-hint`} className={FIELD_HINT}>
              Optional. Must be a full https:// image URL.
            </p>
          )}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${fieldPrefix}-bio`} className={FIELD_LABEL}>
            Bio
          </label>
          <textarea
            id={`${fieldPrefix}-bio`}
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={MAX_BIO}
            rows={3}
            disabled={saving}
            aria-invalid={errors.bio ? true : undefined}
            aria-describedby={
              errors.bio
                ? `${fieldPrefix}-bio-error`
                : `${fieldPrefix}-bio-hint`
            }
            className={FIELD_TEXTAREA}
          />
          {errors.bio ? (
            <p id={`${fieldPrefix}-bio-error`} className={FIELD_ERROR}>
              {errors.bio}
            </p>
          ) : (
            <p id={`${fieldPrefix}-bio-hint`} className={FIELD_HINT}>
              {bio.trim().length}/300 characters.
            </p>
          )}
        </div>
        <div>
          <label
            htmlFor={`${fieldPrefix}-reputation`}
            className={FIELD_LABEL}
          >
            Reputation
          </label>
          <input
            id={`${fieldPrefix}-reputation`}
            type="number"
            inputMode="numeric"
            min={0}
            max={MAX_REPUTATION}
            step={1}
            value={reputation}
            onChange={(event) => setReputation(event.target.value)}
            disabled={saving}
            aria-invalid={errors.reputation ? true : undefined}
            aria-describedby={
              errors.reputation
                ? `${fieldPrefix}-reputation-error`
                : `${fieldPrefix}-reputation-hint`
            }
            className={FIELD_INPUT}
          />
          {errors.reputation ? (
            <p id={`${fieldPrefix}-reputation-error`} className={FIELD_ERROR}>
              {errors.reputation}
            </p>
          ) : (
            <p id={`${fieldPrefix}-reputation-hint`} className={FIELD_HINT}>
              Whole number from 0 to 1,000,000.
            </p>
          )}
        </div>
        <div className="flex items-end">
          <label
            htmlFor={`${fieldPrefix}-verified`}
            className="inline-flex min-h-11 cursor-pointer items-center gap-3 font-body font-bold text-ink"
          >
            <input
              id={`${fieldPrefix}-verified`}
              type="checkbox"
              checked={isVerified}
              onChange={(event) => setIsVerified(event.target.checked)}
              disabled={saving}
              className="h-5 w-5 accent-stamp"
            />
            <span>Verified contributor</span>
          </label>
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={saving}
          className={buttonClass("primary")}
        >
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
