'use client';

import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  ArrowLeft, CheckCircle2, ChevronLeft, ChevronRight, Circle, Download, Edit, HandCoins, Paperclip, Receipt, Trash2, Undo2, Users, Wallet,
} from 'lucide-react';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import { buildExpenseReportPdf } from '../lib/expenseReportPdf';
import { ENTRY_TYPES, isCredit, monthReport, monthTitle, shiftMonth, todayInIndia } from '../lib/ledger';

const rs = (n) => `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`;
const tone = (n) => (n > 0 ? 'text-slate-900' : n < 0 ? 'text-rose-600' : 'text-slate-500');
const balanceWord = (n) => (n > 0 ? 'with them' : n < 0 ? 'office to pay' : 'settled');
const TYPE_ICONS = { float: HandCoins, collected: Wallet, spent: Receipt, returned: Undo2 };

const dayTitle = (iso) =>
  iso === todayInIndia()
    ? 'Today'
    : new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

// The logo as a data URL for the PDF. Null on any failure; the report still downloads.
const loadLogo = () =>
  new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        canvas.getContext('2d').drawImage(img, 0, 0);
        resolve({ dataUrl: canvas.toDataURL('image/png'), w: img.naturalWidth, h: img.naturalHeight });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = '/company-logo.png';
  });

function MonthPicker({ month, max, onChange }) {
  const step = 'w-11 h-11 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-30';
  return (
    <div className="flex items-center justify-between bg-white border border-slate-200 rounded-xl overflow-hidden">
      <button type="button" aria-label="Previous month" onClick={() => onChange(shiftMonth(month, -1))} className={step}><ChevronLeft className="w-5 h-5" /></button>
      <span className="text-sm font-semibold text-slate-800" aria-live="polite">{monthTitle(month)}</span>
      <button type="button" aria-label="Next month" disabled={month >= max} onClick={() => onChange(shiftMonth(month, 1))} className={step}><ChevronRight className="w-5 h-5" /></button>
    </div>
  );
}

