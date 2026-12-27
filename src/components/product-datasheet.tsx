"use client";

import { FileText, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";

import { Button, ErrorBanner } from "@/components/ui";
import { api, upload } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import type { Product } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

const MOST = 5 * 1024 * 1024;

/** The button that chooses a PDF, with its own check of the file. */
export function ChoosePdf({ label, name = "Datasheet (PDF)", pending, disabled, onChoose }: { label: string; /** What the PDF is, for screen readers. */ name?: string; pending?: boolean; disabled?: boolean; onChoose: (file: File) => void }) {
  const { t } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState("");
  const take = (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf")) return setProblem("Use a PDF file.");
    if (file.size > MOST) return setProblem("The PDF must be 5 MB or smaller.");
    setProblem("");
    onChoose(file);
  };
  return (
    <>
      <input ref={input} type="file" accept="application/pdf,.pdf" aria-label={t(name)} className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) take(file); }} />
      <Button variant="secondary" pending={pending} disabled={disabled} onClick={() => input.current?.click()}><Upload aria-hidden className="size-4" />{t(label)}</Button>
      {problem ? <p className="w-full text-sm text-danger">{t(problem)}</p> : null}
    </>
  );
}

/** While a new product is typed: the PDF goes up once the product is saved. */
export function DatasheetPicker({ file, onChange }: { file: File | null; onChange: (file: File | null) => void }) {
  const { t } = useWorkspace();
  return (
    <div>
      <h3 className="text-base font-bold">{t("Datasheet (PDF)")}</h3>
      <p className="mb-3 text-xs text-ink-soft">{t("Optional. A PDF up to 5 MB.")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {file ? <span className="inline-flex max-w-full items-center gap-1.5 text-sm font-medium"><FileText aria-hidden className="size-4 shrink-0 text-link" /><span className="truncate">{file.name}</span></span> : null}
        <ChoosePdf label={file ? "Replace PDF" : "Upload PDF"} onChoose={onChange} />
        {file ? <Button variant="ghost" onClick={() => onChange(null)}><Trash2 aria-hidden className="size-4" />{t("Remove PDF")}</Button> : null}
      </div>
    </div>
  );
}

/** On a saved product: open, replace or remove its datasheet. */
export function DatasheetUpload({ product, canEdit, onChanged }: { product: Product; canEdit: boolean; onChanged: () => void }) {
  const { t } = useWorkspace();
  const [url, setUrl] = useState(product.datasheet_pdf ?? null);
  const action = useAction();
  const endpoint = `/catalog/products/${product.id}/datasheet`;
  if (!url && !canEdit) return null;
  const send = (file: File) => action.run(async () => { setUrl((await upload<Product>(endpoint, { file })).datasheet_pdf ?? null); onChanged(); });
  const remove = () => action.run(async () => { if (!window.confirm(t("Remove this PDF?"))) return; await api.delete(endpoint); setUrl(null); onChanged(); });
  return (
    <section className="mt-6 border-t border-line pt-6">
      <h3 className="text-base font-bold">{t("Datasheet (PDF)")}</h3>
      <p className="mt-1 mb-4 text-sm text-ink-soft">{t("A PDF up to 5 MB. A web link can still be typed in Datasheet link.")}</p>
      <div className="flex flex-wrap items-center gap-2">
        {url ? <a href={url} target="_blank" rel="noopener" className="inline-flex h-10 items-center gap-2 rounded-full border border-accent/40 bg-accent-soft px-4 text-sm font-semibold text-link hover:underline"><FileText aria-hidden className="size-4" />{t("Open PDF")}</a> : null}
        {canEdit ? <ChoosePdf label={url ? "Replace PDF" : "Upload PDF"} pending={action.pending} onChoose={send} /> : null}
        {url && canEdit ? <Button variant="ghost" disabled={action.pending} onClick={remove}><Trash2 aria-hidden className="size-4" />{t("Remove PDF")}</Button> : null}
      </div>
      <div className="mt-3"><ErrorBanner error={action.error} /></div>
    </section>
  );
}
