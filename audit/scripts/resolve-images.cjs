// Read the exact storefront resolver; never infer image paths from a product ID.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const ts = require(path.join(root, 'frontend/node_modules/typescript'));
const source = fs.readFileSync(path.join(root, 'frontend/src/components/OrderForm.tsx'), 'utf8');
const start = source.indexOf('const FF_DIA_TIERS');
const end = source.indexOf('function ffVoucherDia');
const groupStart = source.indexOf('function groupOf(');
const groupEnd = source.indexOf('/*🖼️', groupStart);
const parsers = source.slice(source.indexOf('const EMOJI_RE'), source.indexOf('const TYPE_LABELS'));
const fragment = start >= 0 && end > start
  ? parsers + '\n' + source.slice(groupStart, groupEnd) + '\n' + source.slice(start, end)
  : fs.readFileSync(path.join(root, 'audit/legacy-image-resolver.txt'), 'utf8');
const js = ts.transpileModule(fragment, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
const context = {};
vm.createContext(context);
vm.runInContext(js, context);
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'audit/catalog.json'), 'utf8'));
const rows = catalog.flatMap(g => g.products.map(p => ({
  game: g.slug, gameName: g.name, productId: p.id, name: p.name,
  amount: p.amount, region: p.region || '', active: p.is_active,
  storefrontVisible: p.storefront_visible, group: context.groupOf(p),
  parsed: context.parseProduct(p),
  image: context.groupOf(p) === 'likes' ? null : context.productArt(g, p),
  note: context.groupOf(p) === 'likes' ? 'Inline likes artwork; productArt is not rendered in these cards.' : null,
})));
fs.writeFileSync(path.join(root, 'audit/resolved-before.json'), JSON.stringify(rows, null, 2));
fs.writeFileSync(path.join(root, 'audit/legacy-image-resolver.txt'), fragment);
console.log(JSON.stringify({ games: catalog.length, products: rows.length, fileImages: rows.filter(r => r.image).length }));
