# Development

## Local environment

```bash
docker-compose up -d
```

WordPress is available at http://localhost:80

## Release packaging and WordPress.org SVN payload

There is no Makefile or checked-in ZIP. To validate exclusions and prepare only
filtered plugin files locally:

```bash
python3 tests/release-packaging.py
bash bin/prepare-plugin.sh
```

The staging command requires Bash and rsync and writes only
`dist/wc-begateway-payment/`; it does not create an archive. Packaging regression
tests additionally require Python 3 and zip; they simulate the release workflow's
ZIP step in temporary directories outside the checkout.

Both tag workflows test and prepare the same filtered directory using
`.distignore`. The GitHub release workflow alone creates its ZIP in
`RUNNER_TEMP` and uploads it from there. SVN deployment consumes the filtered
`dist/wc-begateway-payment` directory directly, without building a release ZIP.

Only plugin files enter the stage, so future repository-root development files
cannot leak into releases. Unanchored rules such as `CLAUDE.md`, `tests/`,
`test/` and `node_modules/` also exclude nested development files. Add future
rules to `.distignore`, not separate workflow-specific lists. Stale staged files
are removed, external source symlinks skipped and symlinked output rejected.

The SVN staging step is necessary because the deploy action
[ignores .distignore when BUILD_DIR is set](https://github.com/10up/action-wordpress-plugin-deploy#optional-environment-variables).
WordPress.org screenshots/icons still come separately from `.wordpress-org`.
Previously published release assets and SVN tags are not rewritten.

## Frontend build and dependency security

Use a patched supported Node.js release: 22.23.4+, 24.22.2+, or 26.12.1+
(within the major versions allowed by `package.json`), and npm 10.9+.
The Docker image defaults to Node.js 22; rebuild existing images after updating.
An old local `.nvmrc` may select an unsupported version; use `nvm use 22.23.4`
or a newer supported release explicitly.

```bash
cd wc-begateway-payment
npm ci
npm run check-engines
npm run build # also requires PHP and WP-CLI with the i18n commands
npm run test:build
npm run test:tooling
npm audit
npm audit --omit=dev
```

The build regression test checks the generated checkout bundle and its PHP
dependency manifest without adding test dependencies. WooCommerce globals are
mapped explicitly in `webpack.config.js` using the WordPress extraction plugin.
See [the dependency security report](tests/README.md#dependency-security-audit-2026-10-29) for the audit
scope, package changes, and any remaining upstream advisories. Do not use
`npm audit fix --force` without checking build compatibility.

## Making the site accessible for webhooks

Use localtunnel to expose the local site to the internet so that BeGateway can send webhook notifications:

```bash
lt --port 80 --subdomain woobegateway
```

Then update WordPress URLs to match the tunnel:

```bash
docker exec woocommerce-payment-module-woocommerce-1 wp option update home 'https://woobegateway.loca.lt'
docker exec woocommerce-payment-module-woocommerce-1 wp option update siteurl 'https://woobegateway.loca.lt'
```

To revert back to localhost:

```bash
docker exec woocommerce-payment-module-woocommerce-1 wp option update home 'http://localhost'
docker exec woocommerce-payment-module-woocommerce-1 wp option update siteurl 'http://localhost'
```

## Translations

### Loco Translate

Loco Translate is a WordPress plugin that allows translating plugins and themes directly in the browser with an integrated PO file editor.

### WP-CLI

WP-CLI is the standard command-line interface for WordPress. It can scan for WordPress-specific translation functions like `__()`, `_e()`, and `_x()`.

#### Step A: Create or update the POT file (the template)

The POT file is the master template containing all English strings found in the source code.

```bash
# Navigate to the plugin folder inside the container
cd /var/www/html/wp-content/plugins/wc-begateway-payment/

# Scan code and generate a new POT file
wp i18n make-pot . languages/wc-begateway-payment.pot
```

#### Step B: Update PO files (merge new strings)

Once you have a fresh POT file, merge it into the existing language files without losing previous translations.

```bash
# Update existing PO files using the new POT template
msgmerge --update languages/wc-begateway-payment-ru_RU.po languages/wc-begateway-payment.pot
msgmerge --update languages/wc-begateway-payment-be_BY.po languages/wc-begateway-payment.pot
```

Note: `msgmerge` is part of the `gettext` package, usually installed by default on Linux.

#### Step C: Compile to MO (Machine Object)

WordPress reads `.mo` files, not `.po` files. Compile the changes:

```bash
wp i18n make-mo languages/
```
