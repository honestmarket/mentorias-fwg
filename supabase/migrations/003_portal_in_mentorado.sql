-- Linhas do DRE criadas pelo mentorado no portal: pacote cifrado com a chave do portal (só quem tem usuário e senha consegue gerar ou ler)
create policy docs_portal_in_leitura on public.docs for select to anon, authenticated using (col = 'portal_in');
create policy docs_portal_in_inserir on public.docs for insert to anon, authenticated with check (col = 'portal_in' and octet_length(data::text) < 400000);
create policy docs_portal_in_atualizar on public.docs for update to anon, authenticated using (col = 'portal_in') with check (col = 'portal_in' and octet_length(data::text) < 400000);
grant insert, update on public.docs to anon;
