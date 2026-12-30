/** Shapes returned by the Django API (/api/v1). Money and rates arrive as strings. */

export type Page<T> = { count: number; next: string | null; previous: string | null; results: T[] };

type Audited = {
  created_at: string;
  updated_at: string;
  created_by: number | null;
  updated_by: number | null;
};

export type Named = { name: string; name_ar?: string };

export type Currency = Named & {
  code: string;
  symbol: string;
  decimal_places: number;
  is_active: boolean;
};

export type Country = Named & { code: string; default_currency: string; is_active: boolean };

export type Company = Audited &
  Named & {
    id: number;
    code: string;
    legal_name: string;
    country: string;
    currency: string;
    timezone: string;
    tax_registration_number: string;
    commercial_registration_number: string;
    address: string;
    phone: string;
    email: string;
    logo_url: string | null;
    is_active: boolean;
  };

export type BranchType = "head_office" | "showroom" | "projects" | "warehouse" | "factory" | "office";

export type Branch = Audited &
  Named & {
    id: number;
    company: number;
    code: string;
    branch_type: BranchType;
    address: string;
    phone: string;
    email: string;
    monthly_target: string;
    is_active: boolean;
  };

export type WarehouseType = "main" | "showroom" | "transit" | "project_site";

export type Warehouse = Audited &
  Named & {
    id: number;
    company: number;
    branch: number | null;
    code: string;
    daily_delivery_limit: number | null;
    warehouse_type: WarehouseType;
    address: string;
    is_active: boolean;
  };

export type ExchangeRate = Audited & {
  id: number;
  currency: string;
  to_currency: string;
  rate: string;
  effective_date: string;
  source: string;
};

export type Permission = {
  id: number;
  code: string;
  module: string;
  name: string;
  description: string;
  is_active: boolean;
};

export type Role = Audited &
  Named & {
    id: number;
    code: string;
    description: string;
    is_system: boolean;
    is_active: boolean;
    permissions: string[];
  };

export type UserRole = Audited & {
  id: number;
  user: number;
  username: string;
  role: number;
  role_name: string;
  company: number;
  company_code: string;
  branch: number | null;
  branch_name: string | null;
  is_active: boolean;
};

export type User = {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  monthly_target: string;
  phone: string;
  preferred_language: "en" | "ar";
  is_active: boolean;
  default_company: number | null;
  default_branch: number | null;
  last_login: string | null;
  date_joined: string;
  avatar_url?: string | null;
  /** Main administrator: every country and store. */
  is_superuser?: boolean;
  /** Where the person works: one entry per role assignment. */
  access?: { company: number; company_code: string; company_name: string; branch: number | null; branch_name: string | null; role_name: string }[];
};

export type AccessGrant = {
  company: number;
  branch: number | null;
  role: string;
  role_name: string;
  permissions: string[];
};

export type Me = {
  id: number;
  username: string;
  email: string;
  first_name: string;
  last_name: string;
  phone: string;
  preferred_language: "en" | "ar";
  avatar_url: string | null;
  is_superuser: boolean;
  default_company: number | null;
  default_branch: number | null;
  companies: (Named & { id: number; code: string; country: string; currency: string })[];
  branches: (Named & { id: number; company: number; code: string; branch_type: BranchType })[];
  access: AccessGrant[];
};

// --- Catalog ---------------------------------------------------------------------------

export type Brand = Audited &
  Named & { id: number; code: string; is_own_brand: boolean; country: string | null; is_active: boolean };

export type CategoryGroup = "indoor" | "outdoor" | "magnetic_linear" | "accessory" | "service";

export type ProductCategory = Audited &
  Named & {
    id: number;
    code: string;
    group: CategoryGroup;
    parent: number | null;
    image_url: string | null;
    is_active: boolean;
    product_count: number;
  };

export type Unit = Audited &
  Named & { id: number; code: string; base_unit: number | null;
    base_unit_code: string | null;
    factor: string;
    allow_decimal: boolean; is_active: boolean };

export type Product = Audited &
  Named & {
    id: number;
    /** On the list, for the chosen company: sellable stock, default price, average cost. */
    stock_quantity?: string | null;
    list_price?: string | null;
    average_cost?: string | null;
    stock_stores?: { name: string; quantity: string }[];
    mounting: string;
    cover: string;
    rack_no: string;
    is_featured: boolean;
    datasheet_url: string;
    /** The uploaded PDF: a link that expires. */
    datasheet_pdf?: string | null;
    sku: string;
    model_code: string;
    barcode: string | null;
    description: string;
    product_type: "stock" | "non_stock" | "service";
    category: number;
    category_name: string;
    brand: number | null;
    brand_name: string | null;
    uom: number;
    uom_code: string;
    application: "indoor" | "outdoor" | "both";
    wattage: string | null;
    lumens: number | null;
    cct: string;
    cri: number | null;
    beam_angle: string;
    ip_rating: string;
    ik_rating: string;
    input_voltage: string;
    dimming: string;
    driver: string;
    led_source: string;
    finish: string;
    body_material: string;
    dimensions: string;
    cutout: string;
    lifetime_hours: number | null;
    warranty_months: number | null;
    weight_kg: string | null;
    standard_cost: string;
    image_url: string | null;
    income_account: number | null;
    expense_account: number | null;
    is_active: boolean;
    notes: string;
  };

export type PriceList = Audited &
  Named & {
    id: number;
    company: number;
    code: string;
    currency: string;
    is_default: boolean;
    valid_from: string | null;
    valid_to: string | null;
    is_active: boolean;
    item_count: number;
  };

