export interface CountryDialOption {
  iso: string;
  name: string;
  dialCode: string;
  flag: string;
  minDigits: number;
  maxDigits: number;
  placeholder: string;
  stripLeadingZero?: boolean;
}

export const COUNTRIES: CountryDialOption[] = [
  {
    iso: 'FR',
    name: 'France',
    dialCode: '+33',
    flag: '🇫🇷',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '6 12 34 56 78',
    stripLeadingZero: true,
  },
  {
    iso: 'CD',
    name: 'RD Congo',
    dialCode: '+243',
    flag: '🇨🇩',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '81 234 56 78',
    stripLeadingZero: true,
  },
  {
    iso: 'CG',
    name: 'Congo-Brazzaville',
    dialCode: '+242',
    flag: '🇨🇬',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '06 612 34 56',
    stripLeadingZero: false,
  },
  {
    iso: 'GA',
    name: 'Gabon',
    dialCode: '+241',
    flag: '🇬🇦',
    minDigits: 7,
    maxDigits: 8,
    placeholder: '06 12 34 56',
    stripLeadingZero: true,
  },
  {
    iso: 'BE',
    name: 'Belgique',
    dialCode: '+32',
    flag: '🇧🇪',
    minDigits: 8,
    maxDigits: 9,
    placeholder: '470 12 34 56',
    stripLeadingZero: true,
  },
  {
    iso: 'CH',
    name: 'Suisse',
    dialCode: '+41',
    flag: '🇨🇭',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '79 123 45 67',
    stripLeadingZero: true,
  },
  {
    iso: 'CA',
    name: 'Canada',
    dialCode: '+1',
    flag: '🇨🇦',
    minDigits: 10,
    maxDigits: 10,
    placeholder: '514 555 0198',
  },
  {
    iso: 'US',
    name: 'États-Unis',
    dialCode: '+1',
    flag: '🇺🇸',
    minDigits: 10,
    maxDigits: 10,
    placeholder: '415 555 0134',
  },
  {
    iso: 'GB',
    name: 'Royaume-Uni',
    dialCode: '+44',
    flag: '🇬🇧',
    minDigits: 10,
    maxDigits: 10,
    placeholder: '7700 900123',
    stripLeadingZero: true,
  },
  {
    iso: 'DE',
    name: 'Allemagne',
    dialCode: '+49',
    flag: '🇩🇪',
    minDigits: 10,
    maxDigits: 11,
    placeholder: '151 23456789',
    stripLeadingZero: true,
  },
  {
    iso: 'ES',
    name: 'Espagne',
    dialCode: '+34',
    flag: '🇪🇸',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '612 34 56 78',
  },
  {
    iso: 'IT',
    name: 'Italie',
    dialCode: '+39',
    flag: '🇮🇹',
    minDigits: 9,
    maxDigits: 10,
    placeholder: '312 345 6789',
  },
  {
    iso: 'PT',
    name: 'Portugal',
    dialCode: '+351',
    flag: '🇵🇹',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '912 345 678',
  },
  {
    iso: 'MA',
    name: 'Maroc',
    dialCode: '+212',
    flag: '🇲🇦',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '6 12 34 56 78',
    stripLeadingZero: true,
  },
  {
    iso: 'DZ',
    name: 'Algérie',
    dialCode: '+213',
    flag: '🇩🇿',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '5 51 23 45 67',
    stripLeadingZero: true,
  },
  {
    iso: 'TN',
    name: 'Tunisie',
    dialCode: '+216',
    flag: '🇹🇳',
    minDigits: 8,
    maxDigits: 8,
    placeholder: '20 123 456',
  },
  {
    iso: 'SN',
    name: 'Sénégal',
    dialCode: '+221',
    flag: '🇸🇳',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '77 123 45 67',
  },
  {
    iso: 'CI',
    name: 'Côte d’Ivoire',
    dialCode: '+225',
    flag: '🇨🇮',
    minDigits: 10,
    maxDigits: 10,
    placeholder: '07 12 34 56 78',
  },
  {
    iso: 'CM',
    name: 'Cameroun',
    dialCode: '+237',
    flag: '🇨🇲',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '6 71 23 45 67',
  },
  {
    iso: 'BJ',
    name: 'Bénin',
    dialCode: '+229',
    flag: '🇧🇯',
    minDigits: 8,
    maxDigits: 10,
    placeholder: '01 97 12 34 56',
  },
  {
    iso: 'TG',
    name: 'Togo',
    dialCode: '+228',
    flag: '🇹🇬',
    minDigits: 8,
    maxDigits: 8,
    placeholder: '90 12 34 56',
  },
  {
    iso: 'ML',
    name: 'Mali',
    dialCode: '+223',
    flag: '🇲🇱',
    minDigits: 8,
    maxDigits: 8,
    placeholder: '70 12 34 56',
  },
  {
    iso: 'BF',
    name: 'Burkina Faso',
    dialCode: '+226',
    flag: '🇧🇫',
    minDigits: 8,
    maxDigits: 8,
    placeholder: '70 12 34 56',
  },
  {
    iso: 'GN',
    name: 'Guinée',
    dialCode: '+224',
    flag: '🇬🇳',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '622 12 34 56',
  },
  {
    iso: 'RW',
    name: 'Rwanda',
    dialCode: '+250',
    flag: '🇷🇼',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '788 123 456',
    stripLeadingZero: true,
  },
  {
    iso: 'BI',
    name: 'Burundi',
    dialCode: '+257',
    flag: '🇧🇮',
    minDigits: 8,
    maxDigits: 8,
    placeholder: '79 123 456',
  },
  {
    iso: 'MG',
    name: 'Madagascar',
    dialCode: '+261',
    flag: '🇲🇬',
    minDigits: 9,
    maxDigits: 9,
    placeholder: '32 12 345 67',
    stripLeadingZero: true,
  },
  {
    iso: 'JP',
    name: 'Japon',
    dialCode: '+81',
    flag: '🇯🇵',
    minDigits: 10,
    maxDigits: 10,
    placeholder: '90 1234 5678',
    stripLeadingZero: true,
  },
];

