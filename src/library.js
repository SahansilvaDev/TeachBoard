/* Library panel: Excalidraw icon libraries (bundled + the teacher's own).
 * Click an icon to add it to the board, or drag it onto the board. Libraries can be added from a
 * file, by dropping a .excalidrawlib file on a board, or with "Add to Excalidraw" on
 * libraries.excalidraw.com opened in a TeachBoard browser tab.
 */
(function () {
  const BROWSE_URL = 'https://libraries.excalidraw.com/?target=_excalidraw&referrer=https%3A%2F%2Fexcalidraw.com%2F&useHash=true&theme=light&version=2&sort=default';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const Library = (window.Library = {
    libs: [], // { key, name, group, authors, items: [{ id, name, shape }], user, file }
    byId: new Map(),
    loaded: false,
    open: false,
    collapsed: new Set(JSON.parse(localStorage.getItem('tb.lib.collapsed') || '[]')),

    async load() {
      if (this.loaded) return;
      this.loaded = true;
      try {
        const index = await (await fetch('libraries/index.json')).json();
        await Promise.all(index.map(async (meta) => {
          try {
            const text = await (await fetch('libraries/' + meta.file)).text();
            this.addLib({ key: 'b:' + meta.file, name: meta.name, group: meta.group, authors: meta.authors, text, itemNames: meta.itemNames });
          } catch (err) { console.warn('library failed', meta.file, err); }
        }));
        // keep the bundled order from index.json
        const order = index.map((m) => 'b:' + m.file);
        this.libs.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
      } catch (err) { console.warn('bundled libraries unavailable', err); }
      for (const u of await window.api.libList()) this.addUserLib(u);
    },

    addLib({ key, name, group, authors, text, itemNames, user, file }) {
      const items = XLib.parseLibrary(text, itemNames).map((it, i) => {
        const shape = XLib.itemToShape(it);
        if (!shape) return null;
        const id = key + '#' + i;
        const rec = { id, name: shape.name || it.name || '', shape };
        this.byId.set(id, rec);
        return rec;
      }).filter(Boolean);
      const lib = { key, name, group, authors: authors || [], items, user: !!user, file };
      const old = this.libs.findIndex((l) => l.key === key);
      if (old >= 0) this.libs[old] = lib; else this.libs.push(lib);
      return lib;
    },
    addUserLib(u) {
      try { return this.addLib({ key: 'u:' + u.file, name: u.name, group: 'My libraries', text: u.text, user: true, file: u.file }); }
      catch (err) { App.toast(`Library “${u.name}” could not be read: ${err.message}`, 'error'); return null; }
    },

    // ----- panel -----
    toggle(force) {
      this.open = force ?? !this.open;
      if (this.open) this.show(); else if (this.panel) this.panel.hidden = true;
      document.querySelectorAll('[data-act=library]').forEach((b) => b.classList.toggle('on', this.open));
      if (window.App) App.layout();
    },
    async show() {
      if (!this.panel) this.build();
      this.panel.hidden = false;
      if (!this.loaded) { this.listEl.innerHTML = '<div class="lib-empty">Loading libraries…</div>'; await this.load(); }
      this.render();
      setTimeout(() => this.search.focus(), 0);
    },
    build() {
      const p = (this.panel = document.createElement('aside'));
      p.id = 'libpanel';
      p.hidden = true;
      p.innerHTML = `
        <div class="lib-head">
          <b>Library</b>
          <button class="icon-btn" data-lib="close" title="Close (Shift L)">${icon('close', 16)}</button>
        </div>
        <input class="lib-search" type="search" placeholder="Search icons (e.g. kafka, database, transformer)" />
        <div class="lib-actions">
          <button class="chip" data-lib="file">${icon('folder', 14)} Add library file…</button>
          <button class="chip" data-lib="browse">${icon('globe', 14)} Browse more libraries</button>
        </div>
        <div class="lib-list"></div>
        <div class="lib-foot">Click an icon to add it, or drag it onto the board. Free libraries from libraries.excalidraw.com (MIT licence).</div>`;
      document.querySelector('#main').appendChild(p);
      this.search = p.querySelector('.lib-search');
      this.listEl = p.querySelector('.lib-list');
      this.search.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') this.toggle(false); });
      this.search.addEventListener('input', () => this.render());
      p.addEventListener('click', (e) => {
        const act = e.target.closest('[data-lib]');
        if (act) {
          const a = act.dataset.lib;
          if (a === 'close') this.toggle(false);
          if (a === 'file') this.importDialog();
          if (a === 'browse') App.addTab(new Tabs.WebTab(BROWSE_URL));
          return;
        }
        const del = e.target.closest('[data-del]');
        if (del) { e.stopPropagation(); this.remove(del.dataset.del); return; }
        const head = e.target.closest('[data-sec]');
        if (head) {
          const k = head.dataset.sec;
          if (this.collapsed.has(k)) this.collapsed.delete(k); else this.collapsed.add(k);
          localStorage.setItem('tb.lib.collapsed', JSON.stringify([...this.collapsed]));
          this.render();
          return;
        }
        const cell = e.target.closest('[data-item]');
        if (cell) this.insert(cell.dataset.item);
      });
      p.addEventListener('dragstart', (e) => {
        const cell = e.target.closest('[data-item]');
        if (!cell) return;
        e.dataTransfer.setData('tb-lib', cell.dataset.item);
        e.dataTransfer.effectAllowed = 'copy';
      });
      this.observer = new IntersectionObserver((entries) => {
        for (const en of entries) {
          if (!en.isIntersecting) continue;
          const cell = en.target;
          this.observer.unobserve(cell);
          const rec = this.byId.get(cell.dataset.item);
          if (rec) XLib.drawThumb(cell.querySelector('canvas'), rec.shape, 60);
        }
      }, { root: this.listEl, rootMargin: '200px' });
    },

    render() {
      if (!this.listEl) return;
      this.observer.disconnect();
      const q = this.search.value.trim().toLowerCase();
      const groups = ['My libraries', 'Software & architecture', 'Cloud & DevOps', 'AI & data'];
      const libs = [...this.libs].sort((a, b) => groups.indexOf(a.group) - groups.indexOf(b.group));
      let html = '', group = null, total = 0;
      for (const lib of libs) {
        const libHit = q && lib.name.toLowerCase().includes(q);
        const items = q ? lib.items.filter((it) => libHit || it.name.toLowerCase().includes(q)) : lib.items;
        if (!items.length) continue;
        total += items.length;
        if (lib.group !== group) { group = lib.group; html += `<div class="lib-group">${esc(group)}</div>`; }
        const closed = !q && this.collapsed.has(lib.key);
        const by = lib.authors.length ? `by ${lib.authors.map((a) => esc(a.name)).join(', ')}` : '';
        html += `<div class="lib-sec ${closed ? 'closed' : ''}">
          <div class="lib-sec-head" data-sec="${esc(lib.key)}" title="${esc(lib.name)} ${by}">
            <span class="lib-caret">▾</span><span class="lib-name">${esc(lib.name)}</span><span class="lib-count">${items.length}</span>
            ${lib.user ? `<button class="lib-del" data-del="${esc(lib.key)}" title="Remove this library">${icon('trash', 13)}</button>` : ''}
          </div>
          ${closed ? '' : `<div class="lib-grid">${items.map((it) =>
            `<button class="lib-cell" draggable="true" data-item="${esc(it.id)}" title="${esc(it.name || lib.name)}"><canvas width="60" height="60"></canvas></button>`).join('')}</div>`}
        </div>`;
      }
      if (!total) html = q ? `<div class="lib-empty">No icons match “${esc(q)}”.</div>` : '<div class="lib-empty">No libraries yet.</div>';
      this.listEl.innerHTML = html;
      this.listEl.querySelectorAll('.lib-cell').forEach((c) => this.observer.observe(c));
    },

    // A board-ready copy of an item, sized for the current zoom.
    makeElement(id, board, at) {
      const rec = this.byId.get(id);
      if (!rec) return null;
      const s = rec.shape, z = board.view.zoom;
      const big = Math.max(s.srcW, s.srcH);
      const k = Math.min(Math.max(big, 60), 260) / big / z; // keep icons between 60 and 260 px on screen
      const w = s.srcW * k, h = s.srcH * k;
      const [cx, cy] = at || board.viewCenter();
      return { ...s, x1: cx - w / 2, y1: cy - h / 2, x2: cx + w / 2, y2: cy + h / 2, labelSize: 16 / z };
    },
    insert(id, tab, at) {
      if (!tab) {
        tab = App.focusedTab;
        if (!(tab instanceof Tabs.BoardTab)) tab = App.targetBoardTab();
        if (!App.panes.includes(tab)) App.showTab(tab);
      }
      tab.board.resize();
      const el = this.makeElement(id, tab.board, at);
      if (!el) return;
      tab.board.insert(el);
      TB.Tools.set({ tool: 'select' });
    },

    async importDialog() {
      const res = await window.api.libImportDialog();
      this.afterInstall(res);
    },
    async importPath(p) {
      this.afterInstall([await window.api.libImportPath(p)]);
    },
    afterInstall(results) {
      const added = [];
      for (const r of results) {
        if (r.error) { App.toast('Could not add library: ' + r.error, 'error'); continue; }
        const lib = this.addUserLib(r);
        if (lib) { added.push(lib); this.collapsed.delete(lib.key); }
      }
      if (added.length) {
        App.toast(`Added ${added.map((l) => `“${l.name}” (${l.items.length} icons)`).join(', ')} to My libraries`);
        this.toggle(true);
      }
    },
    // From "Add to Excalidraw" on libraries.excalidraw.com.
    async installFromUrl(url) {
      let name = url;
      try { name = decodeURIComponent(new URL(url).pathname.split('/').pop().replace(/\.excalidrawlib$/i, '')); } catch {}
      if (!confirm(`Add the icon library “${name}” to TeachBoard?`)) return;
      if (!this.loaded) await this.load();
      const t = App.toast(`Downloading “${name}”…`, 'info', null, 0);
      const r = await window.api.libInstallUrl(url);
      t.remove();
      this.afterInstall([r]);
    },
    async remove(key) {
      const lib = this.libs.find((l) => l.key === key);
      if (!lib || !lib.user) return;
      if (!confirm(`Remove the library “${lib.name}”? Icons already on your boards stay.`)) return;
      await window.api.libDelete(lib.file);
      this.libs = this.libs.filter((l) => l !== lib);
      lib.items.forEach((it) => this.byId.delete(it.id));
      this.render();
    },
  });
})();
