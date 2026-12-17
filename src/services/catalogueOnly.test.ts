import fs from "fs";
import path from "path";

const SRC = path.resolve(__dirname, "..");
const ALLOWED = new Set(["services/notifications.ts"]);

const listFiles = (dir: string): string[] =>
  fs
    .readdirSync(path.join(SRC, dir), { withFileTypes: true })
    .flatMap((entry) => {
      const relative = path.join(dir, entry.name);
      if (entry.isDirectory()) return listFiles(relative);
      return /\.(js|jsx|ts|tsx)$/.test(entry.name) &&
        !/\.test\./.test(entry.name)
        ? [relative]
        : [];
    });

it("builds every notification from the shared catalogue", () => {
  const offenders = listFiles("")
    .filter((file) => !ALLOWED.has(file))
    .filter((file) =>
      /\.\.\.notificationSchema\b/.test(
        fs.readFileSync(path.join(SRC, file), "utf8"),
      ),
    );
  expect(offenders).toEqual([]);
});
