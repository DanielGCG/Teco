/**
 * Sistema compartilhado de cartinhas
 * Funções e lógica reutilizável para recebidas, enviadas e favoritas
 */

class ModalCartinha {
    constructor() {
        this.ensureModalExists();
    }

    ensureModalExists() {
        if (document.getElementById('modalCartinhaGlobal')) return;

        document.body.insertAdjacentHTML('beforeend', `
            <div id="modalCartinhaGlobal" class="window window-modal cartinha-paper" style="width: 90%; max-width: 500px;">
                <div class="window-header">
                    <span id="modal-cartinha-title">Cartinha</span>
                    <button type="button" onclick="window.modalCartinha.fechar()">[Fechar]</button>
                </div>
                <div class="window-content d-flex flex-column gap-2 overflow-auto bg-transparent p-3" id="modal-cartinha-content" style="max-height: 400px;"></div>
                <hr class="m-0">
                <div class="d-flex justify-content-between gap-2 p-2 bg-transparent" id="modal-cartinha-footer"></div>
            </div>
            <div id="overlayCartinha" class="modal-overlay" onclick="window.modalCartinha.fechar()"></div>
        `);
    }

    abrir({ cartinha, usuario, tipo, acoes = [] }) {
        const content = document.getElementById('modal-cartinha-content');
        const footer = document.getElementById('modal-cartinha-footer');
        const title = document.getElementById('modal-cartinha-title');

        title.textContent = 'Cartinha';
        footer.innerHTML = '';

        const labelNome = tipo === 'enviadas' ? 'Para: ' : 'De: ';
        const assinatura = tipo === 'enviadas' ? 'Você' : `<a href="/${usuario.username}" class="fw-bold text-decoration-underline">${usuario.username}</a>`;

        if (cartinha.body === undefined) {
            content.innerHTML = '<div class="text-center p-4"><p class="fs-sm text-muted mb-0">Carregando conteúdo...</p></div>';

            fetch(`/api/cartinhas/${cartinha.publicid || cartinha.id}`, { credentials: 'include' })
                .then(res => res.json())
                .then(fullData => {
                    Object.assign(cartinha, fullData);
                    this.renderizarConteudoModal(cartinha, usuario, labelNome, assinatura, acoes);
                })
                .catch(() => {
                    content.innerHTML = '<div class="text-danger p-2 fs-sm">Erro ao carregar o conteúdo da cartinha.</div>';
                });
        } else {
            this.renderizarConteudoModal(cartinha, usuario, labelNome, assinatura, acoes);
        }

        document.getElementById('modalCartinhaGlobal').style.display = 'block';
        document.getElementById('overlayCartinha').style.display = 'block';
    }

    renderizarConteudoModal(cartinha, usuario, labelNome, assinatura, acoes) {
        const content = document.getElementById('modal-cartinha-content');
        const footer = document.getElementById('modal-cartinha-footer');

        const stampHtml = cartinha.stampUrl ? `
            <div class="flex-shrink-0 d-flex align-items-start justify-content-end" style="width: 80px;">
                <img src="${cartinha.stampUrl}" style="max-width: 80px; max-height: 80px; width: auto; height: auto; transform: rotate(5deg); filter: drop-shadow(2px 2px 3px rgba(0,0,0,0.3));">
            </div>
        ` : '';

        content.innerHTML = `
            <div class="d-flex gap-3 align-items-start">
                <div class="flex-grow-1 d-flex align-items-center gap-2" style="min-width: 0;">
                    <img src="${usuario.profileimage}" width="40" height="40" class="bevel-in flex-shrink-0">
                    <div style="min-width: 0;">
                        <div class="text-muted fs-sm">${labelNome}</div>
                        <div class="fw-bold text-break"><a href="/${usuario.username}" class="text-decoration-underline">${usuario.username}</a></div>
                    </div>
                </div>
                <div class="flex-grow-1" style="min-width: 0;">
                    <div class="text-muted fs-sm">Data de Envio:</div>
                    <div class="fw-bold fs-md">${UIUtils.formatarData(cartinha.createdat)}</div>
                </div>
                ${stampHtml}
            </div>

            <hr class="my-1">

            <div class="d-flex flex-column gap-1" style="min-width: 0;">
                <h4 class="m-0 text-break">${cartinha.title}</h4>
                <div class="bg-white bevel-in p-2 overflow-auto text-break" style="min-height: 120px; font-family: 'Times New Roman', Times, serif; font-size: 14px; line-height: 1.4; white-space: pre-wrap;">${cartinha.body || ''}</div>
                <div class="text-end fs-sm mt-1">
                    <span class="text-muted">Atenciosamente,</span><br>
                    <strong>${assinatura}</strong>
                </div>
            </div>
        `;

        const acoesDiv = document.createElement('div');
        acoesDiv.className = 'd-flex gap-1 flex-wrap';

        acoes.forEach(acao => {
            const btn = document.createElement('button');
            btn.type = 'button';
            const isDelete = acao.label.toLowerCase().includes('excluir') || acao.label.toLowerCase().includes('apagar');
            btn.className = isDelete ? 'btn btn-danger btn-sm' : 'btn btn-sm fw-bold';
            btn.textContent = acao.label;
            btn.onclick = () => {
                if (acao.callback) acao.callback(cartinha, usuario);
            };
            acoesDiv.appendChild(btn);
        });

        const btnFechar = document.createElement('button');
        btnFechar.type = 'button';
        btnFechar.className = 'btn btn-sm';
        btnFechar.textContent = 'Fechar';
        btnFechar.onclick = () => this.fechar();

        footer.appendChild(acoesDiv);
        footer.appendChild(btnFechar);
    }

