-- 0028: serviços extras liberados por estabelecimento (além do limite do plano)
alter table public.businesses
  add column if not exists service_limit_bonus integer not null default 0;
