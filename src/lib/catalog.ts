/**
 * Realistic LBM dealer dataset grounded directly in SalesJack's public surfaces:
 * - Hillcrest Lumber catalog, jobs, quotes, and prior-lot invoice history (demo.salesjack.com)
 * - Marvin/Northline specialty window quote workflow (salesjack.com/feature/project-management)
 * - SalesJack External API v1.0.0 schema conventions (api.salesjack.com/v1/openapi.json)
 */

export type StockStatus = 'in_stock' | 'low_stock' | 'out_of_stock' | 'special_order';

export interface CatalogItem {
  sku: string;
  name: string;
  category:
    | 'Dimensional lumber'
    | 'Engineered wood'
    | 'Sheathing & subfloor'
    | 'Hardware & connectors'
    | 'Fasteners'
    | 'Doors & windows';
  subCategory: string;
  unit: 'PC' | 'LF' | 'RL' | 'BX' | 'EA' | 'BF';
  unitSellPrice: string; // DecimalString numeric(14,4)
  unitCostPrice: string; // DecimalString numeric(14,4) — restricted by RBAC
  stockStatus: StockStatus;
  availableQty: number | null;
  stockNote: string;
  alternateSku?: string;
  aliases: string[];
  yard: 'Northside' | 'Southside' | 'Both';
}

export interface CrmLead {
  id: string; // company_crm.id UUID
  name: string;
  address1: string;
  city: string;
  state: string;
  postcode: string;
  yard: 'Northside' | 'Southside';
  assignedRepEmail: string;
  assignedRepName: string;
  terms: string;
  creditLimit: string;
  pastDueBalance: string;
  activeJobs: {
    jobId: string;
    name: string;
    address: string;
    status: 'Active' | 'Complete';
    categoriesPurchased: string[];
    missingCategories: string[];
    invoicedToDate: string;
  }[];
  externalBindings: { sourceSystem: string; externalId: string }[];
}

export interface PriorLotInvoiceLine {
  invoiceId: string;
  leadId: string;
  leadName: string;
  jobName: string;
  lotTag: string;
  invoicedDate: string;
  sku: string;
  description: string;
  quantity: string;
  unit: string;
  unitSellPrice: string;
  unitCostPrice: string;
  category: string;
  yard: 'Northside' | 'Southside';
  assignedRepEmail: string;
}

export interface BuildingPermitRecord {
  permitId: string;
  builderName: string;
  matchedLeadId: string | null;
  address: string;
  city: string;
  state: string;
  projectType: string;
  estimatedValue: string;
  issuedDate: string;
  yard: 'Northside' | 'Southside';
  assignedRepEmail: string | null;
  hasRecentOrder: boolean;
}

export interface SampleTakeoffScenario {
  id: string;
  title: string;
  badge: string;
  channel: 'Field Note / Photo OCR' | 'PlanSwift CSV Export' | 'Specialty Email Quote' | 'Quote Revision (Rev 2)' | 'OpenAPI Trap Payload';
  sourceSystem: string;
  externalId: string;
  quoteNumber: string;
  suggestedLeadQuery: string;
  targetLeadId: string;
  assignedRepEmail: string;
  quotedAt: string;
  expiresAt: string;
  description: string;
  rawInput: string;
}

