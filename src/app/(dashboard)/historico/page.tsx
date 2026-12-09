import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireOwner } from "@/features/billing/guard";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import Link from "next/link";
import { FinalizeButton } from "@/features/appointments/finalize-button";
import { RevenueToggleButton } from "@/features/appointments/revenue-toggle-button";
import { STATUS_INFO } from "@/features/appointments/status";
import { formatCents } from "@/lib/money";
import { formatDateTimeBR } from "@/lib/datetime";
import { History, Pencil } from "lucide-react";
import type { Appointment } from "@/types/database";

export const metadata: Metadata = { title: "Histórico — Carvi" };

export const dynamic = "force-dynamic";

export default async function HistoricoPage() {
  const ctx = await requireOwner();
  if (!ctx) redirect("/login");
  const tz = ctx.business.timezone;

  const supabase = await createClient();
  const { data } = await supabase
    .from("appointments")
    .select("*")
    .order("start_at", { ascending: false })
    .limit(200);
  const appointments = (data ?? []) as Appointment[];

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Histórico de agendamentos"
        description="Veja os atendimentos e edite o serviço ou o valor quando precisar."
      />

      {appointments.length === 0 ? (
        <EmptyState
          icon={History}
          title="Nenhum agendamento ainda"
          description="Os atendimentos aparecem aqui conforme forem criados."
        />
      ) : (
        <ul className="space-y-2">
          {appointments.map((a) => (
            <li key={a.id}>
              <Card className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {a.customer_name_snapshot}
                    </p>
                    <p className="truncate text-xs text-muted">
                      {a.service_name_snapshot} · {formatCents(a.price_cents)}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {formatDateTimeBR(a.start_at, tz)}
                    </p>
                    {a.status === "completed" &&
                      a.excluded_from_revenue === true && (
                        <span className="mt-1 inline-flex items-center rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                          Fora do faturamento
                        </span>
                      )}
                  </div>
                  <Badge className={STATUS_INFO[a.status].badgeClass}>
                    {STATUS_INFO[a.status].label}
                  </Badge>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  <Link
                    href={`/historico/${a.id}/editar`}
                    className="tap inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-slate-50"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden />
                    Editar
                  </Link>
                  {(a.status === "scheduled" || a.status === "in_progress") && (
                    <FinalizeButton id={a.id} />
                  )}
                  {a.status === "completed" && (
                    <RevenueToggleButton
                      id={a.id}
                      excluded={a.excluded_from_revenue === true}
                    />
                  )}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
