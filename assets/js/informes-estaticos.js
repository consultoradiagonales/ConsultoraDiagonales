// Generado por scripts/publicar-notas.mjs. No editar a mano.
// Radiografias publicadas como archivo del sitio: Storage entrega los HTML como
// text/plain y sus enlaces firmados vencen, asi que la tarjeta "Informe completo"
// apunta directo a estos archivos. Clave: id de la radiografia en Supabase.
// No se publica ninguna ruta heredada sin confirmar su estado actual.
window.CD_INFORMES_ESTATICOS = {};

window.informeEstatico = function informeEstatico(reportId) {
  return (window.CD_INFORMES_ESTATICOS || {})[String(reportId || "")] || null;
};
