const { Resend } = require("resend");

const resend = process.env.RESEND_API_KEY ? new Resend(process.env.RESEND_API_KEY) : null;
const FROM_ADDRESS = "Teco <noreply@sitedoboteco.com.br>";

const isEmailConfigured = () => Boolean(resend);
const escapeEmailText = (val) => String(val || "").replace(/[<>&"']/g, "");

async function enviarEmail({ to, subject, html }) {
  if (!resend) return { error: new Error("Serviço de e-mail não configurado no servidor.") };
  return resend.emails.send({ from: FROM_ADDRESS, to, subject, html });
}

module.exports = { isEmailConfigured, enviarEmail, escapeEmailText };
