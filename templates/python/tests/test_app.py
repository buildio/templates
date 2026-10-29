import concurrent.futures
import io
import unittest

from app import MAX_BODY_BYTES, TaskStore, create_app


class AppTest(unittest.TestCase):
    def setUp(self):
        self.app = create_app()
        self.client = self.app.test_client()

    def create(self, **value):
        response = self.client.post('/api/tasks', json={'title': 'Created in test', **value})
        self.assertEqual(response.status_code, 201)
        return response.json['task']

    def test_health_and_readiness_support_get_head(self):
        for path, expected in [('/healthz', 'ok'), ('/readyz', 'ready')]:
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json['status'], expected)
            self.assertEqual(response.json['mode'], 'server-memory')
            self.assertEqual(self.client.head(path).data, b'')
            self.assertEqual(self.client.post(path).status_code, 405)

    def test_only_allowlisted_public_assets_are_served(self):
        for path, mime in [('/', 'text/html'), ('/app.js', 'text/javascript'), ('/style.css', 'text/css')]:
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.mimetype, mime)
            self.assertEqual(response.headers['X-Content-Type-Options'], 'nosniff')
            response.close()
        for path in ['/app.py', '/requirements.txt', '/gunicorn.conf.py', '/public/../app.py', '/assets/missing.js', '/unknown']:
            self.assertEqual(self.client.get(path).status_code, 404, path)

    def test_task_crud_trims_title_and_preserves_false(self):
        task = self.create(title='  New task  ', completed=False, tags=[' x ', 'x'])
        self.assertEqual(task['title'], 'New task')
        self.assertIs(task['completed'], False)
        self.assertEqual(task['tags'], ['x'])
        response = self.client.patch(f"/api/tasks/{task['id']}", json={'title': 'Updated', 'completed': True})
        self.assertEqual(response.status_code, 200)
        self.assertIs(response.json['task']['completed'], True)
        self.assertEqual(self.client.get('/api/tasks').json['tasks'][0]['title'], 'Updated')
        response = self.client.delete(f"/api/tasks/{task['id']}")
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.data, b'')
        self.assertEqual(self.client.delete(f"/api/tasks/{task['id']}").status_code, 404)

    def test_fixtures_are_isolated_between_applications(self):
        self.create()
        self.assertEqual(len(self.client.get('/api/tasks').json['tasks']), 3)
        fresh = create_app().test_client()
        self.assertEqual(len(fresh.get('/api/tasks').json['tasks']), 2)

    def test_invalid_task_inputs_are_rejected(self):
        for value in [None, [], {}, {'title': ' '}, {'title': 'x' * 161}, {'title': 'x', 'completed': 1}, {'title': 'x', 'admin': True}]:
            with self.subTest(value=value):
                self.assertEqual(self.client.post('/api/tasks', data=self.app.json.dumps(value), content_type='application/json').status_code, 400)

    def test_invalid_tags_and_checklists_are_rejected(self):
        for patch in [{'tags': ['']}, {'tags': ['tag'] * 11}, {'checklist': [{'id': 'a', 'text': 'ok', 'completed': 1}]}, {'checklist': [{'id': 'a', 'text': 'ok', 'completed': False}] * 2}]:
            self.assertEqual(self.client.post('/api/tasks', json={'title': 'x', **patch}).status_code, 400)

    def test_valid_checklist_and_patch_are_preserved(self):
        task = self.create(checklist=[{'id': 'entry', 'text': '  Confirm the API  ', 'completed': False}])
        self.assertEqual(task['checklist'][0]['text'], 'Confirm the API')
        response = self.client.patch(f"/api/tasks/{task['id']}", json={'completed': False})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json['task']['checklist'][0]['id'], 'entry')

    def test_json_media_type_and_utf8_are_validated(self):
        self.assertEqual(self.client.post('/api/tasks', data='{"title":"x"}', content_type='text/plain').status_code, 415)
        for body in [b'{', b'\xff', b'', b'{"title":NaN}']:
            self.assertEqual(self.client.post('/api/tasks', data=body, content_type='application/json').status_code, 400)
        self.assertEqual(self.client.post('/api/tasks', data='{"title":"x"}', content_type='application/vnd.example+json').status_code, 201)

    def test_escaped_surrogates_do_not_mutate_or_poison_shared_state(self):
        for body in [b'{"title":"\\ud800"}', b'{"title":"x","tags":["\\ud800"]}', b'{"title":"x","checklist":[{"id":"a","text":"\\ud800","completed":false}]}']:
            self.assertEqual(self.client.post('/api/tasks', data=body, content_type='application/json').status_code, 400)
        task = self.create(title='Keep this title')
        response = self.client.patch(f"/api/tasks/{task['id']}", data=b'{"title":"\\ud800"}', content_type='application/json')
        self.assertEqual(response.status_code, 400)
        response = self.client.get('/api/tasks')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json['tasks']), 3)
        self.assertEqual(response.json['tasks'][0]['title'], 'Keep this title')

    def test_request_body_is_bounded_with_declared_and_streamed_length(self):
        response = self.client.post('/api/tasks', data=b'x' * (MAX_BODY_BYTES + 1), content_type='application/json')
        self.assertEqual(response.status_code, 413)
        response = self.client.open('/api/tasks', method='POST', content_type='application/json', environ_overrides={'wsgi.input': io.BytesIO(b'x' * (MAX_BODY_BYTES + 1)), 'CONTENT_LENGTH': '', 'wsgi.input_terminated': True})
        self.assertEqual(response.status_code, 413)
        payload = b'{"title":"Boundary"}'
        payload += b' ' * (MAX_BODY_BYTES - len(payload))
        response = self.client.open('/api/tasks', method='POST', content_type='application/json', environ_overrides={'wsgi.input': io.BytesIO(payload), 'CONTENT_LENGTH': '', 'wsgi.input_terminated': True})
        self.assertEqual(response.status_code, 201)

    def test_origin_and_fetch_metadata_reject_cross_site_writes(self):
        for headers in [{'Origin': 'https://elsewhere.example'}, {'Sec-Fetch-Site': 'cross-site'}, {'Origin': 'null'}]:
            self.assertEqual(self.client.post('/api/tasks', json={'title': 'bad'}, headers=headers).status_code, 403)
        self.assertEqual(self.client.post('/api/tasks', json={'title': 'good'}, headers={'Origin': 'http://localhost'}).status_code, 201)

    def test_public_origin_supports_https_reverse_proxy(self):
        client = create_app(public_origin='https://python.example').test_client()
        self.assertEqual(client.post('/api/tasks', json={'title': 'good'}, headers={'Origin': 'https://python.example'}).status_code, 201)
        self.assertEqual(client.post('/api/tasks', json={'title': 'bad'}, headers={'Origin': 'http://python.example'}).status_code, 403)
        invalid = create_app(public_origin='not a URL').test_client()
        self.assertEqual(invalid.post('/api/tasks', json={'title': 'bad config'}, headers={'Origin': 'https://python.example'}).status_code, 503)

    def test_missing_ids_invalid_ids_and_methods_are_distinct(self):
        self.assertEqual(self.client.patch('/api/tasks/invalid', json={'title': 'x'}).status_code, 400)
        self.assertEqual(self.client.patch('/api/tasks/00000000-0000-0000-0000-000000000000', json={'title': 'x'}).status_code, 404)
        response = self.client.put('/api/tasks')
        self.assertEqual(response.status_code, 405)
        self.assertIn('POST', response.headers['Allow'])

    def test_unexpected_errors_are_sanitized(self):
        class BrokenStore:
            def list(self):
                raise RuntimeError('private connection information')
        response = create_app(store=BrokenStore()).test_client().get('/api/tasks')
        self.assertEqual(response.status_code, 503)
        self.assertNotIn('private', response.get_data(as_text=True))
        self.assertEqual(response.headers['Cache-Control'], 'no-store')

    def test_store_returns_defensive_snapshots(self):
        store = TaskStore()
        original = store.list()[0]
        snapshot = store.list()
        snapshot[0]['title'] = 'outside mutation'
        snapshot[0]['tags'].append('outside tag')
        self.assertEqual(store.list()[0], original)

    def test_concurrent_creates_keep_every_task(self):
        store = TaskStore()
        with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
            list(pool.map(lambda index: store.create({'title': f'Concurrent {index}'}), range(20)))
        tasks = store.list()
        self.assertEqual(len(tasks), 22)
        self.assertEqual(len({task['id'] for task in tasks}), 22)


if __name__ == '__main__':
    unittest.main()
