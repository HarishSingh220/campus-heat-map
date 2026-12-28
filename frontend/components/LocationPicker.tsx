"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import type {
  Map as MapLibreMap,
  Marker as MapLibreMarker,
  StyleSpecification,
} from "maplibre-gl";
import { useEffect, useId, useRef, useState } from "react";

import { InlineAlert, SkeletonLines } from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import { DEFAULT_CAMPUS, LIMITS } from "@/lib/constants";
import { formatCoordinates } from "@/lib/format";
import {
  getGoogleMapsApiKey,
  loadGoogleMaps,
  type GoogleAutocomplete,
  type GoogleMap,
  type GoogleMarker,
} from "@/lib/google-maps";
import {
  FIELD_ERROR,
  FIELD_HINT,
  FIELD_INPUT,
  FIELD_LABEL,
  MAP_FRAME,
} from "@/lib/styles";
import type { Location } from "@/lib/types";

interface NominatimResult {
  place_id?: number | string;
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
}

const OSM_STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: "raster",
      tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    },
  },
  layers: [
    {
      id: "osm-raster",
      type: "raster",
      source: "osm",
    },
  ],
};

function normalizePlaceId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || trimmed.length > LIMITS.placeId) return null;
  return trimmed;
}

type PickerMode = "loading" | "google" | "fallback";

interface LocationPickerProps {
  value: Location;
  onChange: (value: Location) => void;
  error?: string | null;
  id?: string;
}

/**
 * Controlled venue picker. Uses Google Maps when a key is configured and
 * falls back to MapLibre + OpenStreetMap otherwise (or if Google fails).
 * It never requests the browser's geolocation: the pin is for the venue,
 * not for the person posting.
 */
