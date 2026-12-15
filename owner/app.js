{
const API_URL = 'https://script.google.com/macros/s/AKfycbxU7MJUXtoIKfRqc8MfFGS-qwFME2aIQyu-nJ8bNaVsAZGI6KbyjR95CKr0IE6lQl3vIQ/exec';
const LS = 'sakishi-owner-v1';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad = n => String(n).padStart(2, '0');
const MON = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const MS = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const DAY = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
const IT = {adv:'เบิกล่วงหน้า', ded:'หักค่าเสียหาย', oth:'หักอื่นๆ', bon:'เงินพิเศษ'};
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const mKey = d => d.getFullYear() + '-' + pad(d.getMonth() + 1);
const monthName = mk => { const [y, m] = mk.split('-').map(Number); return MON[m - 1] + ' ' + (y + 543); };
const mins = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? (+m[1]) * 60 + (+m[2]) : null; };
const hm = m => Math.floor(m / 60) + ':' + pad(Math.round(m % 60));
const baht = n => Math.round(n).toLocaleString('th-TH') + ' บาท';
const fh = h => h ? (Math.round(h * 10) / 10).toString() : '–';
const initial = n => { const s = String(n || '?').replace(/^[เแโใไ]/, ''); return s.slice(0, 1); };

let ownerKey = '', online = navigator.onLine, busy = false;
let cfg = {start:'08:00', grace:5, end:'17:00', otMin:30, otRate:0, brk:60, paidSick:false, rates:{}, sso:{}};
let staff = [], log = [], leaves = [];
let viewM = mKey(new Date()), tab = 'today', selM = null, selP = null, pmonth = {}, allItems = [];

let tt; const toast = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tt); tt = setTimeout(() => e.hidden = true, 3000); };
function msg(t, err) { const m = $('#msg'); m.textContent = t || ''; m.className = 'msg' + (err ? ' err' : ''); m.hidden = !t; }

/* ---------- calculations ---------- */
function staffName(id) { const s = staff.find(x => x.id === id); return s ? s.nick : 'ไม่ทราบชื่อ'; }
function daysFor(id, mk) {
  const days = {};
  for (const r of log) {
    if (r.id !== id || r.date.slice(0, 7) !== mk) continue;
    const d = days[r.date] = days[r.date] || {};
    if (r.type === 'เข้างาน' && (!d.in || mins(r.time) < mins(d.in))) d.in = r.time;
    if (r.type === 'ออกงาน' && (!d.out || mins(r.time) > mins(d.out))) d.out = r.time;
  }
  for (const l of leaves) if (l.id === id && l.date.slice(0, 7) === mk) (days[l.date] = days[l.date] || {}).leave = l;
  return days;
}
function lateMin(t) { const a = mins(t), s = mins(cfg.start); if (a == null || s == null) return 0; const d = a - s; return d > (+cfg.grace || 0) ? d : 0; }
function workMin(d) { const a = mins(d.in), b = mins(d.out); if (a == null || b == null || b <= a) return 0; let m = b - a; if (m > 300) m -= (+cfg.brk || 0); return Math.max(0, m); }
function otHours(d) { const b = mins(d.out), e = mins(cfg.end); if (b == null || e == null) return 0; const m = b - e; if (m < Math.max(30, +cfg.otMin || 0)) return 0; return Math.floor(m / 30) / 2; }
function summary(id, mk) {
  const days = daysFor(id, mk), s = {n:0, late:0, min:0, ot:0, sick:0, biz:0, vac:0, lv:0, days};
  for (const k in days) {
    const d = days[k];
    if (d.leave) { s.lv++; const t = d.leave.type; if (t.includes('ป่วย')) s.sick++; else if (t.includes('กิจ')) s.biz++; else s.vac++; }
    if (!d.in) continue;
    s.n++; if (lateMin(d.in)) s.late++; s.min += workMin(d); s.ot += otHours(d);
  }
  return s;
}
function calcPay(id, mk) {
  const s = summary(id, mk), rate = +(cfg.rates || {})[id] || 0, otRate = +cfg.otRate || 0, sso = +(cfg.sso || {})[id] || 0;
  const paidDays = s.n + (cfg.paidSick ? s.sick : 0), wage = paidDays * rate, otPay = s.ot * otRate;
  const items = ((pmonth.items || {})[id]) || [], sum = k => items.filter(i => i.kind === k).reduce((a, i) => a + (+i.amt || 0), 0);
  const adv = sum('adv'), ded = sum('ded') + sum('oth'), bon = sum('bon');
  return {s, rate, paidDays, wage, otPay, sso, adv, ded, bon, items, gross: wage + otPay, net: wage + otPay + bon - adv - ded - sso};
}
const active = () => staff.filter(s => s.allow);
const leaveText = s => s.lv ? [['sick','ป่วย'],['biz','กิจ'],['vac','พักร้อน']].filter(([k]) => s[k]).map(([k, t]) => t + ' ' + s[k]).join(' · ') : '–';