    fechar() {
        const mEl = document.getElementById('modalCartinhaGlobal');
        const oEl = document.getElementById('overlayCartinha');
        if (mEl) mEl.style.display = 'none';
        if (oEl) oEl.style.display = 'none';
    }

    abrirEdicao(cartinha, callback) {
        const title = document.getElementById('modal-cartinha-title');
        const content = document.getElementById('modal-cartinha-content');
        const footer = document.getElementById('modal-cartinha-footer');

        title.textContent = 'Editar Cartinha';
        footer.innerHTML = '';

        content.innerHTML = `
            <div class="d-flex flex-column gap-2">
                <h4 class="m-0">Informações</h4>
                <div>
                    <label for="edit-titulo" class="form-label fs-sm fw-bold mb-1">Assunto:</label>
                    <input type="text" id="edit-titulo" class="form-control form-control-sm" value="${cartinha.title}">
                </div>
                <div>
                    <label for="edit-conteudo" class="form-label fs-sm fw-bold mb-1">Mensagem:</label>
                    <textarea id="edit-conteudo" rows="8" class="form-control form-control-sm">${cartinha.body || ''}</textarea>
                </div>
            </div>
        `;

        const btnSalvar = document.createElement('button');
        btnSalvar.type = 'button';
        btnSalvar.className = 'btn btn-primary btn-sm fw-bold';
        btnSalvar.textContent = 'Salvar Alterações';
        btnSalvar.onclick = () => {
            const nT = document.getElementById('edit-titulo').value;
            const nC = document.getElementById('edit-conteudo').value;
            if (callback) callback(nT, nC);
        };

        const btnCancelar = document.createElement('button');
        btnCancelar.type = 'button';
        btnCancelar.className = 'btn btn-sm';
        btnCancelar.textContent = 'Cancelar';
        btnCancelar.onclick = () => this.abrir({ cartinha, usuario: window.usuarioCacheEdicao || {}, tipo: window.tipoCartinhas });

        footer.appendChild(btnSalvar);
        footer.appendChild(btnCancelar);

        document.getElementById('modalCartinhaGlobal').style.display = 'block';
        document.getElementById('overlayCartinha').style.display = 'block';
    }
}

window.modalCartinha = new ModalCartinha();

