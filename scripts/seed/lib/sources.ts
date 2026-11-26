/**
 * The only datasets the seed pipeline may download, with the values checked when the plan was
 * approved (2026-11-26). The download script re-reads each source's official API and refuses to
 * continue if the licence, checksum, host or shape has changed.
 */

export type OpenMlSource = {
  id: string;
  kind: "openml";
  format: "arff";
  datasetId: number;
  md5: string;
  /** Pinned from the verified download on 2026-11-26, in addition to OpenML's md5. */
  sha256: string;
  licence: string;
  path: string;
  /** Exact file size in bytes; downloads are cut off beyond it. */
  bytes: number;
  columns: string[];
  rows: number;
};

export type MendeleySource = {
  id: string;
  kind: "mendeley";
  format: "csv";
  datasetId: string;
  version: number;
  fileName: string;
  sha256: string;
  licence: string;
  path: string;
  /** Exact file size in bytes; downloads are cut off beyond it. */
  bytes: number;
  columns: string[];
  rows: number;
};

export type Source = OpenMlSource | MendeleySource;

export class SourceMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SourceMismatchError";
  }
}

const PLACEMENT_COLUMNS = [
  "sl_no",
  "gender",
  "ssc_p",
  "ssc_b",
  "hsc_p",
  "hsc_b",
  "hsc_s",
  "degree_p",
  "degree_t",
  "workex",
  "etest_p",
  "specialisation",
  "mba_p",
  "status",
  "salary",
];

export const SOURCES: readonly Source[] = [
  {
    id: "openml-43307",
    kind: "openml",
    format: "arff",
    datasetId: 43307,
    md5: "b7189671dc0c08ada5a6ad2fa5d9aed4",
    sha256: "8e0c9dab49b5f27fde286816a210545bb081efee1dcc7f1a9c53e352f080f2e9",
    licence: "CC0: Public Domain",
    path: "data/raw/openml-43307/Campus-Recruitment.arff",
    bytes: 20_980,
    columns: PLACEMENT_COLUMNS,
    rows: 215,
  },
  {
    id: "openml-45952",
    kind: "openml",
    format: "arff",
    datasetId: 45952,
    md5: "dfcd8cb9d824076c831b3d74a96b8175",
    sha256: "5eea62b8b4f1fcb9d05a36ec78e629f01c362b97f0102884b86beb5f3a88116f",
    licence: "Attribution-ShareAlike (CC BY-SA)",
    path: "data/raw/openml-45952/Linkedin_Job_Postings.arff",
    bytes: 521_840_572,
    columns: [
      "job_id",
      "company_name",
      "title",
      "description",
      "max_salary",
      "pay_period",
      "location",
      "company_id",
      "views",
      "med_salary",
      "min_salary",
      "formatted_work_type",
      "applies",
      "original_listed_time",
      "remote_allowed",
      "job_posting_url",
      "application_url",
      "application_type",
      "expiry",
      "closed_time",
      "formatted_experience_level",
      "skills_desc",
      "listed_time",
      "posting_domain",
      "sponsored",
      "work_type",
      "currency",
      "compensation_type",
    ],
    rows: 123849,
  },
  {
    id: "mendeley-795k59sg3z",
    kind: "mendeley",
    format: "csv",
    datasetId: "795k59sg3z",
    version: 1,
    fileName: "Placement_Data_Full_Class.csv",
    sha256: "f4f6ad9e13313a7edd12a71d88adfcec3e5153bf45469199c44e6d47c5de4bd3",
    licence: "CC BY 4.0",
    path: "data/raw/mendeley-795k59sg3z/Placement_Data_Full_Class.csv",
    bytes: 19_712,
    columns: PLACEMENT_COLUMNS,
    rows: 215,
  },
];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function requireHttpsHost(url: unknown, hosts: string[], what: string): string {
  if (typeof url !== "string") throw new SourceMismatchError(`${what}: url is missing`);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SourceMismatchError(`${what}: url is not a valid URL`);
  }
  // https on an approved host, on the default port, with no user name or password.
  const plain = parsed.port === "" && parsed.username === "" && parsed.password === "";
  if (parsed.protocol !== "https:" || !hosts.includes(parsed.hostname) || !plain) {
    throw new SourceMismatchError(
      `${what}: url must be https on an approved host (${hosts.join(" or ")}), got ${parsed.host}`,
    );
  }
  return parsed.href;
}

export const OPENML_HOSTS = ["openml.org", "www.openml.org"];
export const MENDELEY_HOSTS = ["data.mendeley.com"];
// Mendeley's download link redirects to its file storage on Amazon S3 (approved by the owner on
// 2026-11-26). Only used as a redirect target; the file is still checked against Mendeley's sha256.
export const MENDELEY_DOWNLOAD_HOSTS = [
  "data.mendeley.com",
  "prod-dcd-datasets-public-files-eu-west-1.s3.eu-west-1.amazonaws.com",
];

