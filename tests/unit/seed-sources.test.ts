// Source registry and the metadata checks download.ts runs before fetching any file.
// Fixtures mirror the shape of the OpenML and Mendeley Data API responses (metadata only, no people).
import { describe, expect, it } from "vitest";
import {
  MENDELEY_DOWNLOAD_HOSTS,
  OPENML_HOSTS,
  requireHttpsHost,
  SOURCES,
  SourceMismatchError,
  checkMendeleyMetadata,
  checkOpenMlDescription,
  type MendeleySource,
  type OpenMlSource,
} from "../../scripts/seed/lib/sources";

const MD5 = "b7189671dc0c08ada5a6ad2fa5d9aed4";
const OPENML_URL = "https://openml.org/data/v1/download/22102132/Campus-Recruitment.arff";

const openMlSrc: OpenMlSource = {
  id: "openml-test",
  kind: "openml",
  format: "arff",
  datasetId: 43307,
  md5: MD5,
  sha256: "0".repeat(64),
  licence: "CC0: Public Domain",
  path: "data/raw/test-openml.arff",
  bytes: 100,
  columns: ["sl_no", "status"],
  rows: 3,
};

function openMlResponse(overrides: Record<string, unknown> = {}): unknown {
  return {
    data_set_description: {
      id: "43307",
      name: "Campus-Recruitment",
      version: "1",
      description: "Synthetic description for a test fixture.",
      format: "arff",
      upload_date: "2022-03-23T10:00:00",
      licence: "CC0: Public Domain",
      url: OPENML_URL,
      file_id: "22102132",
      default_target_attribute: "status",
      visibility: "public",
      status: "active",
      processing_date: "2022-03-23 10:05:00",
      md5_checksum: MD5,
      ...overrides,
    },
  };
}

function catchError(fn: () => unknown, label: string): unknown {
  try {
    fn();
  } catch (e) {
    return e;
  }
  throw new Error(`expected the call to throw (${label})`);
}

function expectMismatch(fn: () => unknown, field?: RegExp, label = "case"): void {
  const err = catchError(fn, label);
  expect(err).toBeInstanceOf(SourceMismatchError);
  expect(err).toBeInstanceOf(Error);
  if (field) expect((err as Error).message).toMatch(field);
}

describe("checkOpenMlDescription", () => {
  it("returns the download url when everything matches", () => {
    expect(checkOpenMlDescription(openMlResponse(), openMlSrc)).toEqual({ url: OPENML_URL });
  });

  it("accepts www.openml.org and an upper-case format", () => {
    const url = "https://www.openml.org/data/v1/download/22102132/Campus-Recruitment.arff";
    expect(checkOpenMlDescription(openMlResponse({ url, format: "ARFF" }), openMlSrc)).toEqual({ url });
  });

  it("rejects a different dataset id", () => {
    expectMismatch(() => checkOpenMlDescription(openMlResponse({ id: "43308" }), openMlSrc), /\bid\b/i);
  });

  it("rejects a dataset that is not active", () => {
    for (const status of ["deactivated", "in_preparation"]) {
      expectMismatch(() => checkOpenMlDescription(openMlResponse({ status }), openMlSrc), /status/i);
    }
  });

  it("rejects a format other than arff", () => {
    expectMismatch(() => checkOpenMlDescription(openMlResponse({ format: "Sparse_ARFF" }), openMlSrc), /format/i);
    expectMismatch(() => checkOpenMlDescription(openMlResponse({ format: "csv" }), openMlSrc), /format/i);
  });

  it("rejects a licence that differs from the recorded one", () => {
    expectMismatch(() => checkOpenMlDescription(openMlResponse({ licence: "Public" }), openMlSrc), /licen[cs]e/i);
  });

  it("rejects a different md5 checksum", () => {
    expectMismatch(
      () => checkOpenMlDescription(openMlResponse({ md5_checksum: "00000000000000000000000000000000" }), openMlSrc),
      /md5/i,
    );
  });

  it("rejects a url that is not https or not on openml.org", () => {
    const bad = [
      "http://openml.org/data/v1/download/22102132/Campus-Recruitment.arff",
      "https://openml.org.example.test/data/v1/download/22102132/Campus-Recruitment.arff",
      "https://notopenml.org/data/v1/download/22102132/Campus-Recruitment.arff",
      "https://example.test/Campus-Recruitment.arff",
      "ftp://openml.org/Campus-Recruitment.arff",
      "not a url",
    ];
    for (const url of bad) {
      expectMismatch(() => checkOpenMlDescription(openMlResponse({ url }), openMlSrc), /url/i);
    }
  });

  it("rejects a response with the wrong shape", () => {
    const shapes: unknown[] = [
      null,
      undefined,
      "text",
      [],
      {},
      { data_set_description: null },
      { data_set_description: "x" },
      openMlResponse({ md5_checksum: undefined }),
      openMlResponse({ url: 42 }),
      openMlResponse({ status: undefined }),
    ];
    shapes.forEach((shape, i) => {
      expectMismatch(() => checkOpenMlDescription(shape, openMlSrc), undefined, `shape #${i}`);
    });
  });
});

