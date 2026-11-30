// Requires externally installed Playwright and a disposable loopback WP/Woo site.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { chromium, firefox, webkit } = require('playwright');

assert.equal(process.env.BEGATEWAY_RUN_BLOCKS_TESTS, '1', 'Explicit opt-in required');
const config = JSON.parse(fs.readFileSync(process.env.BEGATEWAY_BLOCKS_CONFIG));
assert.equal(new URL(config.base_url).hostname, '127.0.0.1', 'Loopback test site only');
assert.ok(Number.isInteger(config.product_id) && config.product_id > 0);
assert.ok(Number.isInteger(config.checkout_page_id) && config.checkout_page_id > 0);
assert.match(config.bundle_sha256, /^[a-f0-9]{64}$/);
const output = process.env.BEGATEWAY_BLOCKS_OUTPUT || '/tmp/begateway-blocks-browser';
fs.mkdirSync(output, { recursive: true });

const scenarios = [
	['chromium-desktop', chromium, { viewport: { width: 1440, height: 1100 } }],
	['firefox-desktop', firefox, { viewport: { width: 1440, height: 1100 } }],
	['webkit-desktop', webkit, { viewport: { width: 1440, height: 1100 } }],
	['chromium-mobile', chromium, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
	['webkit-mobile', webkit, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
];

(async () => {
	const results = [];
	for (const [name, engine, options] of scenarios) {
		const browser = await engine.launch({ headless: true });
		const result = { name, browserVersion: browser.version(), consoleErrors: [], pageErrors: [], warnings: [], failedRequests: [], failedScripts: [], bundles: [] };
		const pending = [];
		try {
			const context = await browser.newContext(options);
			await context.addCookies([{ name: 'begateway_blocks_smoke', value: '1', url: config.base_url }]);
			const page = await context.newPage();
			page.on('console', (message) => {
				if (message.type() === 'error') result.consoleErrors.push(message.text());
				if (message.type() === 'warning') result.warnings.push(message.text());
			});
			page.on('pageerror', (error) => result.pageErrors.push(error.message));
			page.on('requestfailed', (request) => result.failedRequests.push({ url: request.url(), type: request.resourceType(), error: request.failure()?.errorText }));
			page.on('response', (response) => {
				if (response.request().resourceType() === 'script' && response.status() >= 400) result.failedScripts.push({ url: response.url(), status: response.status() });
				if (new URL(response.url()).pathname.endsWith('/wc-begateway-payment/assets/js/frontend/blocks.js')) {
					pending.push(response.body().then((body) => result.bundles.push({ status: response.status(), sha256: crypto.createHash('sha256').update(body).digest('hex') })));
				}
			});
			await page.goto(`${config.base_url}?add-to-cart=${config.product_id}&quantity=1`, { waitUntil: 'networkidle', timeout: 60000 });
			await page.goto(`${config.base_url}?page_id=${config.checkout_page_id}`, { waitUntil: 'networkidle', timeout: 60000 });
			const method = page.locator('input[type="radio"][value="begateway"]');
			await method.waitFor({ state: 'attached' });
			assert.equal(await method.isChecked(), true, 'BeGateway selected in actual checkout');
			await page.getByText('Credit or debit card', { exact: true }).waitFor({ state: 'visible' });
			await page.getByText('Visa, Mastercard', { exact: true }).waitFor({ state: 'visible' });
			await page.locator('#email').fill(`blocks-js-smoke-${name}@example.test`);
			await page.locator('#billing-country').selectOption('US');
			await page.locator('#billing-first_name').fill('Blocks');
			await page.locator('#billing-last_name').fill('Smoke');
			await page.locator('#billing-address_1').fill('123 Test Street');
			await page.locator('#billing-city').fill('Mountain View');
			await page.locator('#billing-state').selectOption('CA');
			await page.locator('#billing-postcode').fill('94043');
			await page.locator('#billing-postcode').blur();
			const notes = page.getByRole('checkbox', { name: 'Add a note to your order' });
			await notes.check();
			await page.locator('textarea').fill('Disposable local Blocks browser test; no card charge.');
			await notes.uncheck();
			await page.waitForLoadState('networkidle');
			assert.equal(await method.isChecked(), true, 'Payment method survives React form updates');
			assert.equal(await page.getByRole('button', { name: 'Place Order', exact: true }).isEnabled(), true);
			for (const notice of await page.locator('.wc-block-components-notice-banner.is-error, .woocommerce-error').all()) {
				assert.equal(await notice.isVisible(), false, 'No visible checkout error notice');
			}
			await page.screenshot({ path: path.join(output, `${name}.png`), fullPage: true });
			await Promise.all(pending);
			assert.ok(result.bundles.length > 0, 'Actual plugin bundle requested');
			for (const bundle of result.bundles) {
				assert.equal(bundle.status, 200);
				assert.equal(bundle.sha256, config.bundle_sha256, 'Browser loaded the exact rebuilt bundle');
			}
			if (name === 'chromium-desktop' && process.env.BEGATEWAY_BLOCKS_SUBMIT === '1') {
				assert.equal(config.gateway_mode, 'test');
				assert.equal(config.gateway_shop, '361', 'Public demo shop only');
				const responsePromise = page.waitForResponse((r) => r.request().method() === 'POST' && /\/wc\/store\/v1\/checkout/.test(decodeURIComponent(r.url())), { timeout: 90000 });
				await page.getByRole('button', { name: 'Place Order', exact: true }).click();
				const response = await responsePromise;
				assert.equal(response.ok(), true, 'Real Store API checkout succeeds');
				const checkout = await response.json();
				assert.equal(checkout.payment_method, 'begateway');
				assert.equal(checkout.payment_result.payment_status, 'success');
				result.orderId = checkout.order_id;
				await page.waitForURL((url) => url.searchParams.has('order-pay') || url.pathname.includes('/order-pay/'), { timeout: 90000 });
				await page.getByRole('link', { name: /Make payment/ }).waitFor({ state: 'visible', timeout: 60000 });
				await page.waitForLoadState('networkidle');
				result.receiptReached = true;
				result.widgetFrames = page.frames().filter((f) => /^https:\/\/checkout\.begateway\.com\//.test(f.url())).length;
				assert.ok(result.widgetFrames > 0, 'Sandbox payment widget loaded');
				await page.screenshot({ path: path.join(output, 'sandbox-widget.png'), fullPage: true });
			}
			assert.deepEqual(result.pageErrors, [], 'No uncaught JavaScript errors');
			assert.deepEqual(result.consoleErrors, [], 'No browser console errors');
			assert.deepEqual(result.failedScripts, [], 'No HTTP script failures');
			assert.deepEqual(result.failedRequests.filter((r) => r.type === 'script'), [], 'No failed JavaScript requests');
			result.passed = true;
			console.log(`PASS: ${name}: BeGateway rendered, selected, interactive; exact bundle; no JS/console errors`);
		} catch (error) {
			result.passed = false;
			result.failure = error.stack;
			console.error(`FAIL: ${name}: ${error.message}`);
		} finally {
			await browser.close();
			results.push(result);
			fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(results, null, 2));
		}
	}
	assert.ok(results.every((result) => result.passed), 'All browser scenarios must pass');
	console.log(`PASS: ${results.length} real-browser Blocks checkout scenarios`);
})().catch((error) => { console.error(error); process.exitCode = 1; });
