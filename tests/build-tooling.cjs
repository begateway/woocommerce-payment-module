// Exercise the APIs used by the parents of our security overrides.
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const fromParent = (parent) => createRequire(path.join(
	__dirname, '../wc-begateway-payment/node_modules', parent, 'package.json'
));

const serialize = fromParent('copy-webpack-plugin')('serialize-javascript');
const serialized = serialize({ text: '</script>', pattern: /checkout/gi });
assert.ok(!serialized.includes('</script>'));
const restored = vm.runInNewContext(`(${serialized})`, {}, { timeout: 1000 });
assert.equal(restored.text, '</script>');
assert.equal(restored.pattern.source, 'checkout');
assert.equal(restored.pattern.flags, 'gi');

const markdownRequire = fromParent('markdownlint-cli');
assert.equal(markdownRequire('js-yaml').load('default: true').default, true);
assert.equal(markdownRequire('smol-toml').parse('default = true').default, true);

const katex = fromParent('micromark-extension-math')('katex');
assert.match(katex.renderToString('x^2', { throwOnError: true }), /class="katex"/);

console.log('PASS: overridden serialization, YAML/TOML configuration and math rendering APIs');
