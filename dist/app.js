const capacity = { early: 3, mid: 2, late: 1 };
const labels = { reserved: 'Reserved', collected: 'Collected', returned: 'Awaiting inspection', complete: 'Ready for reuse', cancelled: 'Cancelled' };
const next = { reserved: ['collected', 'Confirm collection'], collected: ['returned', 'Record return'], returned: ['complete', 'Mark ready after inspection'] };
const storageKey = 'sanad-liwa-demo-v1';
const slot = document.getElementById('slot');
const staffSlot = document.getElementById('staff-slot');
const stock = document.getElementById('stock');
const ticket = document.getElementById('ticket');
const reserve = document.getElementById('reserve');
const loansList = document.getElementById('loans');

function readLoans() {
  try { return JSON.parse(localStorage.getItem(storageKey)) || []; }
  catch { return []; }
}
function available(loans, windowId) {
  return capacity[windowId] - loans.filter(loan => loan.windowId === windowId && next[loan.status]).length;
}
function render(newReference) {
  const loans = readLoans();
  const remaining = available(loans, slot.value);
  reserve.disabled = remaining <= 0;
  stock.innerHTML = remaining > 0
    ? '<strong>' + remaining + (remaining === 1 ? ' wheelchair available' : ' wheelchairs available') + '</strong><span>For this sample window</span>'
    : '<strong>No chairs available</strong><span>Try another sample window.</span>';
  const latest = loans.filter(loan => loan.windowId === slot.value).at(-1);
  ticket.replaceChildren();
  if (latest) {
    const block = document.createElement('div');
    block.className = 'ticket';
    const line = document.createElement('p');
    line.textContent = (newReference ? 'Demo reservation saved. ' : '') + latest.reference + ' · ' + labels[latest.status];
    block.append(line);
    if (latest.status === 'reserved') {
      const hint = document.createElement('p');
      hint.textContent = 'Show this reference at the demo mobility desk.';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Cancel reservation';
      cancel.onclick = () => transition(latest.reference, 'reserved', 'cancelled');
      block.append(hint, cancel);
    }
    ticket.append(block);
  }
  const staffLoans = loans.filter(loan => loan.windowId === staffSlot.value);
  document.getElementById('staff-summary').textContent = available(loans, staffSlot.value) + ' available · ' + staffLoans.filter(loan => loan.status === 'complete').length + ' inspected and cleared for reuse';
  loansList.replaceChildren();
  if (!staffLoans.length) {
    const empty = document.createElement('li');
    empty.textContent = 'No demo reservations for this window yet.';
    loansList.append(empty);
  }
  for (const loan of staffLoans) {
    const row = document.createElement('li');
    row.className = 'loan';
    const name = document.createElement('span');
    name.textContent = loan.reference + ' · ' + labels[loan.status];
    row.append(name);
    const action = next[loan.status];
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = action[1];
      button.onclick = () => transition(loan.reference, loan.status, action[0]);
      row.append(button);
    }
    loansList.append(row);
  }
}
function transition(reference, before, after) {
  const loans = readLoans();
  const loan = loans.find(item => item.reference === reference && item.status === before);
  if (loan) {
    loan.status = after;
    localStorage.setItem(storageKey, JSON.stringify(loans));
  }
  render();
}
document.getElementById('booking').addEventListener('submit', event => {
  event.preventDefault();
  const loans = readLoans();
  if (available(loans, slot.value) < 1) {
    render();
    return;
  }
  const reference = 'LIWA-' + String(loans.length + 1).padStart(3, '0');
  loans.push({ reference, windowId: slot.value, status: 'reserved' });
  localStorage.setItem(storageKey, JSON.stringify(loans));
  staffSlot.value = slot.value;
  render(reference);
});
slot.addEventListener('change', () => render());
staffSlot.addEventListener('change', () => render());
window.addEventListener('storage', event => { if (event.key === storageKey) render(); });
render();
