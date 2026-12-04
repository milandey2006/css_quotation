"use client";
import { useEffect, useRef, useState } from 'react';
import { Search } from 'lucide-react';

const TYPE_STYLE = {
  Quotation: 'bg-blue-50 text-blue-700 border-blue-100',
  Estimate: 'bg-amber-50 text-amber-700 border-amber-100',
  Proforma: 'bg-violet-50 text-violet-700 border-violet-100',
};

const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

// Text box for a document number with a dropdown of matching quotations,
// estimates and proformas (searched by number or client name). Typing free text
// still works; picking a row calls onPick(doc) so the form can fill the client.
export default function DocRefPicker({ value, onChange, onPick, inputClassName, placeholder }) {
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [typed, setTyped] = useState(false); // only search after the user types, not on load
  const abortRef = useRef(null);

  useEffect(() => {
    if (!typed) return;
    const q = (value || '').trim();
    if (!q) { setResults([]); setLoading(false); return; }
    setLoading(true);
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const res = await fetch(`/api/doc-refs?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const data = res.ok ? await res.json() : [];
        setResults(Array.isArray(data) ? data : []);
        setActive(-1);
      } catch (e) {
        if (e.name !== 'AbortError') setResults([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [value, typed]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const pick = (doc) => {
    onPick(doc);
    setOpen(false);
    setTyped(false);
    setResults([]);
  };

  const onKeyDown = (e) => {
    if (!open || results.length === 0) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => (i + 1) % results.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => (i <= 0 ? results.length - 1 : i - 1)); }
    else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); pick(results[active]); }
    else if (e.key === 'Escape') { setOpen(false); }
  };

  const showList = open && typed && (value || '').trim();

  return (
    <div className="relative">
      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
      <input
        type="text"
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={!!showList}
        aria-autocomplete="list"
        onChange={(e) => { onChange(e.target.value); setTyped(true); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
        className={`${inputClassName} pl-10`}
      />
      {showList && (
        <div role="listbox" className="absolute z-30 mt-1 w-full max-h-72 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl">
          {loading && results.length === 0 && (
            <p className="px-4 py-3 text-xs text-slate-400">Searching…</p>
          )}
          {!loading && results.length === 0 && (
            <p className="px-4 py-3 text-xs text-slate-400">No quotation, estimate or proforma matches. You can still type any reference.</p>
          )}
          {results.map((doc, i) => {
            const balance = doc.paid === null ? null : Math.max(0, doc.total - doc.paid);
            return (
              <button
                type="button"
                key={`${doc.type}-${doc.id}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(doc)}
                className={`w-full text-left px-4 py-2.5 flex items-start justify-between gap-3 border-b border-slate-50 last:border-0 ${i === active ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${TYPE_STYLE[doc.type] || ''}`}>{doc.type}</span>
                    <span className="text-sm font-semibold text-slate-800 truncate">{doc.no}</span>
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">{doc.clientName || '—'}</p>
                </div>
                <div className="text-right flex-shrink-0">
                  <p className="text-xs font-bold text-slate-700">{rupees(doc.total)}</p>
                  {balance !== null && <p className="text-[10px] font-semibold text-rose-600">Due {rupees(balance)}</p>}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
