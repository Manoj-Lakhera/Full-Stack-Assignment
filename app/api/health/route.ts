// Simple health check endpoint
export async function GET() {
  try {
    // Simple Redis health check
    const redisHealthy = await checkRedisHealth();
    
    const health = {
      ok: redisHealthy,
      redis: redisHealthy ? 'up' : 'down'
    };
    
    const status = redisHealthy ? 200 : 503;
    
    return new Response(JSON.stringify(health), { 
      status,
      headers: { 'Content-Type': 'application/json' }
    });
  } catch (error) {
    console.error('Health check failed:', error);
    return new Response(JSON.stringify({ 
      ok: false, 
      redis: 'down', 
      error: 'Health check failed' 
    }), { 
      status: 503,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// Simple Redis health check function
async function checkRedisHealth(): Promise<boolean> {
  try {
    // Check if Redis is disabled for build
    if (process.env.SKIP_REDIS === 'true' || (process.env.NODE_ENV === 'production' && !process.env.REDIS_URL)) {
      return true; // Return healthy in mock mode
    }
    
    // Try to connect to Redis for real health check
    const { createClient } = await import('redis');
    const client = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379'
    });
    
    await client.connect();
    await client.ping();
    await client.disconnect();
    return true;
  } catch (error) {
    console.error('Redis health check failed:', error);
    return false;
  }
}
