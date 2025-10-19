import { createClient } from 'redis';
import { QueuedEvent } from '@/types';

let client: any = null;

// Check if we're in build mode or Redis is disabled
const isBuildMode = process.env.NODE_ENV === 'production' && !process.env.REDIS_URL;
const skipRedis = process.env.SKIP_REDIS === 'true' || isBuildMode;

export const connectRedis = async () => {
  if (skipRedis) {
    // Return a mock client for build time
    return {
      isOpen: true,
      xAdd: async () => 'mock-id',
      xRange: async () => [],
      xRevRange: async () => [],
      xLen: async () => 0,
      get: async () => null,
      set: async () => 'OK',
      setEx: async () => 'OK',
      incr: async () => 1,
      expire: async () => 1,
      exists: async () => 0,
      ping: async () => 'PONG',
      disconnect: async () => {}
    };
  }

  if (!client) {
    client = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379'
    });
    
    client.on('error', (err: any) => {
      console.error('Redis Client Error:', err);
    });
  }
  
  if (!client.isOpen) {
    try {
      await client.connect();
    } catch (error) {
      console.error('Failed to connect to Redis:', error);
      throw error;
    }
  }
  return client;
};

export const disconnectRedis = async () => {
  if (client && client.isOpen) {
    await client.disconnect();
  }
};

export const enqueueEvent = async (event: QueuedEvent) => {
  try {
    const redis = await connectRedis();
    
    // Add to Redis Stream
    await redis.xAdd('orders-stream', '*', {
      id: event.id,
      event_id: event.event_id,
      type: event.type,
      data: JSON.stringify(event.data),
      status: event.status,
      timestamp: event.timestamp.toString(),
      retry_count: event.retry_count.toString(),
      error: event.error || '',
      fcm_token: event.fcm_token || ''
    });
  } catch (error) {
    console.error('Failed to enqueue event:', error);
    throw error;
  }
};

export const getEventById = async (eventId: string): Promise<QueuedEvent | null> => {
  const redis = await connectRedis();
  
  // Search in the stream for the specific event
  const messages = await redis.xRange('orders-stream', '-', '+');
  
  for (const message of messages) {
    if (message.message.event_id === eventId) {
      return {
        id: message.id,
        event_id: message.message.event_id,
        type: message.message.type,
        data: JSON.parse(message.message.data),
        status: message.message.status as keyof import('@/types').EventStatus,
        timestamp: parseInt(message.message.timestamp),
        retry_count: parseInt(message.message.retry_count),
        error: message.message.error || undefined,
        fcm_token: message.message.fcm_token || undefined
      };
    }
  }
  
  return null;
};

export const getRecentEvents = async (limit: number = 20): Promise<QueuedEvent[]> => {
  const redis = await connectRedis();
  
  const messages = await redis.xRevRange('orders-stream', '+', '-', { COUNT: limit });
  
  return messages.map((message: any) => ({
    id: message.id,
    event_id: message.message.event_id,
    type: message.message.type,
    data: JSON.parse(message.message.data),
    status: message.message.status as keyof import('@/types').EventStatus,
    timestamp: parseInt(message.message.timestamp),
    retry_count: parseInt(message.message.retry_count),
    error: message.message.error || undefined,
    fcm_token: message.message.fcm_token || undefined
  }));
};

export const moveToDLQ = async (event: QueuedEvent) => {
  const redis = await connectRedis();
  
  await redis.xAdd('orders-dlq', '*', {
    id: event.id,
    event_id: event.event_id,
    type: event.type,
    data: JSON.stringify(event.data),
    status: 'failed',
    timestamp: event.timestamp.toString(),
    retry_count: event.retry_count.toString(),
    error: event.error || 'Max retries exceeded',
    fcm_token: event.fcm_token || ''
  });
};

export const getFCMToken = async (userId: string): Promise<string | null> => {
  const redis = await connectRedis();
  return await redis.get(`fcm:token:${userId}`);
};

export const setFCMToken = async (userId: string, token: string) => {
  const redis = await connectRedis();
  await redis.set(`fcm:token:${userId}`, token);
};

export const isEventProcessed = async (eventId: string): Promise<boolean> => {
  const redis = await connectRedis();
  const key = `processed:${eventId}`;
  const exists = await redis.exists(key);
  
  if (!exists) {
    // Set with 24h expiration
    await redis.setEx(key, 86400, '1');
    return false;
  }
  
  return true;
};

export const getMetrics = async () => {
  const redis = await connectRedis();
  
  const received = await redis.xLen('orders-stream');
  const dlq = await redis.xLen('orders-dlq');
  
  // Get counts from stream messages
  const messages = await redis.xRange('orders-stream', '-', '+');
  let sent = 0;
  let failed = 0;
  let deduped = 0;
  
  for (const message of messages) {
    if (message.message.status === 'sent') sent++;
    else if (message.message.status === 'failed') failed++;
    else if (message.message.status === 'queued' && message.message.retry_count === '0') deduped++;
  }
  
  return {
    received,
    deduped,
    sent,
    failed,
    dlq
  };
};

export const checkRedisHealth = async (): Promise<boolean> => {
  try {
    const redis = await connectRedis();
    await redis.ping();
    return true;
  } catch (error) {
    console.error('Redis health check failed:', error);
    return false;
  }
};
