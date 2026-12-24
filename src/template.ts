import { t } from './i18n';
import { languageToggle } from './ui/languageToggle';
import { APP_TITLE } from './appInfo';
import { brandMarkSvg } from './ui/brandMark';
import { headerMenuMarkup } from './ui/headerMenu';
import { searchHtml } from './ui/search';

const navIcon = (body: string) =>
  `<svg class="nav-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export function appTemplate(): string {
  return `
<header>
  <h1>${brandMarkSvg({ className: 'brand-mark--header' })}<span>${APP_TITLE}</span></h1>
  <h2 id="page-title" class="page-title">${t.shell.nav.networth}</h2>
  <div class="page-sub-row"><p class="page-sub" id="page-sub"></p><button type="button" id="sync-sub" class="sync-sub" hidden></button></div>
  <div class="sub" id="app-sub">${t.shell.appSubtitle}</div>
  ${headerMenuMarkup()}
  <div id="auth-bar">
    <span id="auth-status" class="auth-status"></span>
    <button type="button" id="sync-status" class="status-pill sync-chip" hidden></button>
    <button id="btn-signin-global" class="btn btn-primary btn-sm" hidden>${t.shell.signIn}</button>
  </div>
</header>

<nav class="nav" role="tablist" aria-label="${t.shell.nav.label}">
  <button id="tab-networth" class="active" data-section="networth" role="tab" aria-selected="true" aria-controls="networth">${navIcon('<path d="M3 20h18"/><path d="M4 15l5-5 4 3 7-7"/><path d="M15 6h5v5"/>')}<span>${t.shell.nav.networth}</span></button>
  <button id="tab-portfolio" data-section="portfolio" role="tab" aria-selected="false" aria-controls="portfolio">${navIcon('<path d="M11 3.1A9 9 0 1 0 20.9 13H11z"/><path d="M14 2.2A8 8 0 0 1 21.8 10H14z"/>')}<span>${t.shell.nav.portfolio}</span></button>
  <button id="tab-analytics" data-section="analytics" role="tab" aria-selected="false" aria-controls="analytics">${navIcon('<path d="M4 4v16h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>')}<span>${t.shell.nav.analytics}</span></button>
  <button id="tab-settings" data-section="settings" role="tab" aria-selected="false" aria-controls="settings">${navIcon('<path d="M4 6h8M16 6h4M4 12h2M10 12h10M4 18h10M18 18h2"/><circle cx="14" cy="6" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="16" cy="18" r="2"/>')}<span>${t.shell.nav.settings}</span></button>
  <button id="tab-log" class="log-btn" data-section="log" role="tab" aria-selected="false" aria-controls="log" aria-label="${t.shell.nav.logAria}">${navIcon('<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M4 10h16M12 13v5M9.5 15.5h5"/>')}<span>${t.shell.nav.log}</span></button>
</nav>

<main id="signin-screen" aria-labelledby="signin-screen-title">
  <span class="signin-tile">${brandMarkSvg({ className: 'brand-mark--tile' })}</span>
  <h2 id="signin-screen-title">${APP_TITLE}</h2>
  <p>${t.shell.localData}</p>
  <button type="button" id="btn-signin-screen" class="btn btn-primary">${t.shell.signInWithGoogle}</button>
  <p class="note" id="signin-screen-msg" role="status" aria-live="polite"></p>
  <a href="./privacy.html">${t.shell.privacyLink}</a>
  ${languageToggle('signin-lang')}
</main>

<div id="setup-banner" style="display:none"></div>

<!-- ════ NET WORTH ════ -->
<div id="networth" class="section active" role="tabpanel" aria-labelledby="tab-networth">
  <div id="nw-empty" style="display:none"><div class="card"><div class="empty-state">
    <div class="empty-title">Log your first month</div>
    <p class="u-fs-6 u-mb-7 u-measure u-mx-auto">One snapshot of your balances starts the net worth history. About 2 minutes a month.</p>
    <div class="empty-actions"><button class="btn btn-primary" data-first-snapshot>Add first snapshot</button><button class="btn btn-outline" data-restore>Restore a backup</button></div>
  </div></div></div>
  <div id="nw-content" style="display:none">
    <button type="button" class="btn btn-primary btn-sm nw-add" data-add-snapshot>+ Add snapshot</button>
    <div class="kpi-row" id="nw-kpis"></div>
    <div class="nw-grid">
    <div class="card">
      <div class="card-title" id="nw-chart-title">Net worth by account</div>
      <p class="status-bar status-warn" id="nw-gap-warn" role="note" hidden></p>
      <div class="chart-wrap chart-h-lg chart-zoomable"><div id="c-nw-hist" class="chart-host" role="img" aria-label="Net worth over time chart"></div></div>
    </div>
    <div class="card">
      <div class="card-title" id="nw-detail-title">Accounts</div>
      <div id="nw-detail"></div>
    </div>
    </div>
  </div>
  <div class="nw-bottom">
    <div id="nw-goal"></div>
    <div id="nw-planning"></div>
    <div id="nw-properties" hidden></div>
  </div>
