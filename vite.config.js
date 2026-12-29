const path = require('node:path');

// Monaco 0.56 embeds a copy in its ESM tree. Updating the npm dependency
// alone leaves the embedded source in the browser bundle.
const sanitizer = path.join(path.dirname(require.resolve('dompurify')), 'purify.es.mjs');
module.exports = {
  resolve: { alias: { './dompurify/dompurify.js': sanitizer } },
  optimizeDeps: { exclude: ['monaco-editor', 'monaco-editor-vue3'] },
  plugins: [{
    name: 'check-editor-sanitizer',
    apply: 'build',
    generateBundle(_, bundle) {
      const modules = Object.values(bundle).flatMap(file => Object.keys(file.modules || {}));
      if (modules.some(id => id.endsWith('/dompurify/dompurify.js')) || !modules.includes(sanitizer)) {
        this.error('Expected the application DOMPurify module in the editor bundle');
      }
    }
  }]
};
