import { isCollapsed, toggleCollapsed } from '../../ui/collapseState';

// ── Helpers ───────────────────────────────────────────────

/** Attach two-way sync between color swatch and hex text inputs. */
export function attachColorPickerSync(root: HTMLElement): void {
  root.querySelectorAll('.color-picker-wrap').forEach((wrap) => {
    const swatch = wrap.querySelector('.color-picker-swatch') as HTMLInputElement | null;
    const hex = wrap.querySelector('.color-picker-hex') as HTMLInputElement | null;
    if (!swatch || !hex) return;
    swatch.addEventListener('input', () => {
      hex.value = swatch.value;
    });
    hex.addEventListener('input', () => {
      const v = hex.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) swatch.value = v;
    });
  });
}

/** Attach click listeners to card headers for collapsing/expanding. */
export function attachCardCollapseListeners(root: HTMLElement): void {
  root.querySelectorAll<HTMLButtonElement>('.js-card-toggle').forEach((header) => {
    const card = header.closest<HTMLElement>('.card-collapsible');
    const body = card?.querySelector<HTMLElement>('.card-body');
    if (card && body) {
      body.id = header.getAttribute('aria-controls') || '';
      const key = card.dataset.cardKey;
      card.classList.toggle(
        'collapsed',
        key === 'config-history' || (!!key && isCollapsed('card:' + key)),
      );
      body.hidden = card.classList.contains('collapsed');
      header.setAttribute('aria-expanded', String(!body.hidden));
      body.setAttribute('aria-labelledby', header.id);
    }
    header.addEventListener('click', () => {
      const card = header.closest('.card-collapsible') as HTMLElement | null;
      if (!card) return;
      const key = card.dataset.cardKey;
      if (key && key !== 'config-history') {
        const collapsed = toggleCollapsed('card:' + key);
        card.classList.toggle('collapsed', collapsed);
      } else {
        card.classList.toggle('collapsed');
      }
      const body = card.querySelector<HTMLElement>('.card-body');
      if (body) body.hidden = card.classList.contains('collapsed');
      header.setAttribute('aria-expanded', String(!card.classList.contains('collapsed')));
    });
  });
  attachItemCollapseListeners(root);
}

/** Attach click listeners to individual item headers for collapsing/expanding. */
function attachItemCollapseListeners(root: HTMLElement): void {
  root.querySelectorAll('.js-item-toggle').forEach((header) => {
    header.addEventListener('click', (e) => {
      // Don't toggle when clicking the delete button
      if ((e.target as HTMLElement | null)?.closest('.btn-danger')) return;
      const item = header.closest('.item-collapsible') as HTMLElement | null;
      if (!item) return;
      item.classList.toggle('item-collapsed');
      // Persist via stable key if available
      const stableKey = _itemStableKey(item);
      if (stableKey) {
        toggleCollapsed(stableKey);
      }
    });
  });
  // Reapply persisted item collapse state
  root.querySelectorAll('.item-collapsible').forEach((item) => {
    const stableKey = _itemStableKey(item as HTMLElement);
    if (stableKey && isCollapsed(stableKey)) {
      item.classList.add('item-collapsed');
    }
  });
}

/** Derive a stable persistence key for a settings item row. */
function _itemStableKey(item: HTMLElement): string | null {
  // Account rows: use the hidden id field
  if (item.classList.contains('settings-acct-row')) {
    const id = (item.querySelector('[data-field="id"]') as HTMLInputElement | null)?.value;
    return id ? 'item:acct:' + id : null;
  }
  // Holding rows: use the ISIN field
  if (item.classList.contains('settings-hold-row')) {
    const isin = (item.querySelector('[data-field="isin"]') as HTMLInputElement | null)?.value;
    return isin ? 'item:hold:' + isin : null;
  }
  // Goal rows: use label, falling back to targetNetWorth
  if (item.classList.contains('settings-goal-row')) {
    const label = (
      item.querySelector('[data-field="label"]') as HTMLInputElement | null
    )?.value?.trim();
    const nw = (
      item.querySelector('[data-field="targetNetWorth"]') as HTMLInputElement | null
    )?.value?.trim();
    const key = label || nw;
    return key ? 'item:goal:' + key : null;
  }
  return null;
}

