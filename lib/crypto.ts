import crypto from 'crypto';

export const verifyHMACSignature = (signature: string, body: string, secret: string): boolean => {
  try {
    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(body, 'utf8')
      .digest('hex');
    
    return crypto.timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(expectedSignature, 'hex')
    );
  } catch (error) {
    console.error('HMAC verification error:', error);
    return false;
  }
};

export const validateTimestamp = (timestamp: string): boolean => {
  try {
    const eventTime = parseInt(timestamp) * 1000; // Convert to milliseconds
    const currentTime = Date.now();
    const timeDiff = currentTime - eventTime;
    
    // Reject if older than 5 minutes (300,000 ms)
    return timeDiff <= 300000;
  } catch (error) {
    console.error('Timestamp validation error:', error);
    return false;
  }
};
