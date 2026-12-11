"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentContext } from "@/features/auth/current";
import { normalizePhone } from "@/lib/phone";
import { parseCurrencyToCents } from "@/lib/money";
import { localToUtc, localDayString } from "@/lib/datetime";
import { planState } from "@/features/billing/plan";
import { getUsage } from "@/features/billing/usage";
import {
  isVehicleType,
  vehiclePriceCents,
  type VehiclePricing,
} from "@/features/public-booking/vehicle";
import type { ActionState } from "@/lib/forms";
import type { AppointmentStatus } from "@/types/database";

/** Traduz os erros vindos da função do banco para mensagens amigáveis. */
function mapDbError(message: string): string {
  const key = (message || "").trim();
  const table: Record<string, string> = {
    LIMITE_ATINGIDO:
      "Você atingiu o limite de agendamentos do seu plano neste ciclo. Faça upgrade para continuar recebendo novos agendamentos.",
    PLANO_EXPIRADO:
      "Sua assinatura não está ativa. Assine um plano para continuar agendando.",
    HORARIO_INDISPONIVEL: "Esse horário acabou de ser ocupado. Escolha outro.",
    ALMOCO: "Esse horário é o seu intervalo de almoço.",
    HORARIO_FIXO: "Esse horário não é um dos horários de marcação permitidos.",
    FECHADO: "O estabelecimento está fechado nesse dia.",
    FORA_DO_HORARIO: "Esse horário está fora do funcionamento.",
    BLOQUEADO: "Esse período está bloqueado na agenda.",
    DATA_PASSADA: "Não é possível agendar no passado.",
    SERVICO_INVALIDO: "Serviço inválido ou inativo.",
    NEGOCIO_INVALIDO: "Estabelecimento inválido.",
    ACESSO_NEGADO: "Acesso negado.",
  };
  return table[key] ?? "Não foi possível criar o agendamento. Tente novamente.";
}

