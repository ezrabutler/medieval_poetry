import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("line_import", Path(__file__).parent.parent / "scripts" / "import_line_counts.py")
line_import = importlib.util.module_from_spec(spec)
spec.loader.exec_module(line_import)


class LineCountTests(unittest.TestCase):
    def test_plain_text_excludes_title_and_empty_lines(self):
        self.assertEqual(line_import.count_plain_lines("כותרת\n \nשורה א\n\nשורה ב\n"), 2)

    def test_html_excludes_footnotes_and_counts_visible_line_breaks(self):
        html = ('<p><a class="footnote" href="#fn:1"><sup>1</sup></a></p>'
                '<blockquote><p>שורה <strong>א</strong></p><p>שורה ב<br>שורה ג</p></blockquote>'
                '<div class="footnotes"><ol><li>הערה<br>עוד הערה</li></ol></div>')
        self.assertEqual(line_import.count_html_lines(html), 3)

    def test_html_counts_wrapped_source_text_as_one_displayed_line(self):
        self.assertEqual(line_import.count_html_lines("<p>א\nב</p><p>ג</p>"), 2)

    def test_title_like_first_verse_in_html_is_still_counted(self):
        self.assertEqual(line_import.count_html_lines("<blockquote><p>כותרת</p><p>שורה שנייה</p></blockquote>"), 2)


if __name__ == "__main__":
    unittest.main()
