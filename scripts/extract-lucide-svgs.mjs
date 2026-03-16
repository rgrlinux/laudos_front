// scripts/extract-lucide-svgs.mjs
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import https from "node:https";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LIST_FILE = process.argv[2] || path.resolve(process.cwd(), "icons.txt");
const DEST_DIR = path.resolve(
  process.cwd(),
  process.env.ICONS_DEST || "public/icons",
);
const STROKE_WIDTH = process.env.STROKE_WIDTH || "1.75";
const CLEAN = process.env.CLEAN === "0" ? false : true;

// Candidatos locais (podem variar por versão/build)
const CANDIDATE_DIRS = [
  "node_modules/lucide-static/icons", // SVGs puros (quando presente)
  "node_modules/lucide-static/dist/esm/icons", // ESM com string SVG
  "node_modules/lucide/dist/esm/icons", // ESM do pacote core (iconNode/obj)
].map((p) => path.resolve(process.cwd(), p));

const readList = async (file) => {
  const raw = await fs.readFile(file, "utf8");
  return raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
};

const ensureDir = async (dir) => fs.mkdir(dir, { recursive: true });

const cleanDest = async (dir) => {
  try {
    const items = await fs.readdir(dir);
    await Promise.all(
      items
        .filter((f) => f.endsWith(".svg"))
        .map((f) => fs.unlink(path.join(dir, f))),
    );
  } catch {}
};

const fetchHttps = (url) =>
  new Promise((resolve, reject) => {
    https
      .get(url, (res) => {
        if (res.statusCode !== 200) {
          reject(new Error(`HTTP ${res.statusCode} for ${url}`));
          res.resume();
          return;
        }
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => (data += chunk));
        res.on("end", () => resolve(data));
      })
      .on("error", reject);
  });

// ---------- helpers de renderização/normalização ----------

const attrsToString = (attrs = {}) =>
  Object.entries(attrs)
    .map(([k, v]) => `${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join(" ");

/**
 * Renderiza um "iconNode" (array de nós) para string SVG.
 * Formatos aceitos: array de tuplas [tag, attrs] ou [tag, attrs, children?]
 */
const renderIconNodeToSvg = (iconNode, strokeWidth) => {
  const renderNode = (node) => {
    if (!node) return "";
    // Algumas versões trazem [tag, attrs]; outras [tag, attrs, children[]]
    const [tag, a = {}, children = []] = Array.isArray(node) ? node : [];
    const attrs = attrsToString(a);
    if (Array.isArray(children) && children.length > 0) {
      return `<${tag} ${attrs}>${children.map(renderNode).join("")}</${tag}>`;
    }
    return `<${tag} ${attrs} />`;
  };

  const inner = Array.isArray(iconNode)
    ? iconNode.map(renderNode).join("")
    : "";

  const head =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ` +
    `stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`;
  return `${head}${inner}</svg>`;
};

/**
 * Normaliza um SVG STRING (remove fills/strokes internos, title/desc e padroniza <svg ...>)
 */
const normalizeSvgString = (svg, strokeWidth) => {
  if (typeof svg !== "string") {
    throw new TypeError("normalizeSvgString espera uma string SVG");
  }
  // extrai parte interna caso venha um <svg> completo
  const inner = svg.replace(/^[\s\S]*?<svg[^>]*>([\s\S]*?)<\/svg>\s*$/i, "$1");

  // remove fills/strokes internos e title/desc
  const cleaned = inner
    .replace(/\sfill="[^"]*"/gi, "")
    .replace(/\sstroke="[^"]*"/gi, "")
    .replace(/<title>[\s\S]*?<\/title>/gi, "")
    .replace(/<desc>[\s\S]*?<\/desc>/gi, "");

  const head =
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" ` +
    `stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">`;
  return `${head}${cleaned}</svg>`;
};

// ---------- tentativas por origem ----------

const tryLocalSvgFile = async (name) => {
  const svgDir = CANDIDATE_DIRS[0]; // lucide-static/icons
  const svgPath = path.join(svgDir, `${name}.svg`);
  try {
    return await fs.readFile(svgPath, "utf8");
  } catch {
    return null;
  }
};

