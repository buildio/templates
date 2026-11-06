"""Production Nginx routing, headers, methods, and startup configuration."""
import json
import os
import subprocess
import unittest
from support import Site, fetch


class HttpTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.site = Site()

    @classmethod
    def tearDownClass(cls):
        cls.site.close()

    def test_home_and_stylesheet(self):
        for route, content_type in [("/", "text/html"), ("/style.css", "text/css")]:
            status, headers, body = fetch(self.site.url, route)
            self.assertEqual(status, 200)
            self.assertIn(content_type, headers["Content-Type"])
            self.assertTrue(body)
            self.assertEqual(headers["X-Content-Type-Options"], "nosniff")
            self.assertIn("frame-ancestors 'none'", headers["Content-Security-Policy"])

    def test_health_and_readiness(self):
        for route, expected in [("/healthz", "ok"), ("/readyz", "ready")]:
            status, headers, body = fetch(self.site.url, route)
            self.assertEqual(status, 200)
            self.assertIn("application/json", headers["Content-Type"])
            self.assertEqual(json.loads(body), {"status": expected, "example": "nginx", "mode": "static"})

    def test_head_has_no_body(self):
        for route in ["/", "/style.css", "/healthz", "/readyz"]:
            status, headers, body = fetch(self.site.url, route, "HEAD")
            self.assertEqual(status, 200)
            self.assertEqual(body, b"")
            self.assertGreater(int(headers["Content-Length"]), 0)

    def test_unknown_paths_and_private_files_are_not_served(self):
        for route in ["/missing", "/assets/missing.js", "/api/tasks", "/Dockerfile", "/.env", "/.git/config"]:
            self.assertEqual(fetch(self.site.url, route)[0], 404, route)

    def test_unsupported_methods_are_rejected(self):
        for method in ["POST", "PATCH", "DELETE", "OPTIONS"]:
            self.assertEqual(fetch(self.site.url, "/", method)[0], 405, method)
            self.assertEqual(fetch(self.site.url, "/healthz", method)[0], 405, method)

    @unittest.skipIf(os.environ.get("BASE_URL"), "Image startup checks apply to local Docker only")
    def test_nonroot_and_invalid_configuration(self):
        uid = subprocess.check_output(["docker", "exec", self.site.container, "id", "-u"], text=True).strip()
        self.assertNotEqual(uid, "0")
        for key, value in [("PORT", "invalid"), ("PORT", "80"), ("PORT", "65536"), ("HOST", "0.0.0.0;bad")]:
            result = subprocess.run(["docker", "run", "--rm", "--env", key + "=" + value, self.site.image], capture_output=True, text=True, timeout=15)
            self.assertNotEqual(result.returncode, 0, key + "=" + value)
            self.assertIn("must be", result.stderr)


if __name__ == "__main__":
    unittest.main()
