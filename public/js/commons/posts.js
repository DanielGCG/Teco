/**
 * Utilitários de Posts
 */

const RetroPosts = {
    renderPost: function(post, currentUsername, currentUserRole = 20) {
        const date = new Date(post.createdat).toLocaleString();
        
        // Renderizar múltiplas imagens/vídeos
        let mediaHtml = '';
        if (post.media && post.media.length > 0) {
            mediaHtml = '<div class="d-flex flex-wrap gap-1 mt-2">';
            post.media.forEach(m => {
                if (m.type === 'video') {
                    mediaHtml += `<video src="${m.url}" class="post-media-thumb" controls></video>`;
                } else {
                    mediaHtml += `<img src="${m.url}" class="post-media-thumb" style="cursor: pointer;" onclick="window.open('${m.url}')">`;
                }
            });
            mediaHtml += '</div>';
        }

        // Renderizar Repost/Citação
        let repostHtml = '';
        if ((post.type === 'repost' || post.type === 'reply') && post.parent) {
            const p = post.parent;
            const pDate = new Date(p.createdat).toLocaleString();
            let pMediaHtml = '';
            if (p.media && p.media.length > 0) {
                pMediaHtml = '<div class="d-flex flex-wrap gap-1 mt-1">';
                p.media.forEach(m => {
                    if (m.type === 'video') {
                        pMediaHtml += `<video src="${m.url}" class="post-media-thumb-sm" controls></video>`;
                    } else {
                        pMediaHtml += `<img src="${m.url}" class="post-media-thumb-sm" style="cursor: pointer;" onclick="window.open('${m.url}')">`;
                    }
                });
                pMediaHtml += '</div>';
            }

            repostHtml = `
                <div class="repost-container my-2 fs-sm">
                    <strong style="cursor: pointer;" onclick="window.location.href='/${p.author.username}'">${p.author.username}</strong> em ${pDate}
                    <div class="mt-1">${p.content || ''}</div>
                    ${pMediaHtml}
                    <div class="mt-1"><a href="/${p.author.username}/status/${p.publicid}">[Ver Original]</a></div>
                </div>
            `;
        }

        const isAuthor = post.author.username === currentUsername;
        const isMod = currentUserRole <= 10;
        const isLiked = post.likes && post.likes.some(l => l.user && l.user.username === currentUsername);
        const likeColor = isLiked ? 'var(--color-danger)' : 'var(--color-link-hover)';
        const likeFontWeight = isLiked ? 'bold' : 'normal';
        const deleteBtn = (isAuthor || isMod) ? `<a href="javascript:void(0)" onclick="handleRetroDelete('${post.publicid}')" class="text-danger">[DELETAR]</a>` : '';
        const rodinhaBadge = post.isrodinha ? `<span class="text-success fw-bold fs-md ms-1">[RODINHA]</span>` : '';
        const repostBtn = post.isrodinha ? '' : `<a href="javascript:void(0)" onclick="handleRetroRepost('${post.publicid}')" class="text-muted">[REPOST ${post.repostcount || 0}]</a>`;

        return `
            <div class="feed-post ${post.isrodinha ? 'is-rodinha' : ''}" id="post-${post.publicid}">
                <div class="d-flex align-items-start gap-2 mb-1">
                    <img src="${post.author.profileimage}" width="32" height="32" class="border" style="cursor: pointer;" onclick="window.location.href='/${post.author.username}'">
                    <div class="flex-grow-1">
                        <strong class="post-author" style="cursor: pointer;" onclick="window.location.href='/${post.author.username}'">${post.author.username}</strong>${rodinhaBadge}
                        <div class="fs-xs text-muted">${date}</div>
                    </div>
                    <div class="d-flex gap-1 align-items-center">
                        ${deleteBtn}
                    </div>
                </div>
                <div class="text-break my-2" style="line-height: 1.4;">${post.content || ''}</div>
                ${repostHtml}
                ${mediaHtml}
                <div class="post-actions">
                    <a href="/${post.author.username}/status/${post.publicid}" class="fw-bold">[ABRIR]</a>
                    <a href="javascript:void(0)" onclick="handleRetroLike('${post.publicid}')" style="color: ${likeColor}; font-weight: ${likeFontWeight};" id="retro-like-btn-${post.publicid}">[LIKE ${post.likecount || 0}]</a>
                    <a href="javascript:void(0)" onclick="handleRetroReply('${post.publicid}', '${post.author.username}')" style="color: var(--color-primary);">[REPLY ${post.replycount || 0}]</a>
                    ${repostBtn}
                    <a href="javascript:void(0)" onclick="handleRetroCopyLink('${post.author.username}', '${post.publicid}')">[LINK]</a>
                </div>
            </div>
        `;
    },

    /**
     * Handlers globais para ações de post (Delete, Like, Repost)
     */
    initHandlers: function(callbackReload) {
        window.handleRetroDelete = async (postId) => {
            const confirmacao = await confirm('Tem certeza que deseja apagar esta mensagem permanentemente?', 'Confirmar Exclusão');
            if (!confirmacao) return;
            try {
                const res = await fetch(`/api/posts/${postId}`, { method: 'DELETE' });
                if (res.ok) {
                    document.getElementById(`post-${postId}`)?.remove();
                }
            } catch (e) { console.error(e); }
        };

        window.handleRetroLike = async (postId) => {
            try {
                const res = await fetch(`/api/posts/${postId}/like`, { method: 'POST' });
                if (res.ok) {
                    const data = await res.json();
                    const btn = document.getElementById(`retro-like-btn-${postId}`);
                    if (btn) {
                        btn.style.color = data.liked ? 'var(--color-danger)' : 'var(--color-link-hover)';
                        btn.style.fontWeight = data.liked ? 'bold' : 'normal';
                        btn.textContent = `[LIKE ${data.likecount}]`;
                    }
                }
            } catch (e) { console.error(e); }
        };

        window.handleRetroReply = (postId, username) => {
            window.location.href = `/${username}/status/${postId}`;
        };

        window.handleRetroCopyLink = (username, postId) => {
            const url = `${window.location.origin}/${username}/status/${postId}`;
            navigator.clipboard.writeText(url).then(async () => {
                await alert('Link copiado para a área de transferência!');
            });
        };

        window.handleRetroRepost = async (postId) => {
            const confirmed = await confirm('Deseja compartilhar este post em seu perfil?', 'Repostar');
            if (!confirmed) return;
            try {
                const res = await fetch('/api/posts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ type: 'repost', attachedPostPublicId: postId })
                });
                if (res.ok) {
                    if (callbackReload) callbackReload();
                }
            } catch (e) { console.error(e); }
        };
    },

    /**
     * Gerenciador de scroll infinito (Lazy Loading)
     */
    setupInfiniteScroll: function(containerId, fetchUrl, currentUsername) {
        const container = document.getElementById(containerId);
        if (!container) return;

        let offset = 20;
        let limit = 20;
        let loading = false;
        let hasMore = true;

        // Criar o sensor de scroll ao final do container
        const sentinel = document.createElement('div');
        sentinel.id = `sentinel-${containerId}`;
        sentinel.innerHTML = '<p class="text-center text-muted fs-sm my-2">Carregando mais posts...</p>';
        container.after(sentinel);

        const observer = new IntersectionObserver(async (entries) => {
            if (entries[0].isIntersecting && !loading && hasMore) {
                loading = true;
                const msg = sentinel.querySelector('p');
                if (msg) msg.textContent = 'Carregando mais posts...';

                try {
                    // Se for uma URL relativa, precisamos construir corretamente
                    let targetUrl = fetchUrl;
                    if (!targetUrl.startsWith('http') && !targetUrl.startsWith('/')) {
                        targetUrl = '/' + targetUrl;
                    }
                    
                    const url = new URL(targetUrl, window.location.origin);
                    url.searchParams.set('offset', offset);
                    url.searchParams.set('limit', limit);

                    const res = await fetch(url.toString(), { credentials: 'include' });
                    if (res.ok) {
                        const posts = await res.json();
                        
                        if (!posts || posts.length < limit) {
                            hasMore = false;
                            sentinel.innerHTML = '<hr class="my-2" style="border-top-style: dashed;"><p class="text-center text-muted fs-sm mb-1">Fim do feed.</p>';
                        }

                        if (posts && posts.length > 0) {
                            const currentTargetUsername = new URL(fetchUrl, window.location.origin).searchParams.get('username');
                            
                            posts.forEach(post => {
                                if (currentTargetUsername && post.author.username !== currentTargetUsername) return;
                                container.insertAdjacentHTML('beforeend', this.renderPost(post, currentUsername));
                            });
                            offset += limit;
                        }
                    }
                } catch (e) {
                    console.error('Erro no lazy loading:', e);
                } finally {
                    loading = false;
                }
            }
        }, { 
            rootMargin: '400px',
            threshold: 0.1 
        });

        observer.observe(sentinel);

        // Retorna função para resetar o estado
        return () => {
            offset = 20;
            hasMore = true;
            loading = false;
            const msg = sentinel.querySelector('p');
            if (msg) msg.textContent = 'Carregando mais posts...';
        };
    },

    /**
     * Configura o comportamento da área de novo post (Retrô)
     */
    setupNewPost: function(config) {
        const { textareaId, mediaInputId, previewId, btnPostarId, progressContainerId, progressBarId, callbackReload, extraFormData } = config;
        const textarea = document.getElementById(textareaId);
        const mediaInput = document.getElementById(mediaInputId);
        const preview = document.getElementById(previewId);
        const btnPostar = document.getElementById(btnPostarId);
        
        let selectedFiles = []; // Agora armazena objetos { file, url, type, status }

        const renderPreview = () => {
            preview.innerHTML = '';
            selectedFiles.forEach((item, index) => {
                const container = document.createElement('div');
                container.style.position = 'relative';
                container.style.display = 'inline-block';
                container.style.marginRight = '5px';
                
                const mediaUrl = URL.createObjectURL(item.file);
                
                if (item.file.type.startsWith('video/')) {
                    const video = document.createElement('video');
                    video.src = mediaUrl;
                    video.style = "width: auto; max-height: 100px; border: 1px solid var(--border-dark); object-fit: cover;";
                    video.muted = true;
                    video.autoplay = true;
                    video.loop = true;
                    container.appendChild(video);
                } else {
                    const img = document.createElement('img');
                    img.src = mediaUrl;
                    img.style = "width: auto; max-height: 100px; border: 1px solid var(--border-dark); object-fit: cover;";
                    container.appendChild(img);
                }
                
                if (item.status === 'uploading') {
                    const overlay = document.createElement('div');
                    overlay.innerHTML = '<span style="color:white; font-size:10px;">Enviando...</span>';
                    overlay.style = "position:absolute; top:0; left:0; right:0; bottom:0; background:rgba(0,0,0,0.5); display:flex; justify-content:center; align-items:center;";
                    container.appendChild(overlay);
                }

                const removeBtn = document.createElement('div');
                removeBtn.innerHTML = '&times;';
                removeBtn.style = "position: absolute; top: -5px; right: -5px; background: red; color: white; border-radius: 50%; width: 15px; height: 15px; display: flex; align-items: center; justify-content: center; font-size: 10px; cursor: pointer; font-weight: bold; z-index: 10;";
                removeBtn.onclick = (e) => {
                    e.stopPropagation();
                    selectedFiles.splice(index, 1);
                    renderPreview();
                };
                
                container.appendChild(removeBtn);
                preview.appendChild(container);
            });
        };

        if (mediaInput) {
            mediaInput.addEventListener('change', (e) => {
                const newFiles = Array.from(e.target.files);
                
                const newItems = newFiles.map(file => ({
                    file,
                    url: null,
                    type: null,
                    status: 'uploading'
                }));

                selectedFiles = selectedFiles.concat(newItems);
                if (selectedFiles.length > 4) {
                    alert('Máximo de 4 arquivos permitidos.');
                    selectedFiles = selectedFiles.slice(0, 4);
                }
                renderPreview();
                e.target.value = '';

                // Upload em background direto ao servidor de arquivos (o backend só emite o ticket)
                const uploadingItems = selectedFiles.filter(item => item.status === 'uploading');
                if (uploadingItems.length > 0) {
                    const progressContainer = document.getElementById(progressContainerId);
                    const progressBar = document.getElementById(progressBarId);

                    if (progressContainer && progressBar) {
                        progressContainer.style.display = 'block';
                        progressBar.style.width = '0%';
                    }

                    const totalBytes = uploadingItems.reduce((acc, it) => acc + it.file.size, 0) || 1;
                    const loadedByItem = new Map();
                    const updateProgress = () => {
                        if (!progressBar) return;
                        let loaded = 0;
                        loadedByItem.forEach(v => loaded += v);
                        progressBar.style.width = Math.min(100, (loaded / totalBytes) * 100) + '%';
                    };

                    const uploadOne = async (item) => {
                        const url = await directUpload(item.file, {
                            ticketEndpoint: '/api/posts/media/ticket',
                            onProgress: (loaded) => {
                                loadedByItem.set(item, Math.min(loaded, item.file.size));
                                updateProgress();
                            }
                        });

                        item.url = url;
                        item.type = item.file.type.startsWith('video/') ? 'video' : 'image/gif';
                        item.status = 'done';
                    };

                    Promise.all(uploadingItems.map(item =>
                        uploadOne(item).catch(err => {
                            console.error('Erro no upload direto:', err);
                            item.status = 'error';
                        })
                    )).then(() => {
                        if (progressContainer && progressBar) {
                            progressContainer.style.display = 'none';
                            progressBar.style.width = '0%';
                        }
                        renderPreview();
                    });
                }
            });
        }

        if (btnPostar) {
            btnPostar.addEventListener('click', () => {
                const content = textarea.value.trim();
                if (!content && selectedFiles.length === 0) return;

                const uploadingCount = selectedFiles.filter(item => item.status === 'uploading').length;
                if (uploadingCount > 0) {
                    alert('Aguarde o carregamento das mídias antes de postar.');
                    return;
                }

                btnPostar.disabled = true;
                btnPostar.textContent = 'ENVIANDO...';

                const type = extraFormData && extraFormData.type ? extraFormData.type : 'post';
                let attachedPostPublicId = extraFormData && extraFormData.attachedPostPublicId ? extraFormData.attachedPostPublicId : null;

                const mediaUrls = selectedFiles.filter(item => item.status === 'done').map(item => ({
                    url: item.url,
                    type: item.type
                }));

                const isrodinha = RetroPosts.isRodinhaOn || false;

                const payload = {
                    content,
                    type,
                    attachedPostPublicId,
                    mediaUrls,
                    isrodinha
                };

                const progressContainer = document.getElementById(progressContainerId);
                const progressBar = document.getElementById(progressBarId);
                
                if (progressContainer && progressBar) {
                    progressContainer.style.display = 'block';
                    progressBar.style.width = '0%';
                    // Pequena animação fictícia para posts apenas com texto ou instantâneos
                    setTimeout(() => { progressBar.style.width = '100%'; }, 50);
                }

                fetch('/api/posts', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                }).then(async res => {
                    if (progressContainer && progressBar) {
                        progressContainer.style.display = 'none';
                        progressBar.style.width = '0%';
                    }

                    if (res.ok) {
                        textarea.value = '';
                        if (mediaInput) mediaInput.value = '';
                        selectedFiles = [];
                        
                        // Reseta a rodinha
                        if (RetroPosts.isRodinhaOn) {
                            RetroPosts.toggleRodinhaState();
                        }
                        
                        renderPreview();
                        if (callbackReload) await callbackReload();
                    } else {
                        const err = await res.json();
                        alert(err.error || 'Erro ao postar!');
                    }
                }).catch(e => {
                    if (progressContainer && progressBar) {
                        progressContainer.style.display = 'none';
                        progressBar.style.width = '0%';
                    }
                    alert('Erro ao postar!');
                }).finally(() => {
                    btnPostar.disabled = false;
                    btnPostar.textContent = 'POSTAR';
                });
            });
        }
    },

    // ================================
    // LÓGICA DA RODINHA (CLOSE FRIENDS)
    // ================================

    isRodinhaOn: false,

    toggleRodinhaState: function() {
        const checkbox = document.getElementById('rodinha-post-toggle');
        if (checkbox) {
            this.isRodinhaOn = checkbox.checked;
        } else {
            this.isRodinhaOn = !this.isRodinhaOn;
        }
        this.updateRodinhaButton();
    },

    updateRodinhaButton: function() {
        const activeColor = this.isRodinhaOn ? 'var(--color-success)' : 'var(--color-danger)';
        ['btn-rodinha-toggle', 'btn-rodinha-toggle-comment'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) {
                btn.style.color = activeColor;
                btn.style.borderColor = activeColor;
                btn.style.fontWeight = this.isRodinhaOn ? 'bold' : 'normal';
            }
        });

        const checkbox = document.getElementById('rodinha-post-toggle');
        if (checkbox && checkbox.checked !== this.isRodinhaOn) {
            checkbox.checked = this.isRodinhaOn;
        }
    },

    openRodinhaModal: async function() {
        const modal = document.getElementById('modal-rodinha');
        const overlay = document.getElementById('modal-rodinha-overlay');
        if (modal && overlay) {
            modal.style.display = 'block';
            overlay.style.display = 'block';
            this.updateRodinhaButton(); // garante q o checkbox no modal reflita o estado
            await this.loadRodinhaContacts();
        }
    },

    closeRodinhaModal: function() {
        const modal = document.getElementById('modal-rodinha');
        const overlay = document.getElementById('modal-rodinha-overlay');
        if (modal && overlay) {
            modal.style.display = 'none';
            overlay.style.display = 'none';
        }
    },

    loadRodinhaContacts: async function() {
        const list = document.getElementById('rodinha-contacts-list');
        if (!list) return;

        list.innerHTML = '<div class="fs-sm text-muted text-center">Carregando contatos...</div>';
        try {
            const res = await fetch('/api/rodinha/contacts');
            if (res.ok) {
                const data = await res.json();
                this.renderRodinhaContacts(data.contacts);
            } else {
                list.innerHTML = '<div class="fs-sm text-danger text-center">Erro ao carregar contatos</div>';
            }
        } catch (e) {
            console.error(e);
            list.innerHTML = '<div class="fs-sm text-danger text-center">Erro de conexão</div>';
        }
    },

    renderRodinhaContacts: function(contacts) {
        const list = document.getElementById('rodinha-contacts-list');
        list.innerHTML = '';

        if (contacts.length === 0) {
            list.innerHTML = '<div class="fs-sm text-muted text-center">Você ainda não segue ninguém.</div>';
            return;
        }

        contacts.forEach(contact => {
            const div = document.createElement('div');
            div.className = 'd-flex align-items-center justify-content-between py-1';
            div.style.borderBottom = '1px dashed var(--border-subtle)';

            div.innerHTML = `
                <div class="d-flex align-items-center gap-2">
                    <img src="${contact.profileimage}" width="24" height="24" class="border">
                    <span class="fs-sm">${contact.username}</span>
                </div>
                <input type="checkbox" class="rodinha-checkbox" value="${contact.publicid}" ${contact.isRodinha ? 'checked' : ''}>
            `;
            list.appendChild(div);
        });
    },

    saveRodinha: async function() {
        const checkboxes = document.querySelectorAll('.rodinha-checkbox:checked');
        const selectedPublicIds = Array.from(checkboxes).map(cb => cb.value);

        try {
            const res = await fetch('/api/rodinha', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ selectedPublicIds })
            });

            if (res.ok) {
                alert('Rodinha salva com sucesso!');
                this.closeRodinhaModal();
            } else {
                alert('Erro ao salvar rodinha.');
            }
        } catch (e) {
            console.error(e);
            alert('Erro ao salvar rodinha.');
        }
    }
};