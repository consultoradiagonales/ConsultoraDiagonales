(function () {
  const endpoint = `${window.CD_SUPABASE?.url || ""}/functions/v1/home-social`;
  const link = document.querySelector("[data-home-social-link]");
  const embed = document.querySelector("[data-home-social-embed]");
  if (!endpoint || !link || !embed) return;

  fetch(endpoint, { cache: "no-store" })
    .then((response) => response.ok ? response.json() : null)
    .then((data) => {
      if (!data?.url || !data?.embed_url) return;
      link.href = data.url;
      link.textContent = data.kind === "reel" ? "Ver reel en Instagram →" : "Ver publicación en Instagram →";
      embed.src = data.embed_url;
      embed.title = `${data.kind === "reel" ? "Reel" : "Publicación"} de Instagram de Consultora Diagonales`;
    })
    .catch(() => null);
})();
