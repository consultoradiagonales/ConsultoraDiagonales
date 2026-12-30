/* Inicio: horizontal por defecto; versión vertical en pantallas verticales de hasta 900px. */
(function () {
  const video = document.querySelector("[data-institutional-video]");
  if (!video) return;
  const stage = video.closest(".home-institucional-stage");
  const source = video.querySelector("source");
  const horizontal = { src: source.getAttribute("src"), poster: video.getAttribute("poster"), width: 1920, height: 1080 };
  const vertical = { src: video.dataset.verticalSrc, poster: video.dataset.verticalPoster, width: 1080, height: 1920 };
  const query = window.matchMedia("(orientation: portrait) and (max-width: 900px)");

  function apply() {
    // No cambiar de archivo si la persona ya empezó a verlo (p. ej., al girar el teléfono).
    if (!video.paused || video.currentTime > 0) return;
    const next = query.matches ? vertical : horizontal;
    stage.classList.toggle("is-vertical", query.matches);
    if (source.getAttribute("src") === next.src) return;
    source.setAttribute("src", next.src);
    video.poster = next.poster;
    video.width = next.width;
    video.height = next.height;
    video.load();
  }

  if (query.addEventListener) query.addEventListener("change", apply);
  else query.addListener(apply);
  apply();
})();
