import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { Buffer } from 'node:buffer';
import { RealBuilder } from '../.build/builders/real-builder.js';
import { NodeProjectStore } from '../.build/core/node-project-store.mjs';
import { ProjectService } from '../.build/core/project-service.js';
import { SlideService } from '../.build/core/slide-service.js';
import { COMPONENT_NAMES, componentSource, listComponents } from '../.build/engines/components.js';
import { getEngine } from '../.build/engines/index.js';
import { renderTextPreview } from '../.build/mcp/preview.js';
import { detectToolchain } from '../.build/server/toolchain.js';

const ENGINES = ['beamer', 'typst'];

async function newDeck(t, engine) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'kernova-components-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = path.join(directory, 'deck');
  const store = await NodeProjectStore.open(root, { createIfMissing: true });
  const project = new ProjectService(store);
  await project.create('Components', '', engine);
  return { directory, root, store, project, slides: new SlideService(project, store) };
}

const compose = (slides, title, name, content) =>
  slides.create('text', title, undefined, undefined, undefined, undefined, undefined, { name, content });

test('component text is escaped and content limits are enforced', () => {
  const content = { subtitle: '50% of #1 & "more" {x}\n\\input{secret}' };
  const beamer = componentSource('beamer', 'hero', 'A_B', content);
  assert.match(beamer, /50\\% of \\#1 \\& "more" \\\{x\\\} \\textbackslash\{\}input/);
  assert.match(beamer, /A\\_B/);
  assert.ok(componentSource('typst', 'hero', 'A_B', content).includes(JSON.stringify('50% of #1 & "more" {x} \\input{secret}')));

  const [, comparison] = listComponents('typst');
  const valid = comparison.example;
  for (const [change, message] of [
    [{ leftHeading: 'x'.repeat(31) }, /longer than 30/],
    [{ leftPoints: ['a', 'b', 'c', 'd', 'e'] }, /1 to 4 entries/],
    [{ rightPoints: undefined }, /rightPoints is required/],
    [{ colour: 'red' }, /no field "colour"/],
  ]) {
    assert.throws(() => componentSource('typst', 'comparison', 'Title', { ...valid, ...change }), message);
  }
  assert.throws(() => componentSource('typst', 'comparison', 'x'.repeat(51), valid), /title is longer/);
  const equation = listComponents('beamer')[3].example;
  assert.throws(
    () => componentSource('beamer', 'equation', 'Title', { ...equation, equation: 'x $ \\input{a}' }),
    /must not contain/,
  );
  for (const math of ['\\input{a}', 'x}{y', '\\end{frame}']) {
    assert.throws(() => componentSource('beamer', 'equation', 'Title', { ...equation, equation: math }), { code: 'INVALID_SLIDE' });
  }
});

test('composing adds the editable kit once and writes nothing when content is invalid', async (t) => {
  for (const engine of ENGINES) {
    const { root, slides, project } = await newDeck(t, engine);
    await assert.rejects(compose(slides, 'Bad', 'hero', { nope: 1 }), { code: 'INVALID_SLIDE' });
    assert.deepEqual((await project.readManifest()).slides, []);
    const kit = path.join(root, `template/kernova.${engine === 'typst' ? 'typ' : 'tex'}`);
    await assert.rejects(readFile(kit), { code: 'ENOENT' });

    await compose(slides, 'One', 'hero', {});
    await writeFile(kit, 'customised');
    await compose(slides, 'Two', 'hero', {});
    assert.equal(await readFile(kit, 'utf8'), 'customised');
  }
});

// The longest content each component accepts, in ordinary words.
function longest(field) {
  if (field.type === 'text') return 'Measured evidence '.repeat(20).slice(0, field.maxLength).trim();
  if (field.type === 'list') return Array.from({ length: field.maxItems }, () => longest({ ...field, type: 'text' }));
  return Array.from({ length: field.maxItems }, () => Object.fromEntries(
    Object.entries(field.item).map(([key, item]) => [key, item.type === 'math' ? 'x_n' : longest(item)]),
  ));
}

test('real Beamer and Typst render every component, typical and full, on one page', { timeout: 600_000 }, async (t) => {
  const tools = await detectToolchain();
  if (tools.latex.state !== 'ready' || tools.typst.state !== 'ready') {
    if (process.env.SLIDEFORGE_REQUIRE_TOOLCHAIN === '1') assert.fail(JSON.stringify(tools));
    t.skip('The managed Beamer and Typst compilers are not installed and ready.');
    return;
  }
  const renders = process.env.KERNOVA_RENDER_DIR;
  if (renders) await mkdir(renders, { recursive: true });
  const problems = [];
  for (const engine of ENGINES) {
    const { directory, store, project, slides } = await newDeck(t, engine);
    const unused = path.join(directory, 'unused');
    const builder = new RealBuilder(store, {
      latex: tools.latex.path,
      latexCompilers: { pdflatex: tools.latex.path },
      typst: tools.typst.path,
      python: unused,
      manim: unused,
      ffmpeg: unused,
    });
    for (const { name, fields, example, maxTitleLength } of listComponents(engine)) {
      assert.ok(COMPONENT_NAMES.includes(name));
      const full = Object.fromEntries(Object.entries(fields).map(([key, field]) =>
        [key, field.type === 'math' ? example[key] : longest(field)]));
      for (const [variant, title, content] of [
        ['typical', `${name[0].toUpperCase()}${name.slice(1)} example`, example],
        ['full', longest({ type: 'text', maxLength: maxTitleLength }), full],
      ]) {
        const label = `${engine}-${name}-${variant}`;
        const { id } = await compose(slides, title, name, content);
        const logs = [];
        const context = { signal: t.signal, log: (_stream, line) => logs.push(line), setProgress() {} };
        const slide = await project.readSlide(id);
        let result;
        try {
          result = await builder.buildText(slide, 'test-hash', context, getEngine(engine));
        } catch (error) {
          problems.push(`${label}: ${error.message}\n${logs.slice(-30).join('\n')}`);
          continue;
        }
        const overfull = logs.filter((line) => /Overfull \\[hv]box/i.test(line));
        if (overfull.length) problems.push(`${label}: ${overfull.join('; ')}`);
        if (result.pageCount !== 1) problems.push(`${label}: ${result.pageCount} pages`);
        if (renders) {
          const pdf = await store.readBinary(`slides/${id}/build/slide.pdf`);
          const frame = await renderTextPreview(pdf, 1);
          await writeFile(path.join(renders, `${label}.png`), Buffer.from(frame.data, 'base64'));
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});
