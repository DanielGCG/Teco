/**
 * Wrapper padrão para rotas que delegam a serviços no formato { status, body }.
 */
function createHandler(tag, fallbackBody = { error: "Erro interno no servidor." }) {
  return (fn) => async (req, res) => {
    try {
      const { status = 200, body } = await fn(req);
      return res.status(status).json(body);
    } catch (err) {
      console.error(`[${tag}] Erro interno:`, err);
      return res.status(500).json(fallbackBody);
    }
  };
}

module.exports = { createHandler };
