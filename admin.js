let pages = [];
let currentPage = null;
let pageElements = [];
let selectedElement = null;
let globalStyles = {};
let isClientMode = false;

function toggleClientMode() {
  isClientMode = document.getElementById('client-mode-toggle').checked;
  document.querySelectorAll('.dev-only').forEach(el => {
    el.style.display = isClientMode ? 'none' : 'block';
  });
}


const CSS_FIELDS = ['backgroundColor', 'color', 'fontSize', 'fontFamily', 'padding', 'margin', 'width', 'borderRadius', 'display', 'border'];

async function checkAuth() {
  const { data: { session } } = await supabaseClient.auth.getSession();
  if (session) {
    document.getElementById('login-screen').style.display = 'none';
    document.getElementById('admin-workspace').style.display = 'grid';
    initAdmin();
  }
}

async function handleLogin() {
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) {
    document.getElementById('login-error').textContent = 'Hibás e-mail vagy jelszó!';
  } else {
    checkAuth();
  }
}

async function handleLogout() {
  await supabaseClient.auth.signOut();
  location.reload();
}

async function initAdmin() {
  const { data: settings } = await supabaseClient.from('global_settings').select('*');
  if (settings) {
    settings.forEach(s => {
      if (s.key === 'default_styles') globalStyles = s.value || {};
      if (s.key === 'navbar_styles') Object.assign(document.getElementById('preview-nav').style, s.value);
    });
  }
  loadGlobalTagForm();
  await loadPages();
}

async function loadPages() {
  const { data } = await supabaseClient.from('pages').select('*').order('sort_order', { ascending: true });
  pages = data || [];
  const list = document.getElementById('pages-list');
  const nav = document.getElementById('preview-nav');
  list.innerHTML = '';
  nav.innerHTML = '';

  pages.forEach(p => {
    const div = document.createElement('div');
    div.className = 'list-item' + (currentPage && currentPage.id === p.id ? ' active' : '');
    div.innerHTML = `<span>${p.title} (#${p.slug})</span> <span onclick="deletePage(event, '${p.id}')" style="color:#ef4444;">✕</span>`;
    div.onclick = () => selectPage(p);
    list.appendChild(div);

    const a = document.createElement('span');
    a.textContent = p.title;
    a.style.cursor = 'pointer';
    a.onclick = () => selectPage(p);
    nav.appendChild(a);
  });

  if (!currentPage && pages.length > 0) selectPage(pages[0]);
}

async function selectPage(page) {
  currentPage = page;
  selectedElement = null;
  document.getElementById('element-editor-form').style.display = 'none';
  document.getElementById('no-selection-msg').style.display = 'block';

  const main = document.getElementById('preview-main');
  main.style.backgroundColor = (page.page_styles && page.page_styles.backgroundColor) ? page.page_styles.backgroundColor : '#ffffff';
  document.getElementById('page-bg-color').value = main.style.backgroundColor;

  await loadPages();
  await loadElements();
}

async function savePageBackground() {
  if (!currentPage) return;
  const bg = document.getElementById('page-bg-color').value;
  const newPageStyles = { ...(currentPage.page_styles || {}), backgroundColor: bg };
  
  await supabaseClient.from('pages').update({ page_styles: newPageStyles }).eq('id', currentPage.id);
  currentPage.page_styles = newPageStyles;
  document.getElementById('preview-main').style.backgroundColor = bg;
}


async function createNewPage() {
  const title = prompt('Aloldal neve (pl. Rólunk):');
  if (!title) return;
  const slug = title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, '-');
  await supabaseClient.from('pages').insert([{ title, slug, sort_order: pages.length + 1 }]);
  await loadPages();
}

async function deletePage(e, id) {
  e.stopPropagation();
  if (!confirm('Biztosan törlöd ezt az aloldalt és minden elemét?')) return;
  await supabaseClient.from('pages').delete().eq('id', id);
  if (currentPage && currentPage.id === id) currentPage = null;
  await loadPages();
}