export function findCountryByIso(iso: string): CountryDialOption {
  const upper = iso.trim().toUpperCase();
  return COUNTRIES.find((c) => c.iso === upper) ?? COUNTRIES[0];
}

export function sanitizePhoneDigits(raw: string): string {
  return raw.replace(/\D+/g, '');
}

export function extractSearchPhoneDigits(rawQuery: string): string[] {
  const digits = sanitizePhoneDigits(rawQuery);
  if (digits.length < 4) return [];
  const candidates = new Set<string>([digits]);
  if (digits.startsWith('00') && digits.length > 5) {
    candidates.add(digits.slice(2));
  }
  if (digits.startsWith('0') && digits.length >= 6) {
    candidates.add(digits.slice(1));
  }
  return Array.from(candidates);
}

export interface PhoneLookupVariants {
  e164Candidates: string[];
  digitCount: number;
  searchDigits: string[];
}

export function buildPhoneSearchVariants(
  countryIso: string,
  rawInput: string
): PhoneLookupVariants {
  const trimmed = rawInput.trim();
  const digits = sanitizePhoneDigits(trimmed);
  const e164Set = new Set<string>();

  if (!trimmed || digits.length < 4) {
    return { e164Candidates: [], digitCount: digits.length, searchDigits: [] };
  }

  const countriesByDialDesc = COUNTRIES.slice().sort(
    (a, b) => b.dialCode.length - a.dialCode.length
  );

  // 1. Explicit international input (+... or 00...)
  if (trimmed.startsWith('+') || trimmed.startsWith('00')) {
    const intlDigits = trimmed.startsWith('00') ? digits.slice(2) : digits;
    if (intlDigits.length >= 7) {
      const matchedCountry = countriesByDialDesc.find((c) =>
        intlDigits.startsWith(sanitizePhoneDigits(c.dialCode))
      );
      if (matchedCountry) {
        const res = normalizeToE164(matchedCountry.iso, `+${intlDigits}`);
        if (res.valid) e164Set.add(res.e164);
      }
      e164Set.add(`+${intlDigits}`);
    }
  } else {
    // 2. Selected country normalization (handles national 081..., local 81..., etc.)
    const localNorm = normalizeToE164(countryIso, trimmed);
    if (localNorm.valid) {
      e164Set.add(localNorm.e164);
    }

    // 3. Also detect if user pasted country dial code without '+' (e.g. 243812345678 or 33612345678)
    if (digits.length >= 10) {
      const matchedCountry = countriesByDialDesc.find((c) =>
        digits.startsWith(sanitizePhoneDigits(c.dialCode))
      );
      if (matchedCountry) {
        const res = normalizeToE164(matchedCountry.iso, `+${digits}`);
        if (res.valid) e164Set.add(res.e164);
      }
    }
  }

  return {
    e164Candidates: Array.from(e164Set),
    digitCount: digits.length,
    searchDigits: extractSearchPhoneDigits(trimmed),
  };
}

export interface NormalizedPhoneResult {
  valid: boolean;
  e164: string;
  formatted: string;
  country: CountryDialOption;
  error?: string;
}

