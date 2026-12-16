begin;

-- Editorial publication belongs to the authenticated administrative backend.
revoke execute on function public.publish_noticia(uuid) from public, anon, authenticated;
grant execute on function public.publish_noticia(uuid) to service_role;

-- These views include personal/operational data; only the admin backend uses them.
alter view public.visitor_activity_summary set (security_invoker = true);
alter view public.pdf_download_metrics set (security_invoker = true);
revoke all on public.visitor_activity_summary, public.pdf_download_metrics from public, anon, authenticated;
grant select on public.visitor_activity_summary, public.pdf_download_metrics to service_role;

-- A browser must never create or rewrite its own verification challenges.
drop policy if exists "Whatsapp verification public insert" on public.whatsapp_verifications;
drop policy if exists "Whatsapp verification anon insert" on public.whatsapp_verifications;
revoke all on public.whatsapp_verifications from public, anon, authenticated;
grant select, insert, update, delete on public.whatsapp_verifications to service_role;

-- Knowing a visitor UUID is not proof of ownership of a previously anonymous row.
drop policy if exists "Visitor profiles authenticated owner update" on public.visitor_profiles;
create policy "Visitor profiles authenticated owner update"
on public.visitor_profiles for update to authenticated
using (auth_user_id = auth.uid()) with check (auth_user_id = auth.uid());

-- Prevent attributing new records to another account while preserving public intake.
drop policy if exists "Visitor profiles public touch insert" on public.visitor_profiles;
create policy "Visitor profiles public touch insert"
on public.visitor_profiles for insert to anon, authenticated
with check (visitor_id is not null and (auth_user_id is null or auth_user_id = auth.uid()));
drop policy if exists "Contactos public intake insert" on public.contactos;
create policy "Contactos public intake insert"
on public.contactos for insert to anon, authenticated
with check (visitor_id is not null and phone is not null
  and length(regexp_replace(phone, '\D', '', 'g')) between 10 and 15
  and coalesce(consent_terms, false) = true
  and (auth_user_id is null or auth_user_id = auth.uid()));

-- RLS does not protect TRUNCATE; browser roles have no use for DDL privileges.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

notify pgrst, 'reload schema';
commit;
