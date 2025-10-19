#!/usr/bin/env node

/**
 * Simple Event Worker
 * Processes events from Redis streams and sends FCM notifications
 */

import { createClient } from 'redis';

// Simple type definitions
interface QueuedEvent {
  id: string;
  event_id: string;
  type: string;
  data: any;
  status: string;
  timestamp: number;
  retry_count: number;
  error?: string;
  fcm_token?: string;
}

const MAX_RETRIES = 3;
const RETRY_DELAYS = [1000, 4000, 10000]; // 1s, 4s, 10s

class EventWorker {
  private redis: any;
  private consumerGroup = 'event-processors';
  private streamName = 'orders-stream';
  private isRunning = false;

  async start() {
    console.log('Starting event worker...');
    
    try {
      this.redis = createClient({
        url: process.env.REDIS_URL || 'redis://localhost:6379'
      });
      
      this.redis.on('error', (err: any) => {
        console.error('Redis Client Error:', err);
      });
      
      await this.redis.connect();
      
      // Create consumer group if it doesn't exist
      try {
        await this.redis.xGroupCreate(
          this.streamName,
          this.consumerGroup,
          '0',
          { MKSTREAM: true }
        );
        console.log('Consumer group created successfully');
      } catch (error: any) {
        if (!error.message.includes('BUSYGROUP')) {
          console.error('Failed to create consumer group:', error);
          throw error;
        }
        console.log('Consumer group already exists');
      }
      
      this.isRunning = true;
      this.processEvents();
      
    } catch (error) {
      console.error('Failed to start worker:', error);
      process.exit(1);
    }
  }

  async stop() {
    console.log('Stopping event worker...');
    this.isRunning = false;
    if (this.redis) {
      await this.redis.disconnect();
    }
  }

  private async processEvents() {
    while (this.isRunning) {
      try {
        const messages = await this.redis.xReadGroup(
          this.consumerGroup,
          'worker-1',
          {
            key: this.streamName,
            id: '>',
            COUNT: 1
          },
          { BLOCK: 1000 }
        );

        if (messages && messages.length > 0) {
          for (const stream of messages) {
            for (const message of stream.messages) {
              await this.processEvent(message);
            }
          }
        }
      } catch (error) {
        console.error('Error processing events:', error);
        await this.sleep(5000); // Wait 5s before retrying
      }
    }
  }

  private async processEvent(message: any) {
    const eventId = message.id;
    const eventData = message.message;
    
    console.log(`Processing event: ${eventData.event_id}`);
    
    try {
      // Update status to processing
      await this.updateEventStatus(eventId, 'processing');
      
      // Get FCM token for user
      const fcmToken = await this.getFCMToken(eventData.userId);
      
      let success = false;
      
      if (fcmToken) {
        // Send to specific device
        success = await this.sendFCMNotification(eventData, fcmToken);
      } else {
        // Fallback to topic
        success = await this.sendFCMToTopic(eventData);
      }
      
      if (success) {
        await this.updateEventStatus(eventId, 'sent');
        console.log(`Event sent successfully: ${eventData.event_id}`);
      } else {
        await this.handleRetry(eventId, eventData);
      }
      
      // Acknowledge the message
      await this.redis.xAck(this.streamName, this.consumerGroup, eventId);
      
    } catch (error) {
      console.error(`Error processing event ${eventData.event_id}:`, error);
      await this.handleRetry(eventId, eventData);
    }
  }

  private async getFCMToken(userId: string): Promise<string | null> {
    try {
      return await this.redis.get(`fcm:token:${userId}`);
    } catch (error) {
      console.error('Failed to get FCM token:', error);
      return null;
    }
  }

  private async sendFCMNotification(eventData: any, fcmToken: string): Promise<boolean> {
    const isDryRun = process.env.FCM_DRY_RUN === 'true';
    
    if (isDryRun) {
      console.log(`[DRY RUN] Would send FCM notification:`, {
        title: 'New Order',
        body: `Order ${eventData.order_id} placed by ${eventData.userId}`,
        token: fcmToken
      });
      return true;
    }
    
    // In a real implementation, you would use Firebase Admin SDK here
    console.log(`[FCM] Sending notification to token ${fcmToken}: Order ${eventData.order_id} placed by ${eventData.userId}`);
    return true; // Simulate success
  }

  private async sendFCMToTopic(eventData: any): Promise<boolean> {
    const isDryRun = process.env.FCM_DRY_RUN === 'true';
    
    if (isDryRun) {
      console.log(`[DRY RUN] Would send FCM notification to topic 'orders':`, {
        title: 'New Order',
        body: `Order ${eventData.order_id} placed by ${eventData.userId}`,
        topic: 'orders'
      });
      return true;
    }
    
    // In a real implementation, you would use Firebase Admin SDK here
    console.log(`[FCM] Sending notification to topic 'orders': Order ${eventData.order_id} placed by ${eventData.userId}`);
    return true; // Simulate success
  }

  private async handleRetry(eventId: string, eventData: any) {
    const retryCount = parseInt(eventData.retry_count) + 1;
    
    if (retryCount > MAX_RETRIES) {
      console.log(`Max retries exceeded for event: ${eventData.event_id}`);
      
      // Move to DLQ
      await this.moveToDLQ(eventId, eventData, retryCount);
      
      await this.updateEventStatus(eventId, 'failed');
      await this.redis.xAck(this.streamName, this.consumerGroup, eventId);
    } else {
      console.log(`Retrying event ${eventData.event_id} (attempt ${retryCount})`);
      
      // Update retry count and status
      await this.redis.xAdd(this.streamName, '*', {
        ...eventData,
        retry_count: retryCount.toString(),
        status: 'queued'
      });
      
      // Acknowledge the original message
      await this.redis.xAck(this.streamName, this.consumerGroup, eventId);
      
      // Wait before retry
      const delay = RETRY_DELAYS[Math.min(retryCount - 1, RETRY_DELAYS.length - 1)];
      await this.sleep(delay);
    }
  }

  private async moveToDLQ(eventId: string, eventData: any, retryCount: number) {
    try {
      await this.redis.xAdd('orders-dlq', '*', {
        id: eventId,
        event_id: eventData.event_id,
        type: eventData.type,
        data: eventData.data,
        status: 'failed',
        timestamp: eventData.timestamp,
        retry_count: retryCount.toString(),
        error: 'Max retries exceeded',
        fcm_token: eventData.fcm_token || ''
      });
      console.log(`Event moved to DLQ: ${eventData.event_id}`);
    } catch (error) {
      console.error('Failed to move event to DLQ:', error);
    }
  }

  private async updateEventStatus(eventId: string, status: string) {
    // In a real implementation, you'd update the event in the stream
    // For now, we'll just log the status change
    console.log(`Event ${eventId} status: ${status}`);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

// Handle graceful shutdown
const worker = new EventWorker();

process.on('SIGINT', async () => {
  console.log('Received SIGINT, shutting down gracefully...');
  await worker.stop();
  process.exit(0);
});

process.on('SIGTERM', async () => {
  console.log('Received SIGTERM, shutting down gracefully...');
  await worker.stop();
  process.exit(0);
});

// Start the worker
worker.start().catch(error => {
  console.error('Failed to start worker:', error);
  process.exit(1);
});
