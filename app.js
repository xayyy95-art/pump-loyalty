/* ລະບົບບັດສະສົມແຕ້ມ — ໜ້າເວັບ (ພະນັກງານ + ເຈົ້າຂອງ) */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const root = document.getElementById('root');
  const $ = (s, el = document) => el.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = n => Math.round(Number(n) || 0).toLocaleString('en-US');
  const fmtL = n => (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const today = () => iso(new Date());
  const dt = s => { const d = new Date(s); return d.toLocaleDateString('en-GB') + ' ' + d.toTimeString().slice(0, 5); };
  const maskPhone = p => p ? '•••• ' + String(p).slice(-4) : '';
  const VEH = { car: 'ລົດໃຫຍ່', moto: 'ລົດຈັກ', truck: 'ລົດບັນທຸກ', tractor: 'ລົດໄຖ', other: 'ອື່ນໆ' };
  const KIND = { earn: 'ໄດ້ແຕ້ມ', redeem: 'ແລກລາງວັນ', adjust: 'ປັບແຕ້ມ' };
  const ERR = {
    NO_PROFILE: 'ບັນຊີນີ້ຍັງບໍ່ໄດ້ຜູກກັບສາຂາ ໃຫ້ເຈົ້າຂອງຕັ້ງໃຫ້ກ່ອນ',
    BAD_PHONE: 'ເບີໂທບໍ່ຖືກຕ້ອງ (ຢ່າງໜ້ອຍ 8 ຕົວເລກ)',
    NO_CONSENT: 'ຕ້ອງຖາມລູກຄ້າ ແລະ ຕິກຍິນຍອມກ່ອນ',
    PHONE_EXISTS: 'ເບີນີ້ເປັນສະມາຊິກແລ້ວ ໃຫ້ຄົ້ນຫາແທນ',
    STAFF_PHONE: 'ເບີນີ້ເປັນເບີພະນັກງານ ໃຫ້ແຕ້ມບໍ່ໄດ້',
    BAD_CARD: 'ລະຫັດບັດນີ້ບໍ່ມີໃນລະບົບ',
    CARD_USED: 'ບັດນີ້ຖືກໃຊ້ແລ້ວ',
    NO_MEMBER: 'ບໍ່ພົບສະມາຊິກ',
    BAD_LITERS: 'ຈຳນວນລິດບໍ່ຖືກຕ້ອງ',
    DAILY_CAP: 'ເກີນເພດານລິດຕໍ່ມື້ຂອງເບີນີ້ ກວດເບິ່ງກັບເຈົ້າຂອງ',
    NO_REWARD: 'ລາງວັນນີ້ປິດໃຊ້ແລ້ວ',
    NOT_ENOUGH: 'ແຕ້ມບໍ່ພໍ',
    NOT_OWNER: 'ສະເພາະເຈົ້າຂອງ',
    NO_USER: 'ບໍ່ພົບອີເມວນີ້ ໃຫ້ສ້າງ user ໃນ Supabase ກ່ອນ',
    BAD_INPUT: 'ຂໍ້ມູນບໍ່ຄົບ ຫຼື ບໍ່ຖືກຕ້ອງ'
  };
  const errText = e => {
    const m = String(e && (e.message || e.error_description || e) || '');
    const k = Object.keys(ERR).find(k => m.includes(k));
    if (k) return ERR[k];
    if (/Invalid login/i.test(m)) return 'ອີເມວ ຫຼື ລະຫັດຜ່ານບໍ່ຖືກ';
    if (/Failed to fetch|NetworkError|network/i.test(m)) return 'ເຊື່ອມຕໍ່ອິນເຕີເນັດບໍ່ໄດ້ ລອງໃໝ່';
    return 'ເກີດຂໍ້ຜິດພາດ: ' + m;
  };

  if (!CFG.supabaseUrl || !CFG.supabaseAnonKey || !window.supabase) {
    root.innerHTML = '<main><div class="panel"><h2>ຍັງບໍ່ໄດ້ຕັ້ງຄ່າ</h2><p>ໃສ່ Project URL ແລະ anon key ຂອງ Supabase ໃນໄຟລ໌ <b>config.js</b> ກ່ອນ</p></div></main>';
    return;
  }
  const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
  const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args || {}); if (error) throw error; return data; };

  const S = { me: null, tab: 'home', member: null, rewards: [], settings: null, msg: null, bad: false, confirm: null, repFrom: today().slice(0, 8) + '01', repTo: today(), printCodes: [] };
  const say = (m, bad) => { S.msg = m; S.bad = !!bad; };
  const isOwner = () => S.me && S.me.role === 'owner';

  // ---------- ໂຄງໜ້າ ----------
  function shell(body) {
    const tabs = [['home', 'ໃຫ້ແຕ້ມ / ແລກ'], ['register', 'ສະໝັກໃໝ່'], ['recent', 'ລາຍການ']];
    if (isOwner()) tabs.push(['report', 'ລາຍງານ'], ['members', 'ສະມາຊິກ'], ['rewards', 'ລາງວັນ'], ['cards', 'ພິມບັດ'], ['settings', 'ຕັ້ງຄ່າ']);
    root.innerHTML = `<header class="top"><div class="brand"><h1>${esc(CFG.appName || 'ບັດສະສົມແຕ້ມ')}</h1>
      <span class="who">${esc(S.me.display_name || '')} · ${esc(S.me.branch_name || '')}<button data-act="logout">ອອກ</button></span></div>
      <nav class="tabs">${tabs.map(([k, n]) => `<button data-act="tab" data-v="${k}" class="${S.tab === k ? 'on' : ''}">${n}</button>`).join('')}</nav></header>
      <main>${S.msg ? `<div class="msg ${S.bad ? 'bad' : 'good'}">${esc(S.msg)}</div>` : ''}${body}</main>`;
  }
  async function render() {
    try {
      const v = S.tab;
      if (v === 'home') shell(homeView());
      else if (v === 'register') shell(registerView());
      else if (v === 'recent') shell(await recentView());
      else if (v === 'report' && isOwner()) shell(await reportView());
      else if (v === 'members' && isOwner()) shell(await membersView());
      else if (v === 'rewards' && isOwner()) shell(await rewardsView());
      else if (v === 'cards' && isOwner()) shell(await cardsView());
      else if (v === 'settings' && isOwner()) shell(await settingsView());
      else { S.tab = 'home'; shell(homeView()); }
    } catch (e) { say(errText(e), true); shell(''); }
  }

  // ---------- ເຂົ້າສູ່ລະບົບ ----------
  function loginView() {
    root.innerHTML = `<main style="max-width:420px"><div class="panel" style="margin-top:10vh"><h2>${esc(CFG.appName || 'ບັດສະສົມແຕ້ມ')}</h2>
      ${S.msg ? `<div class="msg bad">${esc(S.msg)}</div>` : ''}
      <form id="fLogin"><label class="f"><span>ອີເມວ</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="f"><span>ລະຫັດຜ່ານ</span><input name="pw" type="password" autocomplete="current-password" required></label>
      <button class="primary" style="width:100%">ເຂົ້າສູ່ລະບົບ</button></form>
      <p class="note">ເຂົ້າສູ່ລະບົບຄັ້ງດຽວ ເຄື່ອງຈະຈື່ໄວ້</p></div></main>`;
  }

  // ---------- ໃຫ້ແຕ້ມ / ແລກ ----------
  const scanIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7V4h3M21 7V4h-3M3 17v3h3M21 17v3h-3M7 12h10"/></svg>';
  function homeView() {
    let h = `<div class="panel noprint"><button class="primary amb scanbtn" data-act="scan" data-v="find">${scanIcon} ສະແກນບັດ</button>
      <form id="fFind" class="row" style="margin-top:12px"><input name="q" placeholder="ຫຼື ພິມເບີໂທ / ລະຫັດບັດ" inputmode="tel" autocomplete="off" required><button class="primary">ຄົ້ນຫາ</button></form></div>`;
    const m = S.member;
    if (!m) return h + `<p class="note">ຖາມລູກຄ້າທຸກຄັນວ່າ “ເປັນສະມາຊິກບໍ່?” ຖ້າຍັງ ໃຫ້ສະໝັກໃນແຖບ “ສະໝັກໃໝ່”</p>`;
    h += `<div class="mcard"><div class="nm">${esc(m.name || 'ບໍ່ມີຊື່')}</div>
      <div class="meta">${esc(m.code)} · ${esc(maskPhone(m.phone))}${m.plate ? ' · ' + esc(m.plate) : ''} · ${esc(VEH[m.vehicle] || '')}</div>
      <div class="bal num">${fmt(m.balance)} <small>ແຕ້ມ</small></div>
      <div class="meta">${m.last_earn ? 'ເຕີມຫຼ້າສຸດ ' + esc(dt(m.last_earn)) : 'ຍັງບໍ່ເຄີຍໄດ້ແຕ້ມ'}</div></div>
      <div class="panel" style="margin-top:16px"><h2>ໃຫ້ແຕ້ມ</h2>
      <form id="fEarn" class="row"><input name="liters" type="number" inputmode="decimal" min="0.01" step="any" placeholder="ຈຳນວນລິດທີ່ເຕີມ" required><button class="primary">ໃຫ້ແຕ້ມ</button></form>
      <p class="note">${S.settings ? `1 ລິດ = ${fmtL(S.settings.points_per_liter)} ແຕ້ມ · ຂາຍຍ່ອຍເທົ່ານັ້ນ` : ''}</p></div>
      <div class="panel"><h2>ແລກລາງວັນ</h2><div class="rewards">${S.rewards.filter(r => r.active).map(r => {
        const can = m.balance >= r.points, sure = S.confirm === 'r' + r.id;
        return `<div class="rw"><span>${esc(r.name)}<br><b>${fmt(r.points)}</b> ແຕ້ມ</span>
          <button class="${sure ? 'primary red' : 'btn'}" data-act="redeem" data-v="${r.id}" ${can ? '' : 'disabled'}>${sure ? 'ກົດອີກເທື່ອເພື່ອຢືນຢັນ' : can ? 'ແລກ' : 'ແຕ້ມບໍ່ພໍ'}</button></div>`;
      }).join('') || '<p class="note">ຍັງບໍ່ມີລາງວັນ</p>'}</div></div>
      <div class="panel"><div class="row"><button class="btn" data-act="hist">ເບິ່ງປະຫວັດ</button><button class="btn" data-act="scan" data-v="replace">ປ່ຽນບັດໃໝ່ (ບັດເສຍ)</button><button class="btn" data-act="clear">ລູກຄ້າຄົນຕໍ່ໄປ</button></div><div id="hist"></div></div>`;
    return h;
  }
  async function findMember(q) {
    const rows = await rpc('find_member', { q });
    if (!rows || !rows.length) { S.member = null; say('ບໍ່ພົບສະມາຊິກ “' + q + '” ສະໝັກໃໝ່ໄດ້ໃນແຖບ ສະໝັກໃໝ່', true); return; }
    S.member = rows[0]; S.msg = null; S.confirm = null;
  }
  async function refreshMember() { if (S.member) await findMember(S.member.code); }

  // ---------- ສະໝັກ ----------
  function registerView() {
    return `<div class="panel"><h2>ສະໝັກສະມາຊິກໃໝ່</h2><form id="fReg">
      <label class="f"><span>ເບີໂທລູກຄ້າ (ຄົນຂັບ)</span><input name="phone" type="tel" inputmode="tel" required></label>
      <div class="grid2"><label class="f"><span>ຊື່</span><input name="name" maxlength="60"></label>
      <label class="f"><span>ທະບຽນລົດ</span><input name="plate" maxlength="20"></label></div>
      <label class="f"><span>ປະເພດລົດ</span><select name="vehicle">${Object.entries(VEH).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label class="f"><span>ລະຫັດບັດ (ຖ້າໃຫ້ບັດ)</span><div class="row"><input name="card" id="regCard" autocomplete="off" placeholder="ບໍ່ບັງຄັບ"><button type="button" class="btn" data-act="scan" data-v="card">ສະແກນ</button></div></label>
      <label class="chk"><input type="checkbox" name="consent" required><span>ລູກຄ້າຍິນຍອມໃຫ້ເກັບ ຊື່ ເບີໂທ ແລະ ທະບຽນລົດ ເພື່ອສະສົມແຕ້ມ ແລະ ແຈ້ງໂປຣໂມຊັນເທົ່ານັ້ນ</span></label>
      <button class="primary" style="width:100%">ສະໝັກ</button></form></div>`;
  }

  // ---------- ລາຍການ ----------
  async function recentView() {
    const rows = await rpc('recent_tx', { p_limit: 80 });
    return `<div class="panel"><h2>ລາຍການຫຼ້າສຸດ${isOwner() ? ' (ທຸກສາຂາ)' : ''}</h2><div class="scroll"><table><thead><tr><th>ເວລາ</th><th>ລາຍການ</th><th>ສະມາຊິກ</th><th class="r">ລິດ</th><th class="r">ແຕ້ມ</th>${isOwner() ? '<th>ສາຂາ</th>' : ''}<th>ພະນັກງານ</th></tr></thead><tbody>
      ${rows.map(t => `<tr><td>${esc(dt(t.created_at))}</td><td><span class="tag ${t.kind}">${KIND[t.kind]}</span>${t.reward_name ? ' ' + esc(t.reward_name) : ''}${t.note ? ' · ' + esc(t.note === 'expired' ? 'ໝົດອາຍຸ' : t.note) : ''}</td>
      <td>${esc(t.member_code)} ${esc(t.member_name || '')}</td><td class="r">${t.liters ? fmtL(t.liters) : ''}</td><td class="r num">${t.points > 0 ? '+' : ''}${fmt(t.points)}</td>${isOwner() ? `<td>${esc(t.branch_name || '')}</td>` : ''}<td>${esc(t.staff_name || '')}</td></tr>`).join('') || '<tr><td colspan="7" class="note">ຍັງບໍ່ມີລາຍການ</td></tr>'}</tbody></table></div></div>`;
  }

  // ---------- ລາຍງານ (ເຈົ້າຂອງ) ----------
  async function reportView() {
    const [rows, staff] = await Promise.all([rpc('owner_report', { p_from: S.repFrom, p_to: S.repTo }), rpc('owner_staff_report', { p_from: S.repFrom, p_to: S.repTo })]);
    const sum = k => rows.reduce((a, r) => a + Number(r[k] || 0), 0);
    const pr = [['today', 'ມື້ນີ້'], ['7', '7 ມື້'], ['month', 'ເດືອນນີ້'], ['last', 'ເດືອນກ່ອນ']];
    return `<div class="panel noprint"><h2>ລາຍງານບັດສະສົມແຕ້ມ</h2><div class="row" style="margin-bottom:10px">${pr.map(([k, n]) => `<button class="btn small" data-act="range" data-v="${k}">${n}</button>`).join('')}</div>
      <form id="fRange" class="row"><input type="date" name="from" value="${esc(S.repFrom)}" style="flex:0 1 180px"><span>ເຖິງ</span><input type="date" name="to" value="${esc(S.repTo)}" style="flex:0 1 180px"><button class="btn">ເບິ່ງ</button></form></div>
      <div class="panel"><div class="grid2">
        <div><div class="note">ລິດທີ່ສະມາຊິກເຕີມ</div><div class="big num" style="font-size:28px">${fmtL(sum('liters'))}</div></div>
        <div><div class="note">ສະມາຊິກໃໝ່</div><div class="big num" style="font-size:28px">${fmt(sum('new_members'))}</div></div>
        <div><div class="note">ແຕ້ມທີ່ໃຫ້ / ແລກ</div><div class="big num" style="font-size:28px">${fmt(sum('points_earned'))} / ${fmt(sum('points_redeemed'))}</div></div>
        <div><div class="note">ຕົ້ນທຶນລາງວັນທີ່ແລກໄປ (ກີບ)</div><div class="big num" style="font-size:28px">${fmt(sum('reward_cost'))}</div></div></div></div>
      <div class="panel"><h3>ແຍກສາຂາ</h3><div class="scroll"><table><thead><tr><th>ສາຂາ</th><th class="r">ສະມາຊິກໃໝ່</th><th class="r">ຄັ້ງທີ່ເຕີມ</th><th class="r">ລິດ</th><th class="r">ແຕ້ມໃຫ້</th><th class="r">ແລກ (ຄັ້ງ)</th><th class="r">ຕົ້ນທຶນລາງວັນ</th></tr></thead><tbody>
      ${rows.map(r => `<tr><td>${esc(r.branch_name)}</td><td class="r">${fmt(r.new_members)}</td><td class="r">${fmt(r.earn_count)}</td><td class="r">${fmtL(r.liters)}</td><td class="r">${fmt(r.points_earned)}</td><td class="r">${fmt(r.redeem_count)}</td><td class="r">${fmt(r.reward_cost)}</td></tr>`).join('')}</tbody></table></div>
      <h3>ແຍກພະນັກງານ (ກວດການໃຫ້ແຕ້ມຜິດປົກກະຕິ)</h3><div class="scroll"><table><thead><tr><th>ສາຂາ</th><th>ພະນັກງານ</th><th class="r">ຄັ້ງ</th><th class="r">ລິດ</th><th class="r">ສະມາຊິກ</th><th class="r">ສູງສຸດ/ຄັ້ງ</th></tr></thead><tbody>
      ${staff.map(r => `<tr><td>${esc(r.branch_name)}</td><td>${esc(r.staff_name)}</td><td class="r">${fmt(r.earn_count)}</td><td class="r">${fmtL(r.liters)}</td><td class="r">${fmt(r.distinct_members)}</td><td class="r">${fmtL(r.max_liters)}</td></tr>`).join('') || '<tr><td colspan="6" class="note">ຍັງບໍ່ມີ</td></tr>'}</tbody></table></div>
      <p class="note">ຂໍ້ສັງເກດ: ພະນັກງານທີ່ໃຫ້ແຕ້ມຫຼາຍຄັ້ງ ແຕ່ສະມາຊິກໜ້ອຍຄົນ ຫຼື ລິດສູງສຸດຕໍ່ຄັ້ງສູງຜິດປົກກະຕິ ຄວນກວດເບິ່ງ</p></div>`;
  }

  async function membersView() {
    const rows = await rpc('owner_members', { q: S.mq || '' });
    return `<div class="panel"><h2>ສະມາຊິກທັງໝົດ</h2><form id="fMq" class="row"><input name="q" value="${esc(S.mq || '')}" placeholder="ຄົ້ນຫາ ເບີ / ຊື່ / ທະບຽນ / ລະຫັດ"><button class="btn">ຄົ້ນຫາ</button></form>
      <p class="note">ລຽງຕາມລິດ 30 ມື້ຫຼ້າສຸດ (ລູກຄ້າປະຈຳຢູ່ເທິງ)</p><div class="scroll"><table><thead><tr><th>ລະຫັດ</th><th>ຊື່</th><th>ເບີ</th><th>ລົດ</th><th>ສະໝັກທີ່</th><th class="r">ລິດ 30 ມື້</th><th class="r">ແຕ້ມ</th><th></th></tr></thead><tbody>
      ${rows.map(m => `<tr><td>${esc(m.code)}</td><td>${esc(m.name || '')}</td><td>${esc(m.phone)}</td><td>${esc(VEH[m.vehicle] || '')} ${esc(m.plate || '')}</td><td>${esc(m.branch_name || '')}</td><td class="r">${fmtL(m.liters_30d)}</td><td class="r num">${fmt(m.balance)}</td>
      <td><button class="btn small" data-act="adjust" data-v="${m.id}">ປັບແຕ້ມ</button></td></tr>`).join('') || '<tr><td colspan="8" class="note">ຍັງບໍ່ມີສະມາຊິກ</td></tr>'}</tbody></table></div>
      ${S.adjust ? `<form id="fAdj" class="panel" style="margin-top:12px"><h3>ປັບແຕ້ມ (ສະມາຊິກ #${esc(S.adjust)})</h3><div class="grid2"><label class="f"><span>ແຕ້ມ (+ ເພີ່ມ / − ຫັກ)</span><input name="pts" type="number" step="1" required></label><label class="f"><span>ເຫດຜົນ (ບັງຄັບ)</span><input name="note" required maxlength="100"></label></div><button class="primary">ບັນທຶກ</button></form>` : ''}</div>`;
  }

  async function rewardsView() {
    const { data, error } = await sb.from('rewards').select('*').order('sort').order('id');
    if (error) throw error;
    const cap = Number(S.settings?.max_kip_per_point || 400);
    return `<div class="panel"><h2>ລາງວັນ</h2><p class="note">ງົບລາງວັນ: ບໍ່ເກີນ ${fmt(cap)} ກີບ ຕໍ່ 1 ແຕ້ມ (≈10% ຂອງກຳໄລຕໍ່ລິດ) ລາງວັນທີ່ເກີນງົບຈະຂຶ້ນສີແດງ</p>
      ${data.map(r => { const per = r.cost_kip / r.points, over = per > cap; return `<form class="rwf panel" data-id="${r.id}" style="margin:10px 0"><div class="grid2">
        <label class="f"><span>ຊື່ລາງວັນ</span><input name="name" value="${esc(r.name)}" required></label>
        <label class="f"><span>ໃຊ້ກີ່ແຕ້ມ</span><input name="points" type="number" min="1" step="1" value="${esc(r.points)}" required></label>
        <label class="f"><span>ຕົ້ນທຶນຈິງຂອງປ້ຳ (ກີບ)</span><input name="cost_kip" type="number" min="0" step="any" value="${esc(r.cost_kip)}"></label>
        <label class="f"><span>ລຳດັບ</span><input name="sort" type="number" step="1" value="${esc(r.sort)}"></label></div>
        <label class="chk"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}><span>ເປີດໃຊ້</span></label>
        <p class="note" style="color:${over ? 'var(--bad)' : 'inherit'}">ຕົ້ນທຶນ ${fmt(per)} ກີບ/ແຕ້ມ${over ? ' — ເກີນງົບ' : ''}</p><button class="btn">ບັນທຶກ</button></form>`; }).join('')}
      <h3>ເພີ່ມລາງວັນ</h3><form id="fNewRw" class="grid2"><input name="name" placeholder="ຊື່ລາງວັນ" required><input name="points" type="number" min="1" step="1" placeholder="ແຕ້ມ" required><input name="cost_kip" type="number" min="0" step="any" placeholder="ຕົ້ນທຶນ (ກີບ)"><button class="primary">ເພີ່ມ</button></form></div>`;
  }

  async function cardsView() {
    const unused = await rpc('unused_cards');
    const qrSvg = t => { const q = qrcode(0, 'M'); q.addData(t); q.make(); return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); };
    const codes = S.printCodes.length ? S.printCodes : [];
    return `<div class="panel noprint"><h2>ພິມບັດສະມາຊິກ</h2><p class="note">ສ້າງລະຫັດບັດໃໝ່ ແລ້ວກົດພິມ (ຫຼື ບັນທຶກເປັນ PDF ສົ່ງຮ້ານພິມ) ບັດທີ່ບໍ່ໄດ້ສ້າງຈາກລະບົບ ໃຊ້ສະໝັກບໍ່ໄດ້</p>
      <form id="fCards" class="row"><input name="n" type="number" min="1" max="500" value="20" style="flex:0 1 120px"><button class="primary">ສ້າງລະຫັດບັດ</button>
      <button type="button" class="btn" data-act="printUnused">ສະແດງບັດທີ່ຍັງບໍ່ໄດ້ໃຊ້ (${unused.length})</button>${codes.length ? '<button type="button" class="btn" data-act="print">ພິມ</button>' : ''}</form></div>
      ${codes.length ? `<div class="cards">${codes.map(c => `<div class="pcard">${qrSvg(c)}<div><div class="t">${esc(CFG.appName || 'ບັດສະສົມແຕ້ມ')}</div><div class="c">${esc(c)}</div><div class="note" style="color:#555">ເຕີມນ້ຳມັນ 1 ລິດ = 1 ແຕ້ມ<br>ໃຊ້ໄດ້ທຸກສາຂາ</div></div></div>`).join('')}</div>` : ''}`;
  }

  async function settingsView() {
    const [users, br] = await Promise.all([rpc('list_users'), sb.from('branches').select('*').order('id')]);
    if (br.error) throw br.error;
    const st = S.settings || {};
    return `<div class="panel"><h2>ກະຕິກາແຕ້ມ</h2><form id="fSet"><div class="grid2">
      <label class="f"><span>ແຕ້ມຕໍ່ 1 ລິດ</span><input name="points_per_liter" type="number" min="0" step="any" value="${esc(st.points_per_liter)}"></label>
      <label class="f"><span>ເພດານລິດຕໍ່ເບີຕໍ່ມື້</span><input name="daily_cap_liters" type="number" min="1" step="any" value="${esc(st.daily_cap_liters)}"></label>
      <label class="f"><span>ແຕ້ມໝົດອາຍຸ ຖ້າບໍ່ເຕີມເລີຍ (ເດືອນ)</span><input name="expiry_months" type="number" min="1" step="1" value="${esc(st.expiry_months)}"></label>
      <label class="f"><span>ງົບລາງວັນສູງສຸດ (ກີບ/ແຕ້ມ)</span><input name="max_kip_per_point" type="number" min="0" step="any" value="${esc(st.max_kip_per_point)}"></label></div>
      <button class="primary">ບັນທຶກກະຕິກາ</button></form></div>
      <div class="panel"><h2>ສາຂາ</h2>${br.data.map(b => `<form class="brf row" data-id="${b.id}" style="margin-bottom:8px"><input name="name" value="${esc(b.name)}" required><button class="btn">ບັນທຶກ</button></form>`).join('')}
      <form id="fNewBr" class="row"><input name="name" placeholder="ຊື່ສາຂາໃໝ່" required><button class="primary">ເພີ່ມສາຂາ</button></form></div>
      <div class="panel"><h2>ຜູ້ໃຊ້</h2><p class="note">1) ສ້າງ user ໃນ Supabase > Authentication > Users > Add user (ອີເມວ + ລະຫັດຜ່ານ) 2) ຜູກກັບສາຂາຢູ່ນີ້ · ໃສ່ເບີໂທພະນັກງານ ເພື່ອກັນບໍ່ໃຫ້ແຕ້ມເຂົ້າເບີຕົນເອງ</p>
      <div class="scroll"><table><thead><tr><th>ອີເມວ</th><th>ຊື່</th><th>ສາຂາ</th><th>ສິດ</th><th>ເບີ</th></tr></thead><tbody>${users.map(u => `<tr><td>${esc(u.email)}</td><td>${esc(u.display_name || '')}</td><td>${esc(u.branch_name || '')}</td><td>${u.role === 'owner' ? 'ເຈົ້າຂອງ' : 'ພະນັກງານ'}</td><td>${esc(u.phone || '')}</td></tr>`).join('')}</tbody></table></div>
      <h3>ເພີ່ມ / ແກ້ຜູ້ໃຊ້</h3><form id="fUser"><div class="grid2"><label class="f"><span>ອີເມວ (ທີ່ສ້າງໃນ Supabase)</span><input name="email" type="email" required></label>
      <label class="f"><span>ຊື່ທີ່ສະແດງ</span><input name="name" required></label>
      <label class="f"><span>ສາຂາ</span><select name="branch">${br.data.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select></label>
      <label class="f"><span>ສິດ</span><select name="role"><option value="staff">ພະນັກງານ</option><option value="owner">ເຈົ້າຂອງ</option></select></label>
      <label class="f"><span>ເບີໂທພະນັກງານ</span><input name="phone" type="tel"></label></div><button class="primary">ບັນທຶກຜູ້ໃຊ້</button></form></div>`;
  }

  // ---------- ສະແກນ QR ----------
  let scanner = null;
  async function openScanner(onCode) {
    const box = $('#scanner'); box.hidden = false;
    try {
      scanner = new Html5Qrcode('reader');
      await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 220 }, async txt => { await closeScanner(); onCode(String(txt).trim()); });
    } catch (e) { await closeScanner(); say('ເປີດກ້ອງບໍ່ໄດ້ ໃຫ້ອະນຸຍາດກ້ອງ ຫຼື ພິມລະຫັດແທນ', true); render(); }
  }
  async function closeScanner() {
    $('#scanner').hidden = true;
    if (scanner) { try { await scanner.stop(); } catch (e) { } try { scanner.clear(); } catch (e) { } scanner = null; }
  }
  $('#scanClose').addEventListener('click', closeScanner);

  // ---------- ເຫດການ ----------
  let busy = false;
  root.addEventListener('click', async ev => {
    const b = ev.target.closest('[data-act]'); if (!b || busy) return;
    const a = b.dataset.act, v = b.dataset.v;
    try {
      if (a === 'tab') { S.tab = v; S.msg = null; S.confirm = null; S.adjust = null; return render(); }
      if (a === 'logout') { await sb.auth.signOut(); location.reload(); return; }
      if (a === 'scan') {
        return openScanner(async code => {
          try {
            if (v === 'find') { await findMember(code); S.tab = 'home'; }
            else if (v === 'card') { const i = $('#regCard'); if (i) i.value = code; return; }
            else if (v === 'replace' && S.member) { await rpc('replace_card', { p_member: S.member.id, p_card: code }); await findMember(code); say('ປ່ຽນບັດແລ້ວ ແຕ້ມເດີມຢູ່ຄົບ'); }
          } catch (e) { say(errText(e), true); }
          render();
        });
      }
      if (a === 'clear') { S.member = null; S.msg = null; return render(); }
      if (a === 'redeem' && S.member) {
        const id = 'r' + v;
        if (S.confirm !== id) { S.confirm = id; return render(); }
        busy = true; const bal = await rpc('redeem_reward', { p_member: S.member.id, p_reward: Number(v) });
        const rw = S.rewards.find(r => r.id == v); S.confirm = null; await refreshMember();
        say(`ແລກ “${rw ? rw.name : ''}” ແລ້ວ ເຫຼືອ ${fmt(bal)} ແຕ້ມ — ມອບລາງວັນໃຫ້ລູກຄ້າ`); return render();
      }
      if (a === 'hist' && S.member) {
        const rows = await rpc('member_history', { p_member: S.member.id });
        $('#hist').innerHTML = `<div class="scroll" style="margin-top:10px"><table><tbody>${rows.map(t => `<tr><td>${esc(dt(t.created_at))}</td><td>${KIND[t.kind]}${t.reward_name ? ' ' + esc(t.reward_name) : ''}${t.note === 'expired' ? ' (ໝົດອາຍຸ)' : ''}</td><td>${esc(t.branch_name || '')}</td><td class="r">${t.liters ? fmtL(t.liters) + ' ລ.' : ''}</td><td class="r num">${t.points > 0 ? '+' : ''}${fmt(t.points)}</td></tr>`).join('') || '<tr><td class="note">ຍັງບໍ່ມີ</td></tr>'}</tbody></table></div>`;
        return;
      }
      if (a === 'range') {
        const d = new Date(), t = today();
        if (v === 'today') { S.repFrom = S.repTo = t; }
        else if (v === '7') { const x = new Date(); x.setDate(x.getDate() - 6); S.repFrom = iso(x); S.repTo = t; }
        else if (v === 'month') { S.repFrom = t.slice(0, 8) + '01'; S.repTo = t; }
        else if (v === 'last') { S.repFrom = iso(new Date(d.getFullYear(), d.getMonth() - 1, 1)); S.repTo = iso(new Date(d.getFullYear(), d.getMonth(), 0)); }
        return render();
      }
      if (a === 'adjust') { S.adjust = Number(v); return render(); }
      if (a === 'printUnused') { S.printCodes = await rpc('unused_cards'); return render(); }
      if (a === 'print') { window.print(); return; }
    } catch (e) { say(errText(e), true); render(); }
    finally { busy = false; }
  });

  root.addEventListener('submit', async ev => {
    ev.preventDefault(); if (busy) return;
    const f = ev.target, fd = new FormData(f), g = k => String(fd.get(k) ?? '').trim();
    const btn = f.querySelector('button:not([type=button])'); busy = true; if (btn) btn.disabled = true;
    try {
      if (f.id === 'fLogin') {
        const { error } = await sb.auth.signInWithPassword({ email: g('email'), password: String(fd.get('pw')) });
        if (error) throw error; S.msg = null; return start();
      }
      if (f.id === 'fFind') { await findMember(g('q')); return render(); }
      if (f.id === 'fEarn') {
        const l = Number(g('liters')); const bal = await rpc('earn_points', { p_member: S.member.id, p_liters: l, p_note: null });
        await refreshMember(); say(`ໃຫ້ແຕ້ມ ${fmtL(l)} ລິດ ແລ້ວ — ຄົງເຫຼືອ ${fmt(bal)} ແຕ້ມ`); return render();
      }
      if (f.id === 'fReg') {
        const card = g('card');
        await rpc('register_member', { p_phone: g('phone'), p_name: g('name'), p_plate: g('plate'), p_vehicle: g('vehicle'), p_consent: !!fd.get('consent'), p_card: card || null });
        await findMember(card || g('phone')); S.tab = 'home'; say('ສະໝັກແລ້ວ ໃຫ້ແຕ້ມຄັ້ງທຳອິດໄດ້ເລີຍ'); return render();
      }
      if (f.id === 'fRange') { S.repFrom = g('from'); S.repTo = g('to'); return render(); }
      if (f.id === 'fMq') { S.mq = g('q'); return render(); }
      if (f.id === 'fAdj') { await rpc('owner_adjust', { p_member: S.adjust, p_points: Math.trunc(Number(g('pts'))), p_note: g('note') }); S.adjust = null; say('ປັບແຕ້ມແລ້ວ'); return render(); }
      if (f.classList.contains('rwf')) {
        const { error } = await sb.from('rewards').update({ name: g('name'), points: Math.trunc(Number(g('points'))), cost_kip: Number(g('cost_kip')) || 0, sort: Math.trunc(Number(g('sort'))) || 0, active: !!fd.get('active') }).eq('id', Number(f.dataset.id));
        if (error) throw error; await loadRefs(); say('ບັນທຶກລາງວັນແລ້ວ'); return render();
      }
      if (f.id === 'fNewRw') {
        const { error } = await sb.from('rewards').insert({ name: g('name'), points: Math.trunc(Number(g('points'))), cost_kip: Number(g('cost_kip')) || 0 });
        if (error) throw error; await loadRefs(); say('ເພີ່ມລາງວັນແລ້ວ'); return render();
      }
      if (f.id === 'fCards') { S.printCodes = await rpc('reserve_cards', { n: Math.trunc(Number(g('n'))) }); say(`ສ້າງລະຫັດບັດ ${S.printCodes.length} ໃບແລ້ວ ກົດ “ພິມ”`); return render(); }
      if (f.id === 'fSet') {
        const p = {}; ['points_per_liter', 'daily_cap_liters', 'expiry_months', 'max_kip_per_point'].forEach(k => { const n = Number(g(k)); if (g(k) !== '' && isFinite(n)) p[k] = n; });
        const { error } = await sb.from('settings').update(p).eq('id', 1); if (error) throw error; await loadRefs(); say('ບັນທຶກກະຕິກາແລ້ວ'); return render();
      }
      if (f.classList.contains('brf')) { const { error } = await sb.from('branches').update({ name: g('name') }).eq('id', Number(f.dataset.id)); if (error) throw error; say('ບັນທຶກແລ້ວ'); return render(); }
      if (f.id === 'fNewBr') { const { error } = await sb.from('branches').insert({ name: g('name') }); if (error) throw error; say('ເພີ່ມສາຂາແລ້ວ'); return render(); }
      if (f.id === 'fUser') { await rpc('assign_user', { p_email: g('email'), p_branch: Number(g('branch')), p_role: g('role'), p_name: g('name'), p_phone: g('phone') }); say('ບັນທຶກຜູ້ໃຊ້ແລ້ວ'); return render(); }
    } catch (e) { say(errText(e), true); f.id === 'fLogin' ? loginView() : render(); }
    finally { busy = false; if (btn) btn.disabled = false; }
  });

  async function loadRefs() {
    const [rw, st] = await Promise.all([sb.from('rewards').select('*').order('sort').order('id'), sb.from('settings').select('*').eq('id', 1).maybeSingle()]);
    if (!rw.error) S.rewards = rw.data || [];
    if (!st.error) S.settings = st.data;
  }
  async function start() {
    const { data } = await sb.auth.getSession();
    if (!data.session) return loginView();
    try {
      const me = await rpc('whoami');
      if (!me || !me.length) { say(ERR.NO_PROFILE, true); S.me = { display_name: data.session.user.email, branch_name: '' }; root.innerHTML = ''; shell(''); return; }
      S.me = me[0]; await loadRefs(); render();
    } catch (e) { say(errText(e), true); loginView(); }
  }
  start();
})();
