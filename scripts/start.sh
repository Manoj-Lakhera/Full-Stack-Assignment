#!/bin/bash

# Event Queue Push System - Startup Script

echo "🚀 Starting Event Queue Push System"
echo "=================================="

# Check if Redis is running
echo "📡 Checking Redis connection..."
if ! redis-cli ping > /dev/null 2>&1; then
    echo "❌ Redis is not running. Please start Redis first:"
    echo "   redis-server"
    echo ""
    echo "Or use Docker:"
    echo "   docker run -d -p 6379:6379 redis:7-alpine"
    exit 1
fi

echo "✅ Redis is running"

# Check if .env.local exists
if [ ! -f ".env.local" ]; then
    echo "⚠️  .env.local not found. Creating from template..."
    cp env.example .env.local
    echo "📝 Please edit .env.local with your configuration"
    echo ""
fi

# Install dependencies if node_modules doesn't exist
if [ ! -d "node_modules" ]; then
    echo "📦 Installing dependencies..."
    npm install
fi

# Setup test data
echo "🔧 Setting up test data..."
npm run setup:test-data

echo ""
echo "🎯 Starting services..."
echo ""

# Start the application in background
echo "🌐 Starting Next.js app on http://localhost:3000"
npm run dev &
APP_PID=$!

# Wait a moment for the app to start
sleep 3

# Start the worker
echo "⚙️  Starting worker process..."
npm run worker &
WORKER_PID=$!

echo ""
echo "✅ System is running!"
echo ""
echo "📊 Dashboard: http://localhost:3000/admin/events"
echo "🔍 Health: http://localhost:3000/api/health"
echo "📈 Metrics: http://localhost:3000/api/metrics"
echo ""
echo "🧪 Test with: ./examples/curl-examples.sh"
echo ""
echo "Press Ctrl+C to stop all services"

# Function to cleanup on exit
cleanup() {
    echo ""
    echo "🛑 Stopping services..."
    kill $APP_PID $WORKER_PID 2>/dev/null
    exit 0
}

# Trap Ctrl+C
trap cleanup INT

# Wait for processes
wait
