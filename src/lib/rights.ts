// Turn a rights URI into a short label. Never guess: an unrecognised URI is
// passed on as it is.

export interface Rights {
  licenseName?: string;
  licenseUrl?: string;
  isPublicDomain?: boolean;
}

export const CC0: Rights = {
  licenseName: "CC0 1.0",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
};
export const PUBLIC_DOMAIN_MARK: Rights = {
  licenseName: "Public Domain Mark 1.0",
  licenseUrl: "https://creativecommons.org/publicdomain/mark/1.0/",
};

/** https://rightsstatements.org/page/1.0/ */
const STATEMENTS: Record<string, string> = {
  InC: "In Copyright",
  "InC-EDU": "In Copyright, educational use permitted",
  "InC-NC": "In Copyright, non-commercial use permitted",
  "InC-RUU": "In Copyright, rights-holder unlocatable",
  NoC: "No Copyright",
  "NoC-NC": "No Copyright, non-commercial use only",
  "NoC-OKLR": "No Copyright, other known legal restrictions",
  "NoC-CR": "No Copyright, contractual restrictions",
  CNE: "Copyright Not Evaluated",
  UND: "Copyright Undetermined",
  NKC: "No Known Copyright",
};

/** Read a Creative Commons or RightsStatements.org URI. */
export function rightsFromUri(uri: string | undefined): Rights {
  if (!uri) return {};
  // Records often give the old http address; the https one is canonical.
  const licenseUrl = uri.replace(/^http:(?=\/\/(creativecommons|rightsstatements)\.org)/, "https:");
  const cc = uri.match(/creativecommons\.org\/licenses\/([a-z-]+)\/([\d.]+)/i);
  if (cc) {
    return { licenseName: `CC ${cc[1].toUpperCase()} ${cc[2]}`, licenseUrl, isPublicDomain: false };
  }
  if (/publicdomain\/zero/i.test(uri)) {
    return { licenseName: CC0.licenseName, licenseUrl, isPublicDomain: true };
  }
  if (/publicdomain\/mark/i.test(uri)) {
    return { licenseName: PUBLIC_DOMAIN_MARK.licenseName, licenseUrl, isPublicDomain: true };
  }
  const code = uri.match(/rightsstatements\.org\/vocab\/([A-Za-z-]+)\//)?.[1];
  if (code) return { licenseName: STATEMENTS[code] ?? `Rights statement ${code}`, licenseUrl };
  return { licenseName: uri, licenseUrl: /^https?:/i.test(uri) ? uri : undefined };
}
