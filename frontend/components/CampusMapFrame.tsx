"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import {
  getCampusMapCounts,
  toApiError,
  type CampusMapTile,
} from "@/lib/api";

const MAP_COUNT_REFRESH_MS = 20_000;

export function CampusMapFrame({ expanded = false }: { expanded?: boolean }) {
  const { user, loading } = useAuth();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const readyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const sendCounts = useCallback((tiles: CampusMapTile[]) => {
    if (!readyRef.current) return;
    iframeRef.current?.contentWindow?.postMessage(
      { type: "campus-map:counts", tiles },
      window.location.origin,
    );
  }, []);

  useEffect(() => {
    let active = true;
    let refreshing = false;

    const refresh = async () => {
      if (loading) return;
      if (!user) {
        sendCounts([]);
        setError(null);
        return;
      }
      if (refreshing) return;
      refreshing = true;
      try {
        const tiles = await getCampusMapCounts();
        if (!active) return;
        sendCounts(tiles);
        setError(null);
      } catch (requestError) {
        if (!active) return;
        sendCounts([]);
        setError(toApiError(requestError).message);
      } finally {
        refreshing = false;
      }
    };

    const handleMessage = (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== iframeRef.current?.contentWindow ||
        event.data?.type !== "campus-map:ready"
      ) {
        return;
      }
      readyRef.current = true;
      void refresh();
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
    void refresh();
    const interval = window.setInterval(
      () => void refresh(),
      MAP_COUNT_REFRESH_MS,
    );

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("message", handleMessage);
      iframe?.removeEventListener("load", requestMapReady);
    };
  }, [loading, sendCounts, user]);

  return (
    <>
      <p className="mb-2 text-sm font-bold text-ink">
        Hover over or tap a highlighted 36 m block to see its anonymous count.
      </p>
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
      ) : !user && !loading ? (
        <p className="mt-2 text-sm text-faded">
          Sign in and opt in from your profile to contribute an approximate
          campus-map count.
        </p>
      ) : null}
    </>
  );
}