export const HILLCREST_CATALOG: CatalogItem[] = [
  {
    sku: 'SPF2616KD',
    name: '2x6x16 SPF #2 KD',
    category: 'Dimensional lumber',
    subCategory: '2x6',
    unit: 'PC',
    unitSellPrice: '14.82',
    unitCostPrice: '11.40',
    stockStatus: 'in_stock',
    availableQty: 5040,
    stockNote: '5,040 PC available · Northside Yard',
    aliases: ['2x6x16', '2x6 16', '2x6 16ft', '2x6-16', '2x6x16 spf', '2x6 16ft spf'],
    yard: 'Both',
  },
  {
    sku: 'SPF2612KD',
    name: '2x6x12 SPF #2 KD',
    category: 'Dimensional lumber',
    subCategory: '2x6',
    unit: 'PC',
    unitSellPrice: '11.24',
    unitCostPrice: '8.65',
    stockStatus: 'in_stock',
    availableQty: 2960,
    stockNote: '2,960 PC available · Northside Yard',
    aliases: ['2x6x12', '2x6 12', '2x6 12ft', '2x6x12 spf'],
    yard: 'Both',
  },
  {
    sku: 'SPF2492S',
    name: '2x4x92-5/8 stud SPF',
    category: 'Dimensional lumber',
    subCategory: '2x4',
    unit: 'PC',
    unitSellPrice: '4.06',
    unitCostPrice: '3.12',
    stockStatus: 'in_stock',
    availableQty: 13800,
    stockNote: '13,800 PC available · Northside Yard',
    aliases: ['2x4x92-5/8', '92-5/8 stud', 'precut 2x4', '2x4 precut', '2x4 stud', 'precut studs', '2x4x92 5/8'],
    yard: 'Both',
  },
  {
    sku: 'SPF24104S',
    name: '2x4x104-5/8 stud SPF',
    category: 'Dimensional lumber',
    subCategory: '2x4',
    unit: 'PC',
    unitSellPrice: '4.92',
    unitCostPrice: '3.78',
    stockStatus: 'in_stock',
    availableQty: 5900,
    stockNote: '5,900 PC available',
    aliases: ['2x4x104-5/8', '104-5/8 stud', '9ft precut 2x4'],
    yard: 'Both',
  },
  {
    sku: 'SPF248KD',
    name: '2x4x8 SPF #2 KD',
    category: 'Dimensional lumber',
    subCategory: '2x4',
    unit: 'PC',
    unitSellPrice: '4.38',
    unitCostPrice: '3.35',
    stockStatus: 'in_stock',
    availableQty: 9600,
    stockNote: '9,600 PC available',
    aliases: ['2x4x8', '2x4 8ft', '2x4x8 spf'],
    yard: 'Both',
  },
  {
    sku: 'SPF21020',
    name: '2x10x20 SPF #2',
    category: 'Dimensional lumber',
    subCategory: '2x10',
    unit: 'PC',
    unitSellPrice: '28.40',
    unitCostPrice: '21.90',
    stockStatus: 'low_stock',
    availableQty: 474,
    stockNote: 'Low stock · 474 PC available',
    aliases: ['2x10x20', '2x10 20ft', '2x10 20'],
    yard: 'Northside',
  },
  {
    sku: 'SPF2816',
    name: '2x8x16 SPF #2',
    category: 'Dimensional lumber',
    subCategory: '2x8',
    unit: 'PC',
    unitSellPrice: '22.10',
    unitCostPrice: '17.05',
    stockStatus: 'in_stock',
    availableQty: 640,
    stockNote: '640 PC available',
    aliases: ['2x8x16', '2x8 16ft'],
    yard: 'Both',
  },
  {
    sku: 'HF4410',
    name: '4x4x10 HF post',
    category: 'Dimensional lumber',
    subCategory: '4x4',
    unit: 'PC',
    unitSellPrice: '19.60',
    unitCostPrice: '14.90',
    stockStatus: 'in_stock',
    availableQty: 400,
    stockNote: '400 PC available',
    aliases: ['4x4x10', '4x4 10ft post', '4x4 post'],
    yard: 'Both',
  },
  {
    sku: 'PT268SP',
    name: '2x6x8 treated sill plate',
    category: 'Dimensional lumber',
    subCategory: '2x6',
    unit: 'PC',
    unitSellPrice: '9.40',
    unitCostPrice: '7.15',
    stockStatus: 'in_stock',
    availableQty: 2000,
    stockNote: '2,000 PC available',
    aliases: ['2x6 treated sill', 'treated sill plate', 'pt 2x6x8'],
    yard: 'Both',
  },
  {
    sku: 'LVL17511',
    name: 'LVL 1.75x11-7/8',
    category: 'Engineered wood',
    subCategory: 'LVL & beams',
    unit: 'LF',
    unitSellPrice: '12.90',
    unitCostPrice: '9.65',
    stockStatus: 'out_of_stock',
    availableQty: 0,
    stockNote: 'Out of stock · Next mill run Sep 3',
    alternateSku: 'LVL17514',
    aliases: ['lvl 11-7/8', '11-7/8 lvl', '1.75x11-7/8 lvl', 'lvl 1.75x11-7/8', '11 7/8 lvl'],
    yard: 'Northside',
  },
  {
    sku: 'LVL17514',
    name: 'LVL 1.75x14',
    category: 'Engineered wood',
    subCategory: 'LVL & beams',
    unit: 'LF',
    unitSellPrice: '14.10',
    unitCostPrice: '10.60',
    stockStatus: 'in_stock',
    availableQty: 820,
    stockNote: '820 LF available · In stock alternate',
    aliases: ['lvl 14', '14in lvl', '1.75x14 lvl', 'lvl 1.75x14'],
    yard: 'Both',
  },
  {
    sku: 'IJ1178-40',
    name: 'I-joist 11-7/8 series 40',
    category: 'Engineered wood',
    subCategory: 'I-joists',
    unit: 'LF',
    unitSellPrice: '5.84',
    unitCostPrice: '4.40',
    stockStatus: 'in_stock',
    availableQty: 8800,
    stockNote: '8,800 LF available',
    aliases: ['i-joist 11-7/8', '11-7/8 i-joist', 'tji 11-7/8', 'ijoist'],
    yard: 'Both',
  },
  {
    sku: 'RIM1178',
    name: 'Rim board 1-1/8 x 11-7/8',
    category: 'Engineered wood',
    subCategory: 'Rim board',
    unit: 'LF',
    unitSellPrice: '4.12',
    unitCostPrice: '3.08',
    stockStatus: 'in_stock',
    availableQty: 2300,
    stockNote: '2,300 LF available',
    aliases: ['rim board 11-7/8', '11-7/8 rim board', 'rim board'],
    yard: 'Both',
  },
  {
    sku: 'OSB716',
    name: '7/16 OSB sheathing 4x8',
    category: 'Sheathing & subfloor',
    subCategory: 'OSB',
    unit: 'PC',
    unitSellPrice: '19.75',
    unitCostPrice: '15.20',
    stockStatus: 'in_stock',
    availableQty: 5340,
    stockNote: '5,340 PC available',
    aliases: ['7/16 osb', 'osb sheathing', '7/16 osb 4x8', 'osb 4x8', 'sheets 7/16 osb'],
    yard: 'Both',
  },
  {
    sku: 'TG34',
    name: '3/4 T&G subfloor 4x8',
    category: 'Sheathing & subfloor',
    subCategory: 'Subfloor',
    unit: 'PC',
    unitSellPrice: '38.20',
    unitCostPrice: '29.40',
    stockStatus: 'low_stock',
    availableQty: 660,
    stockNote: 'Low stock · 660 PC available',
    aliases: ['3/4 t&g', '3/4 subfloor', 't&g subfloor', 'advantech 3/4', '3/4 tg subfloor'],
    yard: 'Both',
  },
  {
    sku: 'ZIPT375',
    name: 'ZIP System tape 3.75in x 90ft',
    category: 'Sheathing & subfloor',
    subCategory: 'Tapes & wraps',
    unit: 'RL',
    unitSellPrice: '24.60',
    unitCostPrice: '18.50',
    stockStatus: 'in_stock',
    availableQty: 236,
    stockNote: '236 RL available',
    aliases: ['zip tape', 'zip system tape', '3.75 zip tape'],
    yard: 'Both',
  },
  {
    sku: 'LUS28',
    name: 'Simpson LUS28 joist hanger',
    category: 'Hardware & connectors',
    subCategory: 'Joist hangers',
    unit: 'PC',
    unitSellPrice: '1.64',
    unitCostPrice: '1.14',
    stockStatus: 'in_stock',
    availableQty: 4200,
    stockNote: '4,200 PC available',
    aliases: ['lus28', 'simpson lus28', 'lus28 hanger', '2x8 joist hanger'],
    yard: 'Both',
  },
  {
    sku: 'A34',
    name: 'Simpson A34 framing angle',
    category: 'Hardware & connectors',
    subCategory: 'Angles & ties',
    unit: 'PC',
    unitSellPrice: '1.82',
    unitCostPrice: '1.26',
    stockStatus: 'in_stock',
    availableQty: 2150,
    stockNote: '2,150 PC available',
    aliases: ['a34', 'simpson a34', 'framing angle'],
    yard: 'Both',
  },
  {
    sku: 'H25A',
    name: 'Simpson H2.5A hurricane tie',
    category: 'Hardware & connectors',
    subCategory: 'Angles & ties',
    unit: 'PC',
    unitSellPrice: '0.98',
    unitCostPrice: '0.67',
    stockStatus: 'in_stock',
    availableQty: 5600,
    stockNote: '5,600 PC available',
    aliases: ['h2.5a', 'h25a', 'hurricane tie'],
    yard: 'Both',
  },
  {
    sku: 'N16HDG50',
    name: '16d HDG framing nail 50 lb',
    category: 'Fasteners',
    subCategory: 'Nails',
    unit: 'BX',
    unitSellPrice: '68.40',
    unitCostPrice: '51.30',
    stockStatus: 'low_stock',
    availableQty: 122,
    stockNote: 'Low stock · 122 BX available',
    aliases: ['16d nail', '16d framing nail', '16d hdg', 'framing nails 16d', '16d framing nails'],
    yard: 'Both',
  },
  {
    sku: 'N8RS50',
    name: '8d ring shank nail 50 lb',
    category: 'Fasteners',
    subCategory: 'Nails',
    unit: 'BX',
    unitSellPrice: '72.10',
    unitCostPrice: '54.00',
    stockStatus: 'low_stock',
    availableQty: 78,
    stockNote: 'Low stock · 78 BX available',
    aliases: ['8d ring shank', '8d nail', 'ring shank nails'],
    yard: 'Both',
  },
  {
    sku: 'EXT3680FG',
    name: 'Prehung exterior door 36x80 fiberglass',
    category: 'Doors & windows',
    subCategory: 'Exterior doors',
    unit: 'EA',
    unitSellPrice: '486.00',
    unitCostPrice: '352.00',
    stockStatus: 'special_order',
    availableQty: 0,
    stockNote: 'Special order · Lead time 2–3 weeks',
    aliases: ['36x80 fiberglass door', 'exterior door 36x80', 'prehung exterior door'],
    yard: 'Both',
  },
  {
    sku: 'MRV-CAS-3660',
    name: 'Marvin Elevate Casement Window 36x60 (Low-E3)',
    category: 'Doors & windows',
    subCategory: 'Windows',
    unit: 'EA',
    unitSellPrice: '1985.00',
    unitCostPrice: '1465.00',
    stockStatus: 'special_order',
    availableQty: 0,
    stockNote: 'Special order · Marvin OMS · 4–5 weeks',
    aliases: ['marvin elevate casement 36x60', 'marvin casement 36x60', 'elevate casement'],
    yard: 'Both',
  },
  {
    sku: 'MRV-DH-3254',
    name: 'Marvin Elevate Double Hung Window 32x54 (Low-E3)',
    category: 'Doors & windows',
    subCategory: 'Windows',
    unit: 'EA',
    unitSellPrice: '1640.00',
    unitCostPrice: '1210.00',
    stockStatus: 'special_order',
    availableQty: 0,
    stockNote: 'Special order · Marvin OMS · 4–5 weeks',
    aliases: ['marvin elevate double hung', 'marvin double hung 32x54', 'elevate double hung'],
    yard: 'Both',
  },
  {
    sku: 'MRV-SGD-7280',
    name: 'Marvin Elevate Sliding Patio Door 72x80',
    category: 'Doors & windows',
    subCategory: 'Exterior doors',
    unit: 'EA',
    unitSellPrice: '4960.00',
    unitCostPrice: '3680.00',
    stockStatus: 'special_order',
    availableQty: 0,
    stockNote: 'Special order · Marvin OMS · 5–6 weeks',
    aliases: ['marvin sliding patio door', 'marvin patio door 72x80', 'elevate sliding door'],
    yard: 'Both',
  },
];

