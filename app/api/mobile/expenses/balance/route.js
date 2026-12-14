import { NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { db } from '../../../../../db';
import { expenses } from '../../../../../db/schema';
import { authenticateDevice } from '../../_lib/auth';
import { balanceOf, monthReport, todayInIndia } from '../../../../lib/ledger';

// The employee's own expense money: what is with them now, and this month's in and out.
export async function GET(request) {
  try {
    const employee = await authenticateDevice(request);
    if (!employee) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const rows = await db.select().from(expenses).where(eq(expenses.employeeId, employee.id));
    const { people: [me] } = monthReport(rows, todayInIndia().slice(0, 7), [{ id: employee.id, name: employee.name }]);
    return NextResponse.json({
      balance: balanceOf(rows),
      opening: me.opening,
      received: me.float + me.collected,
      spent: me.spent,
      returned: me.returned,
    });
  } catch (error) {
    console.error('Error fetching mobile balance:', error);
    return NextResponse.json({ error: 'Failed to fetch your balance' }, { status: 500 });
  }
}
