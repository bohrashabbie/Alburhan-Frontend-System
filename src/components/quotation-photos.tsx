"use client";

import { Camera, FileText, ImagePlus, X } from "lucide-react";
import { Children, type ReactNode, useEffect, useMemo, useRef, useState } from "react";

import { CameraDialog, shrink } from "@/components/photo-upload";
import { ChoosePdf } from "@/components/product-datasheet";
import { Button } from "@/components/ui";
import { api, upload } from "@/lib/api";
import type { Quotation, QuotationPhoto } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export const MOST = 10;
export const isPdf = (file: File) => file.name.toLowerCase().endsWith(".pdf");

/** The reference photos and PDFs of a quotation being written. Nothing is sent before the quotation itself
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
      const saved = await upload<Quotation>(`/sales/quotations/${quotation}/photos`, isPdf(waiting.current[0]) ? { file: waiting.current[0] } : { image: waiting.current[0] });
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

export function Tile({ url, pdf, onRemove }: { url: string; /** The file name of a PDF. */ pdf?: string; onRemove?: () => void }) {
  const { t } = useWorkspace();
  return (
    <span className="relative inline-block">
      <a href={url} target="_blank" rel="noopener" title={pdf || t("Open the photo")}>
        {pdf ? (
          <span className="flex size-24 flex-col items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-2 hover:border-accent">
            <FileText aria-hidden className="size-8 shrink-0 text-link" />
            <span className="line-clamp-2 w-full text-center text-xs leading-tight font-medium break-words">{pdf}</span>
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a local preview or a signed S3 link
          <img src={url} alt={t("Reference photo")} className="size-24 rounded-xl border border-line bg-surface object-cover" />
        )}
      </a>
      {onRemove ? (
        <button type="button" aria-label={pdf ? `${t("Remove PDF")} ${pdf}` : t("Remove photo")} onClick={onRemove} className="absolute -end-2 -top-2 flex size-7 items-center justify-center rounded-full border border-line-strong bg-surface text-ink shadow-sm hover:bg-danger-soft hover:text-danger">
          <X aria-hidden className="size-4" />
        </button>
      ) : null}
    </span>
  );
}

export function NewTile({ file, onRemove }: { file: File; onRemove: () => void }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <Tile url={url} pdf={isPdf(file) ? file.name : undefined} onRemove={onRemove} />;
}

const FRAME = "flex flex-col gap-3 rounded-xl border border-line bg-surface-muted/40 px-4 py-3";

/** A box of photos and PDFs with the buttons to add more. */
export function FilesPanel({ title, hint, full, busy = false, problem: given, onAdd, children }: { title: string; hint: string; full: boolean; busy?: boolean; problem?: string; onAdd: (files: File[]) => void; children: ReactNode }) {
  const { t } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const [camera, setCamera] = useState(false);
  const [refused, setRefused] = useState("");
  const [preparing, setPreparing] = useState(false);
  const cameraPossible = typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);
  const working = busy || preparing;
  const problem = refused || given;
  const take = async (files: File[]) => {
    setRefused("");
    setPreparing(true);
    const ready: File[] = [];
    for (const file of files) {
      try {
        ready.push(await shrink(file));
      } catch {
        setRefused("This file can't be opened as a photo. Use a PNG, JPEG or WebP image.");
      }
    }
    if (ready.length) onAdd(ready);
    setPreparing(false);
  };
  return (
    <section className={FRAME}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[15px] font-semibold">{t(title)}</h3>
          <p className="text-sm text-ink-soft">{t(hint)}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" multiple className="hidden" aria-label={t("Upload photo")} onChange={(event) => { const files = [...(event.target.files ?? [])]; event.target.value = ""; if (files.length) take(files); }} />
          <Button variant="secondary" pending={working} disabled={full} onClick={() => input.current?.click()}><ImagePlus aria-hidden className="size-4" />{t("Upload photo")}</Button>
          {cameraPossible ? <Button variant="secondary" disabled={full || working} onClick={() => setCamera(true)}><Camera aria-hidden className="size-4" />{t("Take a photo")}</Button> : null}
          <ChoosePdf label="Upload PDF" name="Reference PDF" disabled={full || working} onChoose={(file) => { setRefused(""); onAdd([file]); }} />
        </div>
      </div>
      {Children.count(children) ? <div className="flex flex-wrap gap-4 pt-1">{children}</div> : null}
      {problem ? <p className="text-sm text-danger">{t(problem)}</p> : null}
      {camera ? <CameraDialog onClose={() => setCamera(false)} onCapture={(file) => { setCamera(false); take([file]); }} /> : null}
    </section>
  );
}

/** The files alone, for someone who may only look; nothing when there are none. */
export function FilesView({ title, photos }: { title: string; photos?: QuotationPhoto[] }) {
  const { t } = useWorkspace();
  if (!photos?.length) return null;
  return (
    <section className={FRAME}>
      <h3 className="text-[15px] font-semibold">{t(title)} <span className="text-sm font-normal text-ink-soft">· {t("not printed")}</span></h3>
      <div className="flex flex-wrap gap-4">{photos.map((photo) => <Tile key={photo.id} url={photo.url} pdf={photo.pdf_name} />)}</div>
    </section>
  );
}

const TITLE = "Reference photos and PDFs";

/** In the quotation form: photos and PDFs for the writer's own reference. */
export function QuotationPhotosField({ photos }: { photos: ReturnType<typeof useQuotationPhotos> }) {
  return (
    <FilesPanel title={TITLE} hint="Only for your own reference. They are not printed and change nothing on the quotation." full={photos.count >= MOST} onAdd={photos.add}>
      {[
        ...photos.kept.map((photo) => <Tile key={photo.id} url={photo.url} pdf={photo.pdf_name} onRemove={() => photos.remove(photo.id)} />),
        ...photos.added.map((file, index) => <NewTile key={`${index}-${file.size}-${file.lastModified}`} file={file} onRemove={() => photos.drop(file)} />),
      ]}
    </FilesPanel>
  );
}

/** On an open quotation: its reference photos and PDFs, if there are any. */
export function QuotationPhotosView({ photos }: { photos?: QuotationPhoto[] }) {
  return <FilesView title={TITLE} photos={photos} />;
}
