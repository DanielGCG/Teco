const { Op } = require("sequelize");
const { Blog, User, BlogApplause } = require("../models");
const { obterIdsSeguindo } = require("./followService");
const { isHttpUrl, isHexColor } = require("../utils/sanitize");

const VALID_BG_FILLS = new Set(["cover", "repeat", "contain"]);
const AUTHOR_ATTRS = ["username", "profileimage", "publicid", "roleId"];

const podeGerenciar = (blog, user) => blog.authorUserId === user.id || user.roleId <= 10;

function extrairTitulo(content) {
  const match = typeof content === "string" ? content.match(/^#\s+(.+)$/m) : null;
  return match ? match[1].trim() : null;
}

async function listarBlogs(user, query = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 10));
  const offset = (page - 1) * limit;
  const authorParam = typeof query.author === "string" ? query.author.trim() : "";

  let where = {};
  const authorInclude = { model: User, as: "author", attributes: AUTHOR_ATTRS };

  if (authorParam) {
    const cleanHandle = authorParam.replace(/^@/, "");
    authorInclude.where = {
      [Op.or]: [
        { publicid: authorParam },
        { username: { [Op.like]: `%${cleanHandle}%` } }
      ]
    };
  } else if (query.filter === "following" && user) {
    where = { authorUserId: { [Op.in]: await obterIdsSeguindo(user.id) } };
  }

  const { count, rows } = await Blog.findAndCountAll({
    where,
    include: [authorInclude],
    order: [["createdat", "DESC"]],
    limit,
    offset
  });

  return {
    status: 200,
    body: {
      success: true,
      blogs: rows,
      totalItems: count,
      totalPages: Math.ceil(count / limit),
      currentPage: page
    }
  };
}

async function obterBlog(publicid, user) {
  const blog = await Blog.findOne({
    where: { publicid },
    include: [{ model: User, as: "author", attributes: [...AUTHOR_ATTRS, "bio"] }]
  });
  if (!blog) return { status: 404, body: { success: false, message: "Blog não encontrado" } };

  const hasApplauded = user
    ? Boolean(await BlogApplause.findOne({ where: { blogId: blog.id, userId: user.id } }))
    : false;

  return { status: 200, body: { success: true, blog, hasApplauded } };
}

async function criarBlog(user, dados = {}) {
  const { content, backgroundurl, backgroundcolor, backgroundfill, fontcolor, fontfamily } = dados;
  if (!content) return { status: 400, body: { success: false, message: "Conteúdo é obrigatório" } };

  const title = extrairTitulo(content);
  if (!title) {
    return { status: 400, body: { success: false, message: 'O blog deve começar com um título (ex: "# Título")' } };
  }

  const blog = await Blog.create({
    title,
    content,
    authorUserId: user.id,
    backgroundurl: isHttpUrl(backgroundurl) ? backgroundurl : null,
    backgroundcolor: isHexColor(backgroundcolor) ? backgroundcolor.trim() : "#f4f4f4",
    backgroundfill: VALID_BG_FILLS.has(backgroundfill) ? backgroundfill : "cover",
    fontcolor: isHexColor(fontcolor) ? fontcolor.trim() : "#000000",
    fontfamily: typeof fontfamily === "string" ? fontfamily.slice(0, 60) : "Inter"
  });

  return { status: 201, body: { success: true, blog } };
}

async function atualizarBlog(publicid, user, dados = {}) {
  const blog = await Blog.findOne({ where: { publicid } });
  if (!blog) return { status: 404, body: { success: false, message: "Blog não encontrado" } };
  if (!podeGerenciar(blog, user)) return { status: 403, body: { success: false, message: "Sem permissão para editar" } };

  const { content, backgroundurl, backgroundcolor, backgroundfill, fontcolor, fontfamily, remove_background } = dados;

  if (content) {
    const title = extrairTitulo(content);
    if (!title) {
      return { status: 400, body: { success: false, message: 'O artigo deve começar com um título (ex: "# Título")' } };
    }
    blog.title = title;
    blog.content = content;
  }

  if (remove_background === "true" || remove_background === true) blog.backgroundurl = null;
  else if (isHttpUrl(backgroundurl)) blog.backgroundurl = backgroundurl;

  if (isHexColor(backgroundcolor)) blog.backgroundcolor = backgroundcolor.trim();
  if (VALID_BG_FILLS.has(backgroundfill)) blog.backgroundfill = backgroundfill;
  if (isHexColor(fontcolor)) blog.fontcolor = fontcolor.trim();
  if (fontfamily && typeof fontfamily === "string") blog.fontfamily = fontfamily.slice(0, 60);

  blog.updatedat = new Date();
  await blog.save();
  return { status: 200, body: { success: true, blog } };
}

async function deletarBlog(publicid, user) {
  const blog = await Blog.findOne({ where: { publicid } });
  if (!blog) return { status: 404, body: { success: false, message: "Blog não encontrado" } };
  if (!podeGerenciar(blog, user)) return { status: 403, body: { success: false, message: "Sem permissão para deletar" } };

  await blog.destroy();
  return { status: 200, body: { success: true, message: "Blog deletado com sucesso" } };
}

async function alternarAplauso(publicid, user) {
  if (!user) return { status: 401, body: { success: false, message: "Não autorizado" } };

  const blog = await Blog.findOne({ where: { publicid } });
  if (!blog) return { status: 404, body: { success: false, message: "Blog não encontrado" } };

  const existing = await BlogApplause.findOne({ where: { blogId: blog.id, userId: user.id } });
  if (existing) {
    await existing.destroy();
    return { status: 200, body: { success: true, message: "Aplauso removido", applauded: false } };
  }

  await BlogApplause.create({ blogId: blog.id, userId: user.id });
  return { status: 200, body: { success: true, message: "Artigo aplaudido", applauded: true } };
}

module.exports = {
  listarBlogs,
  obterBlog,
  criarBlog,
  atualizarBlog,
  deletarBlog,
  alternarAplauso
};
