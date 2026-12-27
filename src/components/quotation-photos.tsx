"use client";

import { Camera, ImagePlus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { CameraDialog } from "@/components/photo-upload";
import { Button } from "@/components/ui";
import { api, upload } from "@/lib/api";
import type { Quotation, QuotationPhoto } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

const MOST = 10;
const LONGEST_SIDE = 1600;

/** A phone's photo is far bigger than needed: it is made smaller here, so it goes up quickly and
 * is never refused for its size. */
async function shrink(file: File): Promise<File> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(picture, 0, 0, canvas.width, canvas.height);
  picture.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error("no picture");
  return new File([blob], "photo.jpg", { type: "image/jpeg" });
}

/** The reference photos of a quotation being written. Nothing is sent before the quotation itself
 * is saved: `apply` then adds the new ones and takes the removed ones away. */
export function useQuotationPhotos(initial: QuotationPhoto[]) {
  const [kept, setKept] = useState(initial);
  const [added, setAdded] = useState<File[]>([]);
  const removed = useRef<number[]>([]);
  const waiting = useRef<File[]>([]);
  const change = (files: File[]) => {
    waiting.current = files;
    setAdded(files);
  };
  const apply = async (quotation: number) => {
    while (removed.current.length) {
      await api.delete(`/sales/quotations/${quotation}/photos/${removed.current[0]}`);
      removed.current = removed.current.slice(1);
    }
    // One by one, each dropped from the list once it is saved: pressing Save again after a
    // failure sends only the rest.
    while (waiting.current.length) {
      const saved = await upload<Quotation>(`/sales/quotations/${quotation}/photos`, { image: waiting.current[0] });
      setKept(saved.photos ?? []);
      change(waiting.current.slice(1));
    }
  };
  return {
    kept,
    added,
    count: kept.length + added.length,
    add: (files: File[]) => change([...waiting.current, ...files].slice(0, MOST - kept.length)),
    drop: (file: File) => change(waiting.current.filter((item) => item !== file)),
    remove: (id: number) => {
      removed.current = [...removed.current, id];
      setKept((current) => current.filter((photo) => photo.id !== id));
    },
    apply,
  };
}

function Tile({ url, onRemove }: { url: string; onRemove?: () => void }) {
  const { t } = useWorkspace();
  return (
    <span className="relative inline-block">
      <a href={url} target="_blank" rel="noopener" title={t("Open the photo")}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a local preview or a signed S3 link */}
        <img src={url} alt={t("Reference photo")} className="size-24 rounded-xl border border-line bg-surface object-cover" />
      </a>
      {onRemove ? (
        <button type="button" aria-label={t("Remove photo")} onClick={onRemove} className="absolute -end-2 -top-2 flex size-7 items-center justify-center rounded-full border border-line-strong bg-surface text-ink shadow-sm hover:bg-danger-soft hover:text-danger">
          <X aria-hidden className="size-4" />
        </button>
      ) : null}
    </span>
  );
}

function NewTile({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <Tile url={url} onRemove={onRemove} />;
}

const FRAME = "flex flex-col gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3";

/** In the quotation form: photos for the engineer's own reference. */
export function QuotationPhotosField({ photos }: { photos: ReturnType<typeof useQuotationPhotos> }) {
  const { t } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const cameraPossible = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  const full = photos.count >= MOST;
  const take = async (files: File[]) => {
    setProblem("");
    setBusy(true);
    const ready: File[] = [];
    for (const file of files) {
      try {
        ready.push(await shrink(file));
      } catch {
        setProblem("This file can't be opened as a photo. Use a PNG, JPEG or WebP image.");
      }
    }
    if (ready.length) photos.add(ready);
    setBusy(false);
  };
  return (
    <section className={FRAME}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold">{t("Reference photos")}</h3>
          <p className="text-sm text-ink-soft">{t("Only for your own reference. They are not printed and change nothing on the quotation.")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden" aria-label={t("Upload photo")} onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (files.length) take(files); }} />
          <Button variant="secondary" pending={busy} disabled={full} onClick={() => input.current?.click()}><ImagePlus aria-hidden className="size-4" />{t("Upload photo")}</Button>
          {cameraPossible ? <Button variant="secondary" disabled={full || busy} onClick={() => setCamera(true)}><Camera aria-hidden className="size-4" />{t("Take a photo")}</Button> : null}
        </div>
      </div>
      {photos.count ? (
        <div className="flex flex-wrap gap-4 pt-1">
          {photos.kept.map((photo) => <Tile key={photo.id} url={photo.url} onRemove={() => photos.remove(photo.id)} />)}
          {photos.added.map((file, index) => <NewTile key={`${index}-${file.size}-${file.lastModified}`} file={file} onRemove={() => photos.drop(file)} />)}
        </div>
      ) : null}
      {problem ? <p className="text-sm text-danger">{t(problem)}</p> : null}
      {camera ? <CameraDialog onClose={() => setCamera(false)} onCapture={(file) => { setCamera(false); take([file]); }} /> : null}
    </section>
  );
}

/** On an open quotation: its reference photos, if there are any. */
export function QuotationPhotosView({ photos }: { photos?: QuotationPhoto[] }) {
  const { t } = useWorkspace();
  if (!photos?.length) return null;
  return (
    <section className={FRAME}>
      <h3 className="text-[15px] font-semibold">{t("Reference photos")} <span className="text-sm font-normal text-ink-soft">· {t("not printed")}</span></h3>
      <div className="flex flex-wrap gap-4">{photos.map((photo) => <Tile key={photo.id} url={photo.url} />)}</div>
    </section>
  );
}
