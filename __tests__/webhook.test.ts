import { NextRequest } from 'next/server';
import { POST } from '@/app/api/webhook/order.created/route';
import { verifyHMACSignature } from '@/lib/crypto';

// Mock the crypto module
jest.mock('@/lib/crypto', () => ({
  verifyHMACSignature: jest.fn(),
  validateTimestamp: jest.fn(),
}));

// Mock Redis
jest.mock('@/lib/redis', () => ({
  checkRateLimit: jest.fn(),
  isEventProcessed: jest.fn(),
  enqueueEvent: jest.fn(),
}));

const mockVerifyHMACSignature = verifyHMACSignature as jest.MockedFunction<typeof verifyHMACSignature>;

describe('Webhook API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.WEBHOOK_SECRET = 'test-secret';
  });

  it('should process valid webhook request', async () => {
    const { checkRateLimit, isEventProcessed, enqueueEvent } = require('@/lib/redis');
    const { validateTimestamp } = require('@/lib/crypto');
    
    checkRateLimit.mockResolvedValue(true);
    isEventProcessed.mockResolvedValue(false);
    enqueueEvent.mockResolvedValue(undefined);
    mockVerifyHMACSignature.mockReturnValue(true);
    validateTimestamp.mockReturnValue(true);

    const payload = {
      event_id: 'evt_123',
      type: 'order.created',
      data: { order_id: 'ord_456', userId: 'user_789', amount: 1000 }
    };

    const request = new NextRequest('http://localhost:3000/api/webhook/order.created', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: {
        'X-Signature': 'valid-signature',
        'X-Timestamp': Math.floor(Date.now() / 1000).toString(),
        'Content-Type': 'application/json',
      },
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.message).toBe('Event queued successfully');
    expect(enqueueEvent).toHaveBeenCalled();
  });

  it('should reject request with invalid signature', async () => {
    const { checkRateLimit } = require('@/lib/redis');
    const { validateTimestamp } = require('@/lib/crypto');
    
    checkRateLimit.mockResolvedValue(true);
    mockVerifyHMACSignature.mockReturnValue(false);
    validateTimestamp.mockReturnValue(true);

    const payload = { event_id: 'evt_123', type: 'order.created', data: {} };

    const request = new NextRequest('http://localhost:3000/api/webhook/order.created', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: {
        'X-Signature': 'invalid-signature',
        'X-Timestamp': Math.floor(Date.now() / 1000).toString(),
        'Content-Type': 'application/json',
      },
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(401);
    expect(data.error).toBe('Invalid signature');
  });

  it('should reject request with old timestamp', async () => {
    const { checkRateLimit } = require('@/lib/redis');
    
    checkRateLimit.mockResolvedValue(true);
    mockVerifyHMACSignature.mockReturnValue(true);
    const { validateTimestamp } = require('@/lib/crypto');
    validateTimestamp.mockReturnValue(false);

    const payload = { event_id: 'evt_123', type: 'order.created', data: {} };

    const request = new NextRequest('http://localhost:3000/api/webhook/order.created', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: {
        'X-Signature': 'valid-signature',
        'X-Timestamp': '1234567890', // Very old timestamp
        'Content-Type': 'application/json',
      },
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(400);
    expect(data.error).toBe('Request too old');
  });

  it('should handle duplicate events', async () => {
    const { checkRateLimit, isEventProcessed } = require('@/lib/redis');
    const { validateTimestamp } = require('@/lib/crypto');
    
    checkRateLimit.mockResolvedValue(true);
    isEventProcessed.mockResolvedValue(true); // Event already processed
    mockVerifyHMACSignature.mockReturnValue(true);
    validateTimestamp.mockReturnValue(true);

    const payload = { event_id: 'evt_123', type: 'order.created', data: {} };

    const request = new NextRequest('http://localhost:3000/api/webhook/order.created', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: {
        'X-Signature': 'valid-signature',
        'X-Timestamp': Math.floor(Date.now() / 1000).toString(),
        'Content-Type': 'application/json',
      },
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(200);
    expect(data.message).toBe('Event already processed');
  });

  it('should handle rate limiting', async () => {
    const { checkRateLimit } = require('@/lib/redis');
    
    checkRateLimit.mockResolvedValue(false); // Rate limited

    const payload = { event_id: 'evt_123', type: 'order.created', data: {} };

    const request = new NextRequest('http://localhost:3000/api/webhook/order.created', {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: {
        'X-Signature': 'valid-signature',
        'X-Timestamp': Math.floor(Date.now() / 1000).toString(),
        'Content-Type': 'application/json',
      },
    });

    const response = await POST(request);
    const data = await response.json();

    expect(response.status).toBe(429);
    expect(data.error).toBe('Rate limit exceeded');
  });
});
