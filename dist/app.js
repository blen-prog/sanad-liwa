const windows = { early: [540, 780, 3], mid: [780, 1020, 2], late: [1020, 1260, 1] };
const labels = { reserved: 'Reserved', collected: 'Collected', returned: 'Awaiting inspection', complete: 'Ready for reuse', cancelled: 'Cancelled' };
const next = { reserved: ['collected', 'Confirm collection'], collected: ['returned', 'Record return'], returned: ['complete', 'Mark ready after inspection'] };
const timeFormat = new Intl.DateTimeFormat('en-AE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Dubai' });
const storageKey = 'sanad-liwa-demo-v1';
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

function readLoans() {
  try { return JSON.parse(localStorage.getItem(storageKey)) || []; }
  catch { return []; }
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
function available(loans, times) {
  if (!times) return 0;
  const held = loans.filter(loan => next[loan.status]).map(loanTimes);
  return Math.min(...Object.values(windows).filter(window => overlaps(window, times)).map(([start, end, capacity]) => {
    const from = Math.max(start, times[0]);
    const to = Math.min(end, times[1]);
    const candidates = held.filter(range => overlaps(range, [from, to]));
    const points = [from, ...candidates.map(range => range[0]).filter(point => point > from && point < to)];
    return Math.max(0, capacity - Math.max(...points.map(point => candidates.filter(([a, b]) => a <= point && point < b).length)));
  }));
}
function windowLabel(loan) {
  if (loan.windowId !== 'custom') return Array.from(slot.options).find(option => option.value === loan.windowId)?.textContent;
  const format = minutes => {
    const hour = Math.floor(minutes / 60);
    return (hour % 12 || 12) + ':' + String(minutes % 60).padStart(2, '0') + (hour < 12 ? ' am' : ' pm');
  };
  return format(loan.start) + '–' + format(loan.end);
}
function render(newReference) {
  const loans = readLoans();
  const times = chosenTimes();
  const remaining = available(loans, times);
  reserve.disabled = remaining <= 0;
  stock.innerHTML = !times ? '<strong>Check your times</strong><span>Return time must be after pickup and within desk hours.</span>' : remaining > 0
    ? '<strong>' + remaining + (remaining === 1 ? ' wheelchair available' : ' wheelchairs available') + '</strong><span>For this visit window</span>'
    : '<strong>No chairs available</strong><span>Try another visit window.</span>';
  const latest = loans.filter(loan => loan.windowId === slot.value && (slot.value !== 'custom' || (times && loan.start === times[0] && loan.end === times[1]))).at(-1);
  ticket.replaceChildren();
  if (latest) {
    const block = document.createElement('div');
    block.className = 'ticket';
    const line = document.createElement('p');
    line.textContent = (newReference ? 'Reservation saved. ' : '') + latest.reference + ' · ' + windowLabel(latest) + ' · ' + labels[latest.status];
    block.append(line);
    if (latest.status === 'reserved') {
      const hint = document.createElement('p');
      hint.textContent = 'Save this reference to look up your booking.';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Cancel reservation';
      cancel.onclick = () => transition(latest.reference, 'reserved', 'cancelled');
      block.append(hint, cancel);
    }
    ticket.append(block);
  }
  renderBookings(loans);
  renderHistory(loans);
}

function renderHistory(loans) {
  const scoped = loans.filter(loan => staffSlot.value === 'all' || overlaps(loanTimes(loan), windows[staffSlot.value]));
  const slots = staffSlot.value === 'all' ? Object.values(windows) : [windows[staffSlot.value]];
  const remaining = slots.reduce((total, key) => total + available(loans, key), 0);
  const inspected = scoped.filter(loan => loan.status === 'complete').length;
  document.getElementById('staff-summary').textContent = remaining + ' available booking places · ' + inspected + ' inspected and cleared for reuse';
  const matching = scoped.filter(loan => loan.reference.includes(staffFilter.value.trim().toUpperCase()));
  loansList.replaceChildren();
  if (!matching.length) {
    const cell = loansList.insertRow().insertCell();
    cell.colSpan = 7;
    cell.textContent = 'No matching reservations.';
  }
  for (const loan of matching.slice().reverse()) {
    const row = loansList.insertRow();
    row.insertCell().textContent = loan.reference + ' · ' + windowLabel(loan);
    const stages = ['reserved', 'collected', 'returned', 'complete'];
    for (const [index, stage] of stages.entries()) {
      const cell = row.insertCell();
      const stamp = loan.history?.[stage];
      const reached = stages.indexOf(loan.status) >= index || (loan.status === 'cancelled' && index === 0);
      cell.textContent = stamp ? timeFormat.format(new Date(stamp)) : reached ? 'Recorded' : '—';
    }
    row.insertCell().textContent = labels[loan.status];
    const cell = row.insertCell();
    const step = next[loan.status];
    if (!step) {
      cell.textContent = '—';
      continue;
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = step[1];
    button.onclick = () => transition(loan.reference, loan.status, step[0]);
    cell.append(button);
  }
}

function transition(reference, before, after) {
  const loans = readLoans();
  const loan = loans.find(item => item.reference === reference && item.status === before);
  if (loan) {
    loan.status = after;
    loan.history = { ...loan.history, [after]: new Date().toISOString() };
    localStorage.setItem(storageKey, JSON.stringify(loans));
  }
  render();
}
document.getElementById('booking').addEventListener('submit', event => {
  event.preventDefault();
  const loans = readLoans();
  const times = chosenTimes();
  if (available(loans, times) < 1) {
    render();
    return;
  }
  const reference = 'LIWA-' + String(loans.length + 1).padStart(3, '0');
  loans.push({ reference, windowId: slot.value, start: times[0], end: times[1], status: 'reserved', history: { reserved: new Date().toISOString() } });
  localStorage.setItem(storageKey, JSON.stringify(loans));
  staffSlot.value = slot.value === 'custom' ? 'all' : slot.value;
  render(reference);
});
function syncCustomTimes() {
  const custom = slot.value === 'custom';
  customTimes.hidden = !custom;
  pickupTime.disabled = !custom;
  returnTime.disabled = !custom;
  render();
}
slot.addEventListener('change', syncCustomTimes);
pickupTime.addEventListener('input', () => render());
returnTime.addEventListener('input', () => render());

staffSlot.addEventListener('change', () => render());
window.addEventListener('storage', event => { if (event.key === storageKey) render(); });
syncCustomTimes();

function renderBookings(loans) {
  const search = bookingFilter.value.trim().toUpperCase();
  bookingList.replaceChildren();
  const matches = loans.filter(loan => loan.reference.includes(search)).reverse();
  if (!matches.length) {
    const empty = document.createElement('li');
    empty.textContent = search ? 'No matching bookings.' : 'You have no bookings in this browser yet.';
    bookingList.append(empty);
  }
  for (const loan of matches) {
    const row = document.createElement('li');
    row.className = 'loan';
    const label = document.createElement('span');
    label.textContent = [loan.reference, windowLabel(loan), labels[loan.status]].join(' · ');
    row.append(label);
    if (loan.status === 'reserved') {
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Cancel ' + loan.reference;
      cancel.onclick = () => transition(loan.reference, 'reserved', 'cancelled');
      row.append(cancel);
    }
    bookingList.append(row);
  }
}

const pages = Array.from(document.querySelectorAll('[data-page]'));
function showPage(focus) {
  const requested = location.hash.slice(1);
  const page = pages.find(section => section.id === requested) ?? pages[0];
  for (const section of pages) section.hidden = section !== page;
  const receiverPage = ['borrow', 'bookings', 'guide', 'pickup'].includes(page.id);
  document.querySelector('.receiver-nav').hidden = !receiverPage;
  const staffPage = page.id === 'staff' || page.id === 'staff-dashboard';
  document.querySelector('.staff-nav').hidden = !staffPage;
  for (const link of document.querySelectorAll('.nav nav a, .receiver-nav a, .staff-nav a')) {
    let current = page.id;
    if (link.closest('header nav')) {
      if (receiverPage) current = 'borrow';
      if (staffPage) current = 'staff';
    }
    if (link.hash === '#' + current) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (requested === 'guide') {
    document.getElementById('guide').scrollIntoView();
  } else if (focus && requested !== 'main') {
    const heading = page.querySelector('h1,h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

staffFilter.addEventListener('input', () => render());
bookingFilter.addEventListener('input', () => renderBookings(readLoans()));
window.addEventListener('hashchange', () => showPage(true));
showPage(false);

const pickupCopy = {
  collect: 'Follow the route to the Mobility Desk and show your booking reference. Walk-up visitors can ask staff about available chairs.',
  return: 'Bring the wheelchair back to the Mobility Desk by the end of your visit window. Tell staff about any damage or other issues.',
};
for (const button of document.querySelectorAll('[data-pickup]')) {
  button.addEventListener('click', () => {
    for (const option of document.querySelectorAll('[data-pickup]')) option.setAttribute('aria-pressed', String(option === button));
    document.getElementById('pickup-instructions').textContent = pickupCopy[button.dataset.pickup];
  });
}

const donationKey = 'sanad-liwa-donations-v1';
const donationForm = document.getElementById('donation');
const donationOffers = document.getElementById('donation-offers');
function readDonations() {
  try { return JSON.parse(localStorage.getItem(donationKey)) || []; }
  catch { return []; }
}
const reviewStatuses = ['Pending review', 'Accepted for inspection', 'Declined'];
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
    if (offer.photo?.startsWith('data:image/jpeg;base64,')) {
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
    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = 'Save decision';
    save.onclick = () => {
      const currentOffers = readDonations();
      const current = currentOffers.find(item => item.reference === offer.reference);
      if (!current) return;
      current.reviewStatus = decision.value;
      current.reviewedAt = new Date().toISOString();
      localStorage.setItem(donationKey, JSON.stringify(currentOffers));
      row.cells[4].textContent = current.reviewStatus;
      row.cells[5].textContent = timeFormat.format(new Date(current.reviewedAt));
      document.getElementById('donation-review-status').textContent = offer.reference + ': ' + current.reviewStatus + '.';
    };
    cell.append(decision, save);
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
    const offers = readDonations();
    const reference = 'DON-' + String(offers.length + 1).padStart(3, '0');
    offers.push({ reference, model, condition, photo });
    try { localStorage.setItem(donationKey, JSON.stringify(offers)); }
    catch { result.textContent = 'This browser could not save the offer. Try a smaller photo or save without one.'; return; }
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
window.addEventListener('storage', event => { if (event.key === donationKey) renderDonations(); });
renderDonations();

function renderDonorReward() {
  const latest = readDonations().at(-1);
  document.getElementById('donor-reward').hidden = !latest;
  if (!latest) return;
  document.getElementById('voucher-code').textContent = 'SAMPLE-' + latest.reference;
  document.getElementById('certificate-reference').textContent = latest.reference;
}
document.getElementById('print-certificate').addEventListener('click', () => window.print());
