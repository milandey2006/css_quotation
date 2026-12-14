import { NextResponse } from 'next/server';
import { put } from '@vercel/blob';
import { desc, sql } from 'drizzle-orm';
import { db } from '../../../db';
import { quotations } from '../../../db/schema';

// Advertisement page image of a quotation. Admin only (middleware default for /api).

const MAX_BYTES = 4 * 1024 * 1024; // Vercel refuses request bodies over 4.5 MB

// The image used last, so it is uploaded once and simply ticked on later quotations.
export async function GET() {
  try {
    const image = sql`${quotations.data}->>'adImage'`;
    const [row] = await db
      .select({ image })
      .from(quotations)
      .where(sql`coalesce(${image}, '') <> ''`)
      .orderBy(desc(quotations.id))
      .limit(1);
    return NextResponse.json({ image: row?.image || null });
  } catch (error) {
    console.error('Error finding last advertisement image:', error);
    return NextResponse.json({ error: 'Failed to find the last image' }, { status: 500 });
  }
}

// Body: the JPEG itself (the form has already resized it).
export async function POST(request) {
  try {
    if (request.headers.get('content-type') !== 'image/jpeg') {
      return NextResponse.json({ error: 'Please choose an image.' }, { status: 415 });
    }
    const body = Buffer.from(await request.arrayBuffer());
    if (!body.length || body.length > MAX_BYTES) {
      return NextResponse.json({ error: 'The image is too large.' }, { status: 413 });
    }
    // Old images are never deleted: quotations already sent still show them.
    const blob = await put(`quotation-ad-${Date.now()}.jpg`, body, { access: 'public', contentType: 'image/jpeg' });
    return NextResponse.json({ image: blob.url });
  } catch (error) {
    console.error('Advertisement image upload failed:', error);
    return NextResponse.json({ error: 'Image storage is not available.' }, { status: 503 });
  }
}