</div>

<!-- ════ PORTFOLIO ════ -->
<div id="portfolio" class="section" role="tabpanel" aria-labelledby="tab-portfolio">
  <div class="subnav range-toggle" id="portfolio-subnav" role="tablist" aria-label="${t.portfolio.subnavLabel}">
    <button id="tab-holdings" class="btn btn-sm btn-ghost active" data-subview="holdings" role="tab" aria-selected="true" aria-controls="subview-holdings">${t.portfolio.holdingsTab}</button>
    <button id="tab-contributions" class="btn btn-sm btn-ghost" data-subview="contributions" role="tab" aria-selected="false" aria-controls="subview-contributions">${t.portfolio.contributionsTab}</button>
    <button id="tab-dividends" class="btn btn-sm btn-ghost" data-subview="dividends" role="tab" aria-selected="false" aria-controls="subview-dividends">${t.portfolio.dividendsTab}</button>
  </div>
  <div class="subview" id="subview-holdings" role="tabpanel" aria-labelledby="tab-holdings" style="display:block">
    <div id="port-empty" style="display:none"><div class="card"><div class="empty-state">
      <div class="empty-title">${t.portfolio.noDataTitle}</div>
      <p class="u-fs-6 u-mb-5">${t.portfolio.noDataBody}</p>
      <button class="btn btn-primary" data-goto="log">${t.portfolio.importCsv}</button>
    </div></div></div>
    <div id="port-content" style="display:none">
      <p class="note u-mb-4" id="port-asof-note" hidden></p>
      <div class="u-mb-3 status-bar status-warn" id="port-balance-note" hidden></div>
      <div class="kpi-row" id="port-kpis"></div>
      <div class="two-col port-two">
        <div class="card" id="port-return-card">
          <div class="card-title">${t.portfolio.totalReturnCard}</div>
          <div id="port-summary"></div>
        </div>
        <div class="card" id="port-alloc-card" data-view="target">
          <div class="card-title port-alloc-title">${t.portfolio.allocation}</div>
          <div class="range-toggle segmented" id="port-alloc-basis" role="group" aria-label="${t.portfolio.allocationView}" hidden>
            <button type="button" class="btn btn-sm btn-ghost active" data-basis="target" aria-pressed="true">${t.portfolio.marketVsTarget}</button>
            <button type="button" class="btn btn-sm btn-ghost" data-basis="cost" aria-pressed="false">${t.portfolio.purchaseCost}</button>
          </div>
          <div id="port-drift"></div>
          <div class="chart-wrap chart-h-sm chart-h-fit" id="port-alloc-cost"><div id="c-port-donut" class="chart-host" role="img" aria-label="${t.portfolio.costChartLabel}"></div></div>
        </div>
      </div>
      <div class="card">
        <div class="card-title">${t.portfolio.holdingsTab}</div>
        <div class="tbl" role="table" aria-label="${t.portfolio.holdingsTab}"><div id="port-table"></div></div>
        <div id="port-pagination" class="pagination"></div>
      </div>
    </div>
  </div>
  <div class="subview" id="subview-contributions" role="tabpanel" aria-labelledby="tab-contributions" style="display:none">
    <div id="dca-empty" style="display:none"><div class="card"><div class="empty-state">
      <div class="empty-title">${t.portfolio.noDataTitle}</div>
      <button class="btn btn-primary" data-goto="log">${t.portfolio.importCsv}</button>
    </div></div></div>
    <div id="dca-content" style="display:none">
      <div class="kpi-row" id="dca-kpis"></div>
      <div class="card">
        <div class="card-title-row"><div class="card-title">${t.contributions.purchases}</div><div id="c-dca-bar-period" class="range-toggle segmented" role="group" aria-label="${t.contributions.groupBy}" style="display:none"></div></div>
        <div class="chart-wrap chart-h-lg"><div id="c-dca-bar" class="chart-host" role="img" aria-label="${t.contributions.barChartLabel}"></div></div>
      </div>
      <div id="dca-proj-card"></div>
    </div>
  </div>
  <div class="subview" id="subview-dividends" role="tabpanel" aria-labelledby="tab-dividends" style="display:none">
    <div id="div-empty" style="display:none"><div class="card"><div class="empty-state">
      <div class="empty-title" id="div-empty-title">${t.portfolio.noDataTitle}</div>
      <p class="u-fs-6 u-mb-5 u-measure u-mx-auto" id="div-empty-body">${t.dividends.emptyNoDataBody}</p>
      <button class="btn btn-primary" data-goto="log">${t.portfolio.importCsv}</button>
    </div></div></div>
    <div id="div-content" style="display:none">
      <div class="kpi-row" id="div-kpis"></div>
      <div class="div-grid">
      <div class="card">
        <div class="card-title">${t.dividends.payments}</div>
        <div class="range-toggle segmented" id="div-filter" role="group" aria-label="${t.dividends.paymentType}" hidden>
          <button type="button" class="btn btn-sm btn-ghost active" data-kind="all" aria-pressed="true">${t.dividends.all}</button>
          <button type="button" class="btn btn-sm btn-ghost" data-kind="dividend" aria-pressed="false">${t.dividends.dividends}</button>
          <button type="button" class="btn btn-sm btn-ghost" data-kind="interest" aria-pressed="false">${t.dividends.interestFilter}</button>
        </div>
        <div class="tbl" role="table" aria-label="${t.dividends.historyLabel}"><div id="div-history"></div></div>
        <div id="div-pagination" class="pagination"></div>
        <p class="note div-disclaimer">${t.dividends.disclaimer}</p>
      </div>
      <div class="card">
        <div class="card-title">${t.dividends.byYear}</div>
        <div class="chart-wrap chart-h-sm"><div id="c-div-year" class="chart-host" role="img" aria-label="${t.dividends.byYearLabel}"></div></div>
        <div id="div-annual"></div>
        <div id="div-annual-pagination" class="pagination"></div>
      </div>
      </div>
    </div>
  </div>
