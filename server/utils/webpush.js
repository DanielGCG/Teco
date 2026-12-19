const webpush = require('web-push');

const publicVapidKey = process.env.VAPID_PUBLIC_KEY;
const privateVapidKey = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT;
const isPushConfigured = Boolean(publicVapidKey && privateVapidKey && subject);

if (isPushConfigured) {
    webpush.setVapidDetails(subject, publicVapidKey, privateVapidKey);
}

async function sendPushToSubscriptions(subscriptions, payload, { ttl = 21600, topic = null } = {}) {
    if (!isPushConfigured || !Array.isArray(subscriptions) || subscriptions.length === 0) return;
    const payloadStr = typeof payload === 'string' ? payload : JSON.stringify(payload);
    const options = { TTL: ttl, ...(topic ? { topic } : {}) };

    for (const sub of subscriptions) {
        try {
            await webpush.sendNotification({
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth }
            }, payloadStr, options);
        } catch (err) {
            if (err.statusCode === 410 || err.statusCode === 404) {
                await sub.destroy();
            }
        }
    }
}

module.exports = { isPushConfigured, publicVapidKey, sendPushToSubscriptions };
