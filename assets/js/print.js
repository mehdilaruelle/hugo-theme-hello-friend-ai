// _print.scss prints an outbound link's URL after it. Not where the text already
// is that URL, nor for this site's own pages written absolute (canonifyURLs).

(function () {
  // Drops the scheme and the path's trailing slash, never one in the query or fragment.
  const bare = (s) => s.trim().replace(/^([a-z][a-z0-9+.-]*:)?\/\//i, "").replace(/^([^?#]*?)\/(?=[?#]|$)/, "$1");

  window.addEventListener("beforeprint", () => {
    document.querySelectorAll('.post-content a[href^="http"], .post-content a[href^="//"]').forEach((a) => {
      const text = bare(a.textContent);
      if (a.host === window.location.host || text === bare(a.getAttribute("href")) || text === bare(a.href)) {
        a.classList.add("print-no-url");
      }
    });
  });
})();
