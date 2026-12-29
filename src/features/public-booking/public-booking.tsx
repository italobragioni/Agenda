"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Clock,
  Loader2,
  CheckCircle2,
  Check,
  CalendarPlus,
  MessageCircle,
  Car,
  Truck,
  Bike,
  Copy,
  QrCode,
} from "lucide-react";
import { createPublicBooking, type PublicBookingResult } from "./actions";
import {
  vehiclePriceCents,
  fromPriceCents,
  hasVehicleVariation,
  vehicleTypesWithPrice,
} from "./vehicle";
import { formatCents } from "@/lib/money";
import { formatDateBR, formatTimeBR, WEEKDAY_LABELS } from "@/lib/datetime";
import { whatsappLink } from "@/lib/phone";
import { buildIcs, icsDataUrl } from "@/lib/ics";
import { trackMeta } from "@/components/analytics/meta-pixel";

interface Service {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  price_moto_pequena_cents?: number | null;
  price_moto_grande_cents?: number | null;
  price_hatch_cents?: number | null;
  price_sedan_cents?: number | null;
  price_suv_cents?: number | null;
  price_caminhonete_cents?: number | null;
  duration_minutes: number;
}
interface Day {
  date: string;
  weekday: number;
  open: boolean;
}

type Step = "service" | "vehicle" | "date" | "time" | "details" | "success";

const VEHICLES: { label: string; icon: typeof Car }[] = [
  { label: "Moto Pequena", icon: Bike },
  { label: "Moto Grande", icon: Bike },
  { label: "Hatch", icon: Car },
  { label: "Sedan", icon: Car },
  { label: "SUV", icon: Car },
  { label: "Caminhonete", icon: Truck },
];

