# Lesson authoring prototype

A prototype host for the [Blockly lesson authoring tools](https://github.com/RaspberryPiFoundation/blockly/tree/lesson-authoring/packages/plugins/lesson-authoring),
built on the Scratch editor. It is not a Scratch product and is not affiliated with the Scratch Foundation.

## What it adds to the editor

- `containers/blocks.jsx` and `components/gui/gui.jsx`: `onWorkspaceInit` and `onWorkspaceLoaded`
  props, so a host can reach the blocks workspace.
- `webpack.config.js`: the `lesson.html` page, and aliases so the plugin shares scratch-blocks' copy of Blockly.
- This folder: the app itself.

## Run it locally

From the repository root:

```bash
npm ci
for pkg in scratch-blocks task-herder scratch-storage scratch-svg-renderer scratch-paint scratch-render scratch-vm; do
  npm run build --workspace "packages/$pkg"
done
npm --workspace @scratch/scratch-gui start
```

Then open http://localhost:8601/lesson.html.

## The plugin

`vendor/plugin-lesson-authoring` is a built copy of `@blockly/plugin-lesson-authoring`. To refresh it, build
the plugin in a Blockly checkout and copy `dist/index.js` and `dist/index.js.LICENSE.txt` here.

To develop against a Blockly checkout directly, set `LESSON_AUTHORING_PLUGIN_PATH` to its
`packages/plugins/lesson-authoring` before starting the dev server.

## Deploy

`.github/workflows/lesson-authoring-pages.yml` builds the app on every push to `lesson-authoring` and
publishes it to the `gh-pages` branch, served by GitHub Pages.