/* ---------- render ---------- */
function renderToday() {
  const d = new Date(), t = todayStr(), mk = mKey(d);
  $('#tdDate').textContent = 'วัน' + DAY[d.getDay()] + 'ที่ ' + d.getDate() + ' ' + MON[d.getMonth()] + ' ' + (d.getFullYear() + 543);
  const ps = active(); let came = 0, late = 0, off = 0;
  const rows = ps.map(p => {
    const r = daysFor(p.id, mk)[t] || {}, l = lateMin(r.in);
    if (r.in) came++; if (l) late++; if (!r.in && r.leave) off++;
    const st = r.in ? (r.out ? '<span class="chip">กลับแล้ว</span>' : (l ? '<span class="chip red">สาย ' + l + ' นาที</span>' : '<span class="chip ok">ทำงานอยู่</span>'))
      : (r.leave ? '<span class="chip">' + esc(r.leave.type) + '</span>' : '<span class="chip">ยังไม่มา</span>');
    const sub = r.in ? 'เข้า ' + esc(r.in) + (r.out ? ' · ออก ' + esc(r.out) : '') : (r.leave ? esc(r.leave.note || 'แจ้งลาทาง LINE') : 'ยังไม่ได้ตอกบัตร');
    return '<div class="row"><div class="av">' + esc(initial(p.nick)) + '</div><div class="nm"><b>' + esc(p.nick) + '</b><span>' + sub + '</span></div>' + st + '</div>';
  });
  $('#tdList').innerHTML = rows.length ? rows.join('') : '<p class="note">ยังไม่มีพนักงานที่อนุญาตแล้ว ไปที่แท็บ "พนักงานและตั้งค่า" เพื่อติ๊กอนุญาต</p>';
  const pending = staff.filter(s => !s.allow).length;
  $('#tdStats').innerHTML = [['มาแล้ว', came, '/' + ps.length], ['มาสาย', late, 'คน'], ['ลา', off, 'คน'], ['ยังไม่มา', ps.length - came - off, 'คน']]
    .concat(pending ? [['รออนุญาต', pending, 'คน']] : [])
    .map(([a, v, u]) => '<div class="stat"><i>' + a + '</i><b>' + v + ' <small>' + u + '</small></b></div>').join('');
}
function renderMonth() {
  for (const e of document.querySelectorAll('.mtitle')) e.textContent = monthName(viewM);
  const ps = staff.filter(p => p.allow || Object.keys(daysFor(p.id, viewM)).length);
  $('#mList').innerHTML = ps.length ? ps.map(p => { const s = summary(p.id, viewM);
    return '<tr data-u="' + esc(p.id) + '" class="' + (p.id === selM ? 'sel' : '') + '"><td><b>' + esc(p.nick) + '</b></td><td>' + s.n + ' วัน</td><td>' + s.late + ' ครั้ง</td><td>' + leaveText(s) + '</td><td>' + (s.min ? hm(s.min) : '–') + '</td><td>' + fh(s.ot) + '</td></tr>'; }).join('')
    : '<tr><td colspan="6" class="note">ยังไม่มีข้อมูลเดือนนี้</td></tr>';
  const det = $('#mDetail');
  if (!selM) { det.hidden = true; return; }
  det.hidden = false;
  const s = summary(selM, viewM), keys = Object.keys(s.days).sort().reverse();
  det.innerHTML = '<p class="h">รายวัน · ' + esc(monthName(viewM)) + '</p><h2>' + esc(staffName(selM)) + '</h2><div class="scroll"><table class="stack"><thead><tr><th>วันที่</th><th>เข้า</th><th>ออก</th><th>ชั่วโมง</th><th>OT</th><th>หมายเหตุ</th></tr></thead><tbody>' +
    (keys.length ? keys.map(k => { const d = s.days[k], l = lateMin(d.in), w = workMin(d), ot = otHours(d);
      return '<tr><td>' + (+k.slice(8)) + ' ' + MS[+k.slice(5, 7) - 1] + '</td><td>' + esc(d.in || '–') + '</td><td>' + esc(d.out || (d.in ? 'ยังไม่ออก' : '–')) + '</td><td>' + (w ? hm(w) : '–') + '</td><td>' + fh(ot) + '</td><td>' +
        (l ? '<span class="chip red">สาย ' + l + ' นาที</span> ' : '') + (d.leave ? '<span class="chip">' + esc(d.leave.type) + '</span> ' + esc(d.leave.note) : '') + '</td></tr>'; }).join('')
      : '<tr><td colspan="6" class="note">ยังไม่มีบันทึก</td></tr>') + '</tbody></table></div>';
}
function renderPay() {
  for (const e of document.querySelectorAll('.mtitle')) e.textContent = monthName(viewM);
  const ps = staff.filter(p => p.allow || Object.keys(daysFor(p.id, viewM)).length), paid = pmonth.paid || {};
  let tg = 0, ta = 0, tn = 0;
  $('#pList').innerHTML = ps.length ? ps.map(p => { const c = calcPay(p.id, viewM); tg += c.gross; ta += c.adv; tn += c.net;
    return '<tr data-u="' + esc(p.id) + '" class="' + (p.id === selP ? 'sel' : '') + '"><td><b>' + esc(p.nick) + '</b></td><td>' + (c.rate ? baht(c.gross) : '<span class="note">ยังไม่ใส่ค่าแรง</span>') + '</td><td>' + (c.adv ? baht(c.adv) : '–') + '</td><td>' + (c.ded + c.sso ? baht(c.ded + c.sso) : '–') + '</td><td>' + (c.bon ? baht(c.bon) : '–') + '</td><td><b class="' + (c.net < 0 ? 'neg' : '') + '">' + baht(c.net) + '</b></td><td>' + (paid[p.id] ? '<span class="chip ok">จ่ายแล้ว</span>' : '<span class="chip">ยังไม่จ่าย</span>') + '</td></tr>'; }).join('')
    : '<tr><td colspan="7" class="note">ยังไม่มีพนักงาน</td></tr>';
  $('#pStats').innerHTML = [['ค่าแรงสะสมทั้งร้าน', baht(tg)], ['เบิกไปแล้ว', baht(ta)], ['ต้องจ่ายจริง', baht(tn)]].map(([a, v]) => '<div class="stat"><i>' + a + '</i><b style="font-size:24px">' + v + '</b></div>').join('');
  const w = $('#pDetailWrap'); if (!selP) { w.hidden = true; return; } w.hidden = false;
  const c = calcPay(selP, viewM), [y, m] = viewM.split('-').map(Number), last = new Date(y, m, 0).getDate();
  const upto = viewM === mKey(new Date()) ? new Date().getDate() : last;
  $('#pName').textContent = staffName(selP) + ' · ' + monthName(viewM);
  $('#pBig').textContent = baht(c.net);
  const vals = []; for (let d = 1; d <= upto; d++) { const k = viewM + '-' + pad(d), r = c.s.days[k]; vals.push(r && r.in ? (c.rate + otHours(r) * (+cfg.otRate || 0)) : 0); }
  const mx = Math.max(1, ...vals);
  $('#pBars').innerHTML = vals.map((v, i) => '<div class="' + (!v ? 'off' : (v > c.rate ? 'ot' : '')) + '" style="height:' + (v ? Math.round(v / mx * 100) : 6) + '%" title="' + (i + 1) + '"></div>').join('');
  $('#pBarNote').textContent = 'ค่าแรงรายวัน 1–' + upto + ' ' + MS[m - 1] + ' · แท่งสีทองคือวันที่มี OT';
  const lines = [['ค่าแรง ' + c.paidDays + ' วัน × ' + c.rate, c.wage], ['OT ' + fh(c.s.ot) + ' ชม. × ' + (+cfg.otRate || 0), c.otPay], ['เงินพิเศษ', c.bon], ['เบิกล่วงหน้า', -c.adv], ['หักค่าเสียหาย/อื่นๆ', -c.ded], ['ประกันสังคม', -c.sso]].filter(([, v]) => v);
  $('#slip').innerHTML = lines.map(([a, v]) => '<div><span>' + esc(a) + '</span><span class="' + (v < 0 ? 'neg' : '') + '">' + (v < 0 ? '−' : '') + baht(Math.abs(v)) + '</span></div>').join('') + '<div class="net"><span>คงเหลือต้องจ่าย</span><span class="' + (c.net < 0 ? 'neg' : '') + '">' + baht(c.net) + '</span></div>';
  $('#paidBtn').textContent = (pmonth.paid || {})[selP] ? 'ยกเลิก "จ่ายแล้ว"' : 'ทำเครื่องหมายว่าจ่ายแล้ว';
  const its = [...c.items].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  $('#iList').innerHTML = its.length ? its.map(i => '<div class="row"><div class="nm"><b>' + esc(IT[i.kind] || '') + ' · ' + baht(+i.amt || 0) + '</b><span>' + (+String(i.date).slice(8) || '') + ' ' + MS[+String(i.date).slice(5, 7) - 1] + ' ' + esc(i.note) + '</span></div><button type="button" class="btn ghost" data-del="' + esc(i.id) + '">ลบ</button></div>').join('') : '<p class="note">ยังไม่มีรายการเดือนนี้</p>';
}
function renderSet() {
  if (document.activeElement && document.activeElement.closest('#v-set')) return;
  $('#cStart').value = cfg.start; $('#cGrace').value = cfg.grace; $('#cEnd').value = cfg.end; $('#cOtMin').value = cfg.otMin; $('#cOtRate').value = cfg.otRate || ''; $('#cBrk').value = cfg.brk; $('#cSick').checked = !!cfg.paidSick;
  $('#sList').innerHTML = staff.length ? staff.map(p => '<tr><td><input data-nick="' + esc(p.id) + '" value="' + esc(p.nick) + '" aria-label="ชื่อเล่น"></td><td><label style="display:flex;align-items:center;gap:8px;color:var(--ink)"><input type="checkbox" data-allow="' + esc(p.id) + '"' + (p.allow ? ' checked' : '') + ' style="width:24px;min-height:24px"> ' + (p.allow ? 'อนุญาตแล้ว' : 'รออนุญาต') + '</label></td><td><input type="number" min="0" inputmode="numeric" data-rate="' + esc(p.id) + '" value="' + esc((cfg.rates || {})[p.id] ?? '') + '" placeholder="เช่น 400"></td><td><input type="number" min="0" inputmode="numeric" data-sso="' + esc(p.id) + '" value="' + esc((cfg.sso || {})[p.id] ?? '') + '" placeholder="ไม่หัก เว้นว่าง"></td><td><button type="button" class="btn" data-save="' + esc(p.id) + '">บันทึก</button></td></tr>').join('')
    : '<tr><td colspan="5" class="note">ยังไม่มีใครลงทะเบียน ให้พนักงานแตะเมนูตอกบัตรในไลน์ร้าน 1 ครั้ง</td></tr>';
}
function renderAll() { renderToday(); renderMonth(); renderPay(); renderSet(); }