async function loadElements() {
  if (!currentPage) return;
  const { data } = await supabaseClient.from('elements').select('*').eq('page_id', currentPage.id).order('sort_order', { ascending: true });
  pageElements = data || [];

  const tree = document.getElementById('elements-tree');
  tree.innerHTML = '';
  pageElements.forEach(el => {
    const item = document.createElement('div');
    item.className = 'list-item' + (selectedElement && selectedElement.id === el.id ? ' active' : '');
    item.textContent = `<${el.tag_type}> ${el.content.substring(0, 18)}`;
    item.onclick = () => selectElement(el);
    tree.appendChild(item);
  });

  const main = document.getElementById('preview-main');
  main.innerHTML = '';
  renderPreviewTree(pageElements, null, main);
}

function renderPreviewTree(all, parentId, container) {
  all.filter(el => el.parent_id === parentId).forEach(row => {
    const domEl = document.createElement(row.tag_type);
    if (row.tag_type === 'img') {
      domEl.src = row.content || 'https://placehold.co';
    } else {
      domEl.textContent = row.content || `[Üres ${row.tag_type}]`;
    }

    const finalStyle = { ...(globalStyles[row.tag_type] || {}), ...(row.styles || {}) };
    Object.assign(domEl.style, finalStyle);
        if (row.styles && row.styles.className) {
      domEl.className = row.styles.className;
    }


    if (selectedElement && selectedElement.id === row.id) domEl.classList.add('selected-el');

        domEl.onmousedown = (e) => {
                if (isClientMode) {
        e.stopPropagation();
        selectElement(row);
        return;
      }
      e.stopPropagation();
      e.preventDefault();
      let hasMoved = false;
      const startX = e.clientX;
      const startY = e.clientY;
      const origLeft = domEl.offsetLeft;
      const origTop = domEl.offsetTop;

            const onMouseMove = (moveEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
          hasMoved = true;
          const parentW = domEl.offsetParent ? domEl.offsetParent.offsetWidth : window.innerWidth;
          const leftPercent = (((origLeft + dx) / parentW) * 100).toFixed(2) + '%';
          domEl.style.position = 'absolute';
          domEl.style.left = leftPercent;
          domEl.style.top = (origTop + dy) + 'px';
        }
      };

      const onMouseUp = async () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);

        if (hasMoved) {
          const updatedStyles = {
            ...(row.styles || {}),
            position: 'absolute',
            left: domEl.style.left,
            top: domEl.style.top
          };
          row.styles = updatedStyles;
          await supabaseClient.from('elements').update({ styles: updatedStyles }).eq('id', row.id);
        }
        selectElement(row);
      };

      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
    };


    container.appendChild(domEl);
    renderPreviewTree(all, row.id, domEl);
  });
}

async function createNewElement(tagType) {
  if (!currentPage) return alert('Előbb válassz ki egy aloldalt!');
  const defaultText = tagType === 'img' ? 'https://placehold.co' : (tagType === 'div' ? '' : `Új ${tagType} szöveg`);
  await supabaseClient.from('elements').insert([{
    page_id: currentPage.id,
    parent_id: selectedElement && selectedElement.tag_type === 'div' ? selectedElement.id : null,
    tag_type: tagType,
    content: defaultText,
    sort_order: pageElements.length + 1,
    styles: {}
  }]);
  await loadElements();
}

function selectElement(el) {
  selectedElement = el;
  switchTab('element');
  document.getElementById('no-selection-msg').style.display = 'none';
  document.getElementById('element-editor-form').style.display = 'block';

  document.getElementById('el-content').value = el.content || '';
  document.getElementById('el-order').value = el.sort_order || 0;
  document.getElementById('el-link').value = (el.styles && el.styles.linkUrl) ? el.styles.linkUrl : '';
  document.getElementById('el-class').value = (el.styles && el.styles.className) ? el.styles.className : '';



  const parentSelect = document.getElementById('el-parent');
  parentSelect.innerHTML = '<option value="">-- Főoldali szint (Nincs szülő) --</option>';
  pageElements.filter(p => p.tag_type === 'div' && p.id !== el.id).forEach(div => {
    const opt = document.createElement('option');
    opt.value = div.id;
    opt.textContent = `DIV (${div.id.substring(0, 6)}...)`;
    if (el.parent_id === div.id) opt.selected = true;
    parentSelect.appendChild(opt);
  });

  const st = el.styles || {};
    const hasBg = !!(st.backgroundColor && st.backgroundColor !== 'transparent');
  document.getElementById('css-has-bg').checked = hasBg;

  CSS_FIELDS.forEach(prop => {
    const input = document.getElementById(`css-${prop}`);
    if (input) input.value = st[prop] || (input.type === 'color' ? '#ffffff' : '');
  });

  const extra = {};
  Object.keys(st).forEach(k => { if (!CSS_FIELDS.includes(k)) extra[k] = st[k]; });
  document.getElementById('css-extra-json').value = Object.keys(extra).length ? JSON.stringify(extra) : '';

  loadElements();
}

