// Run after wp-scripts build. No browser or npm test dependencies required.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { execFileSync } = require('node:child_process');

const assets = path.join(__dirname, '../wc-begateway-payment/assets/js/frontend');
const bundle = fs.readFileSync(path.join(assets, 'blocks.js'), 'utf8');
const manifest = JSON.parse(execFileSync('php', [
	'-r', 'echo json_encode(require $argv[1]);', path.join(assets, 'blocks.asset.php'),
], { encoding: 'utf8' }));
assert.deepEqual(manifest.dependencies, [
	'react', 'wc-blocks-registry', 'wc-settings', 'wp-html-entities', 'wp-i18n',
]);
assert.ok(manifest.version);

for (const settings of [
	{ title: 'Pay &amp; refund', description: 'Card &amp; wallet', supports: ['products', 'refunds'] },
	{},
]) {
	const registrations = [];
	const decodeEntities = (value = '') => value.replaceAll('&amp;', '&');
	const createElement = (type, props) => ({ type, props });
	vm.runInNewContext(bundle, { window: {
		React: { createElement },
		wp: { i18n: { __: (text) => text }, htmlEntities: { decodeEntities } },
		wc: {
			wcBlocksRegistry: { registerPaymentMethod: (method) => registrations.push(method) },
			wcSettings: { getSetting: (key, fallback) => {
				assert.equal(key, 'begateway_data');
				return settings || fallback;
			} },
		},
	} }, { timeout: 1000 });
	assert.equal(registrations.length, 1);
	const method = registrations[0];
	const label = decodeEntities(settings.title) || 'beGateway Payments';
	assert.equal(method.name, 'begateway');
	assert.equal(method.ariaLabel, label);
	assert.equal(method.canMakePayment(), true);
	assert.equal(method.supports.features, settings.supports);
	const PaymentMethodLabel = () => {};
	const renderedLabel = method.label.type({ components: { PaymentMethodLabel } });
	assert.equal(renderedLabel.type, PaymentMethodLabel);
	assert.equal(renderedLabel.props.text, label);
	assert.equal(method.content.type(), decodeEntities(settings.description));
	assert.equal(method.edit.type(), decodeEntities(settings.description));
}
console.log('PASS: checkout bundle registration, labels, content, capabilities and dependency handles');