/* ---------- data from Apps Script ---------- */
const KIND = {'เบิกล่วงหน้า':'adv','หักค่าเสียหาย':'ded','หักอื่นๆ':'oth','เงินพิเศษ':'bon','จ่ายแล้ว':'paid'};
function apply(d) {
  staff = (d.staff || []).map((s, i) => ({row: i + 2, id: s.id, line: s.line, nick: s.nick || 'พนักงาน', allow: !!s.allow}));
  log = (d.log || []).map(r => ({date: r[0], time: r[1], id: r[2], type: r[3]})).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date));
  leaves = (d.leaves || []).map(r => ({date: r[0], id: r[1], type: r[2] || 'ลา', note: r[3] || ''}));
  allItems = d.items || [];
  const c = d.cfg || {}; cfg = {...cfg, ...c, rates: {}, sso: {}};
  for (const s of d.staff || []) { if (s.rate !== '' && s.rate != null) cfg.rates[s.id] = +String(s.rate).replace(/,/g, ''); if (s.sso !== '' && s.sso != null) cfg.sso[s.id] = +String(s.sso).replace(/,/g, ''); }
  buildMonth();
}
function buildMonth() {
  pmonth = {items: {}, paid: {}};
  for (const it of allItems) { if (it.month !== viewM) continue; const k = KIND[it.type]; if (!k) continue;
    if (k === 'paid') { pmonth.paid[it.staffId] = it.id; continue; }
    (pmonth.items[it.staffId] = pmonth.items[it.staffId] || []).push({id: it.id, kind: k, date: it.date, amt: it.amt, note: it.note}); }
}
function stamp(at, cached) {
  const d = at ? new Date(at) : null;
  $('#upd').textContent = (!online ? 'ออฟไลน์ · ' : '') + (d && !isNaN(d) ? (cached && !online ? 'ข้อมูลเมื่อ ' : 'อัปเดต ') + d.getDate() + ' ' + MS[d.getMonth()] + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ' น.' : '');
}
async function api(action, extra) {
  if (!navigator.onLine) throw {offline: true};
  const r = await fetch(API_URL, {method: 'POST', body: JSON.stringify({action, ownerKey, ...extra})});
  const d = await r.json();
  if (d.badKey) { logout(); throw {msg: d.error}; }
  if (!d.ok) throw {msg: d.error};
  try { localStorage.setItem(LS, JSON.stringify({key: ownerKey, data: d})); } catch (e) {}
  apply(d); stamp(d.at, false); msg(''); renderAll();
  return d;
}
async function refresh() {
  if (!ownerKey || busy) return; busy = true; $('#upd').textContent = 'กำลังโหลด…';
  try { await api('owner_load'); }
  catch (e) { const c = load(); stamp(c && c.data && c.data.at, true); msg(e.offline ? 'ไม่มีอินเทอร์เน็ต กำลังแสดงข้อมูลล่าสุดที่เก็บไว้ในเครื่อง แก้ไขข้อมูลไม่ได้จนกว่าจะออนไลน์' : (e.msg || 'โหลดข้อมูลไม่สำเร็จ ลองกดรีเฟรช'), !e.offline); }
  busy = false;
}
function load() { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch (e) { return null; } }
async function write(action, extra, okText) {
  if (!navigator.onLine) { toast('ออฟไลน์อยู่ บันทึกไม่ได้ ลองใหม่เมื่อมีอินเทอร์เน็ต'); return false; }
  try { await api(action, extra); toast(okText); return true; } catch (e) { toast(e.msg || 'บันทึกไม่สำเร็จ ลองใหม่'); return false; }
}
function logout() { ownerKey = ''; try { localStorage.removeItem(LS); } catch (e) {} staff = []; log = []; leaves = []; allItems = []; buildMonth(); renderAll(); showLogin(true); }
function showLogin(on) { $('#login').hidden = !on; for (const v of document.querySelectorAll('.view')) v.hidden = on || v.id !== 'v-' + tab; $('#tabs').hidden = on; $('#reload').hidden = on; if (on) $('#upd').textContent = ''; }
/* ---------- events ---------- */
$('#tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; tab = b.dataset.t;
  for (const x of $('#tabs').children) x.setAttribute('aria-pressed', x === b);
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== 'v-' + tab; });
const shift = n => { const [y, m] = viewM.split('-').map(Number); viewM = mKey(new Date(y, m - 1 + n, 1)); selP = null; buildMonth(); renderMonth(); renderPay(); };
for (const b of document.querySelectorAll('.mprev')) b.addEventListener('click', () => shift(-1));
for (const b of document.querySelectorAll('.mnext')) b.addEventListener('click', () => shift(1));
$('#mList').addEventListener('click', e => { const tr = e.target.closest('tr[data-u]'); if (!tr) return; selM = tr.dataset.u; renderMonth(); $('#mDetail').scrollIntoView({behavior: 'smooth'}); });
$('#pList').addEventListener('click', e => { const tr = e.target.closest('tr[data-u]'); if (!tr) return; selP = tr.dataset.u;
  $('#iDate').value = viewM === mKey(new Date()) ? todayStr() : viewM + '-01'; renderPay(); $('#pDetailWrap').scrollIntoView({behavior: 'smooth'}); });
