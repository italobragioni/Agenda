"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Plus, Check, X } from "lucide-react";
import { updateAppointmentFull } from "./actions";
import { formatCents, parseCurrencyToCents } from "@/lib/money";
import {
  vehiclePriceCents,
  vehicleTypesWithPrice,
  type VehiclePricing,
} from "@/features/public-booking/vehicle";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/lib/forms";

const INPUT =
  "h-12 w-full rounded-xl border border-border bg-slate-50 px-3.5 text-[15px] text-foreground focus:border-brand focus:bg-card focus:outline-2 focus:outline-brand";

function centsToInput(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

type Service = { id: string; name: string; price_cents: number } & VehiclePricing;

export function EditAppointmentForm({
  id,
  defaults,
  services,
  vehiclePricing = false,
}: {
  id: string;
  defaults: {
    customerName: string;
    customerPhone: string;
    serviceName: string;
    price: string;
    date: string;
    time: string;
    notes: string;
    vehicle: string;
  };
  services: Service[];
  vehiclePricing?: boolean;
}) {
  const action = updateAppointmentFull.bind(null, id);
  const [state, formAction, pending] = useActionState(action, {} as ActionState);

  // Separa o serviço atual em partes (ex.: "Lavagem + Cera") e tenta casar cada
  // uma com um serviço cadastrado. O que não casar vira "extra" (preservado).
  const { initialIds, initialExtras } = useMemo(() => {
    const parts = defaults.serviceName
      .split("+")
      .map((p) => p.trim())
      .filter(Boolean);
    const ids: string[] = [];
    const used = new Set<number>();
    for (const s of services) {
      const idx = parts.findIndex(
        (p, i) => !used.has(i) && p.toLowerCase() === s.name.toLowerCase(),
      );
      if (idx >= 0) {
        ids.push(s.id);
        used.add(idx);
      }
    }
    const extras = parts.filter((_, i) => !used.has(i));
    return { initialIds: ids, initialExtras: extras };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds);
  const [extras, setExtras] = useState<string[]>(initialExtras);
  const [price, setPrice] = useState(defaults.price);
  const [vehicle, setVehicle] = useState(defaults.vehicle);

  const byId = useMemo(
    () => new Map(services.map((s) => [s.id, s])),
    [services],
  );

  // Preço de um serviço considerando o porte atual.
  function priceOf(s: Service, v: string): number {
    return v ? vehiclePriceCents(s, v) : s.price_cents;
  }

  function toggleService(s: Service) {
    const has = selectedIds.includes(s.id);
    setSelectedIds(has ? selectedIds.filter((x) => x !== s.id) : [...selectedIds, s.id]);
    const p = priceOf(s, vehicle);
    const atual = parseCurrencyToCents(price) ?? 0;
    setPrice(centsToInput(has ? Math.max(0, atual - p) : atual + p));
  }

  // Troca o porte e ajusta o valor pela diferença nos serviços já escolhidos.
  function pickVehicle(v: string) {
    const novo = vehicle === v ? "" : v;
    let atual = parseCurrencyToCents(price) ?? 0;
    for (const id of selectedIds) {
      const s = byId.get(id);
      if (!s) continue;
      atual += priceOf(s, novo) - priceOf(s, vehicle);
    }
    setVehicle(novo);
    setPrice(centsToInput(Math.max(0, atual)));
  }

  // Portes com preço próprio entre os serviços escolhidos.
  const vehicleLabels: string[] = vehiclePricing
    ? Array.from(
        new Set(
          selectedIds.flatMap((id) => {
            const s = byId.get(id);
            return s ? vehicleTypesWithPrice(s) : [];
          }),
        ),
      )
    : [];

  function removeExtra(i: number) {
    setExtras((prev) => prev.filter((_, idx) => idx !== i));
  }

  const selectedNames = selectedIds
    .map((sid) => byId.get(sid)?.name)
    .filter((n): n is string => !!n);
  const serviceName = [...selectedNames, ...extras].join(" + ");

  return (
    <form action={formAction} className="space-y-4">
      {state.error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}

      {/* Serviço e porte vão em campos escondidos (montados pelos botões). */}
      <input type="hidden" name="serviceName" value={serviceName} />
      <input type="hidden" name="vehicle" value={vehicle} />

      <div>
        <label htmlFor="customerName" className="mb-1 block text-sm font-medium text-foreground">
          Nome do cliente
        </label>
        <input id="customerName" name="customerName" defaultValue={defaults.customerName} className={INPUT} />
        {state.fieldErrors?.customerName && (
          <p className="mt-1 text-xs text-red-600">{state.fieldErrors.customerName}</p>
        )}
      </div>

      <div>
        <label htmlFor="customerPhone" className="mb-1 block text-sm font-medium text-foreground">
          WhatsApp / Celular
        </label>
        <input
          id="customerPhone"
          name="customerPhone"
          type="tel"
          inputMode="tel"
          defaultValue={defaults.customerPhone}
          placeholder="(31) 99999-9999"
          className={INPUT}
        />
        {state.fieldErrors?.customerPhone && (
          <p className="mt-1 text-xs text-red-600">{state.fieldErrors.customerPhone}</p>
        )}
      </div>

      {/* Serviços: tocar adiciona/remove; o valor soma/subtrai sozinho */}
      <div>
        <span className="mb-1 block text-sm font-medium text-foreground">Serviços</span>
        <p className="mb-2 text-xs text-muted">
          Toque para adicionar. Toque de novo (ou no X) para remover.
        </p>

        <div className="flex flex-wrap gap-2">
          {services.map((s) => {
            const on = selectedIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleService(s)}
                className={`tap inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium ${
                  on
                    ? "bg-brand text-brand-foreground"
                    : "border border-border bg-card text-foreground hover:border-brand hover:bg-slate-50"
                }`}
              >
                {on ? (
                  <Check className="h-3 w-3" aria-hidden />
                ) : (
                  <Plus className="h-3 w-3 text-brand" aria-hidden />
                )}
                {s.name} · {formatCents(s.price_cents)}
              </button>
            );
          })}
        </div>

        {/* Serviços "extras" que não estão cadastrados (preserva e deixa remover) */}
        {extras.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {extras.map((e, i) => (
              <span
                key={`${e}-${i}`}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-slate-50 px-3 py-1.5 text-xs font-medium text-foreground"
              >
                {e}
                <button
                  type="button"
                  aria-label={`Remover ${e}`}
                  onClick={() => removeExtra(i)}
                  className="tap text-red-500 hover:text-red-700"
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <span className="text-muted">Serviço: </span>
          <span className="font-medium text-foreground">
            {serviceName || "— nenhum selecionado —"}
          </span>
        </div>
        {state.fieldErrors?.serviceName && (
          <p className="mt-1 text-xs text-red-600">{state.fieldErrors.serviceName}</p>
        )}
      </div>

      {/* Porte do veículo (quando o serviço tem preço por porte) */}
      {vehicleLabels.length > 0 && (
        <div>
          <span className="mb-1 block text-sm font-medium text-foreground">
            Tipo do veículo
          </span>
          <div className="flex flex-wrap gap-2">
            {vehicleLabels.map((v) => {
              const on = vehicle === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => pickVehicle(v)}
                  className={cn(
                    "tap inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium",
                    on
                      ? "bg-brand text-brand-foreground"
                      : "border border-border bg-card text-foreground hover:border-brand hover:bg-slate-50",
                  )}
                >
                  {on && <Check className="h-3.5 w-3.5" aria-hidden />}
                  {v}
                </button>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-muted">O valor se ajusta ao porte.</p>
        </div>
      )}

      <div>
        <label htmlFor="price" className="mb-1 block text-sm font-medium text-foreground">
          Valor (R$)
        </label>
        <input
          id="price"
          name="price"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="0,00"
          className={INPUT}
        />
        {state.fieldErrors?.price && (
          <p className="mt-1 text-xs text-red-600">{state.fieldErrors.price}</p>
        )}
        <p className="mt-1 text-xs text-muted">
          O valor muda sozinho ao adicionar/remover serviços — e você pode
          ajustar na mão (ex.: desconto).
        </p>
      </div>

      <div className="flex gap-3">
        <div className="flex-1">
          <label htmlFor="date" className="mb-1 block text-sm font-medium text-foreground">
            Data
          </label>
          <input id="date" name="date" type="date" defaultValue={defaults.date} className={INPUT} />
          {state.fieldErrors?.date && (
            <p className="mt-1 text-xs text-red-600">{state.fieldErrors.date}</p>
          )}
        </div>
        <div className="flex-1">
          <label htmlFor="time" className="mb-1 block text-sm font-medium text-foreground">
            Hora
          </label>
          <input id="time" name="time" type="time" defaultValue={defaults.time} className={INPUT} />
          {state.fieldErrors?.time && (
            <p className="mt-1 text-xs text-red-600">{state.fieldErrors.time}</p>
          )}
        </div>
      </div>

      <div>
        <label htmlFor="notes" className="mb-1 block text-sm font-medium text-foreground">
          Observações (opcional)
        </label>
        <textarea
          id="notes"
          name="notes"
          rows={2}
          defaultValue={defaults.notes}
          className="w-full rounded-xl border border-border bg-slate-50 px-3.5 py-2 text-[15px] text-foreground focus:border-brand focus:bg-card focus:outline-2 focus:outline-brand"
        />
      </div>

      <div className="flex gap-2 pt-1">
        <Link
          href="/historico"
          className="tap flex h-12 flex-1 items-center justify-center rounded-xl border border-border bg-card text-sm font-semibold text-foreground hover:bg-slate-50"
        >
          Cancelar
        </Link>
        <button
          type="submit"
          disabled={pending}
          className="tap flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
        >
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          Salvar
        </button>
      </div>
    </form>
  );
}