export const CRM_LEADS: CrmLead[] = [
  {
    id: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001',
    name: 'Apex Residential',
    address1: '1201 Halstead Ave',
    city: 'Naperville',
    state: 'IL',
    postcode: '60540',
    yard: 'Northside',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    assignedRepName: 'Dan Miller',
    terms: 'Net 30',
    creditLimit: '350000.00',
    pastDueBalance: '12480.20',
    activeJobs: [
      {
        jobId: 'JOB-1042-HAL',
        name: 'Halstead Remodel',
        address: '1201 Halstead Ave',
        status: 'Active',
        categoriesPurchased: ['Dimensional lumber', 'Engineered wood', 'Sheathing & subfloor'],
        missingCategories: ['Doors & windows', 'Millwork'],
        invoicedToDate: '22140.00',
      },
      {
        jobId: 'JOB-1042-CR7',
        name: 'Cedar Ridge · Lot 7',
        address: '1174 Cedar Ridge Rd',
        status: 'Complete',
        categoriesPurchased: ['Dimensional lumber', 'Hardware & connectors', 'Sheathing & subfloor'],
        missingCategories: ['Doors & windows'],
        invoicedToDate: '184220.00',
      },
      {
        jobId: 'JOB-1042-CR12',
        name: 'Cedar Ridge · Lot 12',
        address: '1188 Cedar Ridge Rd',
        status: 'Active',
        categoriesPurchased: ['Dimensional lumber', 'Engineered wood'],
        missingCategories: ['Doors & windows', 'Fasteners'],
        invoicedToDate: '177940.00',
      },
    ],
    externalBindings: [
      { sourceSystem: 'planswift', externalId: 'CUST-1042' },
      { sourceSystem: 'contractor-portal', externalId: 'APEX-RES' },
    ],
  },
  {
    id: '6b41e9d2-8f12-4c9a-b711-2611carv0002',
    name: 'Carver Homes',
    address1: '442 Hartwell Ln',
    city: 'Wheaton',
    state: 'IL',
    postcode: '60187',
    yard: 'Northside',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    assignedRepName: 'Dan Miller',
    terms: 'Net 30',
    creditLimit: '250000.00',
    pastDueBalance: '0.00',
    activeJobs: [
      {
        jobId: 'JOB-2611',
        name: 'Hartwell Residence',
        address: '442 Hartwell Ln',
        status: 'Active',
        categoriesPurchased: ['Dimensional lumber', 'Trusses'],
        missingCategories: ['Doors & windows', 'Millwork'],
        invoicedToDate: '88400.00',
      },
    ],
    externalBindings: [
      { sourceSystem: 'marvin-oms', externalId: 'CARVER-2611' },
    ],
  },
  {
    id: '9e23d4f8-1a7c-4e88-8b54-2210syca0003',
    name: 'Sycamore Ridge Homes',
    address1: '900 Sycamore Ridge Blvd',
    city: 'Aurora',
    state: 'IL',
    postcode: '60504',
    yard: 'Southside',
    assignedRepEmail: 'priya.natarajan@hillcrestlumber.com',
    assignedRepName: 'Priya Natarajan',
    terms: 'Net 45',
    creditLimit: '500000.00',
    pastDueBalance: '0.00',
    activeJobs: [
      {
        jobId: 'JOB-2210-LOT14',
        name: 'Sycamore Ridge · Lot 14',
        address: '914 Sycamore Ridge Blvd',
        status: 'Active',
        categoriesPurchased: ['Dimensional lumber', 'Engineered wood', 'Doors & windows'],
        missingCategories: ['Millwork'],
        invoicedToDate: '112480.00',
      },
    ],
    externalBindings: [
      { sourceSystem: 'planswift', externalId: 'CUST-2210' },
    ],
  },
  {
    id: '4c17a5e0-7d29-4a62-a130-2044oakd0004',
    name: 'Oakdale Townhomes LLC',
    address1: '215 Oakdale Terrace',
    city: 'Downers Grove',
    state: 'IL',
    postcode: '60515',
    yard: 'Southside',
    assignedRepEmail: 'priya.natarajan@hillcrestlumber.com',
    assignedRepName: 'Priya Natarajan',
    terms: 'Net 30',
    creditLimit: '300000.00',
    pastDueBalance: '22640.00',
    activeJobs: [
      {
        jobId: 'JOB-2044-B3',
        name: 'Oakdale Townhomes · Bldg 3',
        address: '215 Oakdale Terrace',
        status: 'Active',
        categoriesPurchased: ['Dimensional lumber', 'Sheathing & subfloor'],
        missingCategories: ['Doors & windows', 'Engineered wood'],
        invoicedToDate: '63840.00',
      },
    ],
    externalBindings: [
      { sourceSystem: 'planswift', externalId: 'CUST-2044' },
    ],
  },
  {
    id: '7d89c2a1-5b04-4f3b-9e66-1188mead0005',
    name: 'Meadowbrook Builders',
    address1: '780 Meadowbrook Dr',
    city: 'Lisle',
    state: 'IL',
    postcode: '60532',
    yard: 'Northside',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    assignedRepName: 'Dan Miller',
    terms: 'Net 30',
    creditLimit: '280000.00',
    pastDueBalance: '27570.00',
    activeJobs: [
      {
        jobId: 'JOB-1188-KESTREL',
        name: 'Kestrel Ridge Custom',
        address: '7 Kestrel Ridge Rd',
        status: 'Active',
        categoriesPurchased: ['Dimensional lumber', 'Sheathing & subfloor'],
        missingCategories: ['Doors & windows', 'Millwork'],
        invoicedToDate: '142600.00',
      },
    ],
    externalBindings: [
      { sourceSystem: 'planswift', externalId: 'CUST-1188' },
    ],
  },
];

