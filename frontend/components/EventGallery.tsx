"use client";

import { useState } from "react";

import type { EventMedia } from "@/lib/types";

interface EventGalleryProps {
  eventName: string;
  coverImageUrl: string | null;
  media: EventMedia[];
}

function GalleryThumb({
  item,
  eventName,
  index,
}: {
  item: EventMedia;
  eventName: string;
  index: number;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = item.url;
  const failed = !url || failedUrl === url;

  if (failed) {
    return (
      <div className="flex aspect-[4/3] items-center justify-center border-2 border-ink/40 border-dashed bg-newsprint-dim p-2 text-center text-xs italic text-faded">
        Photo unavailable
      </div>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="group block border-2 border-ink bg-newsprint-dim focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stamp"
    >
      {/* Signed storage URLs are external and rotate, so next/image can't be configured ahead of time. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={`${eventName} photo ${index + 1}`}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailedUrl(url)}
        className="aspect-[4/3] w-full object-cover transition-opacity duration-150 group-hover:opacity-90"
      />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}

/** Cover image and photo gallery for an event notice. */
export function EventGallery({
  eventName,
  coverImageUrl,
  media,
}: EventGalleryProps) {
  const galleryItems = media.filter(
    (item) => item.url !== null && item.url !== coverImageUrl,
  );
  const unavailableCount = media.filter((item) => item.url === null).length;

  if (!coverImageUrl && galleryItems.length === 0 && unavailableCount === 0) {
    return null;
  }

  return (
    <div className="mt-5 space-y-4">
      {coverImageUrl ? (
        <figure className="border-2 border-ink bg-newsprint-dim">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverImageUrl}
            alt={`${eventName} cover photo`}
            decoding="async"
            referrerPolicy="no-referrer"
            className="max-h-[26rem] w-full object-cover"
          />
          <figcaption className="border-t-2 border-ink px-3 py-1.5 font-body text-[0.68rem] font-bold uppercase tracking-[0.14em] text-faded">
            Cover photo
          </figcaption>
        </figure>
      ) : null}

      {galleryItems.length > 0 ? (
        <section aria-label={`${eventName} photo gallery`}>
          <p className="mb-2 font-body text-[0.68rem] font-bold uppercase tracking-[0.14em] text-faded">
            Photos ({galleryItems.length})
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {galleryItems.map((item, index) => (
              <GalleryThumb
                key={item.id}
                item={item}
                eventName={eventName}
                index={index}
              />
            ))}
          </div>
        </section>
      ) : null}

      {unavailableCount > 0 ? (
        <p className="text-sm italic text-faded">
          {unavailableCount === 1
            ? "1 photo couldn’t be loaded."
            : `${unavailableCount} photos couldn’t be loaded.`}
        </p>
      ) : null}
    </div>
  );
}
