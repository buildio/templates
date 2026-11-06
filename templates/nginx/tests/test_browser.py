"""Chromium checks for the static page; no JavaScript runtime needed by the site."""
import os
from pathlib import Path
import unittest
from playwright.sync_api import expect, sync_playwright
from support import Site


class BrowserTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.site = Site()
        cls.playwright = sync_playwright().start()
        options = {"headless": True}
        if os.environ.get("BROWSER_PATH"):
            options["executable_path"] = os.environ["BROWSER_PATH"]
        if hasattr(os, "geteuid") and os.geteuid() == 0:
            options["args"] = ["--no-sandbox"]
        try:
            cls.browser = cls.playwright.chromium.launch(**options)
        except Exception:
            cls.playwright.stop()
            cls.site.close()
            raise

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.playwright.stop()
        cls.site.close()

    def test_responsive_page_links_and_questions(self):
        for width, height in [(1440, 1000), (390, 844)]:
            context = self.browser.new_context(viewport={"width": width, "height": height})
            page = context.new_page()
            errors, failed = [], []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("requestfailed", lambda request: failed.append(request.url))
            try:
                response = page.goto(self.site.url)
                self.assertEqual(response.status, 200)
                expect(page.get_by_role("heading", name="A small page. A good place to start.")).to_be_visible()
                self.assertEqual(page.locator("script").count(), 0)
                self.assertFalse(page.evaluate("document.documentElement.scrollWidth > innerWidth"))
                page.get_by_role("link", name="Make it yours").click()
                expect(page).to_have_url(self.site.url + "/#start")
                page.get_by_text("Will this work on a phone?", exact=True).click()
                expect(page.get_by_text("Yes. The page adapts to smaller screens", exact=False)).to_be_visible()
                self.assertEqual(context.request.get(self.site.url + "/assets/missing.js").status, 404)
                self.assertEqual(errors, [])
                self.assertEqual(failed, [])
                if os.environ.get("SCREENSHOT_PATH") and width == 1440:
                    page.goto(self.site.url)
                    screenshot = Path(os.environ["SCREENSHOT_PATH"])
                    screenshot.parent.mkdir(parents=True, exist_ok=True)
                    page.screenshot(path=str(screenshot), full_page=True)
            finally:
                context.close()

    def test_page_works_with_javascript_disabled_and_keyboard(self):
        context = self.browser.new_context(java_script_enabled=False)
        page = context.new_page()
        try:
            page.goto(self.site.url)
            page.keyboard.press("Tab")
            expect(page.get_by_role("link", name="Skip to content")).to_be_focused()
            page.keyboard.press("Enter")
            expect(page).to_have_url(self.site.url + "/#main")
            page.get_by_text("What can I use this page for?", exact=True).click()
            expect(page.get_by_text("A project introduction", exact=False)).to_be_visible()
        finally:
            context.close()


if __name__ == "__main__":
    unittest.main()
