/**
 * Minimal typed surface of the Google Maps JavaScript API that the venue
 * picker uses. Kept deliberately small so the app doesn't need the full
 * @types/google.maps package.
 */

export interface GoogleLatLng {
  lat(): number;
  lng(): number;
}

export interface GoogleLatLngLiteral {
  lat: number;
  lng: number;
}

export interface GoogleMapsEventListener {
  remove(): void;
}

export interface GoogleMapMouseEvent {
  latLng?: GoogleLatLng | null;
}

export interface GoogleMap {
  addListener(
    eventName: string,
    handler: (event: GoogleMapMouseEvent) => void,
  ): GoogleMapsEventListener;
  panTo(latLng: GoogleLatLngLiteral): void;
  setCenter(latLng: GoogleLatLngLiteral): void;
  setZoom(zoom: number): void;
}

export interface GoogleMapOptions {
  center: GoogleLatLngLiteral;
  zoom: number;
  mapTypeControl?: boolean;
  streetViewControl?: boolean;
  fullscreenControl?: boolean;
  zoomControl?: boolean;
  clickableIcons?: boolean;
}

export interface GoogleMarker {
  addListener(
    eventName: string,
    handler: (event: GoogleMapMouseEvent) => void,
  ): GoogleMapsEventListener;
  getPosition(): GoogleLatLng | null;
  setPosition(latLng: GoogleLatLngLiteral): void;
  setMap(map: GoogleMap | null): void;
}

export interface GoogleMarkerOptions {
  map: GoogleMap;
  position: GoogleLatLngLiteral;
  draggable?: boolean;
  title?: string;
}

export interface GoogleGeocoderResult {
  formatted_address?: string;
  name?: string;
  place_id?: string;
}

export interface GoogleGeocoderRequest {
  location: GoogleLatLngLiteral;
}

export interface GoogleGeocoder {
  geocode(
    request: GoogleGeocoderRequest,
    callback: (
      results: GoogleGeocoderResult[] | null,
      status: string,
    ) => void,
  ): void;
}

export interface GooglePlaceGeometry {
  location?: GoogleLatLng;
}

export interface GooglePlaceResult {
  name?: string;
  formatted_address?: string;
  place_id?: string;
  geometry?: GooglePlaceGeometry;
}

export interface GoogleAutocomplete {
  addListener(
    eventName: string,
    handler: () => void,
  ): GoogleMapsEventListener;
  getPlace(): GooglePlaceResult;
}

export interface GoogleAutocompleteOptions {
  fields?: string[];
}

export interface GoogleMapsPlaces {
  Autocomplete: new (
    input: HTMLInputElement,
    options?: GoogleAutocompleteOptions,
  ) => GoogleAutocomplete;
}

export interface GoogleMapsEvent {
  clearInstanceListeners(instance: object): void;
}

export interface GoogleMapsApi {
  Map: new (
    element: HTMLElement,
    options: GoogleMapOptions,
  ) => GoogleMap;
  Marker: new (options: GoogleMarkerOptions) => GoogleMarker;
  Geocoder: new () => GoogleGeocoder;
  places?: GoogleMapsPlaces;
  event?: GoogleMapsEvent;
}

declare global {
  interface Window {
    google?: {
      maps?: GoogleMapsApi;
    };
  }
}

let loadPromise: Promise<GoogleMapsApi> | null = null;

export function getGoogleMapsApiKey(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "").trim();
}

/**
 * Load the Google Maps JS API on demand. Resolves with the maps namespace or
 * rejects if the script errors or takes too long, so the picker can fall back
 * to OpenStreetMap.
 */
export function loadGoogleMaps(apiKey: string): Promise<GoogleMapsApi> {
  if (typeof window === "undefined") {
    return Promise.reject(
      new Error("Google Maps can only load in the browser."),
    );
  }
  if (window.google?.maps) {
    return Promise.resolve(window.google.maps);
  }
  if (loadPromise) {
    return loadPromise;
  }

  loadPromise = new Promise<GoogleMapsApi>((resolve, reject) => {
    let settled = false;
    let timeoutId = 0;

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-google-maps-loader="true"]',
    );
    const script = existing ?? document.createElement("script");

    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleError);
      if (error) {
        if (!existing) script.remove();
        reject(error);
        return;
      }
      const maps = window.google?.maps;
      if (maps) {
        resolve(maps);
      } else {
        reject(new Error("Google Maps loaded without a maps namespace."));
      }
    };

    const handleLoad = () => finish();
    const handleError = () =>
      finish(new Error("Google Maps could not be loaded."));

    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);
    timeoutId = window.setTimeout(
      () => finish(new Error("Google Maps took too long to load.")),
      12000,
    );

    if (!existing) {
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
        apiKey,
      )}&libraries=places&v=weekly`;
      script.async = true;
      script.defer = true;
      script.dataset.googleMapsLoader = "true";
      document.head.appendChild(script);
    }
  }).catch((error: unknown) => {
    loadPromise = null;
    throw error;
  });

  return loadPromise;
}
