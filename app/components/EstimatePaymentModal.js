"use client";
import { useState, useEffect } from 'react';
import { X, Calendar, CreditCard, IndianRupee, Trash2, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import ConfirmModal from './ConfirmModal';
import PaymentReceiptModal from './PaymentReceiptModal';

// Today's date in the user's own time zone (toISOString() would give the UTC date,
// which is still "yesterday" in India before 5:30 am).
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const plainText = (html) => String(html || '').replace(/<[^>]*>?/gm, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

export default function EstimatePaymentModal({ isOpen, onClose, estimate, onPaymentSaved }) {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(localToday());
  const [method, setMethod] = useState('Cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingIndex, setDeletingIndex] = useState(null);
  const [confirmDeleteIndex, setConfirmDeleteIndex] = useState(null);
  const [receiptPreviewIndex, setReceiptPreviewIndex] = useState(null);
  // After a save or delete inside this modal, the server's answer is kept here so the
  // modal updates immediately. null = nothing changed yet: use the estimate as passed in
  // (so the very first frame already shows the right paid / remaining amounts).
  const [localPayments, setLocalPayments] = useState(null);
  const [localPaidAmount, setLocalPaidAmount] = useState(null);

  useEffect(() => {
    if (isOpen) {
      setAmount('');
      setDate(localToday());
      setMethod('Cash');
      setNote('');
      setConfirmDeleteIndex(null);
      setReceiptPreviewIndex(null);
      setLocalPayments(null);
      setLocalPaidAmount(null);
    }
  }, [isOpen, estimate]);

  if (!isOpen || !estimate) return null;

  const total = Number(estimate.totalAmount) || 0;
  const paidSoFar = localPaidAmount ?? (Number(estimate.paidAmount) || 0);
  const remaining = Math.max(0, total - paidSoFar);
  const payments = localPayments ?? (Array.isArray(estimate.payments) ? estimate.payments : []);

  // Item summary (first few lines) like the invoice app's "Order items" box.
  const items = (Array.isArray(estimate.items) ? estimate.items : [])
    .filter(it => plainText(it.description) || Number(it.rate));
  const shownItems = items.slice(0, 3);

  // What the status becomes after saving the amount typed now.
  const typed = parseFloat(amount);
  const typedValid = !isNaN(typed) && typed > 0;
  const tooMuch = typedValid && typed > remaining + 0.01;
  const statusAfter = !typedValid ? null : tooMuch ? null : (typed >= remaining - 0.01 ? 'Paid' : 'Partial');
  const isFullChoice = typedValid && Math.abs(typed - remaining) < 0.01;

  // estimate.clientName holds the full "Bill To" text (name on the first line,
  // address on the following lines) -- split it the same way the receipt format expects.
  const billToLines = (estimate.clientName || estimate.billTo || '').split('\n');
  const receiptClientName = (billToLines[0] || '').trim();
  const receiptClientAddress = billToLines.slice(1).join('\n').trim();

  const buildReceiptData = (payment) => {
    const datePart = payment.date ? payment.date.replace(/-/g, '') : '';
    return {
      clientName: receiptClientName,
      clientAddress: receiptClientAddress,
      invoiceNo: estimate.billNo,
      billingRef: `EST${estimate.id}-${datePart}`,
      amount: payment.amount,
      date: payment.date,
      method: payment.method,
      note: payment.note,
    };
  };

  const handleSave = async () => {
    const parsed = parseFloat(amount);
    if (isNaN(parsed) || parsed <= 0) {
      toast.error('Enter a valid amount');
      return;
    }
    if (parsed > remaining + 0.01) {
      toast.error(`Amount is more than the balance due (₹${remaining.toLocaleString('en-IN')})`);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/estimates/${estimate.id}/payment`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: parsed, date, method, note }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Failed to save payment');
      }
      const updated = await res.json();
      setLocalPayments(Array.isArray(updated.payments) ? updated.payments : []);
      setLocalPaidAmount(Number(updated.paidAmount) || 0);
      toast.success(`₹${parsed.toLocaleString('en-IN')} payment recorded`);
      onPaymentSaved(updated);
      onClose();
    } catch (err) {
      toast.error(err.message || 'Error saving payment');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePayment = async (index) => {
    setDeletingIndex(index);
    try {
      const res = await fetch(`/api/estimates/${estimate.id}/payment?index=${index}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Failed to delete payment');
      const updated = await res.json();
      setLocalPayments(Array.isArray(updated.payments) ? updated.payments : []);
      setLocalPaidAmount(Number(updated.paidAmount) || 0);
      toast.success('Payment removed');
      onPaymentSaved(updated);
    } catch (err) {
      toast.error(err.message || 'Error deleting payment');
    } finally {
      setDeletingIndex(null);
      setConfirmDeleteIndex(null);
    }
  };

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm ${receiptPreviewIndex !== null ? 'invisible' : ''}`}>
      <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl flex flex-col max-h-[95vh]">

        {/* Header */}
        <div className="flex justify-between items-center px-6 py-4 border-b border-slate-100">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-800">Update Payment Status</h2>
            <p className="text-xs text-slate-400 mt-0.5 truncate">{estimate.billNo} · {receiptClientName}</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 transition-colors p-1">
            <X size={20} />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-5 bg-slate-50/60">

          {/* Estimate summary */}
          <div>
            <p className="font-bold text-slate-800">{estimate.billNo}</p>
            <p className="text-sm text-slate-500">
              Total Amount: <span className="font-bold text-blue-600">₹{total.toLocaleString('en-IN')}</span>
            </p>
          </div>

          {/* Order Items */}
          {shownItems.length > 0 && (
            <div className="bg-white rounded-xl border border-slate-100 p-4">
              <h3 className="text-[10px] font-bold text-blue-600 uppercase tracking-wider mb-2">Order Items</h3>
              <div className="space-y-1.5">
                {shownItems.map((it, i) => (
                  <div key={i} className="flex justify-between gap-3 text-xs text-slate-700">
                    <span className="truncate">{Number(it.qty) || 1} • {plainText(it.description) || 'Item'}</span>
                    <span className="font-medium flex-shrink-0">₹{((Number(it.qty) || 0) * (Number(it.rate) || 0)).toLocaleString('en-IN')}</span>
                  </div>
                ))}
                {items.length > shownItems.length && (
                  <p className="text-[11px] text-slate-400">+{items.length - shownItems.length} more item{items.length - shownItems.length > 1 ? 's' : ''}</p>
                )}
              </div>
            </div>
          )}

          {/* Payment History */}
          <div className="bg-white rounded-xl border border-slate-100 p-4">
              <h3 className="text-[10px] font-bold text-blue-600 uppercase tracking-wider mb-3">Payment History</h3>
              {payments.length === 0 && (
                <p className="text-xs italic text-slate-400">No previous payments</p>
              )}
              <div className="space-y-2">
                {payments.map((p, i) => (
                  <div key={i} className="flex justify-between items-center gap-2 text-xs text-slate-600 pb-2 border-b border-slate-50 last:border-0 last:pb-0">
                    <div className="min-w-0">
                      <span className="font-medium">{p.date}</span>
                      <span className="text-slate-400 ml-2">({p.method})</span>
                      {p.note && <span className="block text-[10px] text-slate-400">Ref: {p.note}</span>}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <span className="font-bold text-emerald-600">₹{Number(p.amount).toLocaleString('en-IN')}</span>
                      <button
                        onClick={() => setReceiptPreviewIndex(i)}
                        className="p-1 text-slate-300 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-colors"
                        title="View / print receipt"
                      >
                        <Receipt size={14} />
                      </button>
                      <button
                        onClick={() => setConfirmDeleteIndex(i)}
                        disabled={deletingIndex === i}
                        className="p-1 text-slate-300 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors disabled:opacity-50"
                        title="Delete payment"
                      >
                        {deletingIndex === i
                          ? <div className="w-3.5 h-3.5 border-2 border-rose-300 border-t-rose-600 rounded-full animate-spin" />
                          : <Trash2 size={14} />}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 pt-3 border-t border-slate-100 space-y-1 text-sm font-semibold">
                <div className="flex justify-between text-slate-700"><span>Previously Paid:</span><span>₹{paidSoFar.toLocaleString('en-IN')}</span></div>
                <div className="flex justify-between"><span className="text-slate-700">Remaining:</span><span className="text-rose-600">₹{remaining.toLocaleString('en-IN')}</span></div>
              </div>
          </div>

          {remaining <= 0 ? (
            <div className="bg-emerald-50 border border-emerald-100 rounded-xl p-4 text-sm font-semibold text-emerald-700 flex items-center gap-2">
              <IndianRupee size={16} /> Fully paid. Nothing is due on this estimate.
            </div>
          ) : (
          /* New Payment Form */
          <div className="bg-white rounded-xl border border-slate-100 p-4 space-y-4">
            <h3 className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">Amount Paid Today (₹)</h3>

            {/* Full / part payment */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAmount(String(remaining))}
                className={`py-2.5 rounded-xl border-2 text-xs font-bold transition-all ${isFullChoice ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-200 text-slate-500 hover:border-emerald-300 hover:text-emerald-700'}`}
              >
                Full payment · ₹{remaining.toLocaleString('en-IN')}
              </button>
              <button
                type="button"
                onClick={() => { setAmount(''); document.getElementById('estimate-payment-amount')?.focus(); }}
                className={`py-2.5 rounded-xl border-2 text-xs font-bold transition-all ${typedValid && !isFullChoice ? 'border-amber-500 bg-amber-50 text-amber-700' : 'border-slate-200 text-slate-500 hover:border-amber-300 hover:text-amber-700'}`}
              >
                Part payment
              </button>
            </div>

            {/* Amount */}
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold text-sm">₹</span>
              <input
                id="estimate-payment-amount"
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
                placeholder="Enter amount..."
                className={`w-full pl-8 pr-4 py-2.5 bg-slate-50 border rounded-xl text-sm font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${tooMuch ? 'border-rose-400' : 'border-slate-200 focus:border-blue-400'}`}
              />
            </div>
            {tooMuch && (
              <p className="text-xs font-semibold text-rose-600 -mt-2">More than the balance due (₹{remaining.toLocaleString('en-IN')}).</p>
            )}
            {statusAfter && (
              <p className="text-xs text-slate-500 -mt-2">
                After saving: <span className={`font-bold ${statusAfter === 'Paid' ? 'text-emerald-600' : 'text-amber-600'}`}>{statusAfter}</span>
                {statusAfter === 'Partial' && <> · ₹{(remaining - typed).toLocaleString('en-IN', { maximumFractionDigits: 2 })} will still be due</>}
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              {/* Date */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Date</label>
                <div className="relative">
                  <Calendar size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="date"
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full pl-8 pr-2 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
                  />
                </div>
              </div>

              {/* Method */}
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Method</label>
                <select
                  value={method}
                  onChange={e => setMethod(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 cursor-pointer"
                >
                  <option>Cash</option>
                  <option>UPI / GPay</option>
                  <option>Bank / NEFT</option>
                  <option>Cheque</option>
                </select>
              </div>
            </div>

            {/* Note */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Transaction Ref / UTR / Cheque No.</label>
              <input
                type="text"
                value={note}
                onChange={e => setNote(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400"
              />
            </div>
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
            disabled={saving || remaining <= 0 || !typedValid || tooMuch}
            className="flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold rounded-xl shadow-md shadow-blue-500/20 transition-colors disabled:opacity-60"
          >
            {saving && <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />}
            Save Payment
          </button>
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmDeleteIndex !== null}
        onClose={() => setConfirmDeleteIndex(null)}
        onConfirm={() => {
          if (confirmDeleteIndex !== null) handleDeletePayment(confirmDeleteIndex);
        }}
        title="Delete Payment"
        message="Are you sure you want to remove this payment? The balance due will be recalculated."
      />

      <PaymentReceiptModal
        isOpen={receiptPreviewIndex !== null}
        onClose={() => setReceiptPreviewIndex(null)}
        receiptData={receiptPreviewIndex !== null ? buildReceiptData(payments[receiptPreviewIndex]) : null}
      />
    </div>
  );
}
