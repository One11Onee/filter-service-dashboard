import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
mkdirSync("dist", { recursive: true });
for (const file of ["index.html", "logo.png", "app", "_routes.json"])
  cpSync(file, "dist/" + file, { recursive: true });
writeFileSync(
  "dist/app/domain.js",
  readFileSync("GAS/Domain.gs", "utf8") + "\nexport default Domain;\n",
);

// Exercise the mounted module graph on the review branch with synthetic data only.
// Never copy this harness into the production Pages function.
if (process.env.CF_PAGES_BRANCH === 'phase2-review') {
  await import('./beta-src/build.cjs');
  const html = readFileSync('.test-build/mounted.html','utf8');
  const harness = readFileSync('tests/preview-browser.js','utf8');
  mkdirSync('dist/beta',{recursive:true});
  writeFileSync('dist/beta/m2-check.html',html.replace(
    '<script type="module">import "dashboard/main.js";</script>',
    () => '<script type="module">'+harness+'</script>'));
}