/** Generate a stable snake_case slug from a label. */
function slugify(label: string): string {
  const result = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 30);
  return result || 'account';
}

/** Generate a collision-free ID from a label, avoiding any id in `taken`. */
export function generateId(label: string, taken: Set<string>): string {
  const rawBase = slugify(label);
  const base = rawBase.startsWith('etf_') ? rawBase.slice(4) || 'account' : rawBase;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}

/** Generate a random muted hex color for a new holding. */
export function randomColor(): string {
  const h = Math.random() * 360;
  const s = 0.45,
    l = 0.55;
  // HSL to hex conversion
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r, g, b;
  if (h < 60) {
    r = c;
    g = x;
    b = 0;
  } else if (h < 120) {
    r = x;
    g = c;
    b = 0;
  } else if (h < 180) {
    r = 0;
    g = c;
    b = x;
  } else if (h < 240) {
    r = 0;
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    g = 0;
    b = c;
  } else {
    r = c;
    g = 0;
    b = x;
  }
  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Parse an ETF/fund name (from any imported broker's transaction data) to
 * infer holding metadata. Operates on the canonical Transaction.name field -
 * not broker-specific. Typical names:
 *   "iShares Core MSCI World UCITS ETF USD (Acc)"
 *   "iShares Core MSCI EM IMI UCITS ETF USD (Acc)"
 *   "iShares € Aggregate Bond UCITS ETF EUR (Dist)"
 *   "Vanguard FTSE All-World UCITS ETF (USD) Accumulating"
 *   "Xtrackers MSCI Emerging Markets UCITS ETF 1C"
 */
export function parseHoldingName(
  name: string,
  isin: string,
): { shortName: string; acc: boolean; assetClass: string; region: string } {
  const upper = (name || '').toUpperCase();

  // Acc vs Dist
  // Check for explicit (Acc)/(Dist) or Accumulating/Distributing keywords
  let acc = true; // default to accumulating
  if (/\(DIST\)|DISTRIBUTING/i.test(name)) {
    acc = false;
  } else if (/\(ACC\)|ACCUMULATING/i.test(name)) {
    acc = true;
  }

  // Asset class
  let assetClass = 'equity';
  if (/BOND|AGGREGATE|FIXED.?INCOME|TREASURY|GOVT/i.test(name)) {
    assetClass = 'bond';
  } else if (/REIT|REAL.?ESTATE|PROPERTY/i.test(name)) {
    assetClass = 'reit';
  } else if (/GOLD|COMMODITY|COMMODITIES/i.test(name)) {
    assetClass = 'commodity';
  }

  // Region
  let region = 'developed';
  if (/EMERGING|EM IMI/i.test(name) || /\bEM\b/.test(upper)) {
    region = 'emerging';
  } else if (/ALL.?WORLD|ACWI/i.test(name)) {
    region = 'global';
  } else if (/EUROPE|EURO\b|STOXX|€/i.test(name)) {
    region = 'europe';
  } else if (/S&P.?500|NASDAQ|US\b|USA\b|AMERICA/i.test(name)) {
    region = 'us';
  } else if (/GLOBAL|AGGREGATE|WORLD/i.test(name)) {
    region = 'global';
  }

  // Short name generation
  // Produce compact, recognizable labels similar to what brokers display.
  // Strategy: match specific fund characteristics from the cleaned name,
  // building a short label from [Index/Asset] + [Variant] components.
  let shortName = isin; // fallback to full ISIN

  // ── Step 1: Try well-known specific patterns (most specific first) ──
  // These cover the top ~150 ETFs by AUM in Europe (iShares, Vanguard,
  // Xtrackers, Amundi, SPDR). Labels mimic broker short-name conventions.
  const INDEX_SHORTCUTS: [RegExp, string][] = [
    // ── MSCI Equity - specific variants first ──
    [/MSCI\s+EM\s+IMI/i, 'EM IMI'],
    [/MSCI\s+World\s+SRI/i, 'World SRI'],
    [/MSCI\s+World\s+ESG/i, 'World ESG'],
    [/MSCI\s+World\s+Small/i, 'World SC'],
    [/MSCI\s+World\s+Mom/i, 'World Mom'],
    [/MSCI\s+World\s+Val/i, 'World Val'],
    [/MSCI\s+World\s+Min.*Vol/i, 'World MV'],
    [/MSCI\s+World\s+Qual/i, 'World Qual'],
    [/MSCI\s+ACWI\s+SRI/i, 'ACWI SRI'],
    [/MSCI\s+ACWI/i, 'ACWI'],
    [/MSCI\s+EM\s+SRI/i, 'EM SRI'],
    [/MSCI\s+EM(\s|$)/i, 'EM'],
    [/MSCI\s+World/i, 'World'],
    [/MSCI\s+Europe\s+SRI/i, 'Eur SRI'],
    [/MSCI\s+Europe/i, 'Europe'],
    [/MSCI\s+USA\s+SRI/i, 'USA SRI'],
    [/MSCI\s+USA/i, 'USA'],
    [/MSCI\s+Japan/i, 'Japan'],
    [/MSCI\s+Pacific/i, 'Pacific'],

    // ── FTSE ──
    [/FTSE\s+All.?World\s+High\s*Div/i, 'FTSE AW HD'],
    [/FTSE\s+All.?World/i, 'FTSE AW'],
    [/FTSE\s+Dev.*World/i, 'FTSE Dev'],
    [/FTSE\s+Dev.*Europe/i, 'FTSE Eur'],
    [/FTSE\s+Dev.*Asia/i, 'FTSE Asia'],
    [/FTSE\s+EM/i, 'FTSE EM'],
    [/FTSE\s+100/i, 'FTSE 100'],
    [/FTSE\s+250/i, 'FTSE 250'],

    // ── S&P / US ──
    [/S&P\s*500\s+Info/i, 'SP500 IT'],
    [/S&P\s*500\s+Health/i, 'SP500 HC'],
    [/S&P\s*500\s+Financ/i, 'SP500 Fin'],
    [/S&P\s*500\s+Energy/i, 'SP500 Ene'],
    [/S&P\s*500\s+ESG/i, 'SP500 ESG'],
    [/S&P\s*500/i, 'S&P 500'],
    [/NASDAQ.?100/i, 'Nasdaq100'],
    [/Dow\s*Jones.*Ind/i, 'DJIA'],
    [/Russell\s*2000/i, 'Russ 2000'],

    // ── European equity ──
    [/EURO\s*STOXX\s*50/i, 'EuroSt 50'],
    [/STOXX\s*Europe\s*600/i, 'Stx Eur600'],
    [/DAX/i, 'DAX'],
    [/CAC\s*40/i, 'CAC 40'],

    // ── Asia / Other equity ──
    [/Nikkei\s*225/i, 'Nikkei'],
    [/TOPIX/i, 'TOPIX'],
    [/Hang\s*Seng/i, 'Hang Seng'],
    [/CSI\s*300/i, 'CSI 300'],
    [/MSCI\s+China/i, 'China'],
    [/MSCI\s+India/i, 'India'],

    // ── Bonds - Government ──
    [/Euro\s+Gov.*?(\d+[-–]\d+\s*(?:yr?|Year))/i, 'EGov $1'],
    [/Euro\s+Gov(ernment|t)?\s+Bond/i, 'EUR Govt'],
    [/US\s+Treas.*?(\d+[-–]\d+\s*(?:yr?|Year))/i, 'USTrs $1'],
    [/US\s+Treas/i, 'US Treas'],
    [/Glob.*Gov/i, 'Glb Govt'],

    // ── Bonds - Corporate ──
    [/Euro\s+(Corp|Corporate)\s+Bond/i, 'EUR Corp'],
    [/USD\s+(Corp|Corporate)\s+Bond/i, 'USD Corp'],
    [/Glob.*(Corp|Credit)/i, 'Glb Corp'],

    // ── Bonds - Aggregate / Multi ──
    [/Glob.*Agg.*EUR/i, 'GlbAgg EUR'],
    [/Glob.*Agg/i, 'Glb Agg'],
    [/Euro.*Agg/i, 'EUR Agg'],
    [/US.*Agg/i, 'US Agg'],

    // ── Bonds - High Yield ──
    [/EUR?.*High\s*Yield/i, 'EUR HY'],
    [/US.*High\s*Yield/i, 'US HY'],
    [/Glob.*High\s*Yield/i, 'Glb HY'],

    // ── Bonds - Inflation-linked ──
    [/Inflation.?Link.*EUR/i, 'EUR IL'],
    [/Inflation.?Link.*US/i, 'US TIPS'],
    [/TIPS/i, 'US TIPS'],

    // ── Real estate ──
    [/Glob.*REIT/i, 'Glb REIT'],
    [/Develop.*Prop|Dev.*Real/i, 'Dev REIT'],
    [/US\s+REIT|US.*Prop/i, 'US REIT'],
    [/Europ.*REIT|Europ.*Prop/i, 'Eur REIT'],

    // ── Commodities ──
    [/Gold/i, 'Gold'],
    [/Silver/i, 'Silver'],
    [/Diversif.*Commod|Broad.*Commod/i, 'Commod'],
    [/Physic.*Gold/i, 'Phys Gold'],

    // ── Thematic / Sector ──
    [/Clean\s*Energy/i, 'Clean Ene'],
    [/Digital.*Security|Cyber/i, 'Cyber'],
    [/Automat.*Robot/i, 'Robot'],
    [/Healthcare/i, 'Healthcr'],
    [/Ageing\s*Pop/i, 'Ageing'],
    [/Water/i, 'Water'],
    [/Glob.*Infra/i, 'Infra'],
  ];
  for (const [re, label] of INDEX_SHORTCUTS) {
    if (re.test(name)) {
      // Handle capture groups (e.g. "7-10yr" in bond maturity patterns)
      const m = name.match(re);
      if (m && m[1] && label.includes('$1')) {
        // Normalize maturity: "7-10yr" / "1-3 Year" → "7-10Y"
        const normed = m[1].trim().replace(/\s*(Year|yr?)/i, 'Y');
        shortName = label.replace('$1', normed).slice(0, 10);
      } else {
        shortName = label;
      }
      return { shortName, acc, assetClass, region };
    }
  }

  // Strip the provider prefix, strip "(Acc)"/"(Dist)", strip "UCITS ETF ..."
  const cleaned = name
    .replace(/\(Acc\)|\(Dist\)|Accumulating|Distributing/gi, '')
    .replace(/UCITS\s+ETF.*/i, '')
    .replace(
      /^(iShares|Vanguard|Xtrackers|Amundi|SPDR|Invesco|Lyxor|WisdomTree|UBS|HSBC|BNP)\s*(Core\s*)?/i,
      '',
    )
    .trim();
  if (cleaned) {
    // Build a compact abbreviation from remaining words
    const words = cleaned.split(/\s+/).filter((w) => w.length > 0);
    if (words.length <= 2) {
      shortName = words.join(' ').slice(0, 10);
    } else if (words.length === 3) {
      // Abbreviate third word if needed to fit in 10 chars
      const joined = words.join(' ');
      shortName = joined.length <= 10 ? joined : (words[0] + ' ' + words[1]).slice(0, 10);
    } else {
      // Take initials of long names
      shortName = words
        .map((w) => w[0])
        .join('')
        .toUpperCase()
        .slice(0, 10);
    }
  }

  return { shortName, acc, assetClass, region };
}

/** Subtract N months from a YYYY-MM-DD date string, returning YYYY-MM-DD.
 *  Builds the result from local getFullYear/getMonth/getDate (never
 *  toISOString(), which converts to UTC and can roll the date back a day
 *  in any UTC+ timezone, including Europe/Berlin). */
export function subtractMonths(dateStr: string, months: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setMonth(d.getMonth() - months);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
