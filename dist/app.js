'use strict';
const windows = { early: [540,780], mid: [780,1020], late: [1020,1260] };
const $ = id => document.getElementById(id);
let ar = false;
const t = (en, arabic) => ar ? arabic : en;
const storageKey = 'sanad-liwa-fleet-v2';
const donationKey = 'sanad-liwa-donations-v1';
const now = () => new Date().toISOString();
const stamp = (value, staff = false) => new Intl.DateTimeFormat(!staff && ar ? 'ar-AE' : 'en-AE',
  { dateStyle:'medium', timeStyle:'short', timeZone:'Asia/Dubai' }).format(new Date(value));
const timeFormat = { format: date => stamp(date, true) };
const reviewStatuses = ['Pending review', 'Accepted for inspection', 'Declined'];
const loanNames = {
  reserved: ['Reserved','محجوز'], collected: ['In use','قيد الاستخدام'],
  requested: ['Return requested','بانتظار تأكيد الإرجاع'], returned: ['Checked in','تم الإرجاع'],
  complete: ['Closed','مكتمل'], cancelled: ['Cancelled','ملغى']
};
const states = {
  ready: ['Available','متاح'], held: ['Reserved','محجوز'], out: ['In use','قيد الاستخدام'],
  inspect: ['Needs inspection','بانتظار الفحص'], clean: ['Needs sanitization','بانتظار التعقيم'],
  repair: ['Repair hold','بحاجة إلى إصلاح'], pool: ['Hospital pool','مخزون المستشفى']
};
const eventNames = {
  approved:['Accepted for inspection','قُبل للفحص'], pass:['Inspection passed','اجتاز الفحص'],
  clean:['Sanitization recorded','تم تسجيل التعقيم'], fail:['Inspection failed','لم يجتز الفحص'],
  repair:['Repair recorded','تم تسجيل الإصلاح'], pool:['Assigned to proposed hospital pool','خُصص لمخزون المستشفى المقترح'],
  ...loanNames
};
const slot = document.getElementById('slot');
const customTimes = document.getElementById('custom-times');
const pickupTime = document.getElementById('pickup-time');
const returnTime = document.getElementById('return-time');
const staffSlot = document.getElementById('staff-slot');
const stock = document.getElementById('stock');
const ticket = document.getElementById('ticket');
const reserve = document.getElementById('reserve');
const loansList = document.getElementById('loans');
const staffFilter = document.getElementById('staff-filter');
const bookingFilter = document.getElementById('booking-filter');
const bookingList = document.getElementById('booking-list');


const device = $('device');
const pages = Array.from(document.querySelectorAll('[data-page]'));
function seed() {
  return {loans:[], chairs:['LW-001','LW-002','LW-003'].map(id => ({
    id, state:'ready', log:[['pass','2026-12-11T04:00:00Z'],['clean','2026-12-11T04:15:00Z']]
  }))};
}
function loadFleet() {
  const raw = localStorage.getItem(storageKey);
  const data = raw ? JSON.parse(raw) : seed();
  if (!Array.isArray(data.loans) || !Array.isArray(data.chairs)) throw Error('Invalid inventory');
  return data;
}
let db;
try { db = shared ? blankInventory() : loadFleet(); } catch { db = seed(); $('message').textContent = 'Storage unavailable. Bookings are disabled.'; }
function notify(msg) {
  $('message').textContent = msg;
  if (msg) $('message').scrollIntoView({block:'nearest'});
}
// Refresh before each action so stale buttons cannot bypass the device state.
function update(fn) {
  if (shared) throw Error("Local writes disabled in shared mode");
  try {
    const current = loadFleet();
    if (!fn(current)) {
      db = current;
      render();
      notify(t('This record changed. Check its current status.','تغيّلت البيانات. تحقق من الحالة الحالية.'));
      return false;
    }
    localStorage.setItem(storageKey, JSON.stringify(current));
    db = current;
  } catch {
    notify(t('Could not save. Check browser storage.','تعذر الحفظ. تحقق من مساحة تخزين المتصفح.'));
    return false;
  }
  $('message').textContent = '';
  render();
  return true;
}
function node(tag, value, cls) {
  const element = document.createElement(tag);
  if (value != null) element.textContent = value;
  if (cls) element.className = cls;
  return element;
}
function link(title, href, cls) {
  const a = node('a', title, cls);
  a.href = href;
  return a;
}
function action(title, handler, cls) {
  const b = node('button', title, cls);
  b.type = 'button';
  b.onclick = handler;
  return b;
}
function loanTimes(loan) {
  return loan.windowId === 'custom' ? [loan.start, loan.end] : windows[loan.windowId];
}
function chosenTimes() {
  if (slot.value !== 'custom') return windows[slot.value];
  const minutes = value => {
    const [hour, minute] = value.split(':').map(Number);
    return hour * 60 + minute;
  };
  if (!pickupTime.validity.valid || !returnTime.validity.valid) return null;
  const start = minutes(pickupTime.value);
  const end = minutes(returnTime.value);
  return start < end ? [start, end] : null;
}
function overlaps(first, second) {
  return first[0] < second[1] && second[0] < first[1];
}

