"use client";

import { useState } from "react";

import { FamilyPicker } from "@/components/family-picker";
import { PhotoPicker } from "@/components/photo-upload";
import { Button, ErrorBanner, Modal, SelectField, TextField } from "@/components/ui";
import { api, idOrNull, upload } from "@/lib/api";
import { onSubmit, useAction, useResource } from "@/lib/hooks";
import type { Page, Product, Unit } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export type ManualLine = { product: Product | null; productId: number | null; label: string; quantity: string; /** A quotation: the price typed for the line. */ price?: string };

/** A product that isn't in the catalogue yet: it is added to the catalogue, and the quantity in
 * hand is booked into the sending store so the transfer can go. */
export function ManualProduct({
  warehouseId,
  warehouseName,
  onClose,
  onAdded,
  addLabel = "Add to transfer",
  endpoint = "/inventory/transfers/manual-product",
  askPrice = false,
  startName = "",
  onSaved,
  quoting = false,
}: {
  /** For a quotation: the product is only offered, so no store and no stock is involved. */
  quoting?: boolean;
  warehouseId?: string;
  warehouseName?: string;
  onClose: () => void;
  onAdded?: (line: ManualLine) => void;
  addLabel?: string;
  /** Where the product is registered (the till has its own, open to cashiers). */
  endpoint?: string;
  /** Also asks the selling price (the till). */
  askPrice?: boolean;
  /** What was typed in the search, to start the name with. */
  startName?: string;
  /** The answer as it came, for a caller that needs more than the line (the till). */
  onSaved?: (answer: unknown) => void;
}) {
  const { name, t } = useWorkspace();
  // The till asks its own register for the lists: a cashier may not open the catalogue.
  const lists = quoting || endpoint.startsWith("/pos/") ? endpoint : null;
  const units = useResource<Page<Unit>>(lists ? `${lists}?list=units` : "/catalog/units?page_size=200&is_active=true");
  const [values, setValues] = useState({ sku: "", name: startName, name_ar: "", category: "", uom: "", quantity: askPrice || quoting ? "1" : "", unit_cost: "", price: "" });
  const set = (field: keyof typeof values) => (value: string) => setValues((current) => ({ ...current, [field]: value }));
  const unitList = units.data?.results ?? [];
  const uom = values.uom || String(unitList.find((unit) => unit.code === "PCS")?.id ?? unitList[0]?.id ?? "");
  const action = useAction();
  const [photo, setPhoto] = useState<File | null>(null);
  const save = () =>
    action.run(async () => {
      const body = {
        warehouse: warehouseId ? Number(warehouseId) : undefined,
        price: askPrice ? values.price || null : undefined,
        sku: values.sku.trim(),
        name: values.name.trim(),
        name_ar: values.name_ar.trim(),
        category: idOrNull(values.category),
        uom: idOrNull(uom),
        quantity: values.quantity || "0",
        unit_cost: values.unit_cost || null,
      };
      type Added = { product: { id: number; sku: string; name: string } };
      // With a photo it goes as a form, which has no empty values: what isn't filled in is left out.
      const filled = Object.entries(body).filter(([, value]) => value !== undefined && value !== null && value !== "");
      const added = photo
        ? await upload<Added>(endpoint, { ...Object.fromEntries(filled.map(([key, value]) => [key, String(value)])), image: photo })
        : await api.post<Added>(endpoint, body);
      onSaved?.(added);
      onAdded?.({ product: null, productId: added.product.id, label: `${added.product.sku} · ${added.product.name}`, quantity: values.quantity, price: values.price });
    });
  return (
    <Modal open onClose={onClose} title={t("Product not in the catalogue")}>
      <form onSubmit={onSubmit(save)} className="flex flex-col gap-4">
        {quoting ? <p className="text-sm text-ink-soft">{t("It is added to the product catalogue and to this quotation. No stock is added.")}</p> : <p className="text-sm text-ink-soft">{t("It is added to the product catalogue, and the quantity is booked into")} <span className="font-medium text-ink">{warehouseName}</span> {t("so it can go out.")}</p>}
        <div>
          <p className="mb-2 text-sm font-medium">{t("Photo")} <span className="font-normal text-ink-soft">({t("optional")})</span></p>
          <PhotoPicker file={photo} onChange={setPhoto} name={values.name} />
          {action.field("image") ? <p className="mt-1 text-sm text-danger">{action.field("image")}</p> : null}
        </div>
        <ErrorBanner error={action.error} />
        <TextField label={t("Name")} autoFocus required value={values.name} onChange={(e) => set("name")(e.target.value)} error={action.field("name")} />
        <TextField label={t("Name (Arabic)")} dir="rtl" value={values.name_ar} onChange={(e) => set("name_ar")(e.target.value)} />
        <TextField label={t("Product code")} value={values.sku} onChange={(e) => set("sku")(e.target.value)} hint={t("The model number. Leave empty to make one from the name.")} error={action.field("sku")} />
        <FamilyPicker inline source={lists ? `${lists}?list=categories` : undefined} label={t("Product family")} value={values.category} onChange={set("category")} error={action.field("category")} />
        {quoting ? <TextField label={t("Unit price")} inputMode="decimal" value={values.price} onChange={(e) => set("price")(e.target.value.replace(/[^\d.]/g, ""))} hint={t("For this quotation. It can be changed on the line.")} /> : null}
        {askPrice ? <TextField label={t("Selling price")} inputMode="decimal" value={values.price} onChange={(e) => set("price")(e.target.value)} error={action.field("price")} hint={t("Saved on the till's price list, so it is priced next time too.")} /> : null}
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label={t("Unit")} value={uom} onChange={(e) => set("uom")(e.target.value)} error={action.field("uom")}>
            {unitList.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {name(unit)}</option>)}
          </SelectField>
          <TextField label={t(askPrice ? "Pieces in hand" : "Quantity")} inputMode="decimal" required value={values.quantity} onChange={(e) => set("quantity")(e.target.value)} error={action.field("quantity")} />
          {quoting ? null : <TextField label={t("Cost each")} inputMode="decimal" value={values.unit_cost} onChange={(e) => set("unit_cost")(e.target.value)} hint={t("Optional")} />}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button type="submit" pending={action.pending} disabled={!values.name.trim() || !values.category || !(Number(values.quantity) > 0)}>{t(addLabel)}</Button>
        </div>
      </form>
    </Modal>
  );
}