function renderizarGridCartinhas(dataResponse, containerSelector = '#cartas-grid', hooks = {}) {
    const container = document.querySelector(containerSelector);
    if (!container) return;

    let usuarios = Array.isArray(dataResponse) ? dataResponse : dataResponse.data;
    let page = dataResponse.page || 1;
    let totalPages = dataResponse.totalPages || 1;

    let cartinhas = [];
    usuarios.forEach(u => u.cartinhas.forEach(c => cartinhas.push({ ...c, usuario: u })));
    cartinhas.sort((a, b) => new Date(b.createdat) - new Date(a.createdat));

    if (cartinhas.length === 0) {
        document.getElementById('sem-cartinhas').style.display = 'block';
        document.getElementById('cartinhas-container').style.display = 'none';
        return;
    }

    const isEnviadas = window.tipoCartinhas === 'enviadas';
    const isRecebidas = window.tipoCartinhas === 'recebidas';

    const btnAnt = `<button class="btn btn-sm" onclick="mudarPaginaCartinhas(${page - 1})" ${page <= 1 ? 'disabled' : ''}>&lt; Ant</button>`;
    const btnProx = `<button class="btn btn-sm" onclick="mudarPaginaCartinhas(${page + 1})" ${page >= totalPages ? 'disabled' : ''}>Prox &gt;</button>`;
    const spanPag = `<span class="fs-sm">Pág ${page}/${totalPages}</span>`;
    const paginacaoHtml = `<div class="d-flex align-items-center justify-content-between gap-2 my-1">${btnAnt}${spanPag}${btnProx}</div>`;

    let toolsHtml = `
        <div class="bevel-out p-1 mb-2 d-flex align-items-center gap-2" style="background: var(--bg-page);">
            <input type="checkbox" id="chk-todas-cartinhas" onchange="toggleSelectAllCartinhas(this.checked)">
            <label for="chk-todas-cartinhas" class="fs-sm mb-0" style="cursor: pointer;">Todas</label>
            <div style="border-left: 1px solid var(--border-dark); height: 15px;"></div>
    `;

    if (isRecebidas) {
        toolsHtml += `
            <button class="btn btn-xs" onclick="executarAcaoEmLoteCartinhas('lida')">Lida</button>
            <button class="btn btn-xs" onclick="executarAcaoEmLoteCartinhas('nao-lida')">Não Lida</button>
        `;
    }

    toolsHtml += `
            <button class="btn btn-xs text-danger ms-auto" onclick="executarAcaoEmLoteCartinhas('delete')">Excluir</button>
        </div>
    `;

    container.innerHTML = `
        ${paginacaoHtml}
        ${toolsHtml}
        <div class="d-flex flex-column gap-1">
            ${cartinhas.map(c => `
                <div class="cartinha-row bevel-in" onclick="window.cartinhasHooks?.abrirCartinha('${c.publicid || c.id}')">
                    <div class="me-2 d-flex align-items-center" onclick="event.stopPropagation()">
                        <input type="checkbox" class="chk-cartinha" value="${c.publicid || c.id}">
                    </div>
                    <img src="${c.usuario.profileimage}" width="32" height="32" class="border me-2 flex-shrink-0">
                    ${c.stampUrl ? `
                    <div class="me-2 d-flex align-items-center justify-content-center">
                        <img src="${c.stampUrl}" style="height: 24px; width: auto; max-width: 50px; transform: rotate(5deg); filter: drop-shadow(1px 1px 2px rgba(0,0,0,0.2));" title="Esta cartinha tem um selo!">
                    </div>
                    ` : ''}
                    <div class="flex-grow-1 overflow-hidden">
                        <div class="fs-sm text-muted mb-1">
                            ${isEnviadas ? 'Para:' : 'De:'} <b>${c.usuario.username}</b>
                            ${!c.isread && !isEnviadas ? '<span class="badge bg-danger ms-1">NOVO</span>' : ''}
                        </div>
                        <div class="fw-bold fs-md text-truncate" style="color: var(--color-accent);">
                            ${c.isfavorited ? '<i class="bi bi-star-fill text-warning me-1"></i>' : ''}${c.title || '(Sem assunto)'}
                        </div>
                    </div>
                    <div class="text-end ms-2 d-flex flex-column align-items-end justify-content-between">
                        <div class="fs-xs text-muted mb-1">${UIUtils.formatarData(c.createdat)}</div>
                        <button type="button" class="btn btn-xs">Abrir</button>
                    </div>
                </div>
            `).join('')}
        </div>
        ${paginacaoHtml}
    `;

    window.cartinhasHooks = hooks;
    document.getElementById('cartinhas-container').style.display = 'block';
    document.getElementById('sem-cartinhas').style.display = 'none';
}

function mudarPaginaCartinhas(newPage) {
    if (typeof window.carregarCartinhas === 'function') {
        window.carregarCartinhas(newPage);
    }
}

function toggleSelectAllCartinhas(checked) {
    document.querySelectorAll('.chk-cartinha').forEach(chk => chk.checked = checked);
}

async function executarAcaoEmLoteCartinhas(acao) {
    const selecionados = Array.from(document.querySelectorAll('.chk-cartinha:checked')).map(chk => chk.value);
    if (selecionados.length === 0) {
        window.alert('Selecione pelo menos uma cartinha.');
        return;
    }

    if (acao === 'delete') {
        const conf = await confirm(`Excluir ${selecionados.length} cartinha(s)?`);
        if (!conf) return;
    }

    try {
        const res = await fetch(`/api/cartinhas/batch/${acao}`, {
            method: acao === 'delete' ? 'DELETE' : 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ids: selecionados }),
            credentials: 'include'
        });

        if (!res.ok) throw new Error();
        if (typeof window.carregarCartinhas === 'function') window.carregarCartinhas(window.currentPage || 1);
    } catch (e) {
        window.alert('Erro ao processar', true);
    }
}

const encontrarCartinha = (id, usuarios) => {
    for (const u of usuarios) {
        const c = u.cartinhas.find(x => (x.publicid || x.id) == id);
        if (c) return c;
    }
    return null;
};

const encontrarUsuarioPorCartinha = (id, usuarios) => {
    for (const u of usuarios) {
        if (u.cartinhas.some(x => (x.publicid || x.id) == id)) return u;
    }
    return null;
};

