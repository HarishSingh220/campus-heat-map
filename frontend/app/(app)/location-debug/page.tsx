"use client";

import Link from "next/link";
import { useEffect } from "react";

import { useAuth } from "@/components/AuthProvider";
import { useLocationTracking } from "@/hooks/useLocationTracking";
import { buttonClass, PAGE_PAD } from "@/lib/styles";

function formatTime(value: string | null): string {
  if (!value) return "Not yet uploaded";
  return new Date(value).toLocaleTimeString();
}

export default function LocationDebugPage() {
  const { user, loading } = useAuth();
  const tracking = useLocationTracking();
  const { session: activeSession, stop } = tracking;

  useEffect(() => {
    if (!user && activeSession) void stop();
  }, [user, activeSession, stop]);

  if (loading) {
    return <main className={PAGE_PAD}><p className="text-sm text-faded">Checking your CampusOS session…</p></main>;
  }

  if (!user) {
    return (
      <main className={PAGE_PAD}>
        <h1 className="font-headline text-3xl font-black">Location tracking test</h1>
        <p className="mt-3">Sign in to test the authenticated location pipeline.</p>
        <Link className={buttonClass("primary", { size: "sm" })} href="/sign-in">Sign in</Link>
      </main>
    );
  }

  const isActive = tracking.status === "active" || tracking.status === "starting";

  return (
    <main className={PAGE_PAD}>
      <header className="border-b-2 border-ink pb-5">
        <p className="font-body text-xs font-bold uppercase tracking-[0.16em] text-stamp">Core 1 · Developer test</p>
        <h1 className="mt-2 font-headline text-4xl font-black">Location tracking</h1>
        <p className="mt-3 max-w-[70ch] leading-relaxed text-faded">
          Test the browser → Flask → Supabase location pipeline before the campus map is ready.
          Location sharing is opt-in and this test session expires automatically.
        </p>
      </header>

      <section className="mt-6 grid gap-4 md:grid-cols-2">
        <div className="border-2 border-ink p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-faded">Signed in as</p>
          <p className="mt-2 break-all font-bold">{user.email ?? user.id}</p>
          <p className="mt-4 text-xs font-bold uppercase tracking-widest text-faded">Tracking state</p>
          <p className="mt-1 text-lg font-bold">{tracking.status}</p>
          <p className="mt-1 text-sm text-faded">Upload state: {tracking.uploadStatus}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            {!isActive ? (
              <button type="button" className={buttonClass("primary")} disabled={tracking.status === "stopping"} onClick={() => void tracking.start(30)}>
                Start 30-minute session
              </button>
            ) : (
              <button type="button" className={buttonClass("outline")} onClick={() => void tracking.stop()}>
                Stop sharing
              </button>
            )}
          </div>
        </div>

        <div className="border-2 border-ink p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-faded">Latest browser position</p>
          {tracking.latestLocation ? (
            <dl className="mt-3 space-y-2">
              <div><dt className="text-xs text-faded">Latitude</dt><dd className="font-mono text-sm">{tracking.latestLocation.latitude.toFixed(6)}</dd></div>
              <div><dt className="text-xs text-faded">Longitude</dt><dd className="font-mono text-sm">{tracking.latestLocation.longitude.toFixed(6)}</dd></div>
              <div><dt className="text-xs text-faded">GPS accuracy</dt><dd className="font-mono text-sm">{Math.round(tracking.latestLocation.accuracy_m)} metres</dd></div>
              <div><dt className="text-xs text-faded">Captured at</dt><dd className="font-mono text-sm">{formatTime(tracking.latestLocation.captured_at)}</dd></div>
            </dl>
          ) : <p className="mt-3 text-sm text-faded">No position received yet.</p>}
        </div>
      </section>

      <section className="mt-4 grid gap-4 sm:grid-cols-3">
        <div className="border border-ink/40 p-4"><p className="text-xs uppercase tracking-widest text-faded">Successful uploads</p><p className="mt-1 font-headline text-3xl font-bold">{tracking.successfulUploads}</p></div>
        <div className="border border-ink/40 p-4"><p className="text-xs uppercase tracking-widest text-faded">Failed uploads</p><p className="mt-1 font-headline text-3xl font-bold">{tracking.failedUploads}</p></div>
        <div className="border border-ink/40 p-4"><p className="text-xs uppercase tracking-widest text-faded">Last server acknowledgement</p><p className="mt-1 text-sm font-bold">{formatTime(tracking.lastUploadAt)}</p></div>
      </section>

      {tracking.session ? <p className="mt-4 text-sm text-faded">Session expires at {new Date(tracking.session.expires_at).toLocaleString()}.</p> : null}
      {tracking.error ? <div className="mt-4 border-2 border-red-700 bg-red-50 p-4 text-sm text-red-900" role="alert">{tracking.error}</div> : null}

      <aside className="mt-6 border-l-4 border-stamp bg-newsprint-dim p-4 text-sm leading-relaxed">
        <strong>Privacy and browser limitation:</strong> precise location is sent only while you explicitly run this test session.
        The server stores the latest position, not a trail. A heartbeat expires after 90 seconds if updates stop.
        Browser geolocation requires HTTPS (except localhost) and permission; a web page cannot guarantee background
        location updates after it is suspended or closed.
      </aside>
    </main>
  );
}
