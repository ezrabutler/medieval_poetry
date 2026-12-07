import importlib.util
import csv
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

spec = importlib.util.spec_from_file_location("corpus_import", Path(__file__).parent.parent / "scripts" / "import.py")
corpus_import = importlib.util.module_from_spec(spec)
spec.loader.exec_module(corpus_import)


class AuthorPageTests(unittest.TestCase):
    def test_extracts_only_source_collections_and_explicit_death_year(self):
        page = """
        <div class="author-name-years"><div class="headline-1-v02">יהודה הלוי</div>
        <div class="author-page-top-years">(1075&rlm;-1141)</div></div>
        <div class="cwrapper"><span class="ctitle_only">שירי חול</span>
          <div class="cwrapper"><span class="ctitle_only">שירי ציון</span>
            <span class="sorting-metadata" data-mid="8780"></span>
          </div>
        </div>
        <span class="sorting-metadata" data-mid="123"></span>
        """
        parser, death, name = corpus_import.parse_author(page)
        self.assertEqual((death, name), (1141, "יהודה הלוי"))
        self.assertEqual(parser.works["8780"], {"שירי חול", "שירי ציון"})
        self.assertEqual(parser.works["123"], set())

    def test_does_not_infer_uncertain_death_dates(self):
        _, death, _ = corpus_import.parse_author('<div class="author-page-top-years">(1075-1141?)</div>')
        self.assertIsNone(death)

    def test_removes_only_the_matching_source_footer(self):
        footer = ("את הטקסט[ים] לעיל הפיקו מתנדבי פרויקט בן־יהודה באינטרנט.  "
                  "הכל זמין תמיד בכתובת הבאה:https://benyehuda.org/read/1")
        self.assertEqual(corpus_import.clean_text("שיר\n\n" + footer, "1"), "שיר")
        self.assertEqual(corpus_import.clean_text("שיר\n\n" + footer, "2"), "שיר\n\n" + footer)

    def test_imports_only_matching_pre_1600_poetry(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            cache = root / "cache"
            cache.mkdir()
            rows = [
                {"ID": "1", "path": "/p1/m1", "title": "שיר", "authors": "יוצר", "genre": "Translation missing: he.poetry"},
                {"ID": "2", "path": "/p2/m2", "title": "מאוחר", "authors": "אחר", "genre": "Translation missing: he.poetry"},
                {"ID": "3", "path": "/p1/m3", "title": "לא תואם", "authors": "מישהו אחר", "genre": "Translation missing: he.poetry"},
                {"ID": "4", "path": "/p1/m4", "title": "פרוזה", "authors": "יוצר", "genre": "Translation missing: he.prose"},
            ]
            with (cache / "pseudocatalogue.csv").open("w", encoding="utf-8", newline="") as file:
                writer = csv.DictWriter(file, fieldnames=rows[0].keys())
                writer.writeheader()
                writer.writerows(rows)
            for number, name, years in [(1, "יוצר", "1500-1599"), (2, "אחר", "1500-1600")]:
                (cache / f"p{number}.html").write_text(
                    f'<div class="author-name-years"><div class="headline-1-v02">{name}</div>'
                    f'<div class="author-page-top-years">({years})</div></div>', encoding="utf-8"
                )
            archive = root / "txt.zip"
            with zipfile.ZipFile(archive, "w") as file:
                for row in rows:
                    file.writestr("txt" + row["path"] + ".txt", "טקסט")
            with patch.object(corpus_import, "ROOT", root), patch("sys.argv", ["import.py", str(archive), str(cache)]):
                corpus_import.main()
            works = json.loads((root / "data" / "poems.json").read_text(encoding="utf-8"))["works"]
            self.assertEqual([work["id"] for work in works], ["1"])


if __name__ == "__main__":
    unittest.main()