export function LocationPicker({
  value,
  onChange,
  error = null,
  id,
}: LocationPickerProps) {
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const venueInputId = `${baseId}-venue`;
  const searchInputId = `${baseId}-search`;
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const resultsId = `${baseId}-results`;

  const [mode, setMode] = useState<PickerMode>(() =>
    getGoogleMapsApiKey().length > 0 ? "loading" : "fallback",
  );
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const googleSearchRef = useRef<HTMLInputElement | null>(null);
  const googleMapRef = useRef<{ map: GoogleMap; marker: GoogleMarker } | null>(
    null,
  );
  const fallbackMapRef = useRef<{
    map: MapLibreMap;
    marker: MapLibreMarker;
  } | null>(null);
  const geocodeSeqRef = useRef(0);

  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  });

  // Fallback search state (OpenStreetMap / Nominatim)
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  // The display name of a picked search result sits in the search box; don't
  // fire another lookup for it until the reader edits the query again.
  const pickedQueryRef = useRef<string | null>(null);

  // 1. Load Google Maps if configured, falling back to OSM on any failure.
  useEffect(() => {
    if (mode !== "loading") return;
    const apiKey = getGoogleMapsApiKey();
    if (!apiKey) return;
    let active = true;
    loadGoogleMaps(apiKey).then(
      () => {
        if (active) setMode("google");
      },
      (caught: unknown) => {
        if (!active) return;
        setFallbackReason(
          caught instanceof Error
            ? caught.message
            : "Google Maps could not be loaded.",
        );
        setMode("fallback");
      },
    );
    return () => {
      active = false;
    };
  }, [mode]);

  // 2. Google Maps initialisation.
  useEffect(() => {
    if (mode !== "google") return;
    const container = mapContainerRef.current;
    const searchInput = googleSearchRef.current;
    const maps = window.google?.maps;
    if (!container || !maps) return;

    container.replaceChildren();
    const current = valueRef.current;
    const map = new maps.Map(container, {
      center: { lat: current.lat, lng: current.lng },
      zoom: 16,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      zoomControl: true,
      clickableIcons: false,
    });
    const marker = new maps.Marker({
      map,
      position: { lat: current.lat, lng: current.lng },
      draggable: true,
      title: "Event venue pin",
    });
    const geocoder = new maps.Geocoder();
    let disposed = false;

    const reverseGeocode = (lat: number, lng: number, previousName: string) => {
      const seq = ++geocodeSeqRef.current;
      geocoder.geocode({ location: { lat, lng } }, (geocodeResults, status) => {
        if (disposed || seq !== geocodeSeqRef.current) return;
        if (status !== "OK" || !geocodeResults || geocodeResults.length === 0) {
          return;
        }
        const first = geocodeResults[0];
        const resolvedName = (first.formatted_address ?? first.name ?? "")
          .trim()
          .slice(0, LIMITS.locationName);
        const placeId = normalizePlaceId(first.place_id);
        const latest = valueRef.current;
        const nameUntouched =
          latest.name.trim() === "" || latest.name === previousName;
        onChangeRef.current({
          ...latest,
          name: resolvedName.length > 0 && nameUntouched ? resolvedName : latest.name,
          place_id: placeId,
        });
      });
    };

    const movePinFromMap = (lat: number, lng: number) => {
      const previous = valueRef.current;
      const previousName = previous.name;
      marker.setPosition({ lat, lng });
      map.panTo({ lat, lng });
      onChangeRef.current({ ...previous, lat, lng, place_id: null });
      reverseGeocode(lat, lng, previousName);
    };

    const clickListener = map.addListener("click", (event) => {
      const latLng = event.latLng;
      if (!latLng) return;
      movePinFromMap(latLng.lat(), latLng.lng());
    });

    const dragListener = marker.addListener("dragend", () => {
      const position = marker.getPosition();
      if (!position) return;
      const previous = valueRef.current;
      const previousName = previous.name;
      const lat = position.lat();
      const lng = position.lng();
      onChangeRef.current({ ...previous, lat, lng, place_id: null });
      reverseGeocode(lat, lng, previousName);
    });

    let autocomplete: GoogleAutocomplete | null = null;
    let placeListener: { remove(): void } | null = null;
    if (searchInput && maps.places?.Autocomplete) {
      try {
        const ac = new maps.places.Autocomplete(searchInput, {
          fields: ["geometry", "name", "formatted_address", "place_id"],
        });
        autocomplete = ac;
        placeListener = ac.addListener("place_changed", () => {
          const place = ac.getPlace();
          const location = place.geometry?.location;
          if (!location) return;
          const lat = location.lat();
          const lng = location.lng();
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
          const name = (
            place.name ??
            place.formatted_address ??
            searchInput.value ??
            "Selected venue"
          )
            .trim()
            .slice(0, LIMITS.locationName);
          geocodeSeqRef.current += 1;
          marker.setPosition({ lat, lng });
          map.panTo({ lat, lng });
          map.setZoom(17);
          onChangeRef.current({
            name,
            lat,
            lng,
            place_id: normalizePlaceId(place.place_id),
          });
        });
      } catch {
        autocomplete = null;
      }
    }

    googleMapRef.current = { map, marker };

    return () => {
      disposed = true;
      geocodeSeqRef.current += 1;
      clickListener.remove();
      dragListener.remove();
      placeListener?.remove();
      try {
        if (autocomplete) {
          maps.event?.clearInstanceListeners(
            autocomplete as unknown as object,
          );
        }
      } catch {
        /* Google may already have torn down the widget. */
      }
      try {
        maps.event?.clearInstanceListeners(map as unknown as object);
      } catch {
        /* ignore */
      }
      marker.setMap(null);
      container.replaceChildren();
      document
        .querySelectorAll(".pac-container")
        .forEach((node) => node.remove());
      googleMapRef.current = null;
    };
  }, [mode]);

  // 3. Fallback map initialisation (MapLibre + OSM raster tiles).
  useEffect(() => {
    if (mode !== "fallback") return;
    const container = mapContainerRef.current;
    if (!container) return;

    let cancelled = false;
    let map: MapLibreMap | null = null;
    let marker: MapLibreMarker | null = null;

    const init = async () => {
      try {
        const maplibregl = await import("maplibre-gl");
        if (cancelled) return;

        const current = valueRef.current;
        map = new maplibregl.Map({
          container,
          style: OSM_STYLE,
          center: [current.lng, current.lat],
          zoom: 15.5,
          attributionControl: { compact: true },
        });
        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          "top-right",
        );

        marker = new maplibregl.Marker({
          color: "#8F2418",
          draggable: true,
        })
          .setLngLat([current.lng, current.lat])
          .addTo(map);

        map.on("click", (event) => {
          const previous = valueRef.current;
          const next = {
            ...previous,
            lat: event.lngLat.lat,
            lng: event.lngLat.lng,
            place_id: null,
          };
          marker?.setLngLat([next.lng, next.lat]);
          onChangeRef.current(next);
        });

        marker.on("dragend", () => {
          if (!marker) return;
          const lngLat = marker.getLngLat();
          onChangeRef.current({
            ...valueRef.current,
            lat: lngLat.lat,
            lng: lngLat.lng,
            place_id: null,
          });
        });

        fallbackMapRef.current = { map, marker };
      } catch {
        if (cancelled) return;
        setFallbackReason((previous) =>
          previous ??
          "The OpenStreetMap tiles could not be loaded. You can still type a venue name and search.",
        );
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (fallbackMapRef.current) {
        fallbackMapRef.current.map.remove();
        fallbackMapRef.current = null;
      } else if (map) {
        map.remove();
      }
      marker = null;
    };
  }, [mode]);

  // 4. Keep either map's pin in sync when the controlled value changes.
  useEffect(() => {
    if (mode === "google" && googleMapRef.current) {
      const position = { lat: value.lat, lng: value.lng };
      googleMapRef.current.marker.setPosition(position);
      googleMapRef.current.map.panTo(position);
      return;
    }
    if (mode === "fallback" && fallbackMapRef.current) {
      const position: [number, number] = [value.lng, value.lat];
      fallbackMapRef.current.marker.setLngLat(position);
      fallbackMapRef.current.map.panTo(position);
    }
  }, [mode, value.lat, value.lng]);

  // 5. Debounced Nominatim search for fallback mode.
  useEffect(() => {
    if (mode !== "fallback") return;
    if (pickedQueryRef.current === query) return;
    const q = query.trim();
    if (q.length < 3) return;

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      setSearchError(null);
      (async () => {
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`,
            {
              signal: controller.signal,
              headers: { Accept: "application/json" },
            },
          );
          if (!response.ok) {
            throw new Error(`Search responded with ${response.status}`);
          }
          const data: unknown = await response.json();
          if (controller.signal.aborted) return;
          const list = Array.isArray(data)
            ? (data as NominatimResult[])
            : [];
          setResults(list);
          setHasSearched(true);
          setSearching(false);
        } catch {
          if (controller.signal.aborted) return;
          setResults([]);
          setHasSearched(true);
          setSearchError(
            "Couldn’t search for places. Check your connection and try again.",
          );
          setSearching(false);
        }
      })();
    }, 600);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, mode]);

  const handleQueryChange = (next: string) => {
    pickedQueryRef.current = null;
    setQuery(next);
    setResults([]);
    setSearchError(null);
    setHasSearched(false);
    setSearching(next.trim().length >= 3);
  };

  const handleSelectResult = (result: NominatimResult) => {
    const lat = Number(result.lat);
    const lng = Number(result.lon);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      Math.abs(lat) > 90 ||
      Math.abs(lng) > 180
    ) {
      setSearchError("That search result didn’t include a usable pin.");
      return;
    }
    const firstPart = result.display_name.split(",")[0]?.trim() ?? "";
    const name = (result.name?.trim() || firstPart || "Selected venue").slice(
      0,
      LIMITS.locationName,
    );
    onChange({
      name,
      lat,
      lng,
      place_id: normalizePlaceId(
        result.place_id !== undefined && result.place_id !== null
          ? String(result.place_id)
          : null,
      ),
    });
    const pickedText = result.display_name || name;
    pickedQueryRef.current = pickedText;
    setQuery(pickedText);
    setResults([]);
    setHasSearched(false);
    setSearchError(null);
    setSearching(false);
  };

  const describedBy = [hintId, error ? errorId : null]
    .filter(Boolean)
    .join(" ");
  const isDefaultCentre =
    Math.abs(value.lat - DEFAULT_CAMPUS.lat) < 1e-7 &&
    Math.abs(value.lng - DEFAULT_CAMPUS.lng) < 1e-7;

  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={venueInputId} className={FIELD_LABEL}>
          Venue name <span className="font-normal text-faded">(required)</span>
        </label>
        <input
          id={venueInputId}
          type="text"
          value={value.name}
          onChange={(event) =>
            onChange({ ...value, name: event.target.value })
          }
          maxLength={LIMITS.locationName}
          placeholder="e.g. Wilkins Building, South Wing"
          autoComplete="off"
          required
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={FIELD_INPUT}
        />
        {error ? (
          <p id={errorId} className={FIELD_ERROR} role="alert">
            {error}
          </p>
        ) : null}
      </div>

      {mode === "fallback" ? (
        <div>
          <label htmlFor={searchInputId} className={FIELD_LABEL}>
            Search for a venue
          </label>
          <input
            id={searchInputId}
            type="search"
            value={query}
            onChange={(event) => handleQueryChange(event.target.value)}
            placeholder="Search OpenStreetMap for a hall, café or street…"
            autoComplete="off"
            aria-describedby={`${hintId}-search`}
            className={FIELD_INPUT}
          />
          <p id={`${hintId}-search`} className={FIELD_HINT}>
            Searches OpenStreetMap once you pause typing (at least 3
            characters). Picking a result moves the pin.
          </p>

          {searching ? (
            <p role="status" className={`${FIELD_HINT} mt-1 italic`}>
              Searching OpenStreetMap…
            </p>
          ) : null}

          {searchError ? (
            <InlineAlert className="mt-2">{searchError}</InlineAlert>
          ) : null}

          {hasSearched && !searching && !searchError && results.length === 0 ? (
            <p role="status" className={`${FIELD_HINT} mt-2`}>
              No places matched “{query.trim()}”. Try a landmark or street name,
              or click the map to pin the venue yourself.
            </p>
          ) : null}

          {results.length > 0 ? (
            <ul
              id={resultsId}
              aria-label="Search results"
              className="mt-2 divide-y divide-ink/40 border-2 border-ink"
            >
              {results.map((result, index) => {
                const title =
                  result.name?.trim() ||
                  result.display_name.split(",")[0]?.trim() ||
                  "Unnamed place";
                return (
                  <li key={`${result.place_id ?? result.lat}-${index}`}>
                    <button
                      type="button"
                      onClick={() => handleSelectResult(result)}
                      className="flex min-h-11 w-full flex-col items-start gap-0.5 px-3 py-2.5 text-left hover:bg-ink hover:text-newsprint focus-visible:bg-ink focus-visible:text-newsprint"
                    >
                      <span className="font-bold leading-snug">{title}</span>
                      <span className="line-clamp-2 text-sm leading-snug opacity-80">
                        {result.display_name}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div>
        {mode === "loading" ? (
          <div className={`${MAP_FRAME} flex items-center justify-center`}>
            <div className="flex flex-col items-center gap-2 px-4 text-center">
              <Stamp tone="ink" size="sm">
                Loading map
              </Stamp>
              <p className="text-sm italic text-faded">
                Fetching Google Maps…
              </p>
              <SkeletonLines count={2} className="w-40" />
            </div>
          </div>
        ) : (
          <>
            {mode === "google" ? (
              <div className="mb-3">
                <label htmlFor={searchInputId} className={FIELD_LABEL}>
                  Search for a venue
                </label>
                <input
                  ref={googleSearchRef}
                  id={searchInputId}
                  type="text"
                  placeholder="Search on Google Maps…"
                  autoComplete="off"
                  className={FIELD_INPUT}
                />
              </div>
            ) : null}
            <div
              ref={mapContainerRef}
              role="region"
              aria-label="Venue pin map"
              className={MAP_FRAME}
            />
          </>
        )}

        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border border-ink/50 px-3 py-2 text-sm">
          <span className="tabular-nums">
            <span className="font-bold">Pin:</span>{" "}
            {formatCoordinates(value.lat, value.lng)}
          </span>
          <span className="italic text-faded">
            {isDefaultCentre
              ? `Default centre: ${DEFAULT_CAMPUS.label}`
              : "Custom pin on the map"}
          </span>
        </div>

        <p id={hintId} className={`${FIELD_HINT} mt-2`}>
          Click or tap the map to drop the pin, then drag it to fine-tune the
          spot. This pins the venue — it never asks for your device location.
        </p>

        {mode === "fallback" ? (
          <p className="mt-3 border-l-4 border-faded bg-newsprint-dim px-3 py-2 text-sm leading-snug">
            <strong className="uppercase tracking-[0.08em]">
              OpenStreetMap fallback.
            </strong>{" "}
            {fallbackReason
              ? `Google Maps couldn’t load (${fallbackReason}). `
              : ""}
            Add{" "}
            <code translate="no" className="font-bold">
              NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
            </code>{" "}
            to enable Google Maps.
          </p>
        ) : null}

        {mode === "google" ? (
          <p className={`${FIELD_HINT} mt-2`}>
            Google Maps is active. Search for a venue, then click or drag the
            pin to fine-tune it. Search and map data © Google.
          </p>
        ) : null}
      </div>
    </div>
  );
}
