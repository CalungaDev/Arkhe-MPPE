const navLinks = Array.from(document.querySelectorAll('.doc-nav a[href^="#"]'));
const sections = Array.from(document.querySelectorAll('section[data-searchable="true"]'));
const searchInput = document.getElementById('searchInput');

function setActiveLink(hash) {
  navLinks.forEach((link) => {
    link.classList.toggle('is-active', link.getAttribute('href') === hash);
  });
}

function getSectionText(section) {
  return (section.textContent || '').toLowerCase();
}

function filterSections(query) {
  const normalized = query.trim().toLowerCase();

  sections.forEach((section) => {
    const matches = !normalized || getSectionText(section).includes(normalized);
    section.hidden = !matches;
  });
}

function updateActiveFromViewport() {
  const visibleSections = sections.filter((section) => !section.hidden);
  if (!visibleSections.length) {
    return;
  }

  const anchorTop = window.scrollY + 140;
  let current = visibleSections[0];

  for (const section of visibleSections) {
    if (section.offsetTop <= anchorTop) {
      current = section;
    }
  }

  setActiveLink(`#${current.id}`);
}

navLinks.forEach((link) => {
  link.addEventListener('click', () => setActiveLink(link.getAttribute('href') || '#hero'));
});

searchInput?.addEventListener('input', (event) => {
  filterSections(event.target.value);
  updateActiveFromViewport();
});

window.addEventListener('hashchange', () => {
  const hash = window.location.hash || '#hero';
  setActiveLink(hash);
});

window.addEventListener('scroll', () => {
  if (!searchInput || searchInput.value.trim() === '') {
    updateActiveFromViewport();
  }
});

filterSections('');
setActiveLink(window.location.hash || '#hero');
updateActiveFromViewport();
