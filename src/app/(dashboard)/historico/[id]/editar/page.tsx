import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { formatInTimeZone } from "date-fns-tz";
import { requireOwner } from "@/features/billing/guard";
import { capabilitiesFor } from "@/features/billing/plan";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/page-header";
import { EditAppointmentForm } from "@/features/appointments/edit-appointment-form";
import { formatPhone } from "@/lib/phone";
import { isVehicleType } from "@/features/public-booking/vehicle";
import type { Appointment, Service } from "@/types/database";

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
    // "*" é resiliente às colunas de preço por porte.
    supabase
      .from("services")
      .select("*")
      .eq("business_id", ctx.business.id)
      .eq("is_active", true)
      .order("name", { ascending: true }),
  ]);
  if (!data) notFound();
  const a = data as Appointment;

  const vehiclePricing = capabilitiesFor(ctx.business).vehiclePricing;
  const services = ((servicesData ?? []) as Service[]).map((s) =>
    vehiclePricing
      ? s
      : {
          ...s,
          price_moto_pequena_cents: null,
          price_moto_grande_cents: null,
          price_hatch_cents: null,
          price_sedan_cents: null,
          price_suv_cents: null,
          price_caminhonete_cents: null,
        },
  );

  // Separa a observação do porte (guardado como "Porte: X" na observação).
  const noteParts = (a.notes ?? "")
    .split("·")
    .map((p) => p.trim())
    .filter(Boolean);
  const portePart = noteParts.find((p) => /^porte:/i.test(p));
  const vehicle = portePart
    ? portePart.replace(/^porte:\s*/i, "").trim()
    : "";
  const notesText = noteParts
    .filter((p) => !/^porte:/i.test(p))
    .join(" · ");

  const defaults = {
    customerName: a.customer_name_snapshot,
    customerPhone: a.customer_phone_snapshot
      ? formatPhone(a.customer_phone_snapshot)
      : "",
    serviceName: a.service_name_snapshot,
    price: centsToInput(a.price_cents),
    date: formatInTimeZone(a.start_at, tz, "yyyy-MM-dd"),
    time: formatInTimeZone(a.start_at, tz, "HH:mm"),
    notes: notesText,
    vehicle: isVehicleType(vehicle) ? vehicle : "",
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

      <EditAppointmentForm
        id={id}
        defaults={defaults}
        services={services}
        vehiclePricing={vehiclePricing}
      />
    </div>
  );
}
