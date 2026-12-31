"use client";

import { Download, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSWRConfig } from "swr";

import { FamilyPicker, useFamilies } from "@/components/family-picker";
import { PhotoPicker, PhotoThumb, PhotoUpload } from "@/components/photo-upload";
import { DatasheetPicker, DatasheetUpload } from "@/components/product-datasheet";
import { ActiveBadge, ResourcePage } from "@/components/resource-page";
import { api, downloadFile, upload } from "@/lib/api";
import { useAction } from "@/lib/hooks";
import { decimalsOf, formatAmount } from "@/lib/money";
import { trimQty } from "@/lib/pos";
import { useResource } from "@/lib/hooks";
import type { Brand, Page, Product, Unit, Warehouse } from "@/lib/types";
import { ImportCsv } from "@/components/import-csv";
import { useWorkspace } from "@/lib/workspace";

const TYPES: [Product["product_type"], string][] = [
  ["stock", "Stock item"],
  ["non_stock", "Non-stock item"],
  ["service", "Service"],
];
const APPLICATIONS: [Product["application"], string][] = [
  ["indoor", "Indoor"],
  ["outdoor", "Outdoor"],
  ["both", "Indoor & outdoor"],
];
const DIMMING: [string, string][] = [
  ["none", "Non-dimmable"],
  ["triac", "TRIAC / phase"],
  ["0_10v", "0-10V"],
  ["dali", "DALI"],
  ["dali2", "DALI-2"],
  ["casambi", "Casambi"],
  ["dmx", "DMX"],
  ["other", "Other"],
];

/** "10W · 950lm · 3000K · CRI 90 · IP44" — the specs people scan a list for. */
function specLine(product: Product) {
  return [
    product.wattage ? `${Number(product.wattage)}W` : "",
    product.lumens ? `${product.lumens}lm` : "",
    product.cct,
    product.cri ? `CRI ${product.cri}` : "",
    product.beam_angle,
    product.ip_rating,
  ]
    .filter(Boolean)
    .join(" · ");
}

const text = (value: string | number | null | undefined) =>
  value === null || value === undefined ? "" : String(value);