export type PriceListItem = Audited & {
  id: number;
  price_list: number;
  product: number;
  sku: string;
  product_name: string;
  min_quantity: string;
  unit_price: string;
  currency: string;
};

// --- Customers & suppliers ---------------------------------------------------------------

export type Contact = {
  id?: number;
  name: string;
  job_title: string;
  phone: string;
  email: string;
  is_primary: boolean;
};

export type Customer = Audited &
  Named & {
    id: number;
    company: number;
    code: string;
    group: number | null;
    group_name: string | null;
    group_discount_percent: string | null;
    customer_type: "individual" | "business" | "contractor" | "government";
    phone: string;
    mobile: string;
    email: string;
    civil_id: string;
    commercial_registration: string;
    tax_number: string;
    address: string;
    area: string;
    credit_limit: string;
    payment_terms_days: number;
    price_list: number | null;
    price_list_name: string | null;
    salesperson: number | null;
    notes: string;
    is_active: boolean;
    contacts: Contact[];
  };

export type Supplier = Audited &
  Named & {
    id: number;
    company: number;
    code: string;
    country: string | null;
    currency: string;
    phone: string;
    email: string;
    website: string;
    address: string;
    tax_number: string;
    payment_terms_days: number;
    lead_time_days: number;
    intercompany: number | null;
    notes: string;
    is_active: boolean;
    contacts: Contact[];
  };

// --- Accounting ------------------------------------------------------------------------------

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";

export type Account = Audited &
  Named & {
    id: number;
    company: number;
    code: string;
    account_type: AccountType;
    parent: number | null;
    parent_code: string | null;
    is_group: boolean;
    currency: string | null;
    is_reconcilable: boolean;
    is_active: boolean;
  };

export type Journal = Audited &
  Named & {
    id: number;
    company: number;
    code: string;
    journal_type: "general" | "sales" | "purchase" | "cash" | "bank";
    default_account: number | null;
    is_active: boolean;
  };

export type Period = Audited & {
  id: number;
  company: number;
  name: string;
  start_date: string;
  end_date: string;
  status: "open" | "closed";
  closed_at: string | null;
};

export type EntryLine = {
  id?: number;
  account: number;
  account_code?: string;
  account_name?: string;
  description: string;
  debit: string;
  credit: string;
  debit_base?: string;
  credit_base?: string;
  customer: number | null;
  supplier: number | null;
  branch: number | null;
};

export type JournalEntry = Audited & {
  id: number;
  company: number;
  journal: number;
  journal_code: string;
  number: string;
  date: string;
  reference: string;
  description: string;
  currency: string;
  exchange_rate: string;
  status: "draft" | "posted" | "cancelled";
  posted_at: string | null;
  reversal_of: number | null;
  reversed_by: number | null;
  source_type: string;
  total_debit: string;
  total_credit: string;
  lines: EntryLine[];
};

export type TrialBalanceRow = {
  account: number;
  code: string;
  name: string;
  name_ar: string;
  account_type: AccountType;
  opening: string;
  debit: string;
  credit: string;
  closing: string;
};

export type TrialBalance = {
  currency: string;
  date_from: string | null;
  date_to: string;
  rows: TrialBalanceRow[];
  totals: { opening: string; debit: string; credit: string; closing: string };
};

export type Ledger = {
  account: number;
  code: string;
  name: string;
  currency: string;
  date_from: string;
  date_to: string;
  opening: string;
  closing: string;
  rows: {
    entry: number;
    number: string;
    date: string;
    description: string;
    partner: string;
    debit: string;
    credit: string;
    balance: string;
  }[];
};

// --- Inventory ------------------------------------------------------------------------------

export type StockStatus = "available" | "in_transit" | "damaged" | "returned";

export type StockRow = {
  warehouse: number;
  warehouse_name: string;
  product: number;
  sku: string;
  product_name: string;
  uom: string;
  available: string;
  in_transit: string;
  damaged: string;
  returned: string;
  reserved: string;
  free: string;
  average_cost: string;
  value: string;
};

export type StockLevels = { currency: string; as_of: string; rows: StockRow[] };

export type StockMove = {
  id: number;
  date: string;
  warehouse: number;
  warehouse_name: string;
  product: number;
  sku: string;
  product_name: string;
  uom: string;
  status: StockStatus;
  quantity: string;
  unit_cost: string;
  value: string;
  move_type: "adjustment" | "count" | "transfer_out" | "transfer_in" | "receipt" | "issue" | "status";
  reference: string;
  note: string;
  created_at: string;
};

export type AdjustmentLine = {
  id?: number;
  product: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  status: StockStatus;
  quantity: string;
  unit_cost: string | null;
};

export type Adjustment = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  warehouse: number;
  warehouse_name: string;
  reason: "opening" | "correction" | "damage" | "status";
  counter_account: number | null;
  note: string;
  status: "draft" | "posted";
  journal_entry: number | null;
  journal_number: string | null;
  posted_at: string | null;
  lines: AdjustmentLine[];
};

export type TransferLine = {
  id?: number;
  product: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  /** What a showroom asked the store for (empty when whoever sends it made the transfer). */
  requested_quantity?: string | null;
  quantity: string;
  received_quantity?: string;
};

export type Transfer = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  from_warehouse: number;
  from_warehouse_name: string;
  to_warehouse: number;
  to_warehouse_name: string;
  note: string;
  /** The sending store's remark, e.g. why fewer were sent than requested. */
  dispatch_note?: string;
  /** This request is for what an earlier transfer could not bring. */
  rest_of?: number | null;
  rest_of_number?: string | null;
  /** Requests opened for what this transfer could not bring. */
  rests?: { id: number; number: string; status: string }[];
  status: "draft" | "in_transit" | "partial" | "received";
  dispatched_at: string | null;
  received_at: string | null;
  lines: TransferLine[];
};

