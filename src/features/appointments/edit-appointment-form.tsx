"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Loader2, Plus } from "lucide-react";
import { updateAppointmentFull } from "./actions";
import { formatCents, parseCurrencyToCents } from "@/lib/money";
import type { ActionState } from "@/lib/forms";

const INPUT =
  "h-12 w-full rounded-xl border border-border bg-slate-50 px-3.5 text-[15px] text-foreground focus:border-brand focus:bg-card focus:outline-2 focus:outline-brand";

function centsToInput(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function EditAppointmentForm({
  id,
  defaults,
  services,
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
  };
  services: { id: string; name: string; price_cents: number }[];
}) {
  const action = updateAppointmentFull.bind(null, id);
  const [state, formAction, pending] = useActionState(action, {} as ActionState);

  const [serviceName, setServiceName] = useState(defaults.serviceName);
  const [price, setPrice] = useState(defaults.price);

  function addService(s: { name: string; price_cents: number }) {
    setServiceName((cur) => (cur.trim() === "" ? s.name : `${cur.trim()} + ${s.name}`));
    setPrice((cur) => {
      const atual = parseCurrencyToCents(cur) ?? 0;
      return centsToInput(atual + s.price_cents);
    });
  }

  return (
    <form action={formAction} className="space-y-4">
      {state.error && (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}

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

      <div>
        <label htmlFor="serviceName" className="mb-1 block text-sm font-medium text-foreground">
          Serviço
        </label>
        <input
          id="serviceName"
          name="serviceName"
          value={serviceName}
          onChange={(e) => setServiceName(e.target.value)}
          placeholder="Ex.: Lavagem completa + Cera"
          className={INPUT}
        />
        {state.fieldErrors?.serviceName && (
          <p className="mt-1 text-xs text-red-600">{state.fieldErrors.serviceName}</p>
        )}

        {services.length > 0 && (
          <div className="mt-2">
            <p className="mb-1.5 text-xs text-muted">
              Toque para adicionar um serviço cadastrado:
            </p>
            <div className="flex flex-wrap gap-2">
              {services.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => addService(s)}
                  className="tap inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:border-brand hover:bg-slate-50"
                >
                  <Plus className="h-3 w-3 text-brand" aria-hidden />
                  {s.name} · {formatCents(s.price_cents)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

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
          Ao adicionar um serviço, o valor é somado automaticamente (você pode
          ajustar).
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
