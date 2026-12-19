const { Op } = require("sequelize");
const { Post, PostMedia, PostLike, PostMention, User, Follow, Rodinha } = require("../models");
const { createNotification } = require("./notificationService");
const { obterIdsSeguindo } = require("./followService");
const { issueMediaTicket } = require("../utils/directUpload");
const { isHttpUrl } = require("../utils/sanitize");

const AUTHOR_ATTRS = ["username", "profileimage", "pronouns", "publicid"];
const USER_BASIC_ATTRS = ["username", "publicid"];
const FEED_TYPES = { [Op.in]: ["post", "repost", "reply"] };

const POST_INCLUDES = [
  { model: User, as: "author", attributes: AUTHOR_ATTRS },
  { model: PostMedia, as: "media" },
  { model: PostLike, as: "likes", include: [{ model: User, as: "user", attributes: USER_BASIC_ATTRS }] },
  { model: PostMention, as: "mentions", include: [{ model: User, as: "user", attributes: USER_BASIC_ATTRS }] },
  {
    model: Post,
    as: "parent",
    include: [
      { model: User, as: "author", attributes: AUTHOR_ATTRS },
      { model: PostMedia, as: "media" },
      { model: PostMention, as: "mentions", include: [{ model: User, as: "user", attributes: USER_BASIC_ATTRS }] },
      { model: Post, as: "parent", include: [{ model: User, as: "author", attributes: AUTHOR_ATTRS }] }
    ]
  }
];

// ==================== Helpers internos ====================

async function podeVerPost(post, userId) {
  if (!post || !post.isrodinha || post.authorUserId === userId) return Boolean(post);
  return Boolean(await Rodinha.findOne({ where: { userId: post.authorUserId, targetUserId: userId } }));
}

async function obterAutoresRodinhaVisiveis(userId) {
  const rows = await Rodinha.findAll({ where: { targetUserId: userId }, attributes: ["userId"] });
  return [...rows.map(r => r.userId), userId];
}

const filtroRodinha = (autoresVisiveis) => ({
  [Op.or]: [
    { isrodinha: false },
    { isrodinha: true, authorUserId: { [Op.in]: autoresVisiveis } }
  ]
});

function emitirAtualizacaoPost(io, post, payload) {
  if (!io || !post || post.isrodinha) return;
  if (post.author?.username) io.to(`profile_${post.author.username}`).emit("postUpdate", payload);
  io.to(`post_${post.publicid}`).emit("postUpdate", payload);
}

async function ajustarContadorPai(attachedPostId, type, delta) {
  const campo = (type === "repost" || type === "reply") ? "repostcount" : (type === "comment" ? "replycount" : null);
  if (!campo) return;
  if (delta > 0) await Post.increment(campo, { where: { id: attachedPostId } });
  else await Post.decrement(campo, { where: { id: attachedPostId } });
}

async function processarMencoes(post, content, autor, io) {
  const matches = content?.match(/@(\w+)/g);
  if (!matches) return;

  const uniqueUsernames = [...new Set(matches.map(u => u.toLowerCase()))];
  const mentionedUsers = await User.findAll({ where: { username: uniqueUsernames }, attributes: ["id"] });
  if (!mentionedUsers.length) return;

  await PostMention.bulkCreate(mentionedUsers.map(u => ({ postId: post.id, userId: u.id })));

  await Promise.all(mentionedUsers
    .filter(u => u.id !== autor.id)
    .map(u => createNotification({
      userId: u.id,
      type: "info",
      title: "Menção em Post",
      body: `${autor.username} mencionou você em um post`,
      link: `/${autor.username}/status/${post.publicid}`,
      io,
      socketType: "mention"
    }))
  );
}

async function notificarInteracaoPai(parentPostId, post, type, autor, fullPost, io) {
  const parentPost = await Post.findByPk(parentPostId, {
    include: [{ model: User, as: "author", attributes: ["username"] }]
  });
  if (!parentPost) return;

  if (io && !parentPost.isrodinha && !post.isrodinha) {
    emitirAtualizacaoPost(io, parentPost, {
      publicid: parentPost.publicid,
      replycount: parentPost.replycount,
      repostcount: parentPost.repostcount
    });
    io.to(`post_${parentPost.publicid}`).emit("newReply", fullPost);
  }

  if (parentPost.authorUserId === autor.id) return;

  const isRepostLike = type === "repost" || type === "reply";
  const bodyByType = {
    repost: `${autor.username} repostou seu post`,
    reply: `${autor.username} repostou seu post com comentário`
  };

  await createNotification({
    userId: parentPost.authorUserId,
    type: isRepostLike ? "postrepost" : "postcomment",
    title: isRepostLike ? "Novo Repost" : "Nova Resposta",
    body: bodyByType[type] || `${autor.username} respondeu ao seu post`,
    link: `/${autor.username}/status/${post.publicid}`,
    io,
    socketType: type
  });
}

// ==================== Casos de uso ====================

