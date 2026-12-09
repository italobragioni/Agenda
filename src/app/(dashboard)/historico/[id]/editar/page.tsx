import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { requireOwner } from "@/features/billing/guard";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { EditAppointmentForm } from "@/features/appointments/edit-appointment-form";
import { formatPhone } from "@/lib/phone";
import type { Appointment } from "@/types/database";

export const metadata: Metadata = { title: "Editar atendimento — Carvi" };

function centsToInput(cents: number): string {
  return (cents / 100).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default async function EditarHistoricoPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const ctx = await requireOwner();
  if (!ctx) redirect("/login");
  const tz = ctx.business.timezone;

  const supabase = await createClient();
  const [{ data }, { data: servicesData }] = await Promise.all([
    supabase.from("appointments").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("services")
      .select("id, name, price_cents")
      .eq("business_id", ctx.business.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);
  if (!data) notFound();
  const a = data as Appointment;
  const services = (servicesData ?? []) as {
    id: string;
    name: string;
    price_cents: number;
  }[];

  const defaults = {
    customerName: a.customer_name_snapshot,
    customerPhone: a.customer_phone_snapshot
      ? formatPhone(a.customer_phone_snapshot)
      : "",
    serviceName: a.service_name_snapshot,
    price: centsToInput(a.price_cents),
    date: formatInTimeZone(a.start_at, tz, "yyyy-MM-dd"),
    time: formatInTimeZone(a.start_at, tz, "HH:mm"),
    notes: a.notes ?? "",
  };

  return (
    <div className="mx-auto max-w-lg">
      <Link
        href="/historico"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Voltar para o histórico
      </Link>

      <PageHeader title="Editar atendimento" />

      <EditAppointmentForm id={id} defaults={defaults} services={services} />
    </div>
  );
}
