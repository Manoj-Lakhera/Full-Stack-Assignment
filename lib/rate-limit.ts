import { NextRequest } from 'next/server';
import { connectRedis } from './redis';

const RATE_LIMIT_WINDOW = 10; // seconds
const RATE_LIMIT_MAX_REQUESTS = 10;

export const checkRateLimit = async (request: NextRequest): Promise<boolean> => {
  const clientIP = request.ip || 
    request.headers.get('x-forwarded-for') || 
    request.headers.get('x-real-ip') || 
    'unknown';
  
  try {
    const redis = await connectRedis();
    const key = `rate_limit:${clientIP}`;
    
    const current = await redis.incr(key);
    
    if (current === 1) {
      await redis.expire(key, RATE_LIMIT_WINDOW);
    }
    
    return current <= RATE_LIMIT_MAX_REQUESTS;
  } catch (error) {
    console.error('Rate limit check failed:', error);
    // Allow request if rate limiting fails
    return true;
  }
};
