import unittest
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.testclient import TestClient

import main

client = TestClient(main.app)


class ChatTests(unittest.TestCase):
    @patch("main.complete")
    def test_introduction(self, complete):
        for message in ["Who are you?", "Who developed you?", "What's your name?", "Introduce yourself"]:
            result = client.post("/api/chat", json={"message": message})
            self.assertEqual(result.json()["reply"], "I am Echo developed by Snigdha.")
        complete.assert_not_called()

    @patch("main.PROVIDER", "openrouter")
    @patch.dict("os.environ", OPENROUTER_API_KEY="sample")
    @patch("main.requests.get")
    @patch("main.requests.post")
    def test_auto_uses_reviewed_free_models(self, post, get):
        main.free_models.cache_clear()
        self.addCleanup(main.free_models.cache_clear)
        get.return_value.json.return_value = {"data": [
            {"id": name, "name": name, "architecture": {"output_modalities": ["text"]},
             "pricing": {"prompt": "0", "completion": "0"}}
            for name in ["other/demo:free", "google/demo:free", "google/paid"]
        ]}
        post.return_value.json.return_value = {"choices": [{"message": {"content": "OK"}}]}
        self.assertEqual(client.post("/api/chat", json={"message": "Hi"}).status_code, 200)
        self.assertEqual(post.call_args.kwargs["json"]["models"], ["google/demo:free"])
        self.assertNotIn("other/demo:free", main.catalog()["models"])

    def setUp(self):
        main.recent_requests.clear()

    @patch("main.PROVIDER", "openrouter")
    @patch.dict("os.environ", OPENROUTER_API_KEY="sample")
    @patch("main.complete", return_value="OK")
    def test_shared_limit(self, complete):
        for _ in range(5):
            self.assertEqual(client.post("/api/chat", json={"message": "Hi"}).status_code, 200)
        self.assertEqual(client.post("/api/chat", json={"message": "Hi"}).status_code, 429)
        self.assertEqual(complete.call_count, 5)
        with patch("main.time.monotonic", return_value=main.time.monotonic() + 61):
            main.limit_shared_chat("testclient")

    @patch("main.PROVIDER", "openrouter")
    @patch.dict("os.environ", OPENROUTER_API_KEY="sample")
    @patch("main.free_models", return_value={})
    def test_catalog_does_not_expose_secret(self, models):
        response = client.get("/api/models")
        self.assertTrue(response.json()["configured"])
        self.assertNotIn("sample", response.text)

    def test_health_and_validation(self):
        self.assertEqual(client.get("/health").json()["status"], "alive")
        for message in [" ", "x" * 4001]:
            self.assertEqual(client.post("/api/chat", json={"message": message}).status_code, 422)

    @patch("main.complete", return_value="OK")
    def test_history_is_scoped_to_request(self, complete):
        data = {"message": "Continue", "memories": ["Likes cats"],
                "history": [{"user": "Tell a story", "ai": "Once upon a time"}]}
        client.post("/api/chat", json=data)
        messages = complete.call_args.args[0]
        self.assertIn("Likes cats", messages[0]["content"])
        self.assertEqual([m["content"] for m in messages[1:]], ["Tell a story", "Once upon a time", "Continue"])
        client.post("/api/chat", json={"message": "Hi"})
        messages = complete.call_args.args[0]
        self.assertEqual(len(messages), 2)
        self.assertNotIn("cats", messages[0]["content"])

    @patch("main.PROVIDER", "local")
    @patch("main.complete", side_effect=["Hello", "The user is Sam."])
    def test_memory(self, complete):
        result = client.post("/api/chat", json={"message": "My name is Sam."})
        self.assertEqual(result.json(), {"reply": "Hello", "memory": "The user is Sam."})

    @patch("main.PROVIDER", "local")
    @patch("main.complete", side_effect=["Hello", HTTPException(502)])
    def test_optional_memory_failure(self, complete):
        result = client.post("/api/chat", json={"message": "My name is Sam."})
        self.assertEqual(result.json(), {"reply": "Hello", "memory": None})

    @patch("main.PROVIDER", "openrouter")
    @patch("main.complete", return_value="Hello")
    def test_openrouter_uses_one_completion(self, complete):
        result = client.post("/api/chat", json={"message": "My name is Sam."})
        self.assertEqual(result.json(), {"reply": "Hello", "memory": None})
        complete.assert_called_once()

    @patch("main.PROVIDER", "hf")
    @patch.dict("os.environ", HF_TOKEN="sample")
    @patch("main.requests.post")
    def test_bad_credentials(self, post):
        post.return_value.status_code = 401
        result = client.post("/api/chat", json={"message": "hello"})
        self.assertEqual(result.status_code, 503)
        self.assertNotIn("sample", result.text)


    @patch("main.PROVIDER", "openrouter")
    @patch.dict("os.environ", OPENROUTER_API_KEY="sample")
    @patch("main.free_models", return_value={"demo:free": "Demo"})
    @patch("main.requests.post")
    def test_free_models_only(self, post, models):
        result = client.post("/api/chat", json={"message": "Hi", "model": "paid"})
        self.assertEqual(result.status_code, 400)
        post.assert_not_called()
        post.return_value.json.return_value = {"choices": [{"message": {"content": "Hello"}}]}
        result = client.post("/api/chat", json={"message": "Hi", "model": "demo:free"})
        self.assertEqual(result.json()["reply"], "Hello")
        self.assertEqual(post.call_args.kwargs["json"]["model"], "demo:free")


if __name__ == "__main__":
    unittest.main()
