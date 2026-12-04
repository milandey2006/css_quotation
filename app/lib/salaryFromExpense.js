import { db } from '../../db';
import { salarySlips, employees } from '../../db/schema';
import { eq, sql } from 'drizzle-orm';

// An admin expense of type "given" + category "Salary" is salary paid to an
// employee, so it automatically gets a matching salary slip on the Salary page.
//
// The slip remembers which expense it came from in earnings.expenseId (the slip
// screens only read named earnings keys, so this extra key never shows up), so
// editing the expense updates the slip and deleting the expense removes it —
// no extra DB column needed.

export const isSalaryExpense = (e) => !!e && e.type === 'given' && e.category === 'Salary';

// "2026-12-05" → "December 2026" (same format the manual slip form uses).
function monthYearOf(date) {
  const d = new Date(`${date || new Date().toISOString().split('T')[0]}T00:00:00`);
  return d.toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

function daysInMonthOf(date) {
  const d = new Date(`${date || new Date().toISOString().split('T')[0]}T00:00:00`);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

async function findSlipFor(expenseId) {
  const [slip] = await db
    .select()
    .from(salarySlips)
    .where(sql`${salarySlips.earnings}->>'expenseId' = ${String(expenseId)}`);
  return slip || null;
}

async function slipValues(expense) {
  let emp = null;
  if (expense.employeeId) {
    [emp] = await db.select().from(employees).where(eq(employees.id, Number(expense.employeeId)));
  }
  const amount = Math.round(Number(expense.amount) || 0);
  const days = daysInMonthOf(expense.date);
  return {
    employeeName: expense.employeeName,
    employeeId: emp ? emp.employeeCode || String(emp.id) : expense.employeeId ? String(expense.employeeId) : '',
    designation: emp?.designation || '',
    monthYear: monthYearOf(expense.date),
    panNo: emp?.panNo || '',
    aadhaarNo: emp?.aadhaarNo || '',
    uanNo: emp?.uanNo || '',
    workDays: days,
    paidDays: days,
    holidays: 0,
    basicSalary: amount,
    advanceSalary: 0,
    earnings: { basic: amount, hra: 0, conveyance: 0, special: 0, bonus: 0, expenseId: expense.id },
    deductions: { epf: 0, pt: 0, advance: 0, leaveDeduction: 0, tds: 0 },
    totalEarnings: amount,
    totalDeductions: 0,
    netPayable: amount,
  };
}

// Call after an expense is created or updated. Creates / updates / removes the
// linked slip so it always matches the expense. Returns 'created' | 'updated' |
// 'removed' | null.
export async function syncSalarySlip(expense) {
  const existing = await findSlipFor(expense.id);

  if (!isSalaryExpense(expense)) {
    if (existing) {
      await db.delete(salarySlips).where(eq(salarySlips.id, existing.id));
      return 'removed';
    }
    return null;
  }

  const values = await slipValues(expense);
  if (existing) {
    // Keep any extra earnings/deductions the admin typed into the slip by hand;
    // only the expense-driven fields are refreshed.
    const extraEarnings = Object.entries(existing.earnings || {})
      .filter(([k]) => !['basic', 'expenseId'].includes(k))
      .reduce((sum, [, v]) => sum + (Number(v) || 0), 0);
    const totalDeductions = Number(existing.totalDeductions) || 0;
    const totalEarnings = values.totalEarnings + extraEarnings;
    await db
      .update(salarySlips)
      .set({
        employeeName: values.employeeName,
        employeeId: values.employeeId,
        monthYear: values.monthYear,
        basicSalary: values.basicSalary,
        earnings: { ...existing.earnings, basic: values.earnings.basic, expenseId: expense.id },
        totalEarnings,
        netPayable: totalEarnings - totalDeductions,
      })
      .where(eq(salarySlips.id, existing.id));
    return 'updated';
  }

  await db.insert(salarySlips).values(values);
  return 'created';
}

export async function removeSalarySlipFor(expenseId) {
  const existing = await findSlipFor(expenseId);
  if (existing) await db.delete(salarySlips).where(eq(salarySlips.id, existing.id));
}
