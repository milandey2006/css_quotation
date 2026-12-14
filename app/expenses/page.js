'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { useUser } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import AppShell from '../components/ui/AppShell';
import PageHeader from '../components/ui/PageHeader';
import ResponsiveTable from '../components/ui/ResponsiveTable';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import ConfirmModal from '../components/ConfirmModal';
import ExpenseModal, { EXPENSE_CATEGORIES } from '../components/ExpenseModal';
import StaffLedger from './StaffLedger';
import { ENTRY_TYPES, balanceOf, hasStatus, isCredit, isLedgerType, monthReport, todayInIndia } from '../lib/ledger';
import { Wallet, Plus, Edit, Trash2, CheckCircle2, Undo2, ArrowUpRight, ArrowDownLeft } from 'lucide-react';

const CATEGORY_COLORS = {
  Conveyance: 'bg-blue-50 text-blue-700 border-blue-200',
  Fuel: 'bg-orange-50 text-orange-700 border-orange-200',
  Food: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Salary: 'bg-teal-50 text-teal-700 border-teal-200',
  Advance: 'bg-purple-50 text-purple-700 border-purple-200',
  Tools: 'bg-slate-100 text-slate-700 border-slate-200',
  Other: 'bg-slate-50 text-slate-600 border-slate-200',
};

// The button on an entry that says what has been done about it.
const settledWord = (type) => (type === 'spent' ? 'Checked' : 'Deducted');
const pendingWord = (type) => (type === 'spent' ? 'Not checked' : 'Pending');

