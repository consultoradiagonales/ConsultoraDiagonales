-- Restore the private report bucket required by report-access and admin uploads.
-- Existing policies for the radiografias bucket remain scoped by bucket_id.
insert into storage.buckets (id, name, public)
values ('radiografias', 'radiografias', false)
on conflict (id) do update
set public = false;
