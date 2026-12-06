let globalStyles = {};
let allPages = [];

async function initApp() {
  const { data: settings } = await supabaseClient.from('global_settings').select('*');
  if (settings) {
    settings.forEach(item => {
      if (item.key === 'default_styles') globalStyles = item.value || {};
      if (item.key === 'navbar_styles') {
        const nav = document.getElementById('main-nav');
        Object.assign(nav.style, item.value || {});
      }
    });
  }

  const { data: pages } = await supabaseClient
    .from('pages')
    .select('*')
    .order('sort_order', { ascending: true });

  if (pages && pages.length > 0) {
    allPages = pages;
    renderNavbar();
    loadCurrentPage();
  }
}

function renderNavbar() {
  const nav = document.getElementById('main-nav');
  nav.innerHTML = '';

  allPages.forEach(page => {
    const link = document.createElement('a');
    link.href = `#${page.slug}`;
    link.textContent = page.title;
    nav.appendChild(link);
  });
}

async function loadCurrentPage() {
  const currentHash = window.location.hash.replace('#', '') || allPages[0].slug;
  const activePage = allPages.find(p => p.slug === currentHash) || allPages[0];

  document.title = activePage.title;
  const container = document.getElementById('app-container');
  
  container.removeAttribute('style');
  Object.assign(container.style, activePage.page_styles || {});
  container.innerHTML = '';

  const { data: elements } = await supabaseClient
    .from('elements')
    .select('*')
    .eq('page_id', activePage.id)
    .order('sort_order', { ascending: true });

  if (elements) {
    renderElementsTree(elements, null, container);
  }
}

function renderElementsTree(allElements, parentId, parentDomElement) {
  const children = allElements.filter(el => el.parent_id === parentId);

  children.forEach(row => {
    const domEl = document.createElement(row.tag_type);

    if (row.tag_type === 'img') {
      domEl.src = row.content;
      domEl.alt = 'Kép';
    } else {
      domEl.textContent = row.content;
    }

    const baseStyle = globalStyles[row.tag_type] || {};
    const finalStyle = { ...baseStyle, ...(row.styles || {}) };
    Object.assign(domEl.style, finalStyle);
        if (row.styles && row.styles.className) {
      domEl.className = row.styles.className;
    }

        if (row.styles && row.styles.linkUrl) {
      domEl.style.cursor = 'pointer';
      domEl.onclick = () => {
        window.location.href = row.styles.linkUrl;
      };
    }


    parentDomElement.appendChild(domEl);
    renderElementsTree(allElements, row.id, domEl);
  });
}

window.addEventListener('hashchange', loadCurrentPage);
initApp();
