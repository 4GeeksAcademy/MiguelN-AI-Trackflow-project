"use client";

import { type FormEvent, useState } from "react";
import { StateMessage } from "@/components/common/StateMessage";
import { inventoryButtonClass } from "@/components/inventory/InventoryPageShell";
import { createProduct, describeInventoryError } from "@/lib/inventory";
import type { Product, Warehouse } from "@/types/inventory";

const WAREHOUSE_OPTIONS: readonly Warehouse[] = ["Monterrey", "Zaragoza"];
// Kept in step with ProductName / ProductSKU in services/inventory/schemas.py.
const NAME_MAX = 200;
const SKU_MAX = 100;

type Fields = { name: string; sku: string; warehouse: Warehouse | "" };
type FieldErrors = Partial<Record<keyof Fields, string>>;

function validate(fields: Fields): FieldErrors {
  const errors: FieldErrors = {};
  if (!fields.name.trim()) errors.name = "Enter the product name.";
  else if (fields.name.trim().length > NAME_MAX) errors.name = `Use at most ${NAME_MAX} characters.`;
  if (!fields.sku.trim()) errors.sku = "Enter the SKU.";
  else if (fields.sku.trim().length > SKU_MAX) errors.sku = `Use at most ${SKU_MAX} characters.`;
  if (!fields.warehouse) errors.warehouse = "Choose the warehouse that stocks it.";
  return errors;
}

const inputClass =
  "mt-1 block w-full rounded-xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] px-3 py-2 text-sm font-normal outline-none transition focus:border-[color:var(--brand-primary)]";

/**
 * Registers a product in one warehouse (`POST /inventory/products`). A product starts with
 * no stock: stock only ever comes from an inbound order, so the form asks for nothing else.
 * The same SKU may exist once per warehouse; the API refuses a duplicate in the same one.
 */
export function NewProductForm({ onCreated }: { onCreated: (product: Product) => void }) {
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Fields>({ name: "", sku: "", warehouse: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function update(patch: Partial<Fields>) {
    setFields((current) => ({ ...current, ...patch }));
    setErrors({});
    setFailure(null);
    setCreated(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(fields);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      return;
    }
    setSaving(true);
    try {
      const product = await createProduct({
        name: fields.name.trim(),
        sku: fields.sku.trim(),
        warehouse: fields.warehouse as Warehouse,
      });
      onCreated(product);
      setCreated(`${product.name} (${product.sku}) was added to ${product.warehouse} with no stock yet.`);
      setFields({ name: "", sku: "", warehouse: "" });
    } catch (error) {
      const described = describeInventoryError(error);
      setFailure(described.message);
      setErrors(described.fieldErrors as FieldErrors);
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className={inventoryButtonClass} onClick={() => setOpen(true)}>
        New product
      </button>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-labelledby="new-product-title"
      className="mb-5 w-full rounded-2xl border border-[color:var(--border-soft)] bg-[color:var(--surface)] p-5"
    >
      <h2 id="new-product-title" className="text-base font-semibold text-[color:var(--foreground)]">
        New product
      </h2>
      <p className="mt-1 text-sm text-slate-600">It starts with no stock; register an inbound order to receive units.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <label className="text-sm font-semibold">
          Name
          <input
            className={inputClass}
            value={fields.name}
            maxLength={NAME_MAX}
            onChange={(event) => update({ name: event.target.value })}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "new-product-name-error" : undefined}
          />
          {errors.name ? (
            <span id="new-product-name-error" className="mt-1 block text-xs font-normal text-red-700">
              {errors.name}
            </span>
          ) : null}
        </label>
        <label className="text-sm font-semibold">
          SKU
          <input
            className={`${inputClass} font-mono`}
            value={fields.sku}
            maxLength={SKU_MAX}
            onChange={(event) => update({ sku: event.target.value })}
            aria-invalid={errors.sku ? true : undefined}
            aria-describedby={errors.sku ? "new-product-sku-error" : undefined}
          />
          {errors.sku ? (
            <span id="new-product-sku-error" className="mt-1 block text-xs font-normal text-red-700">
              {errors.sku}
            </span>
          ) : null}
        </label>
        <label className="text-sm font-semibold">
          Warehouse
          <select
            className={inputClass}
            value={fields.warehouse}
            onChange={(event) => update({ warehouse: event.target.value as Warehouse | "" })}
            aria-invalid={errors.warehouse ? true : undefined}
            aria-describedby={errors.warehouse ? "new-product-warehouse-error" : undefined}
          >
            <option value="">Choose…</option>
            {WAREHOUSE_OPTIONS.map((warehouse) => (
              <option key={warehouse} value={warehouse}>
                {warehouse}
              </option>
            ))}
          </select>
          {errors.warehouse ? (
            <span id="new-product-warehouse-error" className="mt-1 block text-xs font-normal text-red-700">
              {errors.warehouse}
            </span>
          ) : null}
        </label>
      </div>
      {failure ? (
        <div role="alert" className="mt-4">
          <StateMessage tone="error">{failure}</StateMessage>
        </div>
      ) : null}
      {created ? (
        <div role="status" className="mt-4">
          <StateMessage tone="success">{created}</StateMessage>
        </div>
      ) : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={saving}
          aria-busy={saving}
          className="inline-flex min-h-11 items-center rounded-xl bg-[color:var(--brand-primary)] px-5 py-2 text-sm font-semibold text-[color:var(--on-brand)] transition hover:bg-[color:var(--brand-secondary)] disabled:opacity-60"
        >
          {saving ? "Adding…" : "Add product"}
        </button>
        <button type="button" className={inventoryButtonClass} onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
    </form>
  );
}