async function saveSelectedElement() {
  if (!selectedElement) return;
  const newStyles = {};
    CSS_FIELDS.forEach(prop => {
    if (prop === 'backgroundColor') {
      if (document.getElementById('css-has-bg').checked) {
        newStyles.backgroundColor = document.getElementById('css-backgroundColor').value;
      }
      return;
    }
    const input = document.getElementById(`css-${prop}`);
    if (input && input.value && !(input.type === 'color' && input.value === '#ffffff' && !selectedElement.styles[prop])) {
      newStyles[prop] = input.value;
    }
  });


  const extraText = document.getElementById('css-extra-json').value.trim();
  if (extraText) {
    try { Object.assign(newStyles, JSON.parse(extraText)); } catch (e) { return alert('Hibás JSON formátum az Extra CSS mezőben!'); }
  }
    const linkVal = document.getElementById('el-link').value.trim();
  if (linkVal) newStyles.linkUrl = linkVal;
    const classVal = document.getElementById('el-class').value.trim();
  if (classVal) newStyles.className = classVal;



  const parentVal = document.getElementById('el-parent').value || null;

  await supabaseClient.from('elements').update({
    content: document.getElementById('el-content').value,
    sort_order: parseInt(document.getElementById('el-order').value) || 0,
    parent_id: parentVal,
    styles: newStyles
  }).eq('id', selectedElement.id);

  selectedElement.styles = newStyles;
  await loadElements();
}

async function applyStyleToAllSameType() {
  if (!selectedElement) return;
  if (!confirm(`Minden <${selectedElement.tag_type}> elem megkapja ezt a stílust az egész oldalon. Folytatod?`)) return;
  await saveSelectedElement();
  await supabaseClient.from('elements').update({ styles: selectedElement.styles }).eq('tag_type', selectedElement.tag_type);
  await loadElements();
}

async function deleteSelectedElement() {
  if (!selectedElement || !confirm('Törlöd ezt az elemet?')) return;
  await supabaseClient.from('elements').delete().eq('id', selectedElement.id);
  selectedElement = null;
  document.getElementById('element-editor-form').style.display = 'none';
  await loadElements();
}

function switchTab(tab) {
  document.getElementById('tab-element').style.display = tab === 'element' ? 'block' : 'none';
  document.getElementById('tab-global').style.display = tab === 'global' ? 'block' : 'none';
  document.querySelectorAll('.tab-btn').forEach((b, i) => b.classList.toggle('active', (tab === 'element' && i === 0) || (tab === 'global' && i === 1)));
}

function loadGlobalTagForm() {
  const tag = document.getElementById('global-tag-select').value;
  const st = globalStyles[tag] || {};
  document.getElementById('glob-backgroundColor').value = st.backgroundColor || '#ffffff';
  document.getElementById('glob-color').value = st.color || '#000000';
  document.getElementById('glob-fontSize').value = st.fontSize || '';
  document.getElementById('glob-padding').value = st.padding || '';
  document.getElementById('glob-fontFamily').value = st.fontFamily || '';
}

async function saveGlobalStyles() {
  const tag = document.getElementById('global-tag-select').value;
  globalStyles[tag] = {
    backgroundColor: document.getElementById('glob-backgroundColor').value,
    color: document.getElementById('glob-color').value,
    fontSize: document.getElementById('glob-fontSize').value,
    padding: document.getElementById('glob-padding').value,
    fontFamily: document.getElementById('glob-fontFamily').value
  };
  await supabaseClient.from('global_settings').update({ value: globalStyles }).eq('key', 'default_styles');
  await loadElements();
  alert('Globális stílus mentve!');
}

checkAuth();