export default function ProductsPage() {
  const { can, company, isAdmin, name, t } = useWorkspace();
  const exporting = useAction();
  const decimals = decimalsOf(company.currency);
  const setsPrice = can("catalog.price_list.update");
  const seesCost = isAdmin || can("accounting.report.view");
  const amount = (value: string | null | undefined) => (value === null || value === undefined ? <span className="text-ink-faint">—</span> : formatAmount(value, decimals));
  const worth = (quantity: string | null | undefined, each: string | null | undefined) => (quantity === null || quantity === undefined || each === null || each === undefined ? null : formatAmount(String(Number(quantity) * Number(each)), decimals));
  const canStores = can("organization.warehouse.view");
  const allStores = useResource<Page<Warehouse>>(canStores ? `/organization/warehouses?company=${company.id}&is_active=true&page_size=100` : null);
  const storeOptions = (allStores.data?.results ?? []).filter((store) => store.warehouse_type !== "transit").map((store) => [String(store.id), name(store)] as [string, string]);
  const { mutate } = useSWRConfig();
  const families = useFamilies();
  const refresh = () => mutate((key) => typeof key === "string" && key.startsWith("/catalog/products"));
  const brands = useResource<Page<Brand>>("/catalog/brands?page_size=500&is_active=true");
  const units = useResource<Page<Unit>>("/catalog/units?page_size=500&is_active=true");
  const options = <T extends { id: number; name: string; name_ar?: string }>(data?: Page<T>) =>
    (data?.results ?? []).map((item) => [String(item.id), name(item)] as [string, string]);
  // Chosen in the Add form before saving: the photo, and how many are in which store.
  const canStock = can("inventory.adjustment.create");
  const stores = useResource<Page<Warehouse>>(canStock ? `/organization/warehouses?company=${company.id}&is_active=true&page_size=100` : null);
  const storeList = (stores.data?.results ?? []).filter((store) => store.warehouse_type !== "transit");
  const [photo, setPhoto] = useState<File | null>(null);
  const [opening, setOpening] = useState<{ store: string; quantity: string }[]>([{ store: "", quantity: "" }]);
  const [sheet, setSheet] = useState<File | null>(null);
  const resetNew = () => { setPhoto(null); setSheet(null); setOpening([{ store: "", quantity: "" }]); };
  const afterCreate = async (created: Product) => {
    if (photo) await upload(`/catalog/products/${created.id}/image`, { image: photo });
    if (sheet) await upload(`/catalog/products/${created.id}/datasheet`, { file: sheet });
    const entries = opening.filter((row) => row.store && Number(row.quantity) > 0);
    if (entries.length && created.product_type === "stock") {
      await api.post("/inventory/stock-entry", {
        date: new Date().toLocaleDateString("en-CA"),
        reason: "opening",
        note: "Entered with the new product.",
        entries: entries.map((row) => ({ warehouse: Number(row.store), product: created.id, quantity: row.quantity, unit_cost: null })),
      });
    }
    resetNew();
  };
  const createExtra = (
    <section className="grid gap-5 rounded-2xl border border-line bg-surface-muted/40 p-4 sm:grid-cols-2">
      <div>
        <h3 className="mb-3 text-base font-bold">{t("Photo")}</h3>
        <PhotoPicker file={photo} onChange={setPhoto} name="" />
        <div className="mt-5"><DatasheetPicker file={sheet} onChange={setSheet} /></div>
      </div>
      {canStock ? (
        <div>
          <h3 className="text-base font-bold">{t("Quantity in stock")}</h3>
          <p className="mb-3 text-xs text-ink-soft">{t("Optional. How many you have now, and in which store. Cost is the standard cost below.")}</p>
          <div className="flex flex-col gap-2">
            {opening.map((row, index) => (
              <div key={index} className="flex gap-2">
                <select aria-label={t("Store")} value={row.store} onChange={(e) => setOpening(opening.map((other, i) => (i === index ? { ...other, store: e.target.value } : other)))} className="control-select h-11 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface ps-3 text-sm">
                  <option value="">{t("Choose a store")}</option>
                  {storeList.map((store) => <option key={store.id} value={store.id}>{name(store)}</option>)}
                </select>
                <input aria-label={t("Quantity")} inputMode="decimal" placeholder="0" value={row.quantity} onChange={(e) => setOpening(opening.map((other, i) => (i === index ? { ...other, quantity: e.target.value } : other)))} className="h-11 w-24 rounded-xl border border-line-strong bg-surface px-3 text-end font-semibold tabular-nums" />
                {opening.length > 1 ? <button type="button" aria-label={t("Remove")} onClick={() => setOpening(opening.filter((_, i) => i !== index))} className="flex size-11 items-center justify-center rounded-xl text-danger hover:bg-danger-soft"><Trash2 aria-hidden className="size-4" /></button> : null}
              </div>
            ))}
            <button type="button" onClick={() => setOpening([...opening, { store: "", quantity: "" }])} className="flex h-10 items-center justify-center gap-1.5 rounded-xl border border-dashed border-line-strong text-sm font-semibold text-ink-soft hover:text-ink"><Plus aria-hidden className="size-4" />{t("Another store")}</button>
          </div>
        </div>
      ) : null}
    </section>
  );
  const categoryOptions = families.map((item) => [String(item.id), name(item)] as [string, string]);
  const brandOptions = options(brands.data);
  const unitOptions = (units.data?.results ?? []).map(
    (item) => [String(item.id), `${item.code} · ${name(item)}`] as [string, string],
  );

  return (
    <ResourcePage<Product>
      query={{ company: company.id, is_active: "true" }}
      headerActions={<>
        <button type="button" disabled={exporting.pending} onClick={() => exporting.run(() => downloadFile(`/catalog/products/export?company=${company.id}&is_active=true`, "products.csv"))} className="inline-flex h-11 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold text-ink hover:bg-surface-muted disabled:opacity-60"><Download aria-hidden className="size-4" />{t("Export to Excel")}</button>
        {can("catalog.product.create") ? <ImportCsv endpoint={`/catalog/products/import/?company=${company.id}`} refresh="/catalog/products" columns={["sku", "name", "category", "name_ar", "brand", "unit", "barcode", "model_code", "rack_no", "price"]} sample={["MS-DL-R01-18W", "Round LED downlight 18W", "Downlights", "", "MS Lighting", "PCS", "", "MS-DL-R01", "A-12", "6.750"]} note="Products are matched by their code (sku): new codes are added, existing ones updated. A category or brand that doesn't exist yet is created. Price goes into the default price list." /> : null}
      </>}
      title="Products"
      description="Every item the group sells, with its lighting specification. Shared by all companies; prices are set per company in price lists."
      endpoint="/catalog/products"
      permission="catalog.product"
      noun="product"
      wide
      filters={[
        { name: "category", label: "Category", options: categoryOptions },
        { name: "brand", label: "Brand", options: brandOptions },
        { name: "product_type", label: "Type", options: TYPES },
        { name: "is_active", label: "Status", emptyLabel: "Active", options: [["false", "Inactive"]] },
        ...(storeOptions.length ? [{ name: "warehouse", label: "Quantity in", options: storeOptions }] : []),
        { name: "ordering", label: "Sort by", options: [["-stock_quantity", t("Quantity, most first")], ["stock_quantity", t("Quantity, least first")], ["-list_price", t("Price, highest first")], ["list_price", t("Price, lowest first")], ["name", t("Name")]] as [string, string][] },
      ]}
      columns={[
        {
          label: "Product",
          render: (row) => (
            <span className="flex items-center gap-3">
              <PhotoThumb url={row.image_url} name={row.name} size="size-9" />
              <span className="min-w-48">
                <span className="block font-medium">{name(row)}</span>
                <span className="block font-mono text-xs text-ink-soft">{row.sku}</span>
                {specLine(row) ? <span className="block text-xs text-ink-soft tabular-nums">{specLine(row)}</span> : null}
              </span>
            </span>
          ),
        },
        { label: "Brand", render: (row) => row.brand_name ?? "—" },
        { label: "Category", render: (row) => row.category_name },
        {
          label: "Quantity",
          render: (row) => row.product_type !== "stock" || row.stock_quantity === null || row.stock_quantity === undefined ? <span className="text-ink-faint">—</span> : (
            <span className="block min-w-28">
              <span className={`text-base font-bold tabular-nums ${Number(row.stock_quantity) > 0 ? "text-ink" : Number(row.stock_quantity) < 0 ? "text-danger" : "text-ink-faint"}`}>{trimQty(row.stock_quantity)}</span>
              {(row.stock_stores ?? []).length > 1 ? (row.stock_stores ?? []).map((store) => (
                <span key={store.name} className="flex justify-between gap-3 text-xs text-ink-soft"><span className="truncate">{store.name}</span><span className="tabular-nums">{trimQty(store.quantity)}</span></span>
              )) : (row.stock_stores ?? []).length === 1 ? <span className="block text-xs text-ink-soft">{row.stock_stores?.[0].name}</span> : null}
            </span>
          ),
        },
        { label: "Unit", render: (row) => row.uom_code },
        { label: "Price", render: (row) => <span className="font-semibold tabular-nums">{Number(row.list_price) > 0 ? amount(row.list_price) : <span className="text-ink-faint">—</span>}</span> },
        ...(seesCost ? [{ label: "Cost", render: (row: Product) => <span className="tabular-nums">{amount(row.average_cost)}</span> }] : []),
        {
          label: seesCost ? "Stock worth (price / cost)" : "Stock worth",
          render: (row) => row.product_type !== "stock" ? <span className="text-ink-faint">—</span> : (
            <span className="tabular-nums whitespace-nowrap">{worth(row.stock_quantity, row.list_price ?? "0") ?? "—"}{seesCost ? <span className="text-ink-soft"> / {worth(row.stock_quantity, row.average_cost ?? "0") ?? "—"}</span> : null}</span>
          ),
        },
        { label: "Status", render: (row) => <ActiveBadge active={row.is_active} /> },
      ]}
      fields={[
        { name: "sku", label: "SKU", required: true, section: "General", hint: "Unique code, e.g. MS-DL-R01-10W." },
        { name: "model_code", label: "Model", hint: "Groups variants of one model, e.g. MS-DL-R01." },
        { name: "name", label: "Name", required: true },
        { name: "name_ar", label: "Name (Arabic)" },
        {
          name: "category",
          label: "Category",
          type: "custom",
          required: true,
          render: ({ value, onChange, error, disabled, label }) => (
            <FamilyPicker label={label} value={String(value ?? "")} onChange={onChange} error={error} disabled={disabled} />
          ),
        },
        ...(setsPrice ? [{ name: "selling_price", label: `${t("Selling price")} (${company.currency})`, type: "number", nullable: true, hint: t("Used on new sales. Invoices already made keep their price.") } as const] : []),
        { name: "brand", label: "Brand", type: "select", nullable: true, options: brandOptions },
        { name: "product_type", label: "Type", type: "select", required: true, options: TYPES },
        { name: "uom", label: "Unit", type: "select", required: true, options: unitOptions },
        { name: "barcode", label: "Barcode", nullable: true },
        { name: "application", label: "Use", type: "select", required: true, options: APPLICATIONS },
        { name: "description", label: "Description", type: "textarea" },

        { name: "wattage", label: "Power (W)", type: "number", nullable: true, section: "Lighting specification" },
        { name: "lumens", label: "Luminous flux (lm)", type: "number", nullable: true },
        { name: "cct", label: "Colour temperature", hint: "e.g. 3000K or 2700-6500K" },
        { name: "cri", label: "CRI", type: "number", nullable: true, hint: "0–100" },
        { name: "beam_angle", label: "Beam angle", hint: "e.g. 24° or 15/24/36°" },
        { name: "ip_rating", label: "IP rating", hint: "e.g. IP20, IP44, IP65" },
        { name: "ik_rating", label: "IK rating", hint: "e.g. IK08" },
        { name: "input_voltage", label: "Input voltage", hint: "e.g. 220-240V AC" },
        { name: "dimming", label: "Dimming", type: "select", required: true, options: DIMMING },
        { name: "driver", label: "Driver", hint: "e.g. Meanwell" },
        { name: "led_source", label: "LED source", hint: "e.g. Cree, Osram" },
        { name: "finish", label: "Finish / colour" },
        { name: "body_material", label: "Body material" },
        { name: "dimensions", label: "Dimensions", hint: "e.g. Ø90 × 55 mm" },
        { name: "cutout", label: "Cut-out", hint: "e.g. Ø75 mm" },
        { name: "weight_kg", label: "Weight (kg)", type: "number", nullable: true },
        { name: "standard_cost", label: "Standard cost (KWD)", type: "number", hint: "Usual purchase cost. Offered as the cost when stock is added in Kuwait." },
        { name: "lifetime_hours", label: "Lifetime (hours)", type: "number", nullable: true },
        { name: "warranty_months", label: "Warranty (months)", type: "number", nullable: true },
        { name: "mounting", label: "Mounting" },
        { name: "cover", label: "Cover" },
        { name: "rack_no", label: "Rack no.", hint: "Shelf or rack where it is kept." },
        { name: "datasheet_url", label: "Datasheet link", type: "url" },
        { name: "is_featured", label: "Featured", type: "checkbox" },

        { name: "notes", label: "Internal notes", type: "textarea", section: "Other" },
        { name: "is_active", label: "Active", type: "checkbox" },
      ]}
      initial={(row) => ({
        sku: row?.sku ?? "",
        model_code: row?.model_code ?? "",
        name: row?.name ?? "",
        name_ar: row?.name_ar ?? "",
        category: text(row?.category),
        selling_price: row?.list_price ? String(Number(row.list_price)) : "",
        brand: text(row?.brand),
        product_type: row?.product_type ?? "stock",
        uom: text(row?.uom ?? unitOptions.find(([, label]) => label.startsWith("PCS"))?.[0]),
        barcode: row?.barcode ?? "",
        application: row?.application ?? "indoor",
        description: row?.description ?? "",
        wattage: text(row?.wattage),
        lumens: text(row?.lumens),
        cct: row?.cct ?? "",
        cri: text(row?.cri),
        beam_angle: row?.beam_angle ?? "",
        ip_rating: row?.ip_rating ?? "",
        ik_rating: row?.ik_rating ?? "",
        input_voltage: row?.input_voltage ?? "",
        dimming: row?.dimming ?? "none",
        driver: row?.driver ?? "",
        led_source: row?.led_source ?? "",
        finish: row?.finish ?? "",
        body_material: row?.body_material ?? "",
        dimensions: row?.dimensions ?? "",
        cutout: row?.cutout ?? "",
        weight_kg: text(row?.weight_kg),
        standard_cost: row ? String(Number(row.standard_cost)) : "0",
        lifetime_hours: text(row?.lifetime_hours),
        warranty_months: text(row?.warranty_months),
        mounting: row?.mounting ?? "",
        cover: row?.cover ?? "",
        rack_no: row?.rack_no ?? "",
        datasheet_url: row?.datasheet_url ?? "",
        is_featured: row?.is_featured ?? false,
        notes: row?.notes ?? "",
        is_active: row?.is_active ?? true,
      })}
      keepOpenAfterCreate
      detailQuery={{ company: company.id }}
      createExtra={createExtra}
      afterCreate={afterCreate}
      drawerExtra={(row) => (
        <>
        {can("inventory.adjustment.create") && row.product_type !== "service" ? (
          <Link href={`/inventory/add-stock?product=${row.id}`} className="mb-3 flex items-center justify-between rounded-xl border border-accent/40 bg-accent/5 px-4 py-3 text-sm hover:bg-accent/10">
            <span><span className="font-medium">{t("Add stock")}</span><span className="block text-ink-soft">{t("Quantities for every store in every country, for this product and its other colours.")}</span></span>
            <span aria-hidden className="text-ink-soft">→</span>
          </Link>
        ) : null}
        {can("inventory.stock.view") && row.product_type === "stock" ? (
          <Link href={`/inventory/items/${row.id}`} className="mb-4 flex items-center justify-between rounded-xl border border-line px-4 py-3 text-sm hover:bg-surface-muted">
            <span><span className="font-medium">{t("Stock, reservations and history")}</span><span className="block text-ink-soft">{t("Every location, what's on order and every movement.")}</span></span>
            <span aria-hidden className="text-ink-soft">→</span>
          </Link>
        ) : null}
        <PhotoUpload
          endpoint={`/catalog/products/${row.id}/image`}
          name={row.name}
          initialUrl={row.image_url}
          canEdit={can("catalog.product.update")}
          onChanged={refresh}
          title="Photo"
          hint="PNG, JPEG or WebP, up to 2 MB. Upload a file or take a photo with the camera."
        />
        <DatasheetUpload product={row} canEdit={can("catalog.product.update")} onChanged={refresh} />
        </>
      )}
    />
  );
}
