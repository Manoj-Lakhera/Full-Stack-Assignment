import { NextResponse } from 'next/server';
import { getRecentEvents } from '@/lib/redis';

export async function GET() {
  try {
    const events = await getRecentEvents(20);
    return NextResponse.json(events, { status: 200 });
  } catch (error) {
    console.error('Failed to fetch events:', error);
    return NextResponse.json(
      { error: 'Failed to fetch events' },
      { status: 500 }
    );
  }
}
