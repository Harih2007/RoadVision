import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from server.api import app


class PipelineTest(unittest.TestCase):
    def test_regression(self):
        with TestClient(app) as api:
            self.assertEqual(api.get("/health").json()["pipeline"], "rv-1")
            self.assertEqual(
                api.post("/api/process-frame", content=b"bad").status_code, 400
            )
            self.assertEqual(
                api.post("/api/process-frame", content=b"x" * 4000001).status_code, 413
            )
            for n, expected in [(1, "TN10AB1234"), (2, "MH12RN9876")]:
                image = Path(f"assets/images/plates/plate{n}.png").read_bytes()
                output = api.post("/api/process-frame", content=image).json()
                self.assertEqual(output[0]["text"], expected)
                self.assertTrue(all(0 <= x <= 1 for x in output[0]["box"]))
