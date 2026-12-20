"use client";

import { useState } from "react";

import { FamilyPicker } from "@/components/family-picker";
import { Button, ErrorBanner, Modal, SelectField, TextField } from "@/components/ui";
import { api, idOrNull } from "@/lib/api";
import { onSubmit, useAction, useResource } from "@/lib/hooks";
import type { Page, Product, Unit } from "@/lib/types";
import { useWorkspace } from "@/lib/workspace";

export type ManualLine = { product: Product | null; productId: number | null; label: string; quantity: string };

/** A product that isn't in the catalogue yet: it is added to the catalogue, and the quantity in
 * hand is booked into the sending store so the transfer can go. */
export function ManualProduct({ warehouseId, warehouseName, onClose, onAdded, addLabel = "Add to transfer" }: { warehouseId: string; warehouseName: string; onClose: () => void; onAdded: (line: ManualLine) => void; addLabel?: string }) {
  const { name, t } = useWorkspace();
  const units = useResource<Page<Unit>>("/catalog/units?page_size=200&is_active=true");
  const [values, setValues] = useState({ sku: "", name: "", name_ar: "", category: "", uom: "", quantity: "", unit_cost: "" });
  const set = (field: keyof typeof values) => (value: string) => setValues((current) => ({ ...current, [field]: value }));
  const unitList = units.data?.results ?? [];
  const uom = values.uom || String(unitList.find((unit) => unit.code === "PCS")?.id ?? unitList[0]?.id ?? "");
  const action = useAction();
  const save = () =>
    action.run(async () => {
      const added = await api.post<{ product: { id: number; sku: string; name: string } }>("/inventory/transfers/manual-product", {
        warehouse: Number(warehouseId),
        sku: values.sku.trim(),
        name: values.name.trim(),
        name_ar: values.name_ar.trim(),
        category: idOrNull(values.category),
        uom: idOrNull(uom),
        quantity: values.quantity || "0",
        unit_cost: values.unit_cost || null,
      });
      onAdded({ product: null, productId: added.product.id, label: `${added.product.sku} · ${added.product.name}`, quantity: values.quantity });
    });
  return (
    <Modal open onClose={onClose} title={t("Product not in the catalogue")}>
      <form onSubmit={onSubmit(save)} className="flex flex-col gap-4">
        <p className="text-sm text-ink-soft">{t("It is added to the product catalogue, and the quantity is booked into")} <span className="font-medium text-ink">{warehouseName}</span> {t("so it can go out.")}</p>
        <ErrorBanner error={action.error} />
        <TextField label={t("Name")} autoFocus required value={values.name} onChange={(e) => set("name")(e.target.value)} error={action.field("name")} />
        <TextField label={t("Name (Arabic)")} dir="rtl" value={values.name_ar} onChange={(e) => set("name_ar")(e.target.value)} />
        <TextField label={t("Product code")} value={values.sku} onChange={(e) => set("sku")(e.target.value)} hint={t("The model number. Leave empty to make one from the name.")} error={action.field("sku")} />
        <FamilyPicker inline label={t("Product family")} value={values.category} onChange={set("category")} error={action.field("category")} />
        <div className="grid gap-4 sm:grid-cols-3">
          <SelectField label={t("Unit")} value={uom} onChange={(e) => set("uom")(e.target.value)} error={action.field("uom")}>
            {unitList.map((unit) => <option key={unit.id} value={unit.id}>{unit.code} · {name(unit)}</option>)}
          </SelectField>
          <TextField label={t("Quantity")} inputMode="decimal" required value={values.quantity} onChange={(e) => set("quantity")(e.target.value)} error={action.field("quantity")} />
          <TextField label={t("Cost each")} inputMode="decimal" value={values.unit_cost} onChange={(e) => set("unit_cost")(e.target.value)} hint={t("Optional")} />
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
          <Button type="submit" pending={action.pending} disabled={!values.name.trim() || !values.category || !(Number(values.quantity) > 0)}>{t(addLabel)}</Button>
        </div>
      </form>
    </Modal>
  );
}

