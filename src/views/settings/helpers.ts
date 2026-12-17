import { isCollapsed, toggleCollapsed } from '../../ui/collapseState';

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

/** Infers holding metadata (accumulating or distributing, asset class, region) from a fund name. */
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
  } else if (/\bGOLD\b|COMMODITY|COMMODITIES/i.test(name)) {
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

  return { shortName: shortNameFrom(name, isin), acc, assetClass, region };
}

const FILLER =
  /\([^)]*\)|(?<![\w&-])(iShares|Vanguard|Xtrackers|Amundi|SPDR|Invesco|Lyxor|WisdomTree|UBS|HSBC|BNP|VanEck|Franklin|JPMorgan|L&G|Core|Prime|MSCI|FTSE|UCITS|ETF|ETC|Global|Acc|Dist|Accumulating|Distributing|USD|EUR|Inc\.?|SE|AG|Class|\d[CD])(?![\w&-])/gi;

/** The leading words of the name, without provider and fund wording, that fit 10 characters. */
function shortNameFrom(name: string, isin: string): string {
  const words = name.replace(FILLER, ' ').split(/\s+/).filter(Boolean);
  let short = '';
  for (const word of words) {
    const next = short ? `${short} ${word}` : word;
    if (next.length > 10) break;
    short = next;
  }
  return short || words[0]?.slice(0, 10) || isin;
}