async function toggleFavoritoCommon(id, usuarios = []) {
    try {
        const res = await fetch(`/api/cartinhas/${id}/toggle-favorito`, { method: 'POST', credentials: 'include' });
        const data = await res.json();
        const c = encontrarCartinha(id, usuarios);
        if (c) c.isfavorited = data.isfavorited;
    } catch (e) { window.alert('Erro ao favoritar', true); }
}

function iniciarListaCartinhas(tipo) {
    window.tipoCartinhas = tipo;
    let dataCache = [];

    const confirmDel = async (id, msg) => {
        if (!await confirm(msg)) return;
        try {
            const res = await fetch(`/api/cartinhas/${id}`, { method: 'DELETE', credentials: 'include' });
            if (res.ok) {
                window.modalCartinha.fechar();
                window.carregarCartinhas(window.currentPage || 1);
            }
        } catch { await alert('Erro ao excluir', true); }
    };

    const toggleFav = async (id, askConfirm = false) => {
        if (askConfirm && !await confirm('Desfavoritar esta mensagem?')) return;
        await toggleFavoritoCommon(id, dataCache);
        window.modalCartinha.fechar();
        window.carregarCartinhas(window.currentPage || 1);
    };

    window.carregarCartinhas = async function (page = 1) {
        window.currentPage = page;
        const l = document.getElementById('loading');
        const container = document.getElementById('cartinhas-container');
        const empty = document.getElementById('sem-cartinhas');

        try {
            const res = await fetch(`/api/cartinhas/${tipo}?page=${page}`, { credentials: 'include' });
            if (!res.ok) throw new Error();
            const dataResponse = await res.json();
            const raw = dataResponse.data || [];

            if (tipo === 'favoritas') {
                const grouped = {};
                raw.forEach(c => {
                    const rid = c.remetente?.publicid || 'anon';
                    if (!grouped[rid]) grouped[rid] = { ...c.remetente, userId: rid, cartinhas: [] };
                    grouped[rid].cartinhas.push(c);
                });
                dataCache = Object.values(grouped);
            } else {
                dataCache = raw;
            }

            l.style.display = 'none';
            if (dataCache.length === 0 && page === 1) {
                empty.style.display = 'block';
                container.style.display = 'none';
                return;
            }

            empty.style.display = 'none';
            container.style.display = 'block';

            renderizarGridCartinhas({ ...dataResponse, data: dataCache }, '#cartas-grid', {
                abrirCartinha: (id) => {
                    const c = encontrarCartinha(id, dataCache);
                    const u = encontrarUsuarioPorCartinha(id, dataCache);
                    if (!c || !u) return;

                    let acoes;
                    if (tipo === 'enviadas') {
                        window.usuarioCacheEdicao = u;
                        acoes = [
                            { label: 'Excluir', callback: () => confirmDel(id, 'Excluir esta carta permanentemente?') },
                            { label: 'Editar', callback: () => {
                                window.modalCartinha.abrirEdicao(c, async (novoTitulo, novoConteudo) => {
                                    try {
                                        const r = await fetch(`/api/cartinhas/${id}`, {
                                            method: 'PUT', headers: { 'Content-Type': 'application/json' },
                                            credentials: 'include', body: JSON.stringify({ title: novoTitulo, body: novoConteudo })
                                        });
                                        if (r.ok) {
                                            window.modalCartinha.fechar();
                                            window.carregarCartinhas(window.currentPage || 1);
                                        }
                                    } catch { await alert('Erro ao salvar', true); }
                                });
                            }}
                        ];
                    } else {
                        if (tipo === 'recebidas' && !c.isread) {
                            fetch(`/api/cartinhas/${id}/lida`, { method: 'PUT', credentials: 'include' });
                            c.isread = true;
                        }
                        acoes = [
                            { label: 'Responder', callback: () => { location.href = `/cartinhas/escrever?para=${u.userId}&nome=${u.username}`; } },
                            { label: tipo === 'favoritas' ? 'Remover Favorito' : (c.isfavorited ? 'Desfavoritar' : 'Favoritar'), callback: () => toggleFav(id, tipo === 'favoritas') },
                            { label: 'Excluir', callback: () => confirmDel(id, tipo === 'favoritas' ? 'Excluir esta favorita permanentemente?' : 'Excluir esta recebida?') }
                        ];
                    }

                    window.modalCartinha.abrir({ tipo, cartinha: c, usuario: u, acoes });
                }
            });
        } catch {
            l.innerHTML = '<div class="text-danger text-center">Erro ao carregar mensagens.</div>';
        }
    };

    document.addEventListener('DOMContentLoaded', () => window.carregarCartinhas(1));
}
