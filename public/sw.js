// Força a atualização imediata do Service Worker
self.addEventListener('install', function(event) {
    self.skipWaiting();
});

self.addEventListener('activate', function(event) {
    event.waitUntil(clients.claim());
});

// Listener para receber a notificação via Web Push
self.addEventListener('push', function(event) {
    if (!event.data) return;
    const data = event.data.json();

    if (data.action === 'clear_all') {
        event.waitUntil(
            self.registration.getNotifications().then(notifications => {
                notifications.forEach(n => n.close());
            })
        );
        return;
    }

    const tag = data.tag || data.notificationId || undefined;

    event.waitUntil((async () => {
        if (data.notificationId) {
            try {
                const res = await fetch(`/api/notifications/${encodeURIComponent(data.notificationId)}/unread`, {
                    credentials: 'include'
                });
                if (res.ok) {
                    const { unread } = await res.json();
                    if (!unread) {
                        const existing = await self.registration.getNotifications(tag ? { tag } : undefined);
                        existing.forEach(n => n.close());
                        return;
                    }
                }
            } catch {}
        }

        const options = {
            body: data.body,
            icon: data.icon || '/images/icon.ico',
            badge: '/images/icon.ico',
            image: data.image,
            tag,
            vibrate: [200, 100, 200, 100, 200, 100, 200],
            data: {
                url: data.url || '/',
                notificationId: data.notificationId || null
            }
        };

        await self.registration.showNotification(data.title, options);
    })());
});

// Quando o usuário clicar na notificação, marca como lida e abre/foca a aba
self.addEventListener('notificationclick', function(event) {
    event.notification.close();
    const { url = '/', notificationId = null } = event.notification.data || {};

    event.waitUntil((async () => {
        if (notificationId) {
            fetch(`/api/notifications/${encodeURIComponent(notificationId)}/read`, {
                method: 'PUT',
                credentials: 'include'
            }).catch(() => {});
        }

        const windowClients = await clients.matchAll({ type: 'window' });
        for (const client of windowClients) {
            if (client.url.includes(url) && 'focus' in client) {
                return client.focus();
            }
        }
        if (clients.openWindow) {
            return clients.openWindow(url);
        }
    })());
});