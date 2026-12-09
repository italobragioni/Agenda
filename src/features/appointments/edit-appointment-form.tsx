"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { updateAppointmentFull } from "./actions";
import type { ActionState } from "@/lib/forms";

const INPUT =
  "h-12 w-full rounded-xl border border-border bg-slate-50 px-3.5 text-[15px] text-foreground focus:border-brand focus:bg-card focus:outline-2 focus:outline-brand";

export function EditAppointmentForm({
  id,
  defaults,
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
}) {
  const action = updateAppointmentFull.bind(null, id);
  const [state, formAction, pending] = useActionState(action, {} as ActionState);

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
          defaultValue={defaults.serviceName}
          placeholder="Ex.: Lavagem completa + Cera"
          className={INPUT}
        />
        {state.fieldErrors?.serviceName && (
          <p className="mt-1 text-xs text-red-600">{state.fieldErrors.serviceName}</p>
        )}
        <p className="mt-1 text-xs text-muted">
          Para acrescentar um serviço, escreva tudo junto e ajuste o valor.
        </p>
      </div>

      <div>
        <label htmlFor="price" className="mb-1 block text-sm font-medium text-foreground">
          Valor (R$)
        </label>
        <input id="price" name="price" inputMode="decimal" defaultValue={defaults.price} placeholder="0,00" className={INPUT} />
        {state.fieldErrors?.price && (
          <p className="mt-1 text-xs text-red-600">{state.fieldErrors.price}</p>
        )}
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
