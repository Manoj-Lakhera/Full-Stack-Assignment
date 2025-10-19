import { verifyHMACSignature, validateTimestamp } from '@/lib/crypto';

describe('Crypto utilities', () => {
  describe('verifyHMACSignature', () => {
    const secret = 'test-secret';
    const body = '{"event_id":"test","type":"order.created","data":{"order_id":"123"}}';
    
    it('should verify correct HMAC signature', () => {
      const crypto = require('crypto');
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(body, 'utf8')
        .digest('hex');
      
      const result = verifyHMACSignature(expectedSignature, body, secret);
      expect(result).toBe(true);
    });
    
    it('should reject incorrect HMAC signature', () => {
      const wrongSignature = 'wrong-signature';
      const result = verifyHMACSignature(wrongSignature, body, secret);
      expect(result).toBe(false);
    });
    
    it('should reject empty signature', () => {
      const result = verifyHMACSignature('', body, secret);
      expect(result).toBe(false);
    });
  });
  
  describe('validateTimestamp', () => {
    it('should accept recent timestamp', () => {
      const recentTimestamp = Math.floor(Date.now() / 1000).toString();
      const result = validateTimestamp(recentTimestamp);
      expect(result).toBe(true);
    });
    
    it('should reject old timestamp', () => {
      const oldTimestamp = Math.floor((Date.now() - 10 * 60 * 1000) / 1000).toString(); // 10 minutes ago
      const result = validateTimestamp(oldTimestamp);
      expect(result).toBe(false);
    });
    
    it('should reject invalid timestamp', () => {
      const result = validateTimestamp('invalid');
      expect(result).toBe(false);
    });
    
    it('should reject empty timestamp', () => {
      const result = validateTimestamp('');
      expect(result).toBe(false);
    });
  });
});
