import { createClient } from 'redis';
import { getFCMToken, moveToDLQ } from './lib/redis';
import { sendFCMNotification, sendFCMToTopic } from './lib/firebase';
import { QueuedEvent } from './types';

// Type declarations for Node.js globals
declare const process: {
  env: { [key: string]: string | undefined };
  on(event: string, listener: (...args: any[]) => void): void;
  exit(code?: number): never;
};

const MAX_RETRIES = 3;
const RETRY_DELAYS = [1000, 4000, 10000]; // 1s, 4s, 10s

class EventWorker {
  private redis: any;
  private consumerGroup = 'event-processors';
  private streamName = 'orders-stream';
  private isRunning = false;

  async start() {
    console.log('Starting event worker...');
    this.redis = createClient({
      url: process.env.REDIS_URL || 'redis://localhost:6379'
    });
    
    this.redis.on('error', (err: Error) => {
      console.error('Redis Client Error:', err);
    });
    
    await this.redis.connect();
    
    try {
      // Create consumer group if it doesn't exist
      await this.redis.xGroupCreate(
        this.streamName,
        this.consumerGroup,
        '0',
        { MKSTREAM: true }
      );
    } catch (error: any) {
      if (!error.message.includes('BUSYGROUP')) {
        console.error('Failed to create consumer group:', error);
        throw error;
      }
    }
    
    this.isRunning = true;
    this.processEvents();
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
      const fcmToken = await getFCMToken(eventData.userId);
      
      let success = false;
      
      if (fcmToken) {
        // Send to specific device
        success = await sendFCMNotification({
          id: eventId,
          event_id: eventData.event_id,
          type: eventData.type,
          data: JSON.parse(eventData.data),
          status: 'processing',
          timestamp: parseInt(eventData.timestamp),
          retry_count: parseInt(eventData.retry_count),
          fcm_token: fcmToken
        }, fcmToken);
      } else {
        // Fallback to topic
        success = await sendFCMToTopic({
          id: eventId,
          event_id: eventData.event_id,
          type: eventData.type,
          data: JSON.parse(eventData.data),
          status: 'processing',
          timestamp: parseInt(eventData.timestamp),
          retry_count: parseInt(eventData.retry_count)
        });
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

  private async handleRetry(eventId: string, eventData: any) {
    const retryCount = parseInt(eventData.retry_count) + 1;
    
    if (retryCount > MAX_RETRIES) {
      console.log(`Max retries exceeded for event: ${eventData.event_id}`);
      
      // Move to DLQ
      await moveToDLQ({
        id: eventId,
        event_id: eventData.event_id,
        type: eventData.type,
        data: JSON.parse(eventData.data),
        status: 'failed',
        timestamp: parseInt(eventData.timestamp),
        retry_count: retryCount,
        error: 'Max retries exceeded'
      });
      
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
