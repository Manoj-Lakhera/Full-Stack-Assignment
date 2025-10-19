import admin from 'firebase-admin';
import { QueuedEvent } from '@/types';

let app: admin.app.App | null = null;

export const initializeFirebase = () => {
  if (app) return app;
  
  try {
    app = admin.initializeApp({
      credential: admin.credential.cert({
        projectId: process.env.FIREBASE_PROJECT_ID,
        privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
        clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
      }),
    });
    
    console.log('Firebase Admin initialized successfully');
    return app;
  } catch (error) {
    console.error('Failed to initialize Firebase Admin:', error);
    throw error;
  }
};

export const sendFCMNotification = async (event: QueuedEvent, fcmToken: string): Promise<boolean> => {
  const isDryRun = process.env.FCM_DRY_RUN === 'true';
  
  if (isDryRun) {
    console.log(`[DRY RUN] Would send FCM notification:`, {
      title: 'New Order',
      body: `Order ${event.data.order_id} placed by ${event.data.userId}`,
      token: fcmToken
    });
    return true;
  }
  
  try {
    const app = initializeFirebase();
    
    const message = {
      notification: {
        title: 'New Order',
        body: `Order ${event.data.order_id} placed by ${event.data.userId}`,
      },
      token: fcmToken,
      data: {
        order_id: event.data.order_id,
        user_id: event.data.userId,
        event_id: event.event_id,
      },
    };
    
    const response = await admin.messaging().send(message);
    console.log('Successfully sent FCM notification:', response);
    return true;
  } catch (error) {
    console.error('Failed to send FCM notification:', error);
    return false;
  }
};

export const sendFCMToTopic = async (event: QueuedEvent): Promise<boolean> => {
  const isDryRun = process.env.FCM_DRY_RUN === 'true';
  
  if (isDryRun) {
    console.log(`[DRY RUN] Would send FCM notification to topic 'orders':`, {
      title: 'New Order',
      body: `Order ${event.data.order_id} placed by ${event.data.userId}`,
      topic: 'orders'
    });
    return true;
  }
  
  try {
    const app = initializeFirebase();
    
    const message = {
      notification: {
        title: 'New Order',
        body: `Order ${event.data.order_id} placed by ${event.data.userId}`,
      },
      topic: 'orders',
      data: {
        order_id: event.data.order_id,
        user_id: event.data.userId,
        event_id: event.event_id,
      },
    };
    
    const response = await admin.messaging().send(message);
    console.log('Successfully sent FCM notification to topic:', response);
    return true;
  } catch (error) {
    console.error('Failed to send FCM notification to topic:', error);
    return false;
  }
};
