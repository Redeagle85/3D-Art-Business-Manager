begin;
create table if not exists public.finished_products (id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users(id), name text not null, description text not null default '', photo_path text, qty integer not null default 0 check(qty>=0), cost numeric(12,2) not null check(cost>=0), price numeric(12,2) not null check(price>=0));
create table if not exists public.finished_movements (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id), product_id uuid not null references public.finished_products(id), name text not null, kind text not null check(kind in ('deposit','withdraw','sale')), created_at timestamptz not null default now(), revenue numeric(12,2) not null default 0, cost numeric(12,2) not null default 0, fees numeric(12,2) not null default 0, channel text);
alter table public.finished_products enable row level security;
alter table public.finished_movements enable row level security;
create policy finished_read on public.finished_products for select to authenticated using(user_id=auth.uid());
create policy finished_insert on public.finished_products for insert to authenticated with check(user_id=auth.uid() and qty=0);
create policy finished_history_read on public.finished_movements for select to authenticated using(user_id=auth.uid());
revoke all on public.finished_products,public.finished_movements from anon,authenticated;
grant select,insert on public.finished_products to authenticated;
grant select on public.finished_movements to authenticated;
create or replace function public.finished_move(p_id uuid,p_kind text,p_revenue numeric default 0,p_fees numeric default 0,p_channel text default null) returns void language plpgsql security definer set search_path='' as $$
declare p public.finished_products%rowtype;
begin
 if auth.uid() is null or p_kind is null or p_kind not in ('deposit','withdraw','sale') then raise exception 'Movimento non valido'; end if;
 select * into p from public.finished_products where id=p_id and user_id=auth.uid() for update;
 if not found then raise exception 'Prodotto non trovato'; end if;
 if p_kind<>'deposit' and p.qty<1 then raise exception 'Scorta esaurita'; end if;
 if p_kind='sale' and (p_revenue is null or p_fees is null or p_revenue<0 or p_fees<0 or p_channel is null or p_channel not in ('Etsy','Vinted','Diretta','Altro')) then raise exception 'Vendita non valida'; end if;
 update public.finished_products set qty=qty+case when p_kind='deposit' then 1 else -1 end where id=p.id;
 insert into public.finished_movements(user_id,product_id,name,kind,revenue,cost,fees,channel) values(auth.uid(),p.id,p.name,p_kind,case when p_kind='sale' then p_revenue else 0 end,case when p_kind='sale' then p.cost else 0 end,case when p_kind='sale' then p_fees else 0 end,case when p_kind='sale' then p_channel else null end);
end; $$;
revoke all on function public.finished_move(uuid,text,numeric,numeric,text) from public,anon;
grant execute on function public.finished_move(uuid,text,numeric,numeric,text) to authenticated;
commit;
