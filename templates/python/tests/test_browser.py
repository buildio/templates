import os
from pathlib import Path
import signal
import subprocess
import sys
import tempfile
import time
import unittest
from urllib.error import URLError
from urllib.request import urlopen
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
BASE_URL = os.environ.get('BASE_URL', f"http://127.0.0.1:{os.environ.get('PORT', '5150')}").rstrip('/')


class BrowserTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = None
        cls.server_log = None
        cls.playwright = None
        cls.browser = None
        try:
            if not os.environ.get('BASE_URL'):
                cls.server_log = tempfile.TemporaryFile(mode='w+')
                env = {**os.environ, 'HOST': '127.0.0.1', 'PUBLIC_ORIGIN': BASE_URL}
                cls.server = subprocess.Popen([sys.executable, '-m', 'gunicorn', '--config', 'gunicorn.conf.py', 'app:app'], cwd=ROOT, env=env, stdout=cls.server_log, stderr=subprocess.STDOUT, start_new_session=True)
                deadline = time.monotonic() + 20
                while True:
                    try:
                        with urlopen(BASE_URL + '/readyz', timeout=1) as response:
                            if response.status == 200:
                                break
                    except (URLError, OSError):
                        pass
                    if cls.server.poll() is not None or time.monotonic() > deadline:
                        cls.server_log.seek(0)
                        raise RuntimeError('Gunicorn did not become ready: ' + cls.server_log.read())
                    time.sleep(0.1)
            cls.playwright = sync_playwright().start()
            options = {'headless': True}
            path = os.environ.get('BROWSER_PATH') or os.environ.get('CHROME_BIN')
            if path:
                options['executable_path'] = path
            if hasattr(os, 'geteuid') and os.geteuid() == 0:
                options['args'] = ['--no-sandbox']
            cls.browser = cls.playwright.chromium.launch(**options)
        except Exception:
            cls.tearDownClass()
            raise

    @classmethod
    def tearDownClass(cls):
        if cls.browser:
            cls.browser.close()
        if cls.playwright:
            cls.playwright.stop()
        if cls.server:
            try:
                os.killpg(cls.server.pid, signal.SIGTERM)
                cls.server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(cls.server.pid, signal.SIGKILL)
                cls.server.wait()
            except ProcessLookupError:
                pass
        if cls.server_log:
            cls.server_log.close()

    def setUp(self):
        self.context = self.browser.new_context(base_url=BASE_URL, viewport={'width': 1280, 'height': 900})
        self.page = self.context.new_page()
        self.page_errors = []
        self.page.on('pageerror', lambda error: self.page_errors.append(str(error)))

    def tearDown(self):
        self.context.close()
        self.assertEqual(self.page_errors, [])

    def test_page_and_asset_handling(self):
        self.page.goto('/')
        expect(self.page.get_by_role('heading', name='Python + Flask', exact=True)).to_be_visible()
        self.assertEqual(self.context.request.get('/assets/missing.js').status, 404)
        expect(self.page.locator('#error')).to_have_text('')

    def test_task_crud_survives_reload(self):
        title = 'Python browser task ' + str(uuid4())
        edited = title + ' edited'
        try:
            self.page.goto('/')
            self.page.get_by_label('New task', exact=True).fill(title)
            self.page.get_by_role('button', name='Add task', exact=True).click()
            row = self.page.get_by_role('listitem').filter(has=self.page.get_by_text(title, exact=True))
            expect(row).to_be_visible()
            row.get_by_role('button', name='Edit ' + title, exact=True).click()
            self.page.get_by_label('Task title', exact=True).fill(edited)
            self.page.get_by_role('button', name='Save changes', exact=True).click()
            row = self.page.get_by_role('listitem').filter(has=self.page.get_by_text(edited, exact=True))
            row.get_by_role('checkbox', name=edited, exact=True).check()
            expect(row.get_by_role('checkbox', name=edited, exact=True)).to_be_checked()
            expect(self.page.get_by_label('New task', exact=True)).to_be_enabled()
            self.page.reload()
            row = self.page.get_by_role('listitem').filter(has=self.page.get_by_text(edited, exact=True))
            expect(row.get_by_role('checkbox', name=edited, exact=True)).to_be_checked()
            row.get_by_role('button', name='Delete ' + edited, exact=True).click()
            expect(self.page.get_by_text(edited, exact=True)).to_have_count(0)
            expect(self.page.get_by_label('New task', exact=True)).to_be_enabled()
        finally:
            response = self.context.request.get('/api/tasks')
            if response.ok:
                for task in response.json()['tasks']:
                    if task['title'] in {title, edited}:
                        self.context.request.delete('/api/tasks/' + task['id'])


if __name__ == '__main__':
    unittest.main()
