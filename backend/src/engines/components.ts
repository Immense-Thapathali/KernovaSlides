// Visual components: designed slides with a fixed content shape and length limits,
// so that generated content fits the slide. Kept free of platform dependencies.
import { ProjectError } from '../core/errors.js';
import { escapeLatex, oneLine } from './layouts.js';

type Engine = 'beamer' | 'typst';

export interface ComponentField {
  type: 'text' | 'math' | 'list' | 'items';
  description: string;
  required?: boolean;
  /** Characters, per entry for lists. */
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
  /** The fields of each entry of an `items` field. */
  item?: Record<string, ComponentField>;
}

export interface ComponentSpec {
  useFor: string;
  maxTitleLength: number;
  fields: Record<string, ComponentField>;
  example: Record<Engine, Record<string, unknown>>;
}

const text = (description: string, maxLength: number, required = false): ComponentField =>
  ({ type: 'text', description, maxLength, required });
const points = (description: string): ComponentField =>
  ({ type: 'list', description, required: true, maxLength: 60, minItems: 1, maxItems: 4 });
const math = (description: string, maxLength: number): ComponentField =>
  ({ type: 'math', description, maxLength, required: true });

const comparisonExample = {
  leftHeading: 'Beamer',
  leftPoints: ['Mature LaTeX packages', 'Familiar to journals'],
  rightHeading: 'Typst',
  rightPoints: ['Fast compilation', 'Readable error messages'],
  takeaway: 'Pick the one your collaborators already read.',
};
const timelineExample = {
  steps: [
    { label: 'Observe', detail: 'Collect the raw measurements' },
    { label: 'Model', detail: 'Fit the simplest law that works' },
    { label: 'Test', detail: 'Predict something new and check it' },
  ],
};

export const COMPONENTS = {
  hero: {
    useFor: 'The opening slide, or a strong chapter opener.',
    maxTitleLength: 60,
    fields: {
      kicker: text('Short label above the title, such as the course or venue.', 40),
      subtitle: text('One sentence under the title.', 90),
      byline: text('Author, place or date.', 60),
    },
    example: {
      beamer: { kicker: 'Physics 101', subtitle: 'Four laws, one field theory.', byline: 'A. Lecturer' },
      typst: { kicker: 'Physics 101', subtitle: 'Four laws, one field theory.', byline: 'A. Lecturer' },
    },
  },
  comparison: {
    useFor: 'Two options, before and after, or for and against.',
    maxTitleLength: 50,
    fields: {
      leftHeading: text('Name of the first side.', 30, true),
      leftPoints: points('Points for the first side.'),
      rightHeading: text('Name of the second side.', 30, true),
      rightPoints: points('Points for the second side.'),
      takeaway: text('The conclusion, shown under both sides.', 80),
    },
    example: { beamer: comparisonExample, typst: comparisonExample },
  },
  timeline: {
    useFor: 'A process, method or history of three to five ordered steps.',
    maxTitleLength: 50,
    fields: {
      steps: {
        type: 'items',
        description: 'Steps from left to right.',
        required: true,
        minItems: 3,
        maxItems: 5,
        item: {
          label: text('Name of the step.', 14, true),
          detail: text('What happens in it.', 45, true),
        },
      },
    },
    example: { beamer: timelineExample, typst: timelineExample },
  },
  equation: {
    useFor: 'One central equation with its symbols explained.',
    maxTitleLength: 50,
    fields: {
      equation: math('The equation in the deck engine\'s math syntax, without dollar signs.', 100),
      terms: {
        type: 'items',
        description: 'Symbols of the equation and what they mean.',
        required: true,
        minItems: 1,
        maxItems: 4,
        item: {
          symbol: math('A symbol in the engine\'s math syntax.', 30),
          meaning: text('What the symbol stands for.', 50, true),
        },
      },
      takeaway: text('Why the equation matters.', 80),
    },
    example: {
      beamer: {
        equation: '\\nabla \\cdot \\mathbf{E} = \\frac{\\rho}{\\varepsilon_0}',
        terms: [
          { symbol: '\\mathbf{E}', meaning: 'Electric field' },
          { symbol: '\\rho', meaning: 'Charge density' },
        ],
        takeaway: 'Charge is the source of the electric field.',
      },
      typst: {
        equation: 'nabla dot bold(E) = rho / epsilon_0',
        terms: [
          { symbol: 'bold(E)', meaning: 'Electric field' },
          { symbol: 'rho', meaning: 'Charge density' },
        ],
        takeaway: 'Charge is the source of the electric field.',
      },
    },
  },
} satisfies Record<string, ComponentSpec>;