</div>

<!-- ════ ANALYTICS ════ -->
<div id="analytics" class="section" role="tabpanel" aria-labelledby="tab-analytics">
  <div id="an-empty" style="display:none"><div class="card"><div class="empty-state">
    <div class="empty-title">No snapshots yet</div>
    <p class="u-fs-6 u-mb-7 u-measure u-mx-auto">Add at least one monthly snapshot to see analytics. Balance-growth cards unlock first; investment risk metrics need 24 recorded months plus deposit/withdrawal history.</p>
    <button class="btn btn-primary" data-first-snapshot>Add first snapshot</button>
  </div></div></div>
  <div id="an-content" style="display:none" data-tab="returns">

    <p class="status-bar status-warn" id="an-gap-warn" role="note" hidden></p>
    <div class="range-toggle segmented an-tabs" id="an-tabs" role="group" aria-label="Analytics view">
      <button type="button" class="btn btn-sm btn-ghost active" data-an-tab="returns" aria-pressed="true">Returns</button>
      <button type="button" class="btn btn-sm btn-ghost" data-an-tab="allocation" aria-pressed="false">Allocation</button>
      <button type="button" class="btn btn-sm btn-ghost" data-an-tab="risk" aria-pressed="false">Risk</button>
      <button type="button" class="btn btn-sm btn-ghost" data-an-tab="income" aria-pressed="false">Income</button>
    </div>
    <p class="note u-mb-4" id="an-asof-note" hidden></p>
    <div class="kpi-row" id="an-kpis-l1" data-an-panel="returns"></div>
    <p class="note u-mb-4" id="an-deposits-note" data-an-panel="returns" hidden>No deposits or withdrawals are recorded, and purchases only count where each holding has a month-end value, so some may show as returns. Add position values or deposits under Log data.</p>
    <p class="note u-mb-4" id="an-basis-note" data-an-panel="returns" hidden></p>
    <p class="note u-mb-4" id="an-jumps-note" data-an-panel="returns" hidden></p>
    <div id="an-balance-details" class="analytics-balance-details card" data-an-panel="returns">
      <div class="card-title">How my total balance changed</div>
      <p class="note">These include money you added or took out, so they are not investment returns.</p>
      <div id="an-kpis-l2"></div>
    </div>

    <!-- Investment returns and allocation -->
    <div id="an-level2">
      <div class="card an-contrib-card" data-an-panel="returns">
        <div class="card-title-row"><div class="card-title">Contributions vs market</div><div id="c-an-contrib-period" class="range-toggle segmented" role="group" aria-label="Group contributions and market movement by" style="display:none"></div><span class="info-tip" data-tip="Market movement is the change in investment value not explained by recorded flows." data-tip-variant="" aria-label="Market movement is the change in investment value not explained by recorded flows." tabindex="0">?</span></div>
        <div class="chart-wrap chart-h-md chart-zoomable"><div id="c-an-contrib" class="chart-host" role="img" aria-label="Investment balance breakdown chart"></div></div>
        <p class="note an-insight" id="an-insight-gain"></p>
      </div>

      <div class="card an-returns-card" data-an-panel="returns">
        <div class="card-title ret-title">Investment returns<span class="ret-legend" id="an-returns-legend" role="img" aria-label="Colour key: red months lost, green months gained, a stronger colour means a bigger percentage">Loss<span class="ret-gradient"></span>Gain</span><span class="info-tip" data-tip="Cash-flow-adjusted monthly returns. The year total compounds the available months. Tap a year for details." data-tip-variant="" aria-label="Cash-flow-adjusted monthly returns. The year total compounds the available months. Tap a year for details." tabindex="0">?</span></div>
        <div id="an-returns"></div>
        <div id="an-returns-pagination" class="pagination"></div>
      </div>

      <div class="analytics-allocation-grid" id="an-allocation-card">
          <section class="card alloc-panel" data-an-panel="allocation" aria-labelledby="an-alloc-acct-title">
            <div class="alloc-panel-head">
              <span class="alloc-panel-title" id="an-alloc-acct-title">Accounts</span>              <span class="alloc-panel-sub">Latest snapshot balances</span>
              <span class="info-tip" data-tip="Accounts use the latest snapshot balances, including savings and pensions. Holdings use purchase costs, not market values, so the two totals differ." data-tip-variant="" aria-label="Accounts use the latest snapshot balances, including savings and pensions. Holdings use purchase costs, not market values, so the two totals differ." tabindex="0">?</span>
            </div>
            <div id="an-alloc-acct-toggle-wrap" class="chart-controls alloc-controls"></div>
            <p class="note alloc-empty" id="an-alloc-acct-empty" hidden>No account balances in the latest snapshot.</p>
            <div class="chart-wrap chart-h-fit chart-tools"><div id="c-an-alloc-acct" class="chart-host" role="img" aria-label="Allocation by account chart"></div></div>
          </section>
          <section class="card alloc-panel" data-an-panel="allocation" aria-labelledby="an-alloc-hold-title">
            <div class="alloc-panel-head">
              <span class="alloc-panel-title" id="an-alloc-hold-title">Holdings</span>
              <span class="alloc-panel-sub">Purchase costs</span>
              <button type="button" class="btn btn-sm btn-ghost alloc-head-action" id="an-alloc-hold-inactive" aria-pressed="false" hidden></button>
            </div>
            <div id="an-alloc-hold-toggle-wrap" class="chart-controls alloc-controls"></div>
            <p class="note alloc-empty" id="an-alloc-hold-empty" hidden>No holding purchases to break down yet.</p>
            <div class="chart-wrap chart-h-fit chart-tools"><div id="c-an-alloc-hold" class="chart-host" role="img" aria-label="Allocation by holding chart"></div></div>
          </section>
      </div>
    </div>

    <div class="an-pair">
      <div class="card" id="an-advanced" data-an-panel="risk">
        <h2 class="card-title">How risky was it?</h2>
      <div id="an-advanced-content">
        <div id="an-risk-metrics-note-card" style="display:none">
          <div id="an-risk-metrics-note" class="note"></div>
        </div>
        <p class="note an-insight" id="an-insight-risk"></p>
        <div class="kpi-row kpi-row-groups" id="an-kpis-risk"></div>

        <div class="analytics-subsection" id="an-drawdown-card">
          <div class="card-title">Investment drawdown history</div>
          <div class="chart-wrap chart-h-md chart-zoomable"><div id="c-an-drawdown" class="chart-host" role="img" aria-label="Portfolio drawdown chart"></div></div>
        </div>

        <div class="analytics-subsection" id="an-rolling-cagr-card">
          <div class="card-title">Rolling 3-year investment CAGR</div>
          <div id="an-rolling-cagr-note" class="note" style="display:none"></div>
          <div class="chart-wrap chart-h-md chart-zoomable"><div id="c-an-rolling-cagr" class="chart-host" role="img" aria-label="Rolling CAGR chart"></div></div>
        </div>
      </div>
      </div>

      <div class="card" id="an-income" data-an-panel="income" style="display:none">
        <h2 class="card-title">What income did I get?</h2>
        <p class="note analytics-scope-note">Dividends and interest, net, after tax withheld, up to your latest transaction.</p>
        <div id="an-kpis-income"></div>
        <div class="card-title-row"><div class="card-title">Income</div><div id="c-an-income-period" class="range-toggle segmented" role="group" aria-label="Group income by" style="display:none"></div></div>
        <div class="chart-wrap chart-h-md chart-zoomable"><div id="c-an-income" class="chart-host" role="img" aria-label="Income history chart"></div></div>
      </div>
    </div>

  </div>
