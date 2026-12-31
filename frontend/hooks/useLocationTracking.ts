"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  sendLocationHeartbeat, startLocationSession, stopLocationSession,
  type LocationSession,
} from "@/lib/api";

export type TrackingStatus = "idle" | "starting" | "active" | "stopping" | "error";
export type UploadStatus = "idle" | "sending" | "synced" | "retrying";

export interface BrowserLocation {
  latitude: number;
  longitude: number;
  accuracy_m: number;
  captured_at: string;
}

interface UseLocationTrackingResult {
  status: TrackingStatus;
  uploadStatus: UploadStatus;
  latestLocation: BrowserLocation | null;
  session: LocationSession | null;
  lastUploadAt: string | null;
  successfulUploads: number;
  failedUploads: number;
  error: string | null;
  start: (durationMinutes?: number) => Promise<void>;
  stop: () => Promise<void>;
}

export function useLocationTracking(): UseLocationTrackingResult {
  const [status, setStatus] = useState<TrackingStatus>("idle");
  const [uploadStatus, setUploadStatus] = useState<UploadStatus>("idle");
  const [latestLocation, setLatestLocation] = useState<BrowserLocation | null>(null);
  const [session, setSession] = useState<LocationSession | null>(null);
  const [lastUploadAt, setLastUploadAt] = useState<string | null>(null);
  const [successfulUploads, setSuccessfulUploads] = useState(0);
  const [failedUploads, setFailedUploads] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const sessionRef = useRef<LocationSession | null>(null);
  const latestLocationRef = useRef<BrowserLocation | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const refreshIntervalIdRef = useRef<number | null>(null);
  const uploadInFlightRef = useRef(false);
  const sessionTimeoutIdRef = useRef<number | null>(null);
  const lastAttemptAtRef = useRef(0);

  const uploadLatest = useCallback(async (location: BrowserLocation) => {
    const activeSession = sessionRef.current;
    if (!activeSession || uploadInFlightRef.current) return;
    const now = Date.now();
    if (now - lastAttemptAtRef.current < 10_000) return;

    uploadInFlightRef.current = true;
    lastAttemptAtRef.current = now;
    setUploadStatus("sending");
    try {
      await sendLocationHeartbeat({
        session_id: activeSession.id,
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy_m: location.accuracy_m,
        captured_at: location.captured_at,
      });
      setSuccessfulUploads((value) => value + 1);
      setLastUploadAt(new Date().toISOString());
      setUploadStatus("synced");
      setError(null);
    } catch (caught) {
      setFailedUploads((value) => value + 1);
      setUploadStatus("retrying");
      setError(caught instanceof Error ? caught.message : "Location upload failed.");
    } finally {
      uploadInFlightRef.current = false;
    }
  }, []);

  const onPosition = useCallback((position: GeolocationPosition) => {
    const next: BrowserLocation = {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracy_m: position.coords.accuracy,
      captured_at: new Date(position.timestamp).toISOString(),
    };
    latestLocationRef.current = next;
    setLatestLocation(next);
    setError(null);
    if (sessionRef.current) setStatus("active");
    void uploadLatest(next);
  }, [uploadLatest]);

  const clearBrowserTracking = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== "undefined") {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (refreshIntervalIdRef.current !== null) {
      window.clearInterval(refreshIntervalIdRef.current);
      refreshIntervalIdRef.current = null;
    }
    if (sessionTimeoutIdRef.current !== null) {
      window.clearTimeout(sessionTimeoutIdRef.current);
      sessionTimeoutIdRef.current = null;
    }
  }, []);

  const stop = useCallback(async () => {
    const activeSession = sessionRef.current;
    if (!activeSession) {
      clearBrowserTracking();
      setStatus("idle");
      setUploadStatus("idle");
      return;
    }
    setStatus("stopping");
    clearBrowserTracking();
    sessionRef.current = null;
    setSession(null);
    try {
      await stopLocationSession(activeSession.id);
      setStatus("idle");
      setUploadStatus("idle");
      setError(null);
    } catch (caught) {
      setStatus("error");
      setError(caught instanceof Error ? caught.message : "Could not stop location sharing.");
    }
  }, [clearBrowserTracking]);

  const onPositionError = useCallback((geoError: GeolocationPositionError) => {
    const messages: Record<number, string> = {
      1: "Location permission was denied. Enable it in your browser settings to share location.",
      2: "Your current location is unavailable. Move to an area with a better GPS signal and retry.",
      3: "The browser timed out while obtaining your location. Try again.",
    };
    setError(messages[geoError.code] ?? "The browser could not obtain your location.");

    // A denied permission is terminal. Temporary unavailability/timeouts are
    // recoverable: keep the session alive and let the periodic refresh retry.
    if (geoError.code !== 1) {
      if (sessionRef.current) setStatus("active");
      return;
    }

    setStatus("error");
    clearBrowserTracking();
    const activeSession = sessionRef.current;
    sessionRef.current = null;
    setSession(null);
    if (activeSession) void stopLocationSession(activeSession.id).catch(() => undefined);
  }, [clearBrowserTracking]);

  const start = useCallback(async (durationMinutes = 30) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setStatus("error");
      setError("This browser does not support geolocation.");
      return;
    }
    if (sessionRef.current) return;

    setStatus("starting");
    setError(null);
    setUploadStatus("idle");
    try {
      const nextSession = await startLocationSession(durationMinutes);
      sessionRef.current = nextSession;
      latestLocationRef.current = null;
      setLatestLocation(null);
      lastAttemptAtRef.current = 0;
      setSession(nextSession);
      const locationOptions: PositionOptions = {
        enableHighAccuracy: true,
        maximumAge: 5_000,
        timeout: 15_000,
      };
      watchIdRef.current = navigator.geolocation.watchPosition(
        onPosition,
        onPositionError,
        locationOptions,
      );

      // watchPosition is event-driven and may not emit while a student is
      // stationary. Request a fresh fix periodically to maintain the TTL.
      refreshIntervalIdRef.current = window.setInterval(() => {
        if (sessionRef.current) {
          navigator.geolocation.getCurrentPosition(
            onPosition,
            onPositionError,
            locationOptions,
          );
        }
      }, 25_000);

      const remainingMs = Math.max(0, Date.parse(nextSession.expires_at) - Date.now());
      sessionTimeoutIdRef.current = window.setTimeout(() => {
        void stop();
      }, remainingMs);
      setStatus("active");
    } catch (caught) {
      const createdSession = sessionRef.current;
      sessionRef.current = null;
      setSession(null);
      clearBrowserTracking();
      if (createdSession) {
        void stopLocationSession(createdSession.id).catch(() => undefined);
      }
      setStatus("error");
      setError(caught instanceof Error ? caught.message : "Could not start location sharing.");
    }
  }, [clearBrowserTracking, onPosition, onPositionError, stop]);

  useEffect(() => {
    return () => {
      clearBrowserTracking();
      const activeSession = sessionRef.current;
      sessionRef.current = null;
      if (activeSession) void stopLocationSession(activeSession.id).catch(() => undefined);
    };
  }, [clearBrowserTracking]);

  return {
    status, uploadStatus, latestLocation, session, lastUploadAt,
    successfulUploads, failedUploads, error, start, stop,
  };
}
