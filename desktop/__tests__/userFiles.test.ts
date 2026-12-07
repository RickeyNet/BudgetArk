/**
 * Save As / Open: the user's dialog answer is the only source of a file
 * location, and nothing is written or read when they cancel. Dialogs are
 * faked; the files are real, in a temp directory.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from "fs";
import os from "os";
import path from "path";
import {
  FileTooLargeError,
  InvalidFileRequestError,
  UserFiles,
  type UserFileDialogs,
} from "../main/userFiles";
import { MAX_OPEN_FILE_BYTES } from "../../src/platform/desktopFilePolicy";

let dir: string;
let saveAnswer: { canceled: boolean; filePath?: string };
let openAnswer: { canceled: boolean; filePaths: string[] };
let saveCalls: Parameters<UserFileDialogs["showSave"]>[0][];
let openCalls: Parameters<UserFileDialogs["showOpen"]>[0][];
let files: UserFiles;

const b64 = (text: string): string => Buffer.from(text, "utf8").toString("base64");

beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "budgetark-userfiles-"));
  saveAnswer = { canceled: true };
  openAnswer = { canceled: true, filePaths: [] };
  saveCalls = [];
  openCalls = [];
  files = new UserFiles(
    {
      showSave: async (options) => {
        saveCalls.push(options);
        return saveAnswer;
      },
      showOpen: async (options) => {
        openCalls.push(options);
        return openAnswer;
      },
    },
    path.join(dir, "Documents")
  );
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("UserFiles.save", () => {
  it("writes the bytes to the location the user picked, owner-only", async () => {
    const target = path.join(dir, "chosen.json");
    saveAnswer = { canceled: false, filePath: target };
    const result = await files.save({ suggestedName: "backup.json", base64: b64('{"a":1}') });
    expect(result).toEqual({ saved: true });
    expect(readFileSync(target, "utf8")).toBe('{"a":1}');
    if (process.platform !== "win32") {
      expect(statSync(target).mode & 0o777).toBe(0o600);
    }
  });

  it("round-trips binary content exactly", async () => {
    const target = path.join(dir, "book.xlsx");
    saveAnswer = { canceled: false, filePath: target };
    const bytes = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0xff, 0x80]);
    await files.save({ suggestedName: "book.xlsx", base64: bytes.toString("base64") });
    expect(readFileSync(target).equals(bytes)).toBe(true);
  });

  it("writes nothing when the user cancels", async () => {
    const result = await files.save({ suggestedName: "backup.json", base64: b64("x") });
    expect(result).toEqual({ saved: false });
    expect(readdirSync(dir)).toEqual([]);
  });

  it("suggests a bare file name in the start folder, whatever the UI sent", async () => {
    await files.save({ suggestedName: "../../../etc/cron.d/evil.csv", base64: b64("x") });
    expect(saveCalls[0].defaultPath).toBe(path.join(dir, "Documents", "evil.csv"));
    expect(saveCalls[0].filters[0].extensions).toEqual(["csv"]);
  });

  it("rejects malformed requests before showing a dialog", async () => {
    for (const bad of [
      null,
      "x",
      {},
      { suggestedName: "a.json" },
      { suggestedName: "a.json", base64: "not base64!" },
      { suggestedName: "a.json", base64: "aGVsbG8" },
      { suggestedName: "a.json", base64: 5 },
    ]) {
      await expect(files.save(bad)).rejects.toThrow(InvalidFileRequestError);
    }
    expect(saveCalls).toEqual([]);
  });
});

describe("UserFiles.open", () => {
  it("returns the picked file's name and bytes, never its path", async () => {
    const source = path.join(dir, "Statement.csv");
    writeFileSync(source, "Date,Amount\n2026-01-01,5\n");
    openAnswer = { canceled: false, filePaths: [source] };
    const opened = await files.open({ extensions: ["csv", "txt"] });
    expect(opened).toEqual({
      name: "Statement.csv",
      size: 25,
      base64: b64("Date,Amount\n2026-01-01,5\n"),
    });
    expect(JSON.stringify(opened)).not.toContain(dir);
    expect(openCalls[0].filters[0].extensions).toEqual(["csv", "txt"]);
    expect(openCalls[0].defaultPath).toBe(path.join(dir, "Documents"));
  });

  it("returns null when the user cancels", async () => {
    expect(await files.open({ extensions: [] })).toBeNull();
    expect(openCalls[0].filters).toEqual([{ name: "All files", extensions: ["*"] }]);
  });

  it("rejects a folder", async () => {
    mkdirSync(path.join(dir, "folder"));
    openAnswer = { canceled: false, filePaths: [path.join(dir, "folder")] };
    await expect(files.open({ extensions: [] })).rejects.toThrow();
  });

  it("rejects an oversized file without reading it", async () => {
    const big = path.join(dir, "big.bin");
    // Sparse file: the size is what matters, not the content.
    writeFileSync(big, "");
    truncateSync(big, MAX_OPEN_FILE_BYTES + 1);
    openAnswer = { canceled: false, filePaths: [big] };
    await expect(files.open({ extensions: [] })).rejects.toThrow(FileTooLargeError);
  });

  it("rejects malformed requests before showing a dialog", async () => {
    for (const bad of [null, {}, { extensions: ["*"] }, { extensions: "csv" }, { extensions: ["../x"] }]) {
      await expect(files.open(bad)).rejects.toThrow(InvalidFileRequestError);
    }
    expect(openCalls).toEqual([]);
    expect(existsSync(dir)).toBe(true);
  });
});
