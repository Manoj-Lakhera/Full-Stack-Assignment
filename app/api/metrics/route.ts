import { NextResponse } from 'next/server';

export async function GET() {
  try {
    // Return mock metrics if Redis is not available
    const metrics = {
      received: 0,
      deduped: 0,
      sent: 0,
      failed: 0,
      dlq: 0
    };
    
    return NextResponse.json(metrics, { status: 200 });
  } catch (error) {
    console.error('Metrics retrieval failed:', error);
    return NextResponse.json(
      { error: 'Failed to retrieve metrics' },
      { status: 500 }
    );
  }
}
