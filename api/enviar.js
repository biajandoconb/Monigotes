// Vercel Function: recibe reservas e historias, te avisa a ti y da las gracias a quien reserva.
// Variables de entorno (Vercel → Settings → Environment Variables):
//   GMAIL_USER          la cuenta de Gmail que envía (y recibe los avisos)
//   GMAIL_APP_PASSWORD  contraseña de aplicación de esa cuenta (no la contraseña normal)
//   AVISOS_A            opcional: otro correo donde quieres recibir los avisos
//   BLOB_STORE_ID (o BLOB_READ_WRITE_TOKEN)  las pone Vercel sola al conectar un almacén Blob privado
//                          al proyecto: cada reserva se guarda ahí como reservas/<correo>.json
const nodemailer = require('nodemailer');
const { put } = require('@vercel/blob');

// Guarda la reserva en Vercel Blob. Un archivo por correo: si alguien se apunta dos veces, no se duplica.
async function guardarReserva(email, cuando) {
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) return false;
  const datos = { email, fecha: new Date().toISOString(), fecha_es: cuando, acepta_avisos: true };
  await put(`reservas/${encodeURIComponent(email.toLowerCase())}.json`, JSON.stringify(datos, null, 2), {
    access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
  return true;
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const okEmail = e => typeof e === 'string' && e.length < 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

function plantilla(sitio, titulo, parrafos) {
  return `<!DOCTYPE html><html lang="es"><body style="margin:0;background:#fbf4e8;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#2c0c42">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fffaf1;border:3px solid #f6b028;border-radius:18px">
<tr><td style="padding:28px 28px 8px" align="center"><img src="${sitio}/img/portada_correo.jpg?v=20261222" width="340" alt="Monigotes" style="display:block;width:340px;max-width:100%;border-radius:12px"></td></tr>
<tr><td style="padding:12px 28px 4px"><h1 style="margin:0;font-size:28px;line-height:1.15;text-transform:uppercase;color:#2c0c42">${titulo}</h1></td></tr>
<tr><td style="padding:8px 28px 24px;font-size:16px;line-height:1.55">${parrafos.map(p => `<p style="margin:0 0 14px">${p}</p>`).join('')}</td></tr>
<tr><td style="padding:14px 28px;background:#2c0c42;border-radius:0 0 14px 14px;color:#ffd35c;font-size:13px" align="center">Monigotes · Negocia, traiciona y pelea por los fragmentos</td></tr>
</table></td></tr></table></body></html>`;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ ok: false });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  if (b.botcheck) return res.status(200).json({ ok: true }); // bot: fingimos que ha ido bien
  const { GMAIL_USER, GMAIL_APP_PASSWORD, AVISOS_A } = process.env;
  const cuando = new Date().toLocaleString('es-ES', { timeZone: 'Europe/Madrid' });

  // Las reservas se guardan primero, para no perder ningún correo aunque falle el envío.
  let guardada = false;
  if (b.tipo === 'reservas') {
    if (!okEmail(b.email)) return res.status(400).json({ ok: false, error: 'email' });
    if (b.acepta !== true) return res.status(400).json({ ok: false, error: 'consentimiento' });
    try { guardada = await guardarReserva(b.email.trim(), cuando); }
    catch (e) { console.error('No se pudo guardar la reserva', e); }
  }

  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) {
    console.error('Faltan GMAIL_USER o GMAIL_APP_PASSWORD');
    return guardada ? res.status(200).json({ ok: true }) : res.status(500).json({ ok: false, error: 'sin-config' });
  }
  const sitio = `https://${req.headers['x-forwarded-host'] || req.headers.host}`;
  const t = nodemailer.createTransport({ service: 'gmail', auth: { user: GMAIL_USER.trim(), pass: GMAIL_APP_PASSWORD.replace(/\s+/g, '') } });
  const de = `"Monigotes" <${GMAIL_USER}>`, para = AVISOS_A || GMAIL_USER;

  try {
    if (b.tipo === 'reservas') {
      await t.sendMail({ from: de, to: para, replyTo: b.email, subject: `Nueva reserva: ${b.email}`,
        text: `Nueva reserva en la web de Monigotes.\n\nCorreo: ${b.email}\nFecha: ${cuando}\nAcepta recibir avisos y novedades: sí\nGuardada en la lista: ${guardada ? 'sí' : 'NO (revisa el almacén Blob en Vercel)'}` });
      await t.sendMail({ from: de, to: b.email, subject: 'Estás dentro. Nadie más lo sabe (aún).',
        text: `¡Hola!\n\nGracias por fiarte de Monigotes. Sabemos que fiarte no es lo tuyo, así que lo valoramos el doble.\n\nYa estás en la lista de espera: en cuanto tengamos unidades, serás de los primeros en enterarte. Palabra de monigote (y esta sí la cumplimos).\n\nMientras tanto, ve calentando: piensa bien a quién le vas a jurar lealtad eterna… y a quién se la vas a romper en el segundo turno.\n\nNos vemos en la mesa,\nEl equipo de Monigotes\n\nPD: Si no te has apuntado tú, ignora este correo. Alguien te ha querido liar, que es muy de Monigotes.`,
        html: plantilla(sitio, 'Estás dentro, traidor', [
          '¡Hola!',
          'Gracias por fiarte de <b>Monigotes</b>. Sabemos que fiarte no es lo tuyo, así que lo valoramos el doble.',
          'Ya estás en la <b>lista de espera</b>: en cuanto tengamos unidades, serás de los primeros en enterarte. Palabra de monigote (y esta sí la cumplimos).',
          'Mientras tanto, ve calentando: piensa bien a quién le vas a jurar lealtad eterna… y a quién se la vas a romper en el segundo turno.',
          'Nos vemos en la mesa,<br><b>El equipo de Monigotes</b>',
          `<span style="font-size:13px;color:#5b4470">PD: Si no te has apuntado tú, ignora este correo. Alguien te ha querido liar, que es muy de Monigotes.</span>`]) });
    } else if (b.tipo === 'traiciones') {
      const texto = String(b.texto || '').trim().slice(0, 500), apodo = String(b.apodo || '').trim().slice(0, 40);
      if (texto.length < 15 || b.publicar !== true) return res.status(400).json({ ok: false, error: 'texto' });
      await t.sendMail({ from: de, to: para, subject: `Nueva traición para el muro${apodo ? ' (' + apodo + ')' : ''}`,
        text: `${texto}\n\n— ${apodo || 'Anónimo'}\n\nFecha: ${cuando}\nAutoriza a publicarla en la web y redes: sí` });
    } else return res.status(400).json({ ok: false });
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    if (guardada) return res.status(200).json({ ok: true }); // está guardada aunque el correo haya fallado
    return res.status(502).json({ ok: false, error: 'correo' });
  }
};
