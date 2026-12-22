"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  archivePlatformOrders,
  getRestaurant,
  previewPlatformOrderArchive,
  type OrderArchivePreview,
} from "@/lib/backend-api";
import { getStoredAuthSession, isSuperadminSession } from "@/lib/auth";

const money = new Intl.NumberFormat("en-NP", { style: "currency", currency: "NPR" });
const fieldClass = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500";

export default function OrderArchivePage() {
  const { id } = useParams<{ id: string }>();
  const restaurantId = Number(id);
  const [name, setName] = useState("");
  const [timezone, setTimezone] = useState("UTC");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [preview, setPreview] = useState<(OrderArchivePreview & { date_from: string; date_to: string }) | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(() => new Set());
  const [excludedIds, setExcludedIds] = useState<Set<number>>(() => new Set());
  const [selectAll, setSelectAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const session = getStoredAuthSession();
  const allowed = session ? isSuperadminSession(session) : false;
  const selectedCount = selectAll ? Math.max(0, (preview?.eligible_count ?? 0) - excludedIds.size) : selectedIds.size;

  useEffect(() => {
    if (!allowed || !Number.isInteger(restaurantId) || restaurantId <= 0) return;
    getRestaurant(restaurantId, { token: session?.accessToken })
      .then((response) => { setName(response.data.name); setTimezone(response.data.timezone || "UTC"); })
      .catch(() => setError("Could not load restaurant details."));
  }, [allowed, restaurantId, session?.accessToken]);

  function clearSelection() {
    setSelectedIds(new Set());
    setExcludedIds(new Set());
    setSelectAll(false);
    setConfirmation("");
  }

  function updateDate(value: string, field: "from" | "to") {
    if (field === "from") setDateFrom(value); else setDateTo(value);
    setPreview(null); clearSelection(); setMessage(null);
  }

  async function loadPreview(page: number, resetSelection: boolean) {
    setError(null); setMessage(null);
    if (!dateFrom || !dateTo || dateFrom > dateTo) { setError("Choose a valid start and end date."); return; }
    setBusy(true);
    try {
      const response = await previewPlatformOrderArchive(restaurantId, {
        date_from: dateFrom, date_to: dateTo, page,
      }, { token: session?.accessToken });
      if (resetSelection || (preview && preview.eligible_count !== response.data.eligible_count)) clearSelection();
      setPreview({ ...response.data, date_from: dateFrom, date_to: dateTo });
    } catch (value) { setError(value instanceof Error ? value.message : "Could not preview orders."); }
    finally { setBusy(false); }
  }

  function toggleOrder(orderId: number) {
    if (selectAll) {
      setExcludedIds((current) => {
        const next = new Set(current);
        if (next.has(orderId)) next.delete(orderId); else next.add(orderId);
        return next;
      });
    } else {
      setSelectedIds((current) => {
        const next = new Set(current);
        if (next.has(orderId)) next.delete(orderId); else next.add(orderId);
        return next;
      });
    }
    setConfirmation("");
  }

  async function archive() {
    if (!preview || selectedCount < 1 || confirmation !== name || reason.trim().length < 10) return;
    setBusy(true); setError(null); setMessage(null);
    try {
      const response = await archivePlatformOrders(restaurantId, {
        date_from: preview.date_from, date_to: preview.date_to,
        expected_count: selectedCount, reason: reason.trim(), select_all: selectAll,
        ...(selectAll ? { exclude_ids: [...excludedIds] } : { order_ids: [...selectedIds] }),
      }, { token: session?.accessToken });
      setMessage(`${response.data.archived_count} orders archived from operational history.`);
      setPreview(null); clearSelection(); setReason("");
    } catch (value) {
      setError(value instanceof Error ? value.message : "Could not archive orders. Preview the range again.");
      setPreview(null); clearSelection();
    } finally { setBusy(false); }
  }

  function formatCreated(value: string) {
    try {
      return new Intl.DateTimeFormat("en-NP", {
        dateStyle: "medium", timeStyle: "short", timeZone: timezone,
      }).format(new Date(value));
    } catch { return value; }
  }

  if (!allowed) return <main className="p-6"><p role="alert">Superadmin access is required to archive orders.</p></main>;

  return <main className="flex-1 bg-[#f5f7fa] p-4 sm:p-6"><div className="mx-auto max-w-4xl space-y-6">
    <header className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <Link href={`/dashboard/restaurants/${id}`} className="text-sm font-semibold text-orange-700 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500">← Back to restaurant</Link>
      <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">Archive order history</h1>
      <p className="mt-1 text-sm text-slate-600">{name || "Restaurant"}</p>
    </header>

    <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
      <p className="text-sm leading-6 text-slate-700">Archived orders leave operational order lists. Sales, payments, accounting records, and direct order details remain available. Only completed, canceled, and no-show orders are eligible. The range uses the restaurant&apos;s local dates and the order creation date.</p>
      <form onSubmit={(event) => { event.preventDefault(); void loadPreview(1, true); }} className="mt-5 space-y-4"><div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-slate-700">From date<input type="date" name="archive-from" autoComplete="off" required value={dateFrom} onChange={(event) => updateDate(event.target.value, "from")} className={fieldClass} /></label>
        <label className="block text-sm font-medium text-slate-700">Through date<input type="date" name="archive-through" autoComplete="off" required min={dateFrom || undefined} value={dateTo} onChange={(event) => updateDate(event.target.value, "to")} className={fieldClass} /></label>
      </div><button disabled={busy || !name} type="submit" className="rounded-lg bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:opacity-50">{busy ? "Checking…" : "Preview orders"}</button></form>
    </section>

    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
    {message && <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</p>}

    {preview && <section className="rounded-2xl border border-amber-200 bg-white p-5 sm:p-6">
      <h2 className="text-lg font-semibold text-slate-900">{preview.eligible_count} eligible orders</h2>
      <p className="mt-1 text-sm text-slate-600">Created {preview.date_from} through {preview.date_to}. Select the orders to archive. If an eligible order changes before archiving, preview the range again.</p>
      {preview.eligible_count > 0 && <>
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy} onClick={() => { setSelectAll(true); setSelectedIds(new Set()); setExcludedIds(new Set()); setConfirmation(""); }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 disabled:opacity-50">Select all {preview.eligible_count} orders</button>
          <button type="button" disabled={busy || preview.orders.length === 0} onClick={() => {
            if (selectAll) setExcludedIds((current) => { const next = new Set(current); preview.orders.forEach((order) => next.delete(order.id)); return next; });
            else setSelectedIds((current) => new Set([...current, ...preview.orders.map((order) => order.id)]));
            setConfirmation("");
          }} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 disabled:opacity-50">Select this page</button>
          <button type="button" disabled={busy || selectedCount === 0} onClick={clearSelection} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 disabled:opacity-50">Clear selection</button>
          <span className="text-sm font-semibold text-slate-700" role="status">{selectedCount} selected</span>
        </div>

        <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">{preview.orders.map((order) => <li key={order.id} className="flex flex-wrap items-center gap-3 py-3 sm:flex-nowrap">
          <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg hover:bg-slate-50 focus-within:outline focus-within:outline-2 focus-within:outline-orange-500">
            <input type="checkbox" checked={selectAll ? !excludedIds.has(order.id) : selectedIds.has(order.id)} disabled={busy} onChange={() => toggleOrder(order.id)} aria-label={`Select order ${order.restaurant_order_id ?? order.id}`} className="h-4 w-4 accent-orange-600" />
          </label>
          <div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold text-slate-900">Order #{order.restaurant_order_id ?? order.id}{order.invoice_number ? ` · ${order.invoice_number}` : ""}</p><p className="text-xs text-slate-600">{formatCreated(order.created_at)} · {order.channel.replaceAll("_", " ")} · {order.status.replaceAll("_", " ")}</p></div>
          <span className="ml-14 text-sm font-semibold tabular-nums text-slate-900 sm:ml-0 sm:shrink-0">{money.format(order.grand_total)}</span>
        </li>)}</ul>

        <div className="mt-3 flex items-center justify-between gap-3 text-sm text-slate-700"><span>Page {preview.page} of {Math.ceil(preview.eligible_count / preview.page_size)}</span><div className="flex gap-2"><button type="button" disabled={busy || preview.page <= 1} onClick={() => void loadPreview(preview.page - 1, false)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 disabled:opacity-50">Previous</button><button type="button" disabled={busy || preview.page * preview.page_size >= preview.eligible_count} onClick={() => void loadPreview(preview.page + 1, false)} className="rounded-lg border border-slate-300 px-3 py-2 font-semibold hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-orange-500 disabled:opacity-50">Next</button></div></div>

        {selectedCount > 0 && <div className="mt-6 border-t border-slate-200 pt-5 space-y-4">
          <label className="block text-sm font-medium text-slate-700">Reason for archiving<textarea name="archive-reason" autoComplete="off" maxLength={500} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className={fieldClass} /></label>
          <label className="block text-sm font-medium text-slate-700">Type {name} to confirm<input name="archive-confirmation" autoComplete="off" value={confirmation} onChange={(event) => setConfirmation(event.target.value)} className={fieldClass} /></label>
          <button type="button" disabled={busy || confirmation !== name || reason.trim().length < 10} onClick={archive} className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:opacity-50">{busy ? "Archiving…" : `Archive ${selectedCount} selected orders`}</button>
        </div>}
      </>}
    </section>}
  </div></main>;
}
