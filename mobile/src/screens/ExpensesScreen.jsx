import React, { useEffect, useState } from 'react';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { fetchBalance, fetchExpenses, submitExpense, editExpense } from '../lib/api';

const CATEGORIES = ['Conveyance', 'Fuel', 'Food', 'Salary', 'Tools', 'Other'];

const rs = (n) => `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`;

function fmtDate(d) {
  return new Date(d).toLocaleDateString([], { day: 'numeric', month: 'short' });
}

export default function ExpensesScreen() {
  const [category, setCategory] = useState('Conveyance');
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [photo, setPhoto] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState(null); // { type, text }
  const [editingId, setEditingId] = useState(null); // expense id currently being edited, or null = adding new

  const [items, setItems] = useState([]);
  const [listStatus, setListStatus] = useState('loading'); // loading | done | error

  const [money, setMoney] = useState(null); // balance card; hidden when it can't be loaded

  const load = async () => {
    setListStatus('loading');
    fetchBalance().then(setMoney).catch(() => setMoney(null));
    try {
      setItems(await fetchExpenses());
      setListStatus('done');
    } catch {
      setListStatus('error');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const takePhoto = async () => {
    try {
      const img = await Camera.getPhoto({
        quality: 55,
        width: 1024,
        allowEditing: false,
        resultType: CameraResultType.Base64,
        source: CameraSource.Camera,
      });
      if (img?.base64String) setPhoto(img.base64String);
    } catch (e) {
      console.log('Receipt photo cancelled/failed:', e?.message);
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setCategory('Conveyance');
    setAmount('');
    setPurpose('');
    setPhoto(null);
  };

  const startEdit = (item) => {
    if (!item.editable) return; // office entries and checked expenses are locked
    setEditingId(item.id);
    setCategory(item.category);
    setAmount(String(item.amount));
    setPurpose(item.purpose || '');
    setPhoto(null);
    setMsg(null);
  };

  const submit = async () => {
    if (!amount || Number(amount) <= 0) {
      setMsg({ type: 'error', text: 'Enter a valid amount.' });
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      if (editingId) {
        await editExpense(editingId, { category, amount: Number(amount), purpose });
        setMsg({ type: 'success', text: 'Expense updated.' });
        resetForm();
      } else {
        const result = await submitExpense({
          category,
          amount: Number(amount),
          purpose,
          date: new Date().toLocaleDateString('en-CA'),
          photoBase64: photo || undefined,
        });
        // If a photo was attached but storage rejected it, tell the employee
        // rather than pretending it saved.
        if (photo && result && result.photoSaved === false) {
          setMsg({
            type: 'error',
            text: 'Expense saved, but the photo could not be uploaded. Please inform the office.',
          });
        } else {
          setMsg({ type: 'success', text: 'Expense saved.' });
        }
        resetForm();
      }
      load();
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Could not save expense.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="screen">
      {money && (
        <div className={`wallet ${money.balance < 0 ? 'owed' : ''}`}>
          <p className="wallet-label">{money.balance < 0 ? 'Office has to pay you' : 'Money with you'}</p>
          <p className="wallet-amount">{rs(Math.abs(money.balance))}</p>
          <dl className="wallet-grid">
            <div><dt>From last month</dt><dd>{rs(money.opening)}</dd></div>
            <div><dt>Received</dt><dd>{rs(money.received)}</dd></div>
            <div><dt>Spent</dt><dd>{rs(money.spent)}</dd></div>
            <div><dt>Returned</dt><dd>{rs(money.returned)}</dd></div>
          </dl>
        </div>
      )}

      <div className="card">
        <h2>{editingId ? 'Edit Expense' : 'Add Expense'}</h2>

        <label className="field-label">Category</label>
        <select className="text-input" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <label className="field-label">Amount (₹)</label>
        <input
          className="text-input"
          type="number"
          inputMode="numeric"
          placeholder="e.g. 250"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />

        <label className="field-label">Note</label>
        <input
          className="text-input"
          placeholder="What was it for?"
          value={purpose}
          onChange={(e) => setPurpose(e.target.value)}
        />

        {!editingId &&
          (photo ? (
            <div className="photo-preview">
              <img src={`data:image/jpeg;base64,${photo}`} alt="Receipt" />
              <button className="btn ghost small" onClick={() => setPhoto(null)}>
                Remove photo
              </button>
            </div>
          ) : (
            <button className="btn ghost full" onClick={takePhoto}>
              📷 Add receipt photo (optional)
            </button>
          ))}

        <div className={editingId ? 'punch-grid submit-gap' : ''}>
          {editingId && (
            <button className="btn ghost" onClick={resetForm} disabled={submitting}>
              Cancel
            </button>
          )}
          <button
            className={editingId ? 'btn primary' : 'btn primary full submit-gap'}
            onClick={submit}
            disabled={submitting}
          >
            {submitting ? 'Saving…' : editingId ? 'Save Changes' : 'Submit Expense'}
          </button>
        </div>

        {msg && <div className={`alert ${msg.type === 'error' ? 'error' : 'success'}`}>{msg.text}</div>}
      </div>

      <div className="card">
        <h2>My Expenses</h2>
        {listStatus === 'loading' ? (
          <p className="hint tight">Loading…</p>
        ) : listStatus === 'error' ? (
          <div className="alert error">
            Could not load.{' '}
            <button className="linklike" onClick={load}>
              Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <p className="hint tight">No expenses logged yet.</p>
        ) : (
          <div className="expense-list">
            {items.map((e) => {
              const { editable } = e;
              const onBalance = e.type !== 'given'; // salary and old entries don't touch the balance
              return (
                <button
                  key={e.id}
                  className={`expense-row ${editable ? 'editable' : ''} ${editingId === e.id ? 'selected' : ''}`}
                  onClick={() => startEdit(e)}
                  disabled={!editable}
                >
                  <div className="expense-main">
                    <span className="expense-cat">
                      {e.category}
                      {e.hasPhoto && <span className="clip"> 📎</span>}
                    </span>
                    {e.purpose ? <span className="expense-note">{e.purpose}</span> : null}
                  </div>
                  <div className="expense-right">
                    <span className={`expense-amt ${e.credit ? 'credit' : ''}`}>
                      {onBalance && (e.credit ? '+' : '-')}
                      {rs(e.amount)}
                    </span>
                    {(e.type === 'spent' || e.type === 'given') && (
                      <span className={`expense-status ${e.status === 'settled' ? 'settled' : 'pending'}`}>
                        {e.status === 'settled' ? (e.type === 'spent' ? 'Checked' : 'Settled') : 'Pending'}
                        {editable && <span className="edit-hint"> ✏️</span>}
                      </span>
                    )}
                    <span className="expense-date">{fmtDate(e.date)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
