#!/usr/bin/env python3
"""Check shared staging and the runner-only ZIP without repository archives."""
import os
import pathlib
import shutil
import subprocess
import tempfile
import textwrap
import unittest
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
SLUG = 'wc-begateway-payment'


class ReleasePackagingTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='begateway-release-test-')
        self.addCleanup(self.temp.cleanup)
        self.root = pathlib.Path(self.temp.name) / 'repo'
        self.root.mkdir()
        self.runner_temp = pathlib.Path(self.temp.name) / 'runner-temp'
        self.runner_temp.mkdir()
        for name in ['.distignore', 'bin/prepare-plugin.sh']:
            source = ROOT / name
            if source.exists():
                destination = self.root / name
                destination.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, destination)
        self.runtime = {
            'wc-begateway.php': b'<?php // Plugin bootstrap\n',
            'readme.txt': b'Stable tag: 3.2.1\n',
            'includes/gateway.php': b'<?php // Runtime\n',
            'includes/test-helper.php': b'<?php // Not a test directory\n',
            'vendor/autoload.php': b'<?php // Autoloader\n',
            'vendor/composer/autoload_real.php': b'<?php // Required runtime\n',
            'assets/js/frontend/blocks.js': b'/* Compiled checkout */\n',
            'assets/js/frontend/blocks.asset.php': b'<?php return [];\n',
            'bin/build_i18n.sh': b'#!/usr/bin/env bash\n# Existing plugin helper\n',
            'languages/wc-begateway-payment-ru_RU.mo': b'\x00catalog\x00',
        }
        self.forbidden = [
            'CLAUDE.md', 'AGENTS.md', 'includes/CLAUDE.md',
            'tests/browser/check.cjs', 'tests/integration/check.php',
            'test/check.php', 'node_modules/dev/index.js',
            'vendor/future-sdk/tests/check.php', 'vendor/future-sdk/test/check.php',
            'vendor/future-sdk/examples/demo.php', '.git/HEAD',
            '.claude/settings.local.json', '.codex/config.toml',
            '.omx/state/test.json', '.omc/state/test.json',
            '.DS_Store', 'languages/catalog.po~',
        ]
        for name, body in self.runtime.items():
            self.write(f'{SLUG}/{name}', body)
        for name in self.forbidden:
            self.write(f'{SLUG}/{name}', b'MUST NOT SHIP\n')
        for name in ['CLAUDE.md', 'tests/browser/root.cjs', 'future-root-file.txt']:
            self.write(name, b'MUST NOT SHIP\n')
        (self.root / SLUG / 'outside-source.txt').symlink_to(self.root / 'CLAUDE.md')

    def write(self, name, body):
        target = self.root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(body)

    def build(self):
        subprocess.run(['bash', 'bin/prepare-plugin.sh'], cwd=self.root, check=True,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        workflow = (ROOT / '.github/workflows/release.yml').read_text()
        step = workflow.split('    - name: Create release ZIP\n', 1)[1].split('\n    - ', 1)[0]
        self.assertIn('working-directory: dist', step)
        script = textwrap.dedent(step.split('      run: |\n', 1)[1])
        env = dict(os.environ, RUNNER_TEMP=str(self.runner_temp))
        subprocess.run(['bash', '-euo', 'pipefail', '-c', script],
                       cwd=self.root / 'dist', env=env, check=True,
                       stdout=subprocess.PIPE, stderr=subprocess.STDOUT)

    def assert_payload(self):
        self.assertFalse((self.root / f'{SLUG}.zip').exists(), 'No repository ZIP')
        self.assertEqual(list((self.root / 'dist').glob('*.zip')), [], 'No local ZIP')
        with zipfile.ZipFile(self.runner_temp / f'{SLUG}.zip') as archive:
            files = {item.filename: archive.read(item) for item in archive.infolist()
                     if not item.is_dir()}
        expected = {f'{SLUG}/{name}': body for name, body in self.runtime.items()}
        self.assertEqual(files, expected, 'ZIP must contain only runtime fixtures')
        stage = self.root / 'dist' / SLUG
        staged = {f'{SLUG}/{p.relative_to(stage).as_posix()}': p.read_bytes()
                  for p in stage.rglob('*') if p.is_file()}
        self.assertEqual(staged, files, 'SVN BUILD_DIR must equal ZIP contents')
        trunk = self.root / 'svn-dry-run' / 'trunk'
        trunk.mkdir(parents=True, exist_ok=True)
        subprocess.run(['rsync', '-a', '--delete', f'{stage}/', f'{trunk}/'],
                       check=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
        deployed = {f'{SLUG}/{p.relative_to(trunk).as_posix()}': p.read_bytes()
                    for p in trunk.rglob('*') if p.is_file()}
        self.assertEqual(deployed, files, 'Unfiltered SVN copy must remain clean')

    def test_release_and_svn_payloads_exclude_development_files(self):
        self.build()
        self.assert_payload()

    def test_rebuild_removes_stale_stage_and_archive_entries(self):
        self.build()
        self.write(f'dist/{SLUG}/tests/stale.php', b'MUST NOT SHIP\n')
        self.write(f'dist/{SLUG}/stale-runtime.php', b'MUST NOT SHIP\n')
        with zipfile.ZipFile(self.runner_temp / f'{SLUG}.zip', 'a') as archive:
            archive.writestr('CLAUDE.md', 'MUST NOT SHIP')
            archive.writestr(f'{SLUG}/stale-runtime.php', 'MUST NOT SHIP')
        self.build()
        self.assert_payload()

    def test_new_ignore_rules_apply_to_both_release_and_svn(self):
        with (self.root / '.distignore').open('a') as policy:
            policy.write('\nprivate-fixture.txt\n')
        self.write(f'{SLUG}/private-fixture.txt', b'MUST NOT SHIP\n')
        self.write(f'{SLUG}/includes/private-fixture.txt', b'MUST NOT SHIP\n')
        self.build()
        self.assert_payload()

    def test_missing_runtime_autoloader_stops_packaging(self):
        (self.root / SLUG / 'vendor/autoload.php').unlink()
        with self.assertRaises(subprocess.CalledProcessError):
            self.build()

    def test_symlinked_output_cannot_overwrite_another_directory(self):
        self.write('unrelated/keep.txt', b'preserve this file')
        (self.root / 'dist').symlink_to(self.root / 'unrelated', target_is_directory=True)
        with self.assertRaises(subprocess.CalledProcessError):
            self.build()
        self.assertEqual((self.root / 'unrelated/keep.txt').read_bytes(), b'preserve this file')


class WorkflowContractTest(unittest.TestCase):
    def test_release_and_svn_use_the_same_verified_packaging_command(self):
        for name in ['release.yml', 'deploy.yml']:
            with self.subTest(workflow=name):
                workflow = (ROOT / '.github/workflows' / name).read_text()
                self.assertIn('run: python3 tests/release-packaging.py', workflow)
                self.assertIn('run: bash bin/prepare-plugin.sh', workflow)
                self.assertNotIn('make ', workflow)
        release = (ROOT / '.github/workflows/release.yml').read_text()
        deploy = (ROOT / '.github/workflows/deploy.yml').read_text()
        self.assertIn('artifacts: ${{ runner.temp }}/wc-begateway-payment.zip', release)
        self.assertIn('Create release ZIP', release)
        self.assertNotIn('Create release ZIP', deploy)
        self.assertNotIn('zip -', deploy)
        self.assertFalse((ROOT / 'Makefile').exists())
        self.assertFalse((ROOT / f'{SLUG}.zip').exists())
        self.assertNotIn('thedoctor0/zip-release', release)
        self.assertIn('BUILD_DIR: dist/wc-begateway-payment', deploy)


if __name__ == '__main__':
    unittest.main(verbosity=2)
