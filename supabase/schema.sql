-- Base Supabase de Whatstock e (cartes japonaises de la série e). Projet Supabase à part, sans lien avec mes-cartes.
-- À coller une fois dans l'éditeur SQL d'un projet neuf. Puis enregistrer l'empreinte de la clé de l'app (voir en bas).
--
-- Principe : la table n'est lisible par personne de l'extérieur (RLS sans règle, aucun droit pour anon).
-- Tout passe par public.api(key, action, args), qui vérifie la clé de l'app (son empreinte SHA-256 est dans private.settings).

create extension if not exists pg_cron;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.settings (k text primary key, v text not null);
create table if not exists private.backups (taken_at timestamptz primary key default clock_timestamp(), n integer not null, data jsonb not null);
create table if not exists private.ref_last (prefix text primary key, last integer not null);

create table if not exists public.cards (
  pos bigserial,
  uid text primary key,
  name text not null,
  bought_on date,
  ed1 boolean not null default false,
  holo boolean not null default false,
  achat numeric not null,
  frais numeric,
  fdp numeric,
  total numeric generated always as (achat + coalesce(frais, 0) + coalesce(fdp, 0)) stored,
  vente numeric,
  img text,
  seller text,
  sold_on date,
  binder boolean not null default false,
  note text,
  updated_at timestamptz not null default now(),
  cond text check (cond in ('MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO')),
  ref text unique
);
alter table public.cards enable row level security;
revoke all on public.cards from anon, authenticated;
revoke all on sequence public.cards_pos_seq from anon, authenticated;

-- Outils
create or replace function private.num(s text) returns numeric language plpgsql immutable set search_path to '' as $$
begin
  return nullif(replace(regexp_replace(coalesce(s, ''), '\s', '', 'g'), ',', '.'), '')::numeric;
exception when others then return null;
end $$;

create or replace function private.day(s text) returns date language plpgsql immutable set search_path to '' as $$
begin
  if coalesce(s, '') = '' then return null; end if;
  if s !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Date invalide'; end if;
  return s::date;
end $$;

create or replace function private.gen(x numeric) returns text language sql immutable set search_path to '' as $$
  select case when x is null then '' else replace(trim_scale(x)::text, '.', ',') end $$;

create or replace function private.dec2(x numeric) returns text language sql immutable set search_path to '' as $$
  select case when x is null then '' else replace(to_char(x, 'FM9999999990.00'), '.', ',') end $$;

create or replace function private.check_card(c jsonb) returns void language plpgsql immutable set search_path to '' as $$
begin
  if c is null or btrim(coalesce(c->>'name', '')) = '' then raise exception 'Nom de carte manquant'; end if;
  if private.num(c->>'achat') is null then raise exception 'Prix d''achat invalide'; end if;
  perform private.day(c->>'date'), private.day(c->>'soldOn');
  if coalesce(c->>'cond', '') not in ('', 'MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO') then raise exception 'État invalide'; end if;
end $$;

-- Code court de chaque carte : série et n° de la carte japonaise, puis une lettre (« E1-097-A », « E1-097-B »…).
create or replace function private.ref_prefix(img text) returns text language sql immutable set search_path to '' as $$
  select m[1] || '-' || m[2] from regexp_match(coalesce(img, ''), '([^/]+)/([^/]+)$') m $$;

create or replace function private.set_ref() returns trigger language plpgsql set search_path to '' as $$
declare p text := private.ref_prefix(new.img);
begin
  if tg_op = 'INSERT' and exists (select 1 from public.cards where uid = new.uid) then return new; end if;
  if p is null then new.ref := null;
  elsif new.ref is null or new.ref not like p || '-_' then
    insert into private.ref_last as r values (p, 65) on conflict (prefix) do update set last = r.last + 1
      returning p || '-' || chr(r.last) into new.ref;
  end if;
  return new;
end $$;
drop trigger if exists set_ref on public.cards;
create trigger set_ref before insert or update of img on public.cards for each row execute function private.set_ref();

-- Toutes les cartes, sous la forme de lignes de tableur attendue par l'app (1re ligne : en-têtes).
create or replace function private.rows() returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_array(jsonb_build_array('Nom Carte', 'Date achat', 'ED1', 'Holo', 'Prix achat', 'Frais Plateforme', 'FDP',
      'Prix total', '+15%', '+30%', '+50%', 'Prix vente (net)', 'Marge nette', 'Marge %', 'ID carte', 'Vendeur', 'UID',
      'Date vente', 'Binder', 'Note', 'État', 'Code'))
    || coalesce(jsonb_agg(jsonb_build_array(
      c.name, coalesce(to_char(c.bought_on, 'DD/MM/YYYY'), ''),
      case when c.ed1 then 'x' else '' end, case when c.holo then 'x' else '' end,
      private.gen(c.achat), private.gen(c.frais), private.gen(c.fdp), private.dec2(c.total),
      round(c.total * 1.15)::text, round(c.total * 1.3)::text, round(c.total * 1.5)::text,
      private.gen(c.vente),
      case when c.vente is null then '' else private.dec2(c.vente - c.total) || ' €' end,
      case when c.vente is null or c.total = 0 then ''
           else replace(to_char(round((c.vente - c.total) / c.total * 100, 1), 'FM9999990.0'), '.', ',') || '%' end,
      coalesce(c.img, ''), coalesce(c.seller, ''), c.uid, coalesce(to_char(c.sold_on, 'DD/MM/YYYY'), ''),
      case when c.binder then 'x' else '' end, coalesce(c.note, ''), coalesce(c.cond, ''), coalesce(c.ref, '')
    ) order by c.pos), '[]'::jsonb)
  from public.cards c $$;

