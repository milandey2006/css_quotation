// Builds a new Proforma Invoice from a quotation: the client, the items and their
// options are copied; numbering, dates, PO details and the PI's own short terms
// start fresh. Nothing is saved until the PI is saved.

const DRAFT_KEY = (id) => `pi-from-quotation-${id}`;

// The quotation page hands over what is on screen, unsaved edits included. Only a
// fresh hand-over is used, so an old one never replaces the saved quotation.
const FRESH_MS = 60 * 1000;

export function handOverQuotation(id, data) {
  try {
    sessionStorage.setItem(DRAFT_KEY(id), JSON.stringify({ at: Date.now(), data }));
  } catch {
    // Storage full or blocked: the PI page loads the saved quotation instead.
  }
}

export async function loadQuotationForProforma(id) {
  try {
    const kept = JSON.parse(sessionStorage.getItem(DRAFT_KEY(id)) || 'null');
    if (kept && Date.now() - kept.at < FRESH_MS) return kept.data;
  } catch {
    // Fall through to the saved quotation.
  }
  const res = await fetch(`/api/quotations/${id}`);
  if (!res.ok) throw new Error('Quotation not found');
  return (await res.json()).data;
}

export function proformaFromQuotation(blank, quotation) {
  const subject = (quotation.subject || '').trim();
  return {
    ...blank,
    subject: subject ? subject.replace(/^quotation\b/i, 'Proforma Invoice') : blank.subject,
    fromQuotationNo: quotation.quotationNo || '',
    showMake: !!quotation.showMake,
    sender: { ...blank.sender, ...(quotation.sender || {}) },
    receiver: { ...blank.receiver, ...(quotation.receiver || {}) },
    items: (quotation.items || []).map((item) => ({
      id: item.id || crypto.randomUUID(),
      description: item.description || '',
      image: item.image || '',
      make: item.make || '',
      hsn: item.hsn || '',
      qty: item.qty,
      price: item.price,
      gst: item.gst,
    })),
  };
}
