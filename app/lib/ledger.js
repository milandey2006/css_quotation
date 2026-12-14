// Staff credit / debit: each person's expense money, like a small bank account.
//   credit = money that reached them, debit = money that left them, balance = still with them.
// A balance below zero means they spent their own money and the office owes it to them.
// Whatever is left at month end is simply next month's opening balance.
//
// type 'given' is the older "office payment" entry (rent, salary, salary advance, office
// bills...). It is a record only and deliberately has NO effect on these balances, so nothing
// entered before this feature existed is counted as money a staff member is holding.
export const ENTRY_TYPES = {
  float: { label: 'Money given', side: 'credit' }, // office -> staff, to spend on work
  collected: { label: 'Collected from client', side: 'credit' }, // client's cash, now with the staff
  spent: { label: 'Spent', side: 'debit' }, // expense done by the staff
  returned: { label: 'Returned to office', side: 'debit' }, // staff -> office
  given: { label: 'Office payment', side: null },
};
export const LEDGER_TYPES = ['float', 'spent', 'returned', 'collected'];

export const isEntryType = (t) => Object.hasOwn(ENTRY_TYPES, t);
export const isLedgerType = (t) => LEDGER_TYPES.includes(t);
export const isCredit = (t) => ENTRY_TYPES[t]?.side === 'credit';

// What the category column holds for each kind (the column may not be null).
export function entryCategory(type, category) {
  const c = String(category || '').trim().slice(0, 60);
  if (type === 'given') return c || 'Conveyance';
  // A bill is never salary or a salary advance; those are office payments.
  if (type === 'spent') return c && c !== 'Advance' && c !== 'Salary' ? c : 'Other';
  return '';
}

// Only office payments and bills have something to tick off (deducted / checked by office).
export const hasStatus = (type) => type === 'given' || type === 'spent';

// Signed effect on the person's balance, in whole rupees like the amount column.
export function effectOf(e) {
  const side = ENTRY_TYPES[e.type]?.side;
  const amount = Math.round(Number(e.amount) || 0);
  return side === 'credit' ? amount : side === 'debit' ? -amount : 0;
}
export const balanceOf = (rows) => rows.reduce((s, e) => s + effectOf(e), 0);

// Today in India as YYYY-MM-DD (the server runs on UTC).
export const todayInIndia = (at = new Date()) => at.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export const isMonth = (m) => typeof m === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(m);
export const shiftMonth = (m, by) => {
  const [y, n] = m.split('-').map(Number);
  const i = y * 12 + (n - 1) + by;
  return `${String(Math.floor(i / 12)).padStart(4, '0')}-${String((i % 12) + 1).padStart(2, '0')}`;
};
export const monthTitle = (m) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });

// Entries belong to an employee row. A name typed without one keeps its own line, so no money
// disappears from the report.
export const personKey = (e) => (e.employeeId ? `e${e.employeeId}` : `n${String(e.employeeName || '').trim().toLowerCase()}`);

// One month's statement per person. `rows` = all entries; `staff` = [{ id, name, status }].
export function monthReport(rows, month, staff = []) {
  const start = `${month}-01`;
  const end = `${shiftMonth(month, 1)}-01`;
  const people = new Map();
  const person = (key, name) => {
    if (!people.has(key)) people.set(key, { key, name, opening: 0, float: 0, collected: 0, spent: 0, returned: 0, closing: 0, entries: [] });
    return people.get(key);
  };
  for (const s of staff) person(`e${s.id}`, String(s.name || '').trim());

  const sorted = rows
    .filter((e) => isLedgerType(e.type) && e.date < end)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id - b.id));
  for (const e of sorted) {
    const p = person(personKey(e), e.employeeName);
    const effect = effectOf(e);
    p.closing += effect;
    if (e.date < start) {
      p.opening += effect;
      continue;
    }
    p[e.type] += Math.abs(effect);
    p.entries.push({ ...e, amount: Math.abs(effect), balance: p.closing });
  }

  // People who left are listed only while they still have something to show.
  const gone = new Set(staff.filter((s) => s.status === 'inactive').map((s) => `e${s.id}`));
  const list = [...people.values()]
    .filter((p) => !gone.has(p.key) || p.entries.length || p.opening || p.closing)
    .sort((a, b) => a.name.localeCompare(b.name));
  const totals = { opening: 0, float: 0, collected: 0, spent: 0, returned: 0, closing: 0 };
  for (const p of list) for (const k of Object.keys(totals)) totals[k] += p[k];
  return { month, people: list, totals };
}
