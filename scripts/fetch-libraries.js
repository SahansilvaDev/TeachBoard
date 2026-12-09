/* Developer tool (not shipped in the installer's code path): downloads the chosen free
 * Excalidraw libraries (MIT licence, https://github.com/excalidraw/excalidraw-libraries)
 * into src/libraries/ and writes index.json + CREDITS.md.
 *
 *   node scripts/fetch-libraries.js
 */
const fs = require('fs');
const path = require('path');

const REPO = 'https://raw.githubusercontent.com/excalidraw/excalidraw-libraries/main';
const OUT = path.join(__dirname, '..', 'src', 'libraries');

// [source path in the repo, group shown in the Library panel]
const WANTED = [
  ['youritjang/software-architecture.excalidrawlib', 'Software & architecture'],
  ['rohanp/system-design.excalidrawlib', 'Software & architecture'],
  ['niknm/systemdesignicons.excalidrawlib', 'Software & architecture'],
  ['dmitry-burnyshev/c4-architecture.excalidrawlib', 'Software & architecture'],
  ['BjoernKW/UML-ER-library.excalidrawlib', 'Software & architecture'],
  ['jordangeurtsen/uml-component-diagram.excalidrawlib', 'Software & architecture'],
  ['coexist/mq.excalidrawlib', 'Software & architecture'],
  ['kvchitrapu/data-sources.excalidrawlib', 'Software & architecture'],
  ['intradeus/algorithms-and-data-structures-arrays-matrices-trees.excalidrawlib', 'Software & architecture'],
  ['marwinburesch/github-icons.excalidrawlib', 'Software & architecture'],
  ['cloud/cloud.excalidrawlib', 'Cloud & DevOps'],
  ['lowess/kubernetes-icons-set.excalidrawlib', 'Cloud & DevOps'],
  ['dwelle/network-topology-icons.excalidrawlib', 'Cloud & DevOps'],
  ['husainkhambaty/aws-simple-icons.excalidrawlib', 'Cloud & DevOps'],
  ['drwnio/drwnio.excalidrawlib', 'Cloud & DevOps'],
  ['markopolo123/dev_ops.excalidrawlib', 'Cloud & DevOps'],
  ['yuelfei/deep-learning.excalidrawlib', 'AI & data'],
  ['farisology/data-science.excalidrawlib', 'AI & data'],
  ['chuqbach/data-platform.excalidrawlib', 'AI & data'],
];

const MAX_BYTES = 6 * 1024 * 1024; // skip anything very large (embedded images)

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const meta = await (await fetch(`${REPO}/libraries.json`)).json();
  const index = [];
  for (const [source, group] of WANTED) {
    const info = meta.find((m) => m.source === source);
    if (!info) { console.warn('not in libraries.json:', source); continue; }
    const res = await fetch(`${REPO}/libraries/${source}`);
    if (!res.ok) { console.warn('download failed', res.status, source); continue; }
    const text = await res.text();
    if (text.length > MAX_BYTES) { console.warn('too large, skipped:', source, text.length); continue; }
    let json;
    try { json = JSON.parse(text); } catch { console.warn('not JSON:', source); continue; }
    const items = json.libraryItems || json.library || [];
    const file = source.replace(/\//g, '__');
    fs.writeFileSync(path.join(OUT, file), JSON.stringify(json));
    index.push({
      file, name: info.name, group, description: info.description || '',
      authors: (info.authors || []).map((a) => ({ name: a.name, url: a.url })),
      itemNames: info.itemNames || null,
      sourceUrl: `https://github.com/excalidraw/excalidraw-libraries/blob/main/libraries/${source}`,
    });
    console.log(`${String(items.length).padStart(4)} items  ${(text.length / 1024).toFixed(0).padStart(5)} KB  ${info.name}`);
  }
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index, null, 2));

  const credits = [
    '# Library credits',
    '',
    'The icon libraries in this folder come from the Excalidraw libraries collection',
    '(https://github.com/excalidraw/excalidraw-libraries), published under the MIT licence.',
    'Product logos inside some libraries are trademarks of their owners.',
    '',
    ...index.map((l) => `- **${l.name}** by ${l.authors.map((a) => a.name).join(', ') || 'unknown'} (${l.sourceUrl})`),
    '',
    '## MIT License',
    '',
    'Copyright (c) 2020 Excalidraw',
    '',
    'Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:',
    '',
    'The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.',
    '',
    'THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.',
    '',
  ];
  fs.writeFileSync(path.join(OUT, 'CREDITS.md'), credits.join('\n'));
  console.log(`\n${index.length} libraries saved to ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
