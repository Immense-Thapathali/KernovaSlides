# Visual authoring for AI agents

Designed slide components that an agent can fill with content, for Beamer and Typst.

## Audit

| Area | What existed | Gap |
| --- | --- | --- |
| Project format | `.pos` packs the manifest, slides, `template/` and assets | None. Component files travel with the project. |
| Themes | `template/preamble.tex` (Beamer) and `template/deck.typ` (Typst) | Starter slides do not share a type scale or spacing. |
| Layouts | 11 starters in `backend/src/engines/layouts.ts` | Placeholders to type over, not finished designs. |
| Rendering | `build_slide`, `render_preview`, `get_diagnostics`, `preflight_deck` | Enough for a render, inspect and fix loop. |
| MCP | Create, read, write, edit, checkpoint and export tools | An agent had no list of designs or their content limits. |

So no new engine, format or render tool was added.

## Implemented

Four components: `hero`, `comparison`, `timeline` and `equation`.

- `list_components` returns each one's fields, length limits and an example for the deck's engine.
- `create_slide` accepts `component` and `content`. Content is validated before anything is written.
- The first use adds `template/kernova.tex` or `template/kernova.typ` to the project. It is
  never overwritten, so it can be edited. Existing slides and preambles are not changed.
- Colours follow the deck theme.
- `backend/test/components.test.mjs` builds each component with typical and maximum content
  in real Beamer and Typst, and saves pictures when `KERNOVA_RENDER_DIR` is set. The
  "Render slide components" workflow uploads them as `component-renders`.

## Agent workflow

1. Turn the brief into a narrative: one message per slide.
2. Call `list_components` and pick a design per message. Use `layout` where none fits.
3. Call `create_slide` with `component` and `content`.
4. Call `build_slide`, then `render_preview`, and look at the picture.
5. Fix problems with `edit_file` on the slide source, or shorten the content. A result of
   more than one page means the content overflowed. Rebuild and look again.
6. Show the previews to the user. Keep or remove slides as they decide.

`create_slide` does not make a checkpoint. To undo a composed slide, use `delete_slide`.

## Limits

- The components do not appear in the in-app layout gallery.
- The in-app text panel may not be able to edit composed slides. This is not yet tested.
- Beamer slides use pdfLaTeX, so text such as Greek letters belongs in math fields.
- A custom Typst `deck.typ` must still define `accent`.

## Proposed, not built

- Section divider, chart, diagram, image-led and code components.
- Components in the in-app gallery, and text panel support for them.
