import { createAdminClient } from "@/lib/supabase/admin";
import { offsetDayString, WEEKDAY_LABELS } from "@/lib/datetime";
import { planState, capabilitiesFor, type PlanFields } from "@/features/billing/plan";
import { getUsage } from "@/features/billing/usage";
import type { Business, Service } from "@/types/database";

export interface PublicDay {
  date: string; // yyyy-MM-dd (fuso do estabelecimento)
  weekday: number;
  open: boolean;
}

export interface PublicBusinessData {
  business: Pick<
    Business,
    | "id"
    | "name"
    | "slug"
    | "timezone"
    | "whatsapp"
    | "phone"
    | "logo_url"
    | "address"
    | "plan"
    | "trial_ends_at"
    | "paid_until"
  >;
  /** O estabelecimento pode receber agendamentos (plano ativo)? */
  active: boolean;
  /** Pode receber NOVOS agendamentos online agora (ativo e dentro da cota)? */
  canBook: boolean;
  services: Pick<
    Service,
    | "id"
    | "name"
    | "description"
    | "price_cents"
    | "price_moto_pequena_cents"
    | "price_moto_grande_cents"
    | "price_hatch_cents"
    | "price_sedan_cents"
    | "price_suv_cents"
    | "price_caminhonete_cents"
    | "duration_minutes"
  >[];
  openWeekdays: number[];
  days: PublicDay[];
}

/** Rótulo curto do dia da semana (Dom, Seg, ...). */
export function weekdayShort(weekday: number): string {
  return WEEKDAY_LABELS[weekday].slice(0, 3);
}

/**
 * Carrega os dados públicos de um estabelecimento pelo slug.
 * Retorna null se o slug não existir.
 */
export async function getPublicBusiness(
  slug: string,
): Promise<PublicBusinessData | null> {
  const admin = createAdminClient();

  // Colunas sempre presentes. branding_override é tentado à parte porque pode
  // ainda não existir no banco (migração 0020 não aplicada) — sem ela, a busca
  // não pode quebrar, senão o link de agendamento para de abrir.
  const BASE_COLS =
    "id, name, slug, timezone, whatsapp, phone, logo_url, address, plan, trial_ends_at, paid_until, current_period_start, appointment_limit_override";

  type BizRow = {
    id: string;
    name: string;
    slug: string;
    timezone: string;
    whatsapp: string | null;
    phone: string | null;
    logo_url: string | null;
    address: string | null;
    plan: PlanFields["plan"];
    trial_ends_at: string | null;
    paid_until: string | null;
    current_period_start: string | null;
    appointment_limit_override: number | null;
    branding_override?: boolean | null;
  };

  const withOverride = await admin
    .from("businesses")
    .select(`${BASE_COLS}, branding_override`)
    .eq("slug", slug)
    .maybeSingle();

  let business: BizRow | null = (withOverride.data as BizRow | null) ?? null;
  if (withOverride.error) {
    // Provável coluna branding_override ausente: refaz sem ela.
    const fallback = await admin
      .from("businesses")
      .select(BASE_COLS)
      .eq("slug", slug)
      .maybeSingle();
    business = (fallback.data as BizRow | null) ?? null;
  }
  if (!business) return null;

  const [{ data: services }, { data: hours }] = await Promise.all([
    admin
      // "*" é resiliente: se as colunas de preço por porte ainda não existirem
      // no banco (migração 0010 não rodada), a consulta não quebra.
      .from("services")
      .select("*")
      .eq("business_id", business.id)
      .eq("is_active", true)
      .order("price_cents", { ascending: true }),
    admin
      .from("business_hours")
      .select("weekday, is_open")
      .eq("business_id", business.id),
  ]);

  const openWeekdays = (hours ?? [])
    .filter((h) => h.is_open)
    .map((h) => h.weekday as number);

  // Próximos ~6 meses, marcando quais dias estão abertos. A tela pública
  // agrupa por mês e permite escolher mais para frente.
  const tz = business.timezone as string;
  const days: PublicDay[] = [];
  for (let i = 0; i < 184; i++) {
    const date = offsetDayString(tz, i);
    const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
    days.push({ date, weekday, open: openWeekdays.includes(weekday) });
  }

  const planFields = {
    plan: business.plan as PlanFields["plan"],
    trial_ends_at: business.trial_ends_at as string | null,
    paid_until: business.paid_until as string | null,
    current_period_start: business.current_period_start as string | null,
    appointment_limit_override: business.appointment_limit_override as
      | number
      | null,
    branding_override:
      (business.branding_override as boolean | null | undefined) ?? false,
  };
  const active = planState(planFields).active;
  const caps = capabilitiesFor(planFields);

  // Pode receber novos agendamentos online? Precisa estar ativo e com cota.
  let canBook = active;
  if (active) {
    const usage = await getUsage(
      admin,
      { ...planFields, id: business.id as string },
      tz,
    );
    canBook = !usage.reachedLimit;
  }

  // Marca (logo/endereço) só nos planos Premium+.
  const businessOut = {
    ...business,
    logo_url: caps.branding ? business.logo_url : null,
    address: caps.branding ? business.address : null,
  } as PublicBusinessData["business"];

  // Preço por porte só nos planos Premium+. Sem o recurso, zera os campos
  // para a página pública mostrar e cobrar sempre o preço base.
  const servicesOut = (services ?? []).map((s) =>
    caps.vehiclePricing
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
  ) as PublicBusinessData["services"];

  return {
    business: businessOut,
    active,
    canBook,
    services: servicesOut,
    openWeekdays,
    days,
  };
}
