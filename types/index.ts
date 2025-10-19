export interface WebhookPayload {
  event_id: string;
  type: string;
  data: {
    order_id: string;
    userId: string;
    amount: number;
  };
}

export interface WebhookHeaders {
  'X-Signature': string;
  'X-Timestamp': string;
}

export interface EventStatus {
  queued: 'queued';
  processing: 'processing';
  sent: 'sent';
  failed: 'failed';
}

export interface QueuedEvent {
  id: string;
  event_id: string;
  type: string;
  data: any;
  status: keyof EventStatus;
  timestamp: number;
  retry_count: number;
  error?: string;
  fcm_token?: string;
}

export interface Metrics {
  received: number;
  deduped: number;
  sent: number;
  failed: number;
  dlq: number;
}

export interface HealthStatus {
  ok: boolean;
  redis: 'up' | 'down';
}
