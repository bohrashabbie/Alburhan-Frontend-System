"use client";

import { useRef, useState } from "react";

import { FilesPanel, FilesView, isPdf, MOST, NewTile, Tile } from "@/components/quotation-photos";
import { api, upload } from "@/lib/api";
import { useAction, useResource } from "@/lib/hooks";
import { useWorkspace } from "@/lib/workspace";

type Attached = { id: number; url: string; pdf_name: string };

const send = (path: string, id: number, file: File) =>
  upload<Attached[]>(`${path}/${id}/attachments`, isPdf(file) ? { file } : { image: file });

/** The files of a document being written. A new document has no number to put them under yet, so
 * they wait here until `keep` has saved it. One that was saved before keeps its files at once. */
export function useAttachments(path: string, id?: number) {
  const { t } = useWorkspace();
  const [waiting, setWaiting] = useState<File[]>([]);
  const queue = useRef<File[]>([]);
  // Where each waiting file already went: saving again sends nothing twice.
  const sent = useRef(new Map<File, { document: number; file: number }>());
  const change = (files: File[]) => {
    queue.current = files;
    setWaiting(files);
  };
  const keep = async <T extends { id: number }>(saving: Promise<T>): Promise<T> => {
    const saved = await saving;
    const lost: string[] = [];
    for (const file of queue.current) {
      if (sent.current.get(file)?.document === saved.id) continue;
      try {
        const rows = await send(path, saved.id, file);
        sent.current.set(file, { document: saved.id, file: rows[rows.length - 1].id });
      } catch (error) {
        lost.push(`${file.name}: ${error instanceof Error ? t(error.message) : ""}`);
      }
    }
    // Never an error of the save itself: the document is there, and saving again would add a second one.
    if (lost.length) window.alert(`${t("The document is saved, but these files are not. Open it and add them again.")}\n\n${lost.join("\n")}`);
    return saved;
  };
  return {
    path,
    id,
    waiting,
    add: (files: File[]) => change([...queue.current, ...files].slice(0, MOST)),
    drop: (file: File) => {
      const place = sent.current.get(file);
      if (place) api.delete(`${path}/${place.document}/attachments/${place.file}`).catch(() => {});
      change(queue.current.filter((item) => item !== file));
    },
    clear: () => change([]),
    keep,
  };
}

const TITLE = "Attachments";
const HINT = "Photos and PDFs kept with this document. They are not printed.";

/** In a document's form. `resource` is its permission name, e.g. "sales.invoice". */
export function AttachmentsField({ files, resource }: { files: ReturnType<typeof useAttachments>; resource: string }) {
  if (files.id) return <Attachments path={files.path} id={files.id} resource={resource} />;
  return (
    <FilesPanel title={TITLE} hint={HINT} full={files.waiting.length >= MOST} onAdd={files.add}>
      {files.waiting.map((file, index) => <NewTile key={`${index}-${file.size}-${file.lastModified}`} file={file} onRemove={() => files.drop(file)} />)}
    </FilesPanel>
  );
}

/** The files of a saved document: added and removed at once, also after it is posted. Someone who
 * may only look at the document sees the files, or nothing when there are none. */
export function Attachments({ path, id, resource }: { path: string; id: number; resource: string }) {
  const { can, t } = useWorkspace();
  const list = useResource<Attached[]>(`${path}/${id}/attachments`);
  const action = useAction();
  if (!list.data) return null;
  const rows = list.data;
  if (!can(`${resource}.update`) && !can(`${resource}.create`)) return <FilesView title={TITLE} photos={rows} />;
  const add = (files: File[]) => action.run(async () => {
    try {
      for (const file of files.slice(0, MOST - rows.length)) await send(path, id, file);
    } finally {
      await list.mutate();
    }
  });
  const remove = (file: number) => action.run(async () => {
    if (!window.confirm(t("Remove this file?"))) return;
    await api.delete(`${path}/${id}/attachments/${file}`);
    await list.mutate();
  });
  return (
    <FilesPanel title={TITLE} hint={HINT} full={rows.length >= MOST} busy={action.pending} problem={action.error?.message} onAdd={add}>
      {rows.map((row) => <Tile key={row.id} url={row.url} pdf={row.pdf_name} onRemove={() => remove(row.id)} />)}
    </FilesPanel>
  );
}
