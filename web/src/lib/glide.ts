/**
 * Makes a link to a section of the same page scroll smoothly. Not set for the whole site, because then every new page
 * would visibly slide to its top. Reduced motion overrides this in the stylesheet.
 */
export function glide() {
  const { style } = document.documentElement;
  style.scrollBehavior = 'smooth';
  setTimeout(() => (style.scrollBehavior = ''), 100);
}