/** Checks GET https://www.openml.org/api/v1/json/data/{id} against the approved values. */
export function checkOpenMlDescription(apiResponse: unknown, src: OpenMlSource): { url: string } {
  const d = isRecord(apiResponse) ? apiResponse.data_set_description : undefined;
  if (!isRecord(d)) throw new SourceMismatchError(`${src.id}: unexpected API response shape`);
  const what = src.id;
  if (String(d.id) !== String(src.datasetId)) throw new SourceMismatchError(`${what}: id is ${String(d.id)}`);
  if (d.status !== "active") throw new SourceMismatchError(`${what}: status is ${String(d.status)}, not active`);
  if (String(d.format).toLowerCase() !== "arff") {
    throw new SourceMismatchError(`${what}: format is ${String(d.format)}, not arff`);
  }
  if (d.licence !== src.licence) {
    throw new SourceMismatchError(`${what}: licence is now "${String(d.licence)}", approved "${src.licence}"`);
  }
  if (d.md5_checksum !== src.md5) {
    throw new SourceMismatchError(`${what}: md5_checksum is ${String(d.md5_checksum)}, approved ${src.md5}`);
  }
  return { url: requireHttpsHost(d.url, OPENML_HOSTS, what) };
}

/** Checks the Mendeley dataset and file listing APIs against the approved values. */
export function checkMendeleyMetadata(
  dataset: unknown,
  files: unknown,
  src: MendeleySource,
): { url: string; size: number } {
  const what = src.id;
  if (!isRecord(dataset) || !Array.isArray(files))
    throw new SourceMismatchError(`${what}: unexpected API response shape`);
  if (dataset.id !== src.datasetId) throw new SourceMismatchError(`${what}: dataset id is ${String(dataset.id)}`);
  if (Number(dataset.version) !== src.version) {
    throw new SourceMismatchError(`${what}: version is ${String(dataset.version)}, approved ${src.version}`);
  }
  const licence = isRecord(dataset.data_licence) ? dataset.data_licence.short_name : undefined;
  if (licence !== src.licence) {
    throw new SourceMismatchError(`${what}: licence is now "${String(licence)}", approved "${src.licence}"`);
  }
  const file = files.find((f) => isRecord(f) && f.filename === src.fileName);
  if (!isRecord(file)) throw new SourceMismatchError(`${what}: file ${src.fileName} not found`);
  const details = isRecord(file.content_details) ? file.content_details : undefined;
  if (!details) throw new SourceMismatchError(`${what}: file has no content_details`);
  if (details.sha256_hash !== src.sha256) {
    throw new SourceMismatchError(`${what}: sha256 is ${String(details.sha256_hash)}, approved ${src.sha256}`);
  }
  const url = requireHttpsHost(details.download_url, MENDELEY_HOSTS, what);
  if (typeof file.size !== "number" || !Number.isFinite(file.size)) {
    throw new SourceMismatchError(`${what}: file size is not a number`);
  }
  return { url, size: file.size };
}

/**
 * NIRF data PDFs from each institute's official NIRF page (DECISIONS D3, D9). Downloaded once on
 * 2026-11-26 and pinned: later downloads must match these sizes and checksums exactly.
 */
export type NirfFile = {
  id: string;
  /** The only host this file may be fetched from; pinned separately from the URL. */
  host: string;
  institute: string;
  nirfYear: number;
  url: string;
  path: string;
  bytes: number;
  sha256: string;
};

export const NIRF_FILES: readonly NirfFile[] = [
  {
    id: "nirf-iit-madras-2026",
    host: "www.iitm.ac.in",
    institute: "IIT Madras",
    nirfYear: 2026,
    url: "https://www.iitm.ac.in/sites/default/files/NIRF/NIRF_Engineering_2026.pdf",
    path: "data/raw/nirf/iit-madras/NIRF_Engineering_2026.pdf",
    bytes: 218_482,
    sha256: "2ff699c6b1491a8b8e3fa31786e1105000bd8406c146c00bdd9b51ab81e93e1c",
  },
  {
    id: "nirf-iim-lucknow-2026",
    host: "iiml.ac.in",
    institute: "IIM Lucknow",
    nirfYear: 2026,
    url: "https://iiml.ac.in/sites/default/files/2026-04/Data%20submitted%20to%20India%20Rankings%202026%20by%20IIM%20Lucknow.pdf",
    path: "data/raw/nirf/iim-lucknow/India_Rankings_2026_IIM_Lucknow.pdf",
    bytes: 53_092,
    sha256: "d107c7620d29458493c19bdb3431d2f0bfe9d973176842d4b310ac52d1c6a4f5",
  },
  {
    id: "nirf-nit-delhi-2024",
    host: "media.nitdelhi.ac.in",
    institute: "NIT Delhi",
    nirfYear: 2024,
    url: "https://media.nitdelhi.ac.in/uploads/web_media/NIRF-DATA-2024@nitdelhi4150d3f8-7c55-48f7-aa4c-d5772b99eafd.pdf",
    path: "data/raw/nirf/nit-delhi/NIRF-DATA-2024.pdf",
    bytes: 8_674,
    sha256: "40dde8d09562b4a07a1cc7d0fac2bcf3bb19bf1f8d0e3667a2addde956dcfab4",
  },
];

/** Each NIRF file may only be fetched from its own institute's host. */
export function nirfHost(f: NirfFile): string[] {
  if (new URL(f.url).hostname !== f.host) throw new Error(`${f.id}: url host does not match its pinned host`);
  return [f.host];
}
