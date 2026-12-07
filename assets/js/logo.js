// Appends the current section to the logo (params.logo.logoCursorPathname).

(function () {
  const logo = document.querySelector(".logo__pathname");
  if (!logo) return;

  window.addEventListener("load", () => {
    // One case for escapes: URL() writes /caf%C3%A9/, the theme's links /caf%c3%a9/.
    const norm = (s) => s.replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase());
    const home = logo.dataset.base || logo.closest("a").href;
    const base = norm(new URL(home, window.location.href).pathname.replace(/[^/]*$/, ""));
    // uglyURLs: the home is .../index.html, a top-level page .../about.html.
    const path = norm(window.location.pathname.replace(/\/index\.html$/, "/"));
    const rest = path.startsWith(base) ? path.slice(base.length) : path.replace(/^\//, "");
    const section = (rest.split("/").filter(Boolean)[0] || "").replace(/\.html$/, "");
    let text = section;
    try { text = decodeURIComponent(section); } catch { /* leave it encoded */ }
    logo.textContent += text;
  });
})();