const tryLucideStaticEsm = async (name) => {
  const baseDir = CANDIDATE_DIRS[1];
  const jsPath = path.join(baseDir, `${name}.js`);
  try {
    const mod = await import(pathToFileURL(jsPath).href);
    const str = mod?.default ?? mod?.svg ?? null; // string SVG
    return typeof str === "string" ? str : null;
  } catch {
    return null;
  }
};

const tryLucideCoreEsm = async (name) => {
  const baseDir = CANDIDATE_DIRS[2];
  const jsPath = path.join(baseDir, `${name}.js`);
  try {
    const mod = await import(pathToFileURL(jsPath).href);

    // Tentar vários formatos comuns:
    // 1) export default é array (iconNode)
    if (Array.isArray(mod?.default)) {
      return renderIconNodeToSvg(mod.default, STROKE_WIDTH);
    }

    // 2) export default é objeto com 'node' OU 'iconNode'
    if (mod?.default && typeof mod.default === "object") {
      const node = mod.default.node || mod.default.iconNode || null;
      if (Array.isArray(node)) {
        return renderIconNodeToSvg(node, STROKE_WIDTH);
      }
    }

    // 3) exports nomeados: { node } ou { iconNode } ou {svg}
    const namedNode = mod?.node || mod?.iconNode || null;
    if (Array.isArray(namedNode)) {
      return renderIconNodeToSvg(namedNode, STROKE_WIDTH);
    }

    // 4) em último caso, se houver 'svg' string
    if (typeof mod?.svg === "string") {
      return normalizeSvgString(mod.svg, STROKE_WIDTH);
    }

    return null;
  } catch {
    return null;
  }
};

const tryCdn = async (name) => {
  // caminho documentado para SVG individual do lucide-static no unpkg
  const url = `https://unpkg.com/lucide-static@latest/icons/${name}.svg`;
  try {
    return await fetchHttps(url);
  } catch {
    return null;
  }
};

// ---------- main ----------

const main = async () => {
  const names = await readList(LIST_FILE);
  await ensureDir(DEST_DIR);
  if (CLEAN) await cleanDest(DEST_DIR);

  // Log informativo das origens locais existentes
  const existingDirs = [];
  for (const d of CANDIDATE_DIRS) {
    try {
      const st = await fs.stat(d);
      if (st.isDirectory()) existingDirs.push(d);
    } catch {}
  }
  console.log(
    `[extract] Origens locais detectadas: ${existingDirs.length ? existingDirs.join(" | ") : "(nenhuma)"}`,
  );
  console.log(`[extract] Saída: ${DEST_DIR}`);

  let ok = 0,
    fail = 0;

  for (const name of names) {
    let svgOut = null;

    // 1) SVG puro (lucide-static/icons)
    if (!svgOut) {
      const s = await tryLocalSvgFile(name);
      if (s) svgOut = normalizeSvgString(s, STROKE_WIDTH);
    }

    // 2) ESM do lucide-static (string SVG)
    if (!svgOut && existingDirs.includes(CANDIDATE_DIRS[1])) {
      const s = await tryLucideStaticEsm(name);
      if (s) svgOut = normalizeSvgString(s, STROKE_WIDTH);
    }

    // 3) ESM do lucide core (iconNode/obj → render → string)
    if (!svgOut && existingDirs.includes(CANDIDATE_DIRS[2])) {
      const s = await tryLucideCoreEsm(name);
      if (s) svgOut = s; // já vem padronizado
    }

    // 4) CDN fallback (se rede permitir)
    if (!svgOut) {
      const s = await tryCdn(name);
      if (s) svgOut = normalizeSvgString(s, STROKE_WIDTH);
    }

    if (!svgOut) {
      console.error(`× Falhou ${name}: não encontrado localmente nem via CDN`);
      fail++;
      continue;
    }

    const outPath = path.join(DEST_DIR, `${name}.svg`);
    await fs.writeFile(outPath, svgOut, "utf8");
    console.log(`✓ ${name}.svg`);
    ok++;
  }

  console.log(`\nConcluído. OK: ${ok} | Falhas: ${fail}`);
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
