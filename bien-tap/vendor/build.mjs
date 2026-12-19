// Tạo lại bien-tap/vendor/codemirror.js. Chạy từ một thư mục có node_modules đã cài:
//   npm i @codemirror/state@6.7.6 @codemirror/view@6.44.3 @codemirror/commands@6.11.2 @codemirror/search@6.7.3 esbuild
//   node <repo>/bien-tap/vendor/build.mjs
// Repo không có bước build: file kết quả được commit thẳng để GitHub Pages phục vụ.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const { build } = createRequire(join(process.cwd(), "x.js"))("esbuild");
const here = dirname(fileURLToPath(import.meta.url));
await build({
  entryPoints: [join(here, "entry.js")],
  bundle: true, format: "esm", minify: true, target: "es2020",
  nodePaths: [join(process.cwd(), "node_modules")],
  outfile: join(here, "codemirror.js"),
  banner: { js: "/* CodeMirror 6 (MIT) — @codemirror/state 6.7.6, view 6.44.3, commands 6.11.2, search 6.7.3. Tạo bằng bien-tap/vendor/build.mjs */" },
});
