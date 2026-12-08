-- =====================================================================
-- ລະບົບບັດສະສົມແຕ້ມ (Loyalty) — Supabase schema
-- ໃຊ້ໄດ້ທຸກສາຂາ: ສະມາຊິກ ແລະ ແຕ້ມ ເກັບໄວ້ສ່ວນກາງ
-- ວາງທັງໝົດໃນ Supabase > SQL Editor ແລ້ວກົດ Run (ແລ່ນຊ້ຳໄດ້)
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- ຕາຕະລາງ ----------
create table if not exists branches (
  id serial primary key,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  branch_id int references branches(id),
  role text not null default 'staff' check (role in ('staff','owner')),
  display_name text,
  phone text
);

create table if not exists settings (
  id int primary key default 1 check (id = 1),
  points_per_liter numeric not null default 1,
  daily_cap_liters numeric not null default 1000,
  expiry_months int not null default 12,
  max_kip_per_point numeric not null default 400
);
insert into settings (id) values (1) on conflict (id) do nothing;

create sequence if not exists member_code_seq;

create table if not exists cards (
  code text primary key,
  created_at timestamptz not null default now(),
  used_by bigint
);

create table if not exists members (
  id bigserial primary key,
  code text unique not null,
  phone text unique not null,
  name text,
  plate text,
  vehicle text not null default 'car' check (vehicle in ('car','moto','truck','tractor','other')),
  consent boolean not null default false,
  created_branch int references branches(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists rewards (
  id serial primary key,
  name text not null,
  points int not null check (points > 0),
  cost_kip numeric not null default 0,
  active boolean not null default true,
  sort int not null default 0
);

create table if not exists point_tx (
  id bigserial primary key,
  member_id bigint not null references members(id),
  branch_id int references branches(id),
  staff_id uuid references auth.users(id),
  kind text not null check (kind in ('earn','redeem','adjust')),
  liters numeric,
  points int not null,
  reward_id int references rewards(id),
  note text,
  created_at timestamptz not null default now()
);
create index if not exists point_tx_member_idx on point_tx (member_id, created_at);
create index if not exists point_tx_branch_idx on point_tx (branch_id, created_at);

-- ---------- ຟັງຊັນຊ່ວຍ ----------
create or replace function norm_phone(p text) returns text
language sql immutable as $$ select regexp_replace(coalesce(p,''), '[^0-9]', '', 'g') $$;

create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where user_id = auth.uid() and role = 'owner')
$$;

create or replace function my_branch() returns int
language sql stable security definer set search_path = public as $$
  select branch_id from profiles where user_id = auth.uid()
$$;

-- ແຕ້ມຄົງເຫຼືອ: ຖ້າບໍ່ໄດ້ເຕີມເລີຍເກີນ expiry_months ແຕ້ມເປັນ 0
create or replace function member_balance(mid bigint) returns int
language plpgsql stable security definer set search_path = public as $$
declare last_t timestamptz; total int; exp_m int;
begin
  select expiry_months into exp_m from settings where id = 1;
  select max(created_at) into last_t from point_tx where member_id = mid and kind = 'earn';
  select coalesce(sum(points), 0) into total from point_tx where member_id = mid;
  if last_t is not null and last_t < now() - make_interval(months => exp_m) then
    return 0;
  end if;
  return greatest(total, 0);
end $$;

-- ---------- ຟັງຊັນທີ່ໜ້າເວັບເອີ້ນໃຊ້ ----------
create or replace function whoami() returns table (
  user_id uuid, role text, branch_id int, branch_name text, display_name text)
language sql stable security definer set search_path = public as $$
  select p.user_id, p.role, p.branch_id, b.name, p.display_name
  from profiles p left join branches b on b.id = p.branch_id
  where p.user_id = auth.uid()
$$;

create or replace function find_member(q text) returns table (
  id bigint, code text, phone text, name text, plate text, vehicle text,
  balance int, last_earn timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where user_id = auth.uid()) then
    raise exception 'NO_PROFILE';
  end if;
  return query
    select m.id, m.code, m.phone, m.name, m.plate, m.vehicle, member_balance(m.id),
           (select max(t.created_at) from point_tx t where t.member_id = m.id and t.kind = 'earn'),
           m.created_at
    from members m
    where m.code = upper(trim(q)) or (length(norm_phone(q)) >= 6 and m.phone = norm_phone(q))
    limit 1;
end $$;

create or replace function register_member(
  p_phone text, p_name text, p_plate text, p_vehicle text, p_consent boolean, p_card text default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare pr profiles; ph text := norm_phone(p_phone); c text := nullif(upper(trim(coalesce(p_card,''))), ''); mid bigint;
begin
  select * into pr from profiles where user_id = auth.uid();
  if pr.user_id is null or pr.branch_id is null then raise exception 'NO_PROFILE'; end if;
  if length(ph) < 8 then raise exception 'BAD_PHONE'; end if;
  if not coalesce(p_consent, false) then raise exception 'NO_CONSENT'; end if;
  if exists (select 1 from members where phone = ph) then raise exception 'PHONE_EXISTS'; end if;
  if exists (select 1 from profiles where norm_phone(phone) = ph and ph <> '') then raise exception 'STAFF_PHONE'; end if;
  if c is not null then
    if not exists (select 1 from cards where code = c) then raise exception 'BAD_CARD'; end if;
    if exists (select 1 from cards where code = c and used_by is not null) then raise exception 'CARD_USED'; end if;
  else
    c := 'M' || lpad(nextval('member_code_seq')::text, 6, '0');
  end if;
  insert into members (code, phone, name, plate, vehicle, consent, created_branch, created_by)
  values (c, ph, nullif(trim(p_name), ''), nullif(upper(trim(p_plate)), ''),
          coalesce(nullif(p_vehicle, ''), 'car'), true, pr.branch_id, auth.uid())
  returning id into mid;
  update cards set used_by = mid where code = c;
  return mid;
end $$;

-- ໃຫ້ບັດໃໝ່ແທນບັດທີ່ເສຍ (ແຕ້ມເດີມຢູ່ຄືເກົ່າ)
create or replace function replace_card(p_member bigint, p_card text) returns void
language plpgsql security definer set search_path = public as $$
declare c text := upper(trim(coalesce(p_card,'')));
begin
  if not exists (select 1 from profiles where user_id = auth.uid() and branch_id is not null) then raise exception 'NO_PROFILE'; end if;
  if not exists (select 1 from cards where code = c) then raise exception 'BAD_CARD'; end if;
  if exists (select 1 from cards where code = c and used_by is not null) then raise exception 'CARD_USED'; end if;
  update members set code = c where id = p_member;
  if not found then raise exception 'NO_MEMBER'; end if;
  update cards set used_by = p_member where code = c;
end $$;

create or replace function earn_points(p_member bigint, p_liters numeric, p_note text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare pr profiles; st settings; m members; today_l numeric; bal int; last_t timestamptz; pts int;
begin
  select * into pr from profiles where user_id = auth.uid();
  if pr.user_id is null or pr.branch_id is null then raise exception 'NO_PROFILE'; end if;
  select * into st from settings where id = 1;
  -- ລັອກແຖວສະມາຊິກ ກັນການບັນທຶກພ້ອມກັນເກີນເພດານຕໍ່ວັນ (ຄືກັບ redeem_reward)
  select * into m from members where id = p_member for update;
  if m.id is null then raise exception 'NO_MEMBER'; end if;
  if p_liters is null or p_liters <= 0 or p_liters > 2000 then raise exception 'BAD_LITERS'; end if;
  if exists (select 1 from profiles where norm_phone(phone) = m.phone and coalesce(phone,'') <> '') then
    raise exception 'STAFF_PHONE';
  end if;
  select coalesce(sum(liters), 0) into today_l from point_tx
   where member_id = p_member and kind = 'earn'
     and created_at >= (date_trunc('day', now() at time zone 'Asia/Vientiane') at time zone 'Asia/Vientiane');
  if today_l + p_liters > st.daily_cap_liters then raise exception 'DAILY_CAP'; end if;
  -- ແຕ້ມໝົດອາຍຸ: ບັນທຶກຕັດອອກກ່ອນໃຫ້ແຕ້ມໃໝ່
  select max(created_at) into last_t from point_tx where member_id = p_member and kind = 'earn';
  select coalesce(sum(points), 0) into bal from point_tx where member_id = p_member;
  if last_t is not null and last_t < now() - make_interval(months => st.expiry_months) and bal > 0 then
    insert into point_tx (member_id, branch_id, staff_id, kind, points, note)
    values (p_member, pr.branch_id, auth.uid(), 'adjust', -bal, 'expired');
  end if;
  pts := floor(p_liters * st.points_per_liter);
  insert into point_tx (member_id, branch_id, staff_id, kind, liters, points, note)
  values (p_member, pr.branch_id, auth.uid(), 'earn', p_liters, pts, nullif(trim(p_note), ''));
  return member_balance(p_member);
end $$;

create or replace function redeem_reward(p_member bigint, p_reward int) returns int
language plpgsql security definer set search_path = public as $$
declare pr profiles; r rewards; bal int;
begin
  select * into pr from profiles where user_id = auth.uid();
  if pr.user_id is null or pr.branch_id is null then raise exception 'NO_PROFILE'; end if;
  select * into r from rewards where id = p_reward and active;
  if r.id is null then raise exception 'NO_REWARD'; end if;
  perform 1 from members where id = p_member for update;
  if not found then raise exception 'NO_MEMBER'; end if;
  bal := member_balance(p_member);
  if bal < r.points then raise exception 'NOT_ENOUGH'; end if;
  insert into point_tx (member_id, branch_id, staff_id, kind, points, reward_id)
  values (p_member, pr.branch_id, auth.uid(), 'redeem', -r.points, r.id);
  return member_balance(p_member);
end $$;

-- ລາຍການຫຼ້າສຸດຂອງສາຂາຕົນເອງ (ເຈົ້າຂອງເຫັນທຸກສາຂາ)
create or replace function recent_tx(p_limit int default 50) returns table (
  id bigint, created_at timestamptz, kind text, liters numeric, points int, note text,
  member_code text, member_name text, reward_name text, branch_name text, staff_name text)
language sql stable security definer set search_path = public as $$
  select t.id, t.created_at, t.kind, t.liters, t.points, t.note, m.code, m.name, r.name, b.name, p.display_name
  from point_tx t
  join members m on m.id = t.member_id
  left join rewards r on r.id = t.reward_id
  left join branches b on b.id = t.branch_id
  left join profiles p on p.user_id = t.staff_id
  where exists (select 1 from profiles where user_id = auth.uid())
    and (is_owner() or t.branch_id = my_branch())
  order by t.created_at desc
  limit least(greatest(p_limit, 1), 500)
$$;

create or replace function member_history(p_member bigint) returns table (
  created_at timestamptz, kind text, liters numeric, points int, note text, reward_name text, branch_name text)
language sql stable security definer set search_path = public as $$
  select t.created_at, t.kind, t.liters, t.points, t.note, r.name, b.name
  from point_tx t left join rewards r on r.id = t.reward_id left join branches b on b.id = t.branch_id
  where t.member_id = p_member and exists (select 1 from profiles where user_id = auth.uid())
  order by t.created_at desc limit 100
$$;

-- ---------- ສຳລັບເຈົ້າຂອງ ----------
create or replace function owner_adjust(p_member bigint, p_points int, p_note text) returns int
language plpgsql security definer set search_path = public as $$
begin
  if not is_owner() then raise exception 'NOT_OWNER'; end if;
  if p_points = 0 or coalesce(trim(p_note), '') = '' then raise exception 'BAD_INPUT'; end if;
  insert into point_tx (member_id, branch_id, staff_id, kind, points, note)
  values (p_member, my_branch(), auth.uid(), 'adjust', p_points, trim(p_note));
  return member_balance(p_member);
end $$;

create or replace function reserve_cards(n int) returns setof text
language plpgsql security definer set search_path = public as $$
declare i int; c text;
begin
  if not is_owner() then raise exception 'NOT_OWNER'; end if;
  if n < 1 or n > 500 then raise exception 'BAD_INPUT'; end if;
  for i in 1..n loop
    loop
      c := 'C' || upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8));
      exit when not exists (select 1 from cards where code = c);
    end loop;
    insert into cards (code) values (c);
    return next c;
  end loop;
end $$;

create or replace function unused_cards() returns setof text
language sql stable security definer set search_path = public as $$
  select code from cards where used_by is null and is_owner() order by created_at, code
$$;

-- ກຳນົດສິດຜູ້ໃຊ້: ສ້າງ user ໃນ Authentication ກ່ອນ ແລ້ວໃຊ້ອີເມວນີ້ຜູກກັບສາຂາ
create or replace function assign_user(p_email text, p_branch int, p_role text, p_name text, p_phone text)
returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if not is_owner() then raise exception 'NOT_OWNER'; end if;
  select id into uid from auth.users where lower(email) = lower(trim(p_email));
  if uid is null then raise exception 'NO_USER'; end if;
  if p_role not in ('staff','owner') then raise exception 'BAD_INPUT'; end if;
  insert into profiles (user_id, branch_id, role, display_name, phone)
  values (uid, p_branch, p_role, nullif(trim(p_name), ''), nullif(norm_phone(p_phone), ''))
  on conflict (user_id) do update set branch_id = excluded.branch_id, role = excluded.role,
    display_name = excluded.display_name, phone = excluded.phone;
end $$;

create or replace function list_users() returns table (
  email text, role text, branch_id int, branch_name text, display_name text, phone text)
language sql stable security definer set search_path = public, auth as $$
  select u.email::text, p.role, p.branch_id, b.name, p.display_name, p.phone
  from profiles p join auth.users u on u.id = p.user_id left join branches b on b.id = p.branch_id
  where is_owner() order by b.name nulls first, p.role, u.email
$$;

create or replace function owner_members(q text default null) returns table (
  id bigint, code text, phone text, name text, plate text, vehicle text, branch_name text,
  created_at timestamptz, balance int, liters_30d numeric, last_earn timestamptz)
language sql stable security definer set search_path = public as $$
  select m.id, m.code, m.phone, m.name, m.plate, m.vehicle, b.name, m.created_at, member_balance(m.id),
    (select coalesce(sum(liters),0) from point_tx t where t.member_id = m.id and t.kind = 'earn' and t.created_at > now() - interval '30 days'),
    (select max(created_at) from point_tx t where t.member_id = m.id and t.kind = 'earn')
  from members m left join branches b on b.id = m.created_branch
  where is_owner() and (q is null or q = '' or m.phone like '%' || norm_phone(q) || '%' and norm_phone(q) <> ''
        or m.code ilike '%' || q || '%' or m.name ilike '%' || q || '%' or m.plate ilike '%' || q || '%')
  order by 10 desc, m.created_at desc
  limit 300
$$;

create or replace function owner_report(p_from date, p_to date) returns table (
  branch_id int, branch_name text, new_members bigint, earn_count bigint, liters numeric,
  points_earned bigint, redeem_count bigint, points_redeemed bigint, reward_cost numeric)
language sql stable security definer set search_path = public as $$
  with tx as (
    select t.* from point_tx t
    where (t.created_at at time zone 'Asia/Vientiane')::date between p_from and p_to
  )
  select b.id, b.name,
    (select count(*) from members m where m.created_branch = b.id
       and (m.created_at at time zone 'Asia/Vientiane')::date between p_from and p_to),
    (select count(*) from tx where tx.branch_id = b.id and kind = 'earn'),
    (select coalesce(sum(liters),0) from tx where tx.branch_id = b.id and kind = 'earn'),
    (select coalesce(sum(points),0) from tx where tx.branch_id = b.id and kind = 'earn'),
    (select count(*) from tx where tx.branch_id = b.id and kind = 'redeem'),
    (select coalesce(-sum(points),0) from tx where tx.branch_id = b.id and kind = 'redeem'),
    (select coalesce(sum(r.cost_kip),0) from tx join rewards r on r.id = tx.reward_id where tx.branch_id = b.id and kind = 'redeem')
  from branches b
  where is_owner()
  order by b.id
$$;

create or replace function owner_staff_report(p_from date, p_to date) returns table (
  branch_name text, staff_name text, earn_count bigint, liters numeric, distinct_members bigint, max_liters numeric)
language sql stable security definer set search_path = public as $$
  select b.name, coalesce(p.display_name, '?'), count(*), coalesce(sum(t.liters),0), count(distinct t.member_id), max(t.liters)
  from point_tx t left join profiles p on p.user_id = t.staff_id left join branches b on b.id = t.branch_id
  where is_owner() and t.kind = 'earn'
    and (t.created_at at time zone 'Asia/Vientiane')::date between p_from and p_to
  group by b.name, p.display_name
  order by sum(t.liters) desc
$$;

-- ---------- ສິດການເຂົ້າເຖິງ (RLS) ----------
alter table branches enable row level security;
alter table profiles enable row level security;
alter table settings enable row level security;
alter table members enable row level security;
alter table rewards enable row level security;
alter table point_tx enable row level security;
alter table cards enable row level security;

drop policy if exists branches_read on branches;
create policy branches_read on branches for select to authenticated using (true);
drop policy if exists branches_owner on branches;
create policy branches_owner on branches for all to authenticated using (is_owner()) with check (is_owner());

drop policy if exists profiles_read on profiles;
create policy profiles_read on profiles for select to authenticated using (user_id = auth.uid() or is_owner());

drop policy if exists settings_read on settings;
create policy settings_read on settings for select to authenticated using (true);
drop policy if exists settings_owner on settings;
create policy settings_owner on settings for update to authenticated using (is_owner()) with check (is_owner());

drop policy if exists rewards_read on rewards;
create policy rewards_read on rewards for select to authenticated using (true);
drop policy if exists rewards_owner on rewards;
create policy rewards_owner on rewards for all to authenticated using (is_owner()) with check (is_owner());

drop policy if exists members_owner on members;
create policy members_owner on members for select to authenticated using (is_owner());
drop policy if exists members_owner_upd on members;
create policy members_owner_upd on members for update to authenticated using (is_owner()) with check (is_owner());

drop policy if exists point_tx_read on point_tx;
create policy point_tx_read on point_tx for select to authenticated using (is_owner() or branch_id = my_branch());
-- ບໍ່ມີ policy insert/update/delete: ບັນທຶກແຕ້ມໄດ້ຜ່ານຟັງຊັນເທົ່ານັ້ນ ແລະ ລຶບບໍ່ໄດ້

drop policy if exists cards_owner on cards;
create policy cards_owner on cards for select to authenticated using (is_owner());

-- ຟັງຊັນ: ຄົນທີ່ບໍ່ໄດ້ login ໃຊ້ບໍ່ໄດ້
revoke execute on all functions in schema public from anon, public;
grant execute on all functions in schema public to authenticated;
grant usage on all sequences in schema public to authenticated;
