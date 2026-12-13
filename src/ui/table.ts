import { TabulatorFull as Tabulator, type CellComponent } from 'tabulator-tables';
import 'tabulator-tables/dist/css/tabulator_simple.min.css';
// Loaded after the library CSS so its variable-based rules win.
import '../styles/tabulator.css';
import type { Store } from '../data/store.ts';
import {
  buildRows,
  compareClasses,
  compareRole,
  compareText,
  formatClasses,
  formatLegal,
  formatName,
  formatOrigin,
  formatRole,
  type TableRow,
} from './table-model.ts';
import { search } from '../data/search.ts';
import {
  activeFilterCount,
  buildFilterOptions,
  emptyFilters,
  hasActiveFilters,
  matchesAll,
  setColumnFilter,
  type ColumnFilters,
  type FilterOption,
} from './filters.ts';

/** R12.4: the Legal Status column and its header filter are hidden. Set true to re-enable. */
export const SHOW_LEGAL_COLUMN = false;

export function createTable(el: HTMLElement, store: Store, initialCountry: string | null = null) {
  const rows = buildRows(store, initialCountry);
  const options = buildFilterOptions(rows);
  let filters: ColumnFilters = emptyFilters();
  let query = '';
  let ids: Set<string> | null = null;
  let table!: Tabulator;
  // One input for the table's lifetime, so header redraws and popover closes keep the typed text.
  const searchInput = document.createElement('input');
  let searchBtn: HTMLButtonElement | null = null;
  const filterButtons = new Map<keyof ColumnFilters, { btn: HTMLButtonElement; title: string }>();
  let clearButton: HTMLButtonElement | null = null;
  let closePopover: (() => void) | null = null;

  const optionLabel = (key: keyof ColumnFilters) => options[key].find((o) => o.value === filters[key])?.label ?? '';

  function refreshUi() {
    for (const [key, { btn, title }] of filterButtons) {
      const active = filters[key] !== '';
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-label', active ? `Filter ${title}, active: ${optionLabel(key)}` : `Filter ${title}`);
      const badge = btn.querySelector<HTMLElement>('.filter-badge')!;
      badge.hidden = !active;
      badge.textContent = active ? '1' : '';
    }
    if (searchBtn) {
      const active = query.trim() !== '';
      searchBtn.classList.toggle('active', active);
      searchBtn.setAttribute('aria-label', active ? 'Search Name, active' : 'Search Name');
      const badge = searchBtn.querySelector<HTMLElement>('.filter-badge')!;
      badge.hidden = !active;
      badge.textContent = active ? '1' : '';
    }
    if (clearButton) clearButton.disabled = !hasActiveFilters(filters, query);
  }

  function clearAll() {
    filters = emptyFilters();
    closePopover?.();
    searchInput.value = '';
    setQuery('');
  }

  function applyFilters() {
    if (!table) return;
    if (!ids && activeFilterCount(filters) === 0) table.clearFilter(false);
    else table.setFilter((d: TableRow) => (!ids || ids.has(d.id)) && matchesAll(d, filters));
    refreshUi();
  }

  function setQuery(q: string) {
    query = q;
    ids = q.trim() ? new Set(search(store, q).map((r) => r.substance.id)) : null;
    applyFilters();
  }

  /** Keeps clicks and keys inside header controls from reaching Tabulator's sort handlers. */
  const isolate = (el: HTMLElement) => {
    for (const t of ['click', 'dblclick', 'mousedown', 'pointerdown', 'touchstart', 'keydown', 'keyup'])
      el.addEventListener(t, (e) => e.stopPropagation());
  };

  function openPopover(key: keyof ColumnFilters, title: string, btn: HTMLButtonElement) {
    closePopover?.();
    const pop = document.createElement('div');
    pop.className = 'filter-pop';
    pop.id = `filter-pop-${key}`;
    pop.setAttribute('role', 'group');
    pop.setAttribute('aria-label', `${title} filter options`);
    const all: FilterOption[] = [{ value: '', label: 'All' }, ...options[key]];
    const optBtns = all.map((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'filter-opt';
      const on = filters[key] === o.value;
      b.setAttribute('aria-pressed', String(on));
      b.textContent = (on ? '\u2713 ' : '') + o.label;
      b.addEventListener('click', () => {
        filters = setColumnFilter(filters, key, o.value);
        applyFilters();
        close(true);
      });
      pop.append(b);
      return b;
    });
    document.body.append(pop);
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth;
    pop.style.top = `${Math.round(r.bottom + 4)}px`;
    pop.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8)))}px`;
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-controls', pop.id);
    (optBtns[Math.max(0, all.findIndex((o) => o.value === filters[key]))] ?? optBtns[0]).focus();

    const onDocDown = (e: Event) => {
      const t = e.target as Node;
      if (!pop.contains(t) && !btn.contains(t)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        close(true);
      } else if (e.key === 'Tab') {
        close(true);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const i = optBtns.indexOf(document.activeElement as HTMLButtonElement);
        const n = e.key === 'ArrowDown' ? i + 1 : i - 1;
        optBtns[(n + optBtns.length) % optBtns.length].focus();
      }
    };
    const onResize = () => close(false);
    function close(refocus: boolean) {
      document.removeEventListener('pointerdown', onDocDown, true);
      pop.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      pop.remove();
      btn.setAttribute('aria-expanded', 'false');
      btn.removeAttribute('aria-controls');
      closePopover = null;
      if (refocus) btn.focus();
    }
    document.addEventListener('pointerdown', onDocDown, true);
    pop.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    closePopover = () => close(false);
  }

  /** Header with the column title and a filter icon button (R13.1). */
  const filterTitle = (key: keyof ColumnFilters, title: string) => () => {
    const wrap = document.createElement('div');
    wrap.className = 'col-head';
    const label = document.createElement('span');
    label.className = 'col-title';
    label.textContent = title;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-haspopup', 'true');
    btn.innerHTML =
      '<svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 16 16"><path d="M1.5 2.5h13L9.5 8.5v5l-3-1.5v-3.5z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg><span class="filter-badge" hidden></span>';
    filterButtons.set(key, { btn, title });
    btn.setAttribute('aria-label', `Filter ${title}`);
    btn.addEventListener('click', () => {
      if (btn.getAttribute('aria-expanded') === 'true') closePopover?.();
      else openPopover(key, title, btn);
    });
    const ctl = document.createElement('span');
    ctl.className = 'col-ctl';
    ctl.append(btn);
    isolate(ctl);
    wrap.append(label, ctl);
    return wrap;
  };

  searchInput.type = 'search';
  searchInput.className = 'col-search';
  searchInput.placeholder = 'Search';
  searchInput.autocomplete = 'off';
  searchInput.setAttribute('aria-label', 'Search substances by name, scientific name, or alias');
  searchInput.addEventListener('input', () => setQuery(searchInput.value));

  function openSearchPopover(btn: HTMLButtonElement) {
    closePopover?.();
    const pop = document.createElement('div');
    pop.className = 'filter-pop search-pop';
    pop.id = 'search-pop';
    pop.setAttribute('role', 'group');
    pop.setAttribute('aria-label', 'Search options');
    pop.append(searchInput);
    document.body.append(pop);
    const r = btn.getBoundingClientRect();
    const w = pop.offsetWidth;
    pop.style.top = `${Math.round(r.bottom + 4)}px`;
    pop.style.left = `${Math.round(Math.max(8, Math.min(r.left, window.innerWidth - w - 8)))}px`;
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-controls', pop.id);
    searchInput.focus();

    const onDocDown = (e: Event) => {
      const t = e.target as Node;
      if (!pop.contains(t) && !btn.contains(t)) close(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        close(true);
      }
    };
    // No resize listener here: a phone's on-screen keyboard fires resize and would close the popover.
    function close(refocus: boolean) {
      document.removeEventListener('pointerdown', onDocDown, true);
      pop.removeEventListener('keydown', onKey);
      pop.remove();
      btn.setAttribute('aria-expanded', 'false');
      btn.removeAttribute('aria-controls');
      closePopover = null;
      if (refocus) btn.focus();
    }
    document.addEventListener('pointerdown', onDocDown, true);
    pop.addEventListener('keydown', onKey);
    closePopover = () => close(false);
  }

  /** Name header with a search icon button that opens the search box (R13.2). */
  const nameTitle = () => {
    const wrap = document.createElement('div');
    wrap.className = 'col-head col-head-name';
    const label = document.createElement('span');
    label.className = 'col-title';
    label.textContent = 'Name';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'filter-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-haspopup', 'true');
    btn.innerHTML =
      '<svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="4.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10 10l4.5 4.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg><span class="filter-badge" hidden></span>';
    searchBtn = btn;
    btn.addEventListener('click', () => {
      if (btn.getAttribute('aria-expanded') === 'true') closePopover?.();
      else openSearchPopover(btn);
    });
    const ctl = document.createElement('span');
    ctl.className = 'col-ctl';
    ctl.append(btn);
    isolate(ctl);
    wrap.append(label, ctl);
    refreshUi();
    return wrap;
  };

  table = new Tabulator(el, {
    data: rows,
    // Virtual DOM only renders visible rows, which needs a bounded height.
    renderVertical: 'virtual',
    maxHeight: '75vh',
    index: 'id',
    layout: 'fitColumns',
    responsiveLayout: 'collapse',
    responsiveLayoutCollapseStartOpen: false,
    initialSort: [{ column: 'name', dir: 'asc' }],
    placeholder: 'No substances match your search.',
    columns: [
      { title: '', formatter: 'responsiveCollapse', width: 44, minWidth: 44, hozAlign: 'center', headerSort: false, resizable: false },
      {
        title: 'Name', field: 'name', minWidth: 160, responsive: 0, titleFormatter: nameTitle,
        formatter: (c) => {
          const r = c.getData() as TableRow;
          return formatName(r.name, r.brand_names, r.id);
        },
        sorter: (a: string, b: string) => compareText(a, b),
      },
      {
        title: 'Origin', field: 'origin', width: 130, responsive: 3,
        formatter: (c) => formatOrigin(c.getValue() as string | null),
        sorter: (a: string | null, b: string | null) => compareText(a, b),
        titleFormatter: filterTitle('origin', 'Origin'),
      },
      {
        title: 'Effect Class', field: 'classes', minWidth: 180, responsive: 1,
        formatter: (c) => formatClasses(c.getValue() as string[]),
        sorter: (a: string[], b: string[]) => compareClasses(a, b),
        titleFormatter: filterTitle('classes', 'Effect Class'),
      },
      {
        title: 'Medical Role', field: 'role', minWidth: 150, responsive: 2,
        formatter: (c) => formatRole(c.getValue() as TableRow['role']),
        sorter: (a: TableRow['role'], b: TableRow['role']) => compareRole(a, b),
        titleFormatter: filterTitle('role', 'Medical Role'),
      },
      ...(SHOW_LEGAL_COLUMN
        ? [{
            title: 'Legal Status', field: 'legal', minWidth: 150, responsive: 2,
            formatter: (c: CellComponent) => {
              const r = c.getData() as TableRow;
              return formatLegal(r.legal, r.legal_label, r.legal_summary);
            },
            sorter: (a: string | null, b: string | null) => compareText(a, b),
            titleFormatter: filterTitle('legal', 'Legal Status'),
          }]
        : []),
    ],
  });

  // Tabulator rejects data calls before it is built, so a country set early is applied on build.
  let built = false;
  let pending: { country: string | null; region: string | null } | null = null;
  table.on('tableBuilt', () => {
    built = true;
    // Tabulator puts role="grid" on the root but leaves its scrollable (focusable) body wrapper
    // without a role, which breaks the grid's required children (axe aria-required-children).
    const holder = el.querySelector<HTMLElement>('.tabulator-tableholder');
    holder?.setAttribute('role', 'rowgroup');
    holder?.setAttribute('aria-label', 'Substances');
    holder?.querySelector('.tabulator-table')?.setAttribute('role', 'presentation');
    if (pending) table.replaceData(buildRows(store, pending.country, pending.region));
    pending = null;
  });

  return {
    table,
    /** Resets every column filter and the search box (R13.4). */
    clearAll,
    /** Registers the "Clear all filters" button; it is disabled while nothing is active. */
    bindClearButton(btn: HTMLButtonElement) {
      clearButton = btn;
      btn.addEventListener('click', clearAll);
      refreshUi();
    },
    /** Rebuilds the Legal Status column for a country. Null shows "No data". */
    setCountry(country: string | null, region: string | null = null) {
      if (!built) {
        pending = { country, region };
        return Promise.resolve();
      }
      return table.replaceData(buildRows(store, country, region));
    },
  };
}
