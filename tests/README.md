# Refund verification

## Release packaging regression checks

Run `python3 tests/release-packaging.py` from the repository root. This requires
Bash, Python 3, rsync and zip; it does not contact GitHub or WordPress.org.
There is no Makefile or ZIP artifact in the project. Local staging via
`bash bin/prepare-plugin.sh` creates only the filtered SVN/plugin directory.

The tests build disposable fixtures with root/nested agent files, test suites,
node_modules and future vendor test directories. They execute the actual ZIP
commands extracted from the GitHub release workflow, using a temporary
RUNNER_TEMP outside the fixture checkout. The runner ZIP and unfiltered SVN-copy
dry run must preserve identical allowed files, including autoloading, compiled
frontend assets and locale catalogs. Tests also cover stale files/archives,
future ignore rules, required runtime files, safe links and workflow wiring.

All six tests pass. Both workflows share tests and staging; only the release
workflow builds its artifact, outside the project directory. The actual staged
payload still preserves all 80 previously verified runtime files byte-for-byte.
Historical ZIP-install/sandbox reports below remain records of those tests, not
instructions to keep or generate a ZIP in the repository. No release/SVN
publication was performed during this verification.

> **Later verification (2026-11-28):** successful and declined payments now have
> verified, direct public-tunnel gateway callbacks and corresponding order-status
> transitions. See [the public-tunnel results](#public-tunnel-sandbox-payments-2026-11-28).
> Earlier relay-only webhook limitations below describe the October tests.

Run only on a disposable local WordPress installation with WooCommerce and the
BeGateway plugin activated. No new Composer/npm dependencies are required.

```sh
# Run from the repository root; replace /path/to/wordpress with the local site.
BEGATEWAY_RUN_REFUND_TESTS=1 wp --path=/path/to/wordpress eval-file "$PWD/tests/integration/refunds.php"
BEGATEWAY_RUN_REFUND_TESTS=1 wp --path=/path/to/wordpress eval-file "$PWD/tests/integration/child-transactions.php"
```

`refunds.php` uses actual WooCommerce orders, refund orchestration and storage,
but substitutes the gateway response. It covers full/partial refunds, reasons,
API rejection/rollback, invalid orders/methods/amounts, missing transaction UID,
uncaptured/voided transactions, partial captures, repeated refunds and mixed
standard/custom-panel refunds. Orders are removed afterward; mail is suppressed.

`child-transactions.php` runs the actual SDK/cURL transport against a temporary
loopback HTTP fixture. It verifies JPY and KWD minor-unit conversion when the
store uses USD, plus parent UID and reason. It requires PHP `proc_open` and
loopback sockets; the server and orders are removed afterward.

## Verified 2026-10-29

Environment: WordPress 6.9.4, WooCommerce 10.6.2, PHP 8.4.22-dev,
MariaDB 10.11.19, Playwright 1.64.1 / Chromium. Plugin installed locally;
menaco.by and real-money transactions were not accessed.

- Before the fix: the original 9 regression cases failed. The standard
  `wc_create_refund(..., refund_payment=true)` reproduced the reported generic
  gateway API error without calling BeGateway.
- After the fix: all 12 refund cases passed with both legacy order storage and
  HPOS. Both SDK transport cases passed. PHP syntax checks passed for plugin
  first-party PHP and all test scripts.
- Real sandbox: public demo shop **361**, `test=true`, gateway
  `demo-gateway.begateway.com`, hosted checkout `checkout.begateway.com`.
  The module generated the checkout token and payment redirect. Chromium paid
  **10.00 USD** using the successful test card documented in the project README.
- The normal authenticated HTTP webhook handler marked local order **38** paid
  and stored the original payment UID. **Webhook delivery was relayed locally
  using the actual transaction response queried from the sandbox**, because the
  local server was not publicly reachable. Public gateway-to-site delivery was
  not tested.
- The actual standard WooCommerce order UI issued **3.25 USD** then **6.75 USD**
  API refunds. Final response: `success=true`, `status=fully_refunded`;
  order status `refunded`, two WC refund records, both WC and plugin refunded
  totals **10.00 USD**. Separate gateway queries confirmed successful test
  refunds.

Sandbox identifiers (test transactions only):

| Operation | UID |
| --- | --- |
| Payment, 10.00 USD | `12c5dbc4-471c-4260-96f1-8a3dca67daf7` |
| Refund, 3.25 USD | `6469e3a7-dbdc-4f19-b115-c53253e03b79` |
| Refund, 6.75 USD | `6f88eca9-5088-412a-b377-80e4238e4eeb` |

## Installable artifact

The root `wc-begateway-payment.zip` was rebuilt from the current plugin source
(the previous committed ZIP still contained version 2.0.11). The new archive
contains the patched 3.1.5 source, no obsolete SDK tree or test fixtures. All 80
archive files were compared byte-for-byte with source. This ZIP was installed
and activated on the local test site, then all 15 checks were rerun successfully
against that installed copy (HPOS enabled).

## Refund validation localization

`Invalid refund amount.` uses the plugin text domain (`wc-begateway-payment`),
with bundled translations in both PO sources and compiled MO/PHP catalogs:

- `ru_RU`: `Некорректная сумма возврата.`
- `be_BY`: `Няправільная сума вяртання.`

The localization regression case (WordPress 6.5+) executes both refund validation
branches for each locale, explicitly loading each compiled format. No gateway
requests are made. It failed before the translation change and passes afterward;
the refund suite now contains 13 cases, plus 2 SDK transport cases.

## Scope and limitations

The gateway advertised refunds but inherited WooCommerce's default
`process_refund()` returning `false`. The fix delegates this standard entry point
to the existing refund operation, forwards the reason and error detail, validates
remaining captured funds, and uses the order currency for SDK conversion. The
Transactions panel now checks refund support rather than capture support.

WooCommerce owns its refund records; the gateway does not create a second one.
Existing custom-panel refunds still update plugin metadata only, not WC refund
records/reporting. The shared balance validation prevents over-refunding when
mixing those paths; it does not reconcile historical records. Prefer the standard
WooCommerce refund UI for synchronized reporting.

No production deployment, real card transaction, public webhook delivery,
subscription renewal, or real ERIP refund was tested. ERIP API refunds remain
unsupported. No PHP static analyzer is configured in this repository.

Contract references:
[WooCommerce base gateway](https://github.com/woocommerce/woocommerce/blob/10.6.2/plugins/woocommerce/includes/abstracts/abstract-wc-payment-gateway.php#L434-L445),
[WooCommerce refund orchestration](https://github.com/woocommerce/woocommerce/blob/10.6.2/plugins/woocommerce/includes/wc-order-functions.php#L700-L729),
[BeGateway refunds](https://doc.begateway.com/en/integration/card_api/transactions/refund/).

## Dependency security audit 2026-10-29

The supplied Dependabot alerts were checked against the actual lockfile and
current npm/GitHub advisory data. The baseline contained affected versions.
These are development-tool dependencies; this audit does not establish a
production payment compromise or assess the PHP/Composer dependencies.
The distributed ZIP does not include node_modules. Generated frontend assets
are rebuilt and tested because build-tool findings can also affect output.

Counts below are npm vulnerable package entries, including affected parent
packages, not counts of distinct GitHub alert IDs.

| Severity | Before | After |
| --- | ---: | ---: |
| Critical | 5 | 0 |
| High | 42 | 0 |
| Moderate | 17 | 0 |
| Low | 18 | 4 |
| **Total** | **82** | **4** |

Production-only audit: **0 findings**. The four remaining development entries
are **one underlying unpatched low-severity deepmerge advisory**, plus its
three affected parents, not four separate underlying vulnerabilities.

### Changes and compatibility

- Updated @wordpress/scripts 26.18.0 → 37.0.0 and cross-env 6.0.3 → 10.1.0,
  and refreshed the transitive lockfile within declared version ranges.
  React 19.3.1 was already installed by the toolchain; it is now declared
  explicitly as a build-only dependency for the classic JSX import.
- Replaced the obsolete WooCommerce extraction wrapper with WordPress extraction
  plugin 7.0.0. Both WooCommerce globals/handles remain explicitly mapped in
  webpack.config.js. This removes the old extraction implementation that failed
  on modern Node/OpenSSL; no legacy-provider workaround is needed.
  Classic JSX is retained explicitly, preserving the original React handle
  instead of adding a newer JSX-runtime requirement to deployed sites.
- Updated Node engine constraints to patched releases (22.23.4, 24.22.2 or
  26.12.1 minimum within the declared major ranges); Docker defaults to Node 22.
- Kept four scoped transitive overrides because current parent constraints still
  select affected releases. These are intentional compatibility exceptions;
  remove each when its parent accepts a patched version:

| Parent | Override | Reason |
| --- | --- | --- |
| copy-webpack-plugin | serialize-javascript ^7.1.4 | [RCE](https://github.com/advisories/GHSA-5c6j-r48x-rmvq) and [latest XSS fix](https://github.com/advisories/GHSA-m5mm-p8h7-m29v); preserves callable CommonJS serializer API |
| markdownlint-cli | js-yaml ^5.5.0 | [Empty merge-source CPU exhaustion](https://github.com/advisories/GHSA-r3ph-w7gj-g6xm); leaves other consumers on patched 4.3.2 |
| markdownlint-cli | smol-toml ^1.9.1 | [Quadratic configuration parsing](https://github.com/advisories/GHSA-r4xh-jqrq-34v2) |
| micromark-extension-math | katex ^0.18.2 | [Inherited renderer options bypass](https://github.com/advisories/GHSA-238p-pmpm-9mq7) |

The build regression test executes the generated bundle with WordPress and
WooCommerce global stubs. It checks registration, configured/fallback labels,
content, capabilities, and the original external dependency handles. The tooling
smoke test resolves overridden modules through their actual consuming parents
and exercises serialization, YAML/TOML configuration loading, and math rendering.

### Packages covered by the baseline advisories

“No finding” means the final npm audit no longer reports that package. It is not
a guarantee against undiscovered vulnerabilities. “Removed” means all instances
of that package are absent from the new lockfile, not merely ignored by audit.

| Package | Locked before | Locked after | Result |
| --- | --- | --- | --- |
| @babel/core | 7.23.5 | 7.29.7 | No finding |
| @babel/helpers | 7.23.5 | 7.29.10 | No finding |
| @babel/plugin-transform-modules-systemjs | 7.23.3 | 7.29.8 | No finding |
| @babel/runtime | 7.23.5 | — | Removed |
| @tootallnate/once | 2.0.0 | — | Removed |
| adm-zip | 0.5.10 | 0.6.1 | No finding |
| ajv | 6.12.6, 8.12.0 | 6.15.0, 8.20.0 | No finding |
| axios | 1.6.2 | — | Removed |
| basic-ftp | 5.0.3 | — | Removed |
| body-parser | 1.20.1 | 2.4.0 | No finding |
| brace-expansion | 1.1.11 | 1.1.21, 5.0.12 | No finding |
| braces | 3.0.2 | 3.0.3 | No finding |
| browserslist | 4.22.1 | 4.29.5 | No finding |
| colord | 2.9.3 | 2.10.0 | No finding |
| compression | 1.7.4 | 1.8.2 | No finding |
| cookie | 0.4.2, 0.5.0 | 0.7.2 | No finding |
| cross-spawn | 7.0.3, 5.1.0 | 7.0.6 | No finding |
| deepmerge | 4.3.1 | 4.3.1 | Unpatched (see below) |
| express | 4.18.2 | 5.3.0 | No finding |
| extract-zip | 2.0.1 | — | Removed |
| flatted | 3.2.9 | 3.4.4 | No finding |
| follow-redirects | 1.15.6 | — | Removed |
| form-data | 4.0.0 | — | Removed |
| http-proxy-middleware | 2.0.6 | 4.2.1 | No finding |
| immutable | 4.3.4 | 5.1.9 | No finding |
| ip | 1.1.9, 2.0.1 | — | Removed |
| joi | 17.11.0 | — | Removed |
| js-yaml | 4.1.0, 3.14.1 | 4.3.2, 5.5.0 | No finding |
| launch-editor | 2.6.1 | 2.14.2 | No finding |
| linkify-it | 3.0.3 | 5.0.2 | No finding |
| lodash | 4.17.21 | — | Removed |
| markdown-it | 12.3.2 | 14.3.3 | No finding |
| micromatch | 4.0.5 | 4.0.8 | No finding |
| minimatch | 3.0.8, 3.1.2 | 3.1.5, 10.2.6 | No finding |
| nanoid | 3.3.7 | 3.3.20 | No finding |
| node-forge | 1.3.1 | — | Removed |
| on-headers | 1.0.2 | 1.1.0 | No finding |
| path-to-regexp | 0.1.7 | 8.4.2 | No finding |
| picomatch | 2.3.1 | 4.0.7, 2.3.2 | No finding |
| playwright | 1.40.1 | 1.64.1 | No finding |
| postcss | 8.4.32 | 8.5.32 | No finding |
| postcss-selector-parser | 6.0.13 | 6.1.5, 7.1.7 | No finding |
| proxy-addr | 2.0.7 | 2.0.8 | No finding |
| qs | 6.11.0 | 6.17.1 | No finding |
| send | 0.18.0 | 1.2.1 | No finding |
| serialize-javascript | 6.0.1 | 7.1.4 | No finding |
| serve-static | 1.15.0 | 2.2.1 | No finding |
| shell-quote | 1.8.1 | 1.12.0 | No finding |
| source-map-js | 1.0.2 | 1.2.2 | No finding |
| svgo | 3.0.5 | 3.3.5 | No finding |
| tar-fs | 3.0.4, 2.1.1 | — | Removed |
| uuid | 8.3.2 | — | Removed |
| webpack | 5.89.0 | 5.112.2 | No finding |
| webpack-dev-middleware | 5.3.3 | 8.5.0 | No finding |
| webpack-dev-server | 4.15.1 | 6.1.0 | No finding |
| websocket-driver | 0.7.4 | — | Removed |
| ws | 8.14.2, 8.13.0, 8.5.0, 7.5.9 | 7.5.13, 8.22.0 | No finding |
| yaml | 1.10.2 | 1.10.3 | No finding |

### Remaining upstream blocker

Dependabot **#228**, [GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4),
affects deepmerge 4.3.1; the advisory lists **no patched release**. Current path:

`@wordpress/scripts → @svgr/webpack → @svgr/plugin-svgo → deepmerge`

This SVG build-tool path is not imported by the payment frontend source. Do not
feed untrusted SVG/configuration into the build. No audit suppression,
unmaintained substitute, or downgrade to an obsolete WordPress toolchain was
used to make the scanner report zero. npm audit's suggested scripts 17 downgrade
is not an acceptable security remediation for this project.

Recheck after upstream releases a deepmerge/SVGR fix. Audits are point-in-time
and registry coverage may lag newly published advisories. GitHub alert closure
requires the updated lockfile to reach the scanned branch and Dependabot to
rescan; no alerts were dismissed and nothing was pushed by this task.

### Verification for this dependency update

- Node 22.23.4 / npm 10.9.9: clean `npm ci`, engine check, complete `npm run build`
  (including WP-CLI 2.12.0 i18n generation), and both new test scripts passed.
  The unrelated generated POT metadata was restored afterward; no translations
  changed in this dependency update.
- The checkout regression passed before the upgrade, rejected the new automatic
  JSX-runtime handle, then passed after preserving classic JSX/React externals.
- `npm run start -- --hot --host 127.0.0.1 --port 8108` compiled successfully;
  an HTTP GET retrieved the development checkout bundle with status 200. The
  test server was stopped and its generated maps/runtime files removed before
  the final production rebuild.
- Rebuilt `wc-begateway-payment.zip`: all 80 eligible plugin files matched source
  byte-for-byte, with no node_modules, tests, maps, or translation backups.
  Installed this ZIP on the disposable WP/Woo test site and reran all 13 refund
  cases plus 2 SDK transport cases successfully. These checks used fixture API
  responses/loopback transport; no new external payment/refund was issued.
- Node syntax checks, generated PHP manifest lint, and Git whitespace checks
  passed. The default WordPress JS linter is **not clean**: both HEAD and the
  updated source have 9 errors/1 warning in the frontend source and 17 formatting
  errors in webpack.config.js, with identical rule/severity counts. These
  existing style/unresolved-platform-import issues were not expanded into an
  unrelated cleanup. No TypeScript project or PHP static analyzer is configured.
- Final audit: 4 low entries only; `npm audit --audit-level=moderate` succeeds.
  Plain `npm audit` intentionally remains nonzero for the upstream blocker.
  `npm audit --omit=dev` reports 0 findings. The Dockerfile's Node major was
  updated, but a complete Docker image rebuild was not run for this task.

## Live WooCommerce Blocks browser verification (2026-10-29)

Tested the **installed rebuilt ZIP**, not a mocked bundle, on the disposable
local WordPress 6.9.4 / WooCommerce 10.6.2 site. No production site was accessed.

| Browser scenario | Engine version | Result |
| --- | --- | --- |
| Chromium desktop, 1440×1100 | 156.0.8078.4 | PASS |
| Firefox desktop, 1440×1100 | 157.0 | PASS |
| WebKit desktop, 1440×1100 | 27.2 | PASS |
| Chromium mobile emulation, 390×844 | 156.0.8078.4 | PASS |
| WebKit mobile emulation, 390×844 | 27.2 | PASS |

All five rendered and selected BeGateway with the configured title/description.
Billing inputs, address updates, and order-note toggling worked; the payment
method remained selected and Place Order enabled. There were **zero uncaught
JavaScript errors, console errors, warnings, failed requests, or failed script
responses** across the tested flows. Each browser fetched the exact rebuilt
blocks.js (HTTP 200, SHA-256
`6129013bf7bb08d1fbb60188f801bb81b47a576441d796a98bf6bc4ead884346`).

Chromium desktop also submitted the real WooCommerce Store API checkout:
BeGateway returned payment status `success`, the receipt page opened, and the
real public-demo sandbox widget rendered its test-mode card form for 10.00 USD
(order 226). No card details were entered, no charge/refund was submitted, and
the order remained unpaid. This validates the Blocks→receipt→widget handoff,
not an additional completed payment cycle.

The temporary product, six test orders, six product-specific sessions, and local
mail-suppression fixture were removed afterward. Existing orders were preserved;
the task-owned HTTP server was stopped. Screenshots/results were saved under
`/tmp/begateway-e2e/blocks-live/`; no module source fix was needed.

### Repeating the browser check

`tests/browser/blocks-checkout.cjs` uses an **externally installed Playwright**
with Chromium, Firefox and WebKit browsers. It adds no npm project dependency.
Prepare a disposable loopback WP/Woo site with the module active, the standard
Checkout block, guest checkout, a virtual 10.00 USD product, and the test-mode
public demo shop 361 settings. Create a config JSON outside the web root:

```json
{
  "base_url": "http://127.0.0.1:8099/",
  "product_id": 123,
  "checkout_page_id": 8,
  "bundle_sha256": "<SHA-256 of installed assets/js/frontend/blocks.js>",
  "gateway_mode": "test",
  "gateway_shop": "361"
}
```

Replace the IDs/hash with the disposable site's actual values. Run from the
repository root, using an existing Playwright installation:

```sh
NODE_PATH=/path/to/playwright/node_modules \
BEGATEWAY_RUN_BLOCKS_TESTS=1 \
BEGATEWAY_BLOCKS_CONFIG=/tmp/blocks-browser-config.json \
BEGATEWAY_BLOCKS_OUTPUT=/tmp/blocks-browser-results \
node tests/browser/blocks-checkout.cjs
```

Optional `BEGATEWAY_BLOCKS_SUBMIT=1` exercises the sandbox handoff in desktop
Chromium. Verify the site's actual public-demo/test settings and suppress test
mail before enabling it; it creates an unpaid order, not a card charge. Remove
only this run's product/orders/sessions afterward. The script refuses a
non-loopback base URL and checks the loaded bundle's hash on every scenario.

## Public-tunnel sandbox payments 2026-11-28

**PASS: real payment notifications changed the orders to the expected statuses.**
Environment at execution: WordPress 7.1.4, WooCommerce 10.6.2, PHP 8.4.22-dev,
installed BeGateway 3.1.5 rebuilt ZIP, Playwright 1.64.1 / Chromium. This used
the disposable local site, not menaco.by or another production installation.

A SHA-256-verified official cloudflared 2026.11.2 binary exposed the local origin
at `https://clubs-census-continental-swaziland.trycloudflare.com`. Login/admin,
non-Store REST endpoints, configuration files, and logs were blocked on the
test origin. Home/siteurl were temporarily set to the HTTPS tunnel address so
the **module itself generated the public notification URL**:

`https://clubs-census-continental-swaziland.trycloudflare.com/?wc-api=WC_Gateway_BeGateway`

Two distinct guest orders were created by the real Blocks checkout/Store API.
Virtual, non-downloadable test products avoided shipping while retaining the
normal WooCommerce `processing` status for a successful captured payment.
Only the public demo shop 361 and test-mode card processing were used. Cards
were the [official successful/declined test cards](https://doc.begateway.com/en/integration/card_api/testing/)
ending 0000 and0019, with JOHN DOE, 01/30, 123.

| Case | Order | Amount | Gateway result | WooCommerce transition | Paid flag |
| --- | --- | --- | --- | --- | --- |
| Successful card, ending 0000 | 233 | 11.28 USD | successful, test=true | pending → processing | true |
| Declined card, ending 0019 | 234 | 11.29 USD | failed, test=true | pending → failed | false |

| Case | Gateway UID | Callback received UTC | HTTP acknowledgement |
| --- | --- | --- | --- |
| Successful | 3dedc151-597d-4af5-9858-dade2cc50953 | 2026-11-28 16:03:11 | 200 |
| Declined | c402d312-967f-4cba-86f9-3273c498a0c9 | 2026-11-28 16:04:57 | 200 |

Verification combined three independent observations:

1. The real hosted widget displayed **Success** and **Transaction declined**,
   respectively. Both browser runs had zero uncaught JavaScript errors, zero
   console errors, and zero HTTP script failures; the served module bundle
   matched the rebuilt ZIP SHA-256.
2. Origin ingress logging observed real external POSTs through Cloudflare with
   matching order tracking IDs, transaction UIDs, amounts, USD currency and
   test=true. The module accepted the HTTP Basic authentication and returned
   HTTP 200. The normal [BeGateway webhook contract](https://doc.begateway.com/en/using_api/webhooks/)
   was used; no webhook was replayed or manually relayed.
3. A read-only order-status observer recorded `pending → processing` and
   `pending → failed` **inside the corresponding public webhook requests**.
   Independent authenticated QueryByPaymentToken requests confirmed the same
   sandbox outcomes. Order 233 stored the gateway UID and captured=yes; order 234
   remained unpaid with an empty transaction ID and no captured flag.

No response mocking, direct status assignment, payment-handler bypass, or
module-source fix was used. Mail was suppressed only on this disposable test
site. No real money was charged. This run tested payment success/failure and
callback status updates; it did not perform an additional refund or subscription
renewal, or test the widget's Continue/return navigation after its result screen.

The tunnel and local HTTP origin were stopped, the observer/mail fixture removed,
and original home/siteurl/currency restored. The two browser sessions were
removed. **Orders 233/234 and hidden test products 231/232 were retained locally**
for inspection with the verified statuses. Existing staged security changes
were preserved; no commits or pushes were made.

Evidence and test helpers remain outside the web root in
`/tmp/begateway-tunnel-20261128/`: browser results/screenshots, gateway query
responses, webhook ingress, order-status event log, payment-evidence.json and
cleanup.json. Private query/browser files include ephemeral checkout tokens and
order keys and should not be published. A sanitized evidence JSON and screenshots
were exported separately for review.
