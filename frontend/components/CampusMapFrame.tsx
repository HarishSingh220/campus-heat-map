"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { VenueDispatchPanel } from "@/components/VenueDispatchPanel";
import {
  getCampusMapCounts,
  getTopic,
  getTopics,
  isAbortError,
  toApiError,
  type CampusMapTile,
} from "@/lib/api";
import {
  findCrowdTile,
  isInsideCampusBounds,
  isUuid,
  readEventIdFromLocation,
  replaceEventIdInLocation,
  toCampusEventPayloads,
  type CampusEventPayload,
} from "@/lib/campus-map";
import type { Topic } from "@/lib/types";

const MAP_COUNT_REFRESH_MS = 20_000;
const MAP_EVENTS_REFRESH_MS = 60_000;
const MAP_EVENTS_LIMIT = 50;

const EMPTY_TILES: CampusMapTile[] = [];
const EMPTY_TOPICS: Topic[] = [];

interface MapEventsState {
  userId: string;
  items: Topic[];
  status: "ready" | "error";
  error: string | null;
  errorStatus: number | null;
  stale: boolean;
}

interface TilesState {
  userId: string;
  tiles: CampusMapTile[];
}

export function CampusMapFrame({ expanded = false }: { expanded?: boolean }) {
  const { user, loading, clearSession } = useAuth();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const readyRef = useRef(false);

  const tilesRef = useRef<CampusMapTile[]>(EMPTY_TILES);
  const tilesOwnerRef = useRef<string | null>(null);
  const eventsPayloadRef = useRef<CampusEventPayload[]>([]);
  const eventsSignatureRef = useRef("");
  const eventsOwnerRef = useRef<string | null>(null);
  const eventsReadyRef = useRef(false);
  const selectedIdRef = useRef<string | null>(null);
  const focusedEventRef = useRef<string | null>(null);
  const pendingFallbackRef = useRef<Set<string>>(new Set());

  const [error, setError] = useState<string | null>(null);
  const [tilesState, setTilesState] = useState<TilesState | null>(null);
  const [eventsState, setEventsState] = useState<MapEventsState | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fallbackTopics, setFallbackTopics] = useState<Record<string, Topic>>(
    {},
  );
  const [missingIds, setMissingIds] = useState<Record<string, true>>({});

  const postToMap = useCallback((message: Record<string, unknown>) => {
    if (!readyRef.current) return;
    iframeRef.current?.contentWindow?.postMessage(
      message,
      window.location.origin,
    );
  }, []);

  const clearSelection = useCallback(() => {
    selectedIdRef.current = null;
    setSelectedId(null);
    replaceEventIdInLocation(null);
  }, []);

  // Deep link: read ?event=<uuid> after mount and follow back/forward moves.
  useEffect(() => {
    let active = true;
    const syncFromUrl = () => {
      const next = readEventIdFromLocation();
      if (next === selectedIdRef.current) return;
      selectedIdRef.current = next;
      setSelectedId(next);
    };
    Promise.resolve().then(() => {
      if (active) syncFromUrl();
    });
    window.addEventListener("popstate", syncFromUrl);
    return () => {
      active = false;
      window.removeEventListener("popstate", syncFromUrl);
    };
  }, []);

  // Focus or clear the map pin when the selection changes while ready.
  useEffect(() => {
    if (!readyRef.current) return;
    if (!selectedId) {
      if (focusedEventRef.current !== null) {
        focusedEventRef.current = null;
        postToMap({ type: "campus-map:focus-event", eventId: null });
      }
      return;
    }
    if (focusedEventRef.current === selectedId) return;
    postToMap({ type: "campus-map:focus-event", eventId: selectedId });
    focusedEventRef.current = selectedId;
  }, [postToMap, selectedId]);

  // Wire the iframe: counts every 20 s, event venue pins every 60 s and on ready.
  useEffect(() => {
    if (loading) return;
    let active = true;
    let refreshingCounts = false;
    let refreshingEvents = false;

    const refreshCounts = async () => {
      if (!active) return;
      if (!user) {
        tilesOwnerRef.current = null;
        tilesRef.current = EMPTY_TILES;
        setTilesState(null);
        setError(null);
        postToMap({ type: "campus-map:counts", tiles: [] });
        return;
      }
      if (refreshingCounts) return;
      refreshingCounts = true;
      if (tilesOwnerRef.current !== user.id) {
        tilesOwnerRef.current = user.id;
        tilesRef.current = EMPTY_TILES;
        postToMap({ type: "campus-map:counts", tiles: [] });
      }
      const requestUserId = user.id;
      try {
        const response = await getCampusMapCounts();
        if (!active) return;
        const tiles = Array.isArray(response) ? response : EMPTY_TILES;
        tilesRef.current = tiles;
        setTilesState({ userId: requestUserId, tiles });
        setError(null);
        postToMap({ type: "campus-map:counts", tiles });
      } catch (requestError) {
        if (!active) return;
        const apiError = toApiError(requestError);
        tilesRef.current = EMPTY_TILES;
        setTilesState(null);
        postToMap({ type: "campus-map:counts", tiles: [] });
        if (apiError.status === 401) {
          clearSession();
        } else {
          setError(apiError.message);
        }
      } finally {
        refreshingCounts = false;
      }
    };

    const refreshEvents = async () => {
      if (!active) return;
      if (!user) {
        eventsOwnerRef.current = null;
        eventsReadyRef.current = false;
        eventsPayloadRef.current = [];
        eventsSignatureRef.current = "";
        setEventsState(null);
        postToMap({ type: "campus-map:events", events: [] });
        return;
      }
      if (refreshingEvents) return;
      refreshingEvents = true;
      if (eventsOwnerRef.current !== user.id) {
        eventsOwnerRef.current = user.id;
        eventsReadyRef.current = false;
        eventsPayloadRef.current = [];
        eventsSignatureRef.current = "";
        postToMap({ type: "campus-map:events", events: [] });
      }
      const requestUserId = user.id;
      try {
        const response = await getTopics({
          view: "upcoming",
          limit: MAP_EVENTS_LIMIT,
        });
        if (!active) return;
        const items = Array.isArray(response.items) ? response.items : [];
        const payloads = toCampusEventPayloads(items);
        const signature = JSON.stringify(payloads);
        const changed = eventsSignatureRef.current !== signature;
        eventsReadyRef.current = true;
        eventsPayloadRef.current = payloads;
        eventsSignatureRef.current = signature;
        setEventsState({
          userId: requestUserId,
          items,
          status: "ready",
          error: null,
          errorStatus: null,
          stale: false,
        });
        if (changed) {
          postToMap({ type: "campus-map:events", events: payloads });
        }
        const focusedId = selectedIdRef.current;
        if (
          readyRef.current &&
          focusedId &&
          focusedEventRef.current !== focusedId
        ) {
          postToMap({ type: "campus-map:focus-event", eventId: focusedId });
          focusedEventRef.current = focusedId;
        }
      } catch (caught) {
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          eventsPayloadRef.current = [];
          eventsSignatureRef.current = "";
          setEventsState(null);
          postToMap({ type: "campus-map:events", events: [] });
          clearSession();
          return;
        }
        if (eventsReadyRef.current) {
          setEventsState((previous) =>
            previous && previous.userId === requestUserId
              ? {
                  ...previous,
                  stale: true,
                  error: apiError.message,
                  errorStatus: apiError.status,
                }
              : previous,
          );
        } else {
          eventsPayloadRef.current = [];
          eventsSignatureRef.current = "";
          postToMap({ type: "campus-map:events", events: [] });
          setEventsState({
            userId: requestUserId,
            items: [],
            status: "error",
            error: apiError.message,
            errorStatus: apiError.status,
            stale: false,
          });
        }
      } finally {
        refreshingEvents = false;
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== iframeRef.current?.contentWindow
      ) {
        return;
      }
      const data = event.data;
      if (data?.type === "campus-map:ready") {
        readyRef.current = true;
        postToMap({ type: "campus-map:counts", tiles: tilesRef.current });
        postToMap({
          type: "campus-map:events",
          events: eventsPayloadRef.current,
        });
        const focusedId = selectedIdRef.current;
        if (focusedId && focusedEventRef.current !== focusedId) {
          postToMap({ type: "campus-map:focus-event", eventId: focusedId });
          focusedEventRef.current = focusedId;
        }
        void refreshCounts();
        void refreshEvents();
        return;
      }
      if (data?.type === "campus-map:event-selected") {
        const eventId = data.eventId;
        if (typeof eventId !== "string" || !isUuid(eventId)) return;
        selectedIdRef.current = eventId;
        setSelectedId(eventId);
        replaceEventIdInLocation(eventId);
        if (readyRef.current) {
          postToMap({ type: "campus-map:focus-event", eventId });
        }
        focusedEventRef.current = eventId;
      }
    };

    const requestMapReady = () => {
      readyRef.current = false;
      iframeRef.current?.contentWindow?.postMessage(
        { type: "campus-map:request-ready" },
        window.location.origin,
      );
    };

    window.addEventListener("message", handleMessage);
    const iframe = iframeRef.current;
    iframe?.addEventListener("load", requestMapReady);
    requestMapReady();
    void refreshCounts();
    void refreshEvents();
    const countsInterval = window.setInterval(
      () => void refreshCounts(),
      MAP_COUNT_REFRESH_MS,
    );
    const eventsInterval = window.setInterval(
      () => void refreshEvents(),
      MAP_EVENTS_REFRESH_MS,
    );

    return () => {
      active = false;
      readyRef.current = false;
      window.clearInterval(countsInterval);
      window.clearInterval(eventsInterval);
      window.removeEventListener("message", handleMessage);
      iframe?.removeEventListener("load", requestMapReady);
    };
  }, [clearSession, loading, postToMap, user]);

  const signedIn = Boolean(user) && !loading;
  const currentEvents =
    user && eventsState?.userId === user.id ? eventsState : null;
  const upcomingTopics = signedIn && currentEvents ? currentEvents.items : EMPTY_TOPICS;
  const tiles = user && tilesState?.userId === user.id ? tilesState.tiles : EMPTY_TILES;
  const eventsSettled = Boolean(signedIn && currentEvents);
  const selectedInUpcoming = Boolean(
    selectedId && upcomingTopics.some((topic) => topic.id === selectedId),
  );

  // Deep links not in the upcoming list fall back to a single notice fetch.
  useEffect(() => {
    if (!user || !selectedId || !eventsSettled) return;
    if (selectedInUpcoming) return;
    if (fallbackTopics[selectedId] || missingIds[selectedId]) return;
    if (pendingFallbackRef.current.has(selectedId)) return;

    const controller = new AbortController();
    let active = true;
    const pending = pendingFallbackRef.current;
    pending.add(selectedId);
    getTopic(selectedId, controller.signal).then(
      (response) => {
        pending.delete(selectedId);
        if (!active) return;
        setFallbackTopics((previous) => ({
          ...previous,
          [response.topic.id]: response.topic,
        }));
      },
      (caught: unknown) => {
        pending.delete(selectedId);
        if (!active || isAbortError(caught)) return;
        const apiError = toApiError(caught);
        if (apiError.status === 401) {
          clearSession();
          return;
        }
        setMissingIds((previous) => ({ ...previous, [selectedId]: true }));
      },
    );

    return () => {
      active = false;
      pending.delete(selectedId);
      controller.abort();
    };
  }, [
    clearSession,
    eventsSettled,
    fallbackTopics,
    missingIds,
    selectedId,
    selectedInUpcoming,
    user,
  ]);

  const selectedTopic = selectedId
    ? (upcomingTopics.find((topic) => topic.id === selectedId) ??
      fallbackTopics[selectedId] ??
      null)
    : null;
  const selectedMissing = Boolean(
    selectedId && eventsSettled && !selectedTopic && missingIds[selectedId],
  );
  const selectedPending = Boolean(
    selectedId && signedIn && !selectedTopic && !missingIds[selectedId],
  );
  const selectedInBounds = selectedTopic
    ? isInsideCampusBounds(
        selectedTopic.location.lat,
        selectedTopic.location.lng,
      )
    : false;
  const selectedCrowdTile =
    selectedTopic && selectedInBounds
      ? findCrowdTile(
          tiles,
          selectedTopic.location.lat,
          selectedTopic.location.lng,
        )
      : null;

  let eventsNote: string | null = null;
  let eventsNoteIsError = false;
  if (signedIn) {
    if (!currentEvents) {
      eventsNote = "Loading upcoming venue pins…";
    } else if (currentEvents.status === "error") {
      eventsNoteIsError = true;
      eventsNote =
        currentEvents.errorStatus === 401 ||
        currentEvents.errorStatus === 403
          ? "Venue pins aren’t available for this account."
          : `Upcoming venue pins could not be loaded: ${currentEvents.error ?? "unknown error"}`;
    } else if (currentEvents.stale) {
      eventsNote = "Venue pins may be out of date.";
    } else if (currentEvents.items.length === 0) {
      eventsNote = "No upcoming events to pin right now.";
    }
  }

  return (
    <>
      <p className="mb-2 text-sm font-bold text-ink">
        Hover over or tap a highlighted 36 m block to see its anonymous crowd
        count. Upcoming event venues appear as newsprint pins you can tap for
        details.
      </p>
      {signedIn && selectedId ? (
        <VenueDispatchPanel
          topic={selectedTopic}
          pending={selectedPending}
          missing={selectedMissing}
          inBounds={selectedInBounds}
          crowdCount={
            selectedCrowdTile !== null ? selectedCrowdTile.count : null
          }
          onClear={clearSelection}
        />
      ) : null}
      <div className="overflow-hidden border-2 border-ink bg-newsprint-dim shadow-primary">
        <iframe
          ref={iframeRef}
          src="/nsut-3d-map/index.html"
          title="Interactive 3D map of the NSUT Dwarka campus"
          loading="eager"
          className={
            expanded
              ? "block h-[calc(100dvh-15rem)] min-h-[28rem] w-full bg-newsprint-dim"
              : "block h-[24rem] w-full bg-newsprint-dim sm:h-[30rem] lg:h-[34rem]"
          }
        />
      </div>
      {error ? (
        <p className="mt-2 text-sm text-stamp" role="alert">
          Live campus counts could not be loaded: {error}
        </p>
      ) : null}
      {eventsNote ? (
        <p
          className={
            eventsNoteIsError ? "mt-2 text-sm text-stamp" : "mt-2 text-sm text-faded"
          }
          role={eventsNoteIsError ? "alert" : "status"}
        >
          {eventsNote}
        </p>
      ) : null}
      {!user && !loading ? (
        <p className="mt-2 text-sm text-faded">
          Sign in to see upcoming event venue pins and to contribute an
          approximate campus-map count by opting in from your profile.
        </p>
      ) : null}
    </>
  );
}
