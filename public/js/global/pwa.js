// ==========================================
// PWA Push Notifications Setup
// ==========================================

const isIos = () => /iphone|ipad|ipod/.test(navigator.userAgent.toLowerCase());
const isStandalone = () => navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
const supportsPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const urlBase64ToUint8Array = (str) => {
    const base64 = (str + '='.repeat((4 - str.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
    return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
};

let swRegistration = null;
window.isPushSubscribed = false;
window.currentPushEndpoint = null;

function setPushState(active, endpoint = null) {
    window.isPushSubscribed = active;
    window.currentPushEndpoint = active ? endpoint : null;
    document.getElementById('enablePushBtn')?.style.setProperty('display', active ? 'none' : 'inline');
    window.dispatchEvent(new CustomEvent('push-status-changed', { detail: { active, endpoint: window.currentPushEndpoint } }));
}

async function subscribeUserToPush(registration, forceSync = false) {
    try {
        let subscription = await registration.pushManager.getSubscription();

        if (!subscription) {
            const resKey = await fetch('/api/push/vapidPublicKey', { credentials: 'same-origin' });
            if (!resKey.ok) return setPushState(false);
            const { publicKey } = await resKey.json();
            subscription = await registration.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(publicKey)
            });
            forceSync = true;
        }

        if (!forceSync && sessionStorage.getItem('push_synced_endpoint') === subscription.endpoint) {
            setPushState(true, subscription.endpoint);
            return true;
        }

        const resPush = await fetch('/api/push/subscribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify(subscription)
        });

        if (resPush.ok) sessionStorage.setItem('push_synced_endpoint', subscription.endpoint);
        setPushState(resPush.ok, subscription.endpoint);
        return resPush.ok;
    } catch (error) {
        console.error('Falha ao ativar notificações push:', error);
        setPushState(false);
        return false;
    }
}

window.requestPushNotification = async function () {
    if (!supportsPush()) {
        const msg = isIos() && !isStandalone()
            ? 'Para receber notificações no iPhone, adicione o site à Tela de Início (botão Compartilhar -> Adicionar à Tela de Início).'
            : 'Seu navegador não suporta notificações Push.';
        await alert(msg);
        return false;
    }

    if (Notification.permission === 'denied') {
        await alert('As notificações estão bloqueadas neste navegador. Libere a permissão nas configurações do navegador para ativar.');
        return false;
    }

    try {
        if (!swRegistration) swRegistration = await navigator.serviceWorker.register('/sw.js');
        const permission = await Notification.requestPermission();
        if (permission !== 'granted') {
            await alert('Você negou a permissão. Para ativar depois, libere as notificações nas configurações do navegador.');
            setPushState(false);
            return false;
        }

        const ok = await subscribeUserToPush(swRegistration, true);
        await alert(ok ? 'Notificações ativadas com sucesso!' : 'Não foi possível salvar a assinatura push neste navegador.', !ok);
        return ok;
    } catch (err) {
        console.error('Erro ao solicitar permissão push:', err);
        await alert('Erro ao ativar notificações push.', true);
        return false;
    }
};

async function promptPushAfterLogin() {
    if (sessionStorage.getItem('prompt_push_on_login') !== '1') return;
    sessionStorage.removeItem('prompt_push_on_login');

    if (!supportsPush()) {
        if (isIos() && !isStandalone()) {
            await alert('Para receber notificações e poder cutucar no iPhone, adicione o site à Tela de Início (Compartilhar -> Adicionar à Tela de Início).');
        }
        return;
    }

    if (Notification.permission === 'denied') {
        await alert('As notificações push estão bloqueadas neste navegador. Libere-as nas configurações do navegador para receber avisos e poder cutucar outros usuários.');
    } else if (Notification.permission === 'default') {
        const wants = await confirm('Ative as notificações push para receber avisos e poder cutucar outros usuários. Deseja ativar agora?');
        if (wants) await window.requestPushNotification();
    }
}

window.getActivePushEndpoint = async function () {
    if (!supportsPush() || Notification.permission !== 'granted') {
        const oldEndpoint = window.currentPushEndpoint || sessionStorage.getItem('push_synced_endpoint');
        sessionStorage.removeItem('push_synced_endpoint');
        setPushState(false, null);
        if (oldEndpoint) {
            fetch('/api/push/unsubscribe', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ endpoint: oldEndpoint })
            }).catch(() => {});
        }
        return null;
    }
    try {
        if (!swRegistration) swRegistration = await navigator.serviceWorker.register('/sw.js');
        const sub = await swRegistration.pushManager.getSubscription();
        if (!sub) {
            setPushState(false, null);
            return null;
        }
        return sub.endpoint;
    } catch {
        setPushState(false, null);
        return null;
    }
};

function watchPermissionChanges() {
    if (!navigator.permissions?.query) return;
    navigator.permissions.query({ name: 'notifications' }).then((status) => {
        status.onchange = async () => {
            if (Notification.permission === 'granted' && swRegistration) {
                await subscribeUserToPush(swRegistration);
            } else {
                await window.getActivePushEndpoint();
            }
        };
    }).catch(() => {});
}

window.addEventListener('load', async () => {
    watchPermissionChanges();
    if (supportsPush()) {
        try {
            swRegistration = await navigator.serviceWorker.register('/sw.js');
            if (Notification.permission === 'granted') {
                await subscribeUserToPush(swRegistration);
                sessionStorage.removeItem('prompt_push_on_login');
                return;
            }
        } catch (err) {
            console.error('Erro ao registrar Service Worker:', err);
        }
    }

    setPushState(false);
    promptPushAfterLogin();
});