// ---------------------------------------------------------------------
// Criar agendamento pelo proprietário
// ---------------------------------------------------------------------
export async function createAppointmentByOwner(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getCurrentContext();
  if (!ctx) redirect("/login");

  // Um ou mais serviços (o formulário envia vários "serviceIds").
  const serviceIds = formData
    .getAll("serviceIds")
    .map((v) => String(v))
    .filter(Boolean);
  // Compatibilidade com o formulário antigo (um único "serviceId").
  if (serviceIds.length === 0) {
    const single = String(formData.get("serviceId") ?? "");
    if (single) serviceIds.push(single);
  }
  const date = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? "");
  const customerName = String(formData.get("customerName") ?? "").trim();
  const customerPhoneRaw = String(formData.get("customerPhone") ?? "");
  const priceRaw = String(formData.get("price") ?? "").trim();
  const notesRaw = String(formData.get("notes") ?? "").trim();
  const vehicleRaw = String(formData.get("vehicle") ?? "").trim();
  const vehicle = isVehicleType(vehicleRaw) ? vehicleRaw : null;
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "") || null;
  // Atendimento avulso: cliente que chegou sem agendar. Sem horário fixo,
  // só lança na agenda (e, se marcado, já conta no faturamento).
  const avulso = String(formData.get("avulso") ?? "") === "1";
  const finalizado = String(formData.get("finalizado") ?? "") === "1";

  const fieldErrors: Record<string, string> = {};
  if (serviceIds.length === 0) fieldErrors.serviceId = "Selecione um serviço";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fieldErrors.date = "Escolha a data";
  // No avulso não há horário a escolher.
  if (!avulso && !/^\d{2}:\d{2}$/.test(time))
    fieldErrors.time = "Escolha o horário";
  if (customerName.length < 2) fieldErrors.customerName = "Informe o nome";

  const phone = normalizePhone(customerPhoneRaw);
  if (!phone) fieldErrors.customerPhone = "Telefone inválido";

  // Preço opcional (sobrescreve o do serviço). Vazio = usa o do serviço.
  let priceCents: number | null = null;
  if (priceRaw !== "") {
    priceCents = parseCurrencyToCents(priceRaw);
    if (priceCents === null) fieldErrors.price = "Preço inválido";
  }

  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const supabase = await createClient();

  // Serviços escolhidos (um ou mais): nome combinado, duração e preço somados.
  // "*" é resiliente às colunas de preço por porte (podem não existir).
  const { data: svcRows } = await supabase
    .from("services")
    .select("*")
    .eq("business_id", ctx.business.id)
    .in("id", serviceIds)
    .eq("is_active", true);
  type SvcRow = {
    id: string;
    name: string;
    price_cents: number;
    duration_minutes: number;
  } & VehiclePricing;
  const byId = new Map(
    ((svcRows ?? []) as SvcRow[]).map((s) => [s.id, s]),
  );
  const chosen = serviceIds
    .map((sid) => byId.get(sid))
    .filter((s): s is SvcRow => !!s);
  if (chosen.length === 0) {
    return { fieldErrors: { serviceId: "Serviço inválido" } };
  }
  const combinedName = chosen.map((s) => s.name).join(" + ");
  const totalDuration = chosen.reduce((sum, s) => sum + s.duration_minutes, 0);
  // Preço total considera o porte do veículo quando informado.
  const totalPrice = chosen.reduce(
    (sum, s) => sum + (vehicle ? vehiclePriceCents(s, vehicle) : s.price_cents),
    0,
  );

  // Observação final: junta o texto do dono com o porte escolhido.
  const noteParts: string[] = [];
  if (notesRaw) noteParts.push(notesRaw);
  if (vehicle) noteParts.push(`Porte: ${vehicle}`);
  const notes = noteParts.length ? noteParts.join(" · ") : null;

  // -------------------------------------------------------------------
  // Atendimento avulso (sem horário): lança direto na agenda.
  // Mantém as regras de negócio importantes (assinatura ativa + limite do
  // ciclo), mas ignora as checagens de horário (almoço, horário fixo,
  // sobreposição), que não fazem sentido para quem chega sem marcar.
  // -------------------------------------------------------------------
  if (avulso) {
    const tz = ctx.business.timezone;

    if (!planState(ctx.business).active) {
      return { error: mapDbError("PLANO_EXPIRADO") };
    }
    const usage = await getUsage(supabase, ctx.business, tz);
    if (usage.reachedLimit) {
      return { error: mapDbError("LIMITE_ATINGIDO") };
    }

    // Hoje -> agora; outra data -> meio-dia daquela data.
    const start =
      date === localDayString(tz)
        ? new Date()
        : localToUtc(date, "12:00", tz);
    const end = new Date(start.getTime() + totalDuration * 60_000);

    // Vincula (ou cria) o cliente para aparecer na aba Clientes.
    let customerId: string | null = null;
    const { data: existing } = await supabase
      .from("customers")
      .select("id")
      .eq("phone", phone)
      .maybeSingle();
    if (existing) {
      customerId = existing.id as string;
    } else {
      const { data: created } = await supabase
        .from("customers")
        .insert({ business_id: ctx.business.id, name: customerName, phone })
        .select("id")
        .maybeSingle();
      customerId = (created?.id as string) ?? null;
    }

    const { error: insErr } = await supabase.from("appointments").insert({
      business_id: ctx.business.id,
      customer_id: customerId,
      service_id: chosen[0].id,
      customer_name_snapshot: customerName,
      customer_phone_snapshot: phone,
      service_name_snapshot: combinedName,
      price_cents: priceCents ?? totalPrice,
      duration_minutes: totalDuration,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      status: finalizado ? "completed" : "scheduled",
      booking_source: "admin",
      notes,
      idempotency_key: idempotencyKey,
    });
    if (insErr) {
      return { error: "Não foi possível lançar o atendimento. Tente novamente." };
    }

    revalidatePath("/agenda");
    revalidatePath("/inicio");
    revalidatePath("/financeiro");
    revalidatePath("/clientes");
    redirect("/agenda");
  }

  // O limite do plano/ciclo e a validade da assinatura são impostos de forma
  // ATÔMICA dentro da função do banco (create_appointment), sob advisory lock.
  // Aqui não confiamos em contagem no app: apenas traduzimos o erro retornado.
  const startAt = localToUtc(date, time, ctx.business.timezone).toISOString();

  const rpcArgs: Record<string, unknown> = {
    p_business_id: ctx.business.id,
    p_service_id: chosen[0].id,
    p_customer_name: customerName,
    p_customer_phone: phone,
    p_start_at: startAt,
    p_booking_source: "admin",
    p_price_cents: priceCents ?? totalPrice,
    p_duration_minutes: totalDuration,
    p_notes: notes,
    p_idempotency_key: idempotencyKey,
  };
  // p_service_name só existe após a migração 0022; sem ela, refaz sem o nome
  // combinado (usa o nome do primeiro serviço).
  let { error } = await supabase.rpc("create_appointment", {
    ...rpcArgs,
    p_service_name: combinedName,
  });
  if (
    error &&
    (error.code === "PGRST202" ||
      /p_service_name|could not find the function/i.test(error.message))
  ) {
    ({ error } = await supabase.rpc("create_appointment", rpcArgs));
  }

  if (error) return { error: mapDbError(error.message) };

  revalidatePath("/agenda");
  revalidatePath("/inicio");
  revalidatePath("/clientes");
  redirect("/agenda");
}

