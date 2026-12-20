// The youtube shortcode's link becomes the player on a click, so nothing is
// loaded from YouTube before the reader asks for it. A click with a modifier
// still opens the video in a new tab.

document.addEventListener('click', (e) => {
  const link = e.target.closest && e.target.closest('a[data-embed]');
  if (!link || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();

  const frame = document.createElement('iframe');
  frame.src = link.dataset.embed;
  frame.title = link.querySelector('.youtube__title').textContent;
  frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  // YouTube refuses to play for a page that sends no referrer.
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  link.replaceWith(frame);
  frame.focus();
});