$('#reload').addEventListener('click', refresh);
$('#itemF').addEventListener('submit', async e => { e.preventDefault(); if (!selP) return; const amt = +$('#iAmt').value; if (!(amt > 0)) return;
  if (await write('owner_addItem', {item: {kind: $('#iType').value, date: $('#iDate').value, amt, note: $('#iNote').value.trim(), staffId: selP, nick: staffName(selP)}}, 'เพิ่มรายการแล้ว')) { $('#iAmt').value = ''; $('#iNote').value = ''; } });
$('#iList').addEventListener('click', async e => { const b = e.target.closest('[data-del]'); if (!b) return; b.disabled = true; await write('owner_delItem', {itemId: b.dataset.del}, 'ลบแล้ว'); b.disabled = false; });
$('#paidBtn').addEventListener('click', async () => { if (!selP) return; const pid = (pmonth.paid || {})[selP];
  if (pid) await write('owner_delItem', {itemId: pid}, 'ยกเลิกแล้ว');
  else await write('owner_addItem', {item: {kind: 'paid', date: viewM === mKey(new Date()) ? todayStr() : viewM + '-01', amt: calcPay(selP, viewM).net, note: '', staffId: selP, nick: staffName(selP)}}, 'ทำเครื่องหมายจ่ายแล้ว'); });
