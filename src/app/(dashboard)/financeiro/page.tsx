import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Download, Lock } from "lucide-react";
import { requireOwner } from "@/features/billing/guard";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FinanceChart, type FinanceBar } from "@/components/ui/finance-chart";
import { BarChart, type BarDatum } from "@/components/ui/bar-chart";
import { DonutChart, type DonutSlice } from "@/components/ui/donut-chart";
import { EntryForm } from "@/features/financials/entry-form";
import { EntryDeleteButton } from "@/features/financials/entry-delete-button";
import { capabilitiesFor } from "@/features/billing/plan";
import { excludedRevenueIds } from "@/features/appointments/revenue";
import { formatCents } from "@/lib/money";
import { localDayString, formatDateBR, dayRangeUtc } from "@/lib/datetime";
import {
  periodDayStrings,
  dayStringsBetween,
  bucketByDay,
  sumForDays,
  bucketEntriesByDay,
  sumEntriesForDays,
  topServices,
  type Period,
  type CompletedAppt,
  type EntryLite,
} from "@/features/financials/finance";
import { cn } from "@/lib/utils";
import type { FinanceEntry } from "@/types/database";

export const metadata: Metadata = { title: "Financeiro — Carvi" };

const PERIODS: { key: Period; label: string }[] = [
  { key: "hoje", label: "Hoje" },
  { key: "7d", label: "7 dias" },
  { key: "30d", label: "30 dias" },
  { key: "mes", label: "Este mês" },
];

function dayLabel(dayStr: string) {
  const [y, m, d] = dayStr.split("-");
  return { short: `${d}/${m}`, full: `${d}/${m}/${y}` };
}

