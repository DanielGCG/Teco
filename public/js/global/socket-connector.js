/**
 * Socket.IO Connection Manager
 * Gerencia conexão Socket.IO com reconexão automática
 */

const SocketConnector = (() => {
    let socket = null;
    const reconnectHandlers = [];

    function init() {
        if (socket) return socket;

        socket = io({
            reconnection: true,
            reconnectionAttempts: Infinity,
            reconnectionDelay: 1000,
            reconnectionDelayMax: 5000,
            timeout: 20000
        });

        socket.on('connect', () => {
            reconnectHandlers.forEach(handler => handler());
        });

        socket.on('reconnect_error', (err) => console.error('[Socket] Erro de reconexão:', err));

        return socket;
    }

    function onReconnect(handler) {
        if (typeof handler !== 'function') return;
        reconnectHandlers.push(handler);
        if (socket?.connected) handler();
    }

    return { init, onReconnect };
})();

if (typeof window !== 'undefined') {
    window.SocketConnector = SocketConnector;
}
