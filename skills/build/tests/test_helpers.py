"""Offline tests for deployment staging, HTTP checks, and evidence privacy."""
from pathlib import Path
import importlib.util
import contextlib
import io
import tarfile
import json
import os
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SCRIPTS = Path(__file__).resolve().parents[1] / 'scripts'
sys.path.insert(0, str(SCRIPTS))
import bld
import prepare
import verify
# Load the collector under an explicit module name.
spec = importlib.util.spec_from_file_location('build_inspect', SCRIPTS/'collect.py')
evidence = importlib.util.module_from_spec(spec)
spec.loader.exec_module(evidence)

class StagingTests(unittest.TestCase):
    def test_all_aliases_select_catalog_apps(self):
        repo = prepare.find_repo()
        apps = {a['id'] for a in prepare.catalog(repo)}
        for alias, expected in prepare.ALIASES.items():
            self.assertEqual(prepare.resolve(repo, alias)['id'], expected)
        self.assertTrue(set(prepare.ALIASES.values()).issubset(apps))

    def test_stage_excludes_secrets_and_dependencies_but_keeps_docs(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp)/'source';source.mkdir()
            (source/'Dockerfile').write_text('FROM scratch\n')
            (source/'.env').write_text('TOKEN=test-secret')
            (source/'.env.example').write_text('PORT=3000')
            (source/'node_modules').mkdir();(source/'node_modules'/'package.json').write_text('{}')
            (source/'.nuxt').mkdir();(source/'.nuxt'/'tsconfig.json').write_text('{}')
            (source/'docs').mkdir();(source/'docs'/'screenshot.png').write_bytes(b'fixture')
            (source/'tests').mkdir();(source/'tests'/'api.py').write_text('test source')
            for name in ['vendor/bundle', 'tmp', 'log', 'target']:
                (source/name).mkdir(parents=True);(source/name/'generated').write_text('generated build output')
            (source/'config').mkdir();(source/'config'/'application.rb').write_text('Rails application')
            (source/'Gemfile').write_text('gem rails')
            (source/'vendor'/'assets').mkdir();(source/'vendor'/'assets'/'keep.js').write_text('source asset')
            (source/'pom.xml').write_text('<project/>')
            (source/'Gemfile.lock').write_text('locked dependencies')
            target = Path(temp)/'copy';prepare.stage(source,target)
            self.assertFalse((target/'.env').exists())
            self.assertFalse((target/'node_modules').exists())
            self.assertFalse((target/'.nuxt').exists())
            self.assertTrue((target/'.env.example').is_file())
            self.assertTrue((target/'tests'/'api.py').is_file())
            self.assertEqual((target/'docs'/'screenshot.png').read_bytes(),b'fixture')
            for name in ['vendor/bundle', 'tmp', 'log', 'target']:
                self.assertFalse((target/name).exists())
            self.assertEqual((target/'vendor'/'assets'/'keep.js').read_text(), 'source asset')
            self.assertEqual((target/'pom.xml').read_text(), '<project/>')
            self.assertEqual((target/'Gemfile.lock').read_text(), 'locked dependencies')

    def test_kit_generated_output_is_scoped_to_framework_apps(self):
        with tempfile.TemporaryDirectory() as temp:
            source=Path(temp)/'source';source.mkdir()
            (source/'build').mkdir();(source/'build'/'source.txt').write_text('keep outside Kit')
            (source/'.svelte-kit').mkdir();(source/'.svelte-kit'/'generated.json').write_text('{}')
            custom=Path(temp)/'custom';prepare.stage(source,custom)
            self.assertEqual((custom/'build'/'source.txt').read_text(),'keep outside Kit')
            self.assertFalse((custom/'.svelte-kit').exists())
            (source/'package.json').write_text(json.dumps({'devDependencies':{'@sveltejs/kit':'3.2.0'}}))
            kit=Path(temp)/'kit';prepare.stage(source,kit)
            self.assertFalse((kit/'build').exists())
            self.assertTrue((kit/'package.json').is_file())

    def test_stage_refuses_existing_or_nested_destination(self):
        with tempfile.TemporaryDirectory() as temp:
            source=Path(temp)/'source';source.mkdir()
            with self.assertRaises(ValueError):prepare.stage(source,source)
            with self.assertRaises(ValueError):prepare.stage(source,source/'nested')
            existing=Path(temp)/'existing';existing.mkdir()
            with self.assertRaises(ValueError):prepare.stage(source,existing)

    def test_links_cannot_escape_but_internal_absolute_link_becomes_portable(self):
        with tempfile.TemporaryDirectory() as temp:
            source=Path(temp)/'source';source.mkdir();(source/'asset').write_text('asset')
            (source/'link').symlink_to(source/'asset')
            target=Path(temp)/'copy';prepare.stage(source,target)
            self.assertEqual((target/'link').read_text(),'asset')
            self.assertTrue((target/'link').resolve().is_relative_to(target.resolve()))
            outside=Path(temp)/'private';outside.write_text('private')
            (source/'external').symlink_to(outside)
            with self.assertRaises(ValueError):prepare.stage(source,Path(temp)/'unsafe')

    def test_unknown_template_does_not_guess_a_deployment(self):
        with self.assertRaises(ValueError):prepare.resolve(prepare.find_repo(),'unknown-template-xyz')

    def test_saved_target_is_explicitly_historical(self):
        with tempfile.TemporaryDirectory() as temp:
            repo=Path(temp);(repo/'deployments').mkdir()
            (repo/'deployments'/'build-targets.json').write_text(json.dumps({'templates':{'react':{'app':'existing-app'}}}))
            target=prepare.existing_target(repo,'react')
            self.assertEqual(target['app'],'existing-app')
            self.assertTrue(target['requires_live_confirmation'])

