"use client";

import { useRef, useState, type FormEvent } from "react";

import { InlineAlert } from "@/components/Feedback";
import { Stamp } from "@/components/Stamp";
import {
  deleteTopicMedia,
  toApiError,
  updateTopicMedia,
  uploadTopicMedia,
} from "@/lib/api";
import { FIELD_HINT, FIELD_LABEL, buttonClass } from "@/lib/styles";
import type { EventMedia, Topic } from "@/lib/types";

const MAX_MEDIA = 6;
const MAX_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

interface MediaManagerProps {
  topic: Topic;
  onTopicChange: (topic: Topic) => void;
  onUnauthorized: () => void;
}

/** Server validation messages for uploads can start with "file:"; make them read cleanly. */
function friendlyMediaError(message: string): string {
  const stripped = message.replace(/^file:\s*/i, "").trim();
  return stripped.length > 0 ? stripped : message;
}

function coverUrlFor(media: EventMedia[]): string | null {
  return media.find((item) => item.is_cover)?.url ?? null;
}

/** Organizer-only photo upload, cover selection and removal. */
export function MediaManager({
  topic,
  onTopicChange,
  onUnauthorized,
}: MediaManagerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [setAsCover, setSetAsCover] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const media = topic.media;
  const atLimit = media.length >= MAX_MEDIA;

  const reportError = (caught: unknown) => {
    const apiError = toApiError(caught);
    if (apiError.status === 401) {
      onUnauthorized();
      setError("Your session has expired. Sign in again to manage photos.");
      return;
    }
    setError(friendlyMediaError(apiError.message));
  };

  const handleFileChange = (nextFile: File | null) => {
    setError(null);
    setNotice(null);
    if (!nextFile) {
      setFile(null);
      return;
    }
    if (!ALLOWED_TYPES.includes(nextFile.type)) {
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setError("Choose a JPEG, PNG or WebP image.");
      return;
    }
    if (nextFile.size > MAX_BYTES) {
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setError("Photos must be 5 MB or smaller.");
      return;
    }
    setFile(nextFile);
  };

  const handleUpload = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);
    if (!file) {
      setError("Choose a photo to upload first.");
      return;
    }
    if (atLimit) {
      setError(`This notice already has ${MAX_MEDIA} photos. Remove one before adding another.`);
      return;
    }
    setBusy("upload");
    try {
      const uploaded = await uploadTopicMedia(topic.id, file, setAsCover);
      const nextMedia = setAsCover || uploaded.is_cover
        ? [
            ...media.map((item) => ({ ...item, is_cover: false })),
            { ...uploaded, is_cover: true },
          ]
        : [...media, uploaded];
      onTopicChange({
        ...topic,
        media: nextMedia,
        cover_image_url: coverUrlFor(nextMedia),
      });
      setFile(null);
      setSetAsCover(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
      setNotice("Photo added.");
    } catch (caught) {
      reportError(caught);
    } finally {
      setBusy(null);
    }
  };

  const handleMakeCover = async (item: EventMedia) => {
    if (busy || item.is_cover) return;
    setBusy(`cover:${item.id}`);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateTopicMedia(topic.id, item.id, true);
      const nextMedia = media.map((entry) =>
        entry.id === item.id
          ? updated
          : { ...entry, is_cover: false },
      );
      onTopicChange({
        ...topic,
        media: nextMedia,
        cover_image_url: coverUrlFor(nextMedia) ?? updated.url,
      });
      setNotice("Cover photo updated.");
    } catch (caught) {
      reportError(caught);
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async (item: EventMedia) => {
    if (busy) return;
    setBusy(`remove:${item.id}`);
    setError(null);
    setNotice(null);
    try {
      await deleteTopicMedia(topic.id, item.id);
      const nextMedia = media.filter((entry) => entry.id !== item.id);
      onTopicChange({
        ...topic,
        media: nextMedia,
        cover_image_url: coverUrlFor(nextMedia),
      });
      setNotice("Photo removed.");
    } catch (caught) {
      reportError(caught);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mt-5 border-t border-ink/40 pt-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-headline text-lg font-extrabold leading-tight">
          Photos
        </h3>
        <span className="text-xs tabular-nums text-faded">
          {media.length} / {MAX_MEDIA} used
        </span>
      </div>
      <p className={`${FIELD_HINT} mt-1`}>
        JPEG, PNG or WebP up to 5 MB. The cover photo appears on the notice and
        forum cards.
      </p>

      {media.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {media.map((item) => {
            const coverBusy = busy === `cover:${item.id}`;
            const removeBusy = busy === `remove:${item.id}`;
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-3 border border-ink/40 p-2"
              >
                {item.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    className="h-12 w-16 shrink-0 border border-ink object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-16 shrink-0 items-center justify-center border border-ink/40 bg-newsprint-dim text-[0.65rem] italic text-faded">
                    No preview
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  {item.is_cover ? (
                    <Stamp tone="red" size="sm">
                      Cover
                    </Stamp>
                  ) : (
                    <span className="text-sm text-faded">Gallery photo</span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {!item.is_cover ? (
                    <button
                      type="button"
                      onClick={() => handleMakeCover(item)}
                      disabled={busy !== null}
                      className={buttonClass("outline", { size: "sm" })}
                    >
                      {coverBusy ? "Setting…" : "Make cover"}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => handleRemove(item)}
                    disabled={busy !== null}
                    className={buttonClass("danger", { size: "sm" })}
                    aria-label={
                      item.is_cover
                        ? "Remove cover photo"
                        : "Remove gallery photo"
                    }
                  >
                    {removeBusy ? "Removing…" : "Remove"}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}

      {atLimit ? (
        <p className={`${FIELD_HINT} mt-3`}>
          This notice has the maximum of {MAX_MEDIA} photos. Remove one to add a
          different photo.
        </p>
      ) : (
        <form onSubmit={handleUpload} noValidate className="mt-3 space-y-3">
          <div>
            <label htmlFor="media-file" className={FIELD_LABEL}>
              Add a photo
            </label>
            <input
              ref={fileInputRef}
              id="media-file"
              name="file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy !== null}
              onChange={(event) =>
                handleFileChange(event.target.files?.[0] ?? null)
              }
              className="block min-h-11 w-full cursor-pointer border-2 border-ink bg-newsprint px-2 py-1.5 text-sm text-ink file:mr-3 file:min-h-9 file:cursor-pointer file:border-2 file:border-ink file:bg-ink file:px-3 file:font-body file:text-xs file:font-bold file:uppercase file:tracking-[0.08em] file:text-newsprint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stamp disabled:cursor-not-allowed disabled:opacity-55"
            />
            {file ? (
              <p className={`${FIELD_HINT} mt-0!`}>
                Selected: {file.name}
              </p>
            ) : null}
          </div>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={setAsCover}
              disabled={busy !== null}
              onChange={(event) => setSetAsCover(event.target.checked)}
              className="h-4 w-4 accent-stamp"
            />
            <span>Use as cover photo</span>
          </label>
          <div>
            <button
              type="submit"
              disabled={busy !== null || file === null}
              className={buttonClass("outline", { size: "sm" })}
            >
              {busy === "upload" ? "Uploading…" : "Upload photo"}
            </button>
          </div>
        </form>
      )}

      {notice ? (
        <p role="status" aria-live="polite" className="mt-2 text-sm font-bold text-ink">
          {notice}
        </p>
      ) : null}
      {error ? <InlineAlert className="mt-2">{error}</InlineAlert> : null}
    </div>
  );
}