function Entry({ e, showName, onEdit, onDelete, onToggle }) {
  const credit = isCredit(e.type);
  const Icon = TYPE_ICONS[e.type];
  const what = [ENTRY_TYPES[e.type].label, e.type === 'spent' ? e.category : e.clientName ? `${e.clientName}` : null].filter(Boolean).join(' · ');
  const small = 'inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium transition-colors';
  return (
    <li className="px-4 md:px-5 py-3 flex items-start gap-3">
      <span aria-hidden="true" className={`shrink-0 w-9 h-9 rounded-full flex items-center justify-center ${credit ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
        <Icon className="w-4 h-4" />
      </span>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-slate-800">{showName ? e.employeeName : what}</p>
        {showName && <p className="text-xs text-slate-600">{what}</p>}
        {e.purpose && <p className="text-sm text-slate-600 break-words">{e.purpose}</p>}
        <div className="flex flex-wrap items-center -ml-2 mt-0.5">
          {e.type === 'spent' && (
            <button type="button" onClick={() => onToggle(e)} aria-pressed={e.status === 'settled'}
              className={`${small} ${e.status === 'settled' ? 'text-emerald-700 hover:bg-emerald-50' : 'text-amber-700 hover:bg-amber-50'}`}>
              {e.status === 'settled' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Circle className="w-3.5 h-3.5" />}
              {e.status === 'settled' ? 'Checked' : 'Not checked'}
            </button>
          )}
          {e.receiptPhotoUrl && (
            <a href={e.receiptPhotoUrl} target="_blank" rel="noopener noreferrer" className={`${small} text-blue-700 hover:bg-blue-50`}><Paperclip className="w-3.5 h-3.5" />Bill photo</a>
          )}
          {e.source === 'employee' && <span className={`${small} text-slate-500`}>From app</span>}
          <button type="button" onClick={() => onEdit(e)} className={`${small} text-slate-600 hover:bg-slate-100`}><Edit className="w-3.5 h-3.5" />Edit</button>
          <button type="button" onClick={() => onDelete(e)} className={`${small} text-rose-600 hover:bg-rose-50`}><Trash2 className="w-3.5 h-3.5" />Delete</button>
        </div>
      </div>
      <div className="text-right shrink-0">
        <p className={`text-base font-bold tabular-nums ${credit ? 'text-emerald-700' : 'text-slate-900'}`}>{credit ? '+' : '-'}{rs(e.amount)}</p>
        {!showName && <p className="text-xs text-slate-500 tabular-nums">Balance {rs(e.balance)}</p>}
      </div>
    </li>
  );
}

// The Credit / Debit tab: everybody's balance on the left, the chosen person's passbook on the
// right. onAdd({ type, name, amount }) opens the entry form.
export default function StaffLedger({ expenses, employees, loading, onAdd, onEdit, onDelete, onToggle }) {
  const thisMonth = todayInIndia().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [selected, setSelected] = useState(null); // a person's key | 'all' | null (phone: the list)
  const [exporting, setExporting] = useState(false);

  const report = useMemo(() => monthReport(expenses, month, employees), [expenses, month, employees]);
  const person = report.people.find((p) => p.key === selected) || null;
  const shown = person || report.totals;
  const withStaff = report.people.reduce((s, p) => s + Math.max(0, p.closing), 0);
  const toPay = report.people.reduce((s, p) => s + Math.max(0, -p.closing), 0);

  const days = useMemo(() => {
    const entries = (person ? person.entries : report.people.flatMap((p) => p.entries)).slice()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.id - a.id));
    const list = [];
    for (const e of entries) {
      if (list[list.length - 1]?.date !== e.date) list.push({ date: e.date, rows: [] });
      list[list.length - 1].rows.push(e);
    }
    return list;
  }, [report, person]);

  const download = async () => {
    setExporting(true);
    try {
      const { doc, fileName } = await buildExpenseReportPdf(report, person?.key || null, await loadLogo());
      doc.save(fileName);
    } catch (err) {
      console.error('Expense report failed:', err);
      toast.error('Could not make the report');
    } finally {
      setExporting(false);
    }
  };

  const statement = [
    ['Opening', rs(shown.opening), tone(shown.opening)],
    ['Credit (in)', `+${rs(shown.float + shown.collected)}`, 'text-emerald-700'],
    ['Debit (out)', `-${rs(shown.spent + shown.returned)}`, 'text-slate-900'],
    ['Closing', rs(shown.closing), tone(shown.closing)],
  ];

  return (
    <div className="grid lg:grid-cols-[20rem_minmax(0,1fr)] gap-5 items-start">
      {/* Staff and their balances */}
      <div className={`space-y-4 ${selected ? 'hidden lg:block' : ''}`}>
        <MonthPicker month={month} max={thisMonth} onChange={setMonth} />
        <Card className="overflow-hidden">
          <div className="bg-blue-600 text-white px-4 py-4">
            <p className="text-sm">{month === thisMonth ? 'Money with staff now' : `Money with staff, end of ${monthTitle(month)}`}</p>
            <p className="text-2xl font-bold tabular-nums">{loading ? '…' : rs(withStaff)}</p>
            {toPay > 0 && <p className="mt-1 text-sm">Office has to pay staff <b className="tabular-nums">{rs(toPay)}</b></p>}
          </div>
          <ul className="divide-y divide-slate-100">
            <li>
              <button type="button" onClick={() => setSelected('all')} className={`w-full flex items-center gap-3 px-4 py-3 text-left ${!person ? 'lg:bg-blue-50' : ''} hover:bg-slate-50`}>
                <span className="w-9 h-9 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center"><Users className="w-4 h-4" /></span>
                <span className="text-sm font-semibold text-slate-800">All staff</span>
              </button>
            </li>
            {report.people.map((p) => (
              <li key={p.key}>
                <button type="button" onClick={() => setSelected(p.key)} aria-current={person?.key === p.key ? 'true' : undefined}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-left ${person?.key === p.key ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
                  <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-full bg-indigo-100 text-indigo-600 flex items-center justify-center text-sm font-bold">{(p.name || '?').charAt(0).toUpperCase()}</span>
                  <span className="flex-1 min-w-0 text-sm font-semibold text-slate-800 break-words">{p.name}</span>
                  <span className="text-right shrink-0">
                    <span className={`block text-sm font-bold tabular-nums ${tone(p.closing)}`}>{rs(Math.abs(p.closing))}</span>
                    <span className={`block text-[11px] ${tone(p.closing)}`}>{balanceWord(p.closing)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* Passbook */}
      <div className={selected ? '' : 'hidden lg:block'}>
        <div className="lg:hidden mb-3 space-y-3">
          <button type="button" onClick={() => setSelected(null)} className="inline-flex items-center gap-1.5 py-2 text-sm font-semibold text-blue-700"><ArrowLeft className="w-4 h-4" />All balances</button>
          <MonthPicker month={month} max={thisMonth} onChange={setMonth} />
        </div>
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 md:px-5 py-4">
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-800 break-words">{person ? person.name : 'All staff'}</h2>
              <p className="text-sm text-slate-500">{monthTitle(month)}</p>
            </div>
            <Button variant="secondary" icon={Download} disabled={loading || exporting} onClick={download}>{exporting ? 'Making…' : 'PDF'}</Button>
          </div>

          {person?.key.startsWith('e') && (
            <div className="grid grid-cols-3 gap-2 px-4 md:px-5 pb-4">
              {[['float', 'Give money', HandCoins], ['spent', 'Add bill', Receipt], ['returned', 'Money back', Undo2]].map(([type, label, Icon]) => (
                <button key={type} type="button" onClick={() => onAdd({ type, name: person.name })}
                  className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 min-h-11 px-2 py-2 rounded-xl text-sm font-medium border ${type === 'float' ? 'bg-blue-600 border-blue-600 text-white hover:bg-blue-700' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>
                  <Icon className="w-4 h-4" />{label}
                </button>
              ))}
            </div>
          )}
          {person?.key.startsWith('e') && month === thisMonth && person.closing < 0 && (
            <div className="mx-4 md:mx-5 mb-4 flex flex-wrap items-center justify-between gap-3 bg-rose-50 border border-rose-100 rounded-xl px-4 py-3">
              <p className="text-sm text-rose-700">They spent their own money. Office has to pay <b>{rs(-person.closing)}</b>.</p>
              <button type="button" onClick={() => onAdd({ type: 'float', name: person.name, amount: -person.closing })} className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold">Paid {rs(-person.closing)}</button>
            </div>
          )}

          <dl className="grid grid-cols-2 sm:grid-cols-4 gap-y-3 px-4 md:px-5 py-4 border-t border-slate-100 bg-slate-50/60">
            {statement.map(([label, value, cls]) => (
              <div key={label}>
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className={`text-lg font-bold tabular-nums ${cls}`}>{value}</dd>
              </div>
            ))}
          </dl>

          {loading ? (
            <p className="p-8 text-center text-sm text-slate-500">Loading…</p>
          ) : days.length === 0 ? (
            <div className="px-4 py-10 text-center border-t border-slate-100">
              <p className="text-sm font-semibold text-slate-700">Nothing in {monthTitle(month)}</p>
              <p className="text-sm text-slate-500 mt-1">Give money to a staff member to start. What they spend comes out of it.</p>
              {!person && <Button icon={HandCoins} className="mt-4" onClick={() => onAdd({ type: 'float' })}>Give money</Button>}
            </div>
          ) : (
            days.map((d) => (
              <section key={d.date}>
                <h3 className="px-4 md:px-5 py-1.5 bg-slate-50 border-y border-slate-100 text-xs font-semibold text-slate-600">{dayTitle(d.date)}</h3>
                <ul className="divide-y divide-slate-100">
                  {d.rows.map((e) => <Entry key={e.id} e={e} showName={!person} onEdit={onEdit} onDelete={onDelete} onToggle={onToggle} />)}
                </ul>
              </section>
            ))
          )}
        </Card>
        <p className="mt-3 text-xs text-slate-500">Money left at month end moves to the next month by itself. Salary, rent and other office payments are not counted here.</p>
      </div>
    </div>
  );
}