export type CountLine = {
  id?: number;
  product: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  expected_quantity?: string;
  counted_quantity: string;
};

export type StockCount = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  warehouse: number;
  warehouse_name: string;
  note: string;
  status: "draft" | "posted";
  journal_entry: number | null;
  journal_number: string | null;
  posted_at: string | null;
  lines: CountLine[];
};

export type Reservation = Audited & {
  id: number;
  company: number;
  warehouse: number;
  warehouse_name: string;
  product: number;
  sku: string;
  product_name: string;
  uom: string;
  quantity: string;
  status: "active" | "released" | "fulfilled";
  reference: string;
  /** The customer of the invoice or quotation it is held for. */
  customer_name?: string;
  reserved_by?: string;
};

export type ReorderRule = Audited & {
  id: number;
  company: number;
  warehouse: number;
  warehouse_name: string;
  product: number;
  sku: string;
  product_name: string;
  uom: string;
  min_quantity: string;
  reorder_quantity: string;
  is_active: boolean;
};

export type ReorderRow = {
  rule: number;
  warehouse: number;
  warehouse_name: string;
  product: number;
  sku: string;
  product_name: string;
  free: string;
  min_quantity: string;
  suggested: string;
};

export type SlowMovingRow = {
  product: number;
  sku: string;
  product_name: string;
  quantity: string;
  value: string;
  last_out: string | null;
  last_in: string | null;
  days_idle: number;
};

// --- Sales ----------------------------------------------------------------------------------

export type MoreStore = { warehouse: number; quantity: string };

export type SalesLine = {
  id?: number;
  product: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  product_type?: "stock" | "non_stock" | "service";
  category_name?: string | null;
  product_name_ar?: string;
  category_name_ar?: string;
  /** Quotations only: the full specification text. */
  product_spec?: string;
  description: string;
  /** Quotations and invoices: the store chosen for this line. */
  warehouse?: number | null;
  warehouse_name?: string | null;
  /** What other stores add when that store hasn't enough. */
  more_stores?: MoreStore[];
  /** Every store of the line by name, for reading. */
  from_stores?: { warehouse: number; name: string; quantity: string }[];
  quantity: string;
  unit_price: string;
  discount_percent: string;
  tax_rate: string;
  net_amount?: string;
  tax_amount?: string;
  total_amount?: string;
};

type SalesHeader = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  branch: number;
  branch_name: string;
  branch_address?: string;
  branch_phone?: string;
  customer: number;
  customer_name: string;
  customer_phone?: string;
  project?: number | null;
  project_name?: string | null;
  salesperson: number | null;
  salesperson_name: string | null;
  currency: string;
  exchange_rate: string;
  reference: string;
  notes: string;
  subtotal: string;
  tax_total: string;
  total: string;
};

/** For the staff's reference only: never printed. A PDF has its file name, a picture none. */
export type QuotationPhoto = { id: number; url: string; pdf_name?: string };

export type Quotation = SalesHeader & {
  status: "draft" | "sent" | "accepted" | "invoiced" | "expired" | "cancelled";
  is_proforma: boolean;
  frozen_warehouse: number | null;
  frozen_warehouse_name: string | null;
  valid_until: string | null;
  price_list: number | null;
  sent_at: string | null;
  invoice: number | null;
  invoice_number: string | null;
  prepared_by_name?: string | null;
  attention?: string;
  photos?: QuotationPhoto[];
  lines: SalesLine[];
};

/** One store a part of an invoice line was (or is to be) taken from: one per delivery note. */
export type TakenFrom = {
  warehouse: number;
  warehouse_name: string;
  warehouse_name_ar: string;
  quantity: string;
  delivery: number;
  delivery_number: string;
  delivery_date: string;
  status: "draft" | "posted";
};

export type InvoiceLine = SalesLine & { /** The line's own discount, without the invoice discount spread over it. */ line_discount_percent?: string; delivered_quantity?: string; returned_quantity?: string; taken_from?: TakenFrom[] };

export type Invoice = SalesHeader & {
  status: "draft" | "posted" | "partially_paid" | "paid" | "cancelled";
  /** A discount on the whole invoice as typed; `order_discount` is what it comes to. */
  order_discount_type?: "flat" | "percent";
  order_discount_value?: string;
  order_discount?: string;
  /** The delivery charge (kept as a "SHIPPING" line). */
  shipping?: string;
  staff_note?: string;
  due_date: string | null;
  warehouse: number | null;
  /** Where the invoice's undelivered goods are reserved, if they are. */
  frozen_warehouse?: number | null;
  frozen_warehouse_name?: string | null;
  amount_paid: string;
  amount_credited: string;
  amount_due: string;
  delivery_status: "not_required" | "pending" | "partial" | "delivered";
  quotation_number: string | null;
  journal_number: string | null;
  posted_at: string | null;
  lines: InvoiceLine[];
};

export type DeliveryLine = {
  product?: number;
  id?: number;
  invoice_line: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  ordered_quantity?: string;
  delivered_before?: string;
  quantity: string;
};

export type ScheduleStatus = "pending" | "scheduled" | "out" | "delivered" | "cancelled";

