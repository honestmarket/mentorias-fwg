-- Mentores convidados: veem e editam só os mentorados que o administrador master liberar
create table if not exists public.mentores (
  email text primary key,
  nome text not null default '',
  mids text[] not null default '{}',
  criado_em timestamptz not null default now()
);
alter table public.mentores enable row level security;
create policy mentores_master on public.mentores for all to authenticated using (public.is_admin()) with check (public.is_admin());
create policy mentores_ver_proprio on public.mentores for select to authenticated using (email = lower(coalesce(auth.jwt() ->> 'email', '')));
grant select, insert, update, delete on public.mentores to authenticated;

create or replace function public.mentor_mids() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((select mids from public.mentores where email = lower(coalesce(auth.jwt() ->> 'email', ''))), '{}'::text[]);
$$;
create or replace function public.is_mentor() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.mentores where email = lower(coalesce(auth.jwt() ->> 'email', '')));
$$;
-- documento pertence a um mentorado liberado para o mentor logado?
create or replace function public.mentor_pode_doc(p_col text, p_id text, p_data jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when p_col in ('mentorados','canvas') then p_id = any(public.mentor_mids())
    when p_col in ('sessoes','tarefas','arquivos','orcamentos','registros') then coalesce(p_data ->> 'mid', '') = any(public.mentor_mids())
    else false end;
$$;
create or replace function public.meu_papel() returns jsonb
language sql stable security definer set search_path = public as $$
  select case
    when public.is_admin() then jsonb_build_object('papel','master')
    when public.is_mentor() then (select jsonb_build_object('papel','mentor','nome',nome,'mids',to_jsonb(mids)) from public.mentores where email = lower(coalesce(auth.jwt() ->> 'email', '')))
    else jsonb_build_object('papel','') end;
$$;
-- pode usar a ConsultorIA sobre este mentorado (master ou mentor liberado)
create or replace function public.consultoria_pode(p_mid text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (p_mid = any(public.mentor_mids()));
$$;

create policy docs_mentor_ler on public.docs for select to authenticated using (public.mentor_pode_doc(col, id, data));
create policy docs_mentor_inserir on public.docs for insert to authenticated with check (col <> 'mentorados' and public.mentor_pode_doc(col, id, data));
create policy docs_mentor_atualizar on public.docs for update to authenticated using (public.mentor_pode_doc(col, id, data)) with check (public.mentor_pode_doc(col, id, data));
create policy docs_mentor_excluir on public.docs for delete to authenticated using (col <> 'mentorados' and public.mentor_pode_doc(col, id, data));

create policy consultoria_docs_mentor on public.consultoria_docs for all to authenticated
  using (escopo = any(public.mentor_mids())) with check (escopo = any(public.mentor_mids()));

create policy arquivos_mentor_insert on storage.objects for insert to authenticated with check (bucket_id = 'arquivos' and public.is_mentor());
create policy arquivos_mentor_select on storage.objects for select to authenticated using (bucket_id = 'arquivos' and public.is_mentor());
create policy arquivos_mentor_delete on storage.objects for delete to authenticated using (bucket_id = 'arquivos' and public.is_mentor() and owner = auth.uid());

-- cadastro (primeiro acesso) liberado para e-mails do master e dos mentores
create or replace function public.somente_admins_cadastro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins where email = lower(new.email))
     and not exists (select 1 from public.mentores where email = lower(new.email)) then
    raise exception 'EMAIL_NAO_CADASTRADO';
  end if;
  return new;
end $$;

revoke execute on function public.mentor_mids(), public.is_mentor(), public.mentor_pode_doc(text,text,jsonb), public.meu_papel(), public.consultoria_pode(text) from public, anon;
grant execute on function public.mentor_mids(), public.is_mentor(), public.mentor_pode_doc(text,text,jsonb), public.meu_papel(), public.consultoria_pode(text) to authenticated;

insert into public.mentores (email, nome) values
  ('ana.moraes@honestmarketbrasil.com.br', 'Ana Moraes'),
  ('gustavo@honestmarketbrasil.com.br', 'Gustavo Sartott')
on conflict (email) do nothing;
