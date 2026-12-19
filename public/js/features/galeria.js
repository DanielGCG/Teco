const GaleriaManager = (() => {
    const $ = (id) => document.getElementById(id);
    const formatMB = (bytes) => (bytes / (1024 * 1024)).toFixed(2) + ' MB';
    const isRounded = (item) => item.roundedcorners !== false && item.roundedcorners !== 'false' && item.roundedcorners !== '0' && item.roundedcorners !== 0;

    function normalizeType(item) {
        if (!item) return 'image';
        const raw = (item.type || '').toLowerCase();
        if (raw === 'text' || raw === 'link' || raw === 'video' || raw === 'audio') return raw;
        if (raw === 'image' || raw.startsWith('image/')) return 'image';
        const src = (item.mimetype || item.contenturl || item.coverurl || '').toLowerCase();
        if (src.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv|avi)(?:\?|$)/.test(src)) return 'video';
        if (src.startsWith('audio/') || /\.(mp3|wav|ogg|flac|m4a)(?:\?|$)/.test(src)) return 'audio';
        return 'image';
    }

    function getPreviewSrc(item, type) {
        let src = item.coverurl || '';
        if (src === item.contenturl && type !== 'image' && type !== 'link') src = '';
        if (!src && type === 'image') src = item.contenturl || '';
        return src;
    }

    const state = {
        data: {},
        galleryId: null,
        collaborators: [],
        editMode: false,
        originalDataItems: null,
        configOpen: false,
        previewBgUrl: null,
        lastAppliedFont: null,
        resizeObserver: null
    };

    // ==================== Inicialização e Carregamento ====================

    async function init() {
        const mainEl = $('conteudo-principal');
        if (!mainEl) return;

        let id = mainEl.dataset.galleryId;
        if (!id || id === 'undefined') {
            const last = window.location.pathname.split('/').filter(Boolean).pop();
            if (last && !['galeria', 'galerias', 'features'].includes(last.toLowerCase())) id = last;
        }
        if (!id) return console.error('Gallery ID is missing');

        state.galleryId = id;

        const grid = $('image-list');
        if (grid) {
            state.resizeObserver = new ResizeObserver(UIUtils.debounce(() => updateGridMetrics(), 50));
            state.resizeObserver.observe(grid);
        }

        await loadData();
        setupEventListeners();
        setupDragAndDrop();

        if (typeof UIUtils !== 'undefined') {
            UIUtils.attachUserSearch(
                $('search-user-input'),
                $('search-results'),
                (u) => addCollaborator(u.publicid, u.username),
                { minLength: 2 }
            );
        }
    }

    async function loadData() {
        try {
            const res = await fetch(`/api/galeria/${state.galleryId}`);
            const json = await res.json();
            if (!json.success) throw new Error(json.message);

            state.data = json.gallery;
            state.data.items?.forEach((item) => {
                item.startpositionx = Math.max(1, parseInt(item.startpositionx) || 1);
                item.startpositiony = Math.max(1, parseInt(item.startpositiony) || 1);
                item.grid_w = Math.max(1, item.endpositionx ? (item.endpositionx - item.startpositionx + 1) : 1);
                item.grid_h = Math.max(1, item.endpositiony ? (item.endpositiony - item.startpositiony + 1) : 1);
            });

            state.collaborators = (state.data.collaborators || []).map((c) => ({ publicid: c.publicid, username: c.username }));
            render();
        } catch (err) {
            console.error(err);
            alert('Erro ao carregar dados.');
        }
    }

    // ==================== Modais ====================

    function openModal(id) {
        document.querySelectorAll('.window-modal').forEach((m) => { m.style.display = 'none'; });
        const modal = $(id);
        const backdrop = $('modalBackdrop');
        if (modal) modal.style.display = 'block';
        if (backdrop) backdrop.style.display = 'block';
    }

    function clearPreviewBgUrl() {
        if (state.previewBgUrl) {
            URL.revokeObjectURL(state.previewBgUrl);
            state.previewBgUrl = null;
        }
    }

    function closeModals(revertConfig = true) {
        document.querySelectorAll('.window-modal').forEach((m) => { m.style.display = 'none'; });
        const backdrop = $('modalBackdrop');
        if (backdrop) backdrop.style.display = 'none';

        const mediaContainer = $('media-container');
        if (mediaContainer) mediaContainer.innerHTML = '';

        if (state.configOpen) {
            state.configOpen = false;
            clearPreviewBgUrl();
            if (revertConfig) {
                state.lastAppliedFont = null;
                applyStyles(state.data);
            }
        }
    }

    // ==================== Renderização e Estilos ====================

    function getGridMetrics(grid, cols) {
        const rect = grid.getBoundingClientRect();
        const gap = rect.width * 0.0125;
        const cellSize = (rect.width - (cols - 1) * gap) / cols;
        return { rect, cols, gap, cellSize };
    }

    function getGridCellFromPoint(grid, clientX, clientY) {
        const cols = parseInt(state.data.gridxsize) || 12;
        const { rect, gap, cellSize } = getGridMetrics(grid, cols);
        const step = cellSize + gap;
        const col = Math.max(1, Math.min(cols, Math.ceil((clientX - rect.left) / step)));
        const row = Math.max(1, Math.ceil((clientY - rect.top) / step));
        return { col, row, cols };
    }

    function updateGridMetrics(tempData = null) {
        const grid = $('image-list');
        const data = tempData || state.data;
        if (!grid || !data?.gridxsize) return;

        const cols = parseInt(data.gridxsize) || 12;
        const { rect, gap, cellSize } = getGridMetrics(grid, cols);
        if (rect.width <= 0) return;

        grid.style.setProperty('--cell-size', `${cellSize}px`);
        grid.style.setProperty('--row-height', `${cellSize}px`);
        grid.style.setProperty('--gallery-gap', `${gap}px`);
        grid.style.setProperty('--gallery-radius', `${rect.width * (16 / 1200)}px`);
        grid.style.setProperty('--gallery-radius-small', `${rect.width * (8 / 1200)}px`);
        grid.style.setProperty('--gallery-scale', (rect.width / 1200).toFixed(4));
    }

    function ensureCoordinates() {
        if (!state.data.items) return;
        const cols = parseInt(state.data.gridxsize) || 12;
        let currentX = 1;
        let currentY = 1;

        state.data.items.forEach((item) => {
            if (!item.startpositionx || !item.startpositiony) {
                const w = item.grid_w || 1;
                if (currentX + w - 1 > cols) { currentX = 1; currentY++; }
                item.startpositionx = currentX;
                item.startpositiony = currentY;
                currentX += w;
            }
        });
    }

    function render() {
        const d = state.data;
        if (!d) return;

        const title = $('gallery-title');
        if (title) title.textContent = d.name;

        const desc = $('gallery-description');
        if (desc) {
            const hasDesc = Boolean(d.description && d.description.trim());
            desc.textContent = d.description || '';
            desc.style.display = hasDesc ? 'block' : 'none';
        }

        const author = $('gallery-author');
        if (author) {
            const username = d.owner?.username;
            author.innerHTML = username
                ? `<a href="/${username}" class="text-decoration-none" style="color: inherit;">${username}</a>`
                : 'Desconhecido';
        }

        applyStyles(d);
        renderGrid();
    }

    function renderItemContent(item, type, previewSrc) {
        const fit = item.objectfit || 'cover';
        if (type === 'video') {
            return previewSrc
                ? `<img src="${previewSrc}" class="media-preview-box fit-${fit}" loading="lazy">`
                : `<video src="${item.contenturl}" class="media-preview-box fit-${fit}" controls preload="metadata" playsinline muted></video>`;
        }
        if (type === 'audio') {
            return previewSrc
                ? `<img src="${previewSrc}" class="media-preview-box fit-${fit}" loading="lazy">`
                : `<div class="media-preview-box placeholder-audio" style="display:flex; align-items:center; justify-content:center; background:#ccc; font-size:calc(48px * var(--gallery-scale, 1));">🎵</div>`;
        }
        if (type === 'text') {
            return `<div class="media-preview-box" style="display:block; background:var(--gallery-card-bg, #ffffff); color:inherit; border:calc(2px * var(--gallery-scale, 1)) inset #fff; padding:calc(10px * var(--gallery-scale, 1)); box-sizing:border-box; overflow-x:hidden; overflow-y:auto; font-size:calc(14px * var(--gallery-scale, 1)); line-height:1.2; text-align:center; word-break:break-word; white-space:pre-wrap;">${UIUtils.escapeHtml(item.textbody || '')}</div>`;
        }
        if (type === 'link') {
            return previewSrc
                ? `<img src="${previewSrc}" class="media-preview-box fit-${fit}" loading="lazy">`
                : `<div class="media-preview-box" style="display:flex; align-items:center; justify-content:center; background:#eee; font-size:calc(48px * var(--gallery-scale, 1)); border:calc(2px * var(--gallery-scale, 1)) outset #fff;">🔗</div>`;
        }
        return `<img src="${previewSrc || item.contenturl || ''}" class="media-preview-box fit-${fit}" loading="lazy">`;
    }

    function renderGrid() {
        const grid = $('image-list');
        if (!grid) return;

        grid.parentElement.classList.toggle('edit-mode', state.editMode);

        if (!state.data.items?.length) {
            grid.innerHTML = `
                <div class="col-12 text-center py-5 grid-full-width d-flex flex-column align-items-center justify-content-center m-3" style="min-height: 200px; background: rgba(255, 255, 255, 0.15); border: 2px dashed rgba(0, 0, 0, 0.25);">
                    <h3 class="mt-0 mb-2 opacity-75">Sua galeria está vazia</h3>
                    <p class="opacity-75 mb-3">Comece a adicionar fotos, vídeos ou áudios para dar vida a sua galeria.</p>
                    <button class="btn btn-primary fw-bold" onclick="GaleriaManager.openUploadModal()"><i class="bi bi-plus-lg"></i> Adicionar Mídia</button>
                </div>`;
            return;
        }

        ensureCoordinates();
        updateGridMetrics();
        grid.style.setProperty('--gallery-columns', state.data.gridxsize);

        const maxY = state.data.items.reduce((acc, item) => Math.max(acc, (item.startpositiony || 1) + (item.grid_h || 1) - 1), 0);
        grid.style.gridTemplateRows = `repeat(${Math.max(maxY + 1, 3)}, var(--row-height))`;

        const itemsHtml = state.data.items.map((item) => {
            const safeName = UIUtils.escapeHtml(item.title || 'Sem título');
            const type = normalizeType(item);
            const previewSrc = getPreviewSrc(item, type);
            const showTitle = item.showtitle !== false;
            const radiusStyle = isRounded(item) ? '' : '--gallery-radius: 0px;';
            const editControls = state.editMode ? `
                <div class="edit-overlay d-flex gap-1">
                    <button type="button" class="btn btn-sm" title="Editar" onclick="event.stopPropagation(); GaleriaManager.openEditItem('${item.publicid}')">Editar</button>
                    <button type="button" class="btn btn-danger btn-sm fw-bold" title="Excluir" onclick="event.stopPropagation(); GaleriaManager.deleteItem('${item.publicid}')">X</button>
                </div>
                <div class="resize-handle btn btn-xs" data-id="${item.publicid}" title="Redimensionar" style="position: absolute; bottom: 5px; right: 5px; cursor: nwse-resize; width: auto; height: auto;">&#8690;</div>` : '';

            return `
                <div class="grid-item" data-id="${item.publicid}" data-w="${item.grid_w}" data-h="${item.grid_h}" ${state.editMode ? 'draggable="true"' : ''} style="grid-column: ${item.startpositionx} / span ${item.grid_w}; grid-row: ${item.startpositiony} / span ${item.grid_h};">
                    <div class="image-card ${showTitle ? 'has-title' : 'no-title'}" style="position: relative; z-index: ${item.positionz || 0}; ${radiusStyle}" onclick="GaleriaManager.openMedia('${item.publicid}')">
                        ${renderItemContent(item, type, previewSrc)}
                        ${showTitle ? `<div class="card-body"><small class="text-truncate fw-bold w-100">${safeName}</small></div>` : ''}
                    </div>
                    ${editControls}
                </div>`;
        }).join('');

        grid.innerHTML = itemsHtml + '<div id="drag-highlight" class="grid-highlight"></div>';
    }

    function applyStyles(s) {
        const el = $('conteudo-principal');
        if (!el) return;

        Object.assign(document.body.style, {
            backgroundColor: '',
            backgroundImage: '',
            backgroundRepeat: '',
            backgroundSize: '',
            backgroundAttachment: ''
        });

        const bgTarget = $('app-main-body') || el.closest('td') || el;
        Object.assign(bgTarget.style, {
            backgroundColor: s.backgroundcolor || '',
            backgroundImage: s.backgroundurl ? `url('${s.backgroundurl}')` : 'none',
            backgroundRepeat: s.backgroundfill === 'repeat' ? 'repeat' : 'no-repeat',
            backgroundSize: s.backgroundfill === 'repeat' ? 'auto' : 'cover',
            backgroundAttachment: 'fixed',
            color: s.fontcolor || ''
        });

        el.style.color = s.fontcolor || '';

        if (s.gridxsize) $('image-list')?.style.setProperty('--gallery-columns', s.gridxsize);
        updateGridMetrics(s);

        const cardColor = s.cardcolor || s.backgroundcolor;
        el.style.setProperty('--gallery-card-bg', cardColor);
        document.querySelectorAll('.image-card .card-body').forEach((cb) => { cb.style.backgroundColor = cardColor; });
        if (s.fontcolor) el.querySelectorAll('h2, p, small').forEach((t) => { t.style.color = s.fontcolor; });

        manageFont(s.fontfamily);
    }

    function manageFont(fontName) {
        if (!fontName || fontName === state.lastAppliedFont) return;
        state.lastAppliedFont = fontName;
        const clean = fontName.trim();
        const fallback = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
        let family = `'Inter', ${fallback}`;

        if (clean.toLowerCase().includes('comic sans')) {
            family = `'Comic Sans MS', 'Comic Sans', 'Chalkboard SE', 'Comic Neue', cursive`;
        } else if (clean && clean.toLowerCase() !== 'inter') {
            const formatted = clean.replace(/\b\w/g, (c) => c.toUpperCase());
            let apiParam = formatted.replace(/\s+/g, '+');
            if (!apiParam.includes(':')) apiParam += ':ital,wght@0,300;0,400;0,700;1,400';

            document.querySelector('link[data-custom-font]')?.remove();
            const link = document.createElement('link');
            link.href = `https://fonts.googleapis.com/css2?family=${apiParam}&display=swap`;
            link.rel = 'stylesheet';
            link.setAttribute('data-custom-font', 'true');
            document.head.appendChild(link);
            family = `'${formatted.split(':')[0]}', ${fallback}`;
        }

        const principal = $('conteudo-principal');
        if (principal) principal.style.fontFamily = family;
    }

    // ==================== Visualizador de Mídia ====================

    function openMedia(publicid) {
        const item = state.data.items?.find((i) => i.publicid === publicid);
        if (!item) return;

        const type = normalizeType(item);
        const url = item.contenturl || '';
        if (type === 'link' && url) {
            window.open(url, '_blank', 'noopener');
            return;
        }

        const coverUrl = getPreviewSrc(item, type);
        let content;
        if (type === 'video') {
            content = `<video src="${url}" controls autoplay class="img-fluid rounded shadow" style="max-height:80vh"></video>`;
        } else if (type === 'audio') {
            content = coverUrl
                ? `<div class="p-3 bg-dark rounded shadow border text-center" style="max-width: 400px; margin: 0 auto;">
                       <img src="${coverUrl}" class="img-fluid rounded mb-3" style="max-height:300px; object-fit:contain;">
                       <audio controls autoplay class="w-100" oncanplay="this.volume=0.4"><source src="${url}"></audio>
                   </div>`
                : `<div class="p-5 bg-dark rounded border"><i class="bi bi-music-note-beamed display-1 text-info"></i><audio controls autoplay class="d-block mt-3" oncanplay="this.volume=0.4"><source src="${url}"></audio></div>`;
        } else if (type === 'text') {
            content = `<div class="window-content" style="background: var(--gallery-card-bg, #ffffff); color: inherit; padding: 20px; font-size: 16px; border: 2px inset white; max-width: 600px; max-height: 80vh; overflow-y: auto; overflow-x: hidden; text-align: left; word-break: break-word; white-space: pre-wrap;">${UIUtils.escapeHtml(item.textbody || '')}</div>`;
        } else {
            content = `<img src="${url}" class="img-fluid rounded shadow" style="max-height:80vh">`;
        }

        $('media-caption').textContent = item.title || '';
        $('media-container').innerHTML = `<div style="position:relative; display:inline-block;">${content}</div>`;
        openModal('modalMedia');
    }

    // ==================== Modo Edição, Drag & Resize ====================

    function setSaveButtonState(dirty) {
        const btn = $('btn-save-layout');
        if (!btn) return;
        btn.style.fontWeight = dirty ? 'bold' : 'normal';
        btn.style.color = dirty ? 'red' : '';
        btn.textContent = dirty ? '* Salvar Layout *' : 'Salvar Layout';
    }

    function toggleEditMode() {
        state.editMode = !state.editMode;
        const btnEdit = $('btn-edit-mode');
        const btnSave = $('btn-save-layout');

        if (state.editMode) {
            state.originalDataItems = JSON.stringify(state.data.items);
        } else if (state.originalDataItems) {
            state.data.items = JSON.parse(state.originalDataItems);
            state.originalDataItems = null;
        }

        if (btnEdit) {
            btnEdit.classList.toggle('btn-warning', state.editMode);
            btnEdit.classList.toggle('btn-outline-secondary', !state.editMode);
            btnEdit.textContent = state.editMode ? 'Sair da Edição' : 'Editar Layout';
        }
        if (btnSave) {
            btnSave.style.display = state.editMode ? 'inline-block' : 'none';
            setSaveButtonState(false);
        }

        renderGrid();
    }

    async function saveLayout() {
        const layout = state.data.items.map(({ publicid, grid_w, grid_h, startpositionx, startpositiony, positionz, showtitle, objectfit }) => ({
            publicid, grid_w, grid_h, startpositionx, startpositiony, positionz, showtitle, objectfit
        }));

        try {
            const res = await fetch(`/api/galeria/${state.galleryId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ layout })
            });
            const json = await res.json();
            if (!json.success) throw new Error(json.message);

            state.originalDataItems = JSON.stringify(state.data.items);
            toggleEditMode();
            alert('Layout salvo com sucesso!');
        } catch (err) {
            alert('Erro ao salvar layout');
        }
    }

    function setupDragAndDrop() {
        const grid = $('image-list');
        if (!grid) return;

        let draggedId = null;
        let draggedDims = null;
        let resizing = null;

        grid.addEventListener('pointerdown', (e) => {
            if (!state.editMode) return;
            const handle = e.target.closest('.resize-handle');
            if (!handle) return;
            e.preventDefault();
            e.stopPropagation();

            const id = handle.dataset.id;
            const itemEl = grid.querySelector(`.grid-item[data-id="${id}"]`);
            const idx = state.data.items.findIndex((i) => i.publicid === id);
            if (!itemEl || idx === -1) return;

            const item = state.data.items[idx];
            resizing = { itemEl, idx, colStart: item.startpositionx || 1, rowStart: item.startpositiony || 1, startW: item.grid_w || 1, startH: item.grid_h || 1 };
            try { e.target.setPointerCapture(e.pointerId); } catch {}
        });

        window.addEventListener('pointermove', (e) => {
            if (!resizing || !state.editMode) return;
            const { col, row, cols } = getGridCellFromPoint(grid, e.clientX, e.clientY);
            const newW = Math.max(1, Math.min(cols - resizing.colStart + 1, col - resizing.colStart + 1));
            const newH = Math.max(1, row - resizing.rowStart + 1);

            resizing.itemEl.style.gridColumnEnd = `span ${newW}`;
            resizing.itemEl.style.gridRowEnd = `span ${newH}`;
            resizing.itemEl.dataset.w = newW;
            resizing.itemEl.dataset.h = newH;
        });

        window.addEventListener('pointerup', (e) => {
            if (!resizing) return;
            const finalW = parseInt(resizing.itemEl.dataset.w) || resizing.startW;
            const finalH = parseInt(resizing.itemEl.dataset.h) || resizing.startH;

            if (finalW !== resizing.startW || finalH !== resizing.startH) setSaveButtonState(true);
            state.data.items[resizing.idx].grid_w = finalW;
            state.data.items[resizing.idx].grid_h = finalH;

            try { e.target.releasePointerCapture?.(e.pointerId); } catch {}
            resizing = null;
            renderGrid();
        });

        grid.addEventListener('dragstart', (e) => {
            if (!state.editMode) return;
            const item = e.target.closest('.grid-item');
            if (!item) return;

            draggedId = item.dataset.id;
            draggedDims = { w: parseInt(item.dataset.w), h: parseInt(item.dataset.h) };
            e.dataTransfer.effectAllowed = 'move';
            setTimeout(() => item.classList.add('dragging'), 0);

            const hl = $('drag-highlight');
            if (hl) {
                hl.style.display = 'block';
                hl.style.gridColumn = item.style.gridColumn;
                hl.style.gridRow = item.style.gridRow;
            }
        });

        grid.addEventListener('dragend', (e) => {
            e.target.closest('.grid-item')?.classList.remove('dragging');
            draggedId = null;
            draggedDims = null;
            const hl = $('drag-highlight');
            if (hl) hl.style.display = 'none';
        });

        grid.addEventListener('dragover', (e) => {
            if (!state.editMode || !draggedId) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';

            const hl = $('drag-highlight');
            if (!hl) return;

            const { col, row, cols } = getGridCellFromPoint(grid, e.clientX, e.clientY);
            const targetCol = Math.min(col, Math.max(1, cols - draggedDims.w + 1));

            hl.style.gridColumnStart = targetCol;
            hl.style.gridColumnEnd = `span ${draggedDims.w}`;
            hl.style.gridRowStart = row;
            hl.style.gridRowEnd = `span ${draggedDims.h}`;
        });

        grid.addEventListener('drop', (e) => {
            e.preventDefault();
            if (!state.editMode || !draggedId) return;

            const hl = $('drag-highlight');
            if (!hl) return;

            const style = window.getComputedStyle(hl);
            const targetCol = parseInt(style.gridColumnStart);
            const targetRow = parseInt(style.gridRowStart);
            const item = state.data.items.find((i) => i.publicid === draggedId);

            if (item) {
                if (item.startpositionx !== targetCol || item.startpositiony !== targetRow) setSaveButtonState(true);
                item.startpositionx = targetCol;
                item.startpositiony = targetRow;
                renderGrid();
            }
        });
    }

    // ==================== Upload de Mídia ====================

    function openUploadModal() {
        $('formUpload')?.reset();
        toggleUploadType();
        $('upload-progress-wrapper').style.display = 'none';
        openModal('modalUpload');
    }

    function toggleUploadType() {
        const type = document.querySelector('input[name="item_type"]:checked')?.value;
        if (!type) return;

        $('upload-group-media').style.display = type === 'media' ? 'block' : 'none';
        $('upload-group-text').style.display = type === 'text' ? 'block' : 'none';
        $('upload-group-link').style.display = type === 'link' ? 'flex' : 'none';
        $('upload-file-input').required = type === 'media';
    }

    function updateUploadProgress(loaded, total) {
        const pct = Math.round((loaded / total) * 100) + '%';
        $('upload-progress-bar').style.width = pct;
        $('upload-percent-text').textContent = pct;
        $('upload-size-text').textContent = `${formatMB(loaded)} / ${formatMB(total)}`;
    }

    async function handleUpload(e) {
        e.preventDefault();
        const form = e.target;
        const type = document.querySelector('input[name="item_type"]:checked')?.value || 'media';
        const btn = $('btn-submit-upload');
        const prog = $('upload-progress-wrapper');
        btn.disabled = true;
        prog.style.display = 'block';

        const cols = parseInt(state.data.gridxsize) || 12;
        const suggestedSize = cols >= 9 ? 3 : (cols >= 6 ? 2 : 1);

        try {
            const payload = {
                item_type: type,
                title: $('upload-title').value,
                grid_w: suggestedSize,
                grid_h: suggestedSize
            };

            if (type === 'media') {
                const file = form.fileInput.files[0];
                if (!file) throw new Error('Selecione um arquivo.');
                const direct = await directUpload(file, {
                    ticketEndpoint: `/api/galeria/${state.galleryId}/upload-ticket`,
                    onProgress: updateUploadProgress
                });
                payload.media_url = direct.url || direct;
                payload.media_type = file.type.startsWith('video/') ? 'video' : file.type.startsWith('audio/') ? 'audio' : 'image/gif';
                payload.media_name = file.name;
            } else if (type === 'text') {
                const text = $('upload-text-content').value.trim();
                if (!text) throw new Error('O texto não pode estar vazio.');
                payload.text_content = text;
            } else if (type === 'link') {
                const linkUrl = $('upload-link-url').value.trim();
                if (!linkUrl) throw new Error('A URL do link não pode estar vazia.');
                payload.link_url = linkUrl;
                const linkCover = form.link_cover.files[0];
                if (linkCover) payload.cover_url = await directUpload(linkCover, { folder: 'galerias' });
            }

            const res = await fetch(`/api/galeria/${state.galleryId}/upload`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const json = await res.json();
            if (!json.success) throw new Error(json.message || json.error || 'Não foi possível salvar o item da galeria.');

            json.item.grid_w = json.item.grid_h = suggestedSize;
            state.data.items.push(json.item);
            ensureCoordinates();
            renderGrid();
            form.reset();
            closeModals(false);
            alert('Item adicionado com sucesso!');
        } catch (err) {
            alert(err.message);
        } finally {
            btn.disabled = false;
            prog.style.display = 'none';
            $('upload-progress-bar').style.width = '0%';
            $('upload-percent-text').textContent = '0%';
        }
    }

    // ==================== Edição de Item ====================

    function openEditItem(id) {
        const item = state.data.items.find((i) => i.publicid === id);
        const form = $('formEditItem');
        if (!item || !form) return alert('Item não encontrado.');

        const type = normalizeType(item);
        $('edit-item-id').value = item.publicid;
        $('edit-item-name').value = item.title || '';
        $('edit-item-showtitle').checked = item.showtitle !== false;
        $('edit-item-rounded').checked = isRounded(item);
        $('edit-item-fit').value = item.objectfit || 'cover';
        $('edit-item-zindex').value = item.positionz || 0;
        $('edit-flag-remove-cover').value = 'false';

        $('edit-item-text-group').style.display = type === 'text' ? 'block' : 'none';
        $('edit-item-textbody').value = type === 'text' ? (item.textbody || '') : '';

        const coverInput = form.querySelector('input[name="cover"]');
        const coverWrapper = coverInput?.closest('.mb-3');
        const currentCover = $('edit-item-current-cover');

        if (coverInput) {
            coverInput.value = '';
            coverInput.onchange = () => { $('edit-flag-remove-cover').value = 'false'; };
        }

        if (type === 'image') {
            if (coverWrapper) coverWrapper.style.display = 'none';
            currentCover.style.display = 'none';
            currentCover.innerHTML = '';
        } else {
            if (coverWrapper) coverWrapper.style.display = '';
            const actualCover = getPreviewSrc(item, type);
            if (actualCover) {
                currentCover.style.display = '';
                currentCover.innerHTML = `
                    <div class="d-flex align-items-center gap-2">
                        <img src="${actualCover}" style="max-height: 80px; max-width: 120px; object-fit: cover;" class="border"/>
                        <div class="flex-grow-1">
                            <div class="fs-sm text-muted">Capa Atual</div>
                            <div class="mt-1"><button type="button" class="btn btn-danger btn-xs" onclick="GaleriaManager.markRemoveCover()">Remover Capa</button></div>
                        </div>
                    </div>`;
            } else {
                currentCover.style.display = 'none';
                currentCover.innerHTML = '';
            }
        }

        openModal('modalEditItem');
    }

    function markRemoveCover() {
        $('edit-flag-remove-cover').value = 'true';
        const current = $('edit-item-current-cover');
        if (current) {
            current.innerHTML = '<div class="small text-danger">Capa marcada para remoção</div>';
            current.style.display = '';
        }
    }

    function changeModalZ(delta) {
        const el = $('edit-item-zindex');
        if (el) el.value = Math.max(0, (parseInt(el.value) || 0) + delta);
    }

    async function handleEditItemSubmit(e) {
        e.preventDefault();
        const id = $('edit-item-id').value;
        if (!id) return alert('ID do item faltando.');

        try {
            const cover = e.target.querySelector('input[name="cover"]')?.files[0];
            const payload = {
                title: $('edit-item-name').value,
                textbody: $('edit-item-textbody').value,
                objectfit: $('edit-item-fit').value,
                showtitle: $('edit-item-showtitle').checked,
                roundedcorners: $('edit-item-rounded').checked,
                positionz: parseInt($('edit-item-zindex').value) || 0
            };
            if ($('edit-flag-remove-cover').value === 'true') payload.remove_cover = 'true';
            if (cover) payload.cover_url = await directUpload(cover, { folder: 'galerias' });

            const res = await fetch(`/api/galeria/${state.galleryId}/item/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const json = await res.json();
            if (!json.success) throw new Error(json.message || 'Erro ao atualizar item');

            const idx = state.data.items.findIndex((i) => i.publicid === id);
            if (idx > -1) state.data.items[idx] = { ...state.data.items[idx], ...json.item };

            closeModals(false);
            renderGrid();
            alert('Item atualizado com sucesso!');
        } catch (err) {
            console.error(err);
            alert(err.message);
        }
    }

    // ==================== Configurações e Colaboradores ====================

    function showCurrentFile(inputId, url) {
        const parent = $(inputId)?.closest('.mb-3');
        if (!parent) return;
        parent.querySelector('.current-file-preview')?.remove();
        if (!url) return;

        const div = document.createElement('div');
        div.className = 'current-file-preview mt-2 d-flex align-items-center gap-2 p-2 border rounded bg-light';
        div.innerHTML = `
            <img src="${url}" style="width: 40px; height: 40px; object-fit: cover; border-radius: 4px;" class="border">
            <div class="small text-truncate flex-grow-1 text-muted">
                <strong>Atual:</strong> ${UIUtils.escapeHtml(url.split('/').pop())}
            </div>`;
        parent.appendChild(div);
    }

    function openConfigModal() {
        $('formConfig')?.reset();
        clearPreviewBgUrl();

        const d = state.data;
        $('config-name').value = d.name || '';
        $('config-description').value = d.description || '';
        $('config-is-public').checked = Boolean(d.ispublic);
        $('config-bg-color').value = d.backgroundcolor || '#d9d7bf';
        $('config-bg-fill').value = d.backgroundfill || 'cover';
        $('config-card-color').value = d.cardcolor || d.backgroundcolor || '#ffffff';
        $('config-grid-columns').value = d.gridxsize || 16;
        $('config-font-color').value = d.fontcolor || '#000000';
        $('config-font-family').value = d.fontfamily || '';

        ['cover', 'bg'].forEach((k) => {
            $(`flag-remove-${k}`).value = 'false';
            $(`status-${k}`).classList.add('d-none');
        });

        showCurrentFile('input-bg', d.backgroundurl);
        showCurrentFile('input-cover', d.coverurl);

        $('group-bg-fill').style.display = d.backgroundurl ? '' : 'none';
        togglePublicSection();
        renderCollaborators();

        state.configOpen = true;
        openModal('modalConfig');
    }

    function toggleRemove(type) {
        const k = type === 'background' ? 'bg' : type;
        $(`flag-remove-${k}`).value = 'true';
        $(`status-${k}`).classList.remove('d-none');

        const input = $(`input-${k}`);
        if (input) {
            input.value = '';
            const preview = input.closest('.mb-3')?.querySelector('.current-file-preview');
            if (preview) preview.style.opacity = '0.3';
        }

        if (k === 'bg') {
            clearPreviewBgUrl();
            applyPreview();
        }
    }

    function applyPreview() {
        const removeBg = $('flag-remove-bg')?.value === 'true';
        const bgUrl = removeBg ? null : (state.previewBgUrl || state.data.backgroundurl);
        $('group-bg-fill').style.display = bgUrl ? '' : 'none';

        applyStyles({
            backgroundcolor: $('config-bg-color').value,
            backgroundfill: $('config-bg-fill').value,
            fontfamily: $('config-font-family').value,
            fontcolor: $('config-font-color').value,
            cardcolor: $('config-card-color').value,
            gridxsize: $('config-grid-columns').value,
            backgroundurl: bgUrl
        });
    }

    async function handleConfigSubmit(e) {
        e.preventDefault();
        const form = e.target;
        const bgFile = form.querySelector('input[name="background"]')?.files[0];
        const coverFile = form.querySelector('input[name="cover"]')?.files[0];

        try {
            const [backgroundurl, coverurl] = await Promise.all([
                bgFile ? directUpload(bgFile, { folder: 'galerias' }) : null,
                coverFile ? directUpload(coverFile, { folder: 'galerias' }) : null
            ]);

            const payload = {
                name: $('config-name').value,
                description: $('config-description').value,
                ispublic: $('config-is-public').checked,
                backgroundcolor: $('config-bg-color').value,
                fontcolor: $('config-font-color').value,
                cardcolor: $('config-card-color').value,
                gridxsize: $('config-grid-columns').value,
                backgroundfill: $('config-bg-fill').value,
                fontfamily: $('config-font-family').value,
                remove_cover: $('flag-remove-cover').value,
                remove_background: $('flag-remove-bg').value,
                collaborators: JSON.stringify(state.collaborators.map((c) => c.publicid))
            };
            if (backgroundurl) payload.backgroundurl = backgroundurl;
            if (coverurl) payload.coverurl = coverurl;

            const res = await fetch(`/api/galeria/${state.galleryId}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const json = await res.json();
            if (!json.success) throw new Error(json.message || 'Erro ao salvar.');

            Object.assign(state.data, json.gallery);
            closeModals(false);
            render();
            alert('Configurações salvas com sucesso!');
        } catch (err) {
            alert(err.message || 'Erro ao salvar.');
        }
    }

    function addCollaborator(id, username) {
        if (!state.collaborators.some((c) => c.publicid === id)) {
            state.collaborators.push({ publicid: id, username });
            renderCollaborators();
        }
        const input = $('search-user-input');
        const results = $('search-results');
        if (input) input.value = '';
        if (results) results.style.display = 'none';
    }

    function removeCollaborator(id) {
        state.collaborators = state.collaborators.filter((c) => c.publicid !== id);
        renderCollaborators();
    }

    function renderCollaborators() {
        const container = $('collaborators-list');
        if (!container) return;
        container.innerHTML = state.collaborators
            .map((c) => `<span class="badge bg-primary p-2">${c.username} <i class="bi bi-x-circle cursor-pointer ms-1" onclick="GaleriaManager.removeCollaborator('${c.publicid}')"></i></span>`)
            .join('');
    }

    function togglePublicSection() {
        const section = $('collaborators-section');
        const check = $('config-is-public');
        if (section && check) section.style.display = check.checked ? 'none' : 'block';
    }

    // ==================== Exclusão e Utilitários ====================

    async function apiDelete(url, itemId, redirect) {
        try {
            const res = await fetch(url, { method: 'DELETE' });
            const json = await res.json();
            if (!json.success) throw new Error(json.message);

            if (redirect) {
                window.location.href = redirect;
            } else {
                state.data.items = state.data.items.filter((i) => i.publicid !== itemId);
                renderGrid();
            }
        } catch {
            alert('Falha na exclusão');
        }
    }

    async function deleteItem(id) {
        if (!(await confirm('Excluir esta mídia?'))) return;
        await apiDelete(`/api/galeria/${state.galleryId}/item/${id}`, id);
        if ($('edit-item-id')?.value === id) closeModals(false);
    }

    async function deleteGallery() {
        if (await confirm('Excluir a galeria INTEIRA?')) {
            await apiDelete(`/api/galeria/${state.galleryId}`, null, '/galerias');
        }
    }

    function copiarLink() {
        navigator.clipboard.writeText(window.location.href)
            .then(() => alert('Link copiado para a área de transferência!'))
            .catch(() => alert('Erro ao copiar link.'));
    }

    // ==================== Event Listeners ====================

    function setupEventListeners() {
        $('formUpload')?.addEventListener('submit', handleUpload);
        $('formEditItem')?.addEventListener('submit', handleEditItemSubmit);
        $('formConfig')?.addEventListener('submit', handleConfigSubmit);
        $('config-is-public')?.addEventListener('change', togglePublicSection);

        const debouncedPreview = UIUtils.debounce(applyPreview, 150);

        $('input-bg')?.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            $('flag-remove-bg').value = 'false';
            $('status-bg').classList.add('d-none');
            const previewDiv = e.target.closest('.mb-3')?.querySelector('.current-file-preview');
            if (previewDiv) previewDiv.style.display = 'none';
            clearPreviewBgUrl();
            state.previewBgUrl = URL.createObjectURL(file);
            applyPreview();
        });

        $('input-cover')?.addEventListener('change', (e) => {
            if (!e.target.files[0]) return;
            $('flag-remove-cover').value = 'false';
            $('status-cover').classList.add('d-none');
            const previewDiv = e.target.closest('.mb-3')?.querySelector('.current-file-preview');
            if (previewDiv) previewDiv.style.display = 'none';
        });

        document.querySelectorAll('.preview-trigger').forEach((el) => {
            if (el.type === 'file') return;
            el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', debouncedPreview);
        });
    }

    document.addEventListener('DOMContentLoaded', init);

    return {
        copiarLink,
        openUploadModal,
        toggleUploadType,
        openConfigModal,
        toggleRemove,
        removeCollaborator,
        toggleEditMode,
        saveLayout,
        openMedia,
        openEditItem,
        markRemoveCover,
        changeModalZ,
        deleteItem,
        deleteGallery,
        closeModals
    };
})();
