import { db } from '../../../db';
import { expenses, employees } from '../../../db/schema';
import { NextResponse } from 'next/server';
import { desc, eq, sql } from 'drizzle-orm';
import { syncSalarySlip } from '../../lib/salaryFromExpense';
import { entryCategory, hasStatus, isEntryType, isLedgerType, todayInIndia } from '../../lib/ledger';

// Only a "given to employee, category=Advance" entry is an actual salary
// advance that should merge into employees.advanceBalance. Everything else --
// reimbursement-style categories (Conveyance/Fuel/Food/Salary/Tools/Other -- a Salary entry is
// salary already paid out, so it is recorded but never added to the advance), and every
// staff credit/debit entry (app/lib/ledger.js) -- must never touch the salary deduction balance.
const affectsAdvanceBalance = (exp) => exp.type === 'given' && exp.category === 'Advance';

export async function GET() {
  try {
    const data = await db.select().from(expenses).orderBy(desc(expenses.date), desc(expenses.createdAt));
    return NextResponse.json(data);
  } catch (error) {
    console.error('Error fetching expenses:', error);
    return NextResponse.json({ error: 'Failed to fetch expenses' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { employeeId, employeeName, type, category, clientName, amount, date, purpose } = await request.json();

    if (!employeeName || !amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      return NextResponse.json({ error: 'Employee and a valid amount are required' }, { status: 400 });
    }

    const roundedAmount = Math.round(Number(amount));
    const entryType = type || 'given';
    if (!isEntryType(entryType)) {
      return NextResponse.json({ error: 'Unknown kind of entry.' }, { status: 400 });
    }
    // A credit/debit entry changes somebody's balance, so it must be tied to a real employee.
    if (isLedgerType(entryType) && !employeeId) {
      return NextResponse.json({ error: 'Choose the staff member from the list.' }, { status: 400 });
    }

    const [inserted] = await db.insert(expenses).values({
      employeeId: employeeId || null,
      employeeName,
      type: entryType,
      category: entryCategory(entryType, category),
      clientName: entryType === 'collected' ? (clientName || '') : null,
      amount: roundedAmount,
      date: date || todayInIndia(),
      purpose: purpose || '',
      status: hasStatus(entryType) ? 'pending' : 'settled',
    }).returning();

    // Salary-advance money given now, to be recovered later -- adds straight
    // onto the running advance balance via an atomic DB-side increment (not a
    // client-supplied snapshot), so it can't clobber concurrent updates.
    if (employeeId && affectsAdvanceBalance(inserted)) {
      await db.update(employees)
        .set({ advanceBalance: sql`COALESCE(${employees.advanceBalance}, 0) + ${roundedAmount}` })
        .where(eq(employees.id, employeeId));
    }

    // "Given" + "Salary" = salary paid → auto-create its salary slip.
    let salarySlip = null;
    try {
      salarySlip = await syncSalarySlip(inserted);
    } catch (e) {
      console.error('Auto salary slip failed:', e);
      salarySlip = 'failed';
    }

    return NextResponse.json({ ...inserted, salarySlip });
  } catch (error) {
    console.error('Error creating expense:', error);
    return NextResponse.json({ error: 'Failed to create expense' }, { status: 500 });
  }
}
