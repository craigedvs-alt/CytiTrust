export interface AddressFieldSchema {
  key: string;
  label: string;
  placeholder: string;
  required: boolean;
  halfWidth?: boolean;
}

export interface CountryInfo {
  code: string;
  name: string;
  dialCode: string;
  nationality: string;
  addressFields: AddressFieldSchema[];
}

const US_ADDRESS_FIELDS: AddressFieldSchema[] = [
  { key: 'streetAddress', label: 'Street Address', placeholder: 'e.g. 350 Fifth Avenue', required: true },
  { key: 'apartment', label: 'Apartment / Suite (Optional)', placeholder: 'e.g. Apt 14B', required: false },
  { key: 'city', label: 'City', placeholder: 'e.g. New York', required: true, halfWidth: true },
  { key: 'state', label: 'State', placeholder: 'e.g. NY', required: true, halfWidth: true },
  { key: 'zipCode', label: 'ZIP Code', placeholder: 'e.g. 10118', required: true, halfWidth: true },
];

const UK_ADDRESS_FIELDS: AddressFieldSchema[] = [
  { key: 'houseAndStreet', label: 'House Number and Street', placeholder: 'e.g. 22 Bishopsgate', required: true },
  { key: 'addressLine2', label: 'Address Line 2 (Optional)', placeholder: 'e.g. Flat 4', required: false },
  { key: 'cityTown', label: 'City / Town', placeholder: 'e.g. London', required: true, halfWidth: true },
  { key: 'county', label: 'County (Where Applicable)', placeholder: 'e.g. Greater London', required: false, halfWidth: true },
  { key: 'postcode', label: 'Postcode', placeholder: 'e.g. EC2N 4BQ', required: true, halfWidth: true },
];

const NIGERIA_ADDRESS_FIELDS: AddressFieldSchema[] = [
  { key: 'streetAddress', label: 'Street Address', placeholder: 'e.g. 14 Adeola Odeku Street, Victoria Island', required: true },
  { key: 'city', label: 'City', placeholder: 'e.g. Lagos', required: true, halfWidth: true },
  { key: 'state', label: 'State', placeholder: 'e.g. Lagos State', required: true, halfWidth: true },
  { key: 'postalCode', label: 'Postal Code (Where Applicable)', placeholder: 'e.g. 101241', required: false, halfWidth: true },
];

const CANADA_ADDRESS_FIELDS: AddressFieldSchema[] = [
  { key: 'streetAddress', label: 'Street Address', placeholder: 'e.g. 100 King Street West', required: true },
  { key: 'unit', label: 'Unit / Suite (Optional)', placeholder: 'e.g. Suite 2400', required: false },
  { key: 'city', label: 'City', placeholder: 'e.g. Toronto', required: true, halfWidth: true },
  { key: 'province', label: 'Province / Territory', placeholder: 'e.g. Ontario', required: true, halfWidth: true },
  { key: 'postalCode', label: 'Postal Code', placeholder: 'e.g. M5X 1A9', required: true, halfWidth: true },
];

const AUSTRALIA_ADDRESS_FIELDS: AddressFieldSchema[] = [
  { key: 'streetAddress', label: 'Street Address', placeholder: 'e.g. 120 Collins Street', required: true },
  { key: 'unit', label: 'Unit / Apartment (Optional)', placeholder: 'e.g. Level 8', required: false },
  { key: 'suburb', label: 'Suburb / City', placeholder: 'e.g. Melbourne', required: true, halfWidth: true },
  { key: 'state', label: 'State / Territory', placeholder: 'e.g. VIC', required: true, halfWidth: true },
  { key: 'postcode', label: 'Postcode', placeholder: 'e.g. 3000', required: true, halfWidth: true },
];

const EUROPEAN_ADDRESS_FIELDS: AddressFieldSchema[] = [
  { key: 'streetAddress', label: 'Street Name and Building Number', placeholder: 'e.g. Friedrichstraße 114A', required: true },
  { key: 'addressLine2', label: 'Apartment / Floor (Optional)', placeholder: 'e.g. 3rd Floor', required: false },
  { key: 'city', label: 'City', placeholder: 'e.g. Berlin', required: true, halfWidth: true },
  { key: 'postalCode', label: 'Postal Code', placeholder: 'e.g. 10117', required: true, halfWidth: true },
  { key: 'region', label: 'Region / Canton (Optional)', placeholder: 'e.g. Berlin', required: false, halfWidth: true },
];

const UAE_ADDRESS_FIELDS: AddressFieldSchema[] = [
  { key: 'buildingAndStreet', label: 'Building Name & Street', placeholder: 'e.g. Gate Village 4, DIFC', required: true },
  { key: 'area', label: 'District / Area', placeholder: 'e.g. Downtown Dubai', required: true, halfWidth: true },
  { key: 'emirate', label: 'Emirate / City', placeholder: 'e.g. Dubai', required: true, halfWidth: true },
  { key: 'poBox', label: 'P.O. Box (Optional)', placeholder: 'e.g. 50678', required: false, halfWidth: true },
];