export const PRIOR_LOT_INVOICES: PriorLotInvoiceLine[] = [
  {
    invoiceId: 'INV-11790',
    leadId: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001',
    leadName: 'Apex Residential',
    jobName: 'Cedar Ridge · Lot 7',
    lotTag: 'Lot 7',
    invoicedDate: '2026-06-12',
    sku: 'LUS28',
    description: 'Simpson LUS28 joist hanger',
    quantity: '480',
    unit: 'PC',
    unitSellPrice: '1.64',
    unitCostPrice: '1.14',
    category: 'Hardware & connectors',
    yard: 'Northside',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
  },
  {
    invoiceId: 'INV-11790',
    leadId: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001',
    leadName: 'Apex Residential',
    jobName: 'Cedar Ridge · Lot 7',
    lotTag: 'Lot 7',
    invoicedDate: '2026-06-12',
    sku: 'A34',
    description: 'Simpson A34 framing angle',
    quantity: '120',
    unit: 'PC',
    unitSellPrice: '1.82',
    unitCostPrice: '1.26',
    category: 'Hardware & connectors',
    yard: 'Northside',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
  },
  {
    invoiceId: 'INV-11842',
    leadId: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001',
    leadName: 'Apex Residential',
    jobName: 'Cedar Ridge · Lot 7',
    lotTag: 'Lot 7',
    invoicedDate: '2026-07-22',
    sku: 'ZIPT375',
    description: 'ZIP System tape 3.75in x 90ft',
    quantity: '14',
    unit: 'RL',
    unitSellPrice: '24.60',
    unitCostPrice: '18.50',
    category: 'Sheathing & subfloor',
    yard: 'Northside',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
  },
  {
    invoiceId: 'INV-11931',
    leadId: '9e23d4f8-1a7c-4e88-8b54-2210syca0003',
    leadName: 'Sycamore Ridge Homes',
    jobName: 'Sycamore Ridge · Lot 14',
    lotTag: 'Lot 14',
    invoicedDate: '2026-08-14',
    sku: 'MRV-CAS-3660',
    description: 'Marvin Elevate Casement Window 36x60 (Low-E3)',
    quantity: '16',
    unit: 'EA',
    unitSellPrice: '1985.00',
    unitCostPrice: '1465.00',
    category: 'Doors & windows',
    yard: 'Southside',
    assignedRepEmail: 'priya.natarajan@hillcrestlumber.com',
  },
];