export type ComponentName = keyof typeof COMPONENTS;
export const COMPONENT_NAMES = Object.keys(COMPONENTS) as [ComponentName, ...ComponentName[]];

export function listComponents(engine: Engine) {
  return COMPONENT_NAMES.map((name) => {
    const { example, ...spec } = COMPONENTS[name];
    return { name, ...spec, example: example[engine] };
  });
}

const fail = (message: string): never => {
  throw new ProjectError('INVALID_SLIDE', message);
};

type Values = Record<string, unknown>;

function checkObject(value: unknown, fields: Record<string, ComponentField>, where: string): Values {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return fail(`${where} must be an object.`);
  }
  const input = value as Values;
  const unknown = Object.keys(input).find((key) => !Object.hasOwn(fields, key));
  if (unknown !== undefined) fail(`${where} has no field "${unknown}". Fields: ${Object.keys(fields).join(', ')}.`);
  const output: Values = {};
  for (const [key, field] of Object.entries(fields)) {
    const name = `${where}.${key}`;
    const given = input[key];
    if (given === undefined) {
      if (field.required) fail(`${name} is required.`);
    } else if (field.type === 'text' || field.type === 'math') {
      output[key] = checkString(given, field, name);
    } else {
      if (!Array.isArray(given) || given.length < field.minItems! || given.length > field.maxItems!) {
        fail(`${name} needs ${field.minItems} to ${field.maxItems} entries.`);
      }
      output[key] = (given as unknown[]).map((entry, index) =>
        field.type === 'list'
          ? checkString(entry, field, `${name}[${index}]`)
          : checkObject(entry, field.item!, `${name}[${index}]`));
    }
  }
  return output;
}