export type DeliveryNote = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  invoice: number;
  scheduled_date: string | null;
  scheduled_time: string | null;
  schedule_status: ScheduleStatus;
  schedule_note: string;
  invoice_number: string;
  invoice_date?: string;
  customer_name: string;
  customer_phone?: string;
  project_name?: string | null;
  prepared_by_name?: string | null;
  warehouse: number;
  warehouse_name: string;
  delivered_to: string;
  address: string;
  driver: string;
  notes: string;
  status: "draft" | "posted";
  journal_number: string | null;
  posted_at: string | null;
  lines: DeliveryLine[];
};

export type Allocation = { id?: number; invoice: number; invoice_number?: string; invoice_total?: string; invoice_due?: string; amount: string };

export type Receipt = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  branch: number;
  branch_name: string;
  customer: number;
  customer_name: string;
  method: "cash" | "knet" | "card" | "bank_transfer" | "cheque" | "link";
  journal: number;
  journal_code: string;
  reference: string;
  currency: string;
  exchange_rate: string;
  amount: string;
  allocated_amount: string;
  unallocated_amount: string;
  notes: string;
  status: "draft" | "posted";
  journal_number: string | null;
  posted_at: string | null;
  allocations: Allocation[];
};

export type CreditNoteLine = SalesLine & { invoice_line: number; restock: boolean };

export type CreditNote = SalesHeader & {
  status: "draft" | "posted";
  invoice: number;
  invoice_number: string;
  warehouse: number | null;
  reason: string;
  journal_number: string | null;
  posted_at: string | null;
  lines: CreditNoteLine[];
};

export type SalesSettings = {
  id: number;
  company: number;
  default_tax_rate: string;
  quotation_valid_days: number;
  default_payment_terms_days: number;
  max_line_discount_percent: string;
  invoice_notes: string;
};

export type CustomerBalance = { open_invoices: number; amount_due: string; advances: string; credit_limit: string };

// --- Point of sale ------------------------------------------------------------------------------

export type Register = Audited &
  Named & {
    id: number;
    company: number;
    branch: number;
    branch_name: string;
    code: string;
    warehouse: number;
    warehouse_name: string;
    price_list: number | null;
    price_list_name: string | null;
    cash_journal: number;
    cash_journal_name: string;
    card_journal: number;
    card_journal_name: string;
    walk_in_customer: number;
    walk_in_customer_name: string;
    walk_in_customer_name_ar: string;
    cash_difference_account: number | null;
    receipt_header: string;
    receipt_footer: string;
    is_active: boolean;
    open_shift: { id: number; number: string; opened_at: string; opened_by: number } | null;
  };

export type PosMethod = "cash" | "knet" | "card" | "link" | "gift_card";

export type ShiftTotals = {
  sales_count: string;
  voided_count: string;
  sales_total: string;
  refunds_total: string;
  net_total: string;
  by_method: Record<PosMethod, string>;
  expected_cash: string;
};

export type Shift = {
  id: number;
  company: number;
  register: number;
  register_code: string;
  register_name: string;
  branch: number;
  branch_name: string;
  number: string;
  status: "open" | "closed";
  opened_by: number;
  opened_by_name: string | null;
  opened_at: string;
  opening_cash: string;
  closed_by: number | null;
  closed_by_name: string | null;
  closed_at: string | null;
  closing_cash: string;
  expected_cash: string;
  cash_difference: string;
  sales_count: number;
  sales_total: string;
  refunds_total: string;
  notes: string;
  difference_entry: number | null;
  totals: ShiftTotals;
};

export type PosPayment = {
  id: number;
  method: PosMethod;
  method_label: string;
  amount: string;
  reference: string;
  receipt: number | null;
  receipt_number: string | null;
};

export type PosSaleLine = {
  product: number;
  sku: string;
  name: string;
  name_ar: string;
  uom: string;
  category_name?: string | null;
  category_name_ar?: string;
  quantity: string;
  unit_price: string;
  discount_percent: string;
  tax_rate: string;
  net_amount: string;
  tax_amount: string;
  total_amount: string;
};

export type PosSale = {
  id: number;
  company: number;
  shift: number;
  shift_number: string;
  shift_status: "open" | "closed";
  register_code: string;
  register_name: string;
  branch: number;
  branch_name: string;
  branch_address?: string;
  branch_phone?: string;
  number: string;
  date: string;
  customer: number;
  customer_name: string;
  customer_mobile: string;
  invoice: number;
  delivery: number | null;
  credit_note: number | null;
  credit_note_number: string | null;
  currency: string;
  subtotal: string;
  tax_total: string;
  total: string;
  tendered: string;
  change_given: string;
  status: "completed" | "voided";
  voided_at: string | null;
  voided_by: number | null;
  void_reason: string;
  cashier: string | null;
  receipt_header: string;
  receipt_footer: string;
  lines: PosSaleLine[];
  payments: PosPayment[];
  /** Which store each item came from; shown in the back office, never on the receipt. */
  stock_sources?: PosStockSource[];
  shipping?: string;
  is_sample?: boolean;
  sale_note?: string;
  staff_note?: string;
  payment_note?: string;
  created_at: string;
};

export type PosStockSource = { product: number; sku: string; warehouse: number; warehouse_name: string; quantity: string; delivery: string };

/** Free stock of one product in one store, for taking a big order from several stores. */
export type StoreStock = { warehouse: number; code: string; name: string; name_ar: string; branch_name: string | null; is_register_store: boolean; free: string };

export type PosProduct = {
  id: number;
  sku: string;
  barcode: string | null;
  name: string;
  name_ar: string;
  uom: string;
  allow_decimal: boolean;
  product_type: "stock" | "non_stock" | "service";
  category: number;
  brand?: number | null;
  image: string | null;
  price: string;
  stock: string | null;
};