export const PERMIT_RECORDS: BuildingPermitRecord[] = [
  {
    permitId: 'PERMIT-8841',
    builderName: 'Apex Residential',
    matchedLeadId: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001',
    address: '1196 Cedar Ridge Rd (Lot 18)',
    city: 'Naperville',
    state: 'IL',
    projectType: 'Single-Family New Build',
    estimatedValue: '465000.00',
    issuedDate: '2026-08-10',
    yard: 'Northside',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    hasRecentOrder: false,
  },
  {
    permitId: 'PERMIT-8854',
    builderName: 'Meadowbrook Builders',
    matchedLeadId: '7d89c2a1-5b04-4f3b-9e66-1188mead0005',
    address: '412 Birchwood Ct',
    city: 'Lisle',
    state: 'IL',
    projectType: 'Custom Home Addition',
    estimatedValue: '240000.00',
    issuedDate: '2026-08-15',
    yard: 'Northside',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    hasRecentOrder: false,
  },
  {
    permitId: 'PERMIT-8872',
    builderName: 'Sycamore Ridge Homes',
    matchedLeadId: '9e23d4f8-1a7c-4e88-8b54-2210syca0003',
    address: '928 Sycamore Ridge Blvd (Lot 21)',
    city: 'Aurora',
    state: 'IL',
    projectType: 'Single-Family New Build',
    estimatedValue: '520000.00',
    issuedDate: '2026-08-18',
    yard: 'Southside',
    assignedRepEmail: 'priya.natarajan@hillcrestlumber.com',
    hasRecentOrder: false,
  },
  {
    permitId: 'PERMIT-8890',
    builderName: 'Oakdale Townhomes LLC',
    matchedLeadId: '4c17a5e0-7d29-4a62-a130-2044oakd0004',
    address: '221 Oakdale Terrace (Bldg 4)',
    city: 'Downers Grove',
    state: 'IL',
    projectType: 'Townhome Multi-Unit',
    estimatedValue: '890000.00',
    issuedDate: '2026-08-19',
    yard: 'Southside',
    assignedRepEmail: 'priya.natarajan@hillcrestlumber.com',
    hasRecentOrder: false,
  },
];