export default async function FinanceiroPage({
  searchParams,
}: {
  searchParams: Promise<{ p?: string; de?: string; ate?: string }>;
}) {
  const ctx = await requireOwner();
  if (!ctx) redirect("/login");
  const tz = ctx.business.timezone;
  const caps = capabilitiesFor(ctx.business);
  const full = caps.expenses; // despesas, lucro, lançamentos e gráfico
  const canExport = caps.exports; // exportação/relatórios (Empresarial)

  const { p, de: deRaw, ate: ateRaw } = await searchParams;
  const today = localDayString(tz);

  // Período personalizado (?p=custom&de=yyyy-MM-dd&ate=yyyy-MM-dd) ou um dos atalhos.
  const isCustom = p === "custom";
  const de = typeof deRaw === "string" ? deRaw : "";
  const ate = typeof ateRaw === "string" ? ateRaw : "";
  const period: Period =
    p === "hoje" || p === "30d" || p === "mes" ? (p as Period) : "7d";

  let chartDays = isCustom
    ? dayStringsBetween(de, ate)
    : periodDayStrings(tz, period);
  // Personalizado sem datas válidas: mostra os últimos 7 dias até escolher.
  if (chartDays.length === 0) chartDays = periodDayStrings(tz, "7d");

  // Busca a partir do primeiro dia do período (cobre intervalos antigos).
  const earliest = dayRangeUtc(chartDays[0], tz).start;
  const earliestDay = chartDays[0];

  const supabase = await createClient();
  const [{ data: apptData }, { data: entryData }, excludedIds] =
    await Promise.all([
    supabase
      .from("appointments")
      .select("id, start_at, price_cents, service_name_snapshot, status")
      .eq("status", "completed")
      .gte("start_at", earliest.toISOString()),
    full
      ? supabase
          .from("finance_entries")
          .select("*")
          .gte("occurred_on", earliestDay)
          .order("occurred_on", { ascending: false })
      : Promise.resolve({ data: [] as FinanceEntry[] }),
    excludedRevenueIds(supabase, { gteStart: earliest.toISOString() }),
  ]);

  const completed = ((apptData ?? []) as CompletedAppt[]).filter(
    (a) => !excludedIds.has(a.id),
  );
  const entries = (entryData ?? []) as FinanceEntry[];
  const entriesLite: EntryLite[] = entries.map((e) => ({
    type: e.type,
    amount_cents: e.amount_cents,
    occurred_on: e.occurred_on,
  }));

  const apptBucket = bucketByDay(completed, tz);
  const entryBucket = bucketEntriesByDay(entriesLite);

  const daySet = new Set(chartDays);

  const fatur = sumForDays(apptBucket, chartDays);
  const { income: outras, expense: despesas } = sumEntriesForDays(
    entriesLite,
    daySet,
  );
  const lucro = fatur.cents + outras - despesas;
  const ticket = fatur.count > 0 ? Math.round(fatur.cents / fatur.count) : 0;

  const ranking = topServices(completed, tz, daySet);
  const donutData: DonutSlice[] = ranking.map((r) => ({
    key: r.name,
    label: r.name,
    value: r.cents,
  }));
  const periodEntries = entries.filter((e) => daySet.has(e.occurred_on));

  // Cards: básico mostra faturamento/ticket/serviços; Premium acrescenta lucro.
  const cards = full
    ? [
        { label: "Faturamento", value: formatCents(fatur.cents), tone: "" },
        { label: "Outras entradas", value: formatCents(outras), tone: "" },
        { label: "Despesas", value: formatCents(despesas), tone: "text-red-600" },
        {
          label: "Lucro",
          value: formatCents(lucro),
          tone: lucro >= 0 ? "text-emerald-600" : "text-red-600",
        },
        { label: "Ticket médio", value: formatCents(ticket), tone: "" },
        { label: "Serviços", value: String(fatur.count), tone: "" },
      ]
    : [
        { label: "Faturamento", value: formatCents(fatur.cents), tone: "" },
        { label: "Ticket médio", value: formatCents(ticket), tone: "" },
        { label: "Serviços", value: String(fatur.count), tone: "" },
      ];

  const financeSeries: FinanceBar[] = chartDays.map((d) => {
    const l = dayLabel(d);
    const ab = apptBucket.get(d);
    const eb = entryBucket.get(d);
    return {
      key: d,
      label: l.short,
      fullLabel: l.full,
      income: (ab?.cents ?? 0) + (eb?.income ?? 0),
      expense: eb?.expense ?? 0,
    };
  });

  const revenueSeries: BarDatum[] = chartDays.map((d) => {
    const l = dayLabel(d);
    return {
      key: d,
      label: l.short,
      fullLabel: l.full,
      value: apptBucket.get(d)?.cents ?? 0,
    };
  });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title="Financeiro"
        description={
          full
            ? "Faturamento, despesas e lucro do seu negócio."
            : "Acompanhe seu faturamento."
        }
        action={
          canExport ? (
            <a
              href={
                isCustom
                  ? `/api/financeiro/export?p=custom&de=${de}&ate=${ate}`
                  : `/api/financeiro/export?p=${period}`
              }
            >
              <span className="tap inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground hover:bg-slate-50">
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">Exportar</span>
              </span>
            </a>
          ) : undefined
        }
      />

      {/* Filtro de período */}
      <div className="mb-3 inline-flex flex-wrap rounded-xl border border-border bg-card p-1">
        {PERIODS.map((tab) => (
          <Link
            key={tab.key}
            href={`/financeiro?p=${tab.key}`}
            className={cn(
              "tap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
              !isCustom && period === tab.key
                ? "bg-brand text-brand-foreground"
                : "text-muted hover:text-foreground",
            )}
          >
            {tab.label}
          </Link>
        ))}
        <Link
          href="/financeiro?p=custom"
          className={cn(
            "tap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
            isCustom
              ? "bg-brand text-brand-foreground"
              : "text-muted hover:text-foreground",
          )}
        >
          Personalizar
        </Link>
      </div>

      {/* Intervalo personalizado */}
      {isCustom && (
        <form
          method="get"
          action="/financeiro"
          className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-border bg-card p-3"
        >
          <input type="hidden" name="p" value="custom" />
          <label className="flex flex-col text-xs font-medium text-muted">
            De
            <input
              type="date"
              name="de"
              defaultValue={de || chartDays[0]}
              max={today}
              className="mt-1 h-10 rounded-lg border border-border bg-card px-2 text-sm text-foreground focus:border-brand focus:outline-2 focus:outline-brand"
            />
          </label>
          <label className="flex flex-col text-xs font-medium text-muted">
            Até
            <input
              type="date"
              name="ate"
              defaultValue={ate || today}
              max={today}
              className="mt-1 h-10 rounded-lg border border-border bg-card px-2 text-sm text-foreground focus:border-brand focus:outline-2 focus:outline-brand"
            />
          </label>
          <button
            type="submit"
            className="tap h-10 rounded-lg bg-brand px-4 text-sm font-semibold text-brand-foreground hover:bg-brand-hover"
          >
            Aplicar
          </button>
        </form>
      )}

      {/* Cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {cards.map((c) => (
          <Card key={c.label} className="p-4">
            <p className="text-xs font-medium text-muted">{c.label}</p>
            <p className={cn("mt-1 text-xl font-semibold text-foreground", c.tone)}>
              {c.value}
            </p>
          </Card>
        ))}
      </div>

      {/* Gráfico */}
      <Card className="mb-6">
        <h2 className="mb-4 text-sm font-semibold text-foreground">
          {full ? "Entradas × Saídas por dia" : "Faturamento por dia"}
        </h2>
        {full ? (
          <FinanceChart data={financeSeries} />
        ) : (
          <BarChart data={revenueSeries} />
        )}
      </Card>

      {/* Faturamento por serviço (gráfico de rosca) */}
      <Card className="mb-6">
        <h2 className="mb-4 text-sm font-semibold text-foreground">
          Faturamento por serviço
        </h2>
        <DonutChart data={donutData} />
      </Card>

      {/* Lançamentos (Premium) ou convite de upgrade (Básico) */}
      {full ? (
        <Card className="mb-6">
          <h2 className="mb-3 text-sm font-semibold text-foreground">
            Lançar despesa ou entrada
          </h2>
          <EntryForm today={today} />

          {periodEntries.length > 0 && (
            <ul className="mt-5 space-y-2 border-t border-border pt-4">
              {periodEntries.map((e) => (
                <li
                  key={e.id}
                  className="flex items-center justify-between gap-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">
                      {e.description ||
                        (e.type === "income" ? "Entrada" : "Despesa")}
                    </p>
                    <p className="text-xs text-muted">
                      {formatDateBR(`${e.occurred_on}T12:00:00Z`, "UTC")}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "shrink-0 font-semibold",
                        e.type === "income"
                          ? "text-emerald-600"
                          : "text-red-600",
                      )}
                    >
                      {e.type === "income" ? "+" : "−"}
                      {formatCents(e.amount_cents)}
                    </span>
                    <EntryDeleteButton id={e.id} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <Card className="mb-6 flex flex-col items-start gap-3 border-brand/30 bg-brand-soft sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-brand-foreground">
              <Lock className="h-5 w-5" aria-hidden />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">
                Gestão financeira completa
              </p>
              <p className="text-xs text-muted">
                Despesas, lucro e lançamentos estão no plano Premium. Exportação
                em planilha e relatórios, no Empresarial.
              </p>
            </div>
          </div>
          <Link href="/assinatura" className="shrink-0">
            <Button size="sm">Fazer upgrade</Button>
          </Link>
        </Card>
      )}

      {/* Ranking de serviços */}
      <Card>
        <h2 className="mb-3 text-sm font-semibold text-foreground">
          Serviços mais realizados
        </h2>
        {ranking.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted">
            Nenhum serviço finalizado no período.
          </p>
        ) : (
          <ul className="space-y-2">
            {ranking.map((r) => (
              <li
                key={r.name}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="min-w-0 truncate text-foreground">{r.name}</span>
                <span className="shrink-0 text-muted">
                  {r.count}× · {formatCents(r.cents)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