function emitirTicketMidia({ name, type, size } = {}) {
  return issueMediaTicket({ name, type, size, folder: "posts" });
}

async function criarPost(user, body = {}, io = null) {
  const { content, type, mediaUrls = [], attachedPostPublicId } = body;

  if (!content && (!Array.isArray(mediaUrls) || !mediaUrls.length) && type !== "repost") {
    return { status: 400, body: { error: "O post deve ter texto ou mídia" } };
  }
  if (content && content.length > 400) {
    return { status: 400, body: { error: "O texto deve ter no máximo 400 caracteres" } };
  }

  let attachedPostId = null;
  let isrodinha = Boolean(body.isrodinha);

  if (attachedPostPublicId) {
    const parentPost = await Post.findOne({ where: { publicid: attachedPostPublicId } });
    if (!parentPost) return { status: 404, body: { error: "Post referenciado não encontrado" } };
    if (!(await podeVerPost(parentPost, user.id))) {
      return { status: 403, body: { error: "Você não tem permissão para interagir com este post" } };
    }
    if (parentPost.isrodinha) {
      if (type === "repost") return { status: 403, body: { error: "Você não pode repostar um post de rodinha" } };
      isrodinha = true;
    }
    attachedPostId = parentPost.id;
  }

  const post = await Post.create({ authorUserId: user.id, content, attachedPostId, type, isrodinha });
  await User.increment("postcount", { where: { id: user.id } });
  if (attachedPostId) await ajustarContadorPai(attachedPostId, type, +1);

  if (Array.isArray(mediaUrls) && mediaUrls.length) {
    const validMedia = mediaUrls
      .filter(m => m && isHttpUrl(m.url))
      .slice(0, 10)
      .map(m => ({ postId: post.id, url: m.url, type: typeof m.type === "string" ? m.type.slice(0, 50) : "image/gif" }));
    if (validMedia.length) await PostMedia.bulkCreate(validMedia);
  }

  if (content) await processarMencoes(post, content, user, io);

  const fullPost = await Post.findByPk(post.id, { include: POST_INCLUDES });
  if (attachedPostId) await notificarInteracaoPai(attachedPostId, post, type, user, fullPost, io);

  if (io) {
    if (!post.isrodinha) {
      io.to(`profile_${user.username}`).emit("newPost", fullPost);
    } else {
      const members = await Rodinha.findAll({ where: { userId: user.id }, attributes: ["targetUserId"] });
      io.to(`user_${user.id}`).emit("newPost", fullPost);
      for (const m of members) io.to(`user_${m.targetUserId}`).emit("newPost", fullPost);
    }
  }

  return { status: 201, body: fullPost };
}

async function obterFeed(userId, query = {}) {
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));
  const offset = Math.max(0, parseInt(query.offset, 10) || 0);

  const [followingIds, autoresRodinha] = await Promise.all([
    obterIdsSeguindo(userId),
    obterAutoresRodinhaVisiveis(userId)
  ]);
  const rodinhaCond = filtroRodinha(autoresRodinha);

  const where = query.type === "following"
    ? { type: FEED_TYPES, authorUserId: { [Op.in]: followingIds }, ...rodinhaCond }
    : {
        [Op.and]: [
          { type: FEED_TYPES },
          rodinhaCond,
          { [Op.or]: [{ authorUserId: { [Op.in]: followingIds } }, { type: "post" }] }
        ]
      };

  const posts = await Post.findAll({ where, include: POST_INCLUDES, order: [["createdat", "DESC"]], limit, offset });
  return { status: 200, body: posts };
}

async function listarPostsUsuario(username, viewerId, query = {}) {
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 20));
  const offset = Math.max(0, parseInt(query.offset, 10) || 0);

  const user = await User.findOne({ where: { username }, attributes: ["id"] });
  if (!user) return { status: 404, body: { error: "Usuário não encontrado" } };

  const canViewRodinha = viewerId === user.id ||
    Boolean(await Rodinha.findOne({ where: { userId: user.id, targetUserId: viewerId } }));

  const where = { authorUserId: user.id, type: FEED_TYPES };
  if (!canViewRodinha) where.isrodinha = false;

  const posts = await Post.findAll({ where, include: POST_INCLUDES, order: [["createdat", "DESC"]], limit, offset });
  return { status: 200, body: posts };
}

async function listarRespostas(publicid, viewerId) {
  const parentPost = await Post.findOne({ where: { publicid } });
  if (!parentPost) return { status: 404, body: { error: "Post pai não encontrado" } };
  if (!(await podeVerPost(parentPost, viewerId))) {
    return { status: 403, body: { error: "Você não tem permissão para visualizar este post" } };
  }

  const autoresRodinha = await obterAutoresRodinhaVisiveis(viewerId);
  const replies = await Post.findAll({
    where: { attachedPostId: parentPost.id, type: { [Op.in]: ["comment", "reply"] }, ...filtroRodinha(autoresRodinha) },
    include: POST_INCLUDES,
    order: [["likecount", "DESC"], ["createdat", "ASC"]]
  });
  return { status: 200, body: replies };
}