const openFor = (data, id) => data.loans.filter(l => l.id === id && ['reserved','collected','requested'].includes(l.status));
const holds = (data,id) => shared ? data.busy.filter(l=>l.id===id) : openFor(data,id);
function status(c) { return c.state === 'ready' && holds(db,c.id).length ? 'held' : c.state; }
function eligible(data, times) {
  return times ? data.chairs.filter(c => c.state === 'ready' &&
    !holds(data,c.id).some(l => overlaps(loanTimes(l),times))) : [];
}
function windowLabel(loan) {
  return loanTimes(loan).slice(0,2).map(m => String(Math.floor(m/60)).padStart(2,'0') + ':' + String(m%60).padStart(2,'0')).join(' – ');
}
function transition(ref, before, after) {
  if (shared) return commitChange(after,{reference:ref,before},()=>{
    if (after === 'requested') notify(t('Bring the chair to the desk. Staff must confirm receipt.','أعد الكرسي إلى المكتب ليؤكد الموظف الاستلام.'));
    if (after === 'cancelled') notify(t('Reservation cancelled.','تم إلغاء الحجز.'));
  });
  const legal = {reserved:['cancelled','collected'], collected:['requested','returned'], requested:['returned']};
  const ok = update(data => {
    const l = data.loans.find(row => row.reference === ref);
    if (!l || l.status !== before || !legal[before]?.includes(after)) return false;
    const c = data.chairs.find(row => row.id === l.id);
    if (after === 'collected') {
      if (c.state !== 'ready') return false;
      c.state = 'out';
    }
    if (after === 'returned') {
      if (c.state !== 'out') return false;
      c.state = 'inspect';
    }
    const at = now();
    l.status = after;
    l.history[after] = at;
    c.log.push([after,at]);
    return true;
  });
  if (ok && after === 'requested') notify(t('Bring the chair to the desk. Staff must confirm receipt.','أعد الكرسي إلى المكتب ليؤكد الموظف الاستلام.'));
  if (ok && after === 'cancelled') notify(t('Reservation cancelled.','تم إلغاء الحجز.'));
}
function service(id, event) {
  if (shared) return commitChange(event,{id,before:db.chairs.find(c=>c.id===id)?.state});
  const rules = {
    inspect:{pass:'clean',fail:'repair'}, repair:{repair:'inspect'},
    clean:{clean:'ready'}, ready:{pool:'pool',fail:'repair'}
  };
  update(data => {
    const c = data.chairs.find(x => x.id === id);
    const target = rules[c?.state]?.[event];
    if (!target || (event === 'pool' && openFor(data,id).length)) return false;
    const at = now();
    c.state = target;
    c.log.push([event, at]);
    if (event === 'clean') {
      const loan = data.loans.find(l => l.id === id && l.status === 'returned');
      if (loan) { loan.status = 'complete'; loan.history.complete = at; }
    }
    return true;
  });
}
let selected = '';
let recent = '';
$('booking').addEventListener('submit', event => {
  event.preventDefault();
  const times = chosenTimes(), id = device.value;
  if (!times || !id) return;
  if (shared) {
    commitChange('book',{id,start:times[0],end:times[1]},result=>{
      recent=result.reference;
      selected='';
      staffSlot.value='all';
      staffFilter.value='';
    }).then(ok=>{ if(ok && ticket.firstChild) ticket.focus(); });
    return;
  }
  if (update(data => {
    const chair = eligible(data,times).find(c => c.id === id);
    if (!chair) return false;
    const reference = 'LIWA-' + String(data.loans.length + 1).padStart(3,'0');
    const at = now();
    data.loans.push({reference,id,windowId:slot.value,start:times[0],end:times[1],status:'reserved',history:{reserved:at}});
    chair.log.push(['reserved',at]);
    selected = '';
    recent = reference;
    staffSlot.value = 'all';
    staffFilter.value = '';
    return true;
  })) ticket.focus();
});
function bookingCard(l) {
  const box = node('div',null,'ticket');
  box.append(node('strong', l.reference), link(l.id,'#passport/'+l.id), node('bdi',windowLabel(l)), node('b',t(...loanNames[l.status])));
  if (['reserved','collected','requested'].includes(l.status)) {
    box.append(node('p', t('Show your reference at the Mobility Desk beside Visitor Information. Return here by ','أبرز رقم الحجز في مكتب خدمة الكراسي بجوار معلومات الزوار وأعد الكرسي هنا بحلول ') + windowLabel(l).slice(-5) + '.'),
      link(t('Pickup & return guide','دليل الاستلام والإرجاع'),'#pickup'));
  }
  if (l.status === 'reserved') {
    if (!['ready'].includes(db.chairs.find(c => c.id === l.id).state))
      box.append(node('p',t('Chair not yet ready. Contact the desk before pickup.','الكرسي بانتظار الفحص. راجع المكتب قبل الاستلام.')));
    box.append(action(t('Cancel reservation','إلغاء الحجز'),()=>transition(l.reference,'reserved','cancelled')));
  }
  if (l.status === 'collected') box.append(action(t('Start return','بدء الإرجاع'),()=>transition(l.reference,'collected','requested')));
  if (l.status === 'requested') box.append(node('p',t('Staff will confirm your return at the desk.','سيؤكد الموظف الإرجاع في المكتب.')));
  return box;
}
function renderBookings(loans) {
  const search = bookingFilter.value.trim().toUpperCase();
  bookingList.replaceChildren();
  const matches = loans.filter(l => l.reference.includes(search)).reverse();
  if (!matches.length) bookingList.append(node('li',t('No matching bookings in this browser.','لا توجد حجوزات مطابقة في هذا المتصفح.')));
  for (const loan of matches) {
    const row = node('li');
    row.append(bookingCard(loan));
    bookingList.append(row);
  }
}
function render() {
  const times = chosenTimes();
  const choices = eligible(db,times);
  const id = selected || device.value;
  device.replaceChildren(...choices.map(c => new Option(c.id,c.id)));
  if (choices.some(c=>c.id===id)) device.value = id;
  else if (selected) { device.prepend(new Option(t('Choose another chair','اختر كرسياً آخر'),'')); device.value = ''; }
  device.disabled = !choices.length;
  reserve.disabled = (shared && !connected) || !device.value || !choices.length;
  $('view-chair').href = device.value ? '#passport/'+device.value : '#passport';
  stock.replaceChildren(node('strong', !times ? t('Check your times','تحقق من الأوقات') :
    t('Available chairs: ','الكراسي المتاحة: ')+choices.length));
  if (!times) stock.append(t('Return must be after pickup, within desk hours.','يجب أن يكون الإرجاع بعد الاستلام وضمن ساعات العمل.'));
  else if (selected && !device.value) stock.append(selected+t(' is unavailable. Choose another chair or time.',' غير متاح. اختر كرسياً أو وقتاً آخر.'));
  else stock.append(t('For this visit window · Free','لهذه الفترة · مجاناً'));
  ticket.replaceChildren();
  const last = db.loans.find(l => l.reference === recent);
  if (last) ticket.append(bookingCard(last));
  renderBookings(db.desk ? [] : db.loans);
  renderHistory(db.loans);
  renderFleet();
  if (location.hash.startsWith('#passport')) renderPassport();
  if (location.hash === '#impact') renderImpact();
}
function metric(value,label) {
  const card = node('div');
  card.append(node('strong',value),node('span',label));
  return card;
}
function staffActions(c, container) {
  const control = (label,evt,cls) => {
    const button = action(label,()=>service(c.id,evt),cls);
    button.setAttribute('aria-label',label+' · '+c.id);
    container.append(button);
  };
  const active = openFor(db,c.id);
  for (const l of active) {
    let caption, to;
    if (l.status === 'reserved' && c.state === 'ready') {
      caption = 'Check out'; to = 'collected';
    } else if (['requested','collected'].includes(l.status)) {
      caption = l.status === 'requested' ? 'Confirm return' : 'Check in'; to = 'returned';
    } else {
      container.append(node('span',l.reference+' · Pickup on hold'));
      continue;
    }
    container.append(action(caption+' · '+l.reference+' · '+windowLabel(l),()=>transition(l.reference,l.status,to)));
  }
  if (c.state === 'inspect') {
    control('Pass inspection','pass');
    control('Fail · hold for repair','fail','outline');
  }
  if (c.state === 'repair') control('Record repair & reinspect','repair');
  if (c.state === 'clean') control('Confirm sanitization','clean');
  if (c.state === 'ready') control('Report fault','fail','outline');
}
function renderFleet() {
  const counts = $('counts'), fleet = $('fleet'), handover = $('handover');
  counts.replaceChildren();
  for (const [key,label] of [['ready','Available'],['held','Reserved'],['out','In use'],['inspect','Need inspection'],['clean','Need sanitization'],['repair','Repair hold'],['pool','Hospital pool']]) {
    counts.append(metric(db.chairs.filter(c=>status(c)===key).length,label));
  }
  fleet.replaceChildren();
  handover.replaceChildren();
  for (const c of db.chairs) {
    const row = node('div',null,'fleet-row');
    const info = node('div');
    info.append(link(c.id,'#passport/'+c.id),node('span',states[status(c)][0],'badge '+status(c)));
    if (c.offer) info.append(node('small','Offer '+c.offer+' · Reported: '+c.reported));
    const log = node('details');
    log.append(node('summary','Activity log'));
    for (const [key,date] of [...c.log].reverse()) log.append(node('div',stamp(date,true)+' · '+eventNames[key][0]));
    info.append(log);
    const controls = node('div',null,'controls');
    staffActions(c,controls);
    row.append(info,controls);
    fleet.append(row);
    if (status(c) === 'ready') handover.append(action('Simulate transfer · '+c.id,()=>service(c.id,'pool'),'outline'));
    if (c.state === 'pool') handover.append(link(c.id+' · In proposed pool','#passport/'+c.id));
  }
  if (!handover.childElementCount) handover.textContent = 'No eligible chairs. Complete all loans and checks first.';
}
function renderHistory(loans) {
  const matching = loans.filter(l => (staffSlot.value === 'all' || overlaps(loanTimes(l),windows[staffSlot.value])) &&
    l.reference.includes(staffFilter.value.trim().toUpperCase()));
  $('staff-summary').textContent = matching.length + ' matching reservations';
  loansList.replaceChildren();
  if (!matching.length) {
    const cell = loansList.insertRow().insertCell();
    cell.colSpan = 7;
    cell.textContent = 'No matching reservations.';
  }
  for (const loan of matching.reverse()) {
    const row = loansList.insertRow();
    row.insertCell().textContent = loan.reference+' · '+loan.id+' · '+windowLabel(loan);
    for (const stage of ['reserved','collected','returned','complete']) {
      const date = loan.history[stage];
      row.insertCell().textContent = date ? stamp(date,true) : '—';
    }
    row.insertCell().textContent = loanNames[loan.status][0];
    const cell = row.insertCell();
    cell.append(link('Passport','#passport/'+loan.id));
  }
}
function renderPassport() {
  const page = $('passport');
  const id = location.hash.slice(1).split('/')[1] || 'LW-001';
  const c = db.chairs.find(x=>x.id===id);
  const title = t('Device passport','جواز الكرسي');
  page.replaceChildren(node('p',t('LIWA FESTIVAL / DEMO','مهرجان ليوا / تجريبي'),'eyebrow'),node('h1',title));
  const links = node('div',null,'chooser');
  for (const chair of db.chairs) {
    const a = link(chair.id,'#passport/'+chair.id);
    if (chair.id===id) a.setAttribute('aria-current','page');
    links.append(a);
  }
  if (!c) {
    page.append(node('p',t('Unknown ID in this browser. Choose a sample chair.','الرقم غير موجود في هذا المتصفح. اختر كرسياً تجريبياً.')),links);
    return;
  }
  const card = node('article',null,'staff-panel passport-grid');
  const main = node('div');
  const heading = node('h2',id);
  heading.dir = 'ltr';
  main.append(heading,node('span',t(...states[status(c)]),'badge '+status(c)));
  const facts = node('dl');
  function fact(name,value) { facts.append(node('dt',name),node('dd',value)); }
  const last = key => c.log.filter(item=>item[0]===key).at(-1)?.[1];
  const pending = t('Pending','قيد الانتظار');
  const passed = ['ready','pool','out','clean'].includes(c.state);
  fact(t('Condition','الحالة'),c.state==='repair'? t('Fault reported','عطل مسجل') : passed ? t('Good','جيدة') : t('Unchecked','لم يُفحص بعد'));
  fact(t('Inspection','الفحص'),passed ? t('Passed · ','اجتاز الفحص · ')+stamp(last('pass')) : c.state==='repair'?t('Failed · ','لم يجتز الفحص · ')+stamp(last('fail')):pending);
  fact(t('Sanitization','التعقيم'),['ready','pool','out'].includes(c.state) ? stamp(last('clean')) : pending);
  fact(t('Location','الموقع'), c.state==='pool'?t('Proposed hospital pool','مخزون المستشفى المقترح') : c.state==='out' ? t('With visitor','لدى الزائر') : t('Mobility Desk','مكتب خدمة الكراسي'));
  fact(t('Previous returns','مرات الإرجاع'),c.log.filter(([key])=>key==='returned').length);
  main.append(facts);
  if (c.state === 'ready') {
    const borrow = link(t('Choose a free visit window','اختر فترة مجانية'),'#borrow','button');
    borrow.onclick = () => { selected = id; recent = ''; render(); };
    main.append(borrow);
  } else if (c.state === 'out') main.append(link(t('Start a return','بدء الإرجاع'),'#bookings','button'));
  else main.append(link(t('Find another chair','ابحث عن كرسي آخر'),'#borrow','button'));
  main.append(link(t('Help, pickup & returns','المساعدة والاستلام والإرجاع'),'#pickup','guide-link'));
  const code = node('aside',null,'qr');
  const url = new URL(location.href);
  url.search = '';
  url.hash = 'passport/'+id;
  const canvas = node('canvas');
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label',t('QR passport for ','رمز جواز الكرسي ')+id);
  const localHost = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  const portable = (shared || (!c.offer && !localHost)) && ['http:','https:'].includes(url.protocol);
  const snapshot = ['SANAD LIWA DEMO',id,states[status(c)][0],
    'Inspection: '+(passed ? last('pass') : 'pending'),
    'Sanitized: '+(['ready','pool','out'].includes(c.state) ? last('clean') : 'pending')].join('\\n');
  if (portable && (drawPassportQR(canvas,url.href) || drawLongPassportQR(canvas,url.href))) {
    code.append(canvas, node('p',shared && localHost
      ? t('This preview address is local. Host the site on HTTPS for phone scans.','هذا العنوان محلي. انشر الموقع عبر HTTPS لمسح الرمز بالهاتف.')
      : shared ? t('Scan to open this shared passport.','امسح لعرض جواز الكرسي المشترك.') : t('Scan to open this ID. Each browser has its own demo inventory.','امسح الرمز لفتح هذا الرقم. لكل متصفح مخزونه التجريبي.')));
  } else if (drawPassportQR(canvas,snapshot)) {
    code.append(canvas,node('p',t('Offline QR · Scan for a text snapshot. Use the link below to open this browser’s passport.','رمز محلي يعرض ملخصاً نصياً. استخدم الرابط أدناه لفتح الجواز في هذا المتصفح.')));
  }
  code.append(link(t('Open direct link · ','الرابط المباشر · ')+id,'#passport/'+id));
  card.append(main,code);
  page.append(card,links);
  const history = node('details',null,'staff-panel');
  history.append(node('summary',t('Inspection & service history','سجل الفحص والخدمة')));
  for (const [key,date] of [...c.log].reverse()) history.append(node('p',t(...eventNames[key])+' · '+stamp(date)));
  page.append(history);
}
function renderImpact() {
  const page = $('impact');
  page.replaceChildren(node('p',t('AL DHAFRA / COMMUNITY','الظفرة / المجتمع'),'eyebrow'),
    node('h1',t('What stays after Liwa?','ماذا يبقى بعد مهرجان ليوا؟')),
    node('p',t('A donated chair could serve a festival visitor today and a local resident recovering from an injury later.','يمكن لكرسي متبرع به أن يخدم زائراً للمهرجان اليوم وأحد سكان الظفرة خلال تعافيه من إصابة لاحقاً.'),'lead'));
  const panel = node('section',null,'staff-panel');
  panel.append(node('h2',t('Demo impact','الأثر التجريبي')),
    node('p',shared ? t('Shared prototype data only. No field results.','بيانات تجريبية مشتركة فقط. لا توجد نتائج ميدانية.') : t('Sample activity in this browser only. No field results.','نشاط تجريبي في هذا المتصفح فقط. لا توجد نتائج ميدانية.')));
  const uses = db.loans.filter(l=>l.history.collected);
  const total = db.metrics?.checkouts ?? uses.length;
  const unique = db.metrics?.distinctChairs ?? new Set(uses.map(l=>l.id)).size;
  const repeat = total - unique;
  const stats = node('div',null,'metrics');
  stats.append(metric(total,t('Visitor loans','إعارات الزوار')),
    metric(total ? Math.round(100*repeat/total)+'%' : '—',t('Reuse rate','نسبة إعادة الاستخدام')),
    metric(unique,t('Chairs in circulation','كراسٍ استُخدمت')),
    metric(db.chairs.filter(c=>c.state==='pool').length,t('Hospital allocations','كراسٍ مخصصة للمستشفى')));
  panel.append(stats,
    node('p',t('Each checkout represents one visitor served. Repeat users are possible. Reuse rate is the share of checkouts after a chair’s first loan.','يمثل كل استلام خدمة زائر وقد يتكرر الزائر نفسه. نسبة إعادة الاستخدام هي حصة الإعارات التالية للإعارة الأولى لكل كرسي.')),
    node('p',t('Waste avoided is unmeasured. We count distinct chairs put to use. A pilot would need verified disposal and weight data to estimate waste avoided.','لم تُقَس كمية النفايات المتجنبة. نحصي الكراسي المستخدمة، ويتطلب تقدير النفايات بيانات موثقة عن الوزن والتخلص من الكراسي.')));
  const section = node('section',null,'story');
  const body = node('div');
  body.append(node('p',t('PROPOSED COLLABORATION','تعاون مقترح'),'eyebrow'),
    node('h2',t('Al Dhafra Hospitals – SEHA','مستشفيات الظفرة – صحة')),
    node('p',t('SEHA is a Liwa festival collaborator. SANAD has no agreement with SEHA. We would ask its team to review our inspection and sanitization process and explore free short-term loans for residents after Liwa.','تشارك صحة في تنظيم مهرجان ليوا. لا توجد اتفاقية بينها وبين سند. نقترح أن يراجع فريقها إجراءات الفحص والتعقيم وأن نبحث إتاحة الإعارة المجانية قصيرة الأجل للسكان بعد المهرجان.')),
    link(t('Festival announcement · Abu Dhabi Media Office','إعلان المهرجان · المكتب الإعلامي لحكومة أبوظبي'),'https://www.mediaoffice.abudhabi/en/arts-culture/hamdan-bin-zayed-attends-opening-of-liwa-international-festival-2027-liwa-2027/'));
  section.append(body,link(t('Try a transfer in Staff →','جرّب التخصيص في لوحة الموظفين ←'),'#staff-dashboard'));
  const steps = node('ol',null,'steps');
  const phases = [
    [t('Liwa Festival','مهرجان ليوا'),t('Train local youth to help visitors book chairs, find the desk and record returns.','تدريب شباب الظفرة على مساعدة الزوار في الحجز والوصول للمكتب وتسجيل الإرجاع.')],
    [t('Local hospitals','المستشفيات المحلية'),t('With approval, transfer cleared chairs to local hospitals. SANAD proposes a flat monthly hospital subscription. Patients borrow for free.','بعد الموافقة، تُنقل الكراسي المجتازة للفحص إلى المستشفيات المحلية باشتراك شهري ثابت للمستشفى وإعارة مجانية للمرضى.')],
    [t('Other events','فعاليات أخرى'),t('Reuse the passport and desk process at other events, while protecting the supply set aside for residents.','تطبيق جواز الكرسي وآلية الإعارة في فعاليات أخرى مع الحفاظ على حصة السكان.')]
  ];
  phases.forEach(([title,desc],index)=>{
    const item = node('li');
    item.append(node('span',index+1),node('h3',title),node('p',desc));
    steps.append(item);
  });
  const story = node('section',null,'staff-panel');
  story.append(node('h2',t('Where the idea began','مصدر الإلهام')),
    node('p',t('In March 2025, Khaleej Times reported that Farridah Huzefa’s independent UAE initiative had about 75 wheelchairs in circulation. A local company supported storage, cleaning and maintenance.','في مارس ٢٠٢٥ أفادت صحيفة خليج تايمز أن مبادرة فردية مستقلة لفريدة حذيفة في الإمارات ضمت نحو ٧٥ كرسياً متداولاً بدعم شركة محلية للتخزين والتنظيف والصيانة.')),
    node('p',t('That fleet belongs to the original initiative. Our HCT Sharjah team built a website to demonstrate bookings, digital records and proposed transfers. There has been no physical SANAD pilot.','تعود تلك الكراسي للمبادرة الأصلية. طوّر فريقنا في كليات التقنية العليا بالشارقة موقعاً لتجربة الحجز والسجلات الرقمية والتخصيص المقترح. لم تُنفذ تجربة ميدانية لسند.')),
    link(t('Read the Khaleej Times story','اقرأ القصة في خليج تايمز'),'https://www.khaleejtimes.com/ramadan/uae-ramadan-women-charity'));
  page.append(panel,section,node('h2',t('How this scales','كيف تتوسع الخدمة؟')),steps,story);
}