const SHA = "f4f6ad9e13313a7edd12a71d88adfcec3e5153bf45469199c44e6d47c5de4bd3";
const CSV_URL = "https://data.mendeley.com/public-files/datasets/795k59sg3z/files/0000-test-file-b/file_downloaded";

const mendeleySrc: MendeleySource = {
  id: "mendeley-test",
  kind: "mendeley",
  format: "csv",
  datasetId: "795k59sg3z",
  version: 1,
  fileName: "Placement_Data_Full_Class.csv",
  sha256: SHA,
  licence: "CC BY 4.0",
  path: "data/raw/test-mendeley.csv",
  bytes: 100,
  columns: ["sl_no", "status"],
  rows: 3,
};

function mendeleyDataset(overrides: Record<string, unknown> = {}): unknown {
  return {
    id: "795k59sg3z",
    version: 1,
    name: "campus-placement",
    description: "Synthetic description for a test fixture.",
    publish_date: "2026-07-08T00:00:00.000Z",
    data_licence: {
      url: "https://creativecommons.org/licenses/by/4.0/",
      full_name: "Creative Commons Attribution 4.0 International",
      short_name: "CC BY 4.0",
    },
    ...overrides,
  };
}

type FileOverrides = { filename?: unknown; size?: unknown; sha256_hash?: unknown; download_url?: unknown };

function mendeleyFiles(target: FileOverrides = {}): unknown {
  return [
    {
      id: "0000-test-file-a",
      filename: "README.txt",
      size: 1200,
      content_details: {
        sha256_hash: "1111111111111111111111111111111111111111111111111111111111111111",
        download_url:
          "https://data.mendeley.com/public-files/datasets/795k59sg3z/files/0000-test-file-a/file_downloaded",
      },
    },
    {
      id: "0000-test-file-b",
      filename: "filename" in target ? target.filename : "Placement_Data_Full_Class.csv",
      size: "size" in target ? target.size : 19514,
      content_details: {
        sha256_hash: "sha256_hash" in target ? target.sha256_hash : SHA,
        download_url: "download_url" in target ? target.download_url : CSV_URL,
      },
    },
  ];
}

describe("checkMendeleyMetadata", () => {
  it("picks the file by name (not the first file) and returns its url and size", () => {
    expect(checkMendeleyMetadata(mendeleyDataset(), mendeleyFiles(), mendeleySrc)).toEqual({
      url: CSV_URL,
      size: 19514,
    });
  });

  it("rejects a different dataset id", () => {
    expectMismatch(
      () => checkMendeleyMetadata(mendeleyDataset({ id: "000aaa000a" }), mendeleyFiles(), mendeleySrc),
      /\bid\b/i,
    );
  });

  it("rejects a different version", () => {
    expectMismatch(
      () => checkMendeleyMetadata(mendeleyDataset({ version: 2 }), mendeleyFiles(), mendeleySrc),
      /version/i,
    );
  });

  it("rejects a licence that differs from the recorded one", () => {
    const data_licence = { url: "https://creativecommons.org/licenses/by-nc/3.0/", short_name: "CC BY NC 3.0" };
    expectMismatch(
      () => checkMendeleyMetadata(mendeleyDataset({ data_licence }), mendeleyFiles(), mendeleySrc),
      /licen[cs]e/i,
    );
  });

  it("rejects when the named file is not listed (exact name match)", () => {
    expectMismatch(() =>
      checkMendeleyMetadata(mendeleyDataset(), mendeleyFiles({ filename: "Placement_Data.csv" }), mendeleySrc),
    );
    expectMismatch(() =>
      checkMendeleyMetadata(
        mendeleyDataset(),
        mendeleyFiles({ filename: "placement_data_full_class.csv" }),
        mendeleySrc,
      ),
    );
    expectMismatch(() => checkMendeleyMetadata(mendeleyDataset(), [], mendeleySrc));
  });

  it("rejects a different sha256", () => {
    expectMismatch(
      () =>
        checkMendeleyMetadata(
          mendeleyDataset(),
          mendeleyFiles({ sha256_hash: "2222222222222222222222222222222222222222222222222222222222222222" }),
          mendeleySrc,
        ),
      /sha256/i,
    );
  });

  it("rejects a download url that is not https on data.mendeley.com", () => {
    const bad = [
      "http://data.mendeley.com/public-files/datasets/795k59sg3z/files/x/file_downloaded",
      "https://data.mendeley.com.example.test/public-files/x",
      "https://mendeley.com/public-files/x",
      "https://example.test/Placement_Data_Full_Class.csv",
      "not a url",
    ];
    for (const download_url of bad) {
      expectMismatch(
        () => checkMendeleyMetadata(mendeleyDataset(), mendeleyFiles({ download_url }), mendeleySrc),
        /url/i,
      );
    }
  });

  it("rejects metadata with the wrong shape", () => {
    const cases: [unknown, unknown][] = [
      [null, mendeleyFiles()],
      ["text", mendeleyFiles()],
      [mendeleyDataset({ data_licence: undefined }), mendeleyFiles()],
      [mendeleyDataset({ data_licence: "CC BY 4.0" }), mendeleyFiles()],
      [mendeleyDataset(), null],
      [mendeleyDataset(), { files: mendeleyFiles() }],
      [mendeleyDataset(), [null]],
      [mendeleyDataset(), [{ filename: "Placement_Data_Full_Class.csv", size: 19514 }]],
      [mendeleyDataset(), mendeleyFiles({ size: "19514" })],
      [mendeleyDataset(), mendeleyFiles({ sha256_hash: undefined })],
      [mendeleyDataset(), mendeleyFiles({ download_url: undefined })],
    ];
    cases.forEach(([dataset, files], i) => {
      expectMismatch(() => checkMendeleyMetadata(dataset, files, mendeleySrc), undefined, `shape #${i}`);
    });
  });
});