export type PosCatalog = {
  price_list: { id: number; name: string } | null;
  currency: string;
  /** The company's VAT rate in %, so the till can show tax before checkout. */
  tax_rate: string;
  categories: { id: number; name: string; name_ar: string; image: string | null }[];
  brands?: { id: number; name: string; name_ar: string }[];
  products: PosProduct[];
};

// --- Purchasing ----------------------------------------------------------------------------------

export type PurchaseLine = {
  id?: number;
  product: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  product_type?: "stock" | "non_stock" | "service";
  description: string;
  quantity: string;
  unit_cost: string;
  discount_percent: string;
  tax_rate: string;
  net_amount?: string;
  tax_amount?: string;
  total_amount?: string;
  received_quantity?: string;
  invoiced_quantity?: string;
  receipt_line?: number | null;
  receipt_number?: string | null;
  account?: number | null;
  account_code?: string | null;
};

type PurchaseHeader = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  supplier: number;
  supplier_name: string;
  currency: string;
  exchange_rate: string;
  reference: string;
  notes: string;
  subtotal: string;
  tax_total: string;
  total: string;
};

export type PurchaseOrder = PurchaseHeader & {
  status: "draft" | "sent" | "partial" | "received" | "closed" | "cancelled";
  branch: number | null;
  branch_name: string | null;
  warehouse: number;
  warehouse_name: string;
  supplier_currency: string;
  expected_date: string | null;
  intercompany: boolean;
  receipt_status: "pending" | "partial" | "received";
  billed_amount: string;
  paid_amount: string;
  due_amount: string;
  sent_at: string | null;
  lines: PurchaseLine[];
};

export type ReceivableRow = {
  order_line: number;
  product: number;
  sku: string;
  product_name: string;
  uom: string;
  ordered_quantity: string;
  received_before: string;
  quantity: string;
};

export type BillableRow = {
  receipt_line: number;
  receipt_number: string;
  product: number;
  sku: string;
  product_name: string;
  uom: string;
  quantity: string;
  unit_cost: string;
  discount_percent: string;
  tax_rate: string;
};

export type GoodsReceiptLine = {
  id?: number;
  order_line: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  ordered_quantity?: string;
  received_before?: string;
  quantity: string;
  unit_cost?: string;
  goods_value?: string;
  invoiced_quantity?: string;
};

export type GoodsReceipt = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  order: number;
  order_number: string;
  supplier: number;
  supplier_name: string;
  warehouse: number;
  warehouse_name: string;
  supplier_reference: string;
  freight_cost: string;
  customs_cost: string;
  goods_value: string;
  notes: string;
  status: "draft" | "posted";
  journal_entry: number | null;
  journal_number: string | null;
  posted_at: string | null;
  lines: GoodsReceiptLine[];
};

export type SupplierBill = PurchaseHeader & {
  status: "draft" | "posted" | "partially_paid" | "paid" | "cancelled";
  supplier_number: string;
  due_date: string | null;
  order: number | null;
  order_number: string | null;
  amount_paid: string;
  amount_due: string;
  journal_entry: number | null;
  journal_number: string | null;
  posted_at: string | null;
  cancelled_at: string | null;
  lines: PurchaseLine[];
};

export type SupplierPayment = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  supplier: number;
  supplier_name: string;
  method: "bank_transfer" | "cheque" | "cash" | "letter_of_credit";
  journal: number;
  journal_name: string;
  reference: string;
  currency: string;
  exchange_rate: string;
  amount: string;
  allocated_amount: string;
  unallocated_amount: string;
  notes: string;
  status: "draft" | "posted";
  journal_entry: number | null;
  journal_number: string | null;
  posted_at: string | null;
  allocations: { id?: number; invoice: number; invoice_number?: string; supplier_number?: string; amount: string }[];
};

export type SupplierBalance = { open_bills: number; amount_due: string; advances: string; currency: string };

// --- Projects ------------------------------------------------------------------------------------

export type BOQLine = {
  id?: number;
  product: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  product_type?: "stock" | "non_stock" | "service";
  description: string;
  quantity: string;
  unit_price: string;
  unit_cost: string;
  amount?: string;
  issued_quantity?: string;
};

export type ProjectSummary = {
  boq_value: string;
  boq_cost: string;
  invoiced: string;
  received: string;
  outstanding: string;
  materials_cost: string;
  labour_cost: string;
  margin: string;
  margin_percent: string | null;
  reserved_units: string;
  invoice_count: number;
};

export type ProjectStatus = "lead" | "quoted" | "won" | "in_progress" | "completed" | "closed" | "lost";

export type Project = Audited &
  Named & {
    id: number;
    company: number;
    number: string;
    customer: number;
    customer_name: string;
    branch: number;
    branch_name: string;
    manager: number | null;
    manager_name: string | null;
    site_address: string;
    status: ProjectStatus;
    start_date: string | null;
    end_date: string | null;
    contract_value: string;
    retention_percent: string;
    notes: string;
    boq_value: string;
    summary?: ProjectSummary | null;
    boq?: BOQLine[];
  };

export type BOQProgress = BOQLine & { id: number; invoiced_quantity: string; issued_quantity: string };

export type MaterialIssueLine = {
  id?: number;
  boq_line: number | null;
  product: number;
  sku?: string;
  product_name?: string;
  uom?: string;
  quantity: string;
  unit_cost?: string;
  value?: string;
};

