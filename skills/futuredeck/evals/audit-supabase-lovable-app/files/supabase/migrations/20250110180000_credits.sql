create or replace function public.spend_credit(p_product_id uuid)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  v_url text;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  select download_url into v_url from public.template_files where product_id = p_product_id;
  if v_url is null then
    raise exception 'template not found';
  end if;

  update public.profiles
     set credits = credits - case when is_pro then 0 else 1 end
   where id = auth.uid()
     and (is_pro or credits > 0);

  if not found then
    raise exception 'no credits left';
  end if;

  return v_url;
end;
$$;

create or replace function public.add_credits(user_id uuid, amount integer)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  update public.profiles set credits = credits + amount where id = user_id;
end;
$$;

revoke all on function public.spend_credit(uuid) from public;
grant execute on function public.spend_credit(uuid) to authenticated;
grant execute on function public.add_credits(uuid, integer) to authenticated;