function checkString(value: unknown, field: ComponentField, name: string): string {
  if (typeof value !== 'string') return fail(`${name} must be text.`);
  const clean = oneLine(value);
  if (!clean) fail(`${name} must not be empty.`);
  if (Array.from(clean).length > field.maxLength!) {
    fail(`${name} is longer than ${field.maxLength} characters and would not fit. Shorten it or split the slide.`);
  }
  // These would leave math mode, comment out the rest of the line or run code.
  if (field.type === 'math') {
    if (/[$%#]/.test(clean)) fail(`${name} must not contain $, % or #.`);
    if (/\\(?:input|include|write|openin|openout|read|catcode|csname|def|end)(?![a-zA-Z])/.test(clean)) {
      fail(`${name} may only contain math.`);
    }
    if (!balanced(clean)) fail(`${name} has unbalanced braces.`);
  }
  return clean;
}

function balanced(math: string) {
  let depth = 0;
  for (const brace of math.replace(/\\./g, '').match(/[{}]/g) ?? []) {
    depth += brace === '{' ? 1 : -1;
    if (depth < 0) return false;
  }
  return depth === 0;
}

const typstString = (value: unknown) => JSON.stringify(value);
const typstArray = (entries: string[]) => `(${entries.join(', ')},)`;

interface Step { label: string; detail: string }
interface Term { symbol: string; meaning: string }

function typstBody(name: ComponentName, title: string, values: Values): string {
  const optional = (...keys: string[]) =>
    keys.filter((key) => values[key] !== undefined)
      .map((key) => `, ${key}: ${typstString(values[key])}`).join('');
  const heading = `== #text(${typstString(title)})\n\n`;
  switch (name) {
    case 'hero':
      return `#kv-hero(${typstString(title)}${optional('kicker', 'subtitle', 'byline')})\n`;
    case 'comparison': {
      const side = (key: 'left' | 'right') =>
        `(${typstString(values[`${key}Heading`])}, ${typstArray((values[`${key}Points`] as string[]).map(typstString))})`;
      return `${heading}#kv-comparison(\n  ${side('left')},\n  ${side('right')}${optional('takeaway')},\n)\n`;
    }
    case 'timeline': {
      const steps = (values.steps as Step[])
        .map((step) => `  (${typstString(step.label)}, ${typstString(step.detail)}),`);
      return `${heading}#kv-timeline(\n${steps.join('\n')}\n)\n`;
    }
    case 'equation': {
      const terms = (values.terms as Term[])
        .map((term) => `    ($${term.symbol}$, ${typstString(term.meaning)}),`);
      return `${heading}#kv-equation(\n  $ ${values.equation as string} $,\n  (\n${terms.join('\n')}\n  )${optional('takeaway')},\n)\n`;
    }
  }
}

function beamerBody(name: ComponentName, title: string, values: Values): string {
  const value = (key: string) => escapeLatex((values[key] as string | undefined) ?? '');
  const heading = escapeLatex(title);
  const takeaway = values.takeaway === undefined ? '' : `\n  \\kvtakeaway{${value('takeaway')}}`;
  let body: string;
  switch (name) {
    case 'hero':
      body = `  \\kvhero{${value('kicker')}}{${heading}}{${value('subtitle')}}{${value('byline')}}`;
      break;
    case 'comparison': {
      const side = (key: 'left' | 'right') => [
        `  {${value(`${key}Heading`)}}{%`,
        '    \\begin{itemize}',
        ...(values[`${key}Points`] as string[]).map((point) => `      \\item{} ${escapeLatex(point)}`),
        '    \\end{itemize}}',
      ].join('\n');
      body = `  \\kvcomparison\n${side('left')}\n${side('right')}${takeaway}`;
      break;
    }
    case 'timeline': {
      const steps = values.steps as Step[];
      const width = (0.96 / steps.length).toFixed(3);
      body = steps.map((step, index) =>
        `  \\kvstep{${width}}{${index + 1}}{${escapeLatex(step.label)}}{${escapeLatex(step.detail)}}`,
      ).join('\\hfill\n');
      break;
    }
    case 'equation': {
      const terms = (values.terms as Term[])
        .map((term) => `    \\kvterm{${term.symbol}}{${escapeLatex(term.meaning)}}`);
      body = [
        `  \\kvequation{${values.equation as string}}`,
        '  {\\centering\\begin{tabular}{@{}r@{\\quad}l@{}}',
        ...terms,
        `  \\end{tabular}\\par}${takeaway}`,
      ].join('\n');
      break;
    }
  }
  const frame = name === 'hero' ? ['\\begin{frame}[plain]'] : ['\\begin{frame}', `\\frametitle{${heading}}`];
  return ['\\input{template/kernova.tex}', ...frame, body, '\\end{frame}', ''].join('\n');
}

/** Validates the content and returns the slide source that uses the component. */
export function componentSource(engine: Engine, name: string, title: string, content: unknown): string {
  if (!Object.hasOwn(COMPONENTS, name)) {
    fail(`Unknown component "${name}". Components: ${COMPONENT_NAMES.join(', ')}.`);
  }
  const component = name as ComponentName;
  const spec: ComponentSpec = COMPONENTS[component];
  const cleanTitle = oneLine(title);
  if (Array.from(cleanTitle).length > spec.maxTitleLength) {
    fail(`The ${component} title is longer than ${spec.maxTitleLength} characters.`);
  }
  const values = checkObject(content, spec.fields, 'content');
  return engine === 'typst'
    ? `#import "/template/kernova.typ": *\n\n${typstBody(component, cleanTitle, values)}`
    : beamerBody(component, cleanTitle, values);
}

// The component definitions are ordinary project files: they travel inside .pos,
// can be edited, and are never overwritten once present.
const TYPST_KIT = `// Kernova Slides visual components. Colours follow the deck template's accent.
#import "/template/deck.typ": accent

#let ink = rgb("#1b2430")
#let muted = rgb("#5b6472")
#let tint = accent.lighten(90%)

#let kv-hero(title, kicker: none, subtitle: none, byline: none) = align(left + horizon, {
  if kicker != none {
    block(text(size: 0.7em, weight: "bold", fill: accent, tracking: 0.12em, upper(kicker)))
  }
  block(text(size: 2em, weight: "bold", fill: ink, title))
  block(line(length: 4em, stroke: 4pt + accent))
  if subtitle != none { block(text(size: 1.05em, fill: muted, subtitle)) }
  if byline != none { block(above: 1.6em, text(size: 0.75em, fill: muted, byline)) }
})

#let kv-takeaway(body) = block(
  width: 100%,
  inset: (left: 0.6em, y: 0.2em),
  stroke: (left: 4pt + accent),
  text(size: 0.85em, fill: ink, body),
)

#let kv-comparison(left, right, takeaway: none) = {
  let side((heading, points)) = {
    block(text(weight: "bold", fill: accent, heading))
    set text(size: 0.85em)
    list(..points)
  }
  grid(
    columns: (1fr, 1fr),
    column-gutter: 0.8em,
    inset: 0.7em,
    fill: tint,
    side(left),
    side(right),
  )
  if takeaway != none { v(0.4em); kv-takeaway(takeaway) }
}

#let kv-timeline(..steps) = {
  let steps = steps.pos()
  v(1fr)
  grid(
    columns: (1fr,) * steps.len(),
    column-gutter: 0.5em,
    row-gutter: 0.6em,
    align: center,
    ..steps.enumerate().map(((index, _)) => circle(
      radius: 0.8em,
      fill: accent,
      align(center + horizon, text(fill: white, weight: "bold", str(index + 1))),
    )),
    ..steps.map(((label, _)) => text(size: 0.85em, weight: "bold", fill: ink, label)),
    ..steps.map(((_, detail)) => text(size: 0.75em, fill: muted, detail)),
  )
  v(1fr)
}

#let kv-equation(equation, terms, takeaway: none) = {
  block(width: 100%, inset: 0.7em, radius: 8pt, fill: tint, align(center, text(size: 1.4em, equation)))
  align(center, block(text(size: 0.85em, grid(
    columns: 2,
    column-gutter: 1em,
    row-gutter: 0.6em,
    align: (right, left),
    ..terms.map(((symbol, meaning)) => (symbol, text(fill: muted, meaning))).flatten(),
  ))))
  if takeaway != none { v(0.3em); kv-takeaway(takeaway) }
}
`;

const BEAMER_KIT = String.raw`% Kernova Slides visual components. Colours follow the Beamer theme's structure colour.
\providecommand{\kvhero}[4]{%
  \if\relax\detokenize{#1}\relax\else{\small\bfseries\color{structure.fg}\MakeUppercase{#1}\par\medskip}\fi
  {\Huge\bfseries #2\par}\medskip
  {\color{structure.fg}\rule{4em}{3pt}\par}\medskip
  \if\relax\detokenize{#3}\relax\else{\large\color{fg!70}#3\par}\fi
  \if\relax\detokenize{#4}\relax\else{\bigskip\footnotesize\color{fg!70}#4\par}\fi
}
\providecommand{\kvpanelbody}[2]{%
  {\bfseries\color{structure.fg}#1\par}\smallskip\small #2}
% Both panels take the height of the taller one, so long points stay inside.
\ifdefined\kvmeasure\else\newsavebox{\kvmeasure}\newlength{\kvpanelheight}\fi
\providecommand{\kvfit}[1]{%
  \sbox{\kvmeasure}{\begin{minipage}{0.45\textwidth}#1\end{minipage}}%
  \ifdim\dimexpr\ht\kvmeasure+\dp\kvmeasure\relax>\kvpanelheight
    \setlength{\kvpanelheight}{\dimexpr\ht\kvmeasure+\dp\kvmeasure\relax}%
  \fi
}
\providecommand{\kvpanel}[2]{%
  \colorbox{structure.fg!10}{\parbox[t][\dimexpr\kvpanelheight+1em\relax][t]{0.45\textwidth}{\kvpanelbody{#1}{#2}}}%
}
\providecommand{\kvcomparison}[4]{%
  \setlength{\kvpanelheight}{0pt}\kvfit{\kvpanelbody{#1}{#2}}\kvfit{\kvpanelbody{#3}{#4}}%
  \noindent\kvpanel{#1}{#2}\hfill\kvpanel{#3}{#4}\par
}
\providecommand{\kvtakeaway}[1]{%
  \par\medskip{\color{structure.fg}\rule[-0.35em]{3pt}{1.3em}}\hspace{0.6em}{\small #1}\par
}
\providecommand{\kvstep}[4]{%
  \begin{minipage}[t]{#1\textwidth}\centering
    {\setlength{\fboxsep}{6pt}\colorbox{structure.fg}{\color{white}\bfseries #2}\par}\medskip
    {\small\bfseries #3\par}\smallskip
    {\footnotesize\color{fg!70}#4\par}
  \end{minipage}%
}
\providecommand{\kvequation}[1]{%
  \begin{center}\colorbox{structure.fg!10}{\parbox{0.94\textwidth}{\centering\Large$\displaystyle #1$}}\end{center}%
}
\providecommand{\kvterm}[2]{$#1$ & {\color{fg!70}#2}\\}
`;

export const componentKit: Record<Engine, { path: string; contents: string }> = {
  typst: { path: 'template/kernova.typ', contents: TYPST_KIT },
  beamer: { path: 'template/kernova.tex', contents: BEAMER_KIT },
};