export type MaterialIssue = Audited & {
  id: number;
  company: number;
  number: string;
  date: string;
  project: number;
  project_number: string;
  project_name: string;
  customer_name: string;
  warehouse: number;
  warehouse_name: string;
  issued_to: string;
  notes: string;
  status: "draft" | "posted";
  cost_total: string;
  journal_entry: number | null;
  journal_number: string | null;
  posted_at: string | null;
  lines: MaterialIssueLine[];
};

// --- Installation --------------------------------------------------------------------------------

export type Technician = Audited &
  Named & {
    id: number;
    company: number;
    phone: string;
    user: number | null;
    branch: number | null;
    branch_name: string | null;
    skills: string;
    hourly_cost: string;
    is_active: boolean;
    open_jobs: number;
  };

export type WorkOrderStatus = "requested" | "scheduled" | "in_progress" | "completed" | "cancelled";

export type WorkOrder = Audited & {
  id: number;
  company: number;
  number: string;
  title: string;
  customer: number;
  customer_name: string;
  customer_mobile: string;
  project: number | null;
  project_number: string | null;
  project_name: string | null;
  source_invoice: number | null;
  source_invoice_number: string | null;
  branch: number;
  branch_name: string;
  site_address: string;
  contact_name: string;
  contact_phone: string;
  location_link: string;
  requested_date: string | null;
  scheduled_date: string | null;
  scheduled_time: string | null;
  duration_hours: string;
  technicians: number[];
  technician_names: string[];
  description: string;
  status: WorkOrderStatus;
  status_label: string;
  requested_by_name: string | null;
  scheduled_by_name: string | null;
  scheduled_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  completed_by_name: string | null;
  completion_notes: string;
  signed_by: string;
  signed_at: string | null;
  signature_url: string | null;
  awaiting_signature: boolean;
  labour_hours: string;
  labour_cost: string;
  cancel_reason: string;
  invoice_numbers: string[];
};

export type CalendarDay = {
  date: string;
  jobs: {
    id: number;
    number: string;
    title: string;
    customer_name: string;
    project_number: string | null;
    branch_name: string;
    time: string | null;
    duration_hours: string;
    status: WorkOrderStatus;
    signed: boolean;
    technicians: string[];
    technician_ids: number[];
    site_address: string;
  }[];
};

// --- Reports -------------------------------------------------------------------------------------

export type Dashboard = {
  currency: string;
  today: string;
  sales: {
    today: string;
    today_count: number;
    /** Sales of the month less what customers returned in it. */
    month: string;
    month_gross: string;
    month_returned: string;
    month_count: number;
    /** The month against the target of each shop the viewer works in. */
    targets: { branch: number; name: string; name_ar: string; target: string; sold: string; percent: string }[];
    previous_month: string;
    change_percent: string | null;
    series: { date: string; amount: string }[];
    by_branch: { branch: number; name: string; amount: string }[];
    top_products: { product: number; sku: string; name: string; quantity: string; amount: string }[];
  };
  receivables: { total: string; count: number; overdue: string; overdue_count: number };
  payables: { total: string; count: number; overdue: string };
  cash: { total: string; accounts: { account: number; code: string; name: string; balance: string }[] };
  stock_value: string;
  projects: { active: number; contract_value: string };
  jobs_today: number;
  open_shifts: number;
  purchase_orders: { open: number; value: string };
  /** Profit and expense are for those who may see the accounts; for others they are zero. */
  show_profit: boolean;
  periods: Record<DashboardPeriod, { sale: string; sale_return: string; purchase: string; profit: string }>;
  cash_flow: { month: string; received: string; sent: string }[];
  month_mix: { purchase: string; revenue: string; expense: string };
  yearly: { month: string; purchased: string; sold: string }[];
  recent: Record<"sales" | "purchases" | "quotations" | "payments", RecentDocument[]>;
  best_sellers: Record<"month_quantity" | "year_quantity" | "year_amount", BestSeller[]>;
};

export type DashboardPeriod = "today" | "week" | "month" | "year";
export type RecentDocument = { id: number; date: string; number: string; party: string; status: string; status_label: string; amount: string; currency: string };
export type BestSeller = { product: number; sku: string; name: string; quantity: string; amount: string };

export type ReportGroup = { code: string; name: string; name_ar: string; rows: { account: number; code: string; name: string; name_ar: string; amount: string }[]; total: string };

export type ProfitAndLoss = {
  currency: string;
  date_from: string;
  date_to: string;
  income: ReportGroup[];
  cost_of_sales: ReportGroup[];
  expenses: ReportGroup[];
  totals: { income: string; cost_of_sales: string; gross_profit: string; expenses: string; net_profit: string; gross_margin_percent: string | null };
};

export type BalanceSheet = {
  currency: string;
  as_of: string;
  assets: ReportGroup[];
  liabilities: ReportGroup[];
  equity: ReportGroup[];
  current_earnings: string;
  totals: { assets: string; liabilities: string; equity: string; liabilities_and_equity: string; balanced: boolean };
};

export type AgeingRow = { partner: number; code: string; name: string; count: number; total: string; current: string; "1_30": string; "31_60": string; "61_90": string; over_90: string };

export type Ageing = { currency: string; kind: "receivable" | "payable"; as_of: string; rows: AgeingRow[]; totals: Omit<AgeingRow, "partner" | "code" | "name" | "count"> };

export type VatReturn = {
  currency: string;
  country: string;
  tax_registration_number: string;
  date_from: string;
  date_to: string;
  sales: { standard_rated_net: string; standard_rated_tax: string; zero_rated_net: string; credit_notes_net: string; credit_notes_tax: string; by_branch: { branch: number; name: string; net: string; tax: string }[] };
  purchases: { taxable_net: string; input_tax: string; untaxed_net: string };
  totals: { output_tax: string; input_tax: string; net_payable: string };
};

