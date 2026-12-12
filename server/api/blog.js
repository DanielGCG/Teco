const express = require('express');
const { Blog, User, Follow, BlogApplause } = require("../models");
const { Op } = require('sequelize');
const { isHttpUrl, isHexColor } = require('../utils/sanitize');
const router = express.Router();

// GET /api/blog
router.get('/', async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit) || 10));
        const offset = (page - 1) * limit;
        const filter = req.query.filter || 'all'; // 'all' ou 'following'
        const authorParam = typeof req.query.author === 'string' ? req.query.author.trim() : '';

        let whereClause = {};
        const authorInclude = {
            model: User,
            as: 'author',
            attributes: ['username', 'profileimage', 'publicid', 'roleId']
        };

        if (authorParam) {
            const cleanHandle = authorParam.replace(/^@/, '');
            authorInclude.where = {
                [Op.or]: [
                    { publicid: authorParam },
                    { username: { [Op.like]: `%${cleanHandle}%` } }
                ]
            };
        } else if (filter === 'following' && req.user) {
            const follows = await Follow.findAll({
                where: { followerUserId: req.user.id },
                attributes: ['followedUserId']
            });
            const followedIds = follows.map(f => f.followedUserId);
            followedIds.push(req.user.id);
            whereClause = { authorUserId: { [Op.in]: followedIds } };
        }

        const { count, rows } = await Blog.findAndCountAll({
            where: whereClause,
            include: [authorInclude],
            order: [['createdat', 'DESC']],
            limit,
            offset
        });

        res.json({
            success: true,
            blogs: rows,
            totalItems: count,
            totalPages: Math.ceil(count / limit),
            currentPage: page
        });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao buscar blogs' });
    }
});

// GET /api/blog/:publicid
router.get('/:publicid', async (req, res) => {
    try {
        const blog = await Blog.findOne({
            where: { publicid: req.params.publicid },
            include: [{ model: User, as: 'author', attributes: ['username', 'profileimage', 'publicid', 'roleId', 'bio'] }]
        });

        if (!blog) return res.status(404).json({ success: false, message: 'Blog não encontrado.' });
        let hasApplauded = false;
        if (req.user) {
            const applause = await BlogApplause.findOne({ where: { blogId: blog.id, userId: req.user.id } });
            if (applause) hasApplauded = true;
        }

        res.json({ success: true, blog, hasApplauded });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao buscar blog' });
    }
});

// POST /api/blog (Criar blog)
router.post('/', async (req, res) => {
    try {
        const { content, backgroundcolor, backgroundfill, fontcolor, fontfamily } = req.body;
        
        if (!content) {
            return res.status(400).json({ success: false, message: 'Conteúdo é obrigatório.' });
        }

        const titleMatch = content.match(/^#\s+(.+)$/m);
        if (!titleMatch) {
            return res.status(400).json({ success: false, message: 'O artigo deve começar com um título (ex: "# Título").' });
        }
        const title = titleMatch[1].trim();

        const backgroundurl = isHttpUrl(req.body.backgroundurl) ? req.body.backgroundurl : null;

        const blog = await Blog.create({
            title,
            content,
            authorUserId: req.user.id,
            backgroundurl,
            backgroundcolor: isHexColor(backgroundcolor) ? backgroundcolor.trim() : '#f4f4f4',
            backgroundfill: ['cover', 'repeat', 'contain'].includes(backgroundfill) ? backgroundfill : 'cover',
            fontcolor: isHexColor(fontcolor) ? fontcolor.trim() : '#000000',
            fontfamily: typeof fontfamily === 'string' ? fontfamily.slice(0, 60) : 'Inter'
        });

        res.status(201).json({ success: true, blog });
    } catch (error) {
        console.error('[Blog] Erro ao criar blog:', error);
        res.status(500).json({ success: false, message: 'Erro ao criar blog' });
    }
});

// PUT /api/blog/:publicid
router.put('/:publicid', async (req, res) => {
    try {
        const { content, backgroundcolor, backgroundfill, fontcolor, fontfamily, remove_background } = req.body;
        const blog = await Blog.findOne({ where: { publicid: req.params.publicid } });

        if (!blog) return res.status(404).json({ success: false, message: 'Blog não encontrado.' });
        
        if (blog.authorUserId !== req.user.id && req.user.roleId > 10) {
            return res.status(403).json({ success: false, message: 'Sem permissão para editar.' });
        }

        if (content) {
            const titleMatch = content.match(/^#\s+(.+)$/m);
            if (!titleMatch) {
                return res.status(400).json({ success: false, message: 'O artigo deve começar com um título (ex: "# Título").' });
            }
            blog.title = titleMatch[1].trim();
            blog.content = content;
        }

        if (remove_background === 'true' || remove_background === true) {
            blog.backgroundurl = null;
        } else if (isHttpUrl(req.body.backgroundurl)) {
            blog.backgroundurl = req.body.backgroundurl;
        }

        if (isHexColor(backgroundcolor)) blog.backgroundcolor = backgroundcolor.trim();
        if (['cover', 'repeat', 'contain'].includes(backgroundfill)) blog.backgroundfill = backgroundfill;
        if (isHexColor(fontcolor)) blog.fontcolor = fontcolor.trim();
        if (fontfamily && typeof fontfamily === 'string') blog.fontfamily = fontfamily.slice(0, 60);

        blog.updatedat = new Date();

        await blog.save();

        res.json({ success: true, blog });
    } catch (error) {
        console.error('[Blog] Erro ao atualizar blog:', error);
        res.status(500).json({ success: false, message: 'Erro ao atualizar blog' });
    }
});

// DELETE /api/blog/:publicid
router.delete('/:publicid', async (req, res) => {
    try {
        const blog = await Blog.findOne({ where: { publicid: req.params.publicid } });

        if (!blog) return res.status(404).json({ success: false, message: 'Blog não encontrado.' });

        if (blog.authorUserId !== req.user.id && req.user.roleId > 10) {
            return res.status(403).json({ success: false, message: 'Sem permissão para deletar.' });
        }

        await blog.destroy();
        res.json({ success: true, message: 'Blog deletado com sucesso.' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao deletar blog' });
    }
});

// POST /api/blog/:publicid/applause (Alternável)
router.post('/:publicid/applause', async (req, res) => {
    try {
        if (!req.user) return res.status(401).json({ success: false, message: 'Não autorizado.' });

        const blog = await Blog.findOne({ where: { publicid: req.params.publicid } });
        if (!blog) return res.status(404).json({ success: false, message: 'Blog não encontrado.' });

        const existingApplause = await BlogApplause.findOne({
            where: { blogId: blog.id, userId: req.user.id }
        });

        if (existingApplause) {
            await existingApplause.destroy();
            res.json({ success: true, message: 'Aplauso removido.', applauded: false });
        } else {
            await BlogApplause.create({ blogId: blog.id, userId: req.user.id });
            res.json({ success: true, message: 'Artigo aplaudido.', applauded: true });
        }
    } catch (error) {
        res.status(500).json({ success: false, message: 'Erro ao processar aplauso' });
    }
});

module.exports = router;
