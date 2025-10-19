#!/usr/bin/env node

/**
 * Setup script for test data
 * Sets up FCM tokens for testing the worker
 */

const { createClient } = require('redis');

async function setupTestData() {
  const client = createClient({
    url: process.env.REDIS_URL || 'redis://localhost:6379'
  });

  try {
    await client.connect();
    console.log('Connected to Redis');

    // Set up test FCM tokens
    const testTokens = [
      { userId: 'user_42', token: 'test_fcm_token_user_42' },
      { userId: 'user_789', token: 'test_fcm_token_user_789' },
      { userId: 'user_123', token: 'test_fcm_token_user_123' },
    ];

    for (const { userId, token } of testTokens) {
      await client.set(`fcm:token:${userId}`, token);
      console.log(`Set FCM token for ${userId}: ${token}`);
    }

    console.log('\nTest data setup complete!');
    console.log('You can now test webhooks with these user IDs:');
    testTokens.forEach(({ userId }) => console.log(`- ${userId}`));

  } catch (error) {
    console.error('Error setting up test data:', error);
    process.exit(1);
  } finally {
    await client.disconnect();
  }
}

setupTestData();
