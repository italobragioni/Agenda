/**
 * Tipos do banco de dados (mantidos em sincronia com supabase/migrations).
 *
 * Mantemos escrito à mão para simplicidade. Se no futuro o schema crescer
 * muito, podemos gerar automaticamente com a CLI do Supabase.
 */

export type AppointmentStatus =
  | "scheduled"
  | "in_progress"
  | "completed"
  | "cancelled"
  | "no_show";

export type BookingSource = "admin" | "public";

export type Plan = "trial" | "basic" | "premium" | "empresarial";

export interface Business {
  id: string;
  name: string;
  slug: string;
  phone: string | null;
  whatsapp: string | null;
  logo_url: string | null;
  address: string | null;
  timezone: string;
  appointment_interval_minutes: number;
  capacity: number;
  /** Horário de almoço permanente (HH:MM:SS). null = sem almoço. */
  lunch_start: string | null;
  lunch_end: string | null;
  /**
   * Horários fixos de marcação (ex.: ["08:00:00","13:00:00"]).
   * null/vazio = qualquer horário (de 30 em 30 minutos).
   */
  fixed_slot_times: string[] | null;
  onboarding_completed: boolean;
  plan: Plan;
  trial_ends_at: string | null;
  paid_until: string | null;
  current_period_start: string | null;
  appointment_limit_override: number | null;
  /** Serviços extras liberados além do limite do plano (0 = nenhum). */
  service_limit_bonus?: number | null;
  branding_override: boolean | null;
  cakto_customer_id: string | null;
  cakto_subscription_id: string | null;
  subscription_status: string | null;
  /** Chave Pix do recebedor (para o cliente pagar ao agendar). */
  pix_key: string | null;
  /** Nome do recebedor no Pix (aparece no código). */
  pix_name: string | null;
  /** Cidade do recebedor no Pix (exigida pelo padrão). */
  pix_city: string | null;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  business_id: string;
  full_name: string;
  role: "owner" | "staff";
  created_at: string;
}

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  phone: string;
  /** Carro do cliente (texto livre, opcional). Ex.: "Gol prata". */
  vehicle: string | null;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  business_id: string;
  name: string;
  description: string | null;
  price_cents: number;
  // Preços opcionais por porte de veículo (null = usa o preço base).
  price_moto_pequena_cents: number | null;
  price_moto_grande_cents: number | null;
  price_hatch_cents: number | null;
  price_sedan_cents: number | null;
  price_suv_cents: number | null;
  price_caminhonete_cents: number | null;
  duration_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Appointment {
  id: string;
  business_id: string;
  customer_id: string | null;
  service_id: string | null;
  customer_name_snapshot: string;
  customer_phone_snapshot: string;
  service_name_snapshot: string;
  price_cents: number;
  duration_minutes: number;
  start_at: string;
  end_at: string;
  status: AppointmentStatus;
  booking_source: BookingSource;
  notes: string | null;
  idempotency_key: string | null;
  /** Quando true, o atendimento fica no histórico mas não entra no faturamento. */
  excluded_from_revenue?: boolean | null;
  created_at: string;
  updated_at: string;
}

/** Um período de funcionamento no dia (ex.: 08:00–12:00). */
export interface TimeRange {
  start: string; // "HH:MM"
  end: string; // "HH:MM"
}

export interface BusinessHours {
  id: string;
  business_id: string;
  weekday: number; // 0 = domingo ... 6 = sábado
  is_open: boolean;
  /** Início do "envelope" do dia (= início do 1º período). Compatibilidade. */
  start_time: string | null; // "HH:MM:SS"
  /** Fim do "envelope" do dia (= fim do último período). Compatibilidade. */
  end_time: string | null;
  /**
   * Períodos de funcionamento do dia. Quando preenchido, é a fonte da verdade
   * (permite vários períodos, ex.: manhã e tarde). Ausente/vazio = usa apenas
   * start_time/end_time (um único período).
   */
  time_ranges?: TimeRange[] | null;
}

export type FinanceEntryType = "income" | "expense";

export interface FinanceEntry {
  id: string;
  business_id: string;
  type: FinanceEntryType;
  description: string | null;
  category: string | null;
  amount_cents: number;
  occurred_on: string; // "yyyy-MM-dd"
  created_at: string;
}

/** Um item de orçamento: descrição + valor em centavos. */
export interface QuoteItem {
  desc: string;
  cents: number;
}

export interface Quote {
  id: string;
  business_id: string;
  client_name: string | null;
  client_phone: string | null;
  items: QuoteItem[];
  note: string | null;
  validity: string | null;
  total_cents: number;
  created_at: string;
}

export interface BlockedTime {
  id: string;
  business_id: string;
  start_at: string;
  end_at: string;
  reason: string | null;
  created_at: string;
}
