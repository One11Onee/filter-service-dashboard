import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("dist", { recursive: true });
for (const file of ["index.html", "logo.png", "app", "_routes.json"])
  cpSync(file, "dist/" + file, { recursive: true });
writeFileSync(
  "dist/app/domain.js",
  readFileSync("GAS/Domain.gs", "utf8") + "\nexport default Domain;\n",
);
