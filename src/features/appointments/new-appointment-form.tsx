"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Check, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { createAppointmentByOwner } from "./actions";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/ui/form-field";
import { SubmitButton } from "@/components/ui/submit-button";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { formatPhone } from "@/lib/phone";
import { formatCents } from "@/lib/money";
import {
  vehiclePriceCents,
  vehicleTypesWithPrice,
  type VehiclePricing,
} from "@/features/public-booking/vehicle";
import type { ActionState } from "@/lib/forms";

interface ServiceOption extends VehiclePricing {
  id: string;
  name: string;
  price_cents: number;
  duration_minutes: number;
}

interface CustomerSuggestion {
  id: string;
  name: string;
  phone: string;
}

function centsToInput(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function NewAppointmentForm({
  services,
  today,
  vehiclePricing = false,
}: {
  services: ServiceOption[];
  today: string;
  vehiclePricing?: boolean;
}) {
  const [state, formAction] = useActionState(
    createAppointmentByOwner,
    {} as ActionState,
  );
  const fe = state.fieldErrors ?? {};

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [vehicle, setVehicle] = useState<string>("");
  const [date, setDate] = useState(today);
  const [price, setPrice] = useState("");
  const [time, setTime] = useState("");
  // Atendimento avulso (cliente que chega sem marcar).
  const [avulso, setAvulso] = useState(false);
  const [finalizado, setFinalizado] = useState(true);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [suggestions, setSuggestions] = useState<CustomerSuggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  const [idempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : String(Date.now()),
  );

  // Duração total dos serviços escolhidos.
  const totalDuration = selectedIds.reduce((sum, id) => {
    const svc = services.find((s) => s.id === id);
    return sum + (svc?.duration_minutes ?? 0);
  }, 0);

  // Portes (Sedan, Hatch...) com preço próprio entre os serviços escolhidos.
  const vehicleLabels: string[] = vehiclePricing
    ? Array.from(
        new Set(
          selectedIds.flatMap((id) => {
            const svc = services.find((s) => s.id === id);
            return svc ? vehicleTypesWithPrice(svc) : [];
          }),
        ),
      )
    : [];

  // Recalcula o preço quando muda os serviços ou o porte (considera o porte).
  useEffect(() => {
    // Se o porte escolhido não está mais disponível, limpa.
    if (vehicle && !vehicleLabels.includes(vehicle)) {
      setVehicle("");
      return;
    }
    if (selectedIds.length === 0) return;
    const cents = selectedIds.reduce((sum, id) => {
      const svc = services.find((s) => s.id === id);
      if (!svc) return sum;
      return sum + (vehicle ? vehiclePriceCents(svc, vehicle) : svc.price_cents);
    }, 0);
    setPrice(centsToInput(cents));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIds, vehicle]);

  // Adiciona/remove um serviço.
  function toggleService(id: string) {
    const has = selectedIds.includes(id);
    setSelectedIds(has ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]);
    setTime("");
  }

  // Busca horários disponíveis quando há serviço(s) + data.
  useEffect(() => {
    if (selectedIds.length === 0 || !date || avulso) {
      setSlots(null);
      return;
    }
    let cancelled = false;
    setLoadingSlots(true);
    setSlots(null);
    fetch(
      `/api/disponibilidade?serviceId=${encodeURIComponent(selectedIds[0])}&date=${date}&minutes=${totalDuration}`,
    )
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setSlots(Array.isArray(data.slots) ? data.slots : []);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingSlots(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedIds, totalDuration, date, avulso]);

  // Autocompletar cliente pelo nome digitado.
  useEffect(() => {
    const term = customerName.trim();
    if (term.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("customers")
        .select("id, name, phone")
        .ilike("name", `%${term}%`)
        .limit(5);
      if (!cancelled) setSuggestions((data ?? []) as CustomerSuggestion[]);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerName]);

  function pickCustomer(c: CustomerSuggestion) {
    setCustomerName(c.name);
    setCustomerPhone(formatPhone(c.phone));
    setShowSuggestions(false);
  }

  if (services.length === 0) {
    return (
      <Alert tone="info">
        Você precisa cadastrar ao menos um serviço ativo antes de criar
        agendamentos.{" "}
        <Link href="/servicos/novo" className="font-medium underline">
          Cadastrar serviço
        </Link>
      </Alert>
    );
  }

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error && <Alert tone="error">{state.error}</Alert>}

      {/* Campos ocultos com os valores controlados */}
      {selectedIds.map((id) => (
        <input key={id} type="hidden" name="serviceIds" value={id} />
      ))}
      <input type="hidden" name="time" value={time} />
      <input type="hidden" name="vehicle" value={vehicle} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <input type="hidden" name="avulso" value={avulso ? "1" : ""} />
      <input type="hidden" name="finalizado" value={finalizado ? "1" : ""} />

      <FormField label="Serviços" htmlFor="service-group" error={fe.serviceId}>
        <div id="service-group" className="flex flex-wrap gap-2">
          {services.map((s) => {
            const on = selectedIds.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => toggleService(s.id)}
                className={cn(
                  "tap inline-flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium",
                  on
                    ? "bg-brand text-brand-foreground"
                    : "border border-border bg-card text-foreground hover:border-brand hover:bg-slate-50",
                )}
              >
                {on ? (
                  <Check className="h-3.5 w-3.5" aria-hidden />
                ) : (
                  <Plus className="h-3.5 w-3.5 text-brand" aria-hidden />
                )}
                {s.name} · {formatCents(s.price_cents)}
              </button>
            );
          })}
        </div>
        {selectedIds.length > 0 && (
          <p className="mt-2 text-xs text-muted">
            {selectedIds.length}{" "}
            {selectedIds.length === 1 ? "serviço" : "serviços"} · {totalDuration}{" "}
            min no total
          </p>
        )}
      </FormField>

      {/* Porte do veículo (Sedan, Hatch...) — só quando o serviço tem preço por porte */}
      {vehicleLabels.length > 0 && (
        <FormField label="Tipo do veículo" htmlFor="vehicle-group">
          <div id="vehicle-group" className="flex flex-wrap gap-2">
            {vehicleLabels.map((v) => {
              const on = vehicle === v;
              return (
                <button
                  key={v}
                  type="button"
                  onClick={() => setVehicle(on ? "" : v)}
                  className={cn(
                    "tap inline-flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium",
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
          <p className="mt-1 text-xs text-muted">
            O valor se ajusta ao porte escolhido.
          </p>
        </FormField>
      )}

      {/* Atendimento avulso (cliente que chega sem marcar) */}
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-slate-50 px-3 py-3">
        <input
          type="checkbox"
          checked={avulso}
          onChange={(e) => {
            setAvulso(e.target.checked);
            if (e.target.checked) setTime("");
          }}
          className="mt-0.5 h-5 w-5 rounded border-border accent-[var(--brand)]"
        />
        <span className="text-sm">
          <span className="font-medium text-foreground">
            Atendimento avulso (sem horário)
          </span>
          <span className="block text-xs text-muted">
            Para o cliente que chega sem agendar. Só lança na agenda, sem
            escolher horário.
          </span>
        </span>
      </label>

      <FormField
        label={avulso ? "Data do atendimento" : "Data"}
        htmlFor="date"
        error={fe.date}
      >
        <Input
          id="date"
          name="date"
          type="date"
          value={date}
          min={avulso ? undefined : today}
          onChange={(e) => {
            setDate(e.target.value);
            setTime("");
          }}
          required
        />
      </FormField>

      {avulso ? (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-card px-3 py-3">
          <input
            type="checkbox"
            checked={finalizado}
            onChange={(e) => setFinalizado(e.target.checked)}
            className="mt-0.5 h-5 w-5 rounded border-border accent-[var(--brand)]"
          />
          <span className="text-sm">
            <span className="font-medium text-foreground">
              Já finalizado (conta no faturamento)
            </span>
            <span className="block text-xs text-muted">
              Marque se o serviço já foi feito/pago. Desmarcado, fica como
              “Agendado” para você finalizar depois.
            </span>
          </span>
        </label>
      ) : (
        <FormField label="Horário" htmlFor="time-group" error={fe.time}>
          {selectedIds.length === 0 ? (
            <p className="text-sm text-muted">Selecione um serviço primeiro.</p>
          ) : loadingSlots ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Buscando horários...
            </p>
          ) : slots && slots.length > 0 ? (
            <div id="time-group" className="grid grid-cols-4 gap-2">
              {slots.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTime(s)}
                  className={cn(
                    "h-10 rounded-lg border text-sm font-medium transition-colors",
                    time === s
                      ? "border-brand bg-brand text-brand-foreground"
                      : "border-border bg-card text-foreground hover:border-brand",
                  )}
                >
                  {s}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">
              Nenhum horário disponível nesse dia.
            </p>
          )}
        </FormField>
      )}

      <div className="relative">
        <FormField label="Cliente" htmlFor="customerName" error={fe.customerName}>
          <Input
            id="customerName"
            name="customerName"
            value={customerName}
            onChange={(e) => {
              setCustomerName(e.target.value);
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            autoComplete="off"
            placeholder="Nome do cliente"
            required
          />
        </FormField>
        {showSuggestions && suggestions.length > 0 && (
          <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-border bg-card shadow-lg">
            {suggestions.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => pickCustomer(c)}
                  className="flex w-full flex-col items-start px-3 py-2 text-left hover:bg-slate-50"
                >
                  <span className="text-sm font-medium text-foreground">
                    {c.name}
                  </span>
                  <span className="text-xs text-muted">
                    {formatPhone(c.phone)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <FormField
        label="Telefone / WhatsApp"
        htmlFor="customerPhone"
        error={fe.customerPhone}
      >
        <Input
          id="customerPhone"
          name="customerPhone"
          type="tel"
          inputMode="tel"
          value={customerPhone}
          onChange={(e) => setCustomerPhone(e.target.value)}
          placeholder="(31) 99999-9999"
          required
        />
      </FormField>

      <FormField
        label="Valor (R$)"
        htmlFor="price"
        error={fe.price}
        hint="Preenchido pelo serviço; você pode ajustar."
      >
        <Input
          id="price"
          name="price"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="0,00"
        />
      </FormField>

      <FormField label="Observação (opcional)" htmlFor="notes">
        <Textarea id="notes" name="notes" rows={2} />
      </FormField>

      <div className="flex gap-3 pt-2">
        <Link href="/agenda" className="flex-1">
          <Button type="button" variant="secondary" fullWidth>
            Cancelar
          </Button>
        </Link>
        <SubmitButton fullWidth className="flex-1" pendingText="Salvando...">
          {avulso ? "Lançar atendimento" : "Salvar agendamento"}
        </SubmitButton>
      </div>
    </form>
  );
}
