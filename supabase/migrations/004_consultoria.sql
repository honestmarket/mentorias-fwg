-- ConsultorIA: base de conhecimento (livro do mentor + materiais de cada mentorado)
create table if not exists public.consultoria_docs (
  id bigserial primary key,
  escopo text not null,            -- 'livro' (todos) ou o id do mentorado (só ele)
  fonte_id text not null,
  titulo text,
  ordem int default 0,
  texto text not null,
  tsv tsvector generated always as (to_tsvector('portuguese', coalesce(titulo,'') || ' ' || texto)) stored,
  criado_em timestamptz default now()
);
create index if not exists consultoria_docs_tsv on public.consultoria_docs using gin (tsv);
create index if not exists consultoria_docs_escopo on public.consultoria_docs (escopo, fonte_id);
alter table public.consultoria_docs enable row level security;
create policy consultoria_docs_admin on public.consultoria_docs for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- segredo compartilhado com a Netlify Function (env CONSULTORIA_SECRET); sem políticas = ninguém lê pela API
create table if not exists public.consultoria_cfg (id int primary key default 1, segredo text not null);
alter table public.consultoria_cfg enable row level security;
-- insert into public.consultoria_cfg (id, segredo) values (1, '<segredo>');  -- feito fora do repositório

create or replace function public.consultoria_buscar(p_segredo text, p_mid text, p_consulta text, p_limite integer default 8)
 returns table(escopo text, titulo text, ordem integer, texto text, rank real)
 language plpgsql stable security definer set search_path to 'public'
as $function$
declare q tsquery;
begin
  if not exists (select 1 from public.consultoria_cfg c where c.segredo = p_segredo) then
    raise exception 'acesso negado';
  end if;
  begin
    q := to_tsquery('portuguese', nullif(replace(plainto_tsquery('portuguese', coalesce(p_consulta,''))::text, ' & ', ' | '), ''));
  exception when others then q := null;
  end;
  if q is null then return; end if;
  return query
    (select d.escopo, d.titulo, d.ordem, d.texto, ts_rank_cd(d.tsv, q) as rank
       from public.consultoria_docs d where d.escopo = 'livro' and d.tsv @@ q order by 5 desc limit greatest(1, p_limite))
    union all
    (select d.escopo, d.titulo, d.ordem, d.texto, ts_rank_cd(d.tsv, q) as rank
       from public.consultoria_docs d where p_mid is not null and d.escopo = p_mid and d.tsv @@ q order by 5 desc limit greatest(1, p_limite));
end $function$;
grant execute on function public.consultoria_buscar(text, text, text, integer) to anon, authenticated;

create or replace function public.consultoria_resumo()
 returns table(escopo text, fonte_id text, titulo text, trechos bigint)
 language sql stable set search_path to 'public'
as $function$
  select escopo, fonte_id, min(titulo), count(*) from public.consultoria_docs group by escopo, fonte_id order by 1, 3;
$function$;
