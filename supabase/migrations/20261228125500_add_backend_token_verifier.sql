create or replace function public.verify_backend_token_hash(p_hash text)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1
    from private.backend_tokens
    where token_sha256 = p_hash
      and is_active = true
  );
$$;

create or replace function public.increment_creator_code_usage(p_code text)
returns void
language sql
volatile
security invoker
set search_path = ''
as $$
  update public.creator_codes
  set uses_count = uses_count + 1
  where code = upper(btrim(p_code))
    and is_active = true;
$$;