export function normalizeToE164(
  countryIso: string,
  rawNationalOrFull: string
): NormalizedPhoneResult {
  const country = findCountryByIso(countryIso);
  const trimmed = rawNationalOrFull.trim();

  if (!trimmed) {
    return {
      valid: false,
      e164: '',
      formatted: '',
      country,
      error: 'Veuillez saisir un numéro de téléphone.',
    };
  }

  let digits = sanitizePhoneDigits(trimmed);
  const dialDigits = sanitizePhoneDigits(country.dialCode);

  if (trimmed.startsWith('+') && digits.startsWith(dialDigits)) {
    digits = digits.slice(dialDigits.length);
  } else if (trimmed.startsWith('00') && digits.startsWith('00' + dialDigits)) {
    digits = digits.slice(2 + dialDigits.length);
  }

  if (country.stripLeadingZero && digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (/^(\d)\1+$/.test(digits) && digits.length >= 6) {
    return {
      valid: false,
      e164: '',
      formatted: '',
      country,
      error: 'Ce numéro de téléphone semble invalide.',
    };
  }

  if (digits.length < country.minDigits || digits.length > country.maxDigits) {
    const expected =
      country.minDigits === country.maxDigits
        ? `${country.minDigits} chiffres`
        : `${country.minDigits} à ${country.maxDigits} chiffres`;
    return {
      valid: false,
      e164: '',
      formatted: '',
      country,
      error: `Le numéro pour ${country.name} doit contenir ${expected}.`,
    };
  }

  const e164 = `${country.dialCode}${digits}`;
  return {
    valid: true,
    e164,
    formatted: formatPhoneDisplay(e164),
    country,
  };
}

export function formatPhoneDisplay(e164: string): string {
  const clean = e164.replace(/[^\d+]/g, '');
  if (!clean.startsWith('+')) return e164;

  // Format French numbers cleanly: +33 6 12 34 56 78
  if (clean.startsWith('+33') && clean.length === 12) {
    const rest = clean.slice(3);
    return `+33 ${rest[0]} ${rest.slice(1, 3)} ${rest.slice(3, 5)} ${rest.slice(5, 7)} ${rest.slice(7, 9)}`;
  }

  // Format DRC numbers cleanly: +243 81 234 56 78
  if (clean.startsWith('+243') && clean.length === 13) {
    const rest = clean.slice(4);
    return `+243 ${rest.slice(0, 2)} ${rest.slice(2, 5)} ${rest.slice(5, 7)} ${rest.slice(7, 9)}`;
  }

  // Generic grouped format
  const match = COUNTRIES.slice()
    .sort((a, b) => b.dialCode.length - a.dialCode.length)
    .find((c) => clean.startsWith(c.dialCode));
  if (match) {
    const rest = clean.slice(match.dialCode.length);
    const grouped = rest.replace(/(\d{2,3})(?=\d)/g, '$1 ').trim();
    return `${match.dialCode} ${grouped}`;
  }

  return clean;
}

export function maskPhoneNumber(e164: string): string {
  const formatted = formatPhoneDisplay(e164);
  if (formatted.length <= 6) return 'Numéro masqué';
  const visiblePrefix = formatted.slice(0, 4);
  const visibleSuffix = formatted.slice(-2);
  return `${visiblePrefix} •• •• •• ${visibleSuffix}`;
}

const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'relais',
  'masolo',
  'masoloapp',
  'support',
  'system',
  'root',
  'moderator',
  'staff',
  'official',
  'help',
]);

export function validateUsername(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = raw.trim().replace(/^@+/, '').toLowerCase();
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      error: 'Le nom d’utilisateur est obligatoire.',
    };
  }
  if (normalized.length < 3 || normalized.length > 24) {
    return {
      valid: false,
      normalized,
      error: 'Le nom d’utilisateur doit contenir entre 3 et 24 caractères.',
    };
  }
  if (!/^[a-z0-9_]+$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Utilisez uniquement des lettres minuscules, chiffres ou « _ ».',
    };
  }
  if (RESERVED_USERNAMES.has(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Ce nom d’utilisateur est réservé.',
    };
  }
  return { valid: true, normalized };
}

export function validateOptionalEmail(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    return { valid: true, normalized: '' };
  }
  if (trimmed.length > 160 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: 'Adresse e-mail invalide.',
    };
  }
  return { valid: true, normalized: trimmed };
}

export function validatePasswordStrength(password: string): {
  valid: boolean;
  error?: string;
} {
  if (password.length < 8) {
    return {
      valid: false,
      error: 'Le mot de passe doit contenir au moins 8 caractères.',
    };
  }
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return {
      valid: false,
      error: 'Le mot de passe doit inclure au moins une lettre et un chiffre.',
    };
  }
  return { valid: true };
}

export function validateSecurityPin(pin: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = pin.replace(/\D+/g, '');
  if (normalized.length < 4 || normalized.length > 6) {
    return {
      valid: false,
      normalized,
      error: 'Le code PIN 2FA doit contenir 4 à 6 chiffres.',
    };
  }
  return { valid: true, normalized };
}

export function computeInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'MA';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}