class PrivacyTests(unittest.TestCase):
    def test_sensitive_fields_and_presigned_source_are_not_saved(self):
        dirty={'source_blob':{'url':'https://storage.example/source?signature=private','version':'sha'},'password':'private','config_vars':{'SERVICE_URL':'service://u:p@host/resource'},'user':{'email':'person@example.com'},'state':'succeeded'}
        clean=evidence.clean(dirty)
        self.assertEqual(clean,{'source_blob':{'version':'sha'},'state':'succeeded'})

    def test_logs_remove_service_credentials_signed_queries_and_tokens(self):
        dirty='service://user:pass@host/resource https://user:pass@host/source?X-Amz-Signature=abc TOKEN=private Authorization: Bearer abc123'
        clean=evidence.scrub(dirty)
        for secret in ['user:pass','Signature=abc','private','abc123']:
            self.assertNotIn(secret,clean)
        self.assertIn('https://host/source',clean)

class CliBootstrapTests(unittest.TestCase):
    def test_archive_member_paths_cannot_escape_binary_destination(self):
        stream=io.BytesIO()
        with tarfile.open(fileobj=stream,mode='w:gz') as archive:
            link=tarfile.TarInfo('bld');link.type=tarfile.SYMTYPE;link.linkname='/private/file';archive.addfile(link)
            item=tarfile.TarInfo('../../nested/bld');payload=b'official-cli-fixture';item.size=len(payload);archive.addfile(item,io.BytesIO(payload))
        self.assertEqual(bld.extract_binary(stream.getvalue(),'release.tar.gz','bld'),b'official-cli-fixture')
    def test_wrong_digest_prevents_installation(self):
        with tempfile.TemporaryDirectory() as temp:
            release={'tag_name':'v9.9.9','assets':[{'name':'bld-linux-arm64.zip','browser_download_url':'https://github.com/buildio/cli/releases/download/v9.9.9/bld-linux-arm64.zip','digest':'sha256:'+'0'*64}]}
            with patch.object(bld,'fetch',return_value=b'invalid-content'):
                with self.assertRaises(bld.BootstrapError):bld.install_binary(release,'linux','arm64',Path(temp))
            self.assertFalse((Path(temp)/'v9.9.9').exists())
    def test_docker_login_does_not_mutate_readonly_credentials(self):
        with patch.object(bld,'select_runtime',return_value=(['docker-fixture'],{'runtime':'docker'})), patch.object(bld.subprocess,'run') as run, contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(bld.main(['login']),1)
            run.assert_not_called()
    def test_docker_preserves_stdin_and_mounts_login_readonly(self):
        with tempfile.TemporaryDirectory() as temp:
            home=Path(temp)/'home';home.mkdir();(home/'.netrc').write_text('fixture')
            with patch.object(bld.Path,'home',return_value=home),patch.object(bld.shutil,'which',return_value='/usr/bin/docker'):
                command=bld.docker_command(Path(temp)/'bld',Path(temp))
            self.assertIn('-i',command)
            self.assertIn(f'type=bind,source={home}/.netrc,target=/root/.netrc,readonly',command)
            self.assertNotIn('fixture',command)

class Handler(BaseHTTPRequestHandler):
    mode='static'
    received=[]
    def do_GET(self):
        self.__class__.received.append((self.path,self.headers.get('Accept','')))
        if self.path=='/':status,body=200,b'<h1>App</h1>'
        elif self.path=='/healthz':status,body=200,b'{"status":"ok"}'
        elif self.path=='/readyz':
            if self.mode=='html-health':status,body=200,b'<html>maintenance</html>'
            else:status,body=(200,b'{"status":"ok","mode":"static"}') if self.mode=='static' else (503,b'{"status":"unavailable"}')
        elif self.path=='/api/tasks':status,body=(200,b'not json') if self.mode=='bad-tasks' else (200,b'{"tasks":[]}')
        elif self.path=='/custom-health':status,body=200,b'healthy'
        else:status,body=404,b'not found'
        self.send_response(status);self.end_headers();self.wfile.write(body)
    def log_message(self,*args):pass

class VerificationTests(unittest.TestCase):
    def setUp(self):
        Handler.mode='static';Handler.received=[]
        self.server=ThreadingHTTPServer(('127.0.0.1',0),Handler)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
        self.url=f'http://127.0.0.1:{self.server.server_port}'
    def tearDown(self):
        self.server.shutdown();self.server.server_close();self.thread.join()
    def test_static_readiness_and_missing_asset_contract(self):
        results=verify.verify(self.url,verify.DEFAULT_CHECKS,2)
        self.assertTrue(all(r['passed'] for r in results))
        self.assertTrue(all('text/html' in accept for path,accept in Handler.received))
    def test_readiness_failure_does_not_pass(self):
        Handler.mode='unavailable'
        results=verify.verify(self.url,verify.DEFAULT_CHECKS,2,tasks=True)
        self.assertFalse(all(r['passed'] for r in results))
        self.assertTrue(next(r for r in results if r['path']=='/api/tasks')['passed'])
    def test_html_maintenance_page_is_not_healthy_json(self):
        Handler.mode='html-health'
        results=verify.verify(self.url,[('/readyz',200)],2)
        self.assertFalse(results[0]['passed'])
        self.assertIn('error',results[0])
    def test_malformed_task_json_does_not_pass_on_http_200(self):
        Handler.mode='bad-tasks'
        results=verify.verify(self.url,[],2,tasks=True)
        self.assertFalse(results[0]['passed'])
        self.assertIn('error',results[0])
    def test_custom_contract_can_check_plain_text_health(self):
        results=verify.verify(self.url,[('/custom-health',200)],2,template_health=False)
        self.assertTrue(results[0]['passed'])

if __name__=='__main__':unittest.main()
