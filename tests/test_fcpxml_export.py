import json
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from unittest.mock import patch

import mv_autocut_fcpxml as exporter


class FCPXMLTests(unittest.TestCase):
    def test_fraction_seconds_quantizes_to_frame_grid(self):
        fps = exporter.Fraction(24, 1)
        self.assertEqual(exporter.fraction_seconds(1.0, fps), "1/1s")
        self.assertEqual(exporter.fraction_seconds(1 / 24, fps), "1/24s")
        self.assertEqual(exporter.fraction_seconds(1.001, fps), "1/1s")

    def test_exports_xml_and_escapes_file_urls(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            video = root / "clip with spaces & 日本語.mp4"
            music = root / "song.wav"
            plan_file = root / "edit.json"
            output = root / "edit.fcpxml"
            video.write_bytes(b"")
            music.write_bytes(b"")
            plan_file.write_text(json.dumps({
                "music": str(music),
                "duration": 2.0,
                "size": [1920, 1080],
                "segments": [{
                    "timeline_start": 0,
                    "timeline_end": 2,
                    "source_file": str(video),
                    "source_start": 1.0,
                    "duration": 2.0,
                    "music_energy": 0.5,
                    "target_motion": 0.4,
                    "measured_motion": 0.6,
                }]
            }), encoding="utf-8")

            with patch.object(exporter, "media_duration", side_effect=[10.0, 2.0, 2.0]):
                result = exporter.make_fcpxml(plan_file, output, "24", "Test timeline")
            document = ET.parse(result)
            self.assertEqual(document.getroot().tag, "fcpxml")
            assets = document.findall(".//asset")
            self.assertEqual(len(assets), 2)
            clip = document.find(".//spine/asset-clip")
            self.assertIsNotNone(clip)
            self.assertEqual(clip.attrib["start"], "1/1s")
            self.assertEqual(clip.attrib["duration"], "2/1s")
            source_urls = [node.attrib["src"] for node in document.findall(".//media-rep")]
            self.assertTrue(any("%20" in url and "%26" in url for url in source_urls))


if __name__ == "__main__":
    unittest.main()
