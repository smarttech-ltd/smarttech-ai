# chat.py - SmartTech AI Python Client
import requests, json
API = "https://smarttech-ai.pages.dev/api/chat"
# Replace with your deployed URL
def ask(question, lang="en", user_id="guest"):
    res = requests.post(API, json={
        "messages": [{"role": "user", "content": question}],
        "lang": lang,
        "userId": user_id,
        "lat": -0.0833, "lon": 34.25, "timezone": "Africa/Nairobi"
    }, timeout=15)
    print(res.json().get("reply"))
    print("Provider:", res.json().get("provider"))
if __name__ == "__main__":
    ask("What is time?")
    ask("Weather in Nambale?")
    ask("Give me 10 points on fish in roman numbers")
