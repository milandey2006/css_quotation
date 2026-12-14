"use client";
import { useState, useEffect } from 'react';
import { X, Wallet, ArrowRight, HandCoins, Receipt, Undo2, Building2 } from 'lucide-react';
import { toast } from 'sonner';
import { effectOf, isCredit, isLedgerType, todayInIndia } from '../lib/ledger';

export const EXPENSE_CATEGORIES = ['Conveyance', 'Fuel', 'Food', 'Salary', 'Advance', 'Tools', 'Other'];

// The kinds of entry. The first four move a staff member's credit/debit balance.
const KINDS = {
  float: { name: 'Give Money', icon: HandCoins, who: 'Give to', hint: 'e.g. For Lakeview site work' },
  spent: { name: 'Bill / Spent', icon: Receipt, who: 'Who spent it', hint: 'e.g. Auto fare for site visit at Andheri East' },
  returned: { name: 'Money Back', icon: Undo2, who: 'Who gave it back', hint: 'e.g. Balance cash returned' },
  collected: { name: 'From Client', icon: Wallet, who: 'Employee who collected it', hint: 'e.g. Cash payment collected on delivery' },
  given: { name: 'Salary / Office', icon: Building2, who: 'Employee', hint: 'e.g. Office rent for December' },
};
const rs = (n) => `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`;

