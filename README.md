# Event Queue Push System

A webhook processing pipeline that accepts third-party webhooks, queues jobs in Redis, and sends Firebase Cloud Messaging (FCM) notifications. Includes a Next.js dashboard for monitoring and replaying events.

## System Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Third-party   │───▶│   Webhook API    │───▶│   Redis Queue   │
│   Webhook       │    │   (Next.js)      │    │   (Streams)     │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                │                        │
                                ▼                        ▼
                       ┌──────────────────┐    ┌─────────────────┐
                       │  Admin Dashboard │    │   Worker        │
                       │  (Monitoring)    │    │   (FCM Sender)  │
                       └──────────────────┘    └─────────────────┘
                                                        │
                                                        ▼
                                               ┌─────────────────┐
                                               │   Firebase      │
                                               │   Cloud         │
                                               │   Messaging     │
                                               └─────────────────┘
```

## Features

- **Webhook Ingestion**: HMAC-SHA256 signature verification, timestamp validation, rate limiting
- **Idempotency**: Duplicate event detection with 24h TTL
- **Redis Queue**: Stream-based event processing with consumer groups
- **FCM Notifications**: Firebase Cloud Messaging with device tokens and topic fallback
- **Retry Logic**: Exponential backoff with dead letter queue (DLQ)
- **Admin Dashboard**: Event monitoring, metrics, and replay functionality
- **Health Monitoring**: Health checks and metrics endpoints

## Quick Start

### Prerequisites

- Node.js 18+
- Redis server
- Firebase project with FCM enabled

### Installation

1. **Clone and install dependencies:**
   ```bash
   git clone <repository-url>
   cd event-queue-push
   npm install
   ```

2. **Set up environment variables:**
   ```bash
   cp env.example .env.local
   ```
   
   Configure the following variables in `.env.local`:
   ```env
   # Webhook Configuration
   WEBHOOK_SECRET=your_webhook_secret_here
   
   # Redis Configuration
   REDIS_URL=redis://localhost:6379
   
   # Firebase Configuration
   FIREBASE_PROJECT_ID=your_project_id
   FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYOUR_PRIVATE_KEY_HERE\n-----END PRIVATE KEY-----\n"
   FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@your_project_id.iam.gserviceaccount.com
   
   # FCM Configuration
   FCM_DRY_RUN=false
   ```

3. **Start Redis server:**
   ```bash
   redis-server
   ```

4. **Start the application:**
   ```bash
   # Option 1: Start everything at once
   npm run start:all
   
   # Option 2: Start manually
   # Terminal 1: Start Next.js app
   npm run dev
   
   # Terminal 2: Start worker
   npm run worker
   ```

5. **Access the dashboard:**
   - Main app: http://localhost:3000
   - Admin dashboard: http://localhost:3000/admin/events

## API Endpoints

### Webhook Endpoint

**POST** `/api/webhook/order.created`

Accepts webhook events with HMAC signature verification.

**Headers:**
- `X-Signature`: HMAC-SHA256 signature of the request body
- `X-Timestamp`: Unix timestamp (must be within 5 minutes)

**Request Body:**
```json
{
  "event_id": "evt_12345",
  "type": "order.created",
  "data": {
    "order_id": "ord_987",
    "userId": "user_42",
    "amount": 1599
  }
}
```

**Response:**
```json
{
  "message": "Event queued successfully",
  "event_id": "evt_12345",
  "processing_time_ms": 45
}
```

### Health & Metrics

**GET** `/api/health`
```json
{
  "ok": true,
  "redis": "up"
}
```

**GET** `/api/metrics`
```json
{
  "received": 150,
  "deduped": 5,
  "sent": 140,
  "failed": 3,
  "dlq": 2
}
```

## Testing

### Run Tests
```bash
npm test
```

### Test Coverage
- HMAC signature verification
- Timestamp validation
- Idempotency handling
- Rate limiting
- Webhook processing flow

### Manual Testing with cURL

1. **Generate HMAC signature:**
   ```bash
   # Replace with your actual secret
   SECRET="your_webhook_secret_here"
   BODY='{"event_id":"evt_123","type":"order.created","data":{"order_id":"ord_456","userId":"user_789","amount":1000}}'
   SIGNATURE=$(echo -n "$BODY" | openssl dgst -sha256 -hmac "$SECRET" -binary | xxd -p)
   TIMESTAMP=$(date +%s)
   ```

2. **Send webhook:**
   ```bash
   curl -X POST http://localhost:3000/api/webhook/order.created \
     -H "Content-Type: application/json" \
     -H "X-Signature: $SIGNATURE" \
     -H "X-Timestamp: $TIMESTAMP" \
     -d "$BODY"
   ```

3. **Test duplicate event (should be deduped):**
   ```bash
   # Run the same curl command again
   ```

## Worker Configuration

The worker processes events from Redis streams with the following features:

- **Consumer Groups**: Ensures each event is processed only once
- **FCM Token Lookup**: Maps `userId` to device token via Redis key `fcm:token:<userId>`
- **Retry Logic**: Exponential backoff (1s → 4s → 10s)
- **Dead Letter Queue**: Failed events after 3 retries
- **Topic Fallback**: Sends to `orders` topic if no device token found

### Worker Commands

```bash
# Start worker
npm run worker

