'use client';

import React from 'react';

// Month + Year pickers for salary slips. The slip still stores one text value
// in the same "December 2026" format as before, so existing slips, the Salary
// page filters and the PDF report keep working unchanged.

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function currentMonthYear() {
  const now = new Date();
  return `${MONTHS[now.getMonth()]} ${now.getFullYear()}`;
}

// "December 2026" / "Dec 2026" / "december 2026" → { month: 'December', year: 2026 }
export function parseMonthYear(value) {
  const m = String(value || '').trim().match(/^([A-Za-z]+)[\s,-]+(\d{4})$/);
  if (!m) return null;
  const idx = MONTHS.findIndex((name) => name.toLowerCase().startsWith(m[1].toLowerCase().slice(0, 3)));
  if (idx < 0) return null;
  return { month: MONTHS[idx], year: Number(m[2]) };
}

const selectClass =
  'w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all font-medium text-slate-700';

export default function MonthYearSelect({ label = 'Month & Year', value, onChange }) {
  const now = new Date();
  const parsed = parseMonthYear(value);
  const month = parsed?.month || MONTHS[now.getMonth()];
  const year = parsed?.year || now.getFullYear();

  // Last 5 years up to next year, plus the slip's own year if it's older.
  const years = [];
  for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 5; y--) years.push(y);
  if (!years.includes(year)) years.push(year);
  years.sort((a, b) => b - a);

  const set = (m, y) => onChange && onChange(`${m} ${y}`);

  return (
    <div>
      <label className="block text-xs font-medium text-slate-500 mb-1">{label}</label>
      <div className="grid grid-cols-2 gap-2">
        <select className={selectClass} value={month} onChange={(e) => set(e.target.value, year)}>
          {MONTHS.map((m) => (
            <option key={m} value={m}>{m}</option>
          ))}
        </select>
        <select className={selectClass} value={year} onChange={(e) => set(month, Number(e.target.value))}>
          {years.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
      </div>
      {value && !parsed && (
        <p className="text-[11px] text-amber-600 mt-1">
          Saved as “{value}”. Pick a month and year to replace it.
        </p>
      )}
    </div>
  );
}
