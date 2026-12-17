create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  description text,
  preview_url text not null,
  category text not null default 'general',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.products enable row level security;

create policy "Anyone can browse the catalog"
  on public.products for select
  using (true);

create table public.template_files (
  product_id uuid primary key references public.products(id) on delete cascade,
  download_url text not null
);

alter table public.template_files enable row level security;
