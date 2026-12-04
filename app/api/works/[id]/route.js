
import { NextResponse } from 'next/server';
import { db } from '../../../../db';
import { works } from '../../../../db/schema';
import { eq } from 'drizzle-orm';
import { getCaller } from '../../../lib/access';

export async function PUT(request, { params }) {
  try {
    const caller = await getCaller();
    if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await params;
    const body = await request.json();
    const { status, userId, clientName, clientPhone, clientAddress, instructions } = body;

    // Staff may only move a job assigned to them to active / completed (on punch in / out).
    if (!caller.isAdmin) {
      const [work] = await db.select().from(works).where(eq(works.id, parseInt(id)));
      if (!work) return NextResponse.json({ error: 'Work not found' }, { status: 404 });
      const assigned = work.userId === caller.userId
        || (Array.isArray(work.userIds) && work.userIds.includes(caller.userId));
      if (!assigned) {
        return NextResponse.json({ error: 'This job is not assigned to you.' }, { status: 403 });
      }
      if (status !== 'active' && status !== 'completed') {
        return NextResponse.json({ error: 'You can only mark your job as active or completed.' }, { status: 403 });
      }
      const [updated] = await db.update(works).set({ status }).where(eq(works.id, work.id)).returning();
      return NextResponse.json(updated);
    }

    const updateData = {};
    if (status) updateData.status = status;
    if (userId !== undefined) updateData.userId = userId;
    if (body.userIds !== undefined) updateData.userIds = body.userIds; // Handle multi-user update (Clerk/office staff)
    if (body.employeeIds !== undefined) updateData.employeeIds = body.employeeIds; // Field-staff assignment (mobile app)
    if (clientName) updateData.clientName = clientName;
    if (clientPhone) updateData.clientPhone = clientPhone;
    if (clientAddress) updateData.clientAddress = clientAddress;
    if (instructions) updateData.instructions = instructions;

    const updated = await db.update(works)
      .set(updateData)
      .where(eq(works.id, parseInt(id)))
      .returning();

    if (updated.length === 0) {
      return NextResponse.json({ error: 'Work not found' }, { status: 404 });
    }

    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error('Error updating work:', error);
    return NextResponse.json({ error: 'Failed to update work' }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
    try {
        const caller = await getCaller();
        if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        // Admin and super-admin (before, only the 'admin' role passed, so super-admins could not delete).
        if (!caller.isAdmin) {
             return NextResponse.json({ error: 'Forbidden. Only admins can delete work.' }, { status: 403 });
        }

        const { id } = await params;
        await db.delete(works).where(eq(works.id, parseInt(id)));
        return NextResponse.json({ message: 'Deleted successfully' });
    } catch (error) {
        console.error('Error deleting work:', error);
        return NextResponse.json({ error: 'Failed to delete work' }, { status: 500 });
    }
}