// startType / startEmployee / startAmount prefill a new entry; balanceFor(employeeId, exceptEntryId)
// gives that person's balance today.
export default function ExpenseModal({ isOpen, onClose, onSaved, employees, expense, startType = 'given', startEmployee = '', startAmount = '', balanceFor }) {
  const isEdit = !!expense;
  const [type, setType] = useState('given'); // a key of KINDS
  const [employeeName, setEmployeeName] = useState('');
  const [category, setCategory] = useState('Conveyance');
  const [clientName, setClientName] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(todayInIndia());
  const [purpose, setPurpose] = useState('');
  const [saving, setSaving] = useState(false);

  // Only active employees are offered as suggestions -- someone marked
  // inactive/fired shouldn't keep showing up here, though their name can
  // still be typed manually if you need to record something after the fact.
  const activeEmployees = employees.filter(e => (e.status || 'active') === 'active');

  useEffect(() => {
    if (!isOpen) return;
    if (expense) {
      setType(expense.type || 'given');
      setEmployeeName(expense.employeeName || '');
      setCategory(expense.category || 'Conveyance');
      setClientName(expense.clientName || '');
      setAmount(expense.amount || '');
      setDate(expense.date || todayInIndia());
      setPurpose(expense.purpose || '');
    } else {
      setType(startType);
      setEmployeeName(startEmployee);
      setCategory('Conveyance');
      setClientName('');
      setAmount(startAmount);
      setDate(todayInIndia());
      setPurpose('');
    }
  }, [isOpen, expense, startType, startEmployee, startAmount]);

  if (!isOpen) return null;

  // A typed name only links to the advance-balance ledger if it exactly
  // matches an active employee; otherwise it's just recorded as free text
  // (e.g. a temp worker not yet in the Employees list).
  const sameName = (e) => e.name.trim().toLowerCase() === employeeName.trim().toLowerCase();
  // Somebody who left can still return money or be paid what the office owes them.
  const matchedEmployee = activeEmployees.find(sameName) || (isLedgerType(type) ? employees.find(sameName) : undefined);
  const willAffectBalance = type === 'given' && category === 'Advance' && matchedEmployee;
  // Editing an entry without changing its name keeps it tied to the same employee, even if they
  // have since left or been renamed.
  const nameUnchanged = isEdit && employeeName.trim() === (expense.employeeName || '').trim();
  const linkedId = matchedEmployee ? matchedEmployee.id : nameUnchanged ? expense.employeeId : null;

  const onLedger = isLedgerType(type);
  // Bills are never salary or a salary advance.
  const categories = type === 'given' ? EXPENSE_CATEGORIES : type === 'spent' ? EXPENSE_CATEGORIES.filter(c => c !== 'Salary' && c !== 'Advance') : [];
  const chosenCategory = categories.includes(category) ? category : categories[0];
  const balanceBefore = onLedger && linkedId && balanceFor ? balanceFor(linkedId, expense?.id) : null;
  const balanceAfter = balanceBefore === null ? null : balanceBefore + effectOf({ type, amount });

  const handleSave = async () => {
    const amt = parseFloat(amount);
    if (!employeeName.trim()) { toast.error('Enter or select an employee'); return; }
    if (isNaN(amt) || amt <= 0) { toast.error('Enter a valid amount'); return; }
    if (onLedger && !linkedId) { toast.error('Choose the staff member from the list'); return; }
    if (type === 'collected' && !clientName.trim()) { toast.error('Enter which client the money was collected from'); return; }

    setSaving(true);
    try {
      const payload = {
        employeeId: linkedId || null,
        employeeName: matchedEmployee ? matchedEmployee.name : employeeName.trim(),
        type,
        category: chosenCategory,
        clientName: type === 'collected' ? clientName.trim() : undefined,
        amount: amt,
        date,
        purpose,
      };
      const res = await fetch(isEdit ? `/api/expenses/${expense.id}` : '/api/expenses', {
        method: isEdit ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error);
      const saved = await res.json();
      toast.success(isEdit ? 'Entry updated' : `₹${amt.toLocaleString('en-IN')} recorded for ${payload.employeeName}`);
      if (saved.salarySlip === 'created') toast.success('Salary slip created on the Salary page');
      else if (saved.salarySlip === 'updated') toast.success('Salary slip updated');
      else if (saved.salarySlip === 'removed') toast.success('Linked salary slip removed');
      else if (saved.salarySlip === 'failed') toast.error('Expense saved, but the salary slip could not be created');
      onSaved(saved);
      onClose();
    } catch (err) {
      toast.error(err.message || 'Failed to save entry');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl flex flex-col max-h-[95vh]">

        {/* Header */}
        <div className="flex justify-between items-center px-6 py-4 border-b border-slate-100">
          <h2 className="text-lg font-bold text-slate-800 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-blue-600" />
            {isEdit ? 'Edit Entry' : 'Record Entry'}
          </h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors p-1">
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-4">

          {/* Kind of entry */}
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Kind of entry">
            {Object.entries(KINDS).map(([key, kind]) => {
              const Icon = kind.icon;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={type === key}
                  onClick={() => setType(key)}
                  className={`flex flex-col items-center justify-center gap-1 py-2.5 px-1 rounded-xl text-xs font-semibold border transition-all ${
                    type === key
                      ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {kind.name}
                  <span className={`text-[10px] font-medium ${type === key ? 'text-blue-100' : key === 'given' ? 'text-slate-500' : isCredit(key) ? 'text-emerald-700' : 'text-rose-600'}`}>
                    {key === 'given' ? 'Not in balance' : isCredit(key) ? '+ Credit' : '- Debit'}
                  </span>
                </button>
              );
            })}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">
              {KINDS[type].who} <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              list="expense-employee-suggestions"
              value={employeeName}
              onChange={e => setEmployeeName(e.target.value)}
              placeholder="Select from list or type a name"
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
            />
            <datalist id="expense-employee-suggestions">
              {activeEmployees.map(e => (
                <option key={e.id} value={e.name} />
              ))}
            </datalist>
            {type === 'given' && (
              matchedEmployee ? (
                <p className="text-xs text-slate-400 mt-1.5">
                  Current advance balance: <span className="font-semibold text-rose-600">₹{(matchedEmployee.advanceBalance || 0).toLocaleString('en-IN')}</span>
                </p>
              ) : employeeName.trim() && !linkedId && (
                <p className="text-xs text-slate-400 mt-1.5">
                  Not an existing employee -- this will be recorded as a note only, without affecting any advance balance.
                </p>
              )
            )}
          </div>

          {type === 'collected' && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Collected From (Client) <span className="text-red-500">*</span></label>
              <input
                type="text"
                placeholder="e.g. Rini Dak"
                value={clientName}
                onChange={e => setClientName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-400"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Amount (₹) <span className="text-red-500">*</span></label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₹</span>
                <input
                  type="number"
                  min="1"
                  placeholder="0"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className="w-full pl-8 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Date</label>
              <input
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
              />
            </div>
          </div>

          {categories.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1.5">Category</label>
              <div className="flex flex-wrap gap-2">
                {categories.map(cat => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      chosenCategory === cat
                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-blue-300'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1.5">Purpose / Note</label>
            <textarea
              rows={2}
              placeholder={KINDS[type].hint}
              value={purpose}
              onChange={e => setPurpose(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 resize-none"
            />
          </div>

          {willAffectBalance && (
            <div className="bg-amber-50 border border-amber-100 rounded-xl px-3.5 py-2.5 text-xs text-amber-700">
              This amount will be added to {matchedEmployee.name}'s advance balance, to be deducted from a future salary slip.
            </div>
          )}
          {type === 'given' && category === 'Salary' && (
            <div className="bg-teal-50 border border-teal-100 rounded-xl px-3.5 py-2.5 text-xs text-teal-700">
              A salary slip for this amount will be created automatically on the Salary page (month taken from the date). Editing or deleting this entry updates the slip too.
            </div>
          )}
          {balanceAfter !== null && (
            <div className="bg-blue-50 border border-blue-100 rounded-xl px-3.5 py-2.5 text-sm text-slate-700" aria-live="polite">
              <p className="flex flex-wrap items-center gap-x-2">
                Balance: <span className="tabular-nums">{rs(balanceBefore)}</span>
                <ArrowRight className="w-4 h-4" aria-label="becomes" />
                <b className={`tabular-nums ${balanceAfter < 0 ? 'text-rose-600' : 'text-slate-900'}`}>{rs(balanceAfter)}</b>
              </p>
              {balanceAfter < 0 && <p className="text-xs text-rose-600 mt-0.5">Office has to pay them {rs(-balanceAfter)}.</p>}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex justify-end gap-3 bg-white rounded-b-2xl">
          <button onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl shadow-md shadow-blue-500/20 transition-colors disabled:opacity-60"
          >
            {saving && <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
            {isEdit ? 'Save Changes' : 'Record Entry'}
          </button>
        </div>
      </div>
    </div>
  );
}
