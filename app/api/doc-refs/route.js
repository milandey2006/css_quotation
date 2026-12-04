import { NextResponse } from 'next/server';
import { db } from '../../../db';
import { quotations, proformas, estimates } from '../../../db/schema';
import { and, desc, ilike, isNull, or, sql } from 'drizzle-orm';

export const dynamic = 'force-dynamic';

const LIMIT_PER_TYPE = 6;

// Search existing documents by number or client name, for the Receipt form's
// "Quotation / Reference No." dropdown. Admin-only (middleware default for /api).
// Returns [{ type, id, no, clientName, clientAddress, total, paid, date }].
export async function GET(request) {
  try {
    const q = (new URL(request.url).searchParams.get('q') || '').trim().slice(0, 60);
    if (!q) return NextResponse.json([]);
    // Escape LIKE wildcards so "%" or "_" typed by the user match literally.
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

    const docCols = (t) => ({
      id: t.id,
      no: t.quotationNo,
      clientName: t.clientName,
      company: sql`${t.data}->'receiver'->>'company'`,
      address: sql`${t.data}->'receiver'->>'address'`,
      total: t.totalAmount,
      date: t.date,
    });

    const [quotes, proformaRows, estimateRows] = await Promise.all([
      db.select(docCols(quotations)).from(quotations)
        .where(and(isNull(quotations.deletedAt), or(ilike(quotations.quotationNo, like), ilike(quotations.clientName, like))))
        .orderBy(desc(quotations.createdAt)).limit(LIMIT_PER_TYPE),
      db.select(docCols(proformas)).from(proformas)
        .where(or(ilike(proformas.quotationNo, like), ilike(proformas.clientName, like)))
        .orderBy(desc(proformas.createdAt)).limit(LIMIT_PER_TYPE),
      db.select({
        id: estimates.id, no: estimates.billNo, billTo: estimates.clientName,
        total: estimates.totalAmount, paid: estimates.paidAmount, date: estimates.billDate,
      }).from(estimates)
        .where(or(ilike(estimates.billNo, like), ilike(estimates.clientName, like)))
        .orderBy(desc(estimates.createdAt)).limit(LIMIT_PER_TYPE),
    ]);

    // Quotations / proformas: the client_name column is the same name the quotation list
    // shows (receiver name, else company); the address lives in data.receiver.
    const fromDoc = (type) => (r) => ({
      type, id: r.id, no: r.no,
      clientName: (r.clientName || r.company || '').trim(),
      clientAddress: (r.address || '').trim(),
      total: Number(r.total) || 0, paid: null, date: r.date,
    });
    // Estimates keep the whole "Bill To" text: name on the first line, address below.
    const fromEstimate = (r) => {
      const lines = String(r.billTo || '').split('\n');
      return {
        type: 'Estimate', id: r.id, no: r.no,
        clientName: (lines[0] || '').trim(),
        clientAddress: lines.slice(1).join('\n').trim(),
        total: Number(r.total) || 0, paid: Number(r.paid) || 0, date: r.date,
      };
    };

    return NextResponse.json([
      ...quotes.map(fromDoc('Quotation')),
      ...estimateRows.map(fromEstimate),
      ...proformaRows.map(fromDoc('Proforma')),
    ]);
  } catch (error) {
    console.error('Error searching documents:', error);
    return NextResponse.json({ error: 'Search failed' }, { status: 500 });
  }
}
