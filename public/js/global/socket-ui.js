/**
 * Sistema Unificado de UI Socket
 * Gerencia a atualização visual de elementos baseados em eventos de socket
 * (Status de usuários, notificações etc)
 */

const SocketUI = (() => {
    let socket = null;
    let isInitialized = false;

    function init(appSocket) {
        if (isInitialized) return;
        socket = appSocket;
        if (!socket) return;
        isInitialized = true;

        // Listener para mudança de status de usuários
        socket.on('userStatusChanged', (data) => {
            updateUserStatus(data.userId, data.status);
        });

        // Listener para resposta em lote de status
        socket.on('userStatusResponse', (statusMap) => {
            for (const [publicid, status] of Object.entries(statusMap)) {
                updateUserStatus(publicid, status);
            }
        });



        console.log('[SocketUI] Sistema unificado inicializado');
        
        // Se houver elementos de status na página ao carregar, solicita os status
        // Adiciona handler para solicitar os status sempre que conectar/reconectar
        if (typeof SocketConnector !== 'undefined') {
            SocketConnector.onReconnect(requestInitialStatus);
        } else {
            requestInitialStatus();
        }
    }

    /**
     * Procura todos os elementos que precisam de status e solicita ao servidor
     */
    function requestInitialStatus() {
        const statusElements = document.querySelectorAll('[data-user-id]');
        const ids = new Set();
        statusElements.forEach(el => {
            const id = el.getAttribute('data-user-id');
            if (id && id !== 'null' && id !== 'undefined') ids.add(id);
        });

        if (ids.size > 0 && socket && socket.connected) {
            socket.emit('requestUserStatus', { userIds: Array.from(ids) });
        }
    }

    /**
     * Atualiza visualmente um elemento de status de usuário
     */
    function updateUserStatus(publicid, status) {
        const elements = document.querySelectorAll(`[data-user-id="${publicid}"]`);
        const colors = { online: 'var(--status-online)', ausente: 'var(--status-ausente)', offline: 'var(--status-offline)' };
        const labels = { online: 'Online', ausente: 'Ausente', offline: 'Offline' };

        elements.forEach(el => {
            const dot = el.querySelector('.status-dot') || (el.classList.contains('status-dot') ? el : null);
            if (dot) {
                dot.style.background = colors[status] || colors.offline;
                dot.classList.remove('online', 'ausente', 'offline');
                dot.classList.add(status);
            }

            const text = el.querySelector('.status-text');
            if (text) text.textContent = labels[status] || labels.offline;
        });
    }

    return {
        init,
        requestInitialStatus,
        updateUserStatus
    };
})();

// Inicialização automática se o script for carregado após o socket
document.addEventListener('DOMContentLoaded', () => {
    if (window.appSocket) {
        SocketUI.init(window.appSocket);
    }
});