# Start with dry run (logs instead of sending FCM)
FCM_DRY_RUN=true npm run worker
```

## Admin Dashboard

Access the dashboard at `/admin/events` to:

- **View Events**: Last 20 events with status and timestamps
- **Search**: Filter by event ID, order ID, or user ID
- **Replay**: Retry failed events
- **Metrics**: Real-time counters for received, sent, failed events
- **Health**: System status monitoring

## Security Features

- **HMAC Verification**: Raw body signature validation
- **Timestamp Validation**: Reject requests older than 5 minutes
- **Rate Limiting**: 10 requests per 10 seconds per IP
- **Idempotency**: 24-hour duplicate detection
- **Input Validation**: JSON payload validation

## Monitoring & Observability

- **Health Checks**: `/api/health` endpoint
- **Metrics**: `/api/metrics` endpoint with counters
- **Logging**: Structured logging for all operations
- **Dashboard**: Real-time event monitoring
- **Retry Tracking**: Retry count and error messages

## Development

### Project Structure
```
├── app/
│   ├── api/                 # API routes
│   │   ├── webhook/         # Webhook endpoints
│   │   ├── health/          # Health checks
│   │   ├── metrics/         # Metrics
│   │   └── admin/           # Admin API
│   ├── admin/               # Admin dashboard
│   └── globals.css          # Styles
├── lib/                     # Utilities
│   ├── redis.ts            # Redis operations
│   ├── firebase.ts         # FCM integration
│   ├── crypto.ts           # HMAC verification
│   └── rate-limit.ts       # Rate limiting
├── types/                   # TypeScript types
├── __tests__/              # Test files
├── worker.ts               # Background worker
└── README.md
```

### Environment Variables

| Variable | Description | Required |
|----------|-------------|----------|
| `WEBHOOK_SECRET` | Secret for HMAC verification | Yes |
| `REDIS_URL` | Redis connection string | Yes |
| `FIREBASE_PROJECT_ID` | Firebase project ID | Yes |
| `FIREBASE_PRIVATE_KEY` | Firebase private key | Yes |
| `FIREBASE_CLIENT_EMAIL` | Firebase client email | Yes |
| `FCM_DRY_RUN` | Enable dry run mode | No |

## Troubleshooting

### Common Issues

1. **Redis Connection Failed**
   - Ensure Redis server is running
   - Check `REDIS_URL` configuration

2. **Firebase Authentication Failed**
   - Verify Firebase credentials
   - Check `FIREBASE_PRIVATE_KEY` format (escape newlines)

3. **Webhook Signature Invalid**
   - Ensure `WEBHOOK_SECRET` matches sender
   - Use raw request body for HMAC calculation

4. **Worker Not Processing Events**
   - Check Redis connection
   - Verify consumer group creation
   - Check worker logs for errors

### Debug Mode

Enable debug logging:
```bash
DEBUG=* npm run dev
DEBUG=* npm run worker
```

## License

MIT License - see LICENSE file for details.
