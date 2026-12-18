'use strict';

importScripts('world-terrain.js', 'world-hydrology.js', 'name-styles.js', 'world-model.js');

self.onmessage = function ({ data }) {
  const { key, task, input } = data;
  try {
    self.postMessage({ key, result: self.CartographerWorld.runOperation(task, input) });
  } catch (error) {
    self.postMessage({ key, error: error.message });
  }
};