</div>

<!-- ════ SETTINGS ════ -->
<div id="settings" class="section" role="tabpanel" aria-labelledby="tab-settings">
  <div id="settings-content"></div>
  <div id="draft-bar" class="card draft-bar" role="region" aria-label="Unsaved changes" hidden>
    <div class="draft-bar-text"><b></b><span class="note"></span></div>
    <button type="button" class="btn btn-ghost btn-sm" id="btn-draft-discard-all">Discard</button>
    <button type="button" class="btn btn-primary btn-sm" id="btn-draft-save-all">Save all</button>
  </div>
</div>

<!-- ════ LOG ════ -->
<div id="log" class="section" role="tabpanel" aria-labelledby="tab-log">
  <div id="auth-prompt" class="card" style="display:none">
    <div class="empty-state">
      <div class="empty-title">${t.shell.authPromptTitle}</div>
      <p class="u-fs-6 u-mb-7 u-ink-2">${t.shell.authPromptBody}</p>
      <button id="btn-signin" class="btn btn-primary">${t.shell.signInWithGoogle}</button>
    </div>
  </div>

  <div id="log-content">
    <div class="log-toolbar" id="log-toolbar">
      <div class="subnav range-toggle" id="log-subnav" role="tablist" aria-label="${t.log.subnavLabel}">
        <button id="log-tab-transactions" class="btn btn-sm btn-ghost active" data-logview="transactions" role="tab" aria-selected="true" aria-controls="csv-import-card">${t.log.transactions} <span class="log-tab-count" id="log-count-transactions"></span></button>
        <button id="log-tab-snapshots" class="btn btn-sm btn-ghost" data-logview="snapshots" role="tab" aria-selected="false" aria-controls="balance-card">${t.log.snapshots} <span class="log-tab-count" id="log-count-snapshots"></span></button>
      </div>
      <div class="log-toolbar-actions" id="snap-add-row">
        <button class="btn btn-primary btn-sm btn-add-snap" id="btn-add-snap" aria-label="${t.log.addSnapshot}" title="${t.log.addSnapshotTitle}"><svg class="btn-add-snap-icon" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M6 2v8M2 6h8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span class="btn-add-snap-long">${t.log.addSnapshot}</span></button>
      </div>
    </div>

    <div class="card log-panel" id="csv-import-card" role="tabpanel" aria-labelledby="log-tab-transactions">
      <div class="log-card-actions">
        <button type="button" class="btn btn-outline btn-sm log-tx-action log-import-toggle" id="btn-toggle-import" aria-expanded="false" aria-haspopup="dialog" aria-controls="csv-import-modal">${t.log.importCsv}</button>
        <button class="btn btn-outline btn-sm log-tx-action" id="btn-add-tx">${t.log.addTransaction}</button>
      </div>
      <div id="import-msg" class="log-inline-msg" role="status" aria-live="polite"></div>
      <div id="tx-msg" class="log-inline-msg" role="status" aria-live="polite"></div>

      <div id="tx-ledger-card" class="log-panel-body">
        <div class="filter-bar log-filter-bar" id="tx-filter-bar">
          ${searchHtml({ id: 'tx-search', placeholder: t.log.searchPlaceholder, ariaLabel: t.log.searchTransactions })}
          <div class="filter-bar-actions">
            <button class="btn btn-outline btn-sm" id="btn-start-del-txs" aria-pressed="false">${t.log.select}</button>
          </div>
          <div class="filter-groups" id="tx-filter-groups">
            <div class="filter-group" hidden><div id="tx-source-filter" class="range-toggle segmented filter-chips" role="group" aria-label="${t.log.filterBySource}"></div></div>
            <div class="filter-group"><div id="tx-type-filter" class="range-toggle segmented filter-chips" role="group" aria-label="${t.log.filterByType}"></div></div>
          </div>
          <div class="bulk-actions" id="tx-bulk-actions" hidden>
            <button class="btn btn-ghost btn-sm" id="btn-tx-select-all">${t.log.selectAll}</button>
            <button class="btn btn-ghost btn-sm" id="btn-tx-clear-all">${t.log.deselectAll}</button>
            <button class="btn btn-danger btn-sm" id="btn-del-txs" disabled>${t.common.delete}</button>
          </div>
        </div>
        <div class="filter-status" id="tx-filter-status" role="status" hidden></div>
        <div class="tbl">
          <div id="tx-ledger-wrap"><div id="tx-ledger-list" class="tx-ledger-grid" role="table" aria-label="${t.log.ledgerLabel}"></div></div>
        </div>
        <div id="tx-pagination" class="pagination"></div>
      </div>
    </div>

    <div class="dialog-overlay csv-import-overlay" id="csv-import-modal" hidden>
      <div class="dialog-card csv-import-dialog" role="dialog" aria-labelledby="csv-import-title" tabindex="-1">
        <div class="dialog-header csv-import-head">
          <div class="dialog-title" id="csv-import-title">${t.log.importCsv}</div>
        </div>
        <div id="csv-import-panel" class="log-import-panel" hidden>
          <div class="drop-zone" id="drop-zone">
            <input type="file" id="csv-file-input" accept=".csv" aria-label="${t.log.chooseFile}">
            <div id="csv-import-label" class="drop-zone-label">${t.log.dropFile}</div>
            <div id="csv-import-hint" class="drop-zone-hint">${t.log.orBrowse}</div>
          </div>
          <p class="note log-import-note">${t.log.importNote}</p>
        </div>
        <div id="import-preview" class="log-panel-body import-preview" hidden></div>
      </div>
    </div>

    <div class="card log-panel" id="balance-card" role="tabpanel" aria-labelledby="log-tab-snapshots" hidden>
      <div class="log-panel-head">
        <div class="card-title">${t.log.snapshotHistory}</div>
        <span class="log-panel-meta" id="snap-latest-meta"></span>
      </div>
      <div id="snap-msg" class="log-inline-msg" role="status" aria-live="polite"></div>
      <div class="log-panel-body">
        <div class="month-strip" id="snap-strip" hidden></div>
        <div class="filter-bar log-filter-bar" id="snap-filter-bar">

          ${searchHtml({ id: 'snap-search', placeholder: t.log.snapshotSearchPlaceholder, ariaLabel: t.log.snapshotSearchLabel })}
          <div class="filter-bar-actions">
            <button class="btn btn-outline btn-sm" id="btn-start-del-snaps" aria-pressed="false">${t.log.select}</button>
          </div>
          <div class="bulk-actions" id="snap-bulk-actions" hidden>
            <button class="btn btn-ghost btn-sm" id="btn-snap-select-all">${t.log.selectAll}</button>
            <button class="btn btn-ghost btn-sm" id="btn-snap-clear-all">${t.log.deselectAll}</button>
            <button class="btn btn-danger btn-sm" id="btn-del-snaps" disabled>${t.common.delete}</button>
          </div>
        </div>
        <div class="filter-status" id="snap-filter-status" role="status" hidden></div>
        <div id="snaps-list" role="table" aria-label="${t.log.snapshotHistory}"></div>
        <div id="snap-pagination" class="pagination"></div>
      </div>
    </div>
  </div>
</div>
`;
}
