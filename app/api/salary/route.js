import { NextResponse } from 'next/server';
import { db } from '../../../db';
import { salarySlips, employees } from '../../../db/schema';
import { desc, eq, sql } from 'drizzle-orm';

// Slip employeeId holds the employee code ("CSS00000012") or, for employees
// without a code, the numeric id as text. Returns the numeric employees.id.
async function resolveEmployeeId(ref) {
  const key = String(ref).trim();
  if (!key) return null;
  const [byCode] = await db.select({ id: employees.id }).from(employees).where(eq(employees.employeeCode, key));
  if (byCode) return byCode.id;
  if (/^\d+$/.test(key)) {
    const [byId] = await db.select({ id: employees.id }).from(employees).where(eq(employees.id, Number(key)));
    if (byId) return byId.id;
  }
  return null;
}

export async function GET() {
  try {
    const slips = await db.select().from(salarySlips).orderBy(desc(salarySlips.createdAt));
    return NextResponse.json(slips);
  } catch (error) {
    console.error('Error fetching salary slips:', error);
    return NextResponse.json({ error: 'Failed to fetch slips' }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    
    // Basic validation could go here
    
    const newSlip = await db.insert(salarySlips).values({
        ...body,
        // Ensure numbers are numbers
        advanceSalary: Number(body.advanceSalary || 0),
        basicSalary: Number(body.basicSalary || 0),
        totalEarnings: Number(body.totalEarnings || 0),
        totalDeductions: Number(body.totalDeductions || 0),
        netPayable: Number(body.netPayable || 0),
        workDays: Number(body.workDays || 0),
        holidays: Number(body.holidays || 0),
        paidDays: Number(body.paidDays || 0),
    }).returning();

    // Update employee's running advance balance:
    // Closing = Opening + NewAdvanceGiven - DeductedThisMonth
    //
    // The slip form sends the employee CODE (e.g. "CSS00000012") as employeeId,
    // not the numeric DB id. Number("CSS...") is NaN, which used to make this
    // update throw AFTER the slip was already saved -- so the page said "Failed
    // to save" while the slip existed, and the advance balance never moved.
    // Resolve the code (or a plain numeric id) to the real employee row, and
    // never report a saved slip as failed.
    let advanceUpdated = null;
    if (body.employeeId) {
        try {
            const empId = await resolveEmployeeId(body.employeeId);
            if (empId) {
                const opening = Number(body.openingAdvanceBalance || 0);
                const given   = Number(body.newAdvanceGiven || 0);
                const deducted = Number(body.deductions?.advance || 0);
                const newBalance = Math.max(0, opening + given - deducted);

                await db.update(employees)
                    .set({ advanceBalance: newBalance })
                    .where(eq(employees.id, empId));
                advanceUpdated = true;
            } else {
                advanceUpdated = false;
            }
        } catch (e) {
            console.error('Slip saved, but advance balance update failed:', e);
            advanceUpdated = false;
        }
    }

    return NextResponse.json({ ...newSlip[0], advanceUpdated }, { status: 201 });
  } catch (error) {
    console.error('Error creating salary slip:', error);
    return NextResponse.json({ error: 'Failed to create slip' }, { status: 500 });
  }
}