function syncCustomTimes() {
  const custom = slot.value === 'custom';
  customTimes.hidden = !custom;
  pickupTime.disabled = !custom;
  returnTime.disabled = !custom;
  recent = '';
  render();
}
slot.addEventListener('change', syncCustomTimes);
device.onchange = () => { selected = device.value; recent = ''; render(); };
for (const input of [pickupTime,returnTime]) input.oninput = () => { recent = ''; render(); };
staffSlot.onchange = () => renderHistory(db.loans);
staffFilter.oninput = () => renderHistory(db.loans);
bookingFilter.oninput = () => renderBookings(db.loans);

function showPage(focus) {
  const requested = location.hash.slice(1).split('/')[0];
  if (requested === 'main') { $('main').focus(); return; }
  const page = pages.find(section => section.id === requested) ?? pages[0];
  for (const section of pages) section.hidden = section !== page;
  const receiverPage = ['borrow','bookings','passport','pickup'].includes(page.id);
  document.querySelector('.receiver-nav').hidden = !receiverPage;
  const staffPage = ['staff','staff-dashboard'].includes(page.id);
  document.querySelector('.staff-nav').hidden = !staffPage;
  for (const a of document.querySelectorAll('.nav nav a, .receiver-nav a, .staff-nav a')) {
    let current = page.id;
    if (a.closest('header nav')) {
      if (receiverPage) current = 'borrow';
      if (staffPage) current = 'staff-dashboard';
    }
    if (a.hash === '#' + current) a.setAttribute('aria-current','page');
    else a.removeAttribute('aria-current');
  }
  if (page.id === 'passport') renderPassport();
  if (page.id === 'bookings') { bookingFilter.value = ''; renderBookings(db.loans); }
  if (page.id === 'impact') renderImpact();
  gate();
  if (shared && onDesk() && !$('staff-login').hidden) {
    if (focus) $('staff-email').focus();
    return;
  }
  const heading = page.querySelector('h1,h2');
  document.title = heading.textContent+' | SANAD at Liwa';
  if (requested === 'guide') $('guide').scrollIntoView();
  else if (focus) {
    heading.tabIndex = -1;
    heading.focus({preventScroll:true});
    window.scrollTo(0,0);
  }
}
function pickup(mode) {
  for (const option of document.querySelectorAll('[data-pickup]')) option.setAttribute('aria-pressed',String(option.dataset.pickup===mode));
  $('pickup-instructions').textContent = mode === 'collect'
    ? t('Show your booking reference at the Mobility Desk. Without a booking or a phone, ask staff about available chairs.','أبرز رقم حجزك في المكتب. إذا لم يكن لديك حجز أو هاتف فاسأل الموظف عن الكراسي المتاحة.')
    : t('Bring the chair to the same desk by your return time. Report any damage and wait for staff to confirm check-in.','أعد الكرسي إلى المكتب نفسه في الموعد. أبلغ الموظف بأي تلف وانتظر تأكيد الإرجاع.');
}
for (const button of document.querySelectorAll('[data-pickup]')) button.onclick = () => pickup(button.dataset.pickup);
function translate() {
  document.documentElement.lang = t('en','ar');
  document.documentElement.dir = t('ltr','rtl');
  $('language').textContent = t('العربية','English');
  $('language').lang = t('ar','en');
  document.querySelector('.visual img').alt = t('Manual wheelchair','كرسي متحرك يدوي');
  document.querySelector('header nav').setAttribute('aria-label',t('Main navigation','التنقل الرئيسي'));
  document.querySelector('.receiver-nav').setAttribute('aria-label',t('Visitors','الزوار'));
  for (const el of document.querySelectorAll('[data-ar]')) {
    el.dataset.en ??= el.textContent;
    el.textContent = t(el.dataset.en,el.dataset.ar);
  }
  pickup(document.querySelector('[data-pickup][aria-pressed=true]').dataset.pickup);
}
$('language').onclick = () => {
  ar = !ar;
  try { localStorage.setItem('sanad-language', t('en','ar')); } catch {}
  translate();
  configureCopy();
  render();
  showPage(false);
};
window.addEventListener('hashchange',()=>{ $('message').textContent=''; routeSync(); showPage(true); });
window.addEventListener('storage',e=>{
  if (shared) return;
  if (e.key===storageKey || e.key===null) { db=loadFleet(); render(); }
  if (e.key===donationKey || e.key===null) { renderDonations(); renderDonorReward(); }
});
const donationForm = document.getElementById('donation');
const donationOffers = document.getElementById('donation-offers');
function readDonations() {
  if (shared) return db.offers || [];
  try { return JSON.parse(localStorage.getItem(donationKey)) || []; }
  catch { return []; }
}
function renderDonations() {
  const offers = readDonations();
  donationOffers.replaceChildren();
  if (!offers.length) {
    const empty = donationOffers.insertRow().insertCell();
    empty.colSpan = 7;
    empty.textContent = 'No donation offers yet.';
  }
  for (const offer of offers.slice().reverse()) {
    const row = donationOffers.insertRow();
    const status = offer.reviewStatus ?? reviewStatuses[0];
    for (const value of [offer.reference, offer.model, offer.condition, status, offer.reviewedAt ? timeFormat.format(new Date(offer.reviewedAt)) : '—']) {
      row.insertCell().textContent = value;
    }
    const photoCell = row.insertCell(2);
    if (shared && offer.hasPhoto && db.desk) {
      const open = action('View photo',()=>showPrivatePhoto(offer.reference,open,photoCell));
      photoCell.append(open);
    } else if (offer.photo?.startsWith('data:image/jpeg;base64,')) {
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'View photo';
      const photo = document.createElement('img');
      photo.className = 'donation-photo';
      photo.src = offer.photo;
      photo.alt = 'Wheelchair offered for donation';
      details.append(summary, photo);
      photoCell.append(details);
    } else {
      photoCell.textContent = '—';
    }
    const cell = row.insertCell();
    const decision = document.createElement('select');
    decision.setAttribute('aria-label', 'Review decision for ' + offer.reference);
    for (const label of reviewStatuses) decision.add(new Option(label, label, false, label === status));
    const existing = db.chairs.find(c => c.offer === offer.reference);
    if (existing) {
      cell.append(link('Passport · '+existing.id,'#passport/'+existing.id));
      continue;
    }
    const save = action('Save decision', () => {
      if (shared) return commitChange('review',{
        reference:offer.reference,decision:decision.value,before:status
      }, result=>{
        $('donation-review-status').textContent = result.reference+' · '+decision.value;
        if (result.id) $('donation-review-status').append(' · ',link('Inspect in dashboard','#staff-dashboard'));
      });
      const offers = readDonations();
      const current = offers.find(item=>item.reference===offer.reference);
      if (!current) return;
      const accepted = decision.value === reviewStatuses[1];
      if (accepted && !update(data=>{
        if (data.chairs.some(c=>c.offer===current.reference)) return false;
        const id = 'LW-D'+current.reference.slice(4);
        data.chairs.push({id,offer:current.reference,reported:current.condition,state:'inspect',log:[['approved',now()]]});
        return true;
      })) return;
      current.reviewStatus = decision.value;
      current.reviewedAt = now();
      try { localStorage.setItem(donationKey,JSON.stringify(offers)); }
      catch { notify('Review could not be saved. Check storage.'); return; }
      renderDonations();
      renderDonorReward();
      $('donation-review-status').textContent = current.reference+' · '+current.reviewStatus;
      if (accepted) $('donation-review-status').append(' · ',link('Inspect in dashboard','#staff-dashboard'));
    });
    cell.append(decision,save);
  }
}
const photoInput = document.getElementById('donor-photo');
const photoPreview = document.getElementById('donor-preview');
let previewUrl;
function clearPhotoPreview() {
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = undefined;
  photoPreview.removeAttribute('src');
  photoPreview.hidden = true;
}
photoInput.addEventListener('change', () => {
  clearPhotoPreview();
  const file = photoInput.files[0];
  const valid = !file || (['image/jpeg', 'image/png', 'image/webp'].includes(file.type) && file.size <= 10 * 1024 * 1024);
  photoInput.setCustomValidity(valid ? '' : 'Choose a JPG, PNG, or WebP up to 10 MB.');
  if (!valid) { photoInput.reportValidity(); return; }
  if (file) {
    previewUrl = URL.createObjectURL(file);
    photoPreview.src = previewUrl;
    photoPreview.hidden = false;
  }
});
async function resizeDonationPhoto(file) {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 720 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.74);
  } finally { image.close(); }
}
donationForm.addEventListener('submit', async event => {
  event.preventDefault();
  const input = document.getElementById('donor-model');
  const model = input.value.trim();
  if (!model) {
    input.value = '';
    input.reportValidity();
    return;
  }
  const result = document.getElementById('donation-result');
  const submit = donationForm.querySelector('[type="submit"]');
  const file = photoInput.files[0];
  const condition = document.getElementById('donor-condition').value;
  submit.disabled = true;
  try {
    let photo;
    try { if (file) photo = await resizeDonationPhoto(file); }
    catch { result.textContent = 'This photo could not be opened. Choose another image and try again.'; return; }
    let reference;
    if (shared) {
      if (photo && photo.length>524288) { result.textContent='Please choose a smaller photo.'; return; }
      const ok=await commitChange('donate',{model,condition,photo:photo || null},data=>{reference=data.reference;});
      if (!ok) { result.textContent='Submission unconfirmed. Check the connection and your last offer.'; return; }
    } else {
    const offers = readDonations();
    reference = 'DON-' + String(offers.length + 1).padStart(3, '0');
    offers.push({ reference, model, condition, photo });
    try { localStorage.setItem(donationKey, JSON.stringify(offers)); }
    catch { result.textContent = 'This browser could not save the offer. Try a smaller photo or save without one.'; return; }
    }
    donationForm.reset();
    clearPhotoPreview();
    result.textContent = 'Offer ' + reference + ' saved for review.';
    renderDonorReward();
    const heading = document.querySelector("#donor-reward h2");
    heading.tabIndex = -1;
    heading.focus();
    renderDonations();
  } finally { submit.disabled = false; }
});


function renderDonorReward() {
  const latest = db.desk ? null : readDonations().at(-1);
  document.getElementById('donor-reward').hidden = !latest;
  if (!latest) return;
  const decision = latest.reviewStatus || reviewStatuses[0];
  const chair = db.chairs.find(c => c.offer === latest.reference);
  $('donor-progress').textContent = latest.reference+' · '+decision+'. '+(chair
    ? 'Passport '+chair.id+' has been created. See its current status below.'
    : decision === 'Declined' ? 'This offer will not join the fleet.' : 'Awaiting staff review. No pickup is scheduled.');
  if (chair) $('donor-progress').append(' ',link('View passport','#passport/'+chair.id));
  document.getElementById('voucher-code').textContent = 'SAMPLE-' + latest.reference;
  document.getElementById('certificate-reference').textContent = latest.reference;
}
document.getElementById('print-certificate').addEventListener('click', () => window.print());

try { ar = localStorage.getItem('sanad-language') === 'ar'; } catch {}
translate();
syncCustomTimes();
renderDonations();
renderDonorReward();
showPage(false);

attachBackend();
