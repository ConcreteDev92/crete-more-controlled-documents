create table public.zw_da_applications (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null unique references auth.users(id) on delete cascade,
 email text not null,
 signature_id uuid not null references public.zw_da_signatures(id),
 description text not null check (length(description) between 20 and 3000),
 status text not null default 'pending' check (status in ('pending','approved','denied')),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 admin_notified_at timestamptz,
 decision_notified_at timestamptz
);
alter table public.zw_da_applications enable row level security;
revoke all on public.zw_da_applications from anon, authenticated;
grant select,insert,update on public.zw_da_applications to service_role;

create function public.zw_da_decide_application(p_id uuid,p_status text)
returns setof public.zw_da_applications
language plpgsql
set search_path = ''
as $$
declare a public.zw_da_applications%rowtype;
begin
 if p_status not in ('approved','denied') then raise exception 'Invalid application decision'; end if;
 select * into a from public.zw_da_applications where id=p_id for update;
 if not found or (a.status<>'pending' and a.status<>p_status) then return; end if;
 if a.status='pending' then
   update public.zw_da_applications set status=p_status,decided_at=now() where id=p_id returning * into a;
   if p_status='approved' then
     insert into public.zw_da_invites (email,enabled) values (a.email,true)
       on conflict (email) do update set enabled=true;
   end if;
 end if;
 return next a;
end;
$$;
revoke all on function public.zw_da_decide_application(uuid,text) from public, anon, authenticated;
grant execute on function public.zw_da_decide_application(uuid,text) to service_role;