// --- HR ------------------------------------------------------------------------------------------

export type HRSettings = Audited & {
  company: number;
  hr_email: string;
  weekend_days: string;
  pay_days_per_month: number;
  salary_expense_account: number | null;
  salary_payable_account: number | null;
  deductions_account: number | null;
};

export type Department = Audited & { id: number; company: number; name: string; name_ar: string; is_active: boolean; employee_count: number };

export type LeaveType = Audited & {
  id: number;
  company: number;
  code: string;
  name: string;
  name_ar: string;
  is_paid: boolean;
  uses_annual_balance: boolean;
  days_per_year: string;
  is_active: boolean;
};

export type Employee = Audited & {
  id: number;
  company: number;
  number: string;
  first_name: string;
  last_name: string;
  full_name: string;
  name_ar: string;
  email: string;
  phone: string;
  user: number | null;
  user_email: string | null;
  branch: number | null;
  branch_name: string | null;
  department: number | null;
  department_name: string | null;
  job_title: string;
  pf_number: string;
  manager: number | null;
  manager_name: string | null;
  report_count: number;
  hire_date: string;
  end_date: string | null;
  civil_id: string;
  nationality: string;
  iban: string;
  basic_salary: string;
  housing_allowance: string;
  transport_allowance: string;
  other_allowance: string;
  monthly_pay: string;
  annual_leave_days: string;
  is_active: boolean;
};

export type LeaveBalance = {
  leave_type: number;
  code: string;
  name: string;
  name_ar: string;
  is_paid: boolean;
  entitled: string | null;
  taken: string;
  pending: string;
  remaining: string | null;
};

export type HRNotification = { id: number; to: string; kind: string; subject: string; sent: boolean; error: string; created_at: string };

export type LeaveStatus = "pending" | "approved" | "rejected" | "cancelled";

export type LeaveRequest = Audited & {
  id: number;
  company: number;
  number: string;
  employee: number;
  employee_name: string;
  employee_email: string;
  leave_type: number;
  leave_type_name: string;
  leave_type_name_ar: string;
  is_paid: boolean;
  start_date: string;
  end_date: string;
  days: string;
  reason: string;
  status: LeaveStatus;
  status_label: string;
  approver: number | null;
  approver_name: string | null;
  approver_email: string | null;
  decided_by_name: string;
  decided_at: string | null;
  decided_via: string;
  decision_note: string;
  payroll_run: number | null;
  payroll_number: string | null;
  notifications: HRNotification[];
};

export type MyHR = {
  employee: { id: number; number: string; name: string; job_title: string; company: number; department: string | null; manager: string | null; manager_email: string | null } | null;
  balances: LeaveBalance[];
  requests: LeaveRequest[];
  leave_types: LeaveType[];
  approvals: LeaveRequest[];
  /** Weekend days, 0 = Monday … 6 = Sunday. */
  weekend: number[];
};

export type LeaveDecision = {
  number: string;
  company: string;
  employee: string;
  employee_email: string;
  job_title: string;
  leave_type: string;
  leave_type_ar: string;
  is_paid: boolean;
  start_date: string;
  end_date: string;
  days: string;
  reason: string;
  status: LeaveStatus;
  status_label: string;
  approver: string;
  decided_by_name: string;
  decided_at: string | null;
  decision_note: string;
  balances: LeaveBalance[];
};

export type Payslip = {
  id: number;
  run: number;
  employee: number;
  employee_name: string;
  employee_number: string;
  job_title: string;
  iban: string;
  basic: string;
  allowances: string;
  gross: string;
  paid_leave_days: string;
  unpaid_leave_days: string;
  unpaid_leave_deduction: string;
  additions: string;
  deductions: string;
  net: string;
  notes: string;
};

export type PayrollRun = Audited & {
  id: number;
  company: number;
  number: string;
  year: number;
  month: number;
  status: "draft" | "posted" | "paid";
  status_label: string;
  total_gross: string;
  total_deductions: string;
  total_additions: string;
  total_net: string;
  employee_count: number;
  journal_entry: number | null;
  journal_entry_number: string | null;
  payment_entry: number | null;
  payment_entry_number: string | null;
  posted_at: string | null;
  paid_at: string | null;
  notes: string;
  payslips: Payslip[];
};

export type SalaryChange = {
  id: number;
  employee: number;
  effective_from: string;
  basic_salary: string;
  housing_allowance: string;
  transport_allowance: string;
  other_allowance: string;
  monthly_pay: string;
  note: string;
  created_at: string;
  created_by_name: string;
};

export type SalaryRow = {
  id: number;
  company: number;
  number: string;
  full_name: string;
  job_title: string;
  department_name: string | null;
  branch_name: string | null;
  basic_salary: string;
  housing_allowance: string;
  transport_allowance: string;
  other_allowance: string;
  monthly_pay: string;
  changed_on: string | null;
  is_active: boolean;
  history: SalaryChange[];
};

export type ExpenseCategory = Audited & { id: number; company: number; code: string; name: string; name_ar: string; account: number; account_code: string; account_name: string; is_active: boolean };

export type Expense = Audited & {
  id: number; company: number; number: string; date: string; branch: number | null; branch_name: string | null;
  category: number; category_name: string; amount: string; paid_from: number; paid_from_name: string;
  attachment_url: string | null;
  reference: string; note: string; status: "posted" | "cancelled"; status_label: string;
  journal_entry: number | null; journal_number: string | null;
};

