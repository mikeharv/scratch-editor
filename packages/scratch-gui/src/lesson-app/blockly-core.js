// Stands in for `blockly/core` in this build (see the alias in webpack.config.js).
// scratch-blocks bundles Blockly and re-exports all of `blockly/core`, so plugins that
// import `blockly/core` get the same instance, and the same registries, as Scratch.
export * from '@scratch/scratch-blocks';