const GENERAL_INTL_ADDRESS_FIELDS: AddressFieldSchema[] = [
  { key: 'streetAddress', label: 'Street Address / Building', placeholder: 'Enter street address', required: true },
  { key: 'addressLine2', label: 'Address Line 2 (Optional)', placeholder: 'Apartment, district, or landmark', required: false },
  { key: 'city', label: 'City / Town', placeholder: 'Enter city or town', required: true, halfWidth: true },
  { key: 'region', label: 'State / Province / Region', placeholder: 'Enter state or region', required: true, halfWidth: true },
  { key: 'postalCode', label: 'Postal / ZIP Code (Optional)', placeholder: 'Enter postal code', required: false, halfWidth: true },
];

export const COUNTRIES: CountryInfo[] = [
  { code: 'US', name: 'United States', dialCode: '+1', nationality: 'American', addressFields: US_ADDRESS_FIELDS },
  { code: 'GB', name: 'United Kingdom', dialCode: '+44', nationality: 'British', addressFields: UK_ADDRESS_FIELDS },
  { code: 'CA', name: 'Canada', dialCode: '+1', nationality: 'Canadian', addressFields: CANADA_ADDRESS_FIELDS },
  { code: 'AU', name: 'Australia', dialCode: '+61', nationality: 'Australian', addressFields: AUSTRALIA_ADDRESS_FIELDS },
  { code: 'DE', name: 'Germany', dialCode: '+49', nationality: 'German', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'FR', name: 'France', dialCode: '+33', nationality: 'French', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'CH', name: 'Switzerland', dialCode: '+41', nationality: 'Swiss', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'NL', name: 'Netherlands', dialCode: '+31', nationality: 'Dutch', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'IE', name: 'Ireland', dialCode: '+353', nationality: 'Irish', addressFields: UK_ADDRESS_FIELDS },
  { code: 'ES', name: 'Spain', dialCode: '+34', nationality: 'Spanish', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'IT', name: 'Italy', dialCode: '+39', nationality: 'Italian', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'PT', name: 'Portugal', dialCode: '+351', nationality: 'Portuguese', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'BE', name: 'Belgium', dialCode: '+32', nationality: 'Belgian', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'SE', name: 'Sweden', dialCode: '+46', nationality: 'Swedish', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'NO', name: 'Norway', dialCode: '+47', nationality: 'Norwegian', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'DK', name: 'Denmark', dialCode: '+45', nationality: 'Danish', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'AT', name: 'Austria', dialCode: '+43', nationality: 'Austrian', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'PL', name: 'Poland', dialCode: '+48', nationality: 'Polish', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'LU', name: 'Luxembourg', dialCode: '+352', nationality: 'Luxembourgish', addressFields: EUROPEAN_ADDRESS_FIELDS },
  { code: 'AE', name: 'United Arab Emirates', dialCode: '+971', nationality: 'Emirati', addressFields: UAE_ADDRESS_FIELDS },
  { code: 'SA', name: 'Saudi Arabia', dialCode: '+966', nationality: 'Saudi Arabian', addressFields: UAE_ADDRESS_FIELDS },
  { code: 'QA', name: 'Qatar', dialCode: '+974', nationality: 'Qatari', addressFields: UAE_ADDRESS_FIELDS },
  { code: 'GH', name: 'Ghana', dialCode: '+233', nationality: 'Ghanaian', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'ZA', name: 'South Africa', dialCode: '+27', nationality: 'South African', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'KE', name: 'Kenya', dialCode: '+254', nationality: 'Kenyan', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'EG', name: 'Egypt', dialCode: '+20', nationality: 'Egyptian', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'MA', name: 'Morocco', dialCode: '+212', nationality: 'Moroccan', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'RW', name: 'Rwanda', dialCode: '+250', nationality: 'Rwandan', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'IN', name: 'India', dialCode: '+91', nationality: 'Indian', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'SG', name: 'Singapore', dialCode: '+65', nationality: 'Singaporean', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'HK', name: 'Hong Kong', dialCode: '+852', nationality: 'Hong Konger', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'JP', name: 'Japan', dialCode: '+81', nationality: 'Japanese', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'KR', name: 'South Korea', dialCode: '+82', nationality: 'South Korean', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'MY', name: 'Malaysia', dialCode: '+60', nationality: 'Malaysian', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'NZ', name: 'New Zealand', dialCode: '+64', nationality: 'New Zealander', addressFields: AUSTRALIA_ADDRESS_FIELDS },
  { code: 'BR', name: 'Brazil', dialCode: '+55', nationality: 'Brazilian', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'MX', name: 'Mexico', dialCode: '+52', nationality: 'Mexican', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'CL', name: 'Chile', dialCode: '+56', nationality: 'Chilean', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'CO', name: 'Colombia', dialCode: '+57', nationality: 'Colombian', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'TR', name: 'Turkey', dialCode: '+90', nationality: 'Turkish', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'IL', name: 'Israel', dialCode: '+972', nationality: 'Israeli', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'PH', name: 'Philippines', dialCode: '+63', nationality: 'Filipino', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'ID', name: 'Indonesia', dialCode: '+62', nationality: 'Indonesian', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'CN', name: 'China', dialCode: '+86', nationality: 'Chinese', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'PK', name: 'Pakistan', dialCode: '+92', nationality: 'Pakistani', addressFields: GENERAL_INTL_ADDRESS_FIELDS },
  { code: 'NG', name: 'Nigeria', dialCode: '+234', nationality: 'Nigerian', addressFields: NIGERIA_ADDRESS_FIELDS },
];

