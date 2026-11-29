-- The Edge Function checks this after verifying the user and recipient authorization.
-- Expose only a boolean to the server-side role.
create function public.zw_da_has_login_password(account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users as account
    where account.id = account_id
      and account.email_confirmed_at is not null
      and account.encrypted_password <> ''
  );
$$;

revoke all on function public.zw_da_has_login_password(uuid) from public, anon, authenticated;
grant execute on function public.zw_da_has_login_password(uuid) to service_role;
