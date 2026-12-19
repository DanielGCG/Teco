/**
 * UI Utilities - Funções compartilhadas de interface (status, formatação, debounce e notificações)
 */
if (typeof window.UIUtils === 'undefined') {
    window.UIUtils = (() => {
        const SOUNDS = {
            alert: '/sounds/alert.mp3',
            error: '/sounds/error.mp3',
            notify: '/sounds/notify.mp3',
            friend: '/sounds/friend.mp3',
            follow: '/sounds/friend.mp3',
            cutucado: '/sounds/poke.mp3'
        };
        const audioCache = {};

        function playSound(nameOrUrl = 'notify', volume = 0.3) {
            const src = SOUNDS[nameOrUrl] || (/^(https?:\/\/|\/)/.test(nameOrUrl) ? nameOrUrl : SOUNDS.notify);
            try {
                if (!audioCache[src]) audioCache[src] = new Audio(src);
                const audio = audioCache[src];
                audio.volume = volume;
                audio.currentTime = 0;
                audio.play().catch(() => {});
                return audio;
            } catch {
                return null;
            }
        }

        function hideBackgroundModals(excludeEl) {
            const hidden = [];
            document.querySelectorAll('.window-modal, dialog.window[open]').forEach(el => {
                if (el === excludeEl || window.getComputedStyle(el).display === 'none') return;
                hidden.push({ el, prevDisplay: el.style.display });
                el.style.display = 'none';
            });
            let restored = false;
            return () => {
                if (restored) return;
                restored = true;
                hidden.forEach(({ el, prevDisplay }) => { el.style.display = prevDisplay; });
            };
        }

        function getStatusColor(status) {
            if (status === 'online') return 'var(--status-online)';
            if (status === 'ausente') return 'var(--status-ausente)';
            return 'var(--status-offline)';
        }

        function createAvatarWithStatus(user, size = 40) {
            if (!user) return `<div style="width:${size}px;height:${size}px;"></div>`;
            const statusColor = getStatusColor(user.status || 'offline');
            const dotSize = Math.round(size * 0.3);
            return `
                <div class="position-relative flex-shrink-0 align-self-start" style="width:${size}px;height:${size}px;">
                    <img src="${user.profileimage}" class="w-100 h-100 border border-secondary" alt="${user.username}">
                    <span class="position-absolute bottom-0 end-0 border border-white rounded-circle"
                          style="width:${dotSize}px;height:${dotSize}px;background:${statusColor};"></span>
                </div>
            `;
        }

        function formatarData(dataISO) {
            if (!dataISO) return '-';
            try {
                const data = new Date(dataISO);
                const agora = new Date();
                const diffMs = agora - data;
                const diffSegundos = Math.floor(diffMs / 1000);
                const diffMinutos = Math.floor(diffSegundos / 60);
                const diffHoras = Math.floor(diffMinutos / 60);
                const ontem = new Date(agora);
                ontem.setDate(agora.getDate() - 1);

                if (diffSegundos < 60) return 'Agora';
                if (diffMinutos < 60) return `${diffMinutos}m`;
                if (diffHoras < 24) return `${diffHoras}h`;
                if (data.toDateString() === ontem.toDateString()) return 'Ontem';
                if (diffMs < 7 * 24 * 60 * 60 * 1000) {
                    return ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'][data.getDay()];
                }
                return data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
            } catch {
                return dataISO;
            }
        }

        function escapeHtml(value) {
            return String(value ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function processColorTags(text) {
            return String(text ?? '').replace(/\[color=([a-zA-Z0-9#]+)\](.*?)\[\/color\]/gs, '<span style="color: $1;">$2</span>');
        }

        function debounce(func, wait) {
            let timeout;
            return function(...args) {
                clearTimeout(timeout);
                timeout = setTimeout(() => func(...args), wait);
            };
        }

        function attachUserSearch(inputEl, resultsEl, onSelect, { minLength = 1, limit = 20, delay = 250 } = {}) {
            if (!inputEl || !resultsEl) return;
            const close = () => { resultsEl.style.display = 'none'; };

            const search = debounce(async () => {
                const q = inputEl.value.trim();
                if (q.length < minLength) return close();
                try {
                    const res = await fetch(`/api/users/buscar?limit=${limit}&q=${encodeURIComponent(q)}`);
                    const { users = [] } = await res.json();
                    resultsEl.innerHTML = '';

                    if (!users.length) {
                        resultsEl.innerHTML = '<div class="p-2 fs-sm text-muted">Nenhum usuário...</div>';
                    } else {
                        users.forEach(u => {
                            const row = document.createElement('div');
                            row.className = 'user-row p-1 border-bottom fs-sm d-flex align-items-center gap-2';
                            row.style.cursor = 'pointer';
                            row.innerHTML = `<img src="${u.profileimage}" width="20" height="20" class="border flex-shrink-0"><b class="text-dark"></b>`;
                            row.querySelector('b').textContent = u.username;
                            row.onclick = () => { close(); onSelect(u); };
                            resultsEl.appendChild(row);
                        });
                    }
                    resultsEl.style.display = 'block';
                } catch (err) {
                    console.error('Erro na busca de usuários:', err);
                }
            }, delay);

            inputEl.addEventListener('input', search);
            document.addEventListener('click', (e) => {
                if (!inputEl.contains(e.target) && !resultsEl.contains(e.target)) close();
            });
        }

        return { playSound, hideBackgroundModals, getStatusColor, createAvatarWithStatus, formatarData, escapeHtml, processColorTags, debounce, attachUserSearch };
    })();
}

document.addEventListener('DOMContentLoaded', () => {
    const notificationsDropdownBtn = document.getElementById('notificationsDropdownBtn');
    const notificationsListContainer = document.getElementById('notifications-list');
    const notificationsList = document.getElementById('notificationsList');
    const closeNotificationsBtn = document.getElementById('closeNotificationsBtn');

    if (notificationsDropdownBtn && notificationsListContainer) {
        notificationsDropdownBtn.addEventListener('click', async (e) => {
            const isVisible = notificationsListContainer.style.display === 'block';
            notificationsListContainer.style.display = isVisible ? 'none' : 'block';
            if (!isVisible && typeof loadNotifications === 'function') {
                if (notificationsList) notificationsList.innerHTML = '<div class="text-center p-2">Carregando...</div>';
                await loadNotifications();
            }
            e.stopPropagation();
            e.preventDefault();
        });

        document.addEventListener('click', (e) => {
            if (!notificationsListContainer.contains(e.target) && !notificationsDropdownBtn.contains(e.target)) {
                notificationsListContainer.style.display = 'none';
            }
        });
    }

    closeNotificationsBtn?.addEventListener('click', (e) => {
        if (notificationsListContainer) notificationsListContainer.style.display = 'none';
        e.stopPropagation();
    });
});