function openMl(id: string): OpenMlSource {
  const s = SOURCES.find((x) => x.id === id);
  if (!s || s.kind !== "openml") throw new Error(`no openml source ${id}`);
  return s;
}

function mendeley(id: string): MendeleySource {
  const s = SOURCES.find((x) => x.id === id);
  if (!s || s.kind !== "mendeley") throw new Error(`no mendeley source ${id}`);
  return s;
}

describe("SOURCES", () => {
  it("lists exactly the three approved sources", () => {
    expect(SOURCES.map((s) => s.id).sort()).toEqual(["mendeley-795k59sg3z", "openml-43307", "openml-45952"]);
  });

  it("records the OpenML campus recruitment dataset", () => {
    const s = openMl("openml-43307");
    expect(s.datasetId).toBe(43307);
    expect(s.rows).toBe(215);
    expect(s.md5).toBe("b7189671dc0c08ada5a6ad2fa5d9aed4");
    expect(s.licence).toBe("CC0: Public Domain");
    expect(s.columns).toHaveLength(15);
    expect(s.columns[0]).toBe("sl_no");
    expect(s.columns[s.columns.length - 1]).toBe("salary");
  });

  it("records the OpenML job postings dataset", () => {
    const s = openMl("openml-45952");
    expect(s.datasetId).toBe(45952);
    expect(s.rows).toBe(123849);
    expect(s.md5).toBe("dfcd8cb9d824076c831b3d74a96b8175");
    expect(s.licence).toBe("Attribution-ShareAlike (CC BY-SA)");
    expect(s.columns).toHaveLength(28);
    expect(s.columns[0]).toBe("job_id");
  });

  it("records the Mendeley campus placement dataset", () => {
    const s = mendeley("mendeley-795k59sg3z");
    expect(s.datasetId).toBe("795k59sg3z");
    expect(s.version).toBe(1);
    expect(s.fileName).toBe("Placement_Data_Full_Class.csv");
    expect(s.sha256).toBe("f4f6ad9e13313a7edd12a71d88adfcec3e5153bf45469199c44e6d47c5de4bd3");
    expect(s.licence).toBe("CC BY 4.0");
    expect(s.rows).toBe(215);
  });

  it("saves every source under data/raw/, each to its own file", () => {
    for (const s of SOURCES) expect(s.path.startsWith("data/raw/"), s.id).toBe(true);
    expect(new Set(SOURCES.map((s) => s.path)).size).toBe(SOURCES.length);
  });

  it("has no duplicate column names within a source", () => {
    for (const s of SOURCES) expect(new Set(s.columns).size, s.id).toBe(s.columns.length);
  });
});

describe("download redirect hosts", () => {
  it("lists Mendeley's S3 file storage only in the Mendeley download hosts", () => {
    expect(MENDELEY_DOWNLOAD_HOSTS).toEqual([
      "data.mendeley.com",
      "prod-dcd-datasets-public-files-eu-west-1.s3.eu-west-1.amazonaws.com",
    ]);
    expect(OPENML_HOSTS).toEqual(["openml.org", "www.openml.org"]);
  });
});

describe("pinned file sizes and formats", () => {
  it("records the exact byte size and format of every source", () => {
    const byId = Object.fromEntries(SOURCES.map((s) => [s.id, s]));
    expect(byId["openml-43307"]).toMatchObject({ bytes: 20_980, format: "arff" });
    expect(byId["openml-45952"]).toMatchObject({ bytes: 521_840_572, format: "arff" });
    expect(byId["mendeley-795k59sg3z"]).toMatchObject({ bytes: 19_712, format: "csv" });
  });
});

describe("requireHttpsHost (security re-review)", () => {
  it.each([
    ["a non-default port", "https://www.openml.org:8443/x"],
    ["a username", "https://user@www.openml.org/x"],
    ["a username and password", "https://user:pw@www.openml.org/x"],
  ])("rejects %s", (_label, url) => {
    expect(() => requireHttpsHost(url, OPENML_HOSTS, "t")).toThrow(SourceMismatchError);
  });

  it("accepts the explicit default port and returns a normalised URL", () => {
    expect(requireHttpsHost("https://WWW.OpenML.org:443/x", OPENML_HOSTS, "t")).toBe("https://www.openml.org/x");
  });

  it("pins both md5 and sha256 for every OpenML source", () => {
    for (const src of SOURCES) {
      if (src.kind === "openml") expect(src.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