export function getCountryByName(name: string): CountryInfo | undefined {
  const target = name.trim().toLowerCase();
  return COUNTRIES.find((c) => c.name.toLowerCase() === target);
}

export function getAddressFieldsForCountry(countryName: string): AddressFieldSchema[] {
  return getCountryByName(countryName)?.addressFields ?? GENERAL_INTL_ADDRESS_FIELDS;
}

export interface CurrencyInfo {
  code: string;
  name: string;
  symbol: string;
}

export const CURRENCIES: CurrencyInfo[] = [
  { code: 'USD', name: 'United States Dollar', symbol: '$' },
  { code: 'EUR', name: 'Euro', symbol: '€' },
  { code: 'GBP', name: 'British Pound Sterling', symbol: '£' },
  { code: 'CAD', name: 'Canadian Dollar', symbol: 'C$' },
  { code: 'AUD', name: 'Australian Dollar', symbol: 'A$' },
  { code: 'CHF', name: 'Swiss Franc', symbol: 'CHF' },
  { code: 'AED', name: 'UAE Dirham', symbol: 'AED' },
  { code: 'JPY', name: 'Japanese Yen', symbol: '¥' },
  { code: 'SGD', name: 'Singapore Dollar', symbol: 'S$' },
  { code: 'HKD', name: 'Hong Kong Dollar', symbol: 'HK$' },
  { code: 'ZAR', name: 'South African Rand', symbol: 'R' },
  { code: 'GHS', name: 'Ghanaian Cedi', symbol: '₵' },
  { code: 'KES', name: 'Kenyan Shilling', symbol: 'KSh' },
  { code: 'INR', name: 'Indian Rupee', symbol: '₹' },
  { code: 'SEK', name: 'Swedish Krona', symbol: 'kr' },
  { code: 'NOK', name: 'Norwegian Krone', symbol: 'kr' },
  { code: 'DKK', name: 'Danish Krone', symbol: 'kr' },
  { code: 'NZD', name: 'New Zealand Dollar', symbol: 'NZ$' },
  { code: 'BRL', name: 'Brazilian Real', symbol: 'R$' },
  { code: 'CNY', name: 'Chinese Yuan', symbol: '¥' },
  { code: 'SAR', name: 'Saudi Riyal', symbol: 'SAR' },
];

export const ACCOUNT_TYPES = [
  {
    id: 'Personal Current Account',
    title: 'Personal Current Account',
    summary: 'Everyday international banking with digital transfers and multi-currency access.',
  },
  {
    id: 'Personal Savings Account',
    title: 'Personal Savings Account',
    summary: 'Structured personal savings with scheduled statement reporting and alerts.',
  },
  {
    id: 'Multi-Currency Global Account',
    title: 'Multi-Currency Global Account',
    summary: 'Hold and manage segregated balances across major international currencies.',
  },
  {
    id: 'Premier Private Account',
    title: 'Premier Private Account',
    summary: 'Dedicated relationship support and priority international settlement services.',
  },
];

export const ID_DOCUMENT_TYPES = [
  'International Passport',
  'National Identity Card',
  "Driver's Licence",
  'Other Government-Issued Identification',
] as const;

export function extractNameParts(fullName: string): {
  firstName: string;
  middleName: string;
  lastName: string;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: '', middleName: '', lastName: '' };
  }
  if (parts.length === 1) {
    return { firstName: parts[0], middleName: '', lastName: '' };
  }
  if (parts.length === 2) {
    return { firstName: parts[0], middleName: '', lastName: parts[1] };
  }
  return {
    firstName: parts[0],
    middleName: parts.slice(1, -1).join(' '),
    lastName: parts[parts.length - 1],
  };
}

export function formatDurationLabel(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  if (seconds < 3600) {
    const mins = Math.floor(seconds / 60);
    const rem = seconds % 60;
    return rem > 0 ? `${mins}m ${rem}s` : `${mins} minute${mins === 1 ? '' : 's'}`;
  }
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs} hour${hrs === 1 ? '' : 's'}`;
}

export function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
