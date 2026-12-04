
import { NextResponse } from 'next/server';
import { db } from '../../../db';
import { punches } from '../../../db/schema';
import { desc } from 'drizzle-orm';
import { getCaller } from '../../lib/access';

export async function POST(request) {
  try {
    const caller = await getCaller();
    if (!caller) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const { clientName, areaName, type, location, workDetails, timestamp } = body;

    // Staff can only punch for themselves, at the server's clock. Admins can record a
    // punch for anyone at a chosen time (the Attendance page's Manual Entry).
    const employeeId = caller.isAdmin ? body.employeeId : caller.name;

    if (!employeeId || !type) {
      return NextResponse.json({ error: caller.isAdmin ? 'Missing required fields' : 'Your account has no name. Ask the office to add your name.' }, { status: 400 });
    }
    if (type !== 'in' && type !== 'out') {
      return NextResponse.json({ error: 'Punch type must be in or out' }, { status: 400 });
    }

    // Guard against an invalid date string.
    let ts = new Date();
    if (timestamp && caller.isAdmin) {
      const parsed = new Date(timestamp);
      if (!isNaN(parsed.getTime())) ts = parsed;
    }

    const inserted = await db.insert(punches).values({
      employeeId,
      clientName: clientName || '',
      areaName: areaName || '',
      type,
      workDetails: workDetails || '',
      lat: String(location?.lat || ''),
      lng: String(location?.lng || ''),
      timestamp: ts,
    }).returning();

    return NextResponse.json(inserted[0]);
  } catch (error) {
    console.error('Error saving punch:', error);
    return NextResponse.json({ error: 'Failed to save punch' }, { status: 500 });
  }
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = searchParams.get('limit');
    
    let query = db.select().from(punches).orderBy(desc(punches.timestamp));
    
    if (limit) {
       query = query.limit(parseInt(limit));
    } else {
       // Default limit to prevent massive payloads on dashboard
       query = query.limit(500); 
    }

    const data = await query;
    
    // Format for frontend compatibility
    const formatted = data.map(record => ({
      ...record,
      timestamp: record.timestamp.toISOString(),
      location: record.lat && record.lng ? { lat: Number(record.lat), lng: Number(record.lng) } : null,
      // Reconstitute mapLink if needed by frontend
      mapLink: record.lat && record.lng ? `https://www.google.com/maps?q=${record.lat},${record.lng}` : '#'
    }));

    return NextResponse.json(formatted);
  } catch (error) {
    console.error('Error fetching punches:', error);
    return NextResponse.json({ error: 'Failed to fetch punches' }, { status: 500 });
  }
}
