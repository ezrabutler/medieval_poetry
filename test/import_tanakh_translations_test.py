import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "scripts"))
from import_tanakh_translations import TextExtractor


class TranslationImportTests(unittest.TestCase):
    def test_preserves_footnotes_and_line_breaks_as_readable_text(self):
        parser = TextExtractor()
        parser.feed('create<sup class="footnote-marker">a</sup>'
                    '<i class="footnote">Alternative reading.</i><br>next line')
        parser.close()
        self.assertEqual("".join(parser.parts), "create [a: Alternative reading.]\nnext line")
