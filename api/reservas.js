// Vercel Function: descarga la lista de reservas en CSV (para abrir en Excel o Google Sheets).
// Uso: https://<tu-dominio>/api/reservas?clave=<LISTA_CLAVE>
// Variables de entorno: LISTA_CLAVE (una contraseña larga que solo sepas tú) y el almacén Blob conectado (BLOB_STORE_ID o BLOB_READ_WRITE_TOKEN).
const { list } = require('@vercel/blob');

module.exports = async (req, res) => {
  const clave = process.env.LISTA_CLAVE;
  if (!clave || req.query.clave !== clave) return res.status(404).send('No encontrado');
  if (!process.env.BLOB_STORE_ID && !process.env.BLOB_READ_WRITE_TOKEN) return res.status(500).send('Falta conectar el almacén Blob');

  const filas = [];
  let cursor;
  do {
    const r = await list({ prefix: 'reservas/', cursor, limit: 1000 });
    for (const b of r.blobs) {
      const email = decodeURIComponent(b.pathname.slice('reservas/'.length).replace(/\.json$/, ''));
      filas.push([email, new Date(b.uploadedAt).toLocaleString('es-ES', { timeZone: 'Europe/Madrid' })]);
    }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);

  filas.sort((a, b) => a[0].localeCompare(b[0]));
  const csv = '\ufeffcorreo;fecha\n' + filas.map(f => f.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n') + '\n';
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="reservas-monigotes.csv"');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(csv);
};