$('#copySlip').addEventListener('click', async () => { if (!selP) return; const c = calcPay(selP, viewM);
  const t = ['สลิปเงินเดือน SAKISHI', staffName(selP) + ' · ' + monthName(viewM), 'มาทำงาน ' + c.s.n + ' วัน · สาย ' + c.s.late + ' ครั้ง · ลา ' + c.s.lv + ' วัน',
    ...[...$('#slip').children].map(d => [...d.children].map(x => x.textContent).join(' : '))].join('\n');
  try { await navigator.clipboard.writeText(t); toast('คัดลอกแล้ว วางใน LINE ได้เลย'); } catch (err) { toast('คัดลอกไม่ได้ ลองแคปหน้าจอแทน'); } });
$('#cfgF').addEventListener('submit', async e => { e.preventDefault();
  const c = {start: $('#cStart').value || '08:00', grace: +$('#cGrace').value || 0, end: $('#cEnd').value || '17:00', otMin: +$('#cOtMin').value || 0, otRate: +$('#cOtRate').value || 0, brk: +$('#cBrk').value || 0, paidSick: $('#cSick').checked};
  if (await write('owner_saveCfg', {cfg: c}, 'บันทึกแล้ว')) document.activeElement.blur(); });
$('#sList').addEventListener('click', async e => {
  const b = e.target.closest('[data-save]'); if (!b) return; const id = b.dataset.save, p = staff.find(s => s.id === id); if (!p) return;
  const q = a => document.querySelector('[' + a + '="' + CSS.escape(id) + '"]');
  b.disabled = true;
  if (await write('owner_saveStaff', {id, nick: q('data-nick').value.trim(), allow: q('data-allow').checked, rate: q('data-rate').value, sso: q('data-sso').value}, 'บันทึกแล้ว')) document.activeElement.blur();
  b.disabled = false;
});
$('#logout').addEventListener('click', logout);
$('#loginF').addEventListener('submit', async e => { e.preventDefault(); ownerKey = $('#keyIn').value.trim().toUpperCase(); if (!ownerKey) return;
  if (!navigator.onLine) { msg('ต้องต่ออินเทอร์เน็ตตอนเข้าสู่ระบบครั้งแรก', true); return; }
  showLogin(false); await refresh(); if (!ownerKey) msg('รหัสเจ้าของไม่ถูกต้อง ลองใหม่อีกครั้ง', true); });

/* ---------- start ---------- */
addEventListener('online', () => { online = true; refresh(); });
addEventListener('offline', () => { online = false; const c = load(); stamp(c && c.data && c.data.at, true); msg('ไม่มีอินเทอร์เน็ต กำลังแสดงข้อมูลล่าสุดที่เก็บไว้ในเครื่อง', false); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 120000);
setInterval(() => { if (tab === 'today') renderToday(); }, 60000);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
const saved = load();
if (saved && saved.key) { ownerKey = saved.key; apply(saved.data || {}); stamp(saved.data && saved.data.at, true); renderAll(); showLogin(false); refresh(); }
else { renderAll(); showLogin(true); }
}
