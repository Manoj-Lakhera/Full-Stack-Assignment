import { NextRequest, NextResponse } from 'next/server';
import { verifyHMACSignature, validateTimestamp } from '@/lib/crypto';
import { checkRateLimit } from '@/lib/rate-limit';
import { isEventProcessed, enqueueEvent } from '@/lib/redis';
import { WebhookPayload, QueuedEvent } from '@/types';

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  
  try {
    // Rate limiting
    const isAllowed = await checkRateLimit(request);
    if (!isAllowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded' },
        { status: 429 }
      );
    }
    
    // Get raw body for HMAC verification
    const rawBody = await request.text();
    
    // Verify headers
    const signature = request.headers.get('X-Signature');
    const timestamp = request.headers.get('X-Timestamp');
    
    if (!signature || !timestamp) {
      return NextResponse.json(
        { error: 'Missing required headers' },
        { status: 400 }
      );
    }
    
    // Verify HMAC signature
    const webhookSecret = process.env.WEBHOOK_SECRET;
    if (!webhookSecret) {
      console.error('WEBHOOK_SECRET not configured');
      return NextResponse.json(
        { error: 'Server configuration error' },
        { status: 500 }
      );
    }
    
    if (!verifyHMACSignature(signature, rawBody, webhookSecret)) {
      return NextResponse.json(
        { error: 'Invalid signature' },
        { status: 401 }
      );
    }
    
    // Validate timestamp
    if (!validateTimestamp(timestamp)) {
      return NextResponse.json(
        { error: 'Request too old' },
        { status: 400 }
      );
    }
    
    // Parse payload
    let payload: WebhookPayload;
    try {
      payload = JSON.parse(rawBody);
    } catch (error) {
      return NextResponse.json(
        { error: 'Invalid JSON payload' },
        { status: 400 }
      );
    }
    
    // Check idempotency (skip if Redis is not available)
    let isDuplicate = false;
    try {
      isDuplicate = await isEventProcessed(payload.event_id);
    } catch (error) {
      console.warn('Redis not available for idempotency check:', error);
    }
    
    if (isDuplicate) {
      console.log(`Duplicate event ignored: ${payload.event_id}`);
      return NextResponse.json(
        { message: 'Event already processed', event_id: payload.event_id },
        { status: 200 }
      );
    }
    
    // Create queued event
    const queuedEvent: QueuedEvent = {
      id: `evt_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      event_id: payload.event_id,
      type: payload.type,
      data: payload.data,
      status: 'queued',
      timestamp: Date.now(),
      retry_count: 0
    };
    
    // Enqueue to Redis (skip if Redis is not available)
    try {
      await enqueueEvent(queuedEvent);
    } catch (error) {
      console.warn('Redis not available for event queuing:', error);
      return NextResponse.json(
        { error: 'Event processing temporarily unavailable' },
        { status: 503 }
      );
    }
    
    const processingTime = Date.now() - startTime;
    console.log(`Event queued: ${payload.event_id} (${processingTime}ms)`);
    
    // Ensure response is under 300ms
    if (processingTime > 300) {
      console.warn(`Slow webhook processing: ${processingTime}ms`);
    }
    
    return NextResponse.json(
      { 
        message: 'Event queued successfully', 
        event_id: payload.event_id,
        processing_time_ms: processingTime
      },
      { status: 200 }
    );
    
  } catch (error) {
    console.error('Webhook processing error:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