// ---------------------------------------------------------------------
// Alterar status (iniciar / finalizar / cancelar / não compareceu)
// ---------------------------------------------------------------------
export async function setAppointmentStatus(
  id: string,
  status: AppointmentStatus,
) {
  const ctx = await getCurrentContext();
  if (!ctx) redirect("/login");

  const supabase = await createClient();
  // O RLS garante que só é possível alterar agendamentos do próprio negócio.
  await supabase.from("appointments").update({ status }).eq("id", id);

  revalidatePath("/agenda");
  revalidatePath("/inicio");
  revalidatePath("/clientes");
  revalidatePath("/financeiro");
  revalidatePath("/historico");
}

// ---------------------------------------------------------------------
// Remover / incluir um atendimento finalizado no faturamento
// (continua visível na agenda como histórico, mas não conta no Financeiro)
// ---------------------------------------------------------------------
export async function toggleAppointmentRevenue(id: string, exclude: boolean) {
  const ctx = await getCurrentContext();
  if (!ctx) redirect("/login");

  const supabase = await createClient();
  // O RLS garante que só é possível alterar agendamentos do próprio negócio.
  const { error } = await supabase
    .from("appointments")
    .update({ excluded_from_revenue: exclude })
    .eq("id", id);
  if (error) {
    return {
      error:
        "Não foi possível atualizar. Rode o comando do banco (passo a passo enviado) e tente de novo.",
    };
  }

  revalidatePath("/agenda");
  revalidatePath("/inicio");
  revalidatePath("/clientes");
  revalidatePath("/financeiro");
  revalidatePath("/historico");
  return { success: true as const };
}

// ---------------------------------------------------------------------
// Editar o preço de um atendimento (desconto ou acréscimo)
// ---------------------------------------------------------------------
export async function updateAppointmentPrice(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getCurrentContext();
  if (!ctx) redirect("/login");

  const priceRaw = String(formData.get("price") ?? "").trim();
  const cents = parseCurrencyToCents(priceRaw);
  if (cents === null || cents < 0) {
    return { fieldErrors: { price: "Preço inválido" } };
  }

  const supabase = await createClient();
  // O RLS garante que só é possível alterar agendamentos do próprio negócio.
  const { error } = await supabase
    .from("appointments")
    .update({ price_cents: cents })
    .eq("id", id);
  if (error) return { error: "Não foi possível atualizar o preço." };

  revalidatePath("/agenda");
  revalidatePath("/inicio");
  revalidatePath("/clientes");
  revalidatePath("/financeiro");
  return { success: "Preço atualizado." };
}