export const SAMPLE_TAKEOFF_SCENARIOS: SampleTakeoffScenario[] = [
  {
    id: 'framing-list-ocr',
    title: 'Contractor Photo / Field Text (framing-list.jpg)',
    badge: 'From demo.salesjack.com',
    channel: 'Field Note / Photo OCR',
    sourceSystem: 'contractor-portal',
    externalId: 'RQ-0412',
    quoteNumber: 'Q-4412',
    suggestedLeadQuery: 'Apex Residential',
    targetLeadId: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    quotedAt: '2026-08-22T11:35:00Z',
    expiresAt: '2026-08-25T23:59:59Z',
    description:
      'Turns the unparsed "Upload a list instead -> framing-list.jpg" contractor list into a catalog-matched quote, resolving "same hangers we used on Lot 7" from INV-11790 and flagging the LVL stockout.',
    rawInput: `Job: Halstead Remodel (1201 Halstead Ave) - Apex Residential
Need for Tue Aug 25 drop:
48 pc 2x6 16ft spf #2
96 precut 2x4 studs (92-5/8)
132 lf 11-7/8 lvl
286 lf 11-7/8 i-joist
30 sheets 7/16 osb 4x8
42 pc 3/4 t&g subfloor
25 of those same joist hangers we used on Lot 7
6 simpson a34 framing angles
2 boxes 16d framing nails`,
  },
  {
    id: 'planswift-csv',
    title: 'PlanSwift CSV Takeoff (Fractional LF + Credits)',
    badge: 'numeric(14,4) Exact Math',
    channel: 'PlanSwift CSV Export',
    sourceSystem: 'planswift',
    externalId: 'PS-10482',
    quoteNumber: 'Q-4501',
    suggestedLeadQuery: 'Apex Residential',
    targetLeadId: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    quotedAt: '2026-08-23T14:02:00Z',
    expiresAt: '2026-09-06T23:59:59Z',
    description:
      'CSV takeoff with fractional linear-foot quantities (132.375 LF, 286.625 LF), currency formatting ($1,240.00), and a negative lumber return credit line — zero IEEE-754 float drift.',
    rawInput: `line_id,sku,description,qty,unit,unit_price,category
LN-01,SPF2616KD,2x6x16 SPF #2 KD,64,PC,$14.82,Dimensional lumber
LN-02,LVL17514,LVL 1.75x14 beam run,132.375,LF,$14.10,Engineered wood
LN-03,IJ1178-40,I-joist 11-7/8 series 40,286.625,LF,$5.84,Engineered wood
LN-04,RIM1178,Rim board 1-1/8 x 11-7/8,96.5,LF,$4.12,Engineered wood
LN-05,ZIPT375,ZIP System tape 3.75in x 90ft,6,RL,$24.60,Sheathing & subfloor
LN-06,SPF248KD,Credit returned damaged studs,-12,PC,$4.38,Dimensional lumber`,
  },
  {
    id: 'marvin-email',
    title: 'Marvin Specialty Window Quote Email (Q-24817)',
    badge: 'AI Email Inbox',
    channel: 'Specialty Email Quote',
    sourceSystem: 'marvin-oms',
    externalId: 'Q-24817',
    quoteNumber: 'Q-24817',
    suggestedLeadQuery: 'Carver Homes',
    targetLeadId: '6b41e9d2-8f12-4c9a-b711-2611carv0002',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    quotedAt: '2026-08-23T09:42:00Z',
    expiresAt: '2026-09-22T23:59:59Z',
    description:
      'Extracts structured window/door lines from an emailed Marvin OMS quote for Carver Homes (Hartwell Residence), flags 4–6 week special-order lead times, and matches directly to Job 2611.',
    rawInput: `From: quotes@northlinewindows.com
Subject: Quote Q-24817: Hartwell Residence windows - Carver Homes
Hi Dan, attached is the Marvin Elevate windows quote for Carver Homes, Hartwell Residence (Job 2611).
- 10 EA Marvin Elevate Casement Window 36x60 (Low-E3) @ $1,985.00
- 7 EA Marvin Elevate Double Hung Window 32x54 (Low-E3) @ $1,640.00
- 1 EA Marvin Elevate Sliding Patio Door 72x80 @ $4,960.00
Total 18 units. Lead time 4-6 weeks from sign-off. Let us know when Carver is ready to order.`,
  },
  {
    id: 'q4412-rev2',
    title: 'Q-4412 Revision 2 Re-Push (Idempotent Upsert)',
    badge: 'Reconciles by line.externalId',
    channel: 'Quote Revision (Rev 2)',
    sourceSystem: 'contractor-portal',
    externalId: 'RQ-0412',
    quoteNumber: 'Q-4412-R2',
    suggestedLeadQuery: 'Apex Residential',
    targetLeadId: '2f8c7a10-4b3e-4d1f-9a21-1042apex0001',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    quotedAt: '2026-08-22T14:10:00Z',
    expiresAt: '2026-08-25T23:59:59Z',
    description:
      'Same (sourceSystem, externalId) = ("contractor-portal", "RQ-0412") after Dan swaps out-of-stock LVL 11-7/8 for in-stock LVL 14 and adds a special-order exterior door — updates in place with zero duplicates.',
    rawInput: `line_id,sku,description,qty,unit,unit_price,category
LN-101,SPF2616KD,2x6x16 SPF #2 KD,48,PC,$14.82,Dimensional lumber
LN-102,SPF2492S,2x4x92-5/8 stud SPF,96,PC,$4.06,Dimensional lumber
LN-103,LVL17514,LVL 1.75x14 (swapped from OOS 11-7/8),132,LF,$14.10,Engineered wood
LN-104,OSB716,7/16 OSB sheathing 4x8,30,PC,$19.75,Sheathing & subfloor
LN-105,LUS28,Simpson LUS28 joist hanger,25,PC,$1.64,Hardware & connectors
LN-106,EXT3680FG,Prehung exterior door 36x80 fiberglass,1,EA,$486.00,Doors & windows`,
  },
  {
    id: 'openapi-traps',
    title: 'Ambiguous Shorthand & Unmapped Custom Line',
    badge: 'Human Review Gate',
    channel: 'OpenAPI Trap Payload',
    sourceSystem: 'PlanSwift',
    externalId: 'EST/2026/994',
    quoteNumber: 'Q-4599',
    suggestedLeadQuery: 'Meadowbrook Builders',
    targetLeadId: '7d89c2a1-5b04-4f3b-9e66-1188mead0005',
    assignedRepEmail: 'dan.miller@hillcrestlumber.com',
    quotedAt: '2026-08-23T16:15:00Z',
    expiresAt: '2026-09-01T23:59:59Z',
    description:
      'Demonstrates the real SalesJack OpenAPI traps: uppercase sourceSystem ("PlanSwift"), slash in externalId ("EST/2026/994" — why SalesJack forbids externalIds in URL paths on Azure!), out-of-stock LVL, and an unmapped custom cedar beam requiring rep review.',
    rawInput: `Meadowbrook Builders - Kestrel Ridge Custom
18 pc 4x4x10 hf post
80 lf 11-7/8 lvl
120 lf custom rough-sawn western red cedar 6x12 timber
4 rolls zip tape`,
  },
];
