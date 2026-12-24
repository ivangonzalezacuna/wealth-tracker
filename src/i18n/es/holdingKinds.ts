import type * as En from '../en/holdingKinds';
import { num, plural } from '../plural';

export const intervals: typeof En.intervals = {
  weekly: 'Semanal',
  biweekly: 'Cada 2 semanas',
  monthly: 'Mensual',
  quarterly: 'Trimestral',
};

export const holdingKinds: typeof En.holdingKinds = {
  kinds: {
    fund: 'Fondo o ETF',
    etc: 'ETC o ETP',
    stock: 'Acción',
    crypto: 'Cripto',
    bond: 'Bono',
    derivative: 'Derivado',
    other: 'Otro',
  },
  isin: 'ISIN',
  isinOrTicker: 'ISIN o ticker',
  tickerOrId: 'Ticker o ID',
  assetClass: {
    equity: 'Renta variable',
    bond: 'Renta fija',
    money_market: 'Mercado monetario',
    reit: 'Inmobiliario',
    mixed: 'Mixto',
    commodity: 'Materias primas',
    cash_like: 'Equivalente a efectivo',
    other: 'Otros',
  },
  region: {
    none: 'Sin región',
    developed: 'Países desarrollados',
    emerging: 'Mercados emergentes',
    global: 'Global',
    europe: 'Europa',
    us: 'EE. UU.',
    other: 'Otras',
  },
  underlying: {
    precious_metals: 'Metales preciosos',
    industrial_metals: 'Metales industriales',
    energy: 'Energía',
    agriculture: 'Agricultura',
    other_commodity: 'Otra materia prima',
    crypto: 'Cripto',
  },
  backing: { physical: 'Física', synthetic: 'Sintética' },
  issuer: { government: 'Gobierno', corporate: 'Empresa' },
  product: {
    knockout: 'Turbo (knock-out)',
    warrant: 'Warrant',
    factor: 'Certificado factor',
    option: 'Opción',
    future: 'Futuro',
    other: 'Otro',
  },
  direction: { long: 'Largo', short: 'Corto' },
  fields: {
    ter: 'TER',
    region: 'Región',
    assetClass: 'Clase de activo',
    dividends: 'Dividendos',
    underlying: 'Subyacente',
    backing: 'Réplica',
    issuer: 'Emisor',
    coupon: 'Cupón',
    maturity: 'Vencimiento',
    product: 'Producto',
    direction: 'Dirección',
    expiry: 'Expiración',
  },
  notSet: 'Sin definir',
  terHint: 'Lo que cobra al año, por ejemplo 0,20 para un 0,20%.',
  terPlaceholder: 'p. ej. 0,20',
  couponPlaceholder: 'p. ej. 2,5',
  underlyingPlaceholder: 'p. ej. DAX',
  perYear: '% anual',
  dividendsHint:
    'Los fondos de acumulación reinvierten los dividendos. Los de distribución te los pagan.',
  accumulating: 'Acumulación',
  distributing: 'Distribución',
  matured: (month) => `Venció en ${month}. Cierra la posición o corrige la fecha.`,
  expired: (month) => `Expiró en ${month}. Cierra la posición o corrige la fecha.`,
  shortNameHint: 'Usa de 1 a 10 letras, dígitos, espacios, . - &',
};

export const autofill: typeof En.autofill = {
  noBuySince: (month) => `Sin compras desde ${month}`,
  shares: (count, crypto) =>
    `${count} ${
      crypto
        ? count === '1'
          ? 'unidad'
          : 'unidades'
        : count === '1'
          ? 'participación'
          : 'participaciones'
    }`,
  bought: (amount, month) => `${amount}, compra en ${month}`,
  stale: (amount, month) => `${amount}, sin compras desde ${month}`,
  soldOut: (month) => (month ? `Vendida en ${month}` : 'Vendida por completo'),
  active: 'Activa',
  closed: 'Cerrada',
  title: 'Añadir desde transacciones',
  counts: (missing, listed) => `${missing} sin incluir · ${listed} incluidas, sin cambios`,
  selectAll: 'Seleccionar todo',
  clear: 'Ninguna',
  hint: 'Toca un estado para cambiarlo o una fila para renombrarla.',
  name: 'Nombre',
  shortName: 'Nombre corto',
  position: 'Posición',
  status: 'Estado',
  add: (name) => `Añadir ${name}`,
  isActive: (name) => `${name} está activa`,
  shortNameFor: (isin) => `Nombre corto de ${isin}`,
  nameTaken: 'Este nombre corto ya está en uso.',
  selected: (count) => `${num(count)} ${plural(count, 'seleccionada', 'seleccionadas')}`,
  addToDraft: (count) => (count ? `Añadir ${count} al borrador` : 'Añadir al borrador'),
};