-- Point d'entrée unique de l'app.
create or replace function public.api(key text, action text, args jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  c jsonb;
  _uid text;
  _vente numeric;
  _today date := (now() at time zone 'Europe/Paris')::date;
begin
  if encode(sha256(convert_to(coalesce(key, ''), 'UTF8')), 'hex')
     is distinct from (select v from private.settings where k = 'app_key_sha256') then
    return jsonb_build_object('error', 'Clé invalide', 'auth', true);
  end if;
  begin
    case action
      when 'rows' then null;
      when 'add' then
        c := args->0;
        perform private.check_card(c);
        _uid := case when coalesce(c->>'uid', '') ~ '^[0-9a-f]{10}$' then c->>'uid' else substr(md5(random()::text), 1, 10) end;
        insert into public.cards (uid, name, bought_on, ed1, holo, achat, frais, fdp, img, seller, binder, note, cond)
        values (_uid, left(btrim(c->>'name'), 100), private.day(c->>'date'), coalesce((c->>'ed1')::boolean, false),
                coalesce((c->>'holo')::boolean, false), private.num(c->>'achat'), private.num(c->>'frais'),
                private.num(c->>'fdp'), left(btrim(c->>'id'), 80), left(btrim(c->>'seller'), 80),
                coalesce((c->>'binder')::boolean, false), left(btrim(c->>'note'), 300), nullif(c->>'cond', ''))
        on conflict (uid) do nothing;
      when 'update' then
        _uid := args->>0; c := args->1;
        perform private.check_card(c);
        _vente := private.num(c->>'vente');
        update public.cards set
          name = left(btrim(c->>'name'), 100), bought_on = private.day(c->>'date'),
          ed1 = coalesce((c->>'ed1')::boolean, false), holo = coalesce((c->>'holo')::boolean, false),
          achat = private.num(c->>'achat'), frais = private.num(c->>'frais'), fdp = private.num(c->>'fdp'),
          vente = _vente, img = left(btrim(c->>'id'), 80), seller = left(btrim(c->>'seller'), 80),
          binder = coalesce((c->>'binder')::boolean, false), note = left(btrim(c->>'note'), 300), cond = nullif(c->>'cond', ''),
          -- Date de vente : celle saisie, sinon aujourd'hui pour une carte qui vient d'être vendue ; effacée si plus vendue.
          sold_on = case when _vente is null then null else coalesce(private.day(c->>'soldOn'), sold_on, _today) end,
          updated_at = now()
        where uid = _uid;
        if not found then raise exception 'Carte introuvable, actualise l''app'; end if;
      when 'delete' then
        delete from public.cards where uid = args->>0;
      when 'sold' then
        _vente := private.num(args->>1);
        if _vente is null then raise exception 'Prix de vente invalide'; end if;
        update public.cards set vente = _vente, sold_on = coalesce(private.day(args->>2), _today), updated_at = now() where uid = args->>0;
        if not found then raise exception 'Carte introuvable, actualise l''app'; end if;
      else raise exception 'Action inconnue';
    end case;
  exception when others then
    return jsonb_build_object('error', sqlerrm);
  end;
  return jsonb_build_object('data', private.rows());
end $$;
revoke all on function public.api(text, text, jsonb) from public;
grant execute on function public.api(text, text, jsonb) to anon, authenticated;

-- Sauvegarde quotidienne (3 h), gardée 60 jours. Restaurer : select private.restore('<taken_at>');
create or replace function private.backup() returns void language sql security definer set search_path to '' as $$
  insert into private.backups (n, data)
    select count(*), coalesce(jsonb_agg(to_jsonb(c) - 'total' order by c.pos), '[]') from public.cards c;
  delete from private.backups where taken_at < now() - interval '60 days';
$$;

create or replace function private.restore(snap timestamptz) returns integer language plpgsql security definer set search_path to '' as $$
declare b jsonb;
begin
  select data into b from private.backups where taken_at = snap;
  if b is null then raise exception 'Pas de sauvegarde à %', snap; end if;
  perform private.backup(); -- l'état actuel est gardé avant d'être remplacé
  delete from public.cards;
  insert into public.cards (pos, uid, name, bought_on, ed1, holo, achat, frais, fdp, vente, img, seller, sold_on, binder, note, updated_at, cond, ref)
    select pos, uid, name, bought_on, ed1, holo, achat, frais, fdp, vente, img, seller, sold_on, binder, note, updated_at, cond, ref
    from jsonb_populate_recordset(null::public.cards, b);
  return jsonb_array_length(b);
end $$;
revoke all on function private.backup(), private.restore(timestamptz) from public, anon, authenticated;

select cron.schedule('whatstock-e-backup', '0 3 * * *', 'select private.backup()');

-- Clé de l'app : on ne garde que son empreinte. Remplacer <EMPREINTE> par le SHA-256 (hex) de la clé envoyée dans le lien d'installation.
-- insert into private.settings values ('app_key_sha256', '<EMPREINTE>') on conflict (k) do update set v = excluded.v;
