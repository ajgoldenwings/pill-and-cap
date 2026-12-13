import './styles/tokens.css';
import './styles/base.css';
import { loadStore } from './data/store';
import { createTable } from './ui/table';
import { createCategoryChart } from './ui/charts';

import { createCountrySelector } from './ui/country';
import { DEFAULT_COUNTRY } from './ui/country-state';
import { loadLatestReviewed } from './data/sources';
import { disposeDetailCharts, showDetail } from './ui/detail';
import { detailHref, parseRoute } from './ui/detail-model';
import { showCompare } from './ui/compare';
import { compareHref, parseCompareRoute, withoutIds } from './ui/compare-model';

const reviewed = loadLatestReviewed();
document.getElementById('last-reviewed')!.textContent = reviewed
  ? `Sources last reviewed: ${reviewed}`
  : 'Sources last reviewed: not available (no sources recorded yet)';

const store = loadStore();
const { table, bindClearButton, setCountry } = createTable(document.getElementById('table')!, store, DEFAULT_COUNTRY);
// ---- hash routing: #/ (list) and #/s/<id> (detail). The country query is kept across both. ----
const listView = document.getElementById('list-view')!;
const detailView = document.getElementById('detail-view')!;
const compareView = document.getElementById('compare-view')!;
const compareLink = document.getElementById('compare-link') as HTMLAnchorElement;
bindClearButton(document.getElementById('clear-filters') as HTMLButtonElement);
let lastView: 'list' | 'detail' | 'compare' = 'list';
let lastDetail = '';

function render() {
  const route = parseRoute(location.hash);
  const isCompare = parseCompareRoute(location.hash) !== null;
  const isDetail = !isCompare && route.view === 'detail';
  listView.hidden = isDetail || isCompare;
  detailView.hidden = !isDetail;
  compareView.hidden = !isCompare;
  // The list-view link keeps the country query.
  compareLink.href = compareHref([], withoutIds(location.hash));
  if (isCompare) compareLink.setAttribute('aria-current', 'page');
  else compareLink.removeAttribute('aria-current');
  if (!isDetail) disposeDetailCharts();
  if (isCompare) {
    // Re-render only on navigation; the view updates the URL itself when the selection changes.
    showCompare(compareView, store, location.hash);
    lastView = 'compare';
    return;
  }
  if (isDetail) {
    const key = `${route.id}${location.hash}`;
    // Skip re-rendering for the duplicate events one navigation can fire.
    if (lastView !== 'detail' || key !== lastDetail) showDetail(detailView, store, route.id, location.hash);
    lastDetail = key;
  } else {
    document.title = 'Pill & Cap';
    // Tabulator needs a redraw after being hidden.
    if (lastView !== 'list') {
      try {
        table.redraw(true);
      } catch {
        /* table not built yet */
      }
    }
  }
  lastView = isDetail ? 'detail' : 'list';
}

window.addEventListener('hashchange', render);
window.addEventListener('popstate', render);

// Links with data-detail keep the current country query. Modified clicks use the plain href.
document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-detail]');
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  location.hash = detailHref(a.dataset.detail!, location.hash);
});

// R12.4: the selector UI is hidden, so the country is fixed to the default.
// To re-enable, call createCountrySelector(host, store, (sel) => { setCountry(sel.country, sel.region); render(); }).
void createCountrySelector;
setCountry(DEFAULT_COUNTRY, null);
// Page-level chart on the list view. It lives as long as the page, so it is not part of route cleanup.
if (!createCategoryChart(document.getElementById('class-chart') as HTMLCanvasElement, store.substances)) {
  document.getElementById('chart-title')?.closest('section')?.setAttribute('hidden', '');
}

render();