export function PublicBooking({
  slug,
  businessName,
  businessLogoUrl,
  businessWhatsapp,
  services,
  days,
  tz,
}: {
  slug: string;
  businessName: string;
  businessLogoUrl?: string | null;
  businessWhatsapp: string | null;
  services: Service[];
  days: Day[];
  tz: string;
}) {
  const [step, setStep] = useState<Step>("service");
  const [selected, setSelected] = useState<Service[]>([]);
  const [vehicle, setVehicle] = useState<string>("");
  const [date, setDate] = useState<string>("");
  const [month, setMonth] = useState<string>(""); // "YYYY-MM" selecionado
  const [time, setTime] = useState<string>("");
  const [slots, setSlots] = useState<string[] | null>(null);
  const [loadingSlots, setLoadingSlots] = useState(false);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [car, setCar] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<PublicBookingResult["booking"]>();
  const [pixCopied, setPixCopied] = useState(false);

  async function copyPix(text: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback para navegadores sem clipboard API.
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand("copy");
      } catch {}
      document.body.removeChild(ta);
    }
    setPixCopied(true);
    setTimeout(() => setPixCopied(false), 2500);
  }

  const [idempotencyKey] = useState<string>(() =>
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : String(Date.now()),
  );

  // Totais dos serviços escolhidos.
  const totalDuration = selected.reduce((s, x) => s + x.duration_minutes, 0);
  const combinedName = selected.map((s) => s.name).join(" + ");
  const totalPrice = selected.reduce(
    (sum, x) => sum + vehiclePriceCents(x, vehicle),
    0,
  );

  // Portes com preço preenchido (união dos serviços escolhidos).
  const vehicleLabels: string[] = Array.from(
    new Set(selected.flatMap((s) => vehicleTypesWithPrice(s))),
  );
  const vehicleOptions = VEHICLES.filter((v) =>
    vehicleLabels.includes(v.label),
  );

  // Busca horários ao entrar no passo de horário.
  useEffect(() => {
    if (step !== "time" || selected.length === 0 || !date) return;
    let cancelled = false;
    setLoadingSlots(true);
    setSlots(null);
    fetch(
      `/api/public/disponibilidade?slug=${encodeURIComponent(slug)}&serviceId=${selected[0].id}&date=${date}&minutes=${totalDuration}`,
    )
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled) setSlots(Array.isArray(d.slots) ? d.slots : []);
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
  }, [step, selected, totalDuration, date, slug]);

  const availableDays = days.filter((d) => d.open);

  // Meses disponíveis (até ~6 meses à frente), para o seletor de mês.
  const MONTHS_PT = [
    "Janeiro",
    "Fevereiro",
    "Março",
    "Abril",
    "Maio",
    "Junho",
    "Julho",
    "Agosto",
    "Setembro",
    "Outubro",
    "Novembro",
    "Dezembro",
  ];
  const monthKeys = Array.from(
    new Set(availableDays.map((d) => d.date.slice(0, 7))),
  );
  const activeMonth = month && monthKeys.includes(month) ? month : monthKeys[0];
  function monthLabel(key: string) {
    const [y, m] = key.split("-");
    return `${MONTHS_PT[Number(m) - 1]} ${y}`;
  }
  const daysOfMonth = availableDays.filter(
    (d) => d.date.slice(0, 7) === activeMonth,
  );

  function dayLabel(d: Day) {
    const [, m, day] = d.date.split("-");
    return `${WEEKDAY_LABELS[d.weekday].slice(0, 3)} ${day}/${m}`;
  }

  async function confirm() {
    if (selected.length === 0) return;
    setSubmitting(true);
    setError(undefined);
    const res = await createPublicBooking({
      slug,
      serviceIds: selected.map((s) => s.id),
      vehicle,
      car,
      date,
      time,
      customerName: name,
      customerPhone: phone,
      idempotencyKey,
    });
    setSubmitting(false);
    if (res.ok && res.booking) {
      setResult(res.booking);
      setStep("success");
      // Evento de conversão: cliente concluiu um agendamento.
      trackMeta("Schedule", {
        currency: "BRL",
        value: res.booking.priceCents / 100,
        content_name: res.booking.serviceName,
      });
    } else {
      setError(res.error ?? "Não foi possível concluir.");
      // Se o horário foi ocupado, volta para escolher outro.
      if (res.error?.includes("reservado")) setStep("time");
    }
  }

  // ---- Cabeçalho com voltar ----
  const canGoBack = step !== "service" && step !== "success";
  function goBack() {
    if (step === "vehicle") setStep("service");
    else if (step === "date")
      setStep(vehicleLabels.length > 0 ? "vehicle" : "service");
    else if (step === "time") setStep("date");
    else if (step === "details") setStep("time");
  }

  return (
    <div className="mx-auto w-full max-w-md px-4 py-6">
      {/* Cabeçalho do estabelecimento */}
      {step !== "success" && (
        <div className="mb-6 text-center">
          {businessLogoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={businessLogoUrl}
              alt={businessName}
              className="mx-auto mb-3 h-20 w-auto object-contain"
            />
          )}
          <h1 className="text-xl font-semibold text-foreground">
            {businessName}
          </h1>
          <p className="mt-1 text-sm text-muted">Agende seu horário</p>
        </div>
      )}

      {canGoBack && (
        <button
          type="button"
          onClick={goBack}
          className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
      )}

      <div key={step} className="step-enter">
      {/* PASSO 1 — SERVIÇO */}
      {step === "service" && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            Escolha os serviços
          </h2>
          <p className="-mt-2 text-xs text-muted">
            Você pode marcar mais de um.
          </p>
          {services.length === 0 && (
            <p className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted">
              Nenhum serviço disponível no momento.
            </p>
          )}
          {services.map((s) => {
            const checked = selected.some((x) => x.id === s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() =>
                  setSelected((cur) =>
                    checked
                      ? cur.filter((x) => x.id !== s.id)
                      : [...cur, s],
                  )
                }
                className={`tap flex w-full items-center justify-between gap-3 rounded-2xl border bg-card p-4 text-left ${
                  checked
                    ? "border-brand ring-1 ring-brand"
                    : "border-border hover:border-brand"
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                      checked
                        ? "border-brand bg-brand text-brand-foreground"
                        : "border-border"
                    }`}
                  >
                    {checked && <Check className="h-3.5 w-3.5" aria-hidden />}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {s.name}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                      <Clock className="h-3 w-3" /> {s.duration_minutes} min
                    </p>
                  </div>
                </div>
                <span className="shrink-0 text-right">
                  {hasVehicleVariation(s) && (
                    <span className="block text-[10px] font-normal text-muted">
                      a partir de
                    </span>
                  )}
                  <span className="font-semibold text-brand">
                    {formatCents(
                      hasVehicleVariation(s) ? fromPriceCents(s) : s.price_cents,
                    )}
                  </span>
                </span>
              </button>
            );
          })}

          {selected.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setVehicle("");
                setStep(vehicleLabels.length > 0 ? "vehicle" : "date");
              }}
              className="tap sticky bottom-3 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-base font-medium text-brand-foreground shadow-soft hover:bg-brand-hover"
            >
              Continuar · {selected.length}{" "}
              {selected.length === 1 ? "serviço" : "serviços"}
            </button>
          )}
        </div>
      )}

      {/* PASSO 2 — TIPO DE VEÍCULO */}
      {step === "vehicle" && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            Qual o tipo do veículo?
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {vehicleOptions.map((v) => (
              <button
                key={v.label}
                type="button"
                onClick={() => {
                  setVehicle(v.label);
                  setStep("date");
                }}
                className="tap flex flex-col items-center gap-2 rounded-2xl border border-border bg-card px-3 py-5 text-sm font-medium text-foreground hover:border-brand"
              >
                <v.icon className="h-7 w-7 text-brand" />
                {v.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* PASSO 3 — DATA */}
      {step === "date" && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            Escolha o dia
          </h2>
          {availableDays.length === 0 ? (
            <p className="text-sm text-muted">
              Nenhum dia disponível para agendamento.
            </p>
          ) : (
            <>
              {/* Seletor de mês (até ~6 meses à frente) */}
              {monthKeys.length > 1 && (
                <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
                  {monthKeys.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setMonth(key)}
                      className={`tap shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${
                        key === activeMonth
                          ? "bg-brand text-brand-foreground"
                          : "border border-border bg-card text-foreground hover:border-brand"
                      }`}
                    >
                      {monthLabel(key)}
                    </button>
                  ))}
                </div>
              )}

              {daysOfMonth.length === 0 ? (
                <p className="text-sm text-muted">
                  Nenhum dia disponível neste mês.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {daysOfMonth.map((d) => (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => {
                        setDate(d.date);
                        setTime("");
                        setStep("time");
                      }}
                      className="tap rounded-xl border border-border bg-card px-2 py-3 text-sm font-medium text-foreground hover:border-brand"
                    >
                      {dayLabel(d)}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* PASSO 3 — HORÁRIO */}
      {step === "time" && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            Escolha o horário
          </h2>
          {loadingSlots ? (
            <p className="flex items-center gap-2 text-sm text-muted">
              <Loader2 className="h-4 w-4 animate-spin" /> Buscando horários...
            </p>
          ) : slots && slots.length > 0 ? (
            <div className="grid grid-cols-4 gap-2">
              {slots.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setTime(s);
                    setStep("details");
                  }}
                  className="tap h-11 rounded-lg border border-border bg-card text-sm font-medium text-foreground hover:border-brand"
                >
                  {s}
                </button>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted">
              Nenhum horário disponível nesse dia. Tente outro.
            </p>
          )}
        </div>
      )}

      {/* PASSO 4 — DADOS */}
      {step === "details" && selected.length > 0 && (
        <div className="space-y-4">
          <h2 className="text-sm font-semibold text-foreground">Seus dados</h2>

          {/* Resumo */}
          <div className="rounded-xl bg-slate-50 p-3 text-sm">
            <p className="font-medium text-foreground">{combinedName}</p>
            {vehicle && <p className="mt-0.5 text-muted">Veículo: {vehicle}</p>}
            <p className="mt-0.5 text-muted">
              {formatDateBR(`${date}T12:00:00Z`, "UTC")} às {time} ·{" "}
              {totalDuration} min · {formatCents(totalPrice)}
            </p>
          </div>

          {error && (
            <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </p>
          )}

          <div>
            <label
              htmlFor="pb-name"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Nome
            </label>
            <input
              id="pb-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-card px-3 focus:border-brand focus:outline-2 focus:outline-brand"
              placeholder="Seu nome"
            />
          </div>

          <div>
            <label
              htmlFor="pb-phone"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              WhatsApp
            </label>
            <input
              id="pb-phone"
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-card px-3 focus:border-brand focus:outline-2 focus:outline-brand"
              placeholder="(31) 99999-9999"
            />
          </div>

          <div>
            <label
              htmlFor="pb-car"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Carro
            </label>
            <input
              id="pb-car"
              value={car}
              onChange={(e) => setCar(e.target.value)}
              className="h-11 w-full rounded-xl border border-border bg-card px-3 focus:border-brand focus:outline-2 focus:outline-brand"
              placeholder="Ex.: Gol prata, placa ABC-1234"
            />
          </div>

          <button
            type="button"
            onClick={confirm}
            disabled={submitting}
            className="tap flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-base font-medium text-brand-foreground hover:bg-brand-hover disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? "Confirmando..." : "Confirmar agendamento"}
          </button>
        </div>
      )}

      {/* PASSO 5 — SUCESSO */}
      {step === "success" && result && (
        <div className="text-center">
          <div className="ring-pulse check-pop relative mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-green-600">
            <CheckCircle2 className="relative h-9 w-9" />
          </div>
          <h1 className="text-xl font-semibold text-foreground">
            Agendamento confirmado! 🚗
          </h1>
          <div className="mx-auto mt-5 max-w-xs rounded-2xl border border-border bg-card p-5 text-left">
            <p className="font-medium text-foreground">{result.serviceName}</p>
            {vehicle && (
              <p className="mt-1 text-sm text-muted">Veículo: {vehicle}</p>
            )}
            <p className="mt-1 text-sm text-muted">
              {formatDateBR(result.startAtIso, tz)} às{" "}
              {formatTimeBR(result.startAtIso, tz)}
            </p>
            <p className="mt-1 text-sm text-muted">
              {result.durationMinutes} min · {formatCents(result.priceCents)}
            </p>
          </div>

          {/* PAGAMENTO POR PIX */}
          {result.pix && (
            <div className="mx-auto mt-5 max-w-xs rounded-2xl border border-brand/30 bg-brand-soft p-5 text-left">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <QrCode className="h-4 w-4 text-brand" aria-hidden />
                Pague com Pix
              </p>
              <p className="mt-1 text-sm text-muted">
                Valor:{" "}
                <span className="font-semibold text-foreground">
                  {formatCents(result.priceCents)}
                </span>
              </p>

              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={result.pix.qrDataUrl}
                alt="QR Code do Pix"
                className="mx-auto mt-3 h-44 w-44 rounded-lg bg-white p-2"
              />

              <button
                type="button"
                onClick={() => copyPix(result.pix!.payload)}
                className="tap mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
              >
                {pixCopied ? (
                  <>
                    <Check className="h-4 w-4" /> Código copiado!
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" /> Copiar código Pix
                  </>
                )}
              </button>
              <p className="mt-2 break-all text-[11px] leading-snug text-muted">
                Chave: {result.pix.key}
              </p>

              {/* Mensagem destacada: enviar o comprovante */}
              <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 p-3">
                <p className="text-sm font-semibold text-amber-900">
                  Importante
                </p>
                <p className="mt-0.5 text-xs leading-snug text-amber-800">
                  Após o pagamento, envie o comprovante no WhatsApp
                  {businessWhatsapp ? "" : " do estabelecimento"} ou mostre na
                  hora de pegar o carro.
                </p>
                {businessWhatsapp && (
                  <a
                    href={whatsappLink(
                      businessWhatsapp,
                      `Olá! Acabei de agendar ${result.serviceName} e segue o comprovante do Pix (${formatCents(result.priceCents)}).`,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tap mt-2 flex h-10 items-center justify-center gap-2 rounded-lg bg-green-600 text-sm font-semibold text-white hover:bg-green-700"
                  >
                    <MessageCircle className="h-4 w-4" /> Enviar comprovante
                  </a>
                )}
              </div>
            </div>
          )}

          <div className="mx-auto mt-6 flex max-w-xs flex-col gap-3">
            <a
              href={icsDataUrl(
                buildIcs({
                  title: `${result.serviceName} - ${businessName}`,
                  startIso: result.startAtIso,
                  endIso: result.endAtIso,
                }),
              )}
              download="agendamento.ics"
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm font-medium text-foreground hover:bg-slate-50"
            >
              <CalendarPlus className="h-4 w-4" /> Adicionar ao calendário
            </a>
            {businessWhatsapp && (
              <a
                href={whatsappLink(
                  businessWhatsapp,
                  `Olá! Acabei de agendar ${result.serviceName}.`,
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-green-600 text-sm font-medium text-white hover:bg-green-700"
              >
                <MessageCircle className="h-4 w-4" /> Falar no WhatsApp
              </a>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