export type PurchaseReturn = PurchaseHeader & {
  status: "draft" | "posted";
  warehouse: number;
  warehouse_name: string;
  invoice: number | null;
  invoice_number: string | null;
  journal_entry: number | null;
  journal_number: string | null;
  posted_at: string | null;
  lines: PurchaseLine[];
};

export type MoneyAccount = { journal: number; code: string; name: string; name_ar: string; journal_type: "cash" | "bank"; is_active: boolean; account: number | null; account_code: string | null; balance: string };

export type MoneyTransfer = Audited & {
  id: number; company: number; number: string; date: string; from_journal: number; from_name: string; to_journal: number; to_name: string;
  amount: string; note: string; status: "posted" | "cancelled"; journal_entry: number | null; journal_number: string | null;
};

export type CustomerStatement = {
  currency: string; customer: { id: number; code: string; name: string }; date_from: string; date_to: string;
  opening: string; debit: string; credit: string; closing: string;
  rows: { date: string; kind: "invoice" | "receipt" | "return"; number: string; id: number; debit: string; credit: string; balance: string }[];
};

export type CustomerBalances = {
  currency: string; as_of: string;
  rows: { customer: number; code: string; name: string; phone: string; invoiced: string; returned: string; paid: string; balance: string }[];
  totals: { invoiced: string; returned: string; paid: string; balance: string };
};

export type TradeCalendar = {
  currency: string; kind: "sale" | "purchase"; year: number; month: number | null;
  rows: { date: string; count: number; net: string; tax: string; total: string }[];
  totals: { count: number; net: string; tax: string; total: string };
};

export type BestSellers = { currency: string; date_from: string; date_to: string; rows: { product: number; sku: string; name: string; brand: string | null; quantity: string; amount: string }[] };

type MovementRow = { product: number; sku: string; name: string; brand: string; stock: string; places: { warehouse: number; name: string; showroom: boolean; quantity: string }[]; asked: boolean };
export type FastSeller = MovementRow & { sold: string; amount: string; sold_before: string; trend: "up" | "down" | "same"; days_left: number | null; status: "ok" | "low" | "out"; suggested: string };
export type SlowSeller = MovementRow & { value: string; last_sold: string | null; days_idle: number | null; sold?: undefined };
export type ProductMovement = {
  currency: string; days: number; date_from: string; date_to: string; low_cover_days: number;
  summary: { selling: number; to_reorder: number; not_selling: number; not_selling_value: string };
  fast: FastSeller[]; alerts: FastSeller[]; slow: SlowSeller[];
};

export type WarehouseStock = { currency: string; total_value: string; rows: { warehouse: number; name: string; quantity: string; products: number; value: string }[] };

export type ShopTarget = { branch: number; name: string; name_ar: string; target: string; gross: string; returned: string; /** After returns. */ sold: string; invoices: number; percent: string };

export type SalesTargets = { shops: ShopTarget[]; currency: string; year: number; month: number; unassigned: string; rows: { user: number; name: string; target: string; sold: string; invoices: number; percent: string | null }[] };

export type CustomerGroup = Audited & { id: number; company: number; name: string; name_ar: string; discount_percent: string; is_active: boolean; customer_count: number };

export type LegacyDocument = { id: number; kind: string; number: string; date: string | null; party: string; phone?: string; warehouse: string; status: string; payment_status: string; total: string | null; paid: string | null; due: string | null; details: Record<string, string | number | null | (string | number | null)[][]> };

export type LegacyDocuments = { kinds: { kind: string; label: string; count: number }[]; warehouses: { name: string; count: number }[]; count: number; total: string; paid: string; due: string; page: number; pages: number; results: LegacyDocument[] };

export type Coupon = { id: number; company: number; code: string; discount_percent: string; valid_until: string | null; max_uses: number | null; used_count: number; is_active: boolean };

export type GiftCard = { id: number; company: number; code: string; amount: string; balance: string; customer: number | null; customer_name: string | null; expires_on: string | null; paid_into: number; paid_into_name: string; is_active: boolean; created_at: string };

// --- HR: attendance, leave report, announcements ------------------------------------------------

export type AttendanceStatus = "present" | "late" | "half_day" | "absent";

export type AttendanceRow = {
  employee: number;
  number: string;
  name: string;
  job_title: string;
  branch_name: string | null;
  department_name: string | null;
  on_leave: string | null;
  status: AttendanceStatus | null;
  check_in: string | null;
  check_out: string | null;
  note: string;
};

export type AttendanceSheet = { date: string; today: string; weekend: boolean; rows: AttendanceRow[] };

export type LeaveReportRow = {
  employee: number;
  number: string;
  pf_number: string;
  name: string;
  job_title: string;
  department_name: string | null;
  branch_name: string | null;
  entitled: string;
  adjustment: string;
  annual_taken: string;
  annual_pending: string;
  remaining: string;
  other_leave: string;
  unpaid_leave: string;
  absent: number;
  late: number;
  half_day: number;
  days_marked: number;
};

export type LeaveAdjustment = Audited & { id: number; company: number; employee: number; employee_name: string; year: number; days: string; reason: string };

export type AbsenceDay = { date: string; status: AttendanceStatus; check_in: string | null; note: string };

export type Announcement = Audited & {
  id: number;
  company: number;
  title: string;
  body: string;
  branches: number[];
  branch_names: string[];
  show_until: string | null;
  send_email: boolean;
  emailed: number;
  sender_name: string | null;
  read_count: number;
  is_read: boolean;
};
