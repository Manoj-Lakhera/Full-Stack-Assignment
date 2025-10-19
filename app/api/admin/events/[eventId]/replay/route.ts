import { NextRequest, NextResponse } from 'next/server';
import { getEventById, enqueueEvent } from '@/lib/redis';
import { QueuedEvent } from '@/types';

export async function POST(
  request: NextRequest,
  { params }: { params: { eventId: string } }
) {
  try {
    const { eventId } = params;
    
    // Get the original event
    const originalEvent = await getEventById(eventId);
    
    if (!originalEvent) {
      return NextResponse.json(
        { error: 'Event not found' },
        { status: 404 }
      );
    }
    
    // Create a new event with reset retry count
    const replayEvent: QueuedEvent = {
      id: `replay_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      event_id: originalEvent.event_id,
      type: originalEvent.type,
      data: originalEvent.data,
      status: 'queued',
      timestamp: Date.now(),
      retry_count: 0
    };
    
    // Enqueue the replayed event
    await enqueueEvent(replayEvent);
    
    console.log(`Event replayed: ${eventId}`);
    
    return NextResponse.json(
      { message: 'Event replayed successfully', event_id: eventId },
      { status: 200 }
    );
    
  } catch (error) {
    console.error('Failed to replay event:', error);
    return NextResponse.json(
      { error: 'Failed to replay event' },
      { status: 500 }
    );
  }
}
