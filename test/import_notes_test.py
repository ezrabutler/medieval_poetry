import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location("notes_import", Path(__file__).parent.parent / "scripts" / "import_notes.py")
notes_import = importlib.util.module_from_spec(spec)
spec.loader.exec_module(notes_import)


class NotesImportTests(unittest.TestCase):
    def test_extracts_only_inner_body_with_linked_footnotes(self):
        source = ('<body><html><body><p>שורה<a class="footnote" href="#fn:1"><sup>1</sup></a></p>'
                  '<div class="footnotes"><ol><li id="fn:1">ביאור</li></ol></div>'
                  '</body></html>attribution</body>')
        content = notes_import.extract_annotated_html(source)
        self.assertIn('href="#fn:1"', content)
        self.assertNotIn("attribution", content)

    def test_rejects_references_without_notes(self):
        source = ('<body><body><p><a class="footnote" href="#fn:2">2</a></p>'
                  '<div class="footnotes"><ol><li id="fn:1">ביאור</li></ol></div></body></body>')
        with self.assertRaises(ValueError):
            notes_import.extract_annotated_html(source)
