import { API_BASE_URL } from '../config';
import { getToken } from './storage';

// All requests go over native HTTP (CapacitorHttp is enabled in
// capacitor.config.json), which sidesteps browser CORS — the WebView's
// fetch() calls are proxied through the OS to the Vercel backend.

export async function registerDevice(pairingCode) {
  const res = await fetch(`${API_BASE_URL}/api/mobile/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pairingCode }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Pairing failed (${res.status})`);
  }
  return res.json(); // { deviceToken, employeeId, name }
}

export async function fetchAssignedWorks() {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/works`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load jobs (${res.status})`);
  }
  return res.json(); // [{ id, clientName, clientPhone, clientAddress, instructions, status }]
}

// Who am I + which permission-gated features are enabled for this employee.
export async function fetchMe() {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error('Failed to load profile');
  return res.json(); // { id, name, receiptsAccess }
}

export async function fetchReceipts() {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/receipts`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load receipts (${res.status})`);
  }
  return res.json();
}

export async function saveReceiptRecord(receipt, id) {
  const token = await getToken();
  const res = await fetch(
    id ? `${API_BASE_URL}/api/mobile/receipts/${id}` : `${API_BASE_URL}/api/mobile/receipts`,
    {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(receipt),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to save receipt (${res.status})`);
  }
  return res.json();
}

export async function fetchExpenses() {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/expenses`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load expenses (${res.status})`);
  }
  return res.json(); // [{ id, type, category, credit, editable, amount, date, purpose, status, hasPhoto }]
}

// { balance, opening, received, spent, returned } -- the employee's own expense money.
export async function fetchBalance() {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/expenses/balance`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(`Failed to load balance (${res.status})`);
  return res.json();
}

export async function editExpense(id, { category, amount, purpose }) {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/expenses/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ category, amount, purpose }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to update expense (${res.status})`);
  }
  return res.json();
}

export async function submitExpense({ category, amount, purpose, date, photoBase64 }) {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/expenses`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ category, amount, purpose, date, photoBase64 }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to save expense (${res.status})`);
  }
  return res.json();
}

export async function fetchPunchHistory() {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/punches`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to load history (${res.status})`);
  }
  return res.json(); // [{ id, type, clientName, areaName, timestamp, workDetails }]
}

export async function submitPunch({ type, clientName, areaName, workDetails, location, workId, photoBase64 }) {
  const token = await getToken();
  const res = await fetch(`${API_BASE_URL}/api/mobile/punch`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ type, clientName, areaName, workDetails, location, workId, photoBase64 }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Punch failed (${res.status})`);
  }
  return res.json();
}
