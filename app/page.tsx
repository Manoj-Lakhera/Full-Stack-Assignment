import Link from 'next/link';

export default function Home() {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="text-center">
          <h1 className="text-4xl font-bold text-gray-900 mb-8">
            Event Queue Push System
          </h1>
          <p className="text-xl text-gray-600 mb-12">
            Webhook processing pipeline with Redis and Firebase Cloud Messaging
          </p>
          
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
            <div className="bg-white rounded-lg shadow-lg p-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">Admin Dashboard</h2>
              <p className="text-gray-600 mb-6">
                Monitor events, view metrics, and replay failed events
              </p>
              <Link
                href="/admin/events"
                className="inline-block bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors"
              >
                Open Dashboard
              </Link>
            </div>
            
            <div className="bg-white rounded-lg shadow-lg p-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">API Endpoints</h2>
              <div className="text-left text-gray-600 space-y-2">
                <div><strong>POST</strong> /api/webhook/order.created</div>
                <div><strong>GET</strong> /api/health</div>
                <div><strong>GET</strong> /api/metrics</div>
              </div>
            </div>
          </div>
          
          <div className="mt-12 bg-white rounded-lg shadow-lg p-8">
            <h2 className="text-2xl font-bold text-gray-900 mb-4">System Flow</h2>
            <div className="text-left max-w-4xl mx-auto">
              <pre className="text-sm text-gray-600 whitespace-pre-wrap">
{`Webhook → HMAC Verification → Rate Limiting → Idempotency Check → Redis Queue
                                                                    ↓
Worker ← Redis Stream ← Consumer Group ← Event Processing ← FCM Token Lookup
   ↓
FCM Notification → Success/Failure → Retry Logic → DLQ (if max retries)`}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