// ---------------------------------------------------------------------
// Editar TUDO de um atendimento (cliente, celular, serviço, valor, data/hora)
// ---------------------------------------------------------------------
export async function updateAppointmentFull(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getCurrentContext();
  if (!ctx) redirect("/login");
  const tz = ctx.business.timezone;

  const customerName = String(formData.get("customerName") ?? "").trim();
  const customerPhoneRaw = String(formData.get("customerPhone") ?? "").trim();
  const serviceName = String(formData.get("serviceName") ?? "").trim();
  const priceRaw = String(formData.get("price") ?? "").trim();
  const date = String(formData.get("date") ?? "");
  const time = String(formData.get("time") ?? "");
  const notesRaw = String(formData.get("notes") ?? "").trim();
  const vehicleRaw = String(formData.get("vehicle") ?? "").trim();
  const vehicle = isVehicleType(vehicleRaw) ? vehicleRaw : null;
  // Observação final: texto do dono + porte escolhido.
  const notes =
    [notesRaw, vehicle ? `Porte: ${vehicle}` : ""]
      .filter(Boolean)
      .join(" · ") || null;

  const fieldErrors: Record<string, string> = {};
  if (customerName.length < 2) fieldErrors.customerName = "Informe o nome";
  if (serviceName.length < 2) fieldErrors.serviceName = "Descreva o serviço";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fieldErrors.date = "Escolha a data";
  if (!/^\d{2}:\d{2}$/.test(time)) fieldErrors.time = "Escolha o horário";

  const cents = parseCurrencyToCents(priceRaw);
  if (cents === null || cents < 0) fieldErrors.price = "Preço inválido";

  // Celular é opcional; se preenchido, precisa ser válido.
  let phone = "";
  if (customerPhoneRaw !== "") {
    const p = normalizePhone(customerPhoneRaw);
    if (!p) fieldErrors.customerPhone = "Telefone inválido";
    else phone = p;
  }

  if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

  const supabase = await createClient();

  // Mantém a duração atual para recalcular o fim ao mudar a data/hora.
  const { data: current } = await supabase
    .from("appointments")
    .select("duration_minutes")
    .eq("id", id)
    .maybeSingle();
  const duration = (current?.duration_minutes as number) ?? 30;

  const start = localToUtc(date, time, tz);
  const end = new Date(start.getTime() + duration * 60_000);

  const { error } = await supabase
    .from("appointments")
    .update({
      customer_name_snapshot: customerName,
      customer_phone_snapshot: phone,
      service_name_snapshot: serviceName,
      price_cents: cents as number,
      start_at: start.toISOString(),
      end_at: end.toISOString(),
      notes,
    })
    .eq("id", id);
  if (error) return { error: "Não foi possível salvar as alterações." };

  revalidatePath("/agenda");
  revalidatePath("/inicio");
  revalidatePath("/clientes");
  revalidatePath("/financeiro");
  revalidatePath("/historico");
  redirect("/historico");
}

// ---------------------------------------------------------------------
// Editar serviço (texto) e valor de um atendimento (histórico)
// ---------------------------------------------------------------------
export async function updateAppointmentDetails(
  id: string,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await getCurrentContext();
  if (!ctx) redirect("/login");

  const serviceName = String(formData.get("serviceName") ?? "").trim();
  const priceRaw = String(formData.get("price") ?? "").trim();

  if (serviceName.length < 2) {
    return { fieldErrors: { serviceName: "Descreva o serviço" } };
  }
  const cents = parseCurrencyToCents(priceRaw);
  if (cents === null || cents < 0) {
    return { fieldErrors: { price: "Preço inválido" } };
  }

  const supabase = await createClient();
  // O RLS garante que só é possível alterar agendamentos do próprio negócio.
  const { error } = await supabase
    .from("appointments")
    .update({ service_name_snapshot: serviceName, price_cents: cents })
    .eq("id", id);
  if (error) return { error: "Não foi possível salvar as alterações." };

  revalidatePath("/agenda");
  revalidatePath("/inicio");
  revalidatePath("/clientes");
  revalidatePath("/financeiro");
  revalidatePath("/historico");
  return { success: "Atendimento atualizado." };
}
