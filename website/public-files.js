// Keep local preview and the published site on the same explicit file list.
export const files = new Map([
  'index.html', 'index_CN.html', 'css/style.css', 'js/main.js', 'js/locales.js',
  'js/arcade.js', 'art/horizon.webp', 'art/mark.svg',
  'art/neon.webp', 'art/grove.webp',
].map(name => [name, name]));

for (const id of [0, 1, 2, 3, 5, 6, 7, 10]) {
  files.set(`art/cover-${id}.webp`, `../web/src/art/cover-${id}.webp`);
}
for (const name of ['engine', 'platformer', 'racing', 'adventure', 'shooter', 'puzzle', 'snake', 'rhythm', 'maze']) {
  files.set(`games/${name}.js`, `../web/src/gameplay/${name}.js`);
}
