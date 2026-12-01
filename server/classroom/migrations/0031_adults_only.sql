-- реш. 246 (21.10): platform is adults-only 18+. Remove the whole
-- guardian/parental-consent machinery; synthetic data only.
drop table if exists guardians;
alter table users drop column if exists link_code;
delete from consents where kind = 'parental';
delete from roles where kind = 'parent';
delete from users where status = 'pending_consent';

-- consents CHECK (kind) must match the new ConsentKind set
alter table consents drop constraint if exists consents_kind_check;
alter table consents add constraint consents_kind_check check (kind in ('tos','data_processing','ai_usage'));
