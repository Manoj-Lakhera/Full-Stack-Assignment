#!/bin/bash

# Event Queue Push System - cURL Examples
# Make sure to replace WEBHOOK_SECRET with your actual secret

BASE_URL="http://localhost:3000"
WEBHOOK_SECRET="your_webhook_secret_here"

echo "=== Event Queue Push System - cURL Examples ==="
echo ""

# Function to generate HMAC signature
generate_signature() {
    local body="$1"
    echo -n "$body" | openssl dgst -sha256 -hmac "$WEBHOOK_SECRET" -binary | xxd -p
}

# Function to get current timestamp
get_timestamp() {
    date +%s
}

echo "1. Health Check"
echo "GET $BASE_URL/api/health"
curl -X GET "$BASE_URL/api/health"
echo -e "\n"

echo "2. Metrics"
echo "GET $BASE_URL/api/metrics"
curl -X GET "$BASE_URL/api/metrics"
echo -e "\n"

echo "3. Valid Webhook Request"
BODY='{"event_id":"evt_12345","type":"order.created","data":{"order_id":"ord_987","userId":"user_42","amount":1599}}'
SIGNATURE=$(generate_signature "$BODY")
TIMESTAMP=$(get_timestamp)

echo "POST $BASE_URL/api/webhook/order.created"
echo "Body: $BODY"
echo "Signature: $SIGNATURE"
echo "Timestamp: $TIMESTAMP"

curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $SIGNATURE" \
  -H "X-Timestamp: $TIMESTAMP" \
  -d "$BODY"
echo -e "\n"

echo "4. Duplicate Webhook (should be deduped)"
BODY_DUP='{"event_id":"evt_12345","type":"order.created","data":{"order_id":"ord_987","userId":"user_42","amount":1599}}'
SIGNATURE_DUP=$(generate_signature "$BODY_DUP")
TIMESTAMP_DUP=$(get_timestamp)

echo "POST $BASE_URL/api/webhook/order.created (duplicate)"
curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $SIGNATURE_DUP" \
  -H "X-Timestamp: $TIMESTAMP_DUP" \
  -d "$BODY_DUP"
echo -e "\n"

echo "5. Invalid Signature (should fail)"
echo "POST $BASE_URL/api/webhook/order.created (invalid signature)"
curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: invalid_signature" \
  -H "X-Timestamp: $TIMESTAMP" \
  -d "$BODY"
echo -e "\n"

echo "6. Old Timestamp (should fail)"
echo "POST $BASE_URL/api/webhook/order.created (old timestamp)"
curl -X POST "$BASE_URL/api/webhook/order.created" \
  -H "Content-Type: application/json" \
  -H "X-Signature: $SIGNATURE" \
  -H "X-Timestamp: 1234567890" \
  -d "$BODY"
echo -e "\n"

echo "7. Admin Events"
echo "GET $BASE_URL/api/admin/events"
curl -X GET "$BASE_URL/api/admin/events"
echo -e "\n"

echo "8. Rate Limiting Test (run multiple times quickly)"
echo "POST $BASE_URL/api/webhook/order.created (rate limit test)"
for i in {1..12}; do
  BODY_RL='{"event_id":"evt_rate_'$i'","type":"order.created","data":{"order_id":"ord_rate_'$i'","userId":"user_rate_'$i'","amount":1000}}'
  SIGNATURE_RL=$(generate_signature "$BODY_RL")
  TIMESTAMP_RL=$(get_timestamp)
  
  echo "Request $i:"
  curl -X POST "$BASE_URL/api/webhook/order.created" \
    -H "Content-Type: application/json" \
    -H "X-Signature: $SIGNATURE_RL" \
    -H "X-Timestamp: $TIMESTAMP_RL" \
    -d "$BODY_RL" \
    -w "Status: %{http_code}, Time: %{time_total}s\n"
  echo ""
done

echo "=== Test Complete ==="
echo "Check the admin dashboard at $BASE_URL/admin/events to see the events"
