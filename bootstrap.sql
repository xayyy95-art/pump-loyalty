-- =====================================================================
-- ແລ່ນຄັ້ງດຽວ ຫຼັງຈາກແລ່ນ schema.sql ແລະ ສ້າງ user ເຈົ້າຂອງ (ຕົວທ່ານ) ໃນ
-- Authentication > Users > Add user ແລ້ວ
-- ປ່ຽນ 'owner@example.com' ເປັນອີເມວຂອງທ່ານ ແລະ ຊື່ສາຂາໃຫ້ຖືກ
-- =====================================================================

insert into branches (name) values ('ສາຂາ 1 (ທົດລອງ)');

insert into profiles (user_id, branch_id, role, display_name)
select id, (select min(id) from branches), 'owner', 'ເຈົ້າຂອງ'
from auth.users where lower(email) = lower('owner@example.com')
on conflict (user_id) do update set role = 'owner';

-- ລາງວັນຕົວຢ່າງ (ແກ້ໄຂໄດ້ໃນໜ້າເວັບ) — 1 ແຕ້ມ ≈ 400 ກີບ (10% ຂອງກຳໄລຕໍ່ລິດ)
insert into rewards (name, points, cost_kip, sort) values
  ('ສ່ວນຫຼຸດນ້ຳມັນ 20,000 ກີບ', 50, 20000, 1),
  ('ສ່ວນຫຼຸດນ້ຳມັນ 50,000 ກີບ', 125, 50000, 2);