export default function ExpensesPage() {
  const { user, isLoaded } = useUser();
  const router = useRouter();

  useEffect(() => {
    if (isLoaded) {
      const role = user?.publicMetadata?.role;
      if (role !== 'admin' && role !== 'super-admin') {
        router.push('/');
      }
    }
  }, [isLoaded, user, router]);

  const [expenses, setExpenses] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [employeeFilter, setEmployeeFilter] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [monthPick, setMonthPick] = useState(''); // 'YYYY-MM', a convenience that fills dateFrom/dateTo
  const [tab, setTab] = useState('entries'); // 'entries' | 'ledger'
  const [modalOpen, setModalOpen] = useState(false);
  const [prefill, setPrefill] = useState({}); // { type, name, amount } for a new entry
  const [editingExpense, setEditingExpense] = useState(null);
  const [confirmModal, setConfirmModal] = useState({ isOpen: false, id: null });

  const fetchData = async () => {
    try {
      const [expRes, empRes] = await Promise.all([
        fetch('/api/expenses'),
        fetch('/api/employees'),
      ]);
      if (expRes.ok) setExpenses(await expRes.json());
      if (empRes.ok) {
        const empData = await empRes.json();
        if (Array.isArray(empData)) setEmployees(empData);
      }
    } catch (err) {
      console.error('Failed to load expenses:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const handleDelete = async (id) => {
    try {
      const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error();
      setExpenses(prev => prev.filter(e => e.id !== id));
      toast.success('Entry deleted');
    } catch {
      toast.error('Failed to delete entry');
    }
  };

  const toggleStatus = async (expense) => {
    const newStatus = expense.status === 'settled' ? 'pending' : 'settled';
    try {
      const res = await fetch(`/api/expenses/${expense.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...expense, status: newStatus }),
      });
      if (!res.ok) throw new Error();
      const updated = await res.json();
      setExpenses(prev => prev.map(e => e.id === updated.id ? updated : e));
      toast.success(`Marked as ${(newStatus === 'settled' ? settledWord : pendingWord)(expense.type).toLowerCase()}`);
    } catch {
      toast.error('Failed to update status');
    }
  };

  // A month picker is just a shortcut that fills in the existing From/To
  // range -- one click instead of manually picking the 1st and last day.
  const handleMonthPick = (value) => {
    setMonthPick(value);
    if (!value) return;
    const [year, month] = value.split('-').map(Number);
    const firstDay = `${value}-01`;
    const lastDayNum = new Date(year, month, 0).getDate(); // day 0 of next month = last day of this month
    const lastDay = `${value}-${String(lastDayNum).padStart(2, '0')}`;
    setDateFrom(firstDay);
    setDateTo(lastDay);
  };

  const filteredExpenses = useMemo(() => expenses.filter(e => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      (e.employeeName || '').toLowerCase().includes(q) ||
      (e.purpose || '').toLowerCase().includes(q) ||
      (e.category || '').toLowerCase().includes(q) ||
      (e.clientName || '').toLowerCase().includes(q);
    const matchesType = typeFilter === 'All' || e.type === typeFilter;
    const matchesCategory = categoryFilter === 'All' || e.category === categoryFilter;
    const matchesStatus = statusFilter === 'All' || (hasStatus(e.type) && e.status === statusFilter);
    const matchesEmployee = employeeFilter === 'All' || e.employeeName === employeeFilter;
    // e.date is a plain 'YYYY-MM-DD' string, so lexicographic comparison is
    // already chronological -- no Date parsing/timezone issues. Filling only
    // "From" picks that single date; filling both makes it a range.
    const matchesDate =
      dateFrom && dateTo ? e.date >= dateFrom && e.date <= dateTo :
      dateFrom ? e.date === dateFrom :
      dateTo ? e.date <= dateTo :
      true;
    return matchesSearch && matchesType && matchesCategory && matchesStatus && matchesEmployee && matchesDate;
  }), [expenses, searchTerm, typeFilter, categoryFilter, statusFilter, employeeFilter, dateFrom, dateTo]);

  // Totals over whatever rows the active filters (period, employee, type...)
  // leave in the table. Shown as a footer under the table, and as the
  // per-employee card once a specific employee is chosen.
  const filteredSummary = useMemo(() => {
    const sum = (type) => filteredExpenses.filter(e => e.type === type).reduce((s, e) => s + Number(e.amount || 0), 0);
    return {
      office: sum('given'),
      officePending: filteredExpenses.filter(e => e.type === 'given' && e.status !== 'settled').reduce((s, e) => s + Number(e.amount || 0), 0),
      credit: sum('float') + sum('collected'),
      debit: sum('spent') + sum('returned'),
      count: filteredExpenses.length,
    };
  }, [filteredExpenses]);

  // The chosen employee's credit/debit balance today, whatever period is on screen.
  const balanceFor = (employeeId, exceptId) => balanceOf(expenses.filter(e => e.employeeId === employeeId && e.id !== exceptId));
  const chosenEmployee = employeeFilter === 'All' ? null : employees.find(e => e.name === employeeFilter);
  const employeeSummary = employeeFilter === 'All' ? null : { ...filteredSummary, balance: chosenEmployee ? balanceFor(chosenEmployee.id) : 0 };

  const periodLabel = monthPick
    ? new Date(`${monthPick}-01`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })
    : dateFrom && dateTo
      ? `${new Date(dateFrom).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} – ${new Date(dateTo).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}`
      : dateFrom
        ? new Date(dateFrom).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
        : 'All time';

  const totals = useMemo(() => {
    const now = new Date();
    const isThisMonth = (e) => {
      const d = new Date(e.date);
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    };

    const givenThisMonth = expenses.filter(e => (e.type === 'given' || e.type === 'float') && isThisMonth(e))
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const pendingAdvance = expenses.filter(e => e.type === 'given' && e.category === 'Advance' && e.status === 'pending')
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const { people } = monthReport(expenses, todayInIndia().slice(0, 7), employees);
    const withStaff = people.reduce((sum, p) => sum + Math.max(0, p.closing), 0);
    const owedToStaff = people.reduce((sum, p) => sum + Math.max(0, -p.closing), 0);

    return { givenThisMonth, pendingAdvance, withStaff, owedToStaff };
  }, [expenses, employees]);

  const openNew = (start = {}) => { setEditingExpense(null); setPrefill(start); setModalOpen(true); };
  const openEdit = (e) => { setEditingExpense(expenses.find(x => x.id === e.id) || e); setModalOpen(true); };

  const columns = [
    {
      key: 'date', label: 'Date', mobile: 'meta',
      render: (e) => new Date(e.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
    },
    {
      key: 'type', label: 'Type', mobile: 'badge',
      render: (e) => (
        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${
          !isLedgerType(e.type) ? 'bg-blue-50 text-blue-700 border-blue-200'
            : isCredit(e.type) ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-rose-50 text-rose-700 border-rose-200'
        }`}>
          {isCredit(e.type) ? <ArrowDownLeft className="w-3 h-3" /> : <ArrowUpRight className="w-3 h-3" />}
          {ENTRY_TYPES[e.type]?.label || e.type}
        </span>
      ),
    },
    {
      key: 'employee', label: 'Employee', mobile: 'title',
      render: (e) => (
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-xs font-bold flex-shrink-0">
            {(e.employeeName || '?').charAt(0).toUpperCase()}
          </div>
          <span className="font-medium text-slate-800">{e.employeeName}</span>
          {e.source === 'employee' && (
            <span className="text-[9px] font-bold text-blue-600 bg-blue-50 border border-blue-200 rounded px-1 py-px uppercase tracking-wide" title="Logged by the employee from the mobile app">
              App
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'category', label: 'Category / Client', mobile: 'meta',
      render: (e) => (
        e.type === 'collected' ? (
          <span className="text-slate-600">from <span className="font-medium text-slate-800">{e.clientName || '-'}</span></span>
        ) : !e.category ? <span className="text-slate-400">-</span> : (
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${CATEGORY_COLORS[e.category] || CATEGORY_COLORS.Other}`}>
            {e.category}
          </span>
        )
      ),
    },
    {
      key: 'purpose', label: 'Purpose', mobile: 'meta',
      render: (e) => (
        <div className="flex items-center gap-2">
          {e.receiptPhotoUrl && (
            <a href={e.receiptPhotoUrl} target="_blank" rel="noopener noreferrer" title="Receipt photo — tap to enlarge" className="flex-shrink-0">
              <img src={e.receiptPhotoUrl} alt="Receipt" className="w-8 h-8 rounded object-cover border border-slate-200" />
            </a>
          )}
          <span className="text-slate-600 truncate max-w-[200px] block" title={e.purpose}>{e.purpose || '-'}</span>
        </div>
      ),
    },
    {
      key: 'amount', label: 'Amount', mobile: 'highlight', align: 'right',
      render: (e) => <span className="font-bold text-slate-800">₹{Number(e.amount).toLocaleString('en-IN')}</span>,
    },
    {
      key: 'status', label: 'Status', mobile: 'badge',
      render: (e) => {
        if (!hasStatus(e.type)) return <span className="text-slate-400">-</span>;
        const settledLabel = settledWord(e.type);
        return (
          <button
            onClick={() => toggleStatus(e)}
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors ${
              e.status === 'settled'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
            }`}
            title={e.status === 'settled' ? 'Click to mark as pending again' : `Click to mark as ${settledLabel.toLowerCase()}`}
          >
            {e.status === 'settled' ? <CheckCircle2 className="w-3 h-3" /> : <Undo2 className="w-3 h-3" />}
            {e.status === 'settled' ? settledLabel : pendingWord(e.type)}
          </button>
        );
      },
    },
    {
      key: 'actions', label: '', align: 'right', mobile: 'actions',
      render: (e) => (
        <div className="flex items-center justify-end gap-1">
          <button
            onClick={() => openEdit(e)}
            className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            title="Edit"
          >
            <Edit className="w-4 h-4" />
          </button>
          <button
            onClick={() => setConfirmModal({ isOpen: true, id: e.id })}
            className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
            title="Delete"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <AppShell>
      <div className="max-w-6xl mx-auto">

        <PageHeader
          icon={Wallet}
          title="Expense Management"
          subtitle="Office payments, money given to staff, what they spent, and what is still with them."
          search={tab === 'entries' ? { value: searchTerm, onChange: setSearchTerm, placeholder: 'Search employee, client, purpose...' } : undefined}
          actions={
            <Button icon={Plus} onClick={() => openNew({ type: tab === 'ledger' ? 'float' : 'given' })}>
              Record Entry
            </Button>
          }
        />

        <div role="tablist" aria-label="Expenses view" className="inline-flex p-1 mb-5 bg-slate-100 border border-slate-200 rounded-xl">
          {[['entries', 'All Entries'], ['ledger', 'Credit / Debit']].map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors ${tab === key ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-800'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'ledger' ? (
          <StaffLedger
            expenses={expenses}
            employees={employees}
            loading={loading}
            onAdd={openNew}
            onEdit={openEdit}
            onDelete={(e) => setConfirmModal({ isOpen: true, id: e.id })}
            onToggle={(e) => toggleStatus(expenses.find(x => x.id === e.id))}
          />
        ) : (
        <>
        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
          <Card className="p-4">
            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1">Given This Month</p>
            <p className="text-2xl font-bold text-slate-900">₹{totals.givenThisMonth.toLocaleString('en-IN')}</p>
          </Card>
          <Card className="p-4 bg-amber-50/60 border-amber-100">
            <p className="text-xs font-semibold text-amber-600 uppercase tracking-wide mb-1">Pending Advance (Salary)</p>
            <p className="text-2xl font-bold text-amber-700">₹{totals.pendingAdvance.toLocaleString('en-IN')}</p>
          </Card>
          <Card className="p-4 bg-emerald-50/60 border-emerald-100">
            <p className="text-xs font-semibold text-emerald-700 uppercase tracking-wide mb-1">Money With Staff Now</p>
            <p className="text-2xl font-bold text-emerald-700">₹{totals.withStaff.toLocaleString('en-IN')}</p>
            {totals.owedToStaff > 0 && <p className="text-xs font-medium text-rose-600 mt-0.5">Office has to pay staff ₹{totals.owedToStaff.toLocaleString('en-IN')}</p>}
          </Card>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 mb-4">
          <select
            value={employeeFilter}
            onChange={e => setEmployeeFilter(e.target.value)}
            className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 cursor-pointer"
          >
            <option value="All">All Employees</option>
            {employees.map(emp => (
              <option key={emp.id} value={emp.name}>{emp.name}{emp.status === 'inactive' ? ' (Inactive)' : ''}</option>
            ))}
          </select>
          <select
            value={typeFilter}
            onChange={e => { setTypeFilter(e.target.value); if (e.target.value !== 'All' && !hasStatus(e.target.value)) setCategoryFilter('All'); }}
            className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 cursor-pointer"
          >
            <option value="All">All Types</option>
            {Object.entries(ENTRY_TYPES).map(([key, t]) => <option key={key} value={key}>{t.label}</option>)}
          </select>
          {(typeFilter === 'All' || hasStatus(typeFilter)) && (
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 cursor-pointer"
            >
              <option value="All">All Categories</option>
              {EXPENSE_CATEGORIES.map(cat => <option key={cat} value={cat}>{cat}</option>)}
            </select>
          )}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="px-3.5 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 cursor-pointer"
          >
            <option value="All">All Statuses</option>
            <option value="pending">Pending / Not checked</option>
            <option value="settled">Settled / Checked</option>
          </select>
          <input
            type="month"
            value={monthPick}
            onChange={e => handleMonthPick(e.target.value)}
            title="Pick a whole month"
            className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
          />
          <div className="flex items-center gap-1.5">
            <input
              type="date"
              value={dateFrom}
              onChange={e => { setDateFrom(e.target.value); setMonthPick(''); }}
              max={dateTo || undefined}
              title="From date (leave To empty to search a single date)"
              className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
            />
            <span className="text-slate-400 text-sm">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={e => { setDateTo(e.target.value); setMonthPick(''); }}
              min={dateFrom || undefined}
              title="To date (optional -- leave empty to search a single date)"
              className="px-3 py-2 bg-white border border-slate-200 rounded-xl text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400"
            />
          </div>
          {(searchTerm || typeFilter !== 'All' || categoryFilter !== 'All' || statusFilter !== 'All' || employeeFilter !== 'All' || dateFrom || dateTo) && (
            <button
              onClick={() => { setSearchTerm(''); setTypeFilter('All'); setCategoryFilter('All'); setStatusFilter('All'); setEmployeeFilter('All'); setDateFrom(''); setDateTo(''); setMonthPick(''); }}
              className="text-xs text-red-500 hover:text-red-700 font-medium px-2 self-center"
            >
              Clear Filters
            </button>
          )}
        </div>

        {/* Per-employee total for the selected period */}
        {employeeSummary && (
          <Card className="p-4 mb-4 bg-blue-50/60 border-blue-100">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-blue-600 uppercase tracking-wide">{employeeFilter} · {periodLabel}</p>
                <p className="text-[11px] text-slate-500 mt-0.5">{employeeSummary.count} {employeeSummary.count === 1 ? 'entry' : 'entries'} in this period</p>
              </div>
              <div className="flex flex-wrap gap-4">
                <div className="text-right min-w-[100px]">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Office payments</p>
                  <p className="text-xl font-bold text-slate-900">₹{employeeSummary.office.toLocaleString('en-IN')}</p>
                  {employeeSummary.officePending > 0 && <p className="text-[11px] font-medium text-amber-600">₹{employeeSummary.officePending.toLocaleString('en-IN')} pending</p>}
                </div>
                <div className="text-right min-w-[100px]">
                  <p className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">Credit (in)</p>
                  <p className="text-xl font-bold text-emerald-700">₹{employeeSummary.credit.toLocaleString('en-IN')}</p>
                </div>
                <div className="text-right min-w-[100px]">
                  <p className="text-[10px] font-semibold text-rose-600 uppercase tracking-wide">Debit (out)</p>
                  <p className="text-xl font-bold text-rose-700">₹{employeeSummary.debit.toLocaleString('en-IN')}</p>
                </div>
                <div className="text-right min-w-[110px] border-l border-blue-200 pl-4">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">{employeeSummary.balance < 0 ? 'Office to pay now' : 'With them now'}</p>
                  <p className={`text-xl font-bold ${employeeSummary.balance < 0 ? 'text-rose-600' : 'text-slate-900'}`}>₹{Math.abs(employeeSummary.balance).toLocaleString('en-IN')}</p>
                </div>
              </div>
            </div>
          </Card>
        )}

        <Card className="overflow-hidden">
          <div className="p-3 md:p-0">
            <ResponsiveTable
              columns={columns}
              rows={filteredExpenses}
              rowKey={(e) => e.id}
              loading={loading}
              emptyState="Nothing recorded yet. Click 'Record Entry' to add one."
            />
          </div>

          {/* Grand total of every row currently in the table */}
          {!loading && filteredSummary.count > 0 && (
            <div className="border-t-2 border-slate-200 bg-slate-50 px-4 py-3 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                  Total · {employeeFilter === 'All' ? 'All Employees' : employeeFilter} · {periodLabel}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">{filteredSummary.count} {filteredSummary.count === 1 ? 'entry' : 'entries'}</p>
              </div>
              <div className="flex flex-wrap gap-4">
                <div className="text-right min-w-[100px]">
                  <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">Office payments</p>
                  <p className="text-lg font-bold text-slate-900">₹{filteredSummary.office.toLocaleString('en-IN')}</p>
                  {filteredSummary.officePending > 0 && <p className="text-[11px] font-medium text-amber-600">₹{filteredSummary.officePending.toLocaleString('en-IN')} pending</p>}
                </div>
                <div className="text-right min-w-[100px]">
                  <p className="text-[10px] font-semibold text-emerald-700 uppercase tracking-wide">Credit (in)</p>
                  <p className="text-lg font-bold text-emerald-700">₹{filteredSummary.credit.toLocaleString('en-IN')}</p>
                </div>
                <div className="text-right min-w-[100px]">
                  <p className="text-[10px] font-semibold text-rose-600 uppercase tracking-wide">Debit (out)</p>
                  <p className="text-lg font-bold text-rose-700">₹{filteredSummary.debit.toLocaleString('en-IN')}</p>
                </div>
              </div>
            </div>
          )}
        </Card>
        </>
        )}
      </div>

      <ExpenseModal
        isOpen={modalOpen}
        onClose={() => { setModalOpen(false); setEditingExpense(null); }}
        employees={employees}
        expense={editingExpense}
        startType={prefill.type}
        startEmployee={prefill.name}
        startAmount={prefill.amount}
        balanceFor={balanceFor}
        onSaved={() => fetchData()}
      />

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        onClose={() => setConfirmModal({ isOpen: false, id: null })}
        onConfirm={() => {
          if (confirmModal.id) handleDelete(confirmModal.id);
        }}
        title="Delete Entry"
        message="Are you sure you want to delete this entry? If it was a salary advance, the amount will be reversed from the employee's balance."
      />
    </AppShell>
  );
}
