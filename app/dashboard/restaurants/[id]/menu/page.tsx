"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import {
  bulkDeletePlatformRestaurantMenuItems,
  createPlatformRestaurantMenuItem,
  deletePlatformRestaurantMenuItem,
  getPlatformRestaurantMenu,
  getPlatformRestaurantMenuCategories,
  getRestaurant,
  updatePlatformRestaurantMenuItem,
  type PlatformMenuCategory,
  type PlatformMenuItem,
  type PlatformMenuItemPayload,
} from "@/lib/backend-api";
import { canManageRestaurants, getStoredAuthSession } from "@/lib/auth";

type ItemForm = { name: string; price: string; item_category_id: string; description: string; image: string; fiscal_code: string; tax_category: string; unit: string };
const emptyForm: ItemForm = { name: "", price: "", item_category_id: "", description: "", image: "", fiscal_code: "", tax_category: "", unit: "" };
const inputClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-orange-500 focus:outline-none focus:ring-2 focus:ring-orange-200";
const currency = new Intl.NumberFormat("en-NP", { style: "currency", currency: "NPR" });

function toForm(item: PlatformMenuItem): ItemForm {
  return {
    name: item.name,
    price: String(item.price),
    item_category_id: String(item.item_category_id ?? ""),
    description: item.description ?? "",
    image: item.image ?? "",
    fiscal_code: item.fiscal_code ?? "",
    tax_category: item.tax_category ?? "",
    unit: item.unit ?? "",
  };
}

