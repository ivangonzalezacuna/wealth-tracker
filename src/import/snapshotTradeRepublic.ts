import { t } from '../i18n';
import { isValidISIN, normalizeISIN } from '../model/isin';

import type {
  PdfTextItem,
  PdfTextPage,
  StatementPosition,
  SnapshotStatement,
} from './snapshotStatement';

// English is deliberately absent until the broker's actual valuation labels are verified.
const statementLocales = {
  de: {
    title: 'VERMOGENSUBERSICHT',
    marketValue: 'KURSWERT IN EUR',
    unitPrice: 'KURS PRO STUCK',
    positionCount: /ANZAHL POSITIONEN:\s*(\d+)/,
    page: /Seite\s+(\d+)\s+von\s+(\d+)/i,
  },
};

function plain(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseStatementAmount(token: string, locale: 'de' | 'en'): number {
  const pattern =
    locale === 'de' ? /^(?:\d+|\d{1,3}(?:\.\d{3})+),\d{2}$/ : /^(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/;
  if (!pattern.test(token)) throw new Error(t.statementError.invalidAmount);
  const value = Number(
    locale === 'de' ? token.replaceAll('.', '').replace(',', '.') : token.replaceAll(',', ''),
  );
  if (!Number.isSafeInteger(Math.round(value * 100)))
    throw new Error(t.statementError.amountTooLarge);
  return value;
}

export function statementLines(page: PdfTextPage): string[] {
  const rows: { y: number; items: PdfTextItem[] }[] = [];
  for (const item of [...page.items].sort((a, b) => b.y - a.y || a.x - b.x)) {
    if (!item.text.trim()) continue;
    const last = rows[rows.length - 1];
    const row = last && Math.abs(last.y - item.y) <= 2 ? last : undefined;
    if (row) row.items.push(item);
    else rows.push({ y: item.y, items: [item] });
  }
  return rows.map((r) =>
    r.items
      .sort((a, b) => a.x - b.x)
      .map((i) => i.text.trim())
      .join(' '),
  );
}

function validDate(token: string): string {
  const [day, month, year] = token.split('.').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    throw new Error(t.statementError.invalidDate);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function matchesTradeRepublicStatement(pages: PdfTextPage[]): boolean {
  const text = plain(pages.flatMap(statementLines).join(' '));
  return /Trade Republic Bank/i.test(text) && text.includes(statementLocales.de.title);
}

export function parseTradeRepublicStatement(pages: PdfTextPage[]): SnapshotStatement {
  const byPage = pages.map(statementLines);
  const lines = byPage.flat();
  const text = plain(lines.join(' '));
  const locale = statementLocales.de;
  if (!matchesTradeRepublicStatement(pages)) throw new Error(t.statementError.germanOnly);
  if (!text.includes(locale.marketValue) || !text.includes(locale.unitPrice))
    throw new Error(t.statementError.noColumns);
  const dates = [...text.matchAll(/\bzum\s+(\d{2}\.\d{2}\.\d{4})\b/gi)].map((m) => validDate(m[1]));
  if (!dates.length || new Set(dates).size !== 1) throw new Error(t.statementError.missingDate);
  const warnings: string[] = [];
  const expectedPages = new Set<number>();
  const pageNumbers = new Set<number>();
  for (const pageLines of byPage) {
    const matches = [...pageLines.join(' ').matchAll(new RegExp(locale.page.source, 'gi'))];
    if (matches.length !== 1) throw new Error(t.statementError.pageNumbers);
    const pageNumber = Number(matches[0][1]);
    const pageCount = Number(matches[0][2]);
    if (pageNumber < 1 || pageNumber > pageCount || pageNumbers.has(pageNumber))
      throw new Error(t.statementError.duplicatePage);
    expectedPages.add(pageCount);
    pageNumbers.add(pageNumber);
  }
  if (expectedPages.size !== 1) throw new Error(t.statementError.pageCounts);
  const complete = [...expectedPages][0] === pages.length;
  if (!complete) warnings.push(t.statementError.incompletePages);

  const positions: StatementPosition[] = [];
  const seen = new Set<string>();
  byPage.forEach((pageLines, pageIndex) => {
    let inBrokerage = false;
    for (let i = 0; i < pageLines.length; i++) {
      const line = pageLines[i].trim();
      if (/^BROKERAGE$/i.test(line)) inBrokerage = true;
      if (/^(?:CASH|ANZAHL POSITIONEN:)/.test(line)) inBrokerage = false;
      if (!inBrokerage || !/^[\d.,]+\s+Stk\./i.test(line)) continue;
      const row = line.match(/^[\d.,]+\s+Stk\.\s+(.+?)\s+([\d.,]+)\s+([\d.,]+)(?:\s+EUR)?$/i);
      if (!row) throw new Error(t.statementError.columnsOnPage(pageIndex + 1));
      const continuation: string[] = [];
      let isin = '';
      for (let j = i + 1; j < Math.min(i + 5, pageLines.length); j++) {
        if (/^[\d.,]+\s+Stk\.|^ANZAHL POSITIONEN:|^CASH$/i.test(pageLines[j])) break;
        const identifier = pageLines[j].match(/\bISIN:\s*(\S+)/i);
        if (identifier) {
          isin = normalizeISIN(identifier[1]);
          break;
        }
        continuation.push(pageLines[j].trim());
      }
      if (!isValidISIN(isin)) throw new Error(t.statementError.isinOnPage(pageIndex + 1));
      if (seen.has(isin)) throw new Error(t.statementError.duplicateIsin);
      seen.add(isin);
      parseStatementAmount(row[2], 'de');
      positions.push({
        isin,
        name: [row[1], ...continuation].join(' '),
        value: parseStatementAmount(row[3], 'de'),
        page: pageIndex + 1,
      });
    }
  });
  if (!positions.length) throw new Error(t.statementError.noPositions);
  const countMatches = [...text.matchAll(new RegExp(locale.positionCount.source, 'g'))];
  if (countMatches.length !== 1 || Number(countMatches[0][1]) !== positions.length)
    warnings.push(t.statementError.positionCount);

  const readTotal = (label: string): number | undefined => {
    const values: number[] = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      const match = line.match(new RegExp(`^${label}\\s+([\\d.,]+)(?:\\s+EUR)?$`, 'i'));
      if (match) values.push(parseStatementAmount(match[1], 'de'));
      else if (new RegExp(`^${label}$`, 'i').test(line)) {
        const next = lines[i + 1]?.trim().match(/^([\d.,]+)(?:\s+EUR)?$/);
        if (next) values.push(parseStatementAmount(next[1], 'de'));
      }
    }
    if (new Set(values).size > 1) throw new Error(t.statementError.conflictingTotals);
    return values[0];
  };
  const securities = readTotal('Brokerage');
  const summaryCash = readTotal('Cash');
  const cash = readTotal('Cashkonto');
  const total = readTotal('GESAMT');
  const cents = (n: number) => Math.round(n * 100);
  if (summaryCash !== undefined && cash !== undefined && cents(summaryCash) !== cents(cash))
    throw new Error(t.statementError.cashMismatch);
  const sum = positions.reduce((s, p) => s + cents(p.value), 0);
  if (!warnings.length && securities !== undefined && sum !== cents(securities))
    throw new Error(t.statementError.holdingsMismatch);
  if (
    securities !== undefined &&
    cash !== undefined &&
    total !== undefined &&
    cents(securities) + cents(cash) !== cents(total)
  )
    throw new Error(t.statementError.totalMismatch);
  if (securities === undefined || cash === undefined || total === undefined)
    warnings.push(t.statementError.unverifiedTotals);
  const verified = !warnings.length;
  return {
    documentType: 'trade-republic:valuation',
    date: dates[0],
    currency: 'EUR',
    positions,
    warnings,
    securities: verified ? securities : undefined,
    cash: verified ? cash : undefined,
    total: verified ? total : undefined,
  };
}
