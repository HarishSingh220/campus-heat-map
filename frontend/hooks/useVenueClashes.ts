"use client";

import { useEffect, useState } from "react";

import { getVenueClashes, isAbortError } from "@/lib/api";
import type { VenueClash } from "@/lib/types";

const DEBOUNCE_MS = 450;

export interface UseVenueClashesInput {
  startsAt: string | null;
  endsAt: string | null;
  lat: number;
  lng: number;
  locationName: string;
  excludeId?: string | null;
  /** Set false when the surrounding form's timezone is not valid. */
  enabled?: boolean;
}

export interface VenueClashState {
  clashes: VenueClash[];
  loading: boolean;
}

interface StoredClashResult {
  key: string;
  clashes: VenueClash[];
  loading: boolean;
}

const EMPTY_RESULT: StoredClashResult = {
  key: "",
  clashes: [],
  loading: false,
};

/**
 * Debounced, non-blocking venue clash lookup for the create and edit forms.
 *
 * The query key is stored next to the result, so stale clashes disappear as
 * soon as the venue or time changes while the next check waits out the
 * debounce and aborts the previous request. Any failure (401, 422, network)
 * stays silent: the warning is a courtesy and never blocks a submission.
 */
export function useVenueClashes({
  startsAt,
  endsAt,
  lat,
  lng,
  locationName,
  excludeId = null,
  enabled = true,
}: UseVenueClashesInput): VenueClashState {
  const trimmedName = locationName.trim();
  const startMs = startsAt ? Date.parse(startsAt) : Number.NaN;
  const endMs = endsAt ? Date.parse(endsAt) : Number.NaN;
  const hasValidRange =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;
  const hasValidCoords =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180;
  const canCheck =
    enabled && trimmedName.length > 0 && hasValidRange && hasValidCoords;

  const key =
    canCheck && startsAt && endsAt
      ? [startsAt, endsAt, lat, lng, trimmedName, excludeId ?? ""].join("|")
      : "";

  const [result, setResult] = useState<StoredClashResult>(EMPTY_RESULT);

  useEffect(() => {
    if (!key || !startsAt || !endsAt) return;

    const queryStartsAt = startsAt;
    const queryEndsAt = endsAt;
    const queryName = trimmedName;
    const queryExcludeId = excludeId;
    let active = true;
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      if (!active) return;
      setResult({ key, clashes: [], loading: true });
      getVenueClashes(
        {
          starts_at: queryStartsAt,
          ends_at: queryEndsAt,
          lat,
          lng,
          location_name: queryName,
          ...(queryExcludeId ? { exclude_id: queryExcludeId } : {}),
        },
        controller.signal,
      ).then(
        (response) => {
          if (!active) return;
          setResult({
            key,
            clashes: Array.isArray(response.clashes) ? response.clashes : [],
            loading: false,
          });
        },
        (caught: unknown) => {
          if (!active || isAbortError(caught)) return;
          setResult({ key, clashes: [], loading: false });
        },
      );
    }, DEBOUNCE_MS);

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [excludeId, endsAt, key, lat, lng, startsAt, trimmedName]);

  if (!key || result.key !== key) {
    return { clashes: [], loading: false };
  }
  return { clashes: result.clashes, loading: result.loading };
}