export default function RestaurantMenuPage() {
  const { id } = useParams<{ id: string }>();
  const restaurantId = Number(id);
  const [restaurantName, setRestaurantName] = useState("");
  const [items, setItems] = useState<PlatformMenuItem[]>([]);
  const [categories, setCategories] = useState<PlatformMenuCategory[]>([]);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<ItemForm>(emptyForm);
  const [search, setSearch] = useState("");
  const [visibleCount, setVisibleCount] = useState(50);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [deleteRequest, setDeleteRequest] = useState<{ all: boolean; ids: number[]; count: number } | null>(null);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const allowed = canManageRestaurants(getStoredAuthSession());

  const load = useCallback(async () => {
    if (!Number.isInteger(restaurantId) || restaurantId <= 0) { setError("Invalid restaurant ID."); setLoading(false); return; }
    try {
      const options = { token: getStoredAuthSession()?.accessToken };
      const [restaurant, menu, categoryList] = await Promise.all([
        getRestaurant(restaurantId, options),
        getPlatformRestaurantMenu(restaurantId, options),
        getPlatformRestaurantMenuCategories(restaurantId, options),
      ]);
      setRestaurantName(restaurant.data.name);
      setItems(menu.data);
      setSelectedIds((current) => new Set(menu.data.filter((item) => current.has(item.id)).map((item) => item.id)));
      setCategories(categoryList.data);
      setError(null);
    } catch (value) {
      setError(value instanceof Error ? value.message : "Could not load the menu.");
    } finally { setLoading(false); }
  }, [restaurantId]);

  useEffect(() => { if (allowed) void load(); else setLoading(false); }, [allowed, load]);
  const categoryNames = useMemo(() => new Map(categories.map((category) => [category.id, category.name])), [categories]);
  const visibleItems = items.filter((item) => item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));

  function toggleSelection(itemId: number) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId); else next.add(itemId);
      return next;
    });
  }

  function requestBulkDelete(all: boolean) {
    const ids = all ? [] : [...selectedIds];
    const count = all ? items.length : ids.length;
    if (count === 0) return;
    setDeleteRequest({ all, ids, count });
    setDeleteConfirmation("");
    setError(null);
    setMessage(null);
  }

  async function removeBulk() {
    if (!deleteRequest || deleteConfirmation !== restaurantName) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const response = await bulkDeletePlatformRestaurantMenuItems(restaurantId, {
        delete_all: deleteRequest.all,
        ...(deleteRequest.all ? {} : { item_ids: deleteRequest.ids }),
        expected_count: deleteRequest.count,
      }, { token: getStoredAuthSession()?.accessToken });
      resetForm();
      setSelectedIds(new Set());
      setDeleteRequest(null);
      setDeleteConfirmation("");
      await load();
      setMessage(`${response.data.deleted_count} menu items deleted.`);
    } catch (value) { setError(value instanceof Error ? value.message : "Could not delete menu items."); }
    finally { setBusy(false); }
  }

  function beginEdit(item: PlatformMenuItem) { setEditingId(item.id); setForm(toForm(item)); setError(null); setMessage(null); }
  function resetForm() { setEditingId(null); setForm(emptyForm); }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const price = Number(form.price);
    const categoryId = Number(form.item_category_id);
    if (!form.name.trim() || !Number.isFinite(price) || price < 0 || !Number.isInteger(categoryId) || categoryId <= 0) {
      setError("Enter a name, a valid price, and a category."); return;
    }
    const payload: PlatformMenuItemPayload = {
      name: form.name.trim(), price, item_category_id: categoryId,
      description: form.description.trim() || null,
      image: form.image.trim() || null,
      fiscal_code: form.fiscal_code.trim() || null,
      tax_category: form.tax_category || null,
      unit: form.unit.trim() || null,
      ...(editingId === null ? { is_price_tax_inclusive: true } : {}),
    };
    setBusy(true); setError(null); setMessage(null);
    try {
      const options = { token: getStoredAuthSession()?.accessToken };
      if (editingId === null) await createPlatformRestaurantMenuItem(restaurantId, payload, options);
      else await updatePlatformRestaurantMenuItem(restaurantId, editingId, payload, options);
      resetForm();
      await load();
      setMessage(editingId === null ? "Menu item added." : "Menu item updated.");
    } catch (value) { setError(value instanceof Error ? value.message : "Could not save the menu item."); }
    finally { setBusy(false); }
  }

  async function remove(item: PlatformMenuItem) {
    if (!window.confirm(`Delete “${item.name}” from ${restaurantName}? This cannot be undone.`)) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      await deletePlatformRestaurantMenuItem(restaurantId, item.id, { token: getStoredAuthSession()?.accessToken });
      if (editingId === item.id) resetForm();
      setDeleteRequest(null);
      await load();
      setMessage("Menu item deleted.");
    } catch (value) { setError(value instanceof Error ? value.message : "Could not delete the menu item."); }
    finally { setBusy(false); }
  }

  if (!allowed) return <main className="p-6"><p role="alert">You do not have permission to manage restaurant menus.</p></main>;

  return <main className="flex-1 bg-[#f5f7fa] p-4 sm:p-6">
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
        <Link href={`/dashboard/restaurants/${id}`} className="text-sm font-semibold text-orange-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">← Back to restaurant</Link>
        <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">Manage menu</h1>
        <p className="mt-1 text-sm text-slate-600">{restaurantName || "Restaurant"} · Add items, update prices and details, or remove items.</p>
        <Link href={`/dashboard/restaurants/${id}/menu-import`} className="mt-3 inline-block text-sm font-semibold text-orange-700 hover:underline">Import many items</Link>
      </header>
      {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</p>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(300px,380px)]">
        <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-lg font-semibold text-slate-900">Menu items</h2><p className="text-sm text-slate-500">{items.length} items · {selectedIds.size} selected</p></div>
            <label className="text-sm font-medium text-slate-700">Search items<input type="search" name="menu-search" autoComplete="off" value={search} onChange={(event) => { setSearch(event.target.value); setVisibleCount(50); }} className={inputClass} /></label></div>
          {items.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
            <button type="button" disabled={busy || visibleItems.length === 0} onClick={() => setSelectedIds((current) => new Set([...current, ...visibleItems.map((item) => item.id)]))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 disabled:opacity-50">Select {search ? `${visibleItems.length} search results` : "all items"}</button>
            {selectedIds.size > 0 && <button type="button" disabled={busy} onClick={() => setSelectedIds(new Set())} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">Clear selection</button>}
            <button type="button" disabled={busy || selectedIds.size === 0} onClick={() => requestBulkDelete(false)} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500 disabled:opacity-50">Delete selected ({selectedIds.size})</button>
            <button type="button" disabled={busy} onClick={() => requestBulkDelete(true)} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500 disabled:opacity-50">Delete all {items.length} items</button>
          </div>}
          {deleteRequest && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
            <h3 className="font-semibold text-red-900">Confirm deletion of {deleteRequest.count} items</h3>
            <p className="mt-1 text-sm text-red-800">{deleteRequest.all ? "This includes every menu item in this restaurant, even items outside the current search or page." : "Only the selected menu items will be deleted."} Items used by active orders or growth programs will block the entire request. This cannot be undone.</p>
            <label className="mt-3 block text-sm font-medium text-red-900">Type {restaurantName} to confirm<input name="confirm-menu-deletion" autoComplete="off" value={deleteConfirmation} onChange={(event) => setDeleteConfirmation(event.target.value)} className={inputClass} /></label>
            <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy || deleteConfirmation !== restaurantName} onClick={removeBulk} className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50">{busy ? "Deleting…" : `Delete ${deleteRequest.count} items`}</button><button type="button" disabled={busy} onClick={() => setDeleteRequest(null)} className="rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">Cancel</button></div>
          </div>}
          {loading ? <p className="mt-6 text-sm text-slate-600">Loading menu…</p> : visibleItems.length === 0 ? <p className="mt-6 text-sm text-slate-600">{items.length ? "No items match your search." : "No menu items yet. Add the first item using the form."}</p> :
            <ul className="mt-4 divide-y divide-slate-200">{visibleItems.slice(0, visibleCount).map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 items-center gap-3"><label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-slate-50 focus-within:outline focus-within:outline-2 focus-within:outline-orange-500"><span className="sr-only">Select {item.name}</span><input type="checkbox" checked={selectedIds.has(item.id)} disabled={busy} onChange={() => toggleSelection(item.id)} aria-label={`Select ${item.name}`} className="h-4 w-4 accent-orange-600" /></label><div className="min-w-0"><p className="break-words font-semibold text-slate-900">{item.name}</p><p className="text-sm text-slate-600">{categoryNames.get(item.item_category_id ?? -1) ?? "Uncategorized"} · {currency.format(Number(item.price))}</p></div></div>
              <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => beginEdit(item)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 disabled:opacity-50">Edit</button><button type="button" disabled={busy} onClick={() => remove(item)} className="rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-red-500 disabled:opacity-50">Delete</button></div>
            </li>)}</ul>}
          {visibleItems.length > visibleCount && <button type="button" onClick={() => setVisibleCount((count) => count + 50)} className="mt-3 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">Show more items</button>}
        </section>
        <section className="self-start rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-lg font-semibold text-slate-900">{editingId === null ? "Add menu item" : "Edit menu item"}</h2>
          <form onSubmit={save} className="mt-4 space-y-4">
            <label className="block text-sm font-medium text-slate-700">Name<input required name="menu-item-name" autoComplete="off" maxLength={200} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className={inputClass} /></label>
            <div className="grid grid-cols-2 gap-3"><label className="block text-sm font-medium text-slate-700">Price (NPR)<input required name="menu-item-price" type="number" min="0" step="0.01" value={form.price} onChange={(event) => setForm({ ...form, price: event.target.value })} className={inputClass} /></label>
              <label className="block text-sm font-medium text-slate-700">Category<select required name="menu-item-category" value={form.item_category_id} onChange={(event) => setForm({ ...form, item_category_id: event.target.value })} className={inputClass}><option value="">Select</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div>
            {categories.length === 0 && <p className="text-sm text-amber-800">This restaurant has no categories. Create them through menu import first.</p>}
            <label className="block text-sm font-medium text-slate-700">Description<textarea rows={3} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className={inputClass} /></label>
            <label className="block text-sm font-medium text-slate-700">Image URL or asset reference<input value={form.image} onChange={(event) => setForm({ ...form, image: event.target.value })} className={inputClass} /></label>
            <details className="text-sm text-slate-700"><summary className="cursor-pointer font-semibold">Fiscal details</summary><div className="mt-3 space-y-3"><label className="block">Fiscal code<input value={form.fiscal_code} onChange={(event) => setForm({ ...form, fiscal_code: event.target.value })} className={inputClass} /></label><label className="block">Tax category<select value={form.tax_category} onChange={(event) => setForm({ ...form, tax_category: event.target.value })} className={inputClass}><option value="">None</option><option value="vat_13">VAT 13%</option><option value="exempt">Exempt</option></select></label><label className="block">Unit<input value={form.unit} onChange={(event) => setForm({ ...form, unit: event.target.value })} className={inputClass} /></label></div></details>
            <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy || loading || categories.length === 0} className="rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:opacity-50">{busy ? "Saving…" : editingId === null ? "Add item" : "Save changes"}</button>{editingId !== null && <button type="button" onClick={resetForm} disabled={busy} className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">Cancel edit</button>}</div>
          </form>
        </section>
      </div>
    </div>
  </main>;
}