async function obterPost(publicid, viewerId) {
  const post = await Post.findOne({ where: { publicid }, include: POST_INCLUDES });
  if (!post) return { status: 404, body: { error: "Post não encontrado." } };
  if (!(await podeVerPost(post, viewerId))) {
    return { status: 403, body: { error: "Você não tem permissão para visualizar este post" } };
  }

  const ancestry = [];
  let currentParentId = post.attachedPostId;
  for (let depth = 0; currentParentId && depth < 10; depth++) {
    const parent = await Post.findByPk(currentParentId, { include: POST_INCLUDES });
    if (!parent || !(await podeVerPost(parent, viewerId))) break;
    ancestry.unshift(parent);
    currentParentId = parent.attachedPostId;
  }

  return { status: 200, body: { ...post.toJSON(), ancestry } };
}

async function alternarCurtida(publicid, user, io = null) {
  const post = await Post.findOne({
    where: { publicid },
    include: [{ model: User, as: "author", attributes: ["username"] }]
  });
  if (!post) return { status: 404, body: { error: "Post não encontrado" } };
  if (!(await podeVerPost(post, user.id))) {
    return { status: 403, body: { error: "Você não tem permissão para curtir este post" } };
  }

  const existing = await PostLike.findOne({ where: { postId: post.id, userId: user.id } });
  const liked = !existing;

  if (existing) await existing.destroy();
  else await PostLike.create({ postId: post.id, userId: user.id });

  await post.reload();
  emitirAtualizacaoPost(io, post, { publicid: post.publicid, likecount: post.likecount });

  if (liked && post.authorUserId !== user.id) {
    await createNotification({
      userId: post.authorUserId,
      type: "info",
      title: "Nova Curtida",
      body: `${user.username} curtiu seu post.`,
      link: `/${post.author.username}/status/${post.publicid}`,
      io,
      socketType: "like",
      dedupe: true
    });
  }

  return { status: 200, body: { liked, likecount: post.likecount, publicid: post.publicid } };
}

async function deletarPost(publicid, user, io = null) {
  const post = await Post.findOne({ where: { publicid } });
  if (!post) return { status: 404, body: { error: "Post não encontrado" } };

  if (post.authorUserId !== user.id && user.roleId > 10) {
    return { status: 403, body: { error: "Você não tem permissão para deletar este post" } };
  }

  if (post.attachedPostId) {
    await ajustarContadorPai(post.attachedPostId, post.type, -1);
    const parent = await Post.findByPk(post.attachedPostId, {
      include: [{ model: User, as: "author", attributes: ["username"] }]
    });
    if (parent) {
      emitirAtualizacaoPost(io, parent, {
        publicid: parent.publicid,
        replycount: parent.replycount,
        repostcount: parent.repostcount
      });
    }
  }

  const author = await User.findByPk(post.authorUserId, { attributes: ["id", "username"] });
  if (author) await author.decrement("postcount");

  await post.destroy();
  if (io && author && !post.isrodinha) {
    io.to(`profile_${author.username}`).emit("postDeleted", post.publicid);
  }

  return { status: 200, body: { success: true, publicid: post.publicid } };
}

// ==================== Rodinha (Melhores Amigos) ====================

async function listarContatosRodinha(userId) {
  const [following, rodinha] = await Promise.all([
    Follow.findAll({
      where: { followerUserId: userId },
      include: [{ model: User, as: "followed", attributes: ["id", "username", "profileimage", "publicid"] }]
    }),
    Rodinha.findAll({ where: { userId }, attributes: ["targetUserId"] })
  ]);
  const rodinhaSet = new Set(rodinha.map(r => r.targetUserId));

  const contacts = following.map(f => ({
    username: f.followed.username,
    profileimage: f.followed.profileimage,
    publicid: f.followed.publicid,
    isRodinha: rodinhaSet.has(f.followed.id)
  }));
  return { status: 200, body: { contacts } };
}

async function salvarRodinha(userId, selectedPublicIds) {
  if (!Array.isArray(selectedPublicIds)) return { status: 400, body: { error: "Lista de usuários inválida" } };

  const targetUsers = selectedPublicIds.length
    ? await User.findAll({ where: { publicid: { [Op.in]: selectedPublicIds }, id: { [Op.ne]: userId } }, attributes: ["id"] })
    : [];

  await Rodinha.destroy({ where: { userId } });
  if (targetUsers.length) {
    await Rodinha.bulkCreate(targetUsers.map(u => ({ userId, targetUserId: u.id })));
  }
  return { status: 200, body: { message: "Rodinha salva com sucesso" } };
}

module.exports = {
  emitirTicketMidia,
  criarPost,
  obterFeed,
  listarPostsUsuario,
  listarRespostas,
  obterPost,
  alternarCurtida,
  deletarPost,
  listarContatosRodinha,
  salvarRodinha
};
