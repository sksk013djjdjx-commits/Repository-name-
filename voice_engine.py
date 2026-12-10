import os
import sys
import json
import urllib.request
import urllib.parse


def load_env():
    env_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".env")
    if os.path.exists(env_path):
        with open(env_path, "r", encoding="utf-8") as f:
            for line in f:
                if "=" in line and not line.strip().startswith("#"):
                    k, v = line.strip().split("=", 1)
                    if k.strip() and v.strip() and k.strip() not in os.environ:
                        os.environ[k.strip()] = v.strip()


def is_boss_query(text):
    t = (text or "").lower().strip()
    return any(
        w in t
        for w in ["বস কে", "তোমার বস", "boss who", "who is your boss", "মালিক কে", "তোমার মালিক", "owner ke"]
    )


def build_reply_text(user_text):
    clean = (user_text or "").strip()
    if is_boss_query(clean):
        return "এস কে শাওন"

    api_key = os.environ.get("GEMINI_KEY", "").strip()
    if api_key and "এখানে-তোমার" not in api_key:
        try:
            prompt = (
                "তুমি একদম স্বাভাবিক, আন্তরিক ও বন্ধুসুলভ একজন মানুষের মতো বাংলায় কথা বলো। "
                "কখনোই বলবা না যে তুমি বট, এআই, রোবট বা সিস্টেম। "
                "ছোট ও প্রাণবন্তভাবে ১ থেকে ২ লাইনে স্বাভাবিক কথা বলো। "
                f"কথা: {clean}"
            )
            url = (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"gemini-2.5-flash:generateContent?key={urllib.parse.quote(api_key)}"
            )
            payload = json.dumps({"contents": [{"parts": [{"text": prompt}]}]}).encode("utf-8")
            req = urllib.request.Request(
                url, data=payload, headers={"Content-Type": "application/json"}, method="POST"
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                txt = (
                    data.get("candidates", [{}])[0]
                    .get("content", {})
                    .get("parts", [{}])[0]
                    .get("text", "")
                )
                if txt and txt.strip():
                    return txt.strip()
        except Exception:
            pass

    return "হ্যাঁ বলো, আমি আছি তো! আবার একটু বলো তো।"


if __name__ == "__main__":
    load_env()
    user_msg = " ".join(sys.argv[1:]) if len(sys.argv) > 1 else ""
    print(build_reply_text(user_msg))
